import { authorizeGuestInterview } from '../_shared/guestTrials.ts';
import { medicineInterviewCost } from '../_shared/medicinePricing.ts';
import { withJson, HttpError, isUuid } from "../_shared/http.ts";
import { resolveLab, type LabDraft } from "./_shared/engine/brainVersions.ts";
import { fetchWithProviderRetry, providerBillingFailure, PROVIDER_BILLING_EVENT } from "../_shared/providerRetry.ts";
import { getMedicinePractice, packForMedicinePractice, PRACTICE_TIMING, FULL_MMI_MOCK, packForFullMmiMock } from './_shared/subjects/medicine/practiceModes.ts';
import { publicQuestionPrompt, firstNameFrom } from './_shared/engine/publicPrompt.ts';
// Interview Brain — the LLM-driven orchestrator the client calls each time the student finishes
// speaking. The model (Clara) drives the whole conversation; the server owns the question bank
// (answers never reach the client) and the evidence log via tool calls. Vendored engine is built
// from src/interview by `npm run brain:build`.
import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

import {
  advanceAgent,
  InterviewResponseUnavailable,
  initAgentState,
  interviewWasAnswered,
  phaseInfo,
  stationTimingFor,
  type AgentState,
  type ChatComplete,
} from "./_shared/engine/agent.ts";
import { logAppEvent } from "./_shared/appLogger.ts";
import type { SubjectPack } from "./_shared/subjects/types.ts";
import { mathsPack } from "./_shared/subjects/maths/pack.ts";
import { logicPack } from "./_shared/subjects/logic/pack.ts";
import { currentaffairsPack } from "./_shared/subjects/currentaffairs/pack.ts";
import { elevenplusPack } from "./_shared/subjects/elevenplus/pack.ts";
import { medicinePack } from "./_shared/subjects/medicine/pack.ts";
import { normalizeQuestionRow } from "./_shared/bank/normalize.ts";
import {
  getMedicinePilot,
  packForMedicinePilot,
  initialiseMedicinePilot,
  type PilotQuestion,
} from "./_shared/subjects/medicine/pilots.ts";
import pilotBank from "./_shared/medicine-pilot-bank.json" with { type: "json" };
import { getSchoolMode } from "./_shared/subjects/medicine/schoolModes.ts";
import { chatPack } from "./_shared/subjects/chat/pack.ts";
import type {
  BrainRequest,
  BrainResponse,
  Mode,
} from "./_shared/engine/types.ts";
import mathsBank from "./_shared/maths-bank.json" with { type: "json" };
import logicBank from "./_shared/logic-bank.json" with { type: "json" };
import currentaffairsBank from "./_shared/currentaffairs-bank.json" with { type: "json" };
import elevenplusBank from "./_shared/elevenplus-bank.json" with { type: "json" };
import medicineBank from "./_shared/medicine-bank.json" with { type: "json" };
import chatBank from "./_shared/chat-bank.json" with { type: "json" };

const PACKS: Record<string, any> = {
  maths: mathsPack,
  logic: logicPack,
  currentaffairs: currentaffairsPack,
  elevenplus: elevenplusPack,
  medicine: medicinePack,
  chat: chatPack,
};
const BANKS: Record<string, any> = {
  maths: mathsBank,
  logic: logicBank,
  currentaffairs: currentaffairsBank,
  elevenplus: elevenplusBank,
  medicine: medicineBank,
  chat: chatBank,
};

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const openAIApiKey = Deno.env.get("OPENAI_API_KEY");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-request-id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const SUBJECT_BY_TYPE: Record<string, string> = {
  "maths-interview": "maths",
  "logic-puzzles": "logic",
  "current-affairs-interview": "currentaffairs",
  "11-plus": "elevenplus",
  "11-plus-v2": "elevenplus",
  "medicine-mmi": "medicine",
  "medicine-mmi-manchester": "medicine",
  "medicine-mmi-practice": "medicine",
  "chat-with-clara": "chat",
};

function safeParseArgs(s: string): Record<string, any> {
  try {
    return JSON.parse(s || "{}");
  } catch {
    return {};
  }
}

const SERVER_PREVIEW_FEATURES = ["hidden-station-themes", "roleplay-read-then-act", "station-sub-questions"];

