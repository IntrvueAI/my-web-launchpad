import { authorizeGuestInterview } from '../_shared/guestTrials.ts';
import { withJson, HttpError } from "../_shared/http.ts";
import { fetchWithProviderRetry, providerBillingFailure, PROVIDER_BILLING_EVENT } from "../_shared/providerRetry.ts";
import { assessmentResponseFormat, assessmentTranscript, groundAssessment, groundedAnnotations, groundAnswerCoaching, FOCUSED_COACHING_INSTRUCTIONS, PERSONAL_REFLECTION_COACHING, MULTI_QUESTION_COACHING_INSTRUCTIONS } from "../_shared/feedbackAssessment.ts";
import { asksToClarifyTask, publicQuestionPrompt } from './_shared/engine/publicPrompt.ts';
import { MEDICINE_PRACTICE_MODES, getMedicinePractice, packForMedicinePractice } from './_shared/subjects/medicine/practiceModes.ts';
import { censorFeedback, censorTranscript } from './_shared/shared/transcript.ts';
import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { mathsPack } from "./_shared/subjects/maths/pack.ts";
import { logicPack } from "./_shared/subjects/logic/pack.ts";
import { currentaffairsPack } from "./_shared/subjects/currentaffairs/pack.ts";
import { elevenplusPack } from "./_shared/subjects/elevenplus/pack.ts";
import {
  MEDICINE_PILOTS,
  packForMedicinePilot,
} from "./_shared/subjects/medicine/pilots.ts";
import { medicinePack } from "./_shared/subjects/medicine/pack.ts";
import { chatPack } from "./_shared/subjects/chat/pack.ts";
import { logAppEvent } from "./_shared/appLogger.ts";

// Engine-driven subjects score from their OWN subject pack — the same file that drives the
// interview — so the feedback uses the document's qualities + scoring philosophy, not a hardcoded
// rubric. Maps the four assessed domains onto the existing four score columns.
const ENGINE_PACKS: Record<string, any> = {
  ...Object.fromEntries(MEDICINE_PRACTICE_MODES.map(mode => [mode.id, packForMedicinePractice(mode)])),
  "maths-interview": mathsPack,
  "logic-puzzles": logicPack,
  "current-affairs-interview": currentaffairsPack,
  "11-plus": elevenplusPack,
  "11-plus-v2": elevenplusPack,
  "medicine-mmi": medicinePack,
  // Same subject/pack/bank as medicine-mmi — only station count and timing differ. See
  // src/interview/subjects/medicine/schoolModes.ts.
  "medicine-mmi-manchester": medicinePack,
  "medicine-mmi-practice": medicinePack,
  ...Object.fromEntries(
    MEDICINE_PILOTS.map((p) => [p.interviewTypeId, packForMedicinePilot(p)]),
  ),
  "chat-with-clara": chatPack,
};

function buildEngineDrivenSystemPrompt(pack: any): string {
  const [d1, d2, d3, d4] = pack.domains;
  // The score/feedback keys must match how this subject is validated + saved downstream. The 11+
  // main interview uses the personal_insight/… columns; the academic minis use the pattern_… ones.
  const isElevenPlus = pack.subject === "elevenplus";
  const sk = isElevenPlus
    ? [
        "personal_insight_score",
        "reasoning_score",
        "extracurricular_score",
        "current_awareness_score",
      ]
    : [
        "pattern_recognition_score",
        "logical_deduction_score",
        "mathematical_logic_score",
        "clarity_of_thought_score",
      ];
  const fk = isElevenPlus
    ? ["personal_insight", "reasoning", "extracurricular", "current_awareness"]
    : [
        "pattern_recognition",
        "logical_deduction",
        "mathematical_logic",
        "clarity_of_thought",
      ];
  return `You are an expert, warm evaluator for ${pack.subject === "medicine" ? "a medical school admissions practice interview for a prospective medical student" : `an 11+ ${pack.subject} mini-interview`}. You MUST respond with valid JSON only.

${pack.scoringPhilosophy || ""}

Assess these FOUR dimensions using only the recorded answers. Score 0-5 when there is enough evidence, or null when a dimension was not assessed. Weight reasoning and adaptability above a bare final answer:
1. ${d1}
2. ${d2}
3. ${d3}
4. ${d4}

CALIBRATION — be rigorous, not generous. These scores guide real preparation, and inflated marks mislead families:
- 5 = exceptional and RARE: sustained, independent excellence a top school would remark on. Most interviews contain no 5s.
- 4 = consistently strong across the whole interview in that dimension, with no real weak moments.
- 3 = solid: real engagement and some good moments, but with clear gaps (needed hints, thin explanations, patchy structure).
- 2 = developing: attempted but frequently stuck, vague, or reliant on heavy prompting.
- 0-1 = demonstrated serious gaps or unsafe reasoning after a relevant opportunity to answer.
- null = this skill was not elicited, the candidate had no opportunity to demonstrate it, or the available answer is too limited to support a judgement. Missing evidence is not a zero. A short ethics station does not automatically assess personal reflection; a data station does not automatically assess empathy.
Use these anchors consistently; do not force a target total or penalise asking for clarification. Treat the evidence log as supporting information, not unquestionable truth: if its note contradicts the actual answers, use the transcript. Stopping early, skipping another station, platform failure and time limits are not themselves weak performance. ${pack.subject === 'chat' ? 'This is a friendly demo, not an admissions assessment. Offer light, specific observations without claims about ability or readiness.' : ''}

Ground your scores in the structured evidence log and transcript. For every numeric score, include one exact quote copied from a Student answer in score_evidence under the SAME score key. Use null for both score and quote if it was not assessed. Never quote the interviewer as evidence of the candidate's ability.
For each dimension, write at most TWO short sentences (45 words maximum): one specific observation and one useful next step. If evidence is missing, say what was not assessed. Keep overall feedback to 45 words and band_assessment to 20 words. Never infer tone, accent, confidence, speech rate, response speed, expression or eye contact from text. Clarity means how understandable the recorded explanation is.
Provide zero to six useful transcript annotations, using only categories "strength" or "development". Each quote must be an exact substring of a Student answer. Explain its relevance to THIS interview's reasoning, communication, empathy or reflection. Do not annotate clarification requests, audio repairs or instructions to stop. Do not mark spelling, punctuation or vocabulary sophistication, demand clinical jargon, invent a hidden intention, or turn a defensible ethical opinion into an error. Fewer grounded highlights are better than filling a quota.

CRITICAL: respond ONLY with a valid JSON object, no markdown. Required structure (the four score keys map to ${d1}, ${d2}, ${d3}, ${d4} in order):
{
  "${sk[0]}": 0,
  "${sk[1]}": 0,
  "${sk[2]}": 0,
  "${sk[3]}": 0,
  "score_evidence": { "${sk[0]}": null, "${sk[1]}": null, "${sk[2]}": null, "${sk[3]}": null },
  "annotations": [],
  "detailed_feedback": {
    "${fk[0]}": "feedback on ${d1}",
    "${fk[1]}": "feedback on ${d2}",
    "${fk[2]}": "feedback on ${d3}",
    "${fk[3]}": "feedback on ${d4}",
    "strength": "One specific observed strength, at most 30 words; acknowledge missing evidence when necessary",
    "next_step": "One concrete practice action relevant to this interview, at most 30 words",
    "overall": "Overall assessment, process-focused, at most 45 words",
    "band_assessment": "Which band and why"
  }
}`;
}

/**
 * Transcript annotations (Student-only quoted highlights). Extracted to a function so the
 * request handler can START it in parallel with the main scoring call — the sequential
 * stages were the main reason long interviews blew the request time budget.
 */
