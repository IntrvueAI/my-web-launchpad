/**
 * Core engine types — shared by the client and the (vendored) interview-brain edge function.
 *
 * IMPORTANT: keep this file dependency-free (no browser, Node, or `@/` imports) so a verbatim
 * copy can run inside Deno. See docs/INTERVIEW-ENGINE-ROADMAP.md and the approved plan.
 */

/** How the interview is run (the flow diagram's "modefork"). */
export type Mode = 'practice' | 'mock';

/**
 * Difficulty is a numeric STAR LEVEL (1 = easiest … up to 5), taken from each question's star
 * rating in the source script. `adapt` climbs this one level at a time (harder on a clean solve,
 * easier when they struggle). Levels present vary by subject (e.g. Logic 1–4, Maths 2–5).
 */
export type Difficulty = number;

export const MIN_DIFFICULTY = 1;
export const MAX_DIFFICULTY = 5;

/** Clamp a star level into the supported range. */
export const clampDifficulty = (n: number): Difficulty =>
  Math.max(MIN_DIFFICULTY, Math.min(MAX_DIFFICULTY, Math.round(n)));

/**
 * The evaluation outcome of a single answered (or skipped) question — mirrors the
 * `judge → o1..o4` branch in the *-flow.json diagrams.
 */
export type Outcome =
  | 'correct_method'   // o1: correct + clear method
  | 'correct_no_method'// o2: correct, no method shown
  | 'incorrect'        // o3: wrong (after a hint + single retry)
  | 'stuck'            // o4: stuck / silent
  | 'skipped'          // student chose to skip (recorded, not scored as wrong)
  | 'incomplete';      // interview ended before this question was finished (DNF)

/** Reasoning-band rubric for a question (the gold standard Clara scores the transcript against). */
export interface QuestionRubric {
  strong: string;        // what strong reasoning looks like
  developing: string;    // partial / prompted reasoning
  weak: string;          // little or no reasoning
  finalAnswerNote?: string; // note about the final answer (e.g. "accept 2.8 or £2.80")
}

/** A specific wrong turn to watch for, and what it reveals about the student's thinking. */
export interface CommonMistake {
  mistake: string;
  reveals: string;
}

/** An interviewer follow-up line, with what a good response to it sounds like. */
export interface LiveProbe {
  probe: string;
  goodResponse: string;
}

/** A fact the roleplay actor withholds until its disclosure_condition is met — see RoleplayRuntime. */
export interface RoleplayHiddenFact {
  fact: string;
  disclosureCondition: string;
}

/** One possible way a roleplay station can conclude, and what candidate behaviour reaches it. */
export interface RoleplayEnding {
  id: string;
  condition: string;
  description: string;
}

/**
 * Full persona spec for a live roleplay station (Medicine MMI actor stations) — a small state
 * machine with a person on top, not a mood card. When a BankQuestion carries this, the interviewer
 * drops the "Clara the examiner" persona for the station and speaks AS this character; see
 * engine/agent.ts's renderCurrentProblem. Ported from the Medicine vertical research pack
 * (src/interview/medicine-content/data/roleplays.json) — keep both in sync when editing a persona.
 */
export interface RoleplayRuntime {
  name: string;
  role: string;
  applicantRole: string;       // what the CANDIDATE is, and what they do not have access to/authority over
  openingStatement: string;    // verbatim first line, spoken in character
  actorStateInitial: string;
  actorStateTrajectory: string;
  hiddenFacts: RoleplayHiddenFact[];
  escalationTriggers: string[];
  deEscalationTriggers: string[];
  resistancePatterns: string[];
  interruptionRule: string;
  plantedMisunderstanding: string;
  desiredOutcomes: string[];
  endings: RoleplayEnding[];
  redFlags: string[];
  actorResponseToStrong: string;
  actorResponseToWeak: string;
}

/**
 * A single bank question. The first six fields are the minimum; the rich fields below let you
 * author the full 6-part tutoring spec (model reasoning, rubric, mistakes, probes, hint ladder)
 * that Clara uses to probe, hint, and score. All rich fields are OPTIONAL — a question with just
 * question+answer still works. Answers and guidance live server-side and never reach the client.
 */
