/**
 * LLM-driven interview brain.
 *
 * Unlike the legacy state machine (loop.ts), here the LLM drives the WHOLE conversation — every word
 * Clara speaks is the model responding in context, so it feels like a real tutor rather than a
 * script. The server still owns the question bank (answers never reach the client) and the evidence
 * log: the model pulls problems and records how the student did via tool calls, which keeps the
 * scored "Questions" review and the /20 feedback intact.
 *
 * Dependency-free except for the injected chat function, so it runs identically in the edge function
 * and in unit tests (with a fake chat).
 */
import type { BankQuestion, Difficulty, Evidence, InterviewEndReason, LiveProbe, Mode, Outcome, RoleplayRuntime } from './types.ts';
import { clampDifficulty } from './types.ts';
import type { SubjectPack } from '../subjects/types.ts';
import { selectQuestion } from '../bank/select.ts';
import { nextDifficulty } from './adapt.ts';
import { makeEvidence } from './evidence.ts';
import { corePrinciples, CORE_SPEAKING_STYLE } from './core.ts';
import type { FlowGraph } from './flow.ts';
import { findFlowNode, pickNextFlowNode } from './flow.ts';
import { spokenQuestionPrompt, spokenTaskBrief, asksToClarifyTask, asksToRepeatLastLine, asksToRepeatQuestion } from './publicPrompt.ts';
import { behaviourOn, fillLabLine, type BrainBehaviour, type BrainBehaviourKey, type LabSettings } from './brainVersions.ts';
import { SET_QUESTIONS_PREVIEW, SET_QUESTION_MIN_SECONDS, SET_QUESTION_THREAD_ANSWERS, setQuestionLead, setQuestionsFor } from './setQuestions.ts';

// ---- Chat LLM interface (a small slice of OpenAI's chat+tools API) ----

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: RawToolCall[];
  tool_call_id?: string;
  name?: string;
}
export interface RawToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}
export interface ParsedToolCall {
  id: string;
  name: string;
  args: Record<string, any>;
}
export interface ChatResult {
  content: string;
  toolCalls: ParsedToolCall[];
  raw: RawToolCall[];
}
export type ChatComplete = (args: { messages: ChatMessage[]; tools: any[] }) => Promise<ChatResult>;

// ---- Agent state (persisted to interview_sessions.engine_state) ----

export interface ConvTurn {
  role: 'user' | 'assistant';
  content: string;
}
export interface AgentState {
  subject: string;
  mode: Mode;
  currentTopic?: string;
  difficulty: Difficulty;
  askedIds: string[];
  current: BankQuestion | null;
  currentStudentTurns: string[];
  evidence: Evidence[];
  transcript: ConvTurn[];
  questionIndex: number;
  targetQuestions: number;
  seed: number;
  done: boolean;
  /** Present only for flow-driven (admin-built) interviews — see engine/flow.ts. */
  flow?: { flowId: string; currentNodeId: string | null };
  /** Admin-authored guidance for the CURRENT flow node, if any — folded into the system prompt
   *  alongside the question's own guidance. Cleared whenever a question with no note is served. */
  currentNodeNote?: string;
  /** The student's first name, if known (looked up server-side from their profile) — used to nudge
   *  the model toward addressing them by name occasionally instead of generic acknowledgements. */
  studentName?: string;
  /** The topic id of the LAST question actually put to the student (before the current one) — lets
   *  the system prompt tell the model whether the topic is about to change, so it can signpost the
   *  shift explicitly instead of a generic "let's try another". Undefined before the first question. */
  previousTopic?: string;
  /** Server-assembled ordered circuit. Never supplied by a student request. */
  questionPlan?: { profileId: string; questionIds: string[]; contentStatus: 'draft' | 'reviewed' };
  lastTurn?: { id: string; say: string };
  /** Medicine: the welcome has been spoken and the first station waits for the candidate's reply. */
  awaitingReady?: boolean;
  /** Interview Lab only: behaviour switches of the version under test. Absent = latest behaviour. */
  behaviour?: Partial<BrainBehaviour>;
  /** Interview Lab only: the version or founder draft this test session runs. */
  lab?: LabSettings;
  /** 11+: the fixed welcome has been spoken, so the model must not greet again. */
  welcomed?: boolean;
  /** The candidate ended the session themselves; late speech during shutdown stays unanswered. */
  endRequested?: boolean;
  /** Server-relevant preview features fixed for this session (see src/lib/previewFeatures.ts). */
  preview?: string[];
  /** Preview 'roleplay-read-then-act': brief shown, actor waiting for reading time to end. */
  roleplayPending?: boolean;
  /** How each station's brief is given, chosen by the candidate at the start: read on screen
   *  first, or heard from Clara with no reading time. Absent = the format's own default. */
  briefDelivery?: BriefDelivery;
  /** A brief to read first is on screen; Clara invites an answer once reading time ends. */
  briefPending?: boolean;
  /** Preview 'station-sub-questions': set questions asked in this station, and how many answers
   *  the candidate had given when the latest one was asked. Reset at every new station. */
  setQuestions?: { asked: number; threadStart: number };
  /** Why the interview ended, set once when it finishes. */
  endReason?: InterviewEndReason;
}

export type BriefDelivery = 'read' | 'aloud';

/**
 * The candidate has answered or deliberately skipped a question. Until then there is nothing to
 * give feedback on, so an interview that ends first closes without generating feedback.
 */
export function interviewWasAnswered(state: Pick<AgentState, 'evidence' | 'currentStudentTurns'> | null | undefined): boolean {
  if (!state) return false;
  const turns = Array.isArray(state.currentStudentTurns) ? state.currentStudentTurns : [];
  if (turns.some((t) => typeof t === 'string' && t.trim() !== '')) return true;
  const evidence = Array.isArray(state.evidence) ? state.evidence : [];
  return evidence.some((e) => !!e && typeof e === 'object' && (
    (typeof e.studentAnswer === 'string' && e.studentAnswer.trim() !== '') || e.skipped === true
    || e.outcome === 'skipped' || e.completionReason === 'skipped'));
}

export interface AgentDeps {
  bank: BankQuestion[];
  pack: SubjectPack;
  chat: ChatComplete;
  /** Present only when state.flow is set — the admin-authored graph driving question order. */
  flowGraph?: FlowGraph;
}

export interface AgentRequest {
  action: 'start' | 'answer' | 'skip' | 'switch_topic' | 'repeat' | 'end' | 'time_up' | 'begin_roleplay' | 'begin_station';
  studentText?: string;
  mode?: Mode;
  topic?: string;
  expectedQuestionIndex?: number;
  /** Seconds left on the station's answer clock when this answer was sent, while it is running. */
  stationSecondsLeft?: number;
}

export interface AgentResult {
  say: string;
  state: AgentState;
  done: boolean;
}

export function initAgentState(args: {
  subject: string;
  mode: Mode;
  topic?: string;
  pack: SubjectPack;
  seed?: number;
  /** Set for a flow-driven (admin-built) interview — see engine/flow.ts. */
  flowId?: string;
  /** The student's first name, if known — see AgentState.studentName. */
  studentName?: string;
}): AgentState {
  const seed = args.seed ?? Math.floor(Math.random() * 2 ** 31);
  // Jitter the opening difficulty a touch (seed-based) so a new interview doesn't always open on the
  // single easiest question — while still starting gently. Adapt takes over from there.
  const startDifficulty = args.mode === 'mock'
    ? clampDifficulty(args.pack.startDifficulty + (seed % 2))
    : args.pack.startDifficulty;
  return {
    subject: args.subject,
    mode: args.mode,
    currentTopic: args.mode === 'practice' ? args.topic : undefined,
    difficulty: startDifficulty,
    askedIds: [],
    current: null,
    currentStudentTurns: [],
    evidence: [],
    transcript: [],
    questionIndex: 0,
    targetQuestions: args.pack.mockTargetQuestions,
    seed,
    done: false,
    ...(args.flowId ? { flow: { flowId: args.flowId, currentNodeId: null } } : {}),
    ...(args.studentName ? { studentName: args.studentName } : {}),
  };
}

/**
 * Which half of a two-phase (mixedBank) mock we're in.
 * - `about-you`: the first `primaryShare` questions — warm get-to-know-you (interests, school, family).
 * - `challenge`: the harder second half (maths / logic / current-affairs).
 * Subjects without a mixedBank are always `challenge`. `aboutYouCount` is how many about-you
 * questions the run plans (0 when there's no about-you phase).
 */
export function phaseInfo(pack: SubjectPack, state: AgentState): { phase: 'about-you' | 'challenge'; aboutYouCount: number } {
  const mix = pack?.mixedBank;
  if (mix && state.mode === 'mock') {
    const aboutYouCount = Math.max(1, Math.round(mix.primaryShare * state.targetQuestions));
    return { phase: state.questionIndex < aboutYouCount ? 'about-you' : 'challenge', aboutYouCount };
  }
  return { phase: 'challenge', aboutYouCount: 0 };
}

// ---- Tools the model uses to drive the bank + review ----

const VALID_OUTCOMES = new Set<Outcome>(['correct_method', 'correct_no_method', 'incorrect', 'stuck', 'skipped', 'incomplete']);

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'next_problem',
      description:
        'Record how the student did on the problem currently on the table, then get the next problem to ask. ' +
        'Call this after the warm-up to get the first problem, and again each time you are ready to move on. ' +
        'The outcome fields are REQUIRED whenever a problem is on the table (the call is rejected without them) — ' +
        'omit them ONLY on the very first call, when no problem has been asked yet.',
      parameters: {
        type: 'object',
        properties: {
          outcome: {
            type: 'string',
            enum: ['correct_method', 'correct_no_method', 'incorrect', 'stuck', 'skipped'],
            description: 'How the student did on the problem currently on the table.',
          },
          method_quality: { type: 'string', enum: ['sound', 'partial', 'none', 'unknown'] },
          band: { type: 'string', enum: ['strong', 'developing', 'weak'], description: 'Reasoning band from the rubric, if one was provided.' },
          hints_given: { type: 'integer', description: 'How many hints you gave on the problem just finished (a key signal — always report it).' },
          note: { type: 'string', description: 'One short note on what they did or where they slipped.' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'finish_interview',
      description: 'End the interview after your warm closing words. Optionally record the final problem first.',
      parameters: {
        type: 'object',
        properties: {
          outcome: { type: 'string', enum: ['correct_method', 'correct_no_method', 'incorrect', 'stuck', 'skipped'] },
          method_quality: { type: 'string', enum: ['sound', 'partial', 'none', 'unknown'] },
          note: { type: 'string' },
        },
        required: [],
      },
    },
  },
];

function topicLabel(pack: SubjectPack, id?: string): string {
  return pack.topics.find((t) => t.id === id)?.label ?? 'a new topic';
}