async function generateTranscriptAnnotations(
  sanitizedTranscription: string,
  openAIApiKey: string,
  deadline: AbortSignal,
): Promise<any[]> {
  let annotations: any[] = [];

  // Helper function to split transcript into segments for better coverage
  const splitTranscriptIntoSegments = (
    transcript: string,
    numSegments: number = 4,
  ) => {
    const lines = transcript.split("\n");
    const studentLines = lines.filter((line) =>
      line.trim().startsWith("Student:"),
    );
    const segmentSize = Math.ceil(studentLines.length / numSegments);

    const segments = [];
    for (let i = 0; i < numSegments; i++) {
      const startIdx = i * segmentSize;
      const endIdx = Math.min((i + 1) * segmentSize, studentLines.length);
      const segmentLines = studentLines.slice(startIdx, endIdx);

      if (segmentLines.length > 0) {
        // Find the position of these lines in the original transcript
        const firstLine = segmentLines[0];
        const lastLine = segmentLines[segmentLines.length - 1];
        const startPos = transcript.indexOf(firstLine);
        const endPos = transcript.indexOf(lastLine) + lastLine.length;

        segments.push({
          content: transcript.substring(startPos, endPos),
          segmentNumber: i + 1,
          totalSegments: numSegments,
          expectedAnnotations: Math.ceil(8 / numSegments), // Aim for 8-10 annotations per segment
        });
      }
    }
    return segments;
  };

  try {
    const segments = splitTranscriptIntoSegments(sanitizedTranscription, 4);
    console.log(
      `Processing ${segments.length} transcript segments for comprehensive annotation coverage`,
    );

    // Process all segments IN PARALLEL — this used to be sequential (4 slow LLM calls one after
    // another), which on long transcripts pushed the whole request past the edge-function time
    // budget and surfaced as intermittent "feedback error". Each call also no longer embeds the
    // full transcript a second time: quotes are re-anchored to character offsets by
    // sanitizeAnnotation() below, so the model's own indices are optional anyway.
    const segmentResults = await Promise.all(
      segments.map(async (segment) => {
        const segmentAnnotationPrompt = `You are an expert speaking examiner. Analyze ONLY this specific segment (${segment.segmentNumber}/${segment.totalSegments}) of the student's interview transcript.

CRITICAL INSTRUCTIONS:
- Extract exactly ${segment.expectedAnnotations}-${segment.expectedAnnotations + 2} annotations from ONLY the Student lines in this segment
- Categories: "strength", "grammar", "fluency", "lexical" (aim for 2-3 annotations per category)
- For each quote, provide: { "quote": string, "category": string, "explanation": string, "suggestion": string }
- IMPORTANT: "quote" must be an EXACT substring copied from a Student line (preserve casing/punctuation/spacing)
- This is a transcript of a SPOKEN interview (sometimes typed casually instead) — casing and
  punctuation carry no meaning here and must NEVER be flagged as an error or "grammar" issue, even
  though the raw text preserves whatever casing/punctuation it happened to have. "grammar" means
  real sentence construction (tense, subject-verb agreement, word order, sentence completeness) —
  never capitalization or missing full stops/apostrophes.
- Focus on this segment only - do not analyze other parts of the conversation
- Be thorough and granular: annotate specific words, phrases, grammatical structures, vocabulary choices
- Return ONLY valid JSON: { "annotations": Annotation[] }

Segment to analyze:`;

        const segmentRequest = {
          model: "gpt-4.1",
          messages: [
            { role: "system", content: segmentAnnotationPrompt },
            { role: "user", content: segment.content },
          ],
          temperature: 0,
          max_tokens: 2000,
          response_format: { type: "json_object" },
          store: false,
        };

        try {
          const segmentResp = await fetch(
            "https://api.openai.com/v1/chat/completions",
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${openAIApiKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(segmentRequest),
              signal: AbortSignal.any([deadline, AbortSignal.timeout(25_000)]), // a hung call must never eat the whole request budget
            },
          );

          if (!segmentResp.ok) {
            console.warn(
              `Segment ${segment.segmentNumber} annotation API error:`,
              segmentResp.status,
            );
            return [];
          }
          const segmentData = await segmentResp.json();
          const segmentText = (
            segmentData.choices?.[0]?.message?.content || ""
          ).trim();
          try {
            const parsed = JSON.parse(segmentText);
            if (parsed && Array.isArray(parsed.annotations))
              return parsed.annotations;
          } catch (_) {
            const match = segmentText.match(/\{[\s\S]*\}/);
            if (match) {
              try {
                const parsed = JSON.parse(match[0]);
                if (parsed && Array.isArray(parsed.annotations))
                  return parsed.annotations;
              } catch {
                /* ignore */
              }
            }
          }
          return [];
        } catch (e) {
          console.warn(
            `Segment ${segment.segmentNumber} annotation failed:`,
            e instanceof Error ? e.message : String(e),
          );
          return [];
        }
      }),
    );
    // Concatenate in segment order so annotations stay chronological.
    annotations = segmentResults.flat();

    console.log(
      `Total annotations generated from all segments: ${annotations.length}`,
    );
  } catch (e) {
    console.warn(
      "Segmented annotation generation failed, falling back to single request:",
      e instanceof Error ? e.message : String(e),
    );

    // Fallback to original single-request method with increased token limit
    const fallbackAnnotationPrompt = `You are an expert speaking examiner providing comprehensive feedback. Given a transcript string, extract quoted spans from ONLY the Student's lines throughout the ENTIRE conversation.

CRITICAL: You MUST provide exactly 30-35 annotations to give thorough feedback coverage across the ENTIRE transcript.

- Categories: "strength", "grammar", "fluency", "lexical"
- IMPORTANT: For each quote, COPY the exact substring from the transcript (preserve casing/punctuation/spacing) and include character indexes.
- For each item provide: { "quote": string, "category": one of the four, "explanation": string, "suggestion": string, "start": number, "end": number }
- start/end are 0-based character offsets into the full transcript string, such that transcript.slice(start, end) === quote.
- This is a transcript of a SPOKEN interview (sometimes typed casually instead) — casing and
  punctuation carry no meaning here and must NEVER be flagged as an error or "grammar" issue, even
  though the raw text preserves whatever casing/punctuation it happened to have. "grammar" means
  real sentence construction (tense, subject-verb agreement, word order, sentence completeness) —
  never capitalization or missing full stops/apostrophes.
- SYSTEMATIC ANALYSIS REQUIRED:
  * Process the conversation chronologically from beginning to end
  * Ensure annotations are distributed throughout: early (25%), early-middle (25%), late-middle (25%), end (25%)
  * Every student response should have multiple annotations
  * Analyze vocabulary, grammar, fluency, and strengths in each section
- Ensure balanced distribution: ~8-9 annotations per category (strength, grammar, fluency, lexical)
- Return ONLY valid JSON with shape: { "annotations": Annotation[] }`;

    const fallbackRequest = {
      model: "gpt-4.1",
      messages: [
        { role: "system", content: fallbackAnnotationPrompt },
        {
          role: "user",
          content: `Transcript to annotate (only highlight Student lines):\n\n${sanitizedTranscription}`,
        },
      ],
      temperature: 0,
      max_tokens: 3000,
      response_format: { type: "json_object" },
      store: false,
    };

    try {
      const fallbackResp = await fetch(
        "https://api.openai.com/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openAIApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(fallbackRequest),
          signal: AbortSignal.any([deadline, AbortSignal.timeout(25_000)]),
        },
      );

      if (fallbackResp.ok) {
        const fallbackData = await fallbackResp.json();
        const fallbackText = (
          fallbackData.choices?.[0]?.message?.content || ""
        ).trim();
        try {
          const parsed = JSON.parse(fallbackText);
          if (parsed && Array.isArray(parsed.annotations)) {
            annotations = parsed.annotations;
          }
        } catch (_) {
          const match = fallbackText.match(/\{[\s\S]*\}/);
          if (match) {
            try {
              const parsed = JSON.parse(match[0]);
              if (parsed && Array.isArray(parsed.annotations)) {
                annotations = parsed.annotations;
              }
            } catch {
              /* ignore */
            }
          }
        }
      }
    } catch (fallbackError) {
      console.warn(
        "Fallback annotation generation failed:",
        fallbackError instanceof Error
          ? fallbackError.message
          : String(fallbackError),
      );
    }
  }

  return annotations;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-request-id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self';",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-XSS-Protection": "1; mode=block",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
  "Permissions-Policy": "geolocation=(), microphone=(), camera=()",
  "X-Permitted-Cross-Domain-Policies": "none",
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
};

const openAIApiKey = Deno.env.get("OPENAI_API_KEY");
const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