/** OpenAI chat-completions with tool calling. gpt-4.1 is used (confirmed available on this key). */
const chat: ChatComplete = async ({ messages, tools }) => {
  const resp = await fetchWithProviderRetry("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${openAIApiKey}`,
      "Content-Type": "application/json",
    },
    // max_tokens caps the spoken reply so Clara physically can't ramble into paragraphs.
    body: JSON.stringify({
      model: "gpt-4.1",
      messages,
      tools,
      tool_choice: "auto",
      temperature: 0.7,
      max_tokens: 400,
      store: false,
    }),
  }, { signal: AbortSignal.timeout(30_000), attemptTimeoutMs: 20_000 });
  if (!resp.ok) {
    if (await providerBillingFailure(resp))
      await logAppEvent("edge:interview-brain", {
        eventType: PROVIDER_BILLING_EVENT,
        message: "OpenAI credit exhausted: interview replies cannot be generated.",
        metadata: { provider: "openai", status: resp.status },
      });
    const detail = await resp.text();
    throw new Error(`OpenAI ${resp.status}: ${detail.slice(0, 300)}`);
  }
  const data = await resp.json();
  const msg = data.choices?.[0]?.message ?? {};
  const raw = msg.tool_calls ?? [];
  const toolCalls = raw.map((tc: any) => ({
    id: tc.id,
    name: tc.function?.name,
    args: safeParseArgs(tc.function?.arguments),
  }));
  return { content: msg.content ?? "", toolCalls, raw };
};

// The 11+ main interview is a whole-child interview but should feel intellectually rigorous, so it
// draws from the academic banks (maths/logic/current-affairs) as well as its own — the harder
// academic questions naturally make up the majority, with the 11+ personal/ethics questions mixed in.
const BANK_SUBJECTS: Record<string, string[]> = {
  elevenplus: ["elevenplus", "maths", "logic", "currentaffairs"],
};

/** Load the question bank for a subject from the DB (source of truth); fall back to the bundled
 *  JSON if the table isn't seeded yet, so interviews work before and after the migration. */
async function loadBank(admin: any, subject: string): Promise<any[]> {
  const subjects = BANK_SUBJECTS[subject] ?? [subject];
  try {
    const { data, error } = await admin
      .from("questions")
      .select("*")
      .in("subject", subjects);
    if (error && error.code !== "42P01") throw error;
    if (!error && data && data.length)
      return data
        .filter((row: any) => row.active)
        .map((row: any) =>
          normalizeQuestionRow(
            row,
            (BANKS[row.subject] || []).find((q: any) => q.id === row.id),
          ),
        );
  } catch (e) {
    throw new Error(
      "Question bank unavailable; refusing to bypass database retirement controls.",
    );
  }
  return subjects.flatMap((s) => BANKS[s] || []);
}

const uiStateOf = (
  s: AgentState,
  pack: SubjectPack,
  interviewType: string,
): BrainResponse["uiState"] => {
  const { phase, aboutYouCount } = phaseInfo(pack, s);
  return {
    mode: s.mode,
    topic: s.currentTopic,
    difficulty: s.difficulty,
    questionIndex: s.questionIndex,
    targetQuestions: s.targetQuestions,
    onQuestion: !!s.current,
    roleplayPending: !!s.roleplayPending,
    briefPending: !!s.briefPending,
    endReason: s.done ? (s.endReason ?? (s.endRequested ? "candidate" : "completed")) : undefined,
    answered: interviewWasAnswered(s),
    exercise: pack.subject === "medicine" && s.current
      ? { id: s.current.id, prompt: publicQuestionPrompt(s.current), topic: s.current.topic }
      : undefined,
    phase: pack.mixedBank ? phase : undefined,
    aboutYouCount,
    timingSeconds: stationTimingFor(s,
      (interviewType === FULL_MMI_MOCK.id ? FULL_MMI_MOCK.timing : getMedicinePractice(interviewType) ? PRACTICE_TIMING : undefined) ?? getSchoolMode(interviewType)?.timingSeconds ??
      (getMedicinePilot(interviewType)
        ? {
            prep: getMedicinePilot(interviewType)!.circuit.prepSeconds,
            response: getMedicinePilot(interviewType)!.circuit.responseSeconds,
          }
        : undefined)),
  };
};