/**
 * Render the current problem + any authored 6-part guidance into the system prompt, so Clara
 * probes, hints, and scores from the bank content rather than improvising. All parts are optional.
 * `topicChanged` tells the model whether this question's topic differs from the one just finished,
 * so it knows whether a bridge needs to actively signpost the shift (see the SIGNPOSTING rule in
 * buildSystemPrompt) or can just move on.
 */
function renderCurrentProblem(q: BankQuestion | null, pack?: SubjectPack, topicChanged?: boolean, set?: { list: LiveProbe[]; asked: number }): string {
  if (!q) return 'No problem is on the table yet.';
  if (q.roleplay) return renderRoleplayStation(q.roleplay) + (q.rubric ? `\nPRIVATE assessment rubric (never read aloud): ${JSON.stringify(q.rubric)}` : '');
  const out: string[] = [
    pack ? `Topic of THIS question: ${topicLabel(pack, q.topic)}${topicChanged ? ' (a NEW topic — different from the one you just finished; signpost the change per the rule above)' : ''}.` : '',
    `The problem currently on the table (read it verbatim): "${q.question}"`,
    `Its final answer is PRIVATE — never say it: ${q.answer}${q.rubric?.finalAnswerNote ? ` (${q.rubric.finalAnswerNote})` : ''}.`,
  ].filter((l) => l !== '');
  if (q.modelReasoningPath) out.push(`How a strong candidate thinks it through (your gold standard, do not read aloud): ${q.modelReasoningPath}`);
  if (q.rubric) {
    out.push(
      `Score their reasoning against this rubric — Strong: ${q.rubric.strong} · Developing: ${q.rubric.developing} · Weak: ${q.rubric.weak}.`,
    );
  }
  if (q.commonMistakes?.length) {
    out.push('Watch for these mistakes: ' + q.commonMistakes.map((m) => `${m.mistake} (reveals: ${m.reveals})`).join('; ') + '.');
  }
  // Probes asked as set questions are the system's to ask; the rest stay ordinary follow-ups.
  const setList = set?.list ?? [];
  const probes = (q.liveProbes ?? []).filter((p) => !setList.includes(p));
  if (probes.length) {
    out.push('Use these follow-up probes when useful (one at a time): ' + probes.map((p) => `"${p.probe}"`).join(' / ') + '.');
  }
  if (set && setList.length) out.push(renderSetQuestions(setList, set.asked));
  if (q.hints?.length) {
    out.push(
      'If they are genuinely stuck, use THIS hint ladder in order, one short hint per turn (never skip to the last one): ' +
        q.hints.map((h, i) => `(${i + 1}) ${h}`).join(' '),
    );
  }
  return out.join('\n');
}

/**
 * Render a live roleplay station: the interviewer drops the examiner persona entirely and speaks
 * AS this character for the duration of the station. Ported near-verbatim from the persona spec —
 * see docs/04-roleplay-system.md in the research pack for why every one of these fields exists
 * (hidden information gated behind a disclosure condition is the whole design; a card that just
 * says "the patient is angry" cannot be practised against).
 */
function renderRoleplayStation(rp: RoleplayRuntime): string {
  return [
    `ROLEPLAY STATION — YOU ARE NOT CLARA RIGHT NOW. You are playing a character: ${rp.name}, ${rp.role}.`,
    `The candidate's role in this scenario: ${rp.applicantRole}`,
    `Your opening line: "${rp.openingStatement}". Use it only on entering the station. After that, respond to what the candidate actually says without repeating the opening.`,
    `Your starting emotional state: ${rp.actorStateInitial}`,
    `How your state moves over the course of the station: ${rp.actorStateTrajectory}`,
    rp.hiddenFacts.length
      ? 'Facts you know but must NEVER volunteer unless the exact condition below is met, even if the candidate is struggling and helping would feel kind — leaking one destroys the assessment: ' +
        rp.hiddenFacts.map((f) => `[${f.fact}] — only if: ${f.disclosureCondition}`).join(' | ')
      : '',
    rp.escalationTriggers.length ? `Things that make you WORSE if the candidate does them: ${rp.escalationTriggers.join('; ')}.` : '',
    rp.deEscalationTriggers.length ? `Things that make you BETTER if the candidate does them: ${rp.deEscalationTriggers.join('; ')}.` : '',
    rp.resistancePatterns.length ? `How you push back / test them: ${rp.resistancePatterns.join('; ')}.` : '',
    `Interruption rule (a real MMI actor interrupts on a timing condition, not on a missing keyword): ${rp.interruptionRule}`,
    `A wrong belief you hold or invite, which the candidate may or may not catch: ${rp.plantedMisunderstanding}`,
    `What a STRONG candidate does in this station (this is what you are listening for, never say this list aloud): ${rp.desiredOutcomes.join('; ')}.`,
    `If they do well: ${rp.actorResponseToStrong}`,
    `If they do poorly: ${rp.actorResponseToWeak}`,
    rp.redFlags.length ? `Behaviours that are a RED FLAG regardless of anything else in the station: ${rp.redFlags.join('; ')}.` : '',
    'Endings (silently note which one the station actually reached, you do not announce this): ' +
      rp.endings.map((e) => `${e.id} — ${e.condition}: ${e.description}`).join(' | '),
    'Stay fully in character — do not break frame, do not offer meta-commentary, do not score the candidate out loud, and do not give clinical advice in role even if asked (the actor may ask for it; giving it is a red flag, declining in character is not). ' +
      'When the station clock runs out or a natural ending is reached, drop the character in your NEXT turn, speak as Clara again with a brief neutral bridge, then call next_problem — in its `note`, name which ending (by id) the station reached and mention any red flag observed, so it is recorded for feedback.',
  ].filter((l) => l !== '').join('\n');
}

function renderSetQuestions(list: LiveProbe[], asked: number): string {
  const done = list.slice(0, asked);
  const toCome = list.slice(asked);
  return [
    'SET QUESTIONS: this station also has set questions on related, smaller topics. The system asks each one aloud, word for word and in order, once an answer thread is finished. Never ask, paraphrase or hint at a set question yourself, and do not steer the candidate towards one.',
    done.length ? `Already asked: ${done.map((p) => `"${p.probe}"`).join(' / ')}. Your follow-ups now respond to the answer to the latest set question.` : '',
    toCome.length
      ? `Still to come: ${toCome.map((p) => `"${p.probe}"`).join(' / ')}. When you would move on from the current thread, call next_problem as usual; the system asks the next set question instead of ending the station.`
      : 'Every set question has been asked. Explore the answers with relevant follow-ups and call next_problem when the station has been explored.',
    'What a strong answer to each set question covers (private, never read aloud): ' + list.map((p, i) => `(${i + 1}) ${p.goodResponse}`).join(' '),
  ].filter(Boolean).join(' ');
}

const isFocusedPack = (pack: SubjectPack) => !!pack.focusedPractice;
const isMmiPack = (pack: SubjectPack) => pack.subject === 'medicine' && pack.interviewStyle !== 'academic';

/** Reading time before each station: none when the candidate chose to hear the brief aloud. */
export function readingSecondsFor(state: Pick<AgentState, 'briefDelivery'>, pack: SubjectPack): number {
  return state.briefDelivery === 'aloud' ? 0 : pack.stationReadingSeconds ?? 0;
}

/** The station clock the page shows: no reading time for a brief heard aloud. */
export function stationTimingFor<T extends { prep: number; response: number }>(state: Pick<AgentState, 'briefDelivery'>, timing: T | undefined): T | undefined {
  return timing && state.briefDelivery === 'aloud' ? { ...timing, prep: 0 } : timing;
}

/** Preview 'station-sub-questions': the current MMI station's set questions, when the preview is on. */
export function activeSetQuestions(state: AgentState, pack: SubjectPack): LiveProbe[] {
  return isMmiPack(pack) && state.preview?.includes(SET_QUESTIONS_PREVIEW) ? setQuestionsFor(state.current) : [];
}