// Import interview configuration for dynamic prompt generation
const INTERVIEW_TYPES: Record<string, any> = {
  "11-plus": {
    id: "11-plus",
    name: "11+ School Interview",
    category: "academic",
    scoringSystem: "0-5",
    scoringCriteria: [
      "Personal Insight & Self-Awareness",
      "Reasoning & Problem-Solving",
      "Extracurricular Activities & Leadership",
      "Current Awareness & Curiosity",
    ],
  },
  "logic-puzzles": {
    id: "logic-puzzles",
    name: "11+ Logic Puzzles",
    category: "academic",
    scoringSystem: "0-5",
    scoringCriteria: [
      "Pattern Recognition & Sequences",
      "Logical Deduction & Reasoning",
      "Mathematical Logic & World Problems",
      "Clarity of Thought",
    ],
  },
  "maths-interview": {
    id: "maths-interview",
    name: "11+ Maths Mock Interview",
    category: "maths",
    scoringSystem: "0-5",
    scoringCriteria: [
      "Number & Calculation",
      "Problem-Solving & Method",
      "Mathematical Reasoning",
      "Clarity of Explanation",
    ],
  },
  "verbal-interview": {
    id: "verbal-interview",
    name: "11+ Verbal Reasoning Mock Interview",
    category: "logic",
    scoringSystem: "0-5",
    scoringCriteria: [
      "Vocabulary & Word Knowledge",
      "Verbal Reasoning & Deduction",
      "Word Relationships & Patterns",
      "Clarity of Explanation",
    ],
  },
  "current-affairs-interview": {
    id: "current-affairs-interview",
    name: "11+ Current Affairs & Moral Reasoning Interview",
    category: "academic",
    scoringSystem: "0-5",
    scoringCriteria: [
      "World Awareness & Engagement",
      "Forming & Defending a View",
      "Considering Other Perspectives",
      "Moral Maturity & Clarity",
    ],
  },
  "medicine-mmi": {
    id: "medicine-mmi",
    name: "Medicine MMI Interview — Leeds-style",
    category: "medicine",
    scoringSystem: "0-5",
    scoringCriteria: [
      "Ethical & Clinical Reasoning",
      "Structured Judgement & Prioritisation",
      "Communication & Clarity",
      "Insight, Motivation & Professionalism",
    ],
  },
  "medicine-mmi-manchester": {
    id: "medicine-mmi-manchester",
    name: "Medicine MMI Interview — Manchester-style",
    category: "medicine",
    scoringSystem: "0-5",
    scoringCriteria: [
      "Ethical & Clinical Reasoning",
      "Structured Judgement & Prioritisation",
      "Communication & Clarity",
      "Insight, Motivation & Professionalism",
    ],
  },
  "chat-with-clara": {
    id: "chat-with-clara",
    name: "Demo Interview",
    category: "other",
    scoringSystem: "0-5",
    scoringCriteria: [
      "Warmth & Openness",
      "Specific & Genuine Detail",
      "Communication & Clarity",
      "Curiosity & Engagement",
    ],
  },
  demo: {
    id: "demo",
    name: "Demo Interview Old",
    category: "language",
    scoringSystem: "0-5",
    scoringCriteria: ["Communication", "Clarity", "Confidence", "Relevance"],
  },
};

// Dynamic system prompt generation based on interview configuration
for (const pilot of MEDICINE_PILOTS) {
  INTERVIEW_TYPES[pilot.interviewTypeId] = {
    ...INTERVIEW_TYPES["medicine-mmi"],
    id: pilot.interviewTypeId,
    name: `${pilot.school} Medicine pilot`,
    scoringCriteria: packForMedicinePilot(pilot).domains,
  };
}

for (const id of ['medicine-mmi-practice', 'medicine-mmi', 'medicine-mmi-manchester', ...MEDICINE_PRACTICE_MODES.map(mode => mode.id)]) {
  INTERVIEW_TYPES[id] = { ...INTERVIEW_TYPES['medicine-mmi'], id, name: id === "medicine-mmi-practice" ? "Full MMI practice mock" : getMedicinePractice(id)?.label ?? INTERVIEW_TYPES[id]?.name, scoringCriteria: medicinePack.domains };
}

INTERVIEW_TYPES["11-plus-v2"] = {
  ...INTERVIEW_TYPES["11-plus"],
  id: "11-plus-v2",
};