export interface BankQuestion {
  id: string;
  subject: string;
  topic: string;          // strand id — MUST match the bank folder
  /** Numeric star level (1 = easiest). Adaptive difficulty climbs/eases this. */
  difficulty: Difficulty;
  /** The category / question-type this belongs to (e.g. "Numerical Reasoning"). Kept for the
   *  practice-mode picker and the dashboard now that difficulty is the star level, not the category. */
  questionType?: string;
  /** Short human title for the admin/questions list (e.g. "Digit Reversal"). */
  title?: string;
  /** Free-form tags for filtering/organising in the admin Questions page. */
  tags?: string[];
  question: string;       // 1. read verbatim, exactly as written
  answer: string;         // the final answer (server-side only — NEVER spoken)
  /** Optional short worked method (legacy field; superseded by modelReasoningPath). */
  explanation?: string;
  /** Optional MCQ options (kept for the shared minigame bank; ignored in the spoken interview). */
  options?: string[];
  /** Station format code (dimension_2 in the Medicine research pack's taxonomy) — informational/
   *  filtering only, e.g. 'RP' roleplay, 'ES' ethical scenario, 'PD' policy discussion. Optional; only
   *  Medicine content sets this today. */
  format?: string;
  /** Present only on a live roleplay station — see RoleplayRuntime. */
  roleplay?: RoleplayRuntime;
  /** ISO date. Past this date the question is withheld from selection, not merely flagged — see
   *  bank/select.ts. Mirrors the Medicine current-affairs register's hard-expiry rule: stale dated
   *  content becomes CONFIDENTLY WRONG, not just less useful, so it must stop being served. */
  currentAffairsExpiry?: string;
  /** Governance only — never enforced by the engine (this app has no real clinician on staff to do
   *  the review). Set true on any station touching safeguarding, capacity, confidentiality, end of
   *  life, or carrying clinical bait, per the Medicine research pack's own requirement that these be
   *  reviewed by a clinician or medical educator before being treated as launch-ready. Makes the gap
   *  visible and trackable (see the admin Medicine Portal's "needs clinical review" filter) instead
   *  of silently absent. */
  clinicalReviewRequired?: boolean;

  // ---- Rich 6-part tutoring spec (all optional) ----
  /** 2. Model reasoning path — a top candidate's thinking, narrated step by step (a process). */
  modelReasoningPath?: string;
  /** 3. Scoring rubric — Strong / Developing / Weak reasoning bands + a final-answer note. */
  rubric?: QuestionRubric;
  /** 4. Common mistakes — the specific wrong turns to watch for and what each reveals. */
  commonMistakes?: CommonMistake[];
  /** 5. Live probes — exact follow-up lines to use mid-conversation, and what good looks like. */
  liveProbes?: LiveProbe[];
  /** 6. Hints if stuck — a three-step ladder, gentle nudge → near-reveal (used in order). */
  hints?: string[];
}

/**
 * One entry in the append-only evidence log. The feedback step scores from these instead of
 * re-parsing the raw transcript, and renders the "questions asked / skipped" review from them.
 */
/** completed: every planned question was asked. time_up: the last station's clock ran out.
 *  candidate: the candidate asked to stop. */
export type InterviewEndReason = 'completed' | 'time_up' | 'candidate';

export interface Evidence {
  index: number;          // 1-based order asked
  id: string;             // bank question id
  topic: string;
  difficulty: Difficulty;
  question: string;
  outcome: Outcome;
  skipped: boolean;
  hintsUsed: number;
  studentAnswer: string;  // best capture of what they said (may be empty if skipped/stuck)
  /** Coarse method-quality read used for scoring: did they show sound working? */
  methodQuality: 'sound' | 'partial' | 'none' | 'unknown';
  /** Reasoning band from the question's rubric, when one was authored. */
  band?: 'strong' | 'developing' | 'weak';
  notes: string;          // short interviewer-side note ("misread the question", etc.)
  completionReason?: 'assessed' | 'time_up' | 'skipped' | 'ended' | 'turn_limit' | 'topic_changed';
}