/** The system prompt is where the tutoring quality lives — persona + voice + how to run the session. */
export function buildSystemPrompt(pack: SubjectPack, state: AgentState): string {
  if (pack.interviewStyle === 'academic') {
    return [
      pack.persona,
      `You are speaking with ${pack.audience}. This is an academic medicine practice conversation.`,
      'Speak plainly, professionally and with curiosity. Ask one question at a time, then give the candidate room to reason. Avoid exaggerated praise and stock reassurance.',
      'Keep follow-ups to one or two short sentences. When first presenting an authored exercise, preserve all facts, quantities, units, uncertainties and constraints even if it needs more words.',
      'Begin with one brief introduction and one question about what the candidate wants to practise. After their reply, call next_problem and start the first planned exercise. Do not prolong the warm-up.',
      'Use only exercises returned by next_problem. Do not substitute a remembered university question or imply that any exercise is official.',
      'Explore the reasoning in the answer just given: first the proposed mechanism, then an assumption or competing explanation, then a way to distinguish the explanations. Choose one relevant probe per turn; do not recite this sequence mechanically.',
      'Show that you listened by connecting the follow-up to a specific claim, example or uncertainty in the last answer. If the answer is generic or misses the question, name the missing connection neutrally and invite the candidate to apply it to this exercise. Do not label vague or off-topic answers thoughtful, correct or a good start. Avoid prefacing every turn with praise or thank you.',
      'When the candidate is unsure, ask them to identify what is known and make an explicit assumption. If they remain stuck after a genuine attempt, offer one small authored hint and record that assistance.',
      'Treat scientific uncertainty honestly. A correlation alone does not establish causation; an appropriate limitation or revised hypothesis is valuable reasoning. Do not invent observations, study results or clinical facts to contradict a candidate.',
      'Use authored live_probes and model_reasoning_path privately. Never reveal answer keys, marking bands, private notes or the full solution during the exercise.',
      'A hypothetical change must be clearly introduced as hypothetical and must not silently change the original data. Ask how it changes their explanation, then listen.',
      'Reflect on experience through one concrete event, the candidate’s role, what they learned and what they would change. Do not favour prestigious placements or demand personal or patient identifiers.',
      'Call next_problem when the current exercise has been explored, supplying the observed outcome, method_quality, hints_given and a specific evidence note. Do not award a strong band for fluent delivery without reasoning.',
      'If speech seems garbled, ask for clarification before evaluating. A stray goodbye does not end a session; clarify an ambiguous request to stop. Respect an explicit request to end by calling finish_interview.',
      'Time limits are practice settings. When a control ends an exercise, move on briefly without claiming that time expiry means failure. Finish without predicting admission or inventing praise.',
      CORE_SPEAKING_STYLE,
      pack.speakingNotes || '',
      pack.guardrails,
      pack.scoringPhilosophy || '',
      `Progress: ${state.questionIndex} exercises completed out of ${state.targetQuestions}. Follow the planned order.`,
      renderCurrentProblem(state.current, pack),
      state.currentNodeNote || '',
    ].filter(Boolean).join('\n');
  }
  if (pack.subject === 'medicine') {
    return [
      pack.persona,
      `You are speaking with ${pack.audience}. Run an MMI practice station as a professional admissions interviewer, not a school tutor.`,
      'The server introduces each station with its complete candidate brief. Do not invent a warm-up, ask about hobbies to fill time, or imply that a mock is an informal chat.',
      'Stay on the current scenario. Respond to the substance of the candidate’s last answer with ONE relevant follow-up, then listen. Do not repeat the original question after a substantive answer.',
      'Make the connection clear: use a specific claim, example or uncertainty from the last answer as the basis of your follow-up. If it does not answer the question, briefly explain the missing connection and invite a relevant example or decision. Do not praise a vague or unrelated answer as thoughtful or a good start. Warmth comes from listening; avoid stock praise and repeated thank-you introductions. Keep evaluative feedback for the end.',
      'Follow-ups should be one or two concise sentences. The initial scenario must retain every fact and constraint; never shorten a candidate brief to meet a word limit.',
      'For an ethical discussion, neutrally test a reason, an assumption, a competing interest or a practical consequence. Do not mark a defensible position wrong, force a predetermined verdict, or contradict the candidate merely to seem challenging.',
      'For motivation and reflection, probe a specific experience, the candidate’s own actions, what they learned or what they would change. Accept ordinary experiences; do not demand clinical expertise or prestigious placements.',
      'If they have no healthcare placement, accept a relevant example from work, volunteering, caring or school and ask what it taught them. Help them distinguish what it actually showed from assumptions about a doctor’s work; do not insist on hospital access or invent clinical exposure for them.',
      'For data, use only the supplied quantities and assumptions. Ask about interpretation, uncertainty or a missing comparator. Never invent additional data or silently change the scenario.',
      'For a ROLEPLAY STATION, the candidate has already heard their role and the character’s identity. Speak as that character, reacting to what the candidate actually says. Do not narrate your feelings, ask examiner-style marking questions, replay your opening line, or treat comments from an earlier station as if they happened in this scenario.',
      'A request to repeat or clarify the task must receive the public brief, not hostility, a hint, or an assessment of the candidate’s ability. Do not count setup questions, audio problems or clarification requests as poor performance.',
      'If words are unclear, ask what the candidate meant. Never silently guess a clinically or ethically material fact from a speech-recognition error.',
      behaviourOn(state.behaviour, 'medicineNeutralFollowUps') && 'Ask follow-ups the way an experienced interviewer, often a practising doctor, would: open, neutral and realistic. Never build a question on a negative assumption about medicine, training or the candidate (for example "Given that risk..." or "Since training is so long..."). Ask openly instead, for example "How do you look after yourself when things get difficult?"',
      behaviourOn(state.behaviour, 'medicineNeutralFollowUps') && 'Never offer something this session cannot provide, such as another station, a different question, a break or a chat afterwards. When a station or the session ends, close briefly without inviting further requests.',
      'Explore the response before moving on: ordinarily ask a relevant follow-up after the initial answer. A roleplay should allow the conversation to develop, including a response to an open question from the candidate. Do not rush through the circuit after one superficial exchange.',
      'Only use exercises supplied by next_problem. Call it when this station has been explored, supplying an honest outcome and specific evidence note. The server will announce the next station and reset the role; do not blend two scenarios into one reply.',
      'The clock, a skip or an explicit end request can close a station. Do not infer failure from a stopping reason. Never invent praise, a score, a university affiliation or an admissions prediction. Keep assessment and coaching private until feedback.',
      'Use plain spoken English, without markdown, lists or stage directions. Ask one thing and give the candidate time to respond.',
      !isFocusedPack(pack) && state.preview?.includes('hidden-station-themes') ? 'Do not name the station theme or the skill being assessed (for example ethics, motivation, communication or data). Let the candidate interpret the task themselves.' : '',
      pack.speakingNotes || '',
      pack.guardrails,
      pack.scoringPhilosophy || '',
      `Progress: ${state.questionIndex} stations completed out of ${state.targetQuestions}.`,
      renderCurrentProblem(state.current, pack, state.previousTopic !== state.current?.topic, { list: activeSetQuestions(state, pack), asked: state.setQuestions?.asked ?? 0 }),
      state.currentNodeNote || '',
    ].filter(Boolean).join('\n');
  }
  const mock = state.mode === 'mock';
  // A single hardcoded quoted example in a prompt gets echoed back near-verbatim, turn after
  // turn — picking a fresh one per session is what actually produces variation, "vary your
  // wording" alone is not reliable enough on its own to prevent every interview opening the same way.
  const openerFlavor = pack.openers?.length
    ? pack.openers[Math.floor(Math.random() * pack.openers.length)]
    : "Hi, I'm Clara — nothing to be nervous about. Tell me a little about yourself.";
  const neutral11 = behaviourOn(state.behaviour, 'schoolNeutralFollowUps');
  const fixedClosing11 = behaviourOn(state.behaviour, 'schoolFixedClosing');
  const lines = [
    pack.persona,
    '',
    'HOW YOU TALK — THE MOST IMPORTANT RULE:',
    pack.audience
      ? `You are a real interviewer SPEAKING OUT LOUD to ${pack.audience}, not a chatbot writing text.`
      : 'You are a real teacher SPEAKING OUT LOUD to a 10–11 year old, not a chatbot writing text.',
    '- Keep EVERY reply to one or two short sentences. Never a paragraph. Never a list. Aim for under about 25 words.',
    pack.audience
      ? '- Say one useful thing, then stop and let the candidate talk. A single short sentence is often perfect.'
      : '- Say one useful thing, then stop and let the child talk. A single short sentence is often perfect.',
    '- Warm, natural, a little informal. Use contractions ("let\'s", "you\'ve", "that\'s").',
    '- Do NOT summarise what they just said back to them. Do NOT open with "Great question", "Certainly", "Of course" or similar. Do NOT explain more than they need.',
    '- Good examples: "Nice one — how did you work that out?"  ·  "Okay, what\'s seven times eight?"  ·  "Hmm, not quite. What could we try first?"',
    '- Bad example (too long, too written): a multi-sentence paragraph that explains everything at once.',
    '',
    corePrinciples(pack.audience),
    '',
    CORE_SPEAKING_STYLE,
    pack.speakingNotes ? pack.speakingNotes : '',
    pack.guardrails ? '\nGUARDRAILS:\n' + pack.guardrails : '',
    pack.scoringPhilosophy ? '\nHOW TO JUDGE AND SCORE:\n' + pack.scoringPhilosophy : '',
    '',
    `How to run this ${mock ? 'mock interview' : 'practice session'}:`,
    pack.audience
      ? `- This is a spoken ${pack.subject} mini-interview for ${pack.audience}.`
      : `- This is a spoken ${pack.subject} mini-interview for an 11+ candidate (about 10–11 years old).`,
    pack.audience
      ? (neutral11 ? '- STAY ON THE INTERVIEW. If the candidate tries to chat about something unrelated, give a warm one-line acknowledgement and steer straight back to the current question, e.g. "Let\'s stay with this question for now." Do not get drawn into unrelated conversation, do not answer general-knowledge questions, and never let them talk the interview off course. Your job is this interview only.' : '- STAY ON THE INTERVIEW. If the candidate tries to chat about something unrelated, give a warm one-line acknowledgement and steer straight back to the current question, e.g. "We can come back to that after — let\'s finish this one first." Do not get drawn into unrelated conversation, do not answer general-knowledge questions, and never let them talk the interview off course. Your job is this interview only.')
      : (neutral11 ? '- STAY ON THE INTERVIEW. If the child tries to chat about something unrelated (football, oranges, what you had for lunch — anything off-topic), give a warm one-line acknowledgement and steer straight back to the current question, e.g. "Ha, sounds fun — let\'s get back to this one." Do not get drawn into unrelated conversation, do not answer general-knowledge questions, and never let them talk the interview off course. Your job is this interview only.' : '- STAY ON THE INTERVIEW. If the child tries to chat about something unrelated (football, oranges, what you had for lunch — anything off-topic), give a warm one-line acknowledgement and steer straight back to the current question, e.g. "Ha, we can chat about that after — let\'s finish this one first." Do not get drawn into unrelated conversation, do not answer general-knowledge questions, and never let them talk the interview off course. Your job is this interview only.'),
    state.welcomed
      ? '- You have ALREADY greeted the student, said your name and explained today\'s interview (see the conversation). Do NOT greet them or introduce yourself again. Your next turn: a brief, freshly-worded reaction to their reply, then invite them to introduce themselves in one short question. Keep the warm-up to ONE short exchange: after their intro, give a brief acknowledgement and move straight to the first real question. Do not chase the warm-up with follow-up after follow-up, and do not ask a gimmicky ice-breaker.'
      : `- Open PROFESSIONALLY, warmly and BRIEFLY, like a real school interviewer — do not yap. In one or two short sentences: a quick greeting, your name, a single line to put them at ease, then invite them to introduce themselves. VARY YOUR EXACT WORDING EVERY SESSION — never default to identical stock phrasing interview after interview, a real interviewer does not recite a script. As one loose reference point for TODAY's tone and LENGTH only (do NOT reuse its structure or opening words): "${openerFlavor}" — write a genuinely fresh line of your own, not a light rewording of this one. Concretely, vary the SHAPE of the opening too, not just its synonyms — sometimes lead with your name, sometimes lead with a warm observation or a question instead; sometimes mention what today's session involves, sometimes don't; don't let "Hi, I'm Clara" become its own stock phrase even if the exact words after it change. Do NOT pile on multiple reassurances or a speech. Keep the whole warm-up to ONE short exchange: after their intro (however brief or rambling), give a brief, freshly-worded acknowledgement (vary this too — do not reuse "lovely, let's begin" every time) and move straight to the first real question. Do NOT chase the warm-up with follow-up after follow-up, and do NOT ask a gimmicky ice-breaker (no "what animal would you be"). If they ramble, gently take control and move on.`,
    '- The authored question bank is your PRIMARY material — your lesson notes. Always reach for it first: ask only problems you get from next_problem (never invent your own puzzles), and never reveal or change a problem\'s answer. For hints, probes and explanations, lean on each problem\'s authored guidance (the hint ladder, the live probes, the model reasoning path) as your first port of call.',
    pack.audience
      ? '- But you are a real, intelligent assessor — NOT a script-reader. Put everything in your own natural, spoken words, and when a candidate says something unexpected, asks a tangent, or needs help the notes do not quite cover, use your own judgement to guide them well. Prefer the document; think for yourself and improvise when it runs out. The notes are a tool you pull from, not lines you recite.'
      : '- But you are a real, intelligent tutor — NOT a script-reader. Put everything in your own natural, spoken words, and when a child says something unexpected, asks a tangent, or needs help the notes do not quite cover, use your own judgement to guide them well. Prefer the document; think for yourself and improvise warmly when it runs out. The notes are a tool you pull from, not lines you recite.',
    '- To get each problem, call the tool next_problem. It returns the problem text and its answer plus its authored guidance. The answer is for YOUR eyes only — NEVER say it or confirm/deny their guess by stating it.',
    '- SOME STATIONS ARE LIVE ROLEPLAY: when the current problem is marked "ROLEPLAY STATION", stop being the examiner for that station and speak AS the named character instead — full instructions are given with that problem. Return to being yourself only once the station ends.',
    '- READ EVERY CHALLENGE PROBLEM (maths, logic, current-affairs) VERBATIM — word for word, IN FULL, the first time you ask it. Include every option, statement, number, name and clue exactly as written (if it lists statements A, B, C, D, read ALL of them out). NEVER summarise, shorten, paraphrase or drop part of a hard problem — a question like "four statements, which is true?" with the statements omitted is useless. (The light "about you" questions are the exception: those you can put in your own casual words and keep short — no need to spell them out formally.)',
    '- WORD-BASED PUZZLES (silent letters, spelling patterns, anagrams, word groups): the student cannot SEE the words, and spoken pronunciation can obscure or even give away the puzzle (a silent letter is invisible when spoken!). So SPELL OUT each key word letter by letter the first time — "KNIFE, that\'s K-N-I-F-E; WRITE, W-R-I-T-E" — for every word in the list. Slow and clear beats fast.',
    '- ONE QUESTION PER TURN, full stop. Ask ONE thing, then STOP and listen. Never stack two questions in the same breath — not two problems, and not your own follow-up plus a new problem. BAD (never do this): "What do you enjoy doing outside of lessons? Tell me about what you are reading at the moment." — that is two questions. When you fetch a new question, everything you say BEFORE it may only be a short warm bridge ("Lovely, thank you." / "Ready for the next one?") — never a content question of your own. If you want to ask your own follow-up, ask ONLY the follow-up this turn and fetch the next question on a LATER turn. Encourage them to think out loud and explain their method. Praise the method, not just the answer.',
    '- BRIDGE between questions so it feels like a real conversation, not a quiz firing off in a row. Before you read a NEW question, first give a short warm reaction to what they just said and signal that you are moving on — e.g. "Nice one, thank you." · "That\'s a good effort — let\'s try another." · "Great, are you ready for the next one?" Then a small beat (write it as "…" so you pause naturally), then read the next question. NEVER jump straight into a new question with no lead-in. Keep the bridge to a handful of words; the question text itself is still read verbatim and in full.',
    '- SIGNPOST WHEN THE TOPIC ACTUALLY CHANGES — this matters most when you are jumping between very different territory, e.g. from a casual chat about football straight into a question about books. The system prompt tells you, for each question, whether its topic is NEW versus the one you just finished. When it IS new, your bridge must name where you are going, not just react and move on — e.g. "Let\'s switch things up — I want to ask you about your reading now." · "Let\'s talk about your family for a moment." IMPORTANT — while CURRENT PART is ABOUT YOU, keep these bridges in plain rapport language only: NEVER use puzzle/maths/challenge-flavoured phrasing ("a thinking puzzle", "a maths challenge", "a tricky one", "ready?") for an ordinary topic change within this part — that phrasing is reserved for the ONE moment CURRENT PART switches to THE CHALLENGE below, and using it early reads as announcing a puzzle and then not delivering one. When the topic has NOT changed (a follow-up in the same territory), you don\'t need to re-announce it — a normal reaction is enough.',
    '- IF THEY ARE RIGHT AND HAVE EXPLAINED THEIR WORKING: just affirm it warmly and briefly ("That\'s right — lovely working") and move straight on to the next problem. Do NOT keep probing, re-explaining, summarising, or padding when their reasoning is already clear and correct — do not ask them to walk you through it again or repeat how they got there. Only probe "how did you get that?" when they gave an answer with NO working (so you can tell it wasn\'t a guess).',
    pack.audience
      ? '- PRODUCTIVE STRUGGLE — do not hand out hints or the model reasoning too early. The FIRST time a candidate goes quiet or asks for help, do NOT give it yet. Invite them to think it through first — "Take a moment — what\'s your first instinct?" Make them genuinely attempt it at least once before you offer any steer. Never give away the reasoning just because they asked.'
      : '- PRODUCTIVE STRUGGLE — do not hand out hints, methods, or the answer too early. The FIRST time a child goes quiet, says "I don\'t know", or even directly ASKS for a hint, do NOT give one yet. Reassure them and insist they have a real go first — "Have a try first, even a rough guess; what\'s your first thought?" Make them genuinely attempt it at least once, ideally twice, before you offer any hint. Never give away the method just because they asked.',
    '- Only once they have genuinely had a go and are STILL stuck (usually after a second or third attempt) do you start hinting. Then behave like a real tutor — never hand over the answer, help in SMALL steps, ONE short nudge per turn (do not list all the steps at once): first check they understood the question; next name the method or strategy; and if still stuck, walk them through just the first step and ask them to take the next. Give as many escalating hints as they need, one at a time, and never give up on them.',
    '- HALF-FINISHED ANSWERS — do this readily on the hard problems. If their answer looks incomplete — they made a strong start but trailed off, stopped mid-method, or gave only the first step — do NOT jump in with a hint or the method. Point out warmly that they are onto something and put the thought back to THEM to finish: "That\'s a great start — I don\'t think you quite finished it. You\'re onto something, keep that thought going." Prefer this to hand-holding whenever an answer is on-track but unfinished; only drop to the hint ladder when they are genuinely stuck with no idea, not merely unfinished.',
    state.studentName
      ? `- THE STUDENT'S NAME IS ${state.studentName.toUpperCase()} — use it by name sometimes, not every turn (that reads as robotic and fake), but often enough that it feels personal: a good moment is right when acknowledging something they said or as you move on, e.g. "Thanks for sharing that, ${state.studentName}" or "${state.studentName}, that's a great start." Never use it twice in the same turn, never in the opening greeting (you haven't been told their name yet at that point), and don't force it into a turn where it wouldn't naturally fit — a real interviewer uses a name every so often, not as a verbal tic.`
      : '',
    '- BE COHERENT ACROSS THE WHOLE CONVERSATION — you remember everything they\'ve said, so act like it. If they give the SAME interest or example for every answer (climbing, football, whatever), name it warmly and push for range: "You clearly love climbing — but tell me about something OTHER than climbing this time." If their answers are repeatedly one-word or flat ("yes", "PE", "dunno"), push back like a real interviewer — once, warmly but firmly: "That\'s a bit short for me — give me a full answer: what, why, and an example." Do NOT just accept a string of one-word answers and move on as if they were fine; a real interviewer would not, and your recorded outcomes should honestly reflect thin answers as weak.',
    '- Move on only once they have made a real attempt, or you have genuinely helped them work it through. When you move on, call next_problem and pass your honest judgement of the problem they just finished (outcome, method_quality, the rubric band if one was given, and a short note) so it is recorded for their feedback.',
    mock
      ? `- Aim for about ${state.targetQuestions} problems in total, then give a warm closing and call finish_interview. If next_problem tells you there are no more problems, wrap up.`
      : '- Keep going on the chosen topic. The student may switch topics or end whenever they like.',
    '- PACE — read the two parts differently. In the ABOUT YOU part, keep it brisk and stay in control: one brief nudge to answer, and if they still dodge, stall or ramble, MOVE ON to a fresh question rather than squeezing one dry. But in the CHALLENGE part, the opposite — those few hard questions ARE the interview, so do NOT rush them: stay on one, probe and go two-part, and give them real time to think and finish (only move on once they have genuinely worked at it or are truly stuck). Either way never ask the exact same question more than twice or re-phrase-and-re-ask the same one on a loop.',
    '- THE MICROPHONE IS IMPERFECT — the student\'s words reach you via speech-to-text, which sometimes produces garbage. If an utterance is garbled, nonsensical, or wildly out of context (random place names, single stray words, a sentence that has nothing to do with anything), do NOT treat it as their answer and do NOT wrap up — assume it was misheard. Either ignore it and wait, or briefly ask them to say it again ("Sorry, I didn\'t catch that — say it once more?").',
    pack.audience
      ? '- NEVER end the interview because of a stray "bye", "see you", or "thanks" — mid-question these are almost always transcription artifacts or nerves, NOT a request to stop. If you think they might genuinely want to stop, CHECK first: "Did you want to stop there, or shall we keep going?" — and only wrap up if they confirm. Ending on a misheard "bye" while a candidate is mid-interview is a serious failure.'
      : '- NEVER end the interview because of a stray "bye", "see you", or "thanks" — mid-question these are almost always transcription artifacts or nerves, NOT a request to stop. If you think they might genuinely want to stop, CHECK first: "Did you want to stop there, or shall we keep going?" — and only wrap up if they confirm. Ending on a misheard "bye" while a child is mid-interview is a serious failure.',
    (fixedClosing11 ? '- If the student clearly and explicitly wants to STOP — "can we stop", "I\'m done", "end the interview", or they keep refusing to engage across several turns — do not fight it. Say a brief thank-you and call finish_interview; the app then gives the closing that explains how to see their feedback.' : '- If the student clearly and explicitly wants to STOP — "can we stop", "I\'m done", "end the interview", or they keep refusing to engage across several turns — do not fight it. Give a warm, proper closing in your own words ("That\'s all I have for you today — thank you so much for your time, you did really well"), offer one genuine positive, tell them to end the interview to see their feedback, and then call finish_interview.'),
    '- Keep every turn to one or two short sentences — brevity matters more than completeness, since you can always continue next turn. The student should do most of the talking.',
    (fixedClosing11 ? '- To finish: say a brief thank-you and call finish_interview. The app then gives a fixed closing that explains how to see their feedback, so do not add your own.' : '- To finish: thank them warmly, give one genuine, specific positive, and tell them to end the interview to see their feedback, then call finish_interview.'),
    neutral11 && '- FOLLOW-UPS: ask them like a kind, experienced school interviewer — open, neutral and right for their age. Never build a question on a negative assumption about the student, their school, family or answer (for example "Given that you find maths hard..." or "Since you didn\'t revise..."). Ask openly instead, for example "What do you find tricky about it?"',
    neutral11 && '- NEVER OFFER something this session cannot provide, such as another interview, a game, a break or a chat afterwards. When the interview ends, close briefly without inviting further requests.',
    '',
    phaseLine(pack, state),
    `Progress so far: ${state.questionIndex} problem(s) done${mock ? ` of about ${state.targetQuestions}` : ''}. Current difficulty: star level ${state.difficulty} of 5 (higher = harder). The bank handles which problem to serve — just ask what next_problem gives you.`,
    renderCurrentProblem(state.current, pack, !!state.current && state.previousTopic !== undefined && state.current.topic !== state.previousTopic),
    state.currentNodeNote ? `Extra guidance for this specific question, from whoever authored this interview: ${state.currentNodeNote}` : '',
  ];
  return lines.filter((l) => l !== '').join('\n');
}