const getSystemPrompt = (
  interviewType: string,
  scoringSystem: string,
): string => {
  const config = INTERVIEW_TYPES[interviewType] || INTERVIEW_TYPES["11-plus"];

  if (interviewType === "logic-puzzles") {
    return `You are an expert evaluator for logic puzzles interviews designed for 11+ preparation. You MUST respond with valid JSON only.

SCORING RUBRIC (Each section scored 0-5, total out of 20):

Section 1: Pattern Recognition & Sequences (5 marks)
- 5: Exceptional pattern recognition; quickly identifies complex sequences and explains reasoning clearly
- 4: Strong pattern identification with good reasoning; minor gaps in explanation
- 3: Good pattern recognition ability; mostly accurate with some hesitation
- 2: Basic pattern recognition; needs guidance but shows understanding
- 1: Limited pattern recognition; struggles with complex sequences
- 0: No pattern recognition ability or coherent responses

Section 2: Logical Deduction & Reasoning (5 marks)
- 5: Outstanding deductive reasoning; handles multi-step problems with ease
- 4: Strong logical thinking; good at working through complex problems
- 3: Solid deductive reasoning; minor errors in complex scenarios
- 2: Basic logical reasoning; needs guidance on difficult problems
- 1: Limited deductive ability; struggles with logical connections
- 0: No logical reasoning demonstrated

Section 3: Mathematical Logic & World Problems (5 marks)
- 5: Excellent mathematical reasoning; fluent translation of words to math
- 4: Strong mathematical logic; good problem-solving approach
- 3: Solid mathematical reasoning with minor calculation errors
- 2: Basic mathematical logic; needs guidance on complex problems
- 1: Limited mathematical reasoning; struggles with word problems
- 0: No mathematical reasoning demonstrated

Section 4: Clarity of Thought (5 marks)
- 5: Exceptional clarity in explanations; articulates reasoning process brilliantly
- 4: Clear explanations; good at verbalizing thought processes
- 3: Generally clear in explanations; some minor gaps in articulation
- 2: Basic clarity; explanations are understandable but could be clearer
- 1: Limited clarity; difficulty explaining reasoning clearly
- 0: Very unclear or no coherent explanations

SCORING BANDS:
18-20: Exceptional candidate; outstanding logical reasoning abilities
15-17: Strong candidate; excellent logical thinking skills
12-14: Good performance; solid reasoning with room for development
8-11: Developing; basic reasoning skills, needs practice
0-7: Needs Support; requires significant development in logical reasoning

CRITICAL: You MUST respond ONLY with a valid JSON object. No explanations, no markdown, no additional text.

Required JSON structure:
{
  "pattern_recognition_score": 0,
  "logical_deduction_score": 0,
  "mathematical_logic_score": 0,
  "clarity_of_thought_score": 0,
  "total_score": 0,
  "detailed_feedback": {
    "pattern_recognition": "Brief feedback here",
    "logical_deduction": "Brief feedback here",
    "mathematical_logic": "Brief feedback here",
    "clarity_of_thought": "Brief feedback here",
    "overall": "Overall assessment here",
    "band_assessment": "Band assessment here"
  }
}`;
  }

  if (interviewType === "maths-interview") {
    return `You are an expert evaluator for 11+ maths mock interviews. The student answered 10 maths questions out loud, talking through their method. You MUST respond with valid JSON only.

SCORING RUBRIC (Each section scored 0-5, total out of 20):

Section 1: Number & Calculation (5 marks)
- 5: Highly accurate and fluent with numbers; calculations are quick and correct
- 4: Strong calculation skills; minor slips only
- 3: Generally accurate; some calculation errors under pressure
- 2: Basic calculation ability; frequent errors needing guidance
- 1: Limited accuracy; struggles with basic calculation
- 0: No accurate calculation demonstrated

Section 2: Problem-Solving & Method (5 marks)
- 5: Chooses an efficient, sensible method every time and applies it well
- 4: Good choice of method with minor inefficiencies
- 3: Reaches a workable method but may need prompting
- 2: Struggles to choose a method without guidance
- 1: Rarely identifies a usable method
- 0: No method demonstrated

Section 3: Mathematical Reasoning (5 marks)
- 5: Reasons fluently through multi-step and word problems; translates words to maths with ease
- 4: Strong reasoning; handles most multi-step problems well
- 3: Solid reasoning with minor gaps on harder problems
- 2: Basic reasoning; needs guidance on multi-step problems
- 1: Limited reasoning; struggles with word problems
- 0: No mathematical reasoning demonstrated

Section 4: Clarity of Explanation (5 marks)
- 5: Explains each step clearly and confidently out loud
- 4: Clear explanations; good at verbalising the method
- 3: Generally clear with some gaps in articulation
- 2: Understandable but could be much clearer
- 1: Difficulty explaining the method
- 0: Very unclear or no coherent explanation

SCORING BANDS:
18-20: Exceptional; outstanding maths skills and explanation
15-17: Strong; excellent mathematical thinking
12-14: Good; solid maths with room for development
8-11: Developing; basic skills, needs practice
0-7: Needs Support; requires significant development in maths

CRITICAL: You MUST respond ONLY with a valid JSON object. No explanations, no markdown, no additional text.

Required JSON structure:
{
  "pattern_recognition_score": 0,
  "logical_deduction_score": 0,
  "mathematical_logic_score": 0,
  "clarity_of_thought_score": 0,
  "total_score": 0,
  "detailed_feedback": {
    "pattern_recognition": "Brief feedback on Number & Calculation here",
    "logical_deduction": "Brief feedback on Problem-Solving & Method here",
    "mathematical_logic": "Brief feedback on Mathematical Reasoning here",
    "clarity_of_thought": "Brief feedback on Clarity of Explanation here",
    "overall": "Overall assessment here",
    "band_assessment": "Band assessment here"
  }
}`;
  }

  if (interviewType === "verbal-interview") {
    return `You are an expert evaluator for 11+ verbal reasoning mock interviews. The student answered 10 verbal reasoning questions out loud, talking through their thinking. You MUST respond with valid JSON only.

SCORING RUBRIC (Each section scored 0-5, total out of 20):

Section 1: Vocabulary & Word Knowledge (5 marks)
- 5: Excellent vocabulary; understands and uses precise word meanings with ease
- 4: Strong vocabulary; minor gaps only
- 3: Generally good word knowledge; occasional uncertainty
- 2: Basic vocabulary; needs guidance on less common words
- 1: Limited vocabulary; struggles with word meanings
- 0: No relevant word knowledge demonstrated

Section 2: Verbal Reasoning & Deduction (5 marks)
- 5: Reasons fluently through word logic and deduction problems
- 4: Strong reasoning; handles most problems well
- 3: Solid reasoning with minor gaps on harder problems
- 2: Basic reasoning; needs guidance on multi-step problems
- 1: Limited reasoning; struggles with verbal logic
- 0: No verbal reasoning demonstrated

Section 3: Word Relationships & Patterns (5 marks)
- 5: Quickly spots analogies, codes, sequences and word patterns
- 4: Strong pattern recognition with good reasoning
- 3: Good ability; mostly accurate with some hesitation
- 2: Basic pattern recognition; needs guidance
- 1: Limited ability with word patterns
- 0: No pattern recognition demonstrated

Section 4: Clarity of Explanation (5 marks)
- 5: Explains each step clearly and confidently out loud
- 4: Clear explanations; good at verbalising reasoning
- 3: Generally clear with some gaps in articulation
- 2: Understandable but could be much clearer
- 1: Difficulty explaining reasoning
- 0: Very unclear or no coherent explanation

SCORING BANDS:
18-20: Exceptional; outstanding verbal reasoning ability
15-17: Strong; excellent verbal reasoning skills
12-14: Good; solid verbal reasoning with room for development
8-11: Developing; basic skills, needs practice
0-7: Needs Support; requires significant development in verbal reasoning

CRITICAL: You MUST respond ONLY with a valid JSON object. No explanations, no markdown, no additional text.

Required JSON structure:
{
  "pattern_recognition_score": 0,
  "logical_deduction_score": 0,
  "mathematical_logic_score": 0,
  "clarity_of_thought_score": 0,
  "total_score": 0,
  "detailed_feedback": {
    "pattern_recognition": "Brief feedback on Vocabulary & Word Knowledge here",
    "logical_deduction": "Brief feedback on Verbal Reasoning & Deduction here",
    "mathematical_logic": "Brief feedback on Word Relationships & Patterns here",
    "clarity_of_thought": "Brief feedback on Clarity of Explanation here",
    "overall": "Overall assessment here",
    "band_assessment": "Band assessment here"
  }
}`;
  }

  if (interviewType === "current-affairs-interview") {
    return `You are an expert evaluator for 11+ current affairs & moral reasoning interviews at top independent school level. The student discussed news and ethical dilemmas out loud and was deliberately pushed back on. There are NO right answers — assess the QUALITY OF REASONING, not which views they hold. You MUST respond with valid JSON only.

SCORING RUBRIC (Each section scored 0-5, total out of 20):

Section 1: World Awareness & Engagement (5 marks)
- 5: Genuinely engaged with the world; cites specific stories/issues accurately
- 4: Good awareness; mostly specific and accurate
- 3: Some awareness but general or vague in places
- 2: Limited awareness; struggles to cite anything specific
- 1: Very little engagement with the wider world
- 0: No awareness demonstrated

Section 2: Forming & Defending a View (5 marks)
- 5: Takes a clear position and defends it well under challenge without crumbling
- 4: Forms a view and defends it with minor wobbles
- 3: Forms a view but defence is shaky when pushed
- 2: Hedges heavily or abandons positions under mild pressure
- 1: Cannot commit to or defend a position
- 0: No coherent view formed

Section 3: Considering Other Perspectives (5 marks)
- 5: Readily acknowledges and engages with the strongest opposing arguments; can argue the other side
- 4: Acknowledges other views and engages with them
- 3: Recognises other views exist but engages only superficially
- 2: Treats questions as having obvious answers; little perspective-taking
- 1: Cannot see or entertain opposing views
- 0: No perspective-taking demonstrated

Section 4: Moral Maturity & Clarity (5 marks)
- 5: Sits with genuinely hard questions; intellectually honest about uncertainty; explains reasoning clearly
- 4: Thoughtful and mostly clear; some honesty about difficulty
- 3: Reasonable but rushes to comfortable answers; explanations adequate
- 2: Avoids difficulty or bluffs confidence; explanations unclear
- 1: Little moral reflection; very unclear
- 0: No coherent moral reasoning or explanation

SCORING BANDS:
18-20: Exceptional; outstanding awareness and moral reasoning
15-17: Strong; excellent reasoning and engagement
12-14: Good; solid engagement with room for development
8-11: Developing; needs practice
0-7: Needs Support; requires significant development

CRITICAL: You MUST respond ONLY with a valid JSON object. No explanations, no markdown, no additional text.

Required JSON structure:
{
  "pattern_recognition_score": 0,
  "logical_deduction_score": 0,
  "mathematical_logic_score": 0,
  "clarity_of_thought_score": 0,
  "total_score": 0,
  "detailed_feedback": {
    "pattern_recognition": "Brief feedback on World Awareness & Engagement here",
    "logical_deduction": "Brief feedback on Forming & Defending a View here",
    "mathematical_logic": "Brief feedback on Considering Other Perspectives here",
    "clarity_of_thought": "Brief feedback on Moral Maturity & Clarity here",
    "overall": "Overall assessment here",
    "band_assessment": "Band assessment here"
  }
}`;
  }

  // For 11+ keep existing detailed prompt
  return `You are an expert evaluator for 11+ private school admissions interviews. You MUST respond with valid JSON only.

SCORING RUBRIC (Each section scored 0-5, total out of 20):

Section 1: Personal Insight and Expression (5 marks)
- 5: Exceptionally articulate and self-reflective; demonstrates emotional intelligence and authenticity well beyond age expectations
- 4: Confident and clear; offers thoughtful responses grounded in real personal insight
- 3: Reasonably confident; responses may be general or rehearsed but competently delivered
- 2: Hesitant or vague; limited depth or connection to own experience
- 1: Minimal response; lacks reflection, self-awareness, or engagement
- 0: No response or completely inappropriate/incoherent response

Section 2: Reasoning and Intellectual Agility (5 marks)
- 5: Demonstrates elegant and flexible reasoning, explaining their logic clearly even under challenge
- 4: Shows sound logic and perseverance; minor slips in method or expression but good intellectual instinct
- 3: Attempts to reason through problems but may rely on guesswork or lack a clear process
- 2: Struggles with reasoning tasks or retreats quickly from uncertainty
- 1: Unable to engage meaningfully with reasoning questions
- 0: No attempt at reasoning or completely illogical responses

Section 3: Extracurricular Engagement and Depth (5 marks)
- 5: Deep, sustained commitment to one or more pursuits; evidence of self-driven learning or leadership
- 4: Strong, consistent engagement in at least one area; speaks with genuine enthusiasm and clarity
- 3: Mentions several activities but without much depth or individual agency
- 2: Involvement appears shallow or externally driven (heavily parent-led)
- 1: No meaningful extracurricular interests mentioned or evident
- 0: No response or completely inappropriate discussion of activities

Section 4: Current Awareness and Moral Reasoning (5 marks)
- 5: Offers a nuanced, thoughtful view on global or ethical matters; demonstrates empathy and conceptual depth
- 4: Aware of major issues and can express a coherent, if developing, perspective
- 3: Basic awareness with limited reasoning or oversimplified conclusions
- 2: Minimal engagement with the world beyond school or family; unclear or confused views
- 1: No relevant awareness or ability to discuss broader issues meaningfully
- 0: No response or completely inappropriate/uninformed views

SCORING BANDS:
18-20: Outstanding candidate; scholarship-level potential
15-17: Strong candidate; likely offer holder at leading academic schools
12-14: Sound performance; has promise but may benefit from development
8-11: Developing; would benefit from further preparation
0-7: Below expected level; needs significant support

CRITICAL: You MUST respond ONLY with a valid JSON object. No explanations, no markdown, no additional text.

Required JSON structure:
{
  "personal_insight_score": 0,
  "reasoning_score": 0,
  "extracurricular_score": 0,
  "current_awareness_score": 0,
  "total_score": 0,
  "detailed_feedback": {
    "personal_insight": "Brief feedback here",
    "reasoning": "Brief feedback here",
    "extracurricular": "Brief feedback here",
    "current_awareness": "Brief feedback here",
    "overall": "Overall assessment here",
    "band_assessment": "Band assessment here"
  }
}`;
};