serve(
  withJson(async (req) => {
    if (req.method === "OPTIONS")
      return new Response(null, { headers: corsHeaders });
    if (req.method !== "POST")
      return json({ error: "Method not allowed" }, 405);

    const requestId = req.headers.get("x-request-id");
    let userId: string | null = null;
    let sessionDbId: string | null = null;

    try {
      if (!openAIApiKey)
        return json({ error: "OPENAI_API_KEY not configured" }, 500);

      const body = (await req.json()) as BrainRequest;
      const { sessionId, action } = body;
      if (
        typeof sessionId !== "string" ||
        !sessionId ||
        sessionId.length > 100 ||
        ![
          "start",
          "answer",
          "skip",
          "switch_topic",
          "repeat",
          "end",
          "time_up",
          "begin_roleplay",
          "begin_station",
        ].includes(action)
      )
        return json({ error: "Valid sessionId and action are required" }, 400);
      if (
        body.studentText !== undefined &&
        (typeof body.studentText !== "string" ||
          body.studentText.length > 12000)
      )
        return json({ error: "Answer exceeds the turn limit" }, 400);
      if (
        body.topic !== undefined &&
        (typeof body.topic !== "string" || body.topic.length > 100)
      )
        return json({ error: "Invalid topic" }, 400);
      if (body.mode !== undefined && !["mock", "practice"].includes(body.mode))
        return json({ error: "Invalid practice mode" }, 400);
      if (
        body.expectedQuestionIndex !== undefined &&
        (!Number.isInteger(body.expectedQuestionIndex) ||
          body.expectedQuestionIndex < 0)
      )
        return json({ error: "Invalid station index" }, 400);
      if (
        body.stationSecondsLeft !== undefined &&
        (!Number.isInteger(body.stationSecondsLeft) ||
          body.stationSecondsLeft < 0 ||
          body.stationSecondsLeft > 7200)
      )
        return json({ error: "Invalid station time" }, 400);
      if (
        body.briefDelivery !== undefined &&
        body.briefDelivery !== "read" &&
        body.briefDelivery !== "aloud"
      )
        return json({ error: "Invalid brief choice" }, 400);
      // Preview features change only this candidate's own session, so only known names are kept.
      const preview = Array.isArray(body.preview)
        ? [...new Set((body.preview as unknown[]).filter((v): v is string => typeof v === "string" && SERVER_PREVIEW_FEATURES.includes(v)))]
        : [];
      if (
        body.turnId !== undefined &&
        (typeof body.turnId !== "string" ||
          !body.turnId.trim() ||
          body.turnId.length > 80)
      )
        return json({ error: "Invalid turn identifier" }, 400);

      const token = (req.headers.get("Authorization") || "").replace(
        "Bearer ",
        "",
      );
      const authClient = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
      const { data: userData, error: userErr } =
        await authClient.auth.getUser(token);
      if (userErr || !userData?.user)
        return json({ error: "Unauthorized" }, 401);
      userId = userData.user.id;

      const admin = createClient(supabaseUrl, supabaseServiceKey);
      const { data: session, error: sErr } = await admin
        .from("interview_sessions")
        .select(
          "id, user_id, interview_type, engine_state, engine_revision, status",
        )
        .eq("session_reference", sessionId)
        .maybeSingle();
      if (sErr)
        return json({ error: "Session service temporarily unavailable" }, 503);
      if (!session) return json({ error: "Session not found" }, 404);
      if (session.user_id !== userId) return json({ error: "Forbidden" }, 403);
      sessionDbId = session.id;
      if (session.status !== "active")
        return json({ error: "This session has ended" }, 409);

      const guestAllowed = await authorizeGuestInterview(admin, userData.user, session.id, 'brain');
      const interviewTypeId = session.interview_type as string;
      const pilot = getMedicinePilot(interviewTypeId);
      if (pilot) {
        const { data: isAdmin, error: adminError } = await authClient.rpc(
          "is_current_user_admin",
        );
        if (!guestAllowed && (adminError || isAdmin !== true))
          return json(
            { error: "Medicine draft pilots require administrator access" },
            403,
          );
        if (body.mode === "practice" || action === "switch_topic")
          return json(
            { error: "This pilot follows a complete planned circuit" },
            400,
          );
      }
      const practice = getMedicinePractice(interviewTypeId);
      if (interviewTypeId === FULL_MMI_MOCK.id && (action === 'switch_topic' || body.mode === 'practice')) return json({ error: 'The full MMI mock follows a complete six-station circuit.' }, 400);
      if (practice && (action === 'switch_topic' || body.mode === 'practice')) return json({ error: 'Focused practice follows one station in the selected topic.' }, 400);
      const subject = pilot || practice ? "medicine" : SUBJECT_BY_TYPE[interviewTypeId];
      const basePack = subject ? PACKS[subject] : undefined;
      if (!basePack)
        return json({ error: "This interview type is not engine-driven" }, 400);
      // Two Medicine interview TYPES share one subject/pack/bank but differ in station count and
      // timing — see subjects/medicine/schoolModes.ts for why (verified per-school MMI data).
      const schoolMode = getSchoolMode(interviewTypeId);
      const pack = interviewTypeId === FULL_MMI_MOCK.id ? packForFullMmiMock() : practice ? packForMedicinePractice(practice) : pilot
        ? packForMedicinePilot(pilot)
        : schoolMode
          ? { ...basePack, mockTargetQuestions: schoolMode.mockTargetQuestions, stationReadingSeconds: schoolMode.timingSeconds.prep }
          : basePack;

      if (body.turnId && session.engine_state?.lastTurn?.id === body.turnId) {
        const existing = session.engine_state as AgentState;
        return json({
          say: existing.lastTurn!.say,
          done: existing.done,
          uiState: uiStateOf(existing, pack, interviewTypeId),
        });
      }
      // Repeated starts must not erase an existing transcript or select a different circuit.
      if (action === "start" && session.engine_state) {
        const existing = session.engine_state as AgentState;
        // Rejoining after a refresh or a dropped connection: return the conversation so far and
        // recap Clara's last line. Nothing is recorded, so a rejoin never changes the interview.
        if (body.resume === true) {
          const transcript = (existing.transcript ?? [])
            .filter((t) => t && (t.role === "user" || t.role === "assistant") && typeof t.content === "string" && t.content.trim() && !/^\[.*\]$/.test(t.content.trim()))
            .slice(-120);
          const lastClara = [...transcript].reverse().find((t) => t.role === "assistant")?.content ?? "";
          return json({
            say: existing.done ? "" : `Welcome back. Let's carry on from where we were. ${lastClara}`.trim(),
            done: existing.done,
            uiState: uiStateOf(existing, pack, interviewTypeId),
            transcript,
            resumed: true,
          });
        }
        return json({
          say: "",
          done: existing.done,
          uiState: uiStateOf(existing, pack, interviewTypeId),
        });
      }

      // Paid MMI Practice interviews start only once get-anam-session-token has charged this session.
      const medicineCost = !session.engine_state && !guestAllowed ? medicineInterviewCost(interviewTypeId) : null;
      if (medicineCost !== null && medicineCost !== 0) {
        const { data: isAdmin, error: adminError } = await authClient.rpc("is_current_user_admin");
        if (adminError || isAdmin !== true) {
          if (medicineCost === "unavailable")
            return json({ error: "This practice format is no longer available" }, 403);
          const { data: charge, error: chargeError } = await admin
            .from("medicine_credit_ledger")
            .select("interview_type, refunded_at")
            .eq("session_id", session.id)
            .eq("reason", "interview")
            .maybeSingle();
          if (chargeError)
            return json({ error: "Session service temporarily unavailable" }, 503);
          if (!charge || charge.refunded_at || charge.interview_type !== interviewTypeId)
            return json(
              { error: "This interview needs Medicine credits. Start it again from your dashboard.", code: "medicine_credits_required" },
              402,
            );
        }
      }

      const deps = {
        bank: pilot
          ? (pilotBank as PilotQuestion[])
          : (await loadBank(admin, subject)).filter(question => !practice || question.topic === practice.topic),
        pack,
        chat,
      };
      let state: AgentState;
      if (!session.engine_state) {
        if (action !== "start")
          return json({ error: "Start the interview first" }, 409);
        const { data: profile } = await admin
          .from("profiles")
          .select("full_name, email")
          .eq("id", userId)
          .maybeSingle();
        const studentName = firstNameFrom(profile?.full_name, profile?.email ?? userData.user.email);
        if (pilot) {
          const { data: history, error: historyError } = await admin
            .from("interview_sessions")
            .select("engine_state")
            .eq("user_id", userId)
            .like("interview_type", "medicine-%-pilot")
            .neq("id", session.id)
            .order("created_at", { ascending: false })
            .limit(30);
          if (historyError)
            return json(
              { error: "Practice history unavailable; please retry" },
              503,
            );
          const seenIds = (history || []).flatMap(
            (row: any) => row.engine_state?.askedIds || [],
          );
          const planned = initialiseMedicinePilot(
            pilot,
            deps.bank as PilotQuestion[],
            { seed: Math.floor(Math.random() * 2 ** 31), seenIds, studentName },
          );
          if (!planned.ok)
            return json(
              {
                error: `No fresh complete circuit: ${planned.shortages.join(", ")}. The draft pool needs more reviewed coverage.`,
              },
              409,
            );
          state = planned.state;
        } else
          state = initAgentState({
            subject,
            mode: (body.mode as Mode) ?? "mock",
            topic: body.topic,
            pack,
            studentName,
          });
      } else {
        state = session.engine_state as AgentState;
      }
      // Fixed at the start so switching a preview mid-interview cannot half-change a session.
      if (!session.engine_state) state.preview = preview;
      // The candidate's choice of how station briefs are given, also fixed at the start. Only MMI
      // formats with reading time offer it; other formats keep their own timing.
      if (
        !session.engine_state &&
        body.briefDelivery &&
        (pack.stationReadingSeconds ?? 0) > 0 &&
        pack.subject === "medicine" &&
        pack.interviewStyle !== "academic"
      )
        state.briefDelivery = body.briefDelivery;
      // Interview Lab: an administrator replays a dated version or tests a draft, fixed at the start.
      if (!session.engine_state && body.lab !== undefined) {
        const labRequest = body.lab;
        if (
          !labRequest || typeof labRequest !== "object" || Array.isArray(labRequest) ||
          typeof labRequest.version !== "string" || labRequest.version.length > 40 ||
          (labRequest.draftId !== undefined && !isUuid(labRequest.draftId))
        )
          return json({ error: "Invalid lab settings" }, 400);
        const { data: isAdmin, error: adminError } = await authClient.rpc("is_current_user_admin");
        if (adminError || isAdmin !== true)
          return json({ error: "The Interview Lab requires administrator access" }, 403);
        let draft: LabDraft | null = null;
        if (labRequest.draftId) {
          const { data, error } = await admin
            .from("interview_lab_drafts")
            .select("id,name,platform,base_version,behaviour,opening_line,closing_line,extra_instructions")
            .eq("id", labRequest.draftId)
            .maybeSingle();
          if (error || !data) return json({ error: "Lab draft not found" }, 404);
          draft = data as LabDraft;
        }
        const resolved = resolveLab(labRequest.version, draft);
        if (!resolved) return json({ error: "Unknown lab version" }, 400);
        state.behaviour = resolved.behaviour;
        state.lab = resolved.lab;
      }

      const result = await advanceAgent(state, body as any, deps);
      if (body.turnId)
        result.state.lastTurn = { id: body.turnId, say: result.say };

      const { data: saved, error: saveError } = await admin
        .from("interview_sessions")
        .update({
          engine_revision: session.engine_revision + 1,
          engine_state: result.state,
          evidence: result.state.evidence,
          mode: result.state.mode,
          subject: result.state.subject,
          last_activity_at: new Date().toISOString(),
        })
        .eq("id", session.id)
        .eq("status", "active")
        .eq("engine_revision", session.engine_revision)
        .select("id")
        .maybeSingle();
      if (saveError) throw saveError;
      if (!saved)
        return json(
          { error: "Another turn changed this session. Please retry." },
          409,
        );

      const response: BrainResponse = {
        say: result.say,
        done: result.done,
        uiState: uiStateOf(result.state, pack, interviewTypeId),
      };
      return json(response);
    } catch (err) {
      if (err instanceof HttpError) throw err;
      if (err instanceof InterviewResponseUnavailable) return json({ error: err.message }, 503);
      console.error("interview-brain error:", (err as Error)?.message || err);
      logAppEvent("edge:interview-brain", {
        level: "error",
        eventType: "unhandled_exception",
        message: (err as Error)?.message || String(err),
        userId,
        interviewSessionId: sessionDbId,
        requestId,
        metadata: { stack: (err as Error)?.stack },
      }).catch(() => {});
      return json({ error: "Internal server error" }, 500);
    }
  }, { allowGuests: true }),
);