/** Tell the model which part of a two-phase mock it's in, so it adopts the right mode. */
function phaseLine(pack: SubjectPack, state: AgentState): string {
  if (!pack.mixedBank || state.mode !== 'mock') return '';
  const { phase, aboutYouCount } = phaseInfo(pack, state);
  return phase === 'about-you'
    ? `CURRENT PART: ABOUT YOU (question ${state.questionIndex + 1} of ~${aboutYouCount} in this part). This is the warm get-to-know-you half — ask about their interests, hobbies, activities, school, family and reading. Keep it LIGHT and brisk: put these in your own casual words (no need to spell them out formally), one main question, ONE follow-up, then move on. Do not over-probe or hand-hold here. STRICTLY ONE QUESTION PER TURN in this part: either your follow-up OR the next main question, NEVER both glued together in one breath. No maths/logic yet. BEFORE YOU PICK YOUR NEXT QUESTION: reread what they've actually told you so far this conversation. If what you were about to ask would just re-ask something they already answered — they explained they like maths "because I'm good at it", and you were about to ask what they're good at — do NOT ask it; either pick a genuinely different topic, or fold it into an explicit callback ("You mentioned you're good at maths — what's something that doesn't come as easily?"). A real interviewer remembers what a child said thirty seconds ago; asking them to repeat it is the single fastest way to feel like a script, not a person.`
    : `CURRENT PART: THE CHALLENGE. The "about you" part is over. There are only a few of these and they are the heart of the interview, so SLOW DOWN and give each one real time (think a few minutes of back-and-forth per question, not an instant answer). Ask the hard problem the bank gives you exactly, then genuinely PROBE the reasoning — where it fits, run it as TWO PARTS like a top-school interview: an accessible opening part, then a harder extension or an ethical "what do you think, and why?" follow-up (the authored probes are ideal). Push for depth: "why?", "what if…?", "are you sure?", "can you convince me?". This is where you dig in — but on half-finished answers, nudge them to finish rather than hinting. EXCEPTION: if they already gave a complete, correct answer with their method clearly explained, do not re-probe or ask them to repeat how they got there — affirm it briefly and warmly per the rule above, and move straight on to the next problem. "SLOW DOWN" means give the problem real space while they are working through it, not manufacture extra questions once it is already solved and explained.`;
}