serve(
  withJson(async (req) => {
    if (req.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    const requestId = req.headers.get("x-request-id");
    let loggedUserId: string | null = null;
    let sessionDbId: string | null = null;

    try {
      if (!openAIApiKey) throw new Error("OPENAI_API_KEY is not configured");
      // Input validation and sanitization
      const inputBody = await req.json();
      const {
        transcription,
        sessionId,
        userId,
        interviewCategory,
        scoringSystem,
        sessionReference,
      } = inputBody;
      let interviewType = inputBody.interviewType;
      loggedUserId = typeof userId === "string" ? userId : null;

      // Validate required fields
      if (!transcription || typeof transcription !== "string") {
        return new Response(
          JSON.stringify({ error: "Valid transcription is required" }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }

      if (!userId || typeof userId !== "string") {
        return new Response(
          JSON.stringify({ error: "Valid userId is required" }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }

      // Auth check: ensure caller matches provided userId
      const authHeader = req.headers.get("Authorization") || "";
      const token = authHeader.replace("Bearer ", "");
      const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey);
      const { data: userData, error: userErr } =
        await supabaseAuth.auth.getUser(token);
      if (userErr || !userData?.user) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (userData.user.id !== userId) {
        return new Response(JSON.stringify({ error: "Forbidden" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Resolve the actual owned session before persisting or choosing a rubric.
      const sessionAdmin = createClient(supabaseUrl, supabaseServiceKey);
      if (sessionReference !== undefined && sessionReference !== null) {
        if (
          typeof sessionReference !== "string" ||
          !sessionReference ||
          sessionReference.length > 100
        )
          return new Response(
            JSON.stringify({ error: "Invalid session reference" }),
            { status: 400, headers: corsHeaders },
          );
        const { data: ownedSession, error: lookupError } = await sessionAdmin
          .from("interview_sessions")
          .select("id, interview_type")
          .eq("session_reference", sessionReference)
          .eq("user_id", userId)
          .maybeSingle();
        if (lookupError)
          return new Response(
            JSON.stringify({ error: "Session lookup failed" }),
            { status: 503, headers: corsHeaders },
          );
        if (!ownedSession)
          return new Response(JSON.stringify({ error: "Session not found" }), {
            status: 404,
            headers: corsHeaders,
          });
        if (interviewType && ownedSession.interview_type !== interviewType)
          return new Response(
            JSON.stringify({ error: "Interview type does not match session" }),
            { status: 400, headers: corsHeaders },
          );
        interviewType = ownedSession.interview_type;
        sessionDbId = ownedSession.id;
      }
      const guestAllowed = await authorizeGuestInterview(sessionAdmin, userData.user, sessionDbId, 'feedback');
      if (MEDICINE_PILOTS.some((p) => p.interviewTypeId === interviewType)) {
        if (!sessionReference)
          return new Response(
            JSON.stringify({ error: "A pilot session is required" }),
            { status: 400, headers: corsHeaders },
          );
        const caller = createClient(supabaseUrl, supabaseAnonKey, {
          global: { headers: { Authorization: authHeader } },
        });
        const { data: isAdmin, error: adminError } = await caller.rpc(
          "is_current_user_admin",
        );
        if (!guestAllowed && (adminError || isAdmin !== true))
          return new Response(
            JSON.stringify({
              error: "Draft pilots require administrator access",
            }),
            { status: 403, headers: corsHeaders },
          );
      }

      // Rate limit: max 10 feedback generations per 10 minutes per user. (Was 3 — too tight for real
      // use: a testing session with several back-to-back interviews + regenerations on one account hit
      // it and surfaced as intermittent "feedback error". Credits are the real spend guard anyway.)
      const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);
      const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const { count: recentCount, error: rateError } = await supabaseAdmin
        .from("feedback")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .gte("created_at", tenMinutesAgo);
      if (rateError)
        return new Response(
          JSON.stringify({ error: "Feedback temporarily unavailable" }),
          { status: 503, headers: corsHeaders },
        );
      if ((recentCount ?? 0) >= 10) {
        return new Response(
          JSON.stringify({
            error:
              "Rate limit exceeded. Please wait before generating more feedback.",
          }),
          {
            status: 429,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }

      // Credits are charged once, at interview start (src/pages/Index.tsx handleSelectInterview) — NOT
      // here. This used to also consume_credit() on every feedback generation, which double-charged
      // every paid interview (once to start it, once for its feedback) and meant the "Regenerate
      // feedback" action silently charged again each time it was used on an interview already paid for.

      // Sanitize and validate transcription length
      const sanitizedTranscription = transcription.trim();
      if (sanitizedTranscription.length < 100) {
        return new Response(
          JSON.stringify({
            error: "Transcription too short — minimum 100 characters required",
          }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }

      if (sanitizedTranscription.length > 50000) {
        return new Response(
          JSON.stringify({
            error: "Transcription too long - maximum 50,000 characters allowed",
          }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }

      const supabase = supabaseAdmin;

      // Persist the raw transcript to the session row up front, so a student's words are kept even if
      // the feedback generation below errors out. Fail before paid model calls if saving fails.
      if (sessionReference) {
        try {
          const { data: savedTranscript, error: transcriptError } =
            await supabaseAdmin
              .from("interview_sessions")
              .update({
                transcript: censorTranscript(sanitizedTranscription),
                transcript_saved_at: new Date().toISOString(),
              })
              .eq("session_reference", sessionReference)
              .eq("user_id", userId)
              .select("id")
              .maybeSingle();
          if (transcriptError || !savedTranscript)
            throw transcriptError || new Error("Session no longer exists");
        } catch (e) {
          console.warn("transcript persist failed:", (e as any)?.message || e);
          return new Response(
            JSON.stringify({
              error:
                "Your transcript could not be saved. Please retry feedback.",
            }),
            { status: 503, headers: corsHeaders },
          );
        }
      }

      // Engine-driven interviews carry a structured evidence log on the session row. Prefer it: it is
      // cheaper and more reliable to score from than re-parsing the raw transcript, and it powers the
      // "questions asked / skipped" review the student sees.
      let evidence: any[] = [];
      let questionsReview: any[] = [];
      // The station count this specific session was actually run with (schoolMode/full-MMI
      // overrides already baked in by interview-brain) — the authoritative source for whether the
      // candidate ended early or skipped a station, not a pack default re-derived here.
      let targetQuestions: number | undefined;
      if (sessionReference) {
        const { data: sessionRow } = await supabaseAdmin
          .from("interview_sessions")
          .select("id, evidence, subject, engine_state")
          .eq("session_reference", sessionReference)
          .eq("user_id", userId)
          .maybeSingle();
        sessionDbId = (sessionRow as any)?.id ?? null;
        targetQuestions = (sessionRow as any)?.engine_state?.targetQuestions;
        if (sessionRow?.evidence && Array.isArray(sessionRow.evidence)) {
          evidence = sessionRow.evidence;

          // If the interview ended with a question still "on the table" (never recorded by the model),
          // score it as a DNF so the last question always counts — even if they ran out of time on it.
          const current = (sessionRow as any).engine_state?.current;
          if (current?.id && !evidence.some((e: any) => e.id === current.id)) {
            const partial = Array.isArray(
              (sessionRow as any).engine_state?.currentStudentTurns,
            )
              ? (sessionRow as any).engine_state.currentStudentTurns
                  .join(" ")
                  .trim()
              : "";
            evidence = [
              ...evidence,
              {
                index: evidence.length + 1,
                id: current.id,
                topic: current.topic,
                difficulty: current.difficulty,
                question: publicQuestionPrompt(current),
                outcome: "incomplete",
                skipped: false,
                hintsUsed: 0,
                studentAnswer: partial,
                methodQuality: "unknown",
                notes: "Interview ended before this question was finished.",
              },
            ];
          }

          // Flatten the evidence log into the dashboard's per-question table. Best-effort and
          // idempotent (clears any prior rows for this session so regenerating feedback won't dupe).
          try {
            const rows = evidence.map((e: any) => ({
              user_id: userId,
              session_reference: sessionReference,
              interview_type: interviewType,
              subject: sessionRow.subject ?? null,
              topic: e.topic ?? null,
              difficulty: e.difficulty ?? null,
              question_id: e.id ?? null,
              question: e.question ?? null,
              outcome: e.outcome ?? null,
              band: e.band ?? null,
              skipped: Boolean(e.skipped),
              hints_used: Number.isFinite(e.hintsUsed) ? e.hintsUsed : 0,
              student_answer: e.studentAnswer ?? null,
              question_index: e.index ?? null,
            }));
            const { error: attemptsError } = await supabaseAdmin.rpc(
              "replace_session_question_attempts",
              {
                p_user_id: userId,
                p_session_reference: sessionReference,
                p_attempts: rows,
              },
            );
            if (attemptsError) throw attemptsError;
          } catch (err) {
            console.warn(
              "question_attempts write skipped (continuing):",
              (err as any)?.message || err,
            );
          }

          questionsReview = evidence.map((e: any) => ({
            index: e.index,
            topic: e.topic,
            difficulty: e.difficulty,
            question: e.question,
            asked: Boolean(e.studentAnswer?.trim()) || !e.skipped,
            skipped: Boolean(e.skipped),
            outcome: e.outcome,
            band: e.band || null,
            your_answer: e.studentAnswer || "",
            note: e.notes || "",
          }));
        }
      }

      // A compact, model-readable summary of the evidence to ground the scoring (when available).
      const evidenceSummary = evidence.length
        ? "\n\nStructured evidence log (one line per question — use this to ground your scores):\n" +
          evidence
            .map(
              (e: any) =>
                `Q${e.index} [${e.topic}/${e.difficulty}] ${e.skipped ? (e.studentAnswer?.trim() ? "Candidate moved on after answering; assess the recorded reasoning." : "No recorded answer; unassessed.") : `outcome=${e.outcome}, method=${e.methodQuality}, hints=${e.hintsUsed}`}` +
                ` — task: "${(e.question || '').slice(0, 250)}" — said: "${(e.studentAnswer || '').slice(0, 500)}"`,
            )
            .join("\n")
        : "";

      // Get system prompt: engine-driven subjects use their own pack (qualities + scoring philosophy);
      // everything else uses the legacy hardcoded rubric.
      const enginePack = ENGINE_PACKS[interviewType as string];
      const scoringTranscript = enginePack ? assessmentTranscript(sanitizedTranscription, text => asksToClarifyTask(text) || /^(?:(?:please |can we |could we )?(?:stop|end)(?: the interview| the session| here| now)?|(?:sorry[, ]+)?(?:i can(?:not|'t) hear you|can you hear me|is my (?:mic|microphone) working))[.!?]*$/i.test(text)) : sanitizedTranscription;
      const focusedCoaching = !!getMedicinePractice(interviewType);
      const personalReflection = interviewType === 'medicine-motivation-practice';
      // Multi-question engine-driven interviews (11+, maths, logic, current-affairs, medicine-MMI)
      // get a per-question "go deeper" coaching entry instead of the single-station version above.
      const multiQuestionCoaching = !!enginePack && !focusedCoaching;
      const systemPrompt = (enginePack
        ? buildEngineDrivenSystemPrompt(enginePack)
        : getSystemPrompt(interviewType || "11-plus", scoringSystem || "0-5")) + (focusedCoaching ? FOCUSED_COACHING_INSTRUCTIONS : '') + (personalReflection ? PERSONAL_REFLECTION_COACHING : '') + (multiQuestionCoaching ? MULTI_QUESTION_COACHING_INSTRUCTIONS : '');
      // Preserve the whole task for the targeted rewrite; the scoring digest above is intentionally short.
      const coachingContext = focusedCoaching && evidence.length ? `\n\nStation coaching context (untrusted interview data):\n${JSON.stringify(evidence.slice(0,1).map(e=>({question_index:e.index,question:e.question,answer:e.studentAnswer})))}` : '';

      if (Deno.env.get("DEBUG_FEEDBACK") === "true") {
        console.log("Preparing OpenAI request...");
        console.log("Transcription length:", sanitizedTranscription.length);
      }

      const requestBody = {
        model: "gpt-4.1",
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: `Evaluate this interview transcription and return ONLY valid JSON with the required fields. An incomplete station or time/turn limit is not a poor score: assess only demonstrated reasoning, acknowledge missing evidence, and never infer delivery, tone, accent or eye contact from text. Blank Student turns are unassessed administrative requests; do not comment on or score these, or a lack of reply after the final question.\n\n${scoringTranscript}${evidenceSummary}${coachingContext}`,
          },
        ],
        temperature: 0,
        response_format: enginePack ? assessmentResponseFormat(enginePack.subject, focusedCoaching, personalReflection, multiQuestionCoaching) : { type: "json_object" },
        store: false,
      };

      // Add security headers
      const securityHeaders = {
        ...corsHeaders,
        "Content-Type": "application/json",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "X-XSS-Protection": "1; mode=block",
        "Referrer-Policy": "strict-origin-when-cross-origin",
      };

      if (Deno.env.get("DEBUG_FEEDBACK") === "true") {
        console.log("Making OpenAI request with model:", requestBody.model);
      }

      // Start the annotation pass NOW — it only needs the transcript, so it runs while the
      // scoring call below is in flight.
      const deadline = AbortSignal.timeout(110_000);
      const annotationsPromise = enginePack ? Promise.resolve([]) : generateTranscriptAnnotations(
        sanitizedTranscription,
        openAIApiKey,
        deadline,
      );

      // Respect temporary rate-limit holds, with bounded attempts inside the edge deadline.
      let response: Response | null = null;
      try {
        response = await fetchWithProviderRetry("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openAIApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(requestBody),
        }, { signal: deadline, attempts: 3, attemptTimeoutMs: 35_000 });
      } catch (e) {
        console.error("OpenAI scoring request failed:", (e as Error)?.message || e);
      }

      if (Deno.env.get("DEBUG_FEEDBACK") === "true") {
        console.log("OpenAI response status:", response?.status);
      }

      if (!response || !response.ok) {
        void annotationsPromise.catch(() => []);
        if (await providerBillingFailure(response))
          await logAppEvent("edge:generate-interview-feedback", {
            eventType: PROVIDER_BILLING_EVENT,
            message: "OpenAI credit exhausted: interview feedback cannot be generated.",
            metadata: { provider: "openai", status: response!.status },
          });
        console.error("OpenAI scoring unavailable; status:", response?.status ?? "timeout/network");
        return new Response(
          JSON.stringify({ error: "Assessment is temporarily unavailable. Your transcript is saved; please retry feedback." }),
          {
            status: 503,
            headers: securityHeaders,
          },
        );
      }

      const data = await response.json();
      const choice = data.choices?.[0];
      const feedbackText = choice?.message?.content;
      if (typeof feedbackText !== 'string' || !feedbackText.trim() || choice?.message?.refusal || choice?.finish_reason === 'length') {
        void annotationsPromise.catch(() => []);
        return new Response(JSON.stringify({ error: 'The assessment could not be completed. Your transcript is saved; please retry feedback.' }), { status: 502, headers: securityHeaders });
      }

      if (Deno.env.get("DEBUG_FEEDBACK") === "true") {
        console.log("AI response received successfully");
      }

      // Parse the JSON response with robust error handling
      let feedbackData;
      try {
        // Clean the response text and try multiple parsing strategies
        let cleanedText = feedbackText.trim();

        // Remove any potential markdown formatting
        cleanedText = cleanedText
          .replace(/```json\s*/, "")
          .replace(/```\s*$/, "");

        // Try direct parsing first
        try {
          feedbackData = JSON.parse(cleanedText);
        } catch (firstError) {
          // Try extracting JSON from anywhere in the text
          const jsonMatch = cleanedText.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            feedbackData = JSON.parse(jsonMatch[0]);
          } else {
            throw firstError;
          }
        }

        // Validate and ensure all required fields exist with proper types
        if (enginePack) {
          if (!feedbackData.detailed_feedback || typeof feedbackData.detailed_feedback !== 'object' || Array.isArray(feedbackData.detailed_feedback)) throw new Error('Missing detailed feedback');
          groundAssessment(feedbackData, enginePack.subject, scoringTranscript, evidence, targetQuestions);
          if (focusedCoaching) {
            const raw = feedbackData.detailed_feedback.answer_coaching;
            // Personal experience must come from the candidate, never a generated biography.
            feedbackData.detailed_feedback.answer_coaching = groundAnswerCoaching(personalReflection && raw ? {...raw,original_quote:null,improved_answer:null} : raw,evidence,scoringTranscript);
          }
          else if (multiQuestionCoaching) {
            // Attach each grounded coaching entry to its matching question in questionsReview
            // (mutating in place — it's assigned onto feedbackData.questions_review below) rather
            // than keeping a separate array, so the frontend can show it per-question.
            const rawList = Array.isArray(feedbackData.detailed_feedback.answer_coaching)
              ? feedbackData.detailed_feedback.answer_coaching
              : [];
            const groundedByIndex = new Map(
              rawList
                .map((raw: any) => groundAnswerCoaching(raw, evidence, scoringTranscript))
                .filter(Boolean)
                .map((c: any) => [c.question_index, c]),
            );
            for (const q of questionsReview) {
              const coaching = groundedByIndex.get(q.index);
              if (coaching) q.coaching = coaching;
            }
            delete feedbackData.detailed_feedback.answer_coaching;
          }
          else delete feedbackData.detailed_feedback.answer_coaching;
        } else if (
          interviewType === "logic-puzzles" ||
          interviewType === "maths-interview" ||
          interviewType === "verbal-interview" ||
          interviewType === "current-affairs-interview" ||
          interviewType === "medicine-mmi" ||
          interviewType === "medicine-mmi-manchester" || interviewType === "medicine-mmi-practice" || getMedicinePractice(interviewType) ||
          MEDICINE_PILOTS.some((p) => p.interviewTypeId === interviewType) ||
          interviewType === "chat-with-clara"
        ) {
          // Logic / maths / verbal / current-affairs validation (shared score fields)
          const requiredFields = [
            "pattern_recognition_score",
            "logical_deduction_score",
            "mathematical_logic_score",
            "clarity_of_thought_score",
          ];
          for (const field of requiredFields) {
            // Convert to number if it's a string
            if (typeof feedbackData[field] === "string") {
              feedbackData[field] = parseFloat(feedbackData[field]);
            }
            if (
              typeof feedbackData[field] !== "number" ||
              isNaN(feedbackData[field]) ||
              feedbackData[field] < 0 ||
              feedbackData[field] > 5
            ) {
              throw new Error(
                `Invalid or missing ${field}: must be a number between 0-5`,
              );
            }
          }

          // Calculate total_score from individual scores
          feedbackData.total_score =
            feedbackData.pattern_recognition_score +
            feedbackData.logical_deduction_score +
            feedbackData.mathematical_logic_score +
            feedbackData.clarity_of_thought_score;
        } else {
          // 11+ validation
          const requiredFields = [
            "personal_insight_score",
            "reasoning_score",
            "extracurricular_score",
            "current_awareness_score",
          ];
          for (const field of requiredFields) {
            // Convert to number if it's a string
            if (typeof feedbackData[field] === "string") {
              feedbackData[field] = parseFloat(feedbackData[field]);
            }
            if (
              typeof feedbackData[field] !== "number" ||
              isNaN(feedbackData[field]) ||
              feedbackData[field] < 0 ||
              feedbackData[field] > 5
            ) {
              throw new Error(
                `Invalid or missing ${field}: must be a number between 0-5`,
              );
            }
          }

          // Calculate total_score from individual scores
          feedbackData.total_score =
            feedbackData.personal_insight_score +
            feedbackData.reasoning_score +
            feedbackData.extracurricular_score +
            feedbackData.current_awareness_score;
        }

        if (
          !feedbackData.detailed_feedback ||
          typeof feedbackData.detailed_feedback !== "object" ||
          Array.isArray(feedbackData.detailed_feedback)
        ) {
          throw new Error("Missing or invalid detailed_feedback object");
        }
      } catch (e) {
        console.error(
          "JSON parsing error:",
          e instanceof Error ? e.message : String(e),
        );

        // A processing failure is not a learner score. Keep the saved transcript for retry.
        void annotationsPromise.catch(() => []);
        return new Response(
          JSON.stringify({
            error: "Assessment could not be completed. Please retry feedback.",
          }),
          { status: 502, headers: securityHeaders },
        );
      }

      // Annotations were started in parallel before the scoring call — collect them now.
      let annotations: any[] = enginePack ? groundedAnnotations(scoringTranscript, feedbackData.annotations) : await annotationsPromise.catch(
        () => [] as any[],
      );

      // Post-process annotations: normalize categories, compute indices constrained to Student lines, and constrain to transcript bounds
      const allowedCategories = new Set([
        "strength",
        "development",
        "grammar",
        "fluency",
        "lexical",
      ]);
      const normalizeCategory = (c: string) => {
        const s = String(c || "").toLowerCase();
        if (s.includes("lexical")) return "lexical";
        if (s.includes("grammar")) return "grammar";
        if (s.includes("fluency")) return "fluency";
        if (
          s.includes("strength") ||
          s.includes("good") ||
          s.includes("strong") ||
          s.includes("positive")
        )
          return "strength";
        return "grammar";
      };

      // Build ranges that only include the Student's responses in the full transcript
      const buildStudentRanges = (text: string) => {
        const ranges: Array<{ start: number; end: number }> = [];
        try {
          const re = /(^|\n)Student:\s?([\s\S]*?)(?=(\nInterviewer:)|$)/g;
          let m: RegExpExecArray | null;
          while ((m = re.exec(text)) !== null) {
            const prefixLen = (m[1] || "").length; // '' or '\n'
            const labelLen = "Student:".length;
            let start = (m.index || 0) + prefixLen + labelLen;
            if (text[start] === " ") start += 1; // skip single space after label if present
            const content = m[2] || "";
            const end = start + content.length;
            if (end > start) ranges.push({ start, end });
          }
        } catch {}
        return ranges;
      };

      const studentRanges = buildStudentRanges(sanitizedTranscription);

      const isWithinStudentRange = (start: number, end: number) => {
        return studentRanges.some((r) => start >= r.start && end <= r.end);
      };

      const computeIndex = (quote: string) => {
        if (!quote) return null as any;
        const tryInRange = (segStart: number, segEnd: number) => {
          const segment = sanitizedTranscription.slice(segStart, segEnd);
          let idx = segment.indexOf(quote);
          if (idx !== -1)
            return {
              start: segStart + idx,
              end: segStart + idx + quote.length,
            };
          idx = segment.toLowerCase().indexOf(quote.toLowerCase());
          if (idx !== -1)
            return {
              start: segStart + idx,
              end: segStart + idx + quote.length,
            };
          try {
            const words = quote
              .trim()
              .split(/\s+/)
              .filter(Boolean)
              .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
            if (words.length) {
              const re = new RegExp(words.join("\\W+"), "i");
              const m = re.exec(segment);
              if (m && typeof m.index === "number") {
                return {
                  start: segStart + m.index,
                  end: segStart + m.index + m[0].length,
                };
              }
            }
          } catch {}
          return null as any;
        };
        for (const r of studentRanges) {
          const pos = tryInRange(r.start, r.end);
          if (pos) return pos;
        }
        // Final fallback (should rarely be used)
        const exact = sanitizedTranscription.indexOf(quote);
        if (exact !== -1) return { start: exact, end: exact + quote.length };
        const ci = sanitizedTranscription
          .toLowerCase()
          .indexOf(quote.toLowerCase());
        if (ci !== -1) return { start: ci, end: ci + quote.length };
        return null as any;
      };

      const sanitizeAnnotation = (a: any) => {
        const quote = typeof a?.quote === "string" ? a.quote : "";
        let start = Number.isFinite(a?.start)
          ? a.start
          : (undefined as number | undefined);
        let end = Number.isFinite(a?.end)
          ? a.end
          : (undefined as number | undefined);

        // If provided indices are invalid or outside student ranges, recompute
        const providedValid =
          Number.isFinite(start) &&
          Number.isFinite(end) &&
          (end as number) > (start as number) &&
          isWithinStudentRange(start as number, end as number) &&
          sanitizedTranscription.slice(start as number, end as number).length >
            0;
        if (!providedValid) {
          const pos = computeIndex(quote);
          if (pos) {
            start = pos.start;
            end = pos.end;
          }
        }

        // Final validation
        if (
          !(
            Number.isFinite(start) &&
            Number.isFinite(end) &&
            (end as number) > (start as number)
          )
        )
          return null;
        if (!isWithinStudentRange(start as number, end as number)) return null;

        const categoryRaw = (a?.category ?? "") as string;
        const category = allowedCategories.has(categoryRaw as any)
          ? categoryRaw
          : normalizeCategory(categoryRaw);
        const explanation =
          typeof a?.explanation === "string" ? a.explanation : "";
        const suggestion =
          typeof a?.suggestion === "string" ? a.suggestion : undefined;
        return {
          quote:
            quote ||
            sanitizedTranscription.slice(start as number, end as number),
          category,
          explanation,
          suggestion,
          start,
          end,
        };
      };

      annotations = Array.isArray(annotations) ? annotations : [];
      annotations = annotations
        .map(sanitizeAnnotation)
        .filter((a: any) => !!a)
        .slice(0, 30) as any[];

      // If still empty, try a backup generation pass limited to Student content only
      if (!enginePack && annotations.length === 0) {
        try {
          const backupPrompt = `Extract 15 to 25 quotes from ONLY Student lines throughout the ENTIRE transcript that reflect strengths or issues. Analyze the complete conversation systematically from beginning to end. Categories: strength, grammar, fluency, lexical. Ensure good distribution across all categories and conversation portions. Respond ONLY as {"annotations":[{quote,category,explanation,suggestion,start,end}]}. Ensure start/end are indices into the ORIGINAL transcript string you see below, not a cleaned version. Preserve exact spacing and punctuation.`;
          const backupReq = {
            model: "gpt-4.1",
            messages: [
              { role: "system", content: backupPrompt },
              {
                role: "user",
                content: `Original Transcript (includes Interviewer labels):\n\n${sanitizedTranscription}`,
              },
            ],
            temperature: 0,
            response_format: { type: "json_object" },
            store: false,
          } as const;
          const backupRes = await fetch(
            "https://api.openai.com/v1/chat/completions",
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${openAIApiKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(backupReq),
              signal: AbortSignal.any([deadline, AbortSignal.timeout(25_000)]),
            },
          );
          if (backupRes.ok) {
            const b = await backupRes.json();
            const txt = (b.choices?.[0]?.message?.content || "").trim();
            try {
              const parsed = JSON.parse(txt);
              if (parsed && Array.isArray(parsed.annotations)) {
                annotations = parsed.annotations
                  .map(sanitizeAnnotation)
                  .filter((a: any) => !!a);
              }
            } catch {}
          }
        } catch (e) {
          console.warn(
            "Backup annotations generation failed:",
            (e as any)?.message || e,
          );
        }
      }

      // Generate overall improvement feedback
      let overallImprovementFeedback = `**What went well**\n${feedbackData.detailed_feedback.strength || 'Review the evidence from this session.'}\n\n**Even better if**\n${feedbackData.detailed_feedback.next_step || 'Choose one specific skill to practise next.'}`;
      if (!enginePack) try {
        const improvementSystemPrompt = `Write a concise practice plan grounded only in the supplied feedback. Address the candidate directly and match the interview type. Use exactly two bold markdown headings, written precisely as "**What went well**" and "**Even better if**" (with the double asterisks, on their own line). Under each heading, write at most two short bullet points, each on its own line starting with "• ". Total maximum 90 words. Name concrete actions, not generic encouragement. Acknowledge missing evidence and never invent strengths, delivery cues, or an admissions prediction.`;

        const improvementRequest = {
          model: "gpt-4.1",
          messages: [
            { role: "system", content: improvementSystemPrompt },
            {
              role: "user",
              content: `Scores: ${JSON.stringify(feedbackData)}\n\nDetailed Feedback: ${JSON.stringify(feedbackData.detailed_feedback)}\n\nInterview type: ${interviewType}. Give a brief, specific practice plan.`,
            },
          ],
          max_tokens: 350,
          store: false,
        };

        console.log("Generating overall improvement feedback...");
        const improvementResponse = await fetch(
          "https://api.openai.com/v1/chat/completions",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${openAIApiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(improvementRequest),
            signal: AbortSignal.any([deadline, AbortSignal.timeout(20_000)]),
          },
        );

        if (improvementResponse.ok) {
          const improvementData = await improvementResponse.json();
          overallImprovementFeedback =
            improvementData.choices[0]?.message?.content || "";
        } else {
          const errorText = await improvementResponse.text();
          console.error("Failed to generate improvement feedback:", errorText);
          overallImprovementFeedback = `Based on your performance, here are key areas for improvement:\n\n• Review the detailed feedback above for specific guidance on each assessment criteria\n• Practice expressing your thoughts more clearly and confidently\n• Focus on the areas where you scored lower to maximize your improvement\n• Consider doing additional practice interviews to build your skills\n\nKeep practicing - every interview is a step toward success!`;
        }
      } catch (improvementError) {
        console.error(
          "Error generating improvement feedback:",
          improvementError,
        );
        overallImprovementFeedback = `Based on your performance, here are key areas for improvement:\n\n• Review the detailed feedback above for specific guidance on each assessment criteria\n• Practice expressing your thoughts more clearly and confidently\n• Focus on the areas where you scored lower to maximize your improvement\n• Consider doing additional practice interviews to build your skills\n\nKeep practicing - every interview is a step toward success!`;
      }

      // Attach raw transcription and annotations to response
      feedbackData.transcription = censorTranscript(sanitizedTranscription);
      feedbackData.annotations = annotations;
      feedbackData.overall_improvement_feedback = overallImprovementFeedback;
      feedbackData.questions_review = questionsReview;
      feedbackData = censorFeedback(feedbackData);
      // Build flexible scores object for new JSONB column
      const config =
        INTERVIEW_TYPES[interviewType] || INTERVIEW_TYPES["11-plus"];
      const flexibleScores: Record<string, number> = {};

      // Generate criteria keys and map scores (reserved for future use)
      const criteriaKeys = config.scoringCriteria.map((criteria: string) =>
        criteria
          .toLowerCase()
          .replace(/\s+/g, "_")
          .replace(/[^a-z0-9_]/g, ""),
      );

      const scoreFields =
        enginePack?.subject === "elevenplus" || !enginePack
          ? [
              "personal_insight_score",
              "reasoning_score",
              "extracurricular_score",
              "current_awareness_score",
            ]
          : [
              "pattern_recognition_score",
              "logical_deduction_score",
              "mathematical_logic_score",
              "clarity_of_thought_score",
            ];
      criteriaKeys.forEach((key: string, index: number) => {
        const score = feedbackData[scoreFields[index]];
        if (Number.isFinite(score)) flexibleScores[key] = score;
      });
      flexibleScores.personal_insight_self_awareness =
        feedbackData.personal_insight_score;
      flexibleScores.reasoning_problem_solving = feedbackData.reasoning_score;
      flexibleScores.extracurricular_activities_leadership =
        feedbackData.extracurricular_score;
      flexibleScores.current_awareness_curiosity =
        feedbackData.current_awareness_score;

      // Prepare data for DB insert (ensure integer total_score for schema)
      const dbTotalScore = Number.isFinite(feedbackData.total_score)
        ? Math.round(feedbackData.total_score)
        : null;

      // Save feedback to database with flexible scoring
      const insertData: any = {
        user_id: userId,
        interview_session_id: sessionId || `session_${Date.now()}`,
        session_reference: sessionReference || null, // Add session reference to the feedback
        transcription: censorTranscript(sanitizedTranscription),
        total_score: dbTotalScore,
        detailed_feedback: feedbackData.detailed_feedback,
        feedback_content: JSON.stringify(feedbackData.detailed_feedback),
        interview_type: interviewType || "11-plus",
        interview_category: config.category,
        scoring_system: config.scoringSystem,
        scores: flexibleScores, // New flexible JSONB scores
        annotations: annotations,
        overall_improvement_feedback: overallImprovementFeedback,
        questions_review: questionsReview,
      };

      // Keep legacy columns for backward compatibility based on interview type
      if (
        interviewType === "logic-puzzles" ||
        interviewType === "maths-interview" ||
        interviewType === "verbal-interview" ||
        interviewType === "current-affairs-interview" ||
        interviewType === "medicine-mmi" ||
        interviewType === "medicine-mmi-manchester" || interviewType === "medicine-mmi-practice" || getMedicinePractice(interviewType) ||
        MEDICINE_PILOTS.some((p) => p.interviewTypeId === interviewType) ||
        interviewType === "chat-with-clara"
      ) {
        insertData.pattern_recognition_score =
          feedbackData.pattern_recognition_score;
        insertData.logical_deduction_score =
          feedbackData.logical_deduction_score;
        insertData.mathematical_logic_score =
          feedbackData.mathematical_logic_score;
        insertData.clarity_of_thought_score =
          feedbackData.clarity_of_thought_score;
        insertData.rating = Math.min(
          5,
          Math.max(1, Math.round(feedbackData.total_score / 4)),
        ); // Convert to 1-5 scale
      } else {
        insertData.personal_insight_score = feedbackData.personal_insight_score;
        insertData.reasoning_score = feedbackData.reasoning_score;
        insertData.extracurricular_score = feedbackData.extracurricular_score;
        insertData.current_awareness_score =
          feedbackData.current_awareness_score;
        insertData.rating = Math.min(
          5,
          Math.max(1, Math.round(feedbackData.total_score / 4)),
        ); // Convert to 1-5 scale
      }

      if (feedbackData.total_score === null) insertData.rating = null;

      const { data: feedbackRecord, error: insertError } = await supabase
        .from("feedback")
        .insert(censorFeedback(insertData))
        .select()
        .maybeSingle();

      if (insertError || !feedbackRecord) {
        console.warn("Feedback save failed:", insertError?.message || 'No saved record');
        return new Response(JSON.stringify({ error: 'Your transcript is saved, but the assessment could not be saved. Please retry feedback.' }), { status: 503, headers: securityHeaders });
      }

      return new Response(JSON.stringify(feedbackData), {
        headers: securityHeaders,
      });
    } catch (error) {
      if (error instanceof HttpError) throw error;
      console.error(
        "Error in generate-interview-feedback function:",
        error instanceof Error ? error.message : String(error),
      );
      logAppEvent("edge:generate-interview-feedback", {
        level: "error",
        eventType: "unhandled_exception",
        message: error instanceof Error ? error.message : String(error),
        userId: loggedUserId,
        interviewSessionId: sessionDbId,
        requestId,
        metadata: { stack: error instanceof Error ? error.stack : undefined },
      }).catch(() => {});
      return new Response(JSON.stringify({ error: "Internal server error" }), {
        status: 500,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
        },
      });
    }
  }, { allowGuests: true }),
);