/** Which node of the flow the engine is currently at (1:1 with the flow diagram). */
export type EngineNode =
  | 'greet'      // greeting + unmarked opener (not scored)
  | 'ask'        // a question is live, awaiting the first attempt
  | 'probe'      // they answered; push for working / reasoning
  | 'hint_retry' // wrong/stuck: gave a hint, awaiting their single retry
  | 'wrap'       // winding down
  | 'done';      // report

/** Full resumable engine state — persisted to `interview_sessions.engine_state` (JSONB). */
export interface SessionState {
  subject: string;
  mode: Mode;
  node: EngineNode;
  /** Practice: the chosen strand. Mock: undefined (samples all strands). */
  currentTopic?: string;
  difficulty: Difficulty;
  questionIndex: number;        // how many scored questions have been asked
  askedIds: string[];           // dedupe across the run
  /** The question currently on the table (null at greet/wrap/done). */
  currentQuestion: BankQuestion | null;
  hintsUsed: number;            // hints spent on the current question
  /** Best capture of what the student has said about the current question so far (across probe/retry). */
  pendingAnswer?: string;
  evidence: Evidence[];
  /** Seed for deterministic-but-varied question selection (varies per session). */
  seed: number;
  /** Target number of scored questions before wrap (mock). */
  targetQuestions: number;
}

/** Actions the client can send the brain each turn. */
export type BrainAction =
  | 'start'
  | 'answer'
  | 'skip'
  | 'repeat'
  | 'switch_topic'
  | 'set_mode'
  | 'end'
  | 'time_up'
  /** Preview 'roleplay-read-then-act': reading time is over, the actor speaks first. */
  | 'begin_roleplay'
  /** A brief read first: reading time is over, Clara invites the answer. */
  | 'begin_station';

/** Request body for the interview-brain edge function. */
export interface BrainRequest {
  sessionId: string;
  action: BrainAction;
  expectedQuestionIndex?: number;
  turnId?: string;
  studentText?: string;
  /** For 'start' / 'set_mode' / 'switch_topic'. */
  mode?: Mode;
  topic?: string;
  /** Server-relevant preview features; read only when a session starts. */
  preview?: string[];
  /** Interview Lab (administrators only): the version or draft to run, read when a session starts. */
  lab?: { version: string; draftId?: string };
  /** 'start' on a session already under way (after a refresh or dropped connection): rejoin it. */
  resume?: boolean;
  /** Medicine formats with reading time: read each brief first, or hear it aloud. Read at the start only. */
  briefDelivery?: 'read' | 'aloud';
  /** Seconds left on the running station answer clock, sent with answers. */
  stationSecondsLeft?: number;
}

/** Response the brain returns; `say` is spoken verbatim by the avatar. */
export interface BrainResponse {
  say: string;
  done: boolean;
  uiState: {
    mode: Mode;
    topic?: string;
    difficulty: Difficulty;
    questionIndex: number;
    targetQuestions: number;
    /** True once a real question is on the table (i.e. past the warm-up). */
    onQuestion?: boolean;
    /** Two-phase mocks (e.g. 11+): which half we're in. Absent for single-phase subjects. */
    phase?: 'about-you' | 'challenge';
    /** How many "about you" questions the run plans (0 when there's no about-you phase). */
    aboutYouCount?: number;
    /** Present only for interview TYPES with real per-school timing (currently the two Medicine
     *  MMI modes — see subjects/medicine/schoolModes.ts). Absent everywhere else, so every other
     *  interview type's client UI is completely unaffected — no timer renders without this. Reset
     *  by the client whenever `questionIndex` advances or `onQuestion` newly becomes true. */
    timingSeconds?: { prep: number; response: number };
    /** Candidate-facing text only; never private answers, hints or assessment guidance. */
    exercise?: { id: string; prompt: string; topic: string };
    /** A roleplay brief is being read silently; the actor has not spoken yet. */
    roleplayPending?: boolean;
    /** A station brief is being read first; Clara invites the answer when reading time ends. */
    briefPending?: boolean;
    /** Why a finished interview ended, so the page can say so plainly. Absent while running. */
    endReason?: InterviewEndReason;
    /** The candidate has answered or skipped a question. Until then, ending returns the credits. */
    answered?: boolean;
  };
  /** Rejoining a session: the conversation so far, so the page can show it again. */
  transcript?: { role: 'user' | 'assistant'; content: string }[];
  resumed?: boolean;
}