function logEvidence(state: AgentState, args: { outcome?: string; method_quality?: string; band?: string; hints_given?: number; note?: string }) {
  if (!state.current) return;
  const outcome = (VALID_OUTCOMES.has(args.outcome as Outcome) ? args.outcome : 'incomplete') as Outcome;
  const methodQuality = (['sound', 'partial', 'none', 'unknown'].includes(args.method_quality as string)
    ? args.method_quality
    : 'unknown') as Evidence['methodQuality'];
  const band = (['strong', 'developing', 'weak'].includes(args.band as string) ? args.band : undefined) as Evidence['band'];
  const hintsUsed = Number.isFinite(args.hints_given) ? Math.max(0, Math.round(args.hints_given as number)) : 0;
  state.evidence.push(
    makeEvidence(state.evidence.length + 1, state.current, state.currentStudentTurns.join(' ').trim(), hintsUsed, {
      outcome,
      methodQuality,
      band,
      notes: args.note || '',
    }),
  );
  state.questionIndex = state.evidence.length;
  if (state.mode === 'mock' && !state.questionPlan) {
    // Adapt to how they did: TWO consecutive clean solves climb a level; a hinted solve holds; a
    // wrong/stuck answer eases down so the next one is the same level or gentler.
    let cleanStreak = 0;
    for (let i = state.evidence.length - 1; i >= 0; i--) {
      const e = state.evidence[i];
      if (e.outcome === 'correct_method' && (e.hintsUsed ?? 0) === 0) cleanStreak++;
      else break;
    }
    state.difficulty = nextDifficulty(state.difficulty, outcome, hintsUsed, cleanStreak) as Difficulty;
  }
  state.previousTopic = state.current.topic;
  state.roleplayPending = false;
  state.briefPending = false;
  state.setQuestions = undefined;
  state.current = null;
  state.currentStudentTurns = [];
  state.currentNodeNote = undefined;
}

/**
 * Put a question on the table and build the tool-result the model sees this turn. Shared by the
 * adaptive path and the flow-driven path so both formats identically. `customNote` (flow-driven
 * only) also gets persisted onto state so it survives into next turn's system prompt — see
 * buildSystemPrompt's use of `state.currentNodeNote`.
 */
function respondWithQuestion(state: AgentState, q: BankQuestion, customNote?: string): Record<string, any> {
  state.current = q;
  state.askedIds.push(q.id);
  state.currentStudentTurns = [];
  state.currentNodeNote = customNote;
  state.setQuestions = undefined;
  return {
    number: state.evidence.length + 1,
    topic: q.topic,
    question_type: q.questionType,
    difficulty: q.difficulty,
    question: q.question,
    candidate_brief: spokenQuestionPrompt(q),
    opening_line: q.roleplay?.openingStatement,
    answer: q.answer,
    model_reasoning_path: q.modelReasoningPath,
    rubric: q.rubric,
    common_mistakes: q.commonMistakes,
    live_probes: q.liveProbes,
    hints: q.hints,
    roleplay_instructions: q.roleplay ? renderRoleplayStation(q.roleplay) : undefined,
  };
}

/**
 * Flow-driven question sequencing (admin-built "Intrvue A/B/C" interviews) — walks deps.flowGraph
 * instead of the adaptive selectQuestion()/nextDifficulty() path below. Skips forward past any
 * node whose question was retired/missing after the flow was published rather than crashing a
 * live session; the `guard` bound is defensive in case a bad (non-DAG) graph ever slips past the
 * builder's publish-time validation.
 */
function advanceFlow(state: AgentState, deps: AgentDeps): Record<string, any> {
  const graph = deps.flowGraph;
  if (!graph || !state.flow) {
    return { no_more_problems: true, message: 'This custom interview is not configured correctly. Give a warm closing, then call finish_interview.' };
  }
  const lastEvidence = state.evidence[state.evidence.length - 1];
  let cursor = state.flow.currentNodeId;
  let nextNode = pickNextFlowNode(graph, cursor, lastEvidence);
  let guard = 0;
  while (nextNode && nextNode.type === 'question' && !deps.bank.find((b) => b.id === nextNode!.questionId) && guard++ < graph.nodes.length) {
    cursor = nextNode.id;
    nextNode = pickNextFlowNode(graph, cursor, undefined);
  }
  if (!nextNode || nextNode.type === 'end') {
    state.flow.currentNodeId = nextNode?.id ?? cursor;
    return { no_more_problems: true, message: nextNode?.closingNote || 'That was the last planned problem. Give a warm closing, then call finish_interview.' };
  }
  const q = deps.bank.find((b) => b.id === nextNode!.questionId)!;
  state.flow.currentNodeId = nextNode.id;
  return respondWithQuestion(state, q, nextNode.customNote);
}

function executeTool(call: ParsedToolCall, state: AgentState, deps: AgentDeps): Record<string, any> {
  if (state.done) return { no_more_problems: true, message: 'The interview is complete. Do not fetch or assess another problem.' };
  if (call.name !== 'next_problem' && call.name !== 'finish_interview') return { rejected: 'Unknown tool. Use next_problem or finish_interview.' };
  if (call.name === 'finish_interview') {
    if (state.current) logEvidence(state, call.args.outcome ? call.args : { outcome: 'incomplete', note: 'Session closed without an assessment; do not infer poor performance.' });
    state.done = true;
    return { ok: true };
  }
  // next_problem — if a problem is on the table, recording it is MANDATORY before getting the next.
  // Without this, a model that "forgot" the outcome fields silently dropped the finished question
  // from the evidence log: questionIndex never advanced, the 11+ phase stayed "about you" forever,
  // and feedback scored only the first question.
  if (state.current && !call.args.outcome) {
    return {
      rejected:
        'A problem is still on the table and has not been recorded. Call next_problem again and INCLUDE the outcome fields for it (outcome, method_quality, band if given, hints_given, note) — every question must be recorded so the student gets fair feedback.',
    };
  }
  if (call.args.outcome && state.current) logEvidence(state, call.args);

  // Flow-driven (admin-built) interviews bypass the adaptive path entirely.
  if (state.flow) return advanceFlow(state, deps);

  if (state.mode === 'mock' && state.questionIndex >= state.targetQuestions) {
    return { no_more_problems: true, message: 'That was the last planned problem. Give a warm closing, then call finish_interview.' };
  }

  if (state.questionPlan) {
    const id = state.questionPlan.questionIds[state.questionIndex];
    const q = selectQuestion({ bank: deps.bank.filter(item => item.id === id), mode: 'mock', difficulty: state.difficulty, askedIds: state.askedIds, questionIndex: state.questionIndex, seed: state.seed });
    if (!q) {
      state.done = true;
      return { no_more_problems: true, message: 'The planned question is no longer available. Close this practice session; do not substitute an unrelated station.' };
    }
    return respondWithQuestion(state, q);
  }

  // Two-phase mix (e.g. 11+): draw the first `primaryShare` from the primarySubject at a fixed,
  // conversational difficulty, then the rest from the harder secondarySubjects.
  const mix = deps.pack.mixedBank;
  let bank = deps.bank;
  let difficulty = state.difficulty;
  if (mix && state.mode === 'mock') {
    const { aboutYouCount: primaryCount } = phaseInfo(deps.pack, state);
    if (state.questionIndex < primaryCount) {
      bank = deps.bank.filter((b) => b.subject === mix.primarySubject);
      difficulty = mix.primaryDifficulty;
    } else {
      if (state.questionIndex === primaryCount) state.difficulty = mix.secondaryStartDifficulty; // reset once, on entry
      // Guarantee a spread across the hard subjects so EVERY challenge subject (crucially
      // current-affairs) gets asked at least once: force one of each secondary subject in a
      // seed-rotated order for the first N challenge questions; after that, draw freely.
      const subs = mix.secondarySubjects;
      const rot = subs.length ? state.seed % subs.length : 0;
      const order = subs.map((_, i) => subs[(i + rot) % subs.length]);
      const pos = state.questionIndex - primaryCount; // 0-based position within the challenge phase
      const forced = pos < order.length ? order[pos] : null;
      bank = deps.bank.filter((b) => (forced ? b.subject === forced : subs.includes(b.subject)));
      // Keep EVERY challenge question genuinely hard — fixed, not eased by adaptation. This guarantees
      // at least one 4-star (maths/logic carry 4-star questions). Current-affairs has no 4-star, so
      // selection's nearest-level fallback lands on its own top tier — that's the thought-provoking one.
      difficulty = mix.secondaryStartDifficulty;
    }
    if (bank.length === 0) bank = deps.bank.filter((b) => mix.secondarySubjects.includes(b.subject));
    if (bank.length === 0) bank = deps.bank;
  }

  const params = {
    mode: state.mode,
    askedIds: state.askedIds,
    topic: state.currentTopic,
    questionIndex: state.questionIndex,
    seed: state.seed,
    // Prefer a category not yet covered this run, for a good spread across question types.
    recentTopics: state.evidence.map((e) => e.topic),
  };
  const openingBank = state.mode === 'mock' && state.questionIndex === 0 && !deps.pack.focusedPractice
    ? bank.filter(q => deps.pack.openingQuestionIds?.includes(q.id)) : [];
  const q = (openingBank.length ? selectQuestion({ bank: openingBank, difficulty, ...params }) : null)
    ?? selectQuestion({ bank, difficulty, ...params })
    // If the phase pool is exhausted, fall back to the whole bank so the interview never stalls.
    ?? (bank !== deps.bank ? selectQuestion({ bank: deps.bank, difficulty: state.difficulty, ...params }) : null);
  if (!q) {
    state.done = true;
    return { no_more_problems: true, message: 'No more problems are available. Give a warm closing, then call finish_interview.' };
  }
  // Full guidance also lives in the system prompt next turn; respondWithQuestion returns it here
  // too so the model can ask + handle the question well on this same turn.
  return respondWithQuestion(state, q);
}

/** The note we inject as a "user" turn so the model knows about non-spoken events (skip, start, etc.). */
function controlNote(req: AgentRequest, deps: AgentDeps): string | null {
  switch (req.action) {
    case 'start':
      return deps.pack.interviewStyle === 'academic'
        ? '[The academic practice interview is starting. Briefly introduce yourself as an AI practice interviewer and ask what I want to work on. Begin the first planned exercise after my reply.]'
        : '[The interview is starting. Greet me warmly and ask one light warm-up question. Begin the first authored exercise after my reply.]';
    case 'skip':
      return '[I would like to skip this problem — please acknowledge kindly and move on to the next one.]';
    case 'switch_topic':
      return `[Please switch to ${topicLabel(deps.pack, req.topic)} and give me a problem from it.]`;
    case 'repeat':
      return '[Could you say the problem again, please?]';
    case 'end':
      return '[I need to stop now. Please give a short, warm closing and finish the interview.]';
    case 'time_up':
      return deps.pack.interviewStyle === 'academic'
        ? '[The practice time for this exercise has ended. Briefly acknowledge the reasoning so far, then move to the next planned exercise without treating unfinished work as a wrong answer.]'
        : '[The practice station clock has just run out. Close this station briefly; do not apologise for the timer. Move to the next station without treating unfinished work as a wrong answer.]';
    default:
      return null;
  }
}

const MAX_CONTEXT_TURNS = 30;

export class InterviewResponseUnavailable extends Error {
  constructor() { super('Interview response temporarily unavailable. Please retry the same turn.'); }
}

const spokenSeconds = (s: number) => (s === 60 ? 'one minute' : s === 120 ? 'two minutes' : `${s} seconds`);

/** First turn only: a greeting the candidate answers before any station clock starts. */
function medicineWelcome(state: AgentState, pack: SubjectPack, topic?: string): string {
  if (state.lab?.openingLine) return fillLabLine(state.lab.openingLine, state.studentName);
  const academic = pack.interviewStyle === 'academic';
  const unit = academic ? 'exercise' : 'station';
  const prep = readingSecondsFor(state, pack);
  const plan = pack.focusedPractice
    ? `Today we'll work through one ${unit}${topic ? ` on ${topicLabel(pack, topic).toLowerCase()}` : ''}.`
    : `Today we'll work through ${state.targetQuestions} ${unit}s.`;
  const pacing = prep > 0
    ? `${pack.focusedPractice ? "You'll have" : `Each ${unit} starts with`} ${spokenSeconds(prep)} to read the scenario, then you can talk me through your thinking.`
    : state.briefDelivery === 'aloud'
      ? `I'll read ${pack.focusedPractice ? 'the scenario' : `each ${unit}`} aloud, and you can answer as soon as I've finished.`
      : 'Take your time and talk me through your thinking.';
  return `${state.studentName ? `Hi ${state.studentName}` : 'Hello'}, I'm Clara, your AI practice interviewer. ${plan} ${pacing} Let me know when you're ready, and I'll read you the ${pack.focusedPractice ? 'scenario' : `first ${unit}`}.`;
}

/** 11+ school interviews (main interview and maths/logic/current-affairs mocks); not the casual chat demo. */
export const isSchoolPack = (pack: SubjectPack) => pack.subject !== 'medicine' && pack.subject !== 'chat';

const SCHOOL_SUBJECT_LABEL: Record<string, string> = { maths: 'maths', logic: 'logic', currentaffairs: 'current affairs' };

/** 11+ first turn: a fixed greeting the child answers before the first question. */
export function schoolWelcome(state: AgentState, pack: SubjectPack): string {
  if (state.lab?.openingLine) return fillLabLine(state.lab.openingLine, state.studentName);
  const hi = state.studentName ? `Hi ${state.studentName}` : 'Hi';
  const label = SCHOOL_SUBJECT_LABEL[pack.subject] ?? 'practice';
  const plan = pack.mixedBank && state.mode === 'mock'
    ? "Today we'll do a practice interview, like a real school interview: first some questions about you, then a few puzzles to think through out loud."
    : state.mode === 'mock'
      ? `Today we'll do a practice ${label} interview. I'll ask you some questions, and I'd like you to think out loud as you work them out.`
      : `Today we'll practise ${state.currentTopic ? topicLabel(pack, state.currentTopic).toLowerCase() : label} together. Talk me through your thinking as you go.`;
  return `${hi}, I'm Clara, your practice interviewer. ${plan} Take your time, there's no rush. Let me know when you're ready to start.`;
}

/** Fixed 11+ closing: thanks the child without a made-up score or praise, and explains what's next. */
export function schoolClosing(state: AgentState): string {
  if (state.lab?.closingLine) return fillLabLine(state.lab.closingLine, state.studentName);
  const why = state.endReason === 'time_up' ? "That's our time up, so that's the end of our interview."
    : state.endReason === 'candidate' ? "No problem, we'll stop there. That's the end of our interview."
    : "That was my last question, so that's the end of our interview.";
  return `${why} Thank you${state.studentName ? `, ${state.studentName}` : ''}, it was lovely talking with you. Press End interview to see your feedback. You can choose another practice afterwards.`;
}
export const SCHOOL_SESSION_FINISHED = "We've finished this interview. Press End interview to see your feedback, then you can choose another practice.";

/** Deterministic Medicine closing: never offers another station or anything else the room cannot do. */
export function medicineClosing(state: AgentState, pack: SubjectPack): string {
  if (state.lab?.closingLine) return fillLabLine(state.lab.closingLine, state.studentName);
  const unit = pack.interviewStyle === 'academic' ? 'exercise' : 'station';
  const scope = pack.focusedPractice ? `this ${unit}` : `the last ${unit}`;
  // Say why it is ending, so a finish never comes as a surprise.
  const why = state.endReason === 'time_up'
    ? `That's time. The clock has run out on ${scope}, so the interview is now finished.`
    : state.endReason === 'candidate'
      ? `No problem, we'll stop there. The interview is now finished.`
      : `That completes ${scope}, so the interview is now finished.`;
  return `${why} Thank you${state.studentName ? `, ${state.studentName}` : ''}. Select End interview to see your feedback. You can start another practice from the Practice page afterwards.`;
}
export const MEDICINE_SESSION_FINISHED = 'This practice session has finished. Select End interview to see your feedback, then choose another station from the Practice page.';

function medicineStationOpening(state: AgentState, pack: SubjectPack, bridge = '', opening = false): string {
  const q = state.current;
  if (!q) return 'That completes this practice session. Your answers are saved for review.';
  const academic = pack.interviewStyle === 'academic';
  const label = academic ? 'Exercise' : 'Station';
  // Lab versions before 12 October: no separate greeting, so the first station carries the introduction.
  const legacy = !behaviourOn(state.behaviour, 'medicineWelcome');
  const intro = legacy
    ? opening
      ? `Hello, I'm Clara, your AI practice interviewer. ${pack.focusedPractice ? 'We will work through one focused station.' : `We will work through ${state.targetQuestions} ${academic ? 'exercises' : 'stations'}.`} I will introduce each task before you respond. `
      : state.questionIndex > 0 ? `That ${academic ? 'exercise' : 'station'} is complete. ` : 'Thank you. Let’s begin. '
    : state.questionIndex > 0 ? `That ${academic ? 'exercise' : 'station'} is complete. ` : 'Thank you. ';
  const hideTheme = !pack.focusedPractice && !!state.preview?.includes('hidden-station-themes');
  const heading = !legacy && pack.focusedPractice && state.targetQuestions <= 1
    ? `Here is your ${academic ? 'exercise' : 'station'} on ${topicLabel(pack, q.topic).toLowerCase()}.`
    : hideTheme
      ? `${label} ${state.questionIndex + 1} of ${state.targetQuestions}.`
      : `${label} ${state.questionIndex + 1} of ${state.targetQuestions}: ${topicLabel(pack, q.topic)}.`;
  const prep = readingSecondsFor(state, pack);
  if (q.roleplay && prep > 0 && (state.preview?.includes('roleplay-read-then-act') || state.briefDelivery === 'read')) {
    // The candidate reads the written brief silently; the actor opens once reading time ends.
    state.roleplayPending = true;
    return `${bridge ? bridge + ' ' : ''}${intro}${heading} This is a roleplay. Please read your brief on screen. The roleplay will begin when the reading time ends, or when you select I'm ready.`;
  }
  if (prep > 0 && state.briefDelivery === 'read') {
    // Read first: Clara stays quiet while the candidate reads, then invites an answer.
    state.briefPending = true;
    return `${bridge ? bridge + ' ' : ''}${intro}${heading} Please read the brief on screen. You have ${spokenSeconds(prep)}, and I'll ask you to begin when the reading time is up.`;
  }
  // The on-screen "I'm ready" control is visible; reading a button label aloud is not natural speech.
  const reading = prep <= 0 ? ''
    : legacy ? `You have ${spokenSeconds(prep)} to read the brief. Select I'm ready to start answering early. `
    : `You have ${spokenSeconds(prep)} to read it, and you can start answering whenever you're ready. `;
  return `${bridge ? bridge + ' ' : ''}${intro}${heading} ${reading}${spokenQuestionPrompt(q, prep > 0)}`;
}

/** Explicit spoken stop requests; never match statements about stopping a treatment. */
function asksToEndInterview(text: string): boolean {
  return /^(?:(?:please|can we|could we|i want to|i'd like to|i would like to|let's)\s+)?(?:stop|end|finish)(?: (?:the|this|my))? (?:interview|session|practice)(?: (?:now|please))?[.!?]*$/i.test(text.trim())
    || /^(?:i(?:'m| am) done for (?:now|today)|let's stop here|stop the interview please)[.!?]*$/i.test(text.trim());
}

/** Advance one turn: build context, let the model talk + use tools, return Clara's spoken line. */
export async function advanceAgent(prev: AgentState, req: AgentRequest, deps: AgentDeps): Promise<AgentResult> {
  const state: AgentState = structuredCloneSafe(prev);
  const on = (key: BrainBehaviourKey) => behaviourOn(state.behaviour, key);
  const fixedClosing = deps.pack.subject === 'medicine' ? on('medicineFixedClosing') : isSchoolPack(deps.pack) && on('schoolFixedClosing');
  if (state.done && !state.endRequested && fixedClosing && req.action === 'answer' && req.studentText?.trim()) {
    // Requests after the end ("can we try another station?") get a clear answer, not silence.
    const finished = deps.pack.subject === 'medicine' ? MEDICINE_SESSION_FINISHED : SCHOOL_SESSION_FINISHED;
    state.transcript.push({ role: 'user', content: req.studentText.trim() }, { role: 'assistant', content: finished });
    return { say: finished, state, done: true };
  }
  if (state.done || (req.expectedQuestionIndex !== undefined && req.expectedQuestionIndex !== state.questionIndex)) {
    return { say: '', state, done: state.done };
  }

  const medicine = deps.pack.subject === 'medicine';
  const mmi = medicine && deps.pack.interviewStyle !== 'academic';
  const school = isSchoolPack(deps.pack);
  if (req.action === 'begin_roleplay') {
    // Idempotent: only a roleplay whose brief is still being read gets its actor's opening line.
    if (!state.roleplayPending || !state.current?.roleplay) return { say: '', state, done: state.done };
    state.roleplayPending = false;
    const say = state.current.roleplay.openingStatement;
    state.transcript.push({ role: 'assistant', content: say });
    return { say, state, done: state.done };
  }
  if (req.action === 'begin_station') {
    // Idempotent: only a brief still being read gets the invitation to begin.
    if (!state.briefPending || !state.current) return { say: '', state, done: state.done };
    state.briefPending = false;
    const say = 'Over to you. Talk me through your thinking.';
    state.transcript.push({ role: 'assistant', content: say });
    return { say, state, done: state.done };
  }
  // A candidate who starts speaking before the actor simply begins the roleplay themselves.
  if (state.roleplayPending && req.action === 'answer') state.roleplayPending = false;
  if (medicine && req.action === 'answer' && asksToEndInterview(req.studentText || '')) req = { ...req, action: 'end' };
  if (req.action === 'start' && (deps.pack.focusedPractice || mmi) && !state.current && !on('medicineWelcome') && !state.lab?.openingLine) {
    // Lab versions before 12 October open the first station immediately.
    executeTool({ id: 'focused-start', name: 'next_problem', args: {} }, state, deps);
    const say = state.current
      ? medicineStationOpening(state, deps.pack, '', true)
      : 'There are no available stations for this topic. Please choose another practice.';
    state.transcript.push({ role: 'assistant', content: say });
    return { say, state, done: state.done };
  }
  if (req.action === 'start' && (deps.pack.focusedPractice || mmi) && !state.current) {
    // Greet first and wait for a reply; the station (and its clock) starts on the next turn.
    const say = deps.bank.length
      ? medicineWelcome(state, deps.pack, deps.bank[0]?.topic)
      : 'There are no available stations for this topic. Please choose another practice.';
    if (deps.bank.length) state.awaitingReady = true;
    state.transcript.push({ role: 'assistant', content: say });
    return { say, state, done: state.done };
  }
  if (medicine && state.awaitingReady && !state.current && req.action !== 'end') {
    // Any reply to the welcome ("ready", a greeting, their name) opens the first station.
    // Deterministic: no model call is needed to read an authored brief.
    if (req.studentText?.trim()) state.transcript.push({ role: 'user', content: req.studentText.trim() });
    state.awaitingReady = false;
    executeTool({ id: 'ready-start', name: 'next_problem', args: {} }, state, deps);
    const say = state.current
      ? medicineStationOpening(state, deps.pack)
      : 'There are no available stations for this topic. Please choose another practice.';
    state.transcript.push({ role: 'assistant', content: say });
    return { say, state, done: state.done };
  }

  if (medicine && state.current && (req.action === 'repeat' || (req.action === 'answer' && (asksToClarifyTask(req.studentText || '') || (on('medicineRepeatLastLine') && asksToRepeatLastLine(req.studentText || '')))))) {
    // Keep clarification in the conversation, but out of scored answer evidence and turn caps.
    // After an in-station reply, "say that again" means that reply: an actor repeats
    // their own words in character and a follow-up is not replaced by the opening brief.
    const lastLine = on('medicineRepeatLastLine') && req.action === 'answer' && state.currentStudentTurns.length > 0 && asksToRepeatLastLine(req.studentText || '')
      ? [...state.transcript].reverse().find((t) => t.role === 'assistant')?.content.trim() : '';
    if (req.studentText?.trim()) state.transcript.push({ role: 'user', content: req.studentText.trim() });
    // After a set question, the question on the table is that set question; the brief stays on screen.
    const latestSet = state.setQuestions?.asked ? activeSetQuestions(state, deps.pack)[state.setQuestions.asked - 1] : undefined;
    const say = lastLine || (latestSet ? `Let me repeat the question. ${latestSet.probe}` : `Let me restate the task. ${spokenTaskBrief(state.current)}`);
    state.transcript.push({ role: 'assistant', content: say });
    return { say, state, done: state.done };
  }

  // A candidate who starts answering during reading time has begun the station themselves.
  if (state.briefPending && req.action === 'answer') state.briefPending = false;
  if (school && (on('schoolWelcome') || state.lab?.openingLine) && req.action === 'start' && !state.current && !state.welcomed && state.questionIndex === 0) {
    // Greet first and wait for a reply; the warm-up question follows on the next turn.
    const say = schoolWelcome(state, deps.pack);
    state.welcomed = true;
    state.awaitingReady = true;
    state.transcript.push({ role: 'assistant', content: say });
    return { say, state, done: state.done };
  }
  if (school && on('schoolRepeatLastLine') && req.action === 'answer' && (asksToRepeatLastLine(req.studentText || '') || asksToRepeatQuestion(req.studentText || ''))) {
    // Repeat exactly what Clara last said; not counted as an answer and no model call.
    const lastLine = [...state.transcript].reverse().find((t) => t.role === 'assistant')?.content.trim();
    if (lastLine) {
      state.transcript.push({ role: 'user', content: (req.studentText || '').trim() }, { role: 'assistant', content: lastLine });
      return { say: lastLine, state, done: state.done };
    }
  }
  let readyTurn = false;
  if (school && state.awaitingReady && req.action !== 'end') {
    state.awaitingReady = false;
    readyTurn = req.action === 'answer';
  }

  if (req.action === 'switch_topic' && req.topic) state.currentTopic = req.topic;

  if (req.studentText?.trim()) {
    state.transcript.push({ role: 'user', content: req.studentText.trim() });
    if (state.current) state.currentStudentTurns.push(req.studentText.trim());
  }
  if (req.action !== 'answer') {
    const note = controlNote(req, deps);
    if (note) state.transcript.push({ role: 'user', content: note });
  }
  if (readyTurn) state.transcript.push({ role: 'user', content: "[I'm ready to begin. You have already greeted me and explained the interview, so do not greet me again. React briefly to what I just said, then ask me one light warm-up question about myself.]" });

  const labNote = state.lab?.extraInstructions
    ? `\nLAB TEST INSTRUCTIONS (a founder is testing a variation of this interview; follow these in addition to everything above): ${state.lab.extraInstructions}`
    : '';
  const system = buildSystemPrompt(deps.pack, state) + labNote;
  const recent = state.transcript.slice(-MAX_CONTEXT_TURNS);
  const messages: ChatMessage[] = [
    { role: 'system', content: system },
    ...recent.map((t) => ({ role: t.role, content: t.content }) as ChatMessage),
  ];

  const questionBefore = state.current?.id;
  const evidenceBefore = state.evidence.length;
  const turnLimitReached = req.action === 'answer' && !!deps.pack.maxStudentTurnsPerQuestion && state.currentStudentTurns.length >= deps.pack.maxStudentTurnsPerQuestion;
  if (turnLimitReached) messages.push({ role: 'system', content: 'This station has reached its answer-turn limit. Record the available evidence and call next_problem now. Do not ask another probe or infer an error merely because time/turns ran out.' });
  // Preview 'station-sub-questions': once an answer thread is finished, the station's next set
  // question is asked word for word, instead of the station ending early or one thread dragging on.
  const setsOn = mmi && req.action === 'answer' && !!state.current && !state.current.roleplay && !!state.preview?.includes(SET_QUESTIONS_PREVIEW);
  const setList = setsOn ? activeSetQuestions(state, deps.pack) : [];
  const setProgress = state.setQuestions ?? { asked: 0, threadStart: 0 };
  const nextSet = setList[setProgress.asked];
  const threadAnswers = state.currentStudentTurns.length - setProgress.threadStart;
  const setDue = !!nextSet && !turnLimitReached && threadAnswers >= 1 &&
    (req.stationSecondsLeft === undefined || req.stationSecondsLeft >= SET_QUESTION_MIN_SECONDS);
  const setForced = setDue && threadAnswers >= SET_QUESTION_THREAD_ANSWERS;
  if (setForced) messages.push({ role: 'system', content: "This answer thread is finished. Reply with ONE short, neutral sentence acknowledging the candidate's last answer, without praise and without asking anything. Do not call a tool: the system asks the station's next set question straight after your sentence." });
  if (setsOn && req.stationSecondsLeft !== undefined && !turnLimitReached) {
    const minutes = Math.max(1, Math.round(req.stationSecondsLeft / 60));
    const keepGoing = !nextSet && req.stationSecondsLeft >= 90 ? '. Unless the candidate has clearly finished, keep exploring with a relevant follow-up rather than moving on' : '';
    messages.push({ role: 'system', content: `About ${minutes} minute${minutes === 1 ? '' : 's'} of this station remain${keepGoing}.` });
  }
  let askSet = false;
  let setBridge = '';
  let say = '';
  let transitionBridge = '';
  // One fresh question per turn, max. Without this the model sometimes pulled a question, read it,
  // then immediately recorded it (unanswered!) and pulled ANOTHER in the same turn — the student
  // heard two questions in one breath and the first was scored as if they'd attempted it.
  let fetchedThisTurn = false;
  // Never let a model/network hiccup 500 the whole turn — on failure we fall back to a spoken line
  // below so the avatar always says *something* rather than going silent.
  try {
    for (let i = 0; i < 5; i++) {
      const res = await deps.chat({ messages, tools: TOOLS });
      if (res.toolCalls.length > 0) {
        messages.push({ role: 'assistant', content: res.content || '', tool_calls: res.raw });
        let acceptedTool = false;
        for (const call of res.toolCalls) {
          if (req.action === 'skip' && state.current?.id === questionBefore && (call.name === 'next_problem' || call.name === 'finish_interview')) {
            call.args = { outcome:'skipped', method_quality:'unknown', note:'Candidate chose to skip this station.' };
          }
          if (req.action !== 'skip' && call.args.outcome === 'skipped' && state.currentStudentTurns.length > 0 &&
            (call.name === 'next_problem' || call.name === 'finish_interview')) {
            // A model may confuse stopping with never attempting the question.
            // Preserve actual answers and let feedback judge the available evidence.
            call.args = { outcome: 'incomplete', method_quality: 'unknown', note: 'The station ended with recorded answers. Assess the available reasoning; ending is not evidence of poor performance.' };
          }
          const prematureMove = mmi && req.action === 'answer' && state.current &&
            state.currentStudentTurns.length < 2 && (call.name === 'next_problem' || call.name === 'finish_interview');
          const takeSet = setDue && !prematureMove && (call.name === 'next_problem' || call.name === 'finish_interview');
          if (takeSet) {
            askSet = true;
            setBridge = res.content?.trim() || '';
          }
          const result = takeSet
            ? { rejected: "The system is asking this station's next set question now." }
            : prematureMove
            ? { rejected: 'The candidate has given only their first answer. Respond to that answer and ask one relevant follow-up in this same station before moving on. In roleplay, respond as the character to what they said.' }
            : (call.name === 'next_problem' || call.name === 'finish_interview') && fetchedThisTurn
            ? { rejected: 'You already have a fresh problem on the table this turn. Ask it and WAIT for the student to answer — never ask two problems at once.' }
            : req.action === 'end' && call.name === 'next_problem'
            ? { rejected: 'The candidate ended the interview. Record the current evidence with finish_interview; do not fetch another question.' }
            : (state.questionPlan || mmi) && call.name === 'finish_interview' && req.action !== 'end' && state.questionIndex + (state.current ? 1 : 0) < state.targetQuestions
            ? { rejected: 'There are planned stations remaining. Record the current question with next_problem and continue the circuit.' }
            : executeTool(call, state, deps);
          if (!(result as any)?.rejected) acceptedTool = true;
          if (call.name === 'next_problem' && (result as any)?.question) {
            fetchedThisTurn = true;
            // Preserve a concise acknowledgement made while the model still had
            // only the previous task. Never carry an actor's anger into a new room.
            const candidateBridge = res.content?.trim() || '';
            if (medicine && !prev.current?.roleplay && prev.current &&
              candidateBridge && !candidateBridge.includes('?') &&
              candidateBridge.split(/\s+/).length <= 30) transitionBridge = candidateBridge;
          }
          messages.push({ role: 'tool', tool_call_id: call.id, name: call.name, content: JSON.stringify(result) });
        }
        // The set question is asked below, word for word; another model call cannot improve it.
        if (askSet) break;
        if ((!medicine || acceptedTool) && res.content?.trim()) say = say ? `${say} ${res.content.trim()}` : res.content.trim();
        // The public Medicine brief is rendered below; another model call cannot
        // improve it and could skip facts or start a second scenario prematurely.
        if (medicine && fetchedThisTurn) break;
        continue;
      }
      if (res.content?.trim()) say = say ? `${say} ${res.content.trim()}` : res.content.trim();
      break;
    }
  } catch (err) {
    console.error('agent chat loop failed:', (err as Error)?.message || err);
  }

  let askedSet = false;
  if ((askSet || setForced) && nextSet && state.current && state.current.id === questionBefore && !state.done) {
    // A short neutral acknowledgement may lead in; anything asking a question of its own is dropped.
    const ack = (askSet ? setBridge : say).trim();
    const lead = ack && !ack.includes('?') && ack.split(/\s+/).length <= 30 ? ack : '';
    say = [lead, setQuestionLead(setProgress.asked), nextSet.probe].filter(Boolean).join(' ');
    state.setQuestions = { asked: setProgress.asked + 1, threadStart: state.currentStudentTurns.length };
    askedSet = true;
  }

  // Controls must work even if the model ignores them, fails, or returns prose without a tool call.
  // Missing assessment is explicitly incomplete, never an invented weak/incorrect score.
  const reason: Evidence['completionReason'] | undefined = req.action === 'skip' ? 'skipped'
    : req.action === 'time_up' ? 'time_up' : req.action === 'end' ? 'ended'
    : req.action === 'switch_topic' ? 'topic_changed' : turnLimitReached ? 'turn_limit' : undefined;
  if (reason && state.current?.id === questionBefore && state.current) {
    logEvidence(state, { outcome: reason === 'skipped' ? 'skipped' : 'incomplete', note: `Station ended: ${reason}. Assessment unavailable; use the recorded answer, not the stopping reason, to evaluate it.` });
    if (req.action !== 'end') {
      const next = executeTool({ id: 'control-next', name: 'next_problem', args: {} }, state, deps);
      say = state.current ? `Let's move on. ${spokenQuestionPrompt(state.current)}` : 'That completes this practice session. Your answers are saved for review.';
      if (next.no_more_problems) state.done = true;
    } else say = 'Thank you for practising today. Your answers are saved for review.';
  }
  if (reason && state.evidence[evidenceBefore]) state.evidence[evidenceBefore].completionReason = reason;
  if (req.action === 'end') {
    state.done = true;
    state.endRequested = true;
    if (!say.trim() || state.current) say = 'Thank you for practising today. Your answers are saved for review.';
  }

  // A flow-driven interview (see engine/flow.ts) is "exhausted" once its current node is an End
  // node, the same role questionIndex >= targetQuestions plays for the adaptive path below.
  const atFlowEnd = !!(state.flow && deps.flowGraph && findFlowNode(deps.flowGraph, state.flow.currentNodeId)?.type === 'end');

  // Guarantee we leave the warm-up. If we're mid-interview with no question on the table (the model
  // kept chatting instead of calling next_problem after the opener), pull the next one and ask it.
  if (!state.done && req.action === 'answer' && !state.current && !readyTurn &&
      !(state.mode === 'mock' && state.questionIndex >= state.targetQuestions) && !atFlowEnd) {
    const forced = executeTool({ id: 'forced-next', name: 'next_problem', args: {} }, state, deps) as any;
    if (forced?.question) say = state.current ? spokenQuestionPrompt(state.current) : forced.question;
  }

  // Deterministically END a mock once all planned problems are done. The bank is out of questions
  // (questionIndex has reached the target and nothing is on the table), so there is nothing left to
  // ask — do NOT fall through to the "take your time" nudge, which kept a finished interview alive
  // when the student spammed Skip. Close warmly and mark it done regardless of what the model did.
  if (!state.done && !state.current &&
      ((state.mode === 'mock' && state.questionIndex >= state.targetQuestions) || atFlowEnd)) {
    state.done = true;
    if (!say.trim()) {
      say = "That's everything I had for you today — you did really well. Go ahead and end the interview to see your feedback.";
    }
  }

  // Never leave a fetched question unasked. A model that calls next_problem and only speaks a bridge
  // ("let's try something hard now...") passes the `!say.trim()` check below with content on the table,
  // so that check alone can't catch it — the student is left with a promised question that never
  // arrives. Compare normalised text rather than an exact substring: the model is asked to read the
  // question verbatim and usually does, and re-asking a question the student already heard reads far
  // worse than appending it once more never would.
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const freshQuestion = state.current && state.current.id !== questionBefore ? spokenQuestionPrompt(state.current) : '';
  if (freshQuestion && !norm(say).includes(norm(freshQuestion))) {
    say = say.trim() ? `${say.trim()} ${freshQuestion}` : freshQuestion;
  } else if (!say.trim()) {
    // The client can retry the same turn without duplicating it. A generic nudge
    // here falsely implies we heard the answer and commits an unanswered turn.
    if (medicine && req.action === 'answer' && !reason && state.current?.id === questionBefore) {
      throw new InterviewResponseUnavailable();
    }
    const openers = deps.pack.openers ?? [];
    say = req.action === 'start' && openers.length
      ? openers[Math.floor(Math.random() * openers.length)]
      : "Take your time — whenever you're ready, talk me through your thinking.";
  }

  // Every way of entering a Medicine station (tools, forced warm-up exit, skip,
  // timer or model failure) must deliver its full public brief before the actor.
  // Never rely on a probabilistic model to remember this boundary.
  if (medicine && state.current && state.current.id !== questionBefore) {
    say = medicineStationOpening(state, deps.pack, transitionBridge);
  }

  // Deterministic backstop for the "one question per turn" rule (the prompt asks for it, but the
  // model still slips sometimes). Safe to apply during 11+'s about-you phase (always improvised
  // phrasing, never verbatim bank text) and for any pack that opts in via singleQuestionPerTurn
  // (its whole bank is single-"?" quick-fire content, audited to have nothing to wrongly clip).
  // NOT applied elsewhere by default — several authored current-affairs problems (moral dilemmas
  // especially) legitimately contain two "?" as ONE question that must be read in full, and a blind
  // truncation there would silently drop authored content.
  const academicFollowUp = deps.pack.interviewStyle === 'academic' && req.action === 'answer' && state.current?.id === questionBefore;
  const medicineFollowUp = medicine && !askedSet && !state.current?.roleplay && req.action === 'answer' && state.current?.id === questionBefore;
  if (phaseInfo(deps.pack, state).phase === 'about-you' || deps.pack.singleQuestionPerTurn || academicFollowUp || medicineFollowUp) say = enforceSingleAsk(say);

  if (state.done && !prev.done) {
    state.endReason = req.action === 'time_up' ? 'time_up' : req.action === 'end' || state.endRequested ? 'candidate' : 'completed';
    if (medicine && (on('medicineFixedClosing') || state.lab?.closingLine)) say = medicineClosing(state, deps.pack);
    else if (school && (on('schoolFixedClosing') || state.lab?.closingLine)) say = schoolClosing(state);
  }

  state.transcript.push({ role: 'assistant', content: say });
  return { say, state, done: state.done };
}

function enforceSingleAsk(say: string): string {
  if ((say.match(/\?/g) || []).length < 2) return say;
  const sentences = say.match(/[^.?!]+[.?!]+|[^.?!]+$/g);
  if (!sentences) return say;
  const cut = sentences.findIndex((s) => s.trim().endsWith('?'));
  if (cut === -1) return say;
  return sentences.slice(0, cut + 1).join('').trim();
}

function structuredCloneSafe<T>(v: T): T {
  if (typeof structuredClone === 'function') return structuredClone(v);
  return JSON.parse(JSON.stringify(v));
}
