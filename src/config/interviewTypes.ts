/**
 * Interview Type Configurations
 * 
 * This file defines all the interview types supported by the platform.
 * Each configuration includes scoring systems, sections, and performance bands.
 * 
 * Extended from the original interviewTypes.ts to include more detailed
 * configuration for feedback and scoring systems.
 */

import { MEDICINE_INTERVIEW_CREDITS } from './medicinePricing';
import { InterviewTypeConfig, InterviewType as ModernInterviewType } from '@/types/interview';
import { MEDICINE_PILOTS, packForMedicinePilot, sessionBudgetMinutes } from '@/interview/subjects/medicine/pilots';
import { MEDICINE_PRACTICE_MODES, PRACTICE_TIMING, PRACTICE_SESSION_MINUTES, PRACTICE_SESSION_LIMIT_MINUTES, FULL_MMI_MOCK } from '@/interview/subjects/medicine/practiceModes';
import { medicinePack } from '@/interview/subjects/medicine/pack';

// Keep the original interface for backward compatibility
export interface InterviewType {
  id: string;
  name: string;
  description: string;
  category: 'academic' | 'logic' | 'behaviour' | 'maths' | 'school_specific' | 'other' | 'free' | 'medicine';
  promptFile: string;
  duration: number; // in minutes
  /** The call's hard limit in minutes when it must be longer than the advertised duration. */
  sessionLimitMinutes?: number;
  scoringSystem: '0-5' | '0-9' | '0-10' | '0-7';
  scoringCriteria: string[];
  difficultyLevel: 1 | 2 | 3;
  tags: string[];
  icon: string; // Lucide icon name
  costCredits?: number; // Number of credits required (default 1). 0 for free/demo.
  /**
   * When true, this interview is run by our own server-side "interview brain"
   * (supabase/functions/interview-brain) which drives the Anam avatar via talk() one turn at a
   * time, instead of Anam's bundled LLM running the whole conversation from a static prompt.
   * Pilot: maths-interview only.
   */
  engineDriven?: boolean;
  /** Engine subject id for engine-driven types (matches src/interview/subjects). */
  engineSubject?: string;
  /**
   * Optional reassuring note shown on the setup screen before the interview starts.
   * Paragraphs separated by a blank line; the final paragraph is emphasised.
   */
  preStartNote?: string;
  /** Anam avatar transport; Deepgram listening is available for admin trials. */
  provider?: 'anam' | 'anam-deepgram';
  /** When true, hidden from the normal interview picker — only reachable from an admin page. */
  adminOnly?: boolean;
  /** Kept for saved assessments and in-progress sessions; hidden from new practice choices. */
  retired?: boolean;
  /**
   * When false, the pre-interview setup screen skips the "Full mock / Topic practice" choice
   * entirely and goes straight into a full mock — no per-topic drilling option. Defaults to true
   * (every existing engine-driven type keeps offering topic practice unless explicitly opted out).
   * Set false for types where drilling a single topic in isolation doesn't reflect the real thing:
   * 11-plus is a whole-child interview built around its two-phase mixedBank structure, and
   * current-affairs is a pushback-driven discussion format — neither makes sense as "practice just
   * the 'family' topic forever" or "practice just 'moral-dilemmas' forever".
   */
  topicPracticeEnabled?: boolean;
  /**
   * Real per-station timing, verified against the named university's own admissions page (not a
   * coaching site) — see src/interview/subjects/medicine/schoolModes.ts for the verbatim source
   * quotes. When set, the setup/session UI shows a genuine countdown per station instead of an
   * untimed conversation. Absent for every interview type except the Medicine MMI school modes.
   */
  timingSeconds?: { prep: number; response: number };
  /** The university this mode's format/timing is verified against, and the source page — shown in
   *  the UI as provenance (a differentiator, not internal metadata; see the Medicine research pack). */
  verifiedAgainst?: { university: string; sourceUrl: string; dateChecked: string };
}

export const INTERVIEW_TYPES: Record<string, InterviewType> = {
  '11-plus': {
    id: '11-plus',
    name: '11+ School Interview',
    description: 'Practice interviews for UK 11+ grammar school and independent school admissions',
    category: 'academic',
    promptFile: 'academic/11-plus.md',
    duration: 30,
    scoringSystem: '0-5',
    scoringCriteria: [
      'Personal Insight & Self-Awareness',
      'Reasoning & Problem-Solving', 
      'Extracurricular Activities & Leadership',
      'Current Awareness & Curiosity'
    ],
    difficultyLevel: 2,
    tags: ['school admission', 'academic', 'UK education', 'grammar school', 'independent school'],
    icon: 'GraduationCap',
    costCredits: 3, // £29.99 — see the 3-credit pack in CreditsStore
    engineDriven: true,
    engineSubject: 'elevenplus',
    topicPracticeEnabled: false, // whole-child interview built around its two-phase mixedBank structure — no single-topic drill mode
    preStartNote:
      "This is the main whole-child interview — like the real thing at a top independent school.\n\n" +
      "Clara will move between getting to know you, how you think, what you love, and how you see the world. " +
      "There are no perfect answers — just be honest, think out loud, and take your time.\n\n" +
      "Ready when you are."
  },
  '11-plus-v2': {
    id: '11-plus-v2',
    name: '11+ School Interview (V2)',
    description: 'The same whole-child interview, running on our new Deepgram-powered listening — you\'re one of the first to try it',
    category: 'academic',
    promptFile: 'academic/11-plus.md',
    duration: 30,
    scoringSystem: '0-5',
    scoringCriteria: [
      'Personal Insight & Self-Awareness',
      'Reasoning & Problem-Solving',
      'Extracurricular Activities & Leadership',
      'Current Awareness & Curiosity'
    ],
    difficultyLevel: 2,
    tags: ['school admission', 'academic', 'UK education', 'grammar school', 'independent school', 'beta'],
    icon: 'GraduationCap',
    costCredits: 3, // same interview as 11-plus, just an alternate STT engine — same price
    engineDriven: true,
    engineSubject: 'elevenplus',
    provider: 'anam-deepgram',
    adminOnly: true,
    preStartNote:
      "This is a new version of the main interview — same Clara, same questions, but listening " +
      "through a new speech engine we're testing. You're one of the first to try it.\n\n" +
      "Clara will move between getting to know you, how you think, what you love, and how you see the world. " +
      "There are no perfect answers — just be honest, think out loud, and take your time.\n\n" +
      "Ready when you are."
  },
  'logic-puzzles': {
    id: 'logic-puzzles',
    name: '11+ Logic Puzzles',
    description: 'Focused practice on logic puzzles and reasoning problems for 11+ preparation',
    category: 'logic',
    promptFile: 'academic/logic-puzzles.md',
    duration: 30,
    scoringSystem: '0-5',
    scoringCriteria: [
      'Logic',
      'Verbal Reasoning',
      'Thinking Aloud & Adaptability',
      'Lateral Thinking'
    ],
    difficultyLevel: 3,
    tags: ['11+', 'logic puzzles', 'reasoning', 'mathematics', 'patterns'],
    icon: 'Brain',
    costCredits: 2, // £19.99 — see the 2-credit pack in CreditsStore
    engineDriven: true,
    engineSubject: 'logic',
    preStartNote:
      "These questions are deliberately difficult — some have no right answer, and that's intentional.\n\n" +
      "Top schools aren't testing whether you know the answer. They're watching how you think: do you reason aloud, ask good questions, and stay curious when things get tricky?\n\n" +
      "Don't worry about being right. Just focus on showing your thinking."
  },
  'maths-interview': {
    id: 'maths-interview',
    name: '11+ Maths Mock Interview',
    description: 'A spoken maths mock interview with Clara — talk through your method on 10 questions',
    category: 'maths',
    promptFile: 'academic/maths-interview.md',
    duration: 20,
    scoringSystem: '0-5',
    scoringCriteria: [
      'Number & Calculation',
      'Problem-Solving & Method',
      'Mathematical Reasoning',
      'Clarity of Explanation'
    ],
    difficultyLevel: 2,
    tags: ['11+', 'maths', 'mock interview', 'word problems', 'reasoning'],
    icon: 'Calculator',
    costCredits: 2, // £19.99 — see the 2-credit pack in CreditsStore
    engineDriven: true,
    engineSubject: 'maths'
  },
  'current-affairs-interview': {
    id: 'current-affairs-interview',
    name: '11+ Current Affairs & Moral Reasoning Interview',
    description: 'A spoken discussion interview with Clara on news, ethics and moral dilemmas — there are no right answers',
    category: 'academic',
    promptFile: 'academic/current-affairs-interview.md',
    duration: 20,
    scoringSystem: '0-5',
    scoringCriteria: [
      'World Awareness & Engagement',
      'Forming & Defending a View',
      'Considering Other Perspectives',
      'Moral Maturity & Clarity'
    ],
    difficultyLevel: 3,
    tags: ['11+', 'current affairs', 'moral reasoning', 'ethics', 'discussion'],
    icon: 'Globe',
    costCredits: 2, // £19.99 — see the 2-credit pack in CreditsStore
    engineDriven: true,
    engineSubject: 'currentaffairs',
    topicPracticeEnabled: false, // pushback-driven discussion format — drilling one topic (e.g. just 'moral-dilemmas') forever doesn't reflect the real thing
    preStartNote:
      "There are no right or wrong answers here — it's a discussion.\n\n" +
      "I'll gently push back on whatever you say. That's not because you're wrong; I just love hearing how you think, and it's completely fine to say you're not sure.\n\n" +
      "Just share your honest view and your reasons."
  },
  'medicine-mmi': {
    id: 'medicine-mmi',
    name: 'Medicine MMI — Leeds-style',
    description: 'An 8-station MMI circuit with reading time before each station, matching the University of Leeds\'s own published format — ethics, roleplay, current affairs, data and motivation stations.',
    category: 'medicine',
    promptFile: 'medicine/medicine-mmi.md', // vestigial, ignored when engineDriven
    duration: sessionBudgetMinutes(8, { prep:120, response:360 }),
    scoringSystem: '0-5',
    scoringCriteria: [
      'Ethical & Clinical Reasoning',
      'Structured Judgement & Prioritisation',
      'Communication & Clarity',
      'Insight, Motivation & Professionalism'
    ],
    difficultyLevel: 3,
    tags: ['medicine', 'MMI', 'university admissions', 'ethics', 'roleplay', 'beta'],
    icon: 'Stethoscope',
    costCredits: 0, // beta/pilot content — admins and invited testers shouldn't spend real credits on it
    engineDriven: true,
    engineSubject: 'medicine',
    timingSeconds: { prep: 120, response: 360 },
    verifiedAgainst: {
      university: 'University of Leeds',
      sourceUrl: 'https://medicinehealth.leeds.ac.uk/medicine/doc/preparing-mmi',
      dateChecked: '2026-09-02',
    },
    preStartNote:
      "This is an 8-station MMI circuit modelled on the University of Leeds's own published format: " +
      "6 minutes per station, with 2 minutes' reading time beforehand so you can prepare your answer.\n\n" +
      "Clara will move between short stations — live roleplay, ethical scenarios with no right answer, " +
      "current affairs, data interpretation, and questions about your own motivation and experience. " +
      "She'll push back on whatever you say, just like a real MMI assessor.\n\n" +
      "This is a voice practice tool — it assesses what you SAY, not your tone or expression, so make " +
      "your reasoning explicit rather than assuming it comes across.\n\n" +
      "Ready when you are."
  },
  'medicine-mmi-manchester': {
    id: 'medicine-mmi-manchester',
    name: 'Medicine MMI — Manchester-style',
    description: 'A 5-station MMI circuit with zero reading time — the same question bank as our Leeds-style mock, run at the University of Manchester\'s own published pace: cold-start, 8 minutes per station.',
    category: 'medicine',
    promptFile: 'medicine/medicine-mmi.md', // vestigial, ignored when engineDriven
    duration: sessionBudgetMinutes(5, { prep:0, response:480 }),
    scoringSystem: '0-5',
    scoringCriteria: [
      'Ethical & Clinical Reasoning',
      'Structured Judgement & Prioritisation',
      'Communication & Clarity',
      'Insight, Motivation & Professionalism'
    ],
    difficultyLevel: 3,
    tags: ['medicine', 'MMI', 'university admissions', 'ethics', 'roleplay', 'no-prep', 'beta'],
    icon: 'Stethoscope',
    costCredits: 0,
    engineDriven: true,
    engineSubject: 'medicine',
    timingSeconds: { prep: 0, response: 480 },
    verifiedAgainst: {
      university: 'University of Manchester',
      sourceUrl: 'https://www.bmh.manchester.ac.uk/study/medicine/interviews/interview/',
      dateChecked: '2026-09-02',
    },
    preStartNote:
      "This is a 5-station MMI circuit modelled on the University of Manchester's own published " +
      "format: 8 minutes per station, with NO reading or writing time at all — you respond cold, the " +
      "moment the station starts. Same question bank as our Leeds-style mock; the pace is what's " +
      "different, and for Manchester the pace is the point. This practice omits Manchester's published two-minute gaps between stations.\n\n" +
      "Clara will move between short stations — live roleplay, ethical scenarios, current affairs, " +
      "data interpretation, and questions about your own motivation and experience.\n\n" +
      "This is a voice practice tool — it assesses what you SAY, not your tone or expression, so make " +
      "your reasoning explicit rather than assuming it comes across.\n\n" +
      "Ready when you are."
  },
  'chat-with-clara': {
    id: 'chat-with-clara',
    name: 'Demo Interview',
    description: 'A beginner-friendly introduction to Clara — a relaxed conversation to get to know you, no prep needed.',
    category: 'other',
    promptFile: 'chat/chat-with-clara.md', // vestigial, ignored when engineDriven
    // 7, not 5: richer bridges/follow-ups/self-disclosure mean turns run longer than a bare Q&A loop,
    // but the session still hard-cuts at duration*60s (Anam-enforced) with no time-awareness signal
    // in the prompt — this is the same structural cause diagnosed for the old demo's abrupt cutoffs.
    duration: 7,
    scoringSystem: '0-5',
    scoringCriteria: [
      'Warmth & Openness',
      'Specific & Genuine Detail',
      'Communication & Clarity',
      'Curiosity & Engagement'
    ],
    difficultyLevel: 1,
    tags: ['beginner', 'demo', 'get to know you', 'conversation'],
    icon: 'MessageCircle',
    costCredits: 0, // free — just needs an account, no credits spent
    engineDriven: true,
    engineSubject: 'chat',
    preStartNote:
      "This isn't a test — just a relaxed chat so Clara can get to know you a bit.\n\n" +
      "She'll ask a few easy, friendly questions about you and your interests. Answer honestly and in your own words — there's nothing to prepare and no wrong answers.\n\n" +
      "Ready when you are."
  },
  'demo': {
    id: 'demo',
    name: 'Demo Interview Old',
    description: 'Try a free 2-minute demo interview. Practice the flow and see feedback without using any credits.',
    category: 'free',
    promptFile: 'demo/demo.md',
    duration: 2,
    scoringSystem: '0-5',
    scoringCriteria: [
      'Communication',
      'Clarity',
      'Confidence',
      'Relevance'
    ],
    difficultyLevel: 1,
    adminOnly: true, // retired from the public picker — superseded by 'chat-with-clara' ("Demo Interview New"); kept reachable from Admin -> Unreleased Interviews
    tags: ['demo', 'free', 'quick test', 'trial'],
    icon: 'Timer',
    costCredits: 0
  }
};

// Draft pilots are visible only in admin launchers and independently authorised by the server.
for (const pilot of MEDICINE_PILOTS) {
  const pack = packForMedicinePilot(pilot);
  INTERVIEW_TYPES[pilot.interviewTypeId] = {
    id: pilot.interviewTypeId, name: `${pilot.school} Medicine — ${pilot.style === 'academic' ? 'academic' : 'MMI'} pilot`,
    description: `${pilot.evidence} Draft content for admin review.`, category:'medicine',
    promptFile:'medicine/medicine-mmi.md', engineDriven:true, engineSubject:'medicine', adminOnly:true,
    topicPracticeEnabled:false, scoringSystem:'0-5', scoringCriteria:pack.domains, difficultyLevel:3,
    tags:['medicine',pilot.style,'admin pilot','draft content'], icon:'Stethoscope', costCredits:0,
    timingSeconds:{prep:pilot.circuit.prepSeconds,response:pilot.circuit.responseSeconds},
    duration:sessionBudgetMinutes(pilot.circuit.slots.length,{prep:pilot.circuit.prepSeconds,response:pilot.circuit.responseSeconds}),
    preStartNote:`This is an original ${pilot.school} practice pilot with ${pilot.circuit.slots.length} exercises. Content awaits educator/editorial review.\n\n${pilot.circuit.timingBasis}\n\n${pilot.behaviours.join(' ')}\n\nFeedback uses our practice rubric, not university marks or admissions predictions.`,
  };
}


for (const mode of MEDICINE_PRACTICE_MODES) {
  INTERVIEW_TYPES[mode.id] = {
    ...INTERVIEW_TYPES['medicine-mmi'], id: mode.id, name: mode.label,
    description: mode.description, adminOnly: false, duration: PRACTICE_SESSION_MINUTES, sessionLimitMinutes: PRACTICE_SESSION_LIMIT_MINUTES,
    verifiedAgainst: undefined,
    timingSeconds: PRACTICE_TIMING, topicPracticeEnabled: false,
    scoringCriteria: medicinePack.domains, tags: ['medicine', '7-minute mini interview', mode.topic],
    preStartNote: 'One original practice station. Read for 1 minute, then discuss your answer with Clara for up to 5 minutes. A timer alert marks the final minute. Your feedback includes a practical answer structure or a suggested improvement to your own words. You can finish early at any time.',
  };
}
for (const id of ['medicine-mmi', 'medicine-mmi-manchester']) INTERVIEW_TYPES[id].scoringCriteria = medicinePack.domains;
INTERVIEW_TYPES[FULL_MMI_MOCK.id] = {
  ...INTERVIEW_TYPES['medicine-mmi'],id:FULL_MMI_MOCK.id,name:'Full MMI practice mock',
  verifiedAgainst: undefined,
  description:'Six varied Medicine stations. One minute to read each brief, then five minutes to discuss your answer. A general practice format, not a university-specific circuit.',
  timingSeconds:FULL_MMI_MOCK.timing,duration:sessionBudgetMinutes(FULL_MMI_MOCK.stations,FULL_MMI_MOCK.timing),topicPracticeEnabled:false,adminOnly:false,
  tags:['medicine','full mock','6 stations'],preStartNote:'Six stations covering motivation, ethics, communication, healthcare and evidence. You have one minute to read each station brief and five minutes to answer, with an alert in the final minute. Select “I’m ready” to begin answering early. Feedback follows the whole mock. This is our general practice format; school-specific timings vary.',
};

// New Medicine sessions use the general MMI or a focused mini interview. Preserve
// old definitions so existing transcripts and assessments retain their original labels.
export const MEDICINE_LIVE_INTERVIEW_IDS = [FULL_MMI_MOCK.id, ...MEDICINE_PRACTICE_MODES.map(mode=>mode.id)] as const;
// MMI Practice costs come from the server's price list and are paid from the Medicine balance.
for (const id of MEDICINE_LIVE_INTERVIEW_IDS) INTERVIEW_TYPES[id].costCredits = MEDICINE_INTERVIEW_CREDITS[id] ?? 0;
export const RETIRED_MEDICINE_INTERVIEW_IDS = ['medicine-mmi', 'medicine-mmi-manchester', ...MEDICINE_PILOTS.map(p=>p.interviewTypeId)] as const;
for (const id of RETIRED_MEDICINE_INTERVIEW_IDS) INTERVIEW_TYPES[id].retired = true;

export const INTERVIEW_CATEGORIES = {
  academic: {
    name: 'Full Interviews',
    description: 'Complete comprehensive interview practice',
    color: 'blue'
  },
  logic: {
    name: 'Logic',
    description: 'Logic puzzles and reasoning challenges',
    color: 'purple'
  },
  behaviour: {
    name: 'Behaviour',
    description: 'Behavioral and situational interview questions',
    color: 'green'
  },
  maths: {
    name: 'Maths',
    description: 'Mathematical problem-solving interviews',
    color: 'orange'
  },
  school_specific: {
    name: 'School Specific',
    description: 'Interviews tailored for specific schools',
    color: 'red'
  },
  other: {
    name: 'Other',
    description: 'Specialized and unique interview formats',
    color: 'gray'
  },
  free: {
    name: 'Free',
    description: 'Free demo and trial interviews',
    color: 'emerald'
  },
  medicine: {
    name: 'Medicine',
    description: 'MMI-style medicine and healthcare admissions practice',
    color: 'teal'
  }
} as const;

/**
 * Enhanced configurations for detailed feedback and scoring
 */
const ELEVEN_PLUS_CONFIG: InterviewTypeConfig = {
  name: '11+',
  description: 'Traditional UK secondary school entrance interview',
  scoringSystem: '0-5',
  maxTotalScore: 20,
  maxSectionScore: 5,
  sections: [
    {
      id: 'personal_insight',
      title: 'Personal Insight & Expression',
      iconName: 'BookOpen',
      description: 'Ability to express personal thoughts and experiences clearly',
      scoreField: 'personal_insight_score',
      feedbackField: 'personal_insight'
    },
    {
      id: 'reasoning',
      title: 'Reasoning & Intellectual Agility',
      iconName: 'Brain',
      description: 'Logical thinking and problem-solving capabilities',
      scoreField: 'reasoning_score',
      feedbackField: 'reasoning'
    },
    {
      id: 'extracurricular',
      title: 'Extracurricular Engagement',
      iconName: 'Activity',
      description: 'Involvement in activities outside academic studies',
      scoreField: 'extracurricular_score',
      feedbackField: 'extracurricular'
    },
    {
      id: 'current_awareness',
      title: 'Current Awareness & Moral Reasoning',
      iconName: 'Globe',
      description: 'Understanding of current events and ethical reasoning',
      scoreField: 'current_awareness_score',
      feedbackField: 'current_awareness'
    }
  ],
  bandThresholds: [
    { minScore: 18, label: 'Outstanding', colorClass: 'bg-emerald-500', description: 'Exceptional performance across all areas' },
    { minScore: 15, label: 'Strong', colorClass: 'bg-green-500', description: 'Very good performance with minor areas for improvement' },
    { minScore: 12, label: 'Good', colorClass: 'bg-blue-500', description: 'Solid performance meeting most expectations' },
    { minScore: 8, label: 'Developing', colorClass: 'bg-yellow-500', description: 'Shows potential but needs focused development' },
    { minScore: 0, label: 'Needs Support', colorClass: 'bg-red-500', description: 'Requires significant support and practice' }
  ]
};

const IELTS_CONFIG: InterviewTypeConfig = {
  name: 'IELTS Speaking',
  description: 'International English Language Testing System speaking assessment',
  scoringSystem: '0-9',
  maxTotalScore: 9,
  maxSectionScore: 9,
  sections: [
    {
      id: 'fluency_coherence',
      title: 'Fluency & Coherence',
      iconName: 'MessageSquare',
      description: 'Smoothness of speech and logical organization of ideas',
      scoreField: 'fluency_coherence_score',
      feedbackField: 'fluency_coherence'
    },
    {
      id: 'lexical_resource',
      title: 'Lexical Resource',
      iconName: 'Languages',
      description: 'Vocabulary range and appropriate word usage',
      scoreField: 'lexical_resource_score',
      feedbackField: 'lexical_resource'
    },
    {
      id: 'grammatical_range',
      title: 'Grammatical Range & Accuracy',
      iconName: 'FileText',
      description: 'Variety and correctness of grammatical structures',
      scoreField: 'grammatical_range_score',
      feedbackField: 'grammatical_range'
    },
    {
      id: 'pronunciation',
      title: 'Pronunciation',
      iconName: 'Volume2',
      description: 'Clarity and naturalness of speech sounds',
      scoreField: 'pronunciation_score',
      feedbackField: 'pronunciation'
    }
  ],
  bandThresholds: [
    { minScore: 8.5, label: 'Expert User (Band 9)', colorClass: 'bg-emerald-500', description: 'Near-native proficiency' },
    { minScore: 7.5, label: 'Very Good User (Band 8)', colorClass: 'bg-green-500', description: 'Very good command with occasional inaccuracies' },
    { minScore: 6.5, label: 'Good User (Band 7)', colorClass: 'bg-blue-500', description: 'Good operational command despite some inaccuracies' },
    { minScore: 5.5, label: 'Competent User (Band 6)', colorClass: 'bg-yellow-500', description: 'Generally effective command despite inaccuracies' },
    { minScore: 4.5, label: 'Modest User (Band 5)', colorClass: 'bg-orange-500', description: 'Partial command with frequent problems' },
    { minScore: 0, label: 'Below Band 4', colorClass: 'bg-red-500', description: 'Very limited ability with frequent breakdowns' }
  ]
};

// Logic Puzzles Configuration (20 points total: 5+5+5+5)
const LOGIC_PUZZLES_CONFIG: InterviewTypeConfig = {
  name: 'Logic Puzzles Interview',
  description: 'Focused assessment of logical reasoning through voice-based puzzles',
  scoringSystem: '0-5',
  maxTotalScore: 20,
  maxSectionScore: 5,
  sections: [
    {
      id: 'logic',
      title: 'Logic',
      iconName: 'Brain',
      description: 'Following a chain of reasoning to a sound conclusion',
      scoreField: 'pattern_recognition_score',
      feedbackField: 'pattern_recognition'
    },
    {
      id: 'verbal-reasoning',
      title: 'Verbal Reasoning',
      iconName: 'BookOpen',
      description: 'Manipulating language, analogy, and concepts precisely',
      scoreField: 'logical_deduction_score',
      feedbackField: 'logical_deduction'
    },
    {
      id: 'thinking-aloud',
      title: 'Thinking Aloud & Adaptability',
      iconName: 'MessageCircle',
      description: 'Narrating the thought process and adjusting when challenged',
      scoreField: 'mathematical_logic_score',
      feedbackField: 'mathematical_logic'
    },
    {
      id: 'lateral-thinking',
      title: 'Lateral Thinking',
      iconName: 'TrendingUp',
      description: 'Stepping outside the first assumption',
      scoreField: 'clarity_of_thought_score',
      feedbackField: 'clarity_of_thought'
    }
  ],
  bandThresholds: [
    { minScore: 18, label: 'Exceptional', colorClass: 'bg-emerald-500', description: 'Outstanding logical reasoning abilities' },
    { minScore: 15, label: 'Strong', colorClass: 'bg-green-500', description: 'Strong logical thinking skills' },
    { minScore: 12, label: 'Good', colorClass: 'bg-blue-500', description: 'Good reasoning with room for development' },
    { minScore: 8, label: 'Developing', colorClass: 'bg-yellow-500', description: 'Basic reasoning skills, needs practice' },
    { minScore: 0, label: 'Needs Support', colorClass: 'bg-red-500', description: 'Requires significant development in logical reasoning' }
  ]
};

// Maths Mock Interview Configuration (20 points total: 5+5+5+5)
// Reuses the logic-puzzles score fields so no new DB columns are needed,
// but presents maths-appropriate section titles.
const MATHS_INTERVIEW_CONFIG: InterviewTypeConfig = {
  name: 'Maths Mock Interview',
  description: 'Spoken assessment of maths skills and problem-solving with Clara',
  scoringSystem: '0-5',
  maxTotalScore: 20,
  maxSectionScore: 5,
  sections: [
    {
      id: 'number-calculation',
      title: 'Number & Calculation',
      iconName: 'Calculator',
      description: 'Accuracy and fluency with numbers and calculations',
      scoreField: 'pattern_recognition_score',
      feedbackField: 'pattern_recognition'
    },
    {
      id: 'problem-solving',
      title: 'Problem-Solving & Method',
      iconName: 'Brain',
      description: 'Choosing and applying a sound method to reach the answer',
      scoreField: 'logical_deduction_score',
      feedbackField: 'logical_deduction'
    },
    {
      id: 'mathematical-reasoning',
      title: 'Mathematical Reasoning',
      iconName: 'TrendingUp',
      description: 'Reasoning through multi-step and word problems',
      scoreField: 'mathematical_logic_score',
      feedbackField: 'mathematical_logic'
    },
    {
      id: 'clarity-of-explanation',
      title: 'Clarity of Explanation',
      iconName: 'MessageCircle',
      description: 'Explaining the working and reasoning clearly out loud',
      scoreField: 'clarity_of_thought_score',
      feedbackField: 'clarity_of_thought'
    }
  ],
  bandThresholds: [
    { minScore: 18, label: 'Exceptional', colorClass: 'bg-emerald-500', description: 'Outstanding maths skills and explanation' },
    { minScore: 15, label: 'Strong', colorClass: 'bg-green-500', description: 'Strong mathematical thinking' },
    { minScore: 12, label: 'Good', colorClass: 'bg-blue-500', description: 'Good maths with room for development' },
    { minScore: 8, label: 'Developing', colorClass: 'bg-yellow-500', description: 'Basic maths skills, needs practice' },
    { minScore: 0, label: 'Needs Support', colorClass: 'bg-red-500', description: 'Requires significant development in maths' }
  ]
};

// Verbal Reasoning Mock Interview Configuration (20 points total: 5+5+5+5)
// Reuses the logic-puzzles score fields so no new DB columns are needed,
// but presents verbal-reasoning-appropriate section titles.
const VERBAL_INTERVIEW_CONFIG: InterviewTypeConfig = {
  name: 'Verbal Reasoning Mock Interview',
  description: 'Spoken assessment of verbal reasoning and vocabulary with Clara',
  scoringSystem: '0-5',
  maxTotalScore: 20,
  maxSectionScore: 5,
  sections: [
    {
      id: 'vocabulary',
      title: 'Vocabulary & Word Knowledge',
      iconName: 'BookOpen',
      description: 'Range of vocabulary and understanding of word meanings',
      scoreField: 'pattern_recognition_score',
      feedbackField: 'pattern_recognition'
    },
    {
      id: 'verbal-deduction',
      title: 'Verbal Reasoning & Deduction',
      iconName: 'Brain',
      description: 'Reasoning through word-based logic and deduction',
      scoreField: 'logical_deduction_score',
      feedbackField: 'logical_deduction'
    },
    {
      id: 'word-relationships',
      title: 'Word Relationships & Patterns',
      iconName: 'TrendingUp',
      description: 'Spotting analogies, codes, sequences and word patterns',
      scoreField: 'mathematical_logic_score',
      feedbackField: 'mathematical_logic'
    },
    {
      id: 'clarity-of-explanation',
      title: 'Clarity of Explanation',
      iconName: 'MessageCircle',
      description: 'Explaining the reasoning clearly out loud',
      scoreField: 'clarity_of_thought_score',
      feedbackField: 'clarity_of_thought'
    }
  ],
  bandThresholds: [
    { minScore: 18, label: 'Exceptional', colorClass: 'bg-emerald-500', description: 'Outstanding verbal reasoning ability' },
    { minScore: 15, label: 'Strong', colorClass: 'bg-green-500', description: 'Strong verbal reasoning skills' },
    { minScore: 12, label: 'Good', colorClass: 'bg-blue-500', description: 'Good verbal reasoning with room for development' },
    { minScore: 8, label: 'Developing', colorClass: 'bg-yellow-500', description: 'Basic verbal reasoning, needs practice' },
    { minScore: 0, label: 'Needs Support', colorClass: 'bg-red-500', description: 'Requires significant development in verbal reasoning' }
  ]
};

// Current Affairs & Moral Reasoning Interview Configuration (20 points total: 5+5+5+5)
// Reuses the logic-puzzles score fields so no new DB columns are needed,
// but presents current-affairs-appropriate section titles.
const CURRENT_AFFAIRS_INTERVIEW_CONFIG: InterviewTypeConfig = {
  name: 'Current Affairs & Moral Reasoning Interview',
  description: 'Spoken discussion of news, ethics and moral dilemmas with Clara',
  scoringSystem: '0-5',
  maxTotalScore: 20,
  maxSectionScore: 5,
  sections: [
    {
      id: 'world-awareness',
      title: 'World Awareness & Engagement',
      iconName: 'Globe',
      description: 'Genuine awareness of and engagement with the wider world',
      scoreField: 'pattern_recognition_score',
      feedbackField: 'pattern_recognition'
    },
    {
      id: 'forming-defending',
      title: 'Forming & Defending a View',
      iconName: 'Brain',
      description: 'Taking a position and defending it under gentle challenge',
      scoreField: 'logical_deduction_score',
      feedbackField: 'logical_deduction'
    },
    {
      id: 'other-perspectives',
      title: 'Considering Other Perspectives',
      iconName: 'TrendingUp',
      description: 'Acknowledging that reasonable people disagree, and engaging with it',
      scoreField: 'mathematical_logic_score',
      feedbackField: 'mathematical_logic'
    },
    {
      id: 'moral-maturity',
      title: 'Moral Maturity & Clarity',
      iconName: 'MessageCircle',
      description: 'Sitting with hard ethical questions and explaining reasoning clearly',
      scoreField: 'clarity_of_thought_score',
      feedbackField: 'clarity_of_thought'
    }
  ],
  bandThresholds: [
    { minScore: 18, label: 'Exceptional', colorClass: 'bg-emerald-500', description: 'Outstanding awareness and moral reasoning' },
    { minScore: 15, label: 'Strong', colorClass: 'bg-green-500', description: 'Strong reasoning and engagement' },
    { minScore: 12, label: 'Good', colorClass: 'bg-blue-500', description: 'Good engagement with room for development' },
    { minScore: 8, label: 'Developing', colorClass: 'bg-yellow-500', description: 'Developing awareness, needs practice' },
    { minScore: 0, label: 'Needs Support', colorClass: 'bg-red-500', description: 'Requires significant development in awareness and reasoning' }
  ]
};

// Medicine MMI Interview Configuration (20 points total: 5+5+5+5)
// Reuses the logic-puzzles score fields so no new DB columns are needed,
// but presents MMI-appropriate section titles.
const MEDICINE_MMI_CONFIG: InterviewTypeConfig = {
  name: 'Medicine MMI Interview — Leeds-style',
  description: 'Spoken MMI-style practice for medicine and healthcare admissions with Clara — 8 stations, reading time before each, matching the University of Leeds\'s own published format',
  scoringSystem: '0-5',
  maxTotalScore: 20,
  maxSectionScore: 5,
  sections: [
    {
      id: 'ethical-clinical-reasoning',
      title: 'Ethical & Clinical Reasoning',
      iconName: 'Stethoscope',
      description: 'Weighing stakeholders and reaching a defensible position on ethics scenarios',
      scoreField: 'pattern_recognition_score',
      feedbackField: 'pattern_recognition'
    },
    {
      id: 'structured-judgement',
      title: 'Structured Judgement & Prioritisation',
      iconName: 'ClipboardList',
      description: 'Justified reasoning on data-interpretation and prioritisation stations',
      scoreField: 'logical_deduction_score',
      feedbackField: 'logical_deduction'
    },
    {
      id: 'communication-clarity',
      title: 'Communication & Clarity',
      iconName: 'MessageCircle',
      description: 'Organised, explicit reasoning — since only the transcript is assessed',
      scoreField: 'mathematical_logic_score',
      feedbackField: 'mathematical_logic'
    },
    {
      id: 'insight-motivation-professionalism',
      title: 'Insight, Motivation & Professionalism',
      iconName: 'HeartHandshake',
      description: 'Specific, honest reflection and professionalism throughout',
      scoreField: 'clarity_of_thought_score',
      feedbackField: 'clarity_of_thought'
    }
  ],
  bandThresholds: [
    { minScore: 18, label: 'Exceptional', colorClass: 'bg-emerald-500', description: 'Outstanding reasoning, judgement and professionalism' },
    { minScore: 15, label: 'Strong', colorClass: 'bg-green-500', description: 'Strong MMI performance across stations' },
    { minScore: 12, label: 'Good', colorClass: 'bg-blue-500', description: 'Good engagement with room for development' },
    { minScore: 8, label: 'Developing', colorClass: 'bg-yellow-500', description: 'Developing reasoning, needs practice' },
    { minScore: 0, label: 'Needs Support', colorClass: 'bg-red-500', description: 'Requires significant development' }
  ]
};

// Same domains and score fields as MEDICINE_MMI_CONFIG — the two Medicine interview TYPES share one
// subject/pack/bank and differ only in station count and timing (see schoolModes.ts).
MEDICINE_MMI_CONFIG.sections = MEDICINE_MMI_CONFIG.sections.map((section, index) => ({
  ...section, title: medicinePack.domains[index], description: 'Assessed from the reasoning and responses in your transcript.',
}));

const MEDICINE_MMI_MANCHESTER_CONFIG: InterviewTypeConfig = {
  ...MEDICINE_MMI_CONFIG,
  name: 'Medicine MMI Interview — Manchester-style',
  description: 'Spoken MMI-style practice for medicine and healthcare admissions with Clara — 5 stations, zero reading time, matching the University of Manchester\'s own published format',
};

// Chat with Clara Configuration (20 points total: 5+5+5+5)
// Reuses the logic-puzzles score fields so no new DB columns are needed,
// but presents warm, conversational section titles.
const CHAT_WITH_CLARA_CONFIG: InterviewTypeConfig = {
  name: 'Demo Interview',
  description: 'A beginner-friendly, relaxed getting-to-know-you conversation with Clara',
  scoringSystem: '0-5',
  maxTotalScore: 20,
  maxSectionScore: 5,
  sections: [
    {
      id: 'warmth-openness',
      title: 'Warmth & Openness',
      iconName: 'Heart',
      description: 'How comfortable and genuine they seemed, not guarded or rehearsed',
      scoreField: 'pattern_recognition_score',
      feedbackField: 'pattern_recognition'
    },
    {
      id: 'specific-genuine-detail',
      title: 'Specific & Genuine Detail',
      iconName: 'Sparkles',
      description: 'Concrete examples and real detail versus generic answers',
      scoreField: 'logical_deduction_score',
      feedbackField: 'logical_deduction'
    },
    {
      id: 'communication-clarity',
      title: 'Communication & Clarity',
      iconName: 'MessageCircle',
      description: 'How clearly and confidently they expressed themselves',
      scoreField: 'mathematical_logic_score',
      feedbackField: 'mathematical_logic'
    },
    {
      id: 'curiosity-engagement',
      title: 'Curiosity & Engagement',
      iconName: 'Smile',
      description: 'Elaborating, engaging with follow-ups, genuine enthusiasm',
      scoreField: 'clarity_of_thought_score',
      feedbackField: 'clarity_of_thought'
    }
  ],
  bandThresholds: [
    { minScore: 18, label: 'Wonderful chat', colorClass: 'bg-emerald-500', description: 'Warm, specific, genuinely engaged throughout' },
    { minScore: 15, label: 'Great chat', colorClass: 'bg-green-500', description: 'Open and specific with real personality coming through' },
    { minScore: 12, label: 'Good chat', colorClass: 'bg-blue-500', description: 'Comfortable and engaged, with room to open up more' },
    { minScore: 8, label: 'A little guarded', colorClass: 'bg-yellow-500', description: 'Answered but often briefly — try to share more next time' },
    { minScore: 0, label: 'Just getting started', colorClass: 'bg-red-500', description: 'A quiet chat — no worries, try again whenever you like' }
  ]
};

/**
 * Enhanced configurations mapped by modern interview type
 */
function pilotFeedbackConfig(id: ModernInterviewType): InterviewTypeConfig {
  const pilot = MEDICINE_PILOTS.find(p => p.interviewTypeId === id)!;
  const domains = packForMedicinePilot(pilot).domains;
  return { ...MEDICINE_MMI_CONFIG, name:INTERVIEW_TYPES[id].name,
    description:INTERVIEW_TYPES[id].description,
    sections:MEDICINE_MMI_CONFIG.sections.map((section,i) => ({...section,title:domains[i],description:'Original practice rubric; not university marks.'})),
  };
}

export const INTERVIEW_TYPES_CONFIG: Record<ModernInterviewType, InterviewTypeConfig> = {
  'medicine-mmi-practice': { ...MEDICINE_MMI_CONFIG, name:'Full MMI practice mock',description:'General six-station practice with one minute reading and five minutes answering per station.' },
  'medicine-ethics-practice': { ...MEDICINE_MMI_CONFIG, name: 'Ethics & judgement' },
  'medicine-roleplay-practice': { ...MEDICINE_MMI_CONFIG, name: 'Communication & empathy' },
  'medicine-motivation-practice': { ...MEDICINE_MMI_CONFIG, name: 'Motivation & reflection' },
  'medicine-data-practice': { ...MEDICINE_MMI_CONFIG, name: 'Data & prioritisation' },
  '11-plus': ELEVEN_PLUS_CONFIG,
  '11-plus-v2': ELEVEN_PLUS_CONFIG,
  'logic-puzzles': LOGIC_PUZZLES_CONFIG,
  'maths-interview': MATHS_INTERVIEW_CONFIG,
  'verbal-interview': VERBAL_INTERVIEW_CONFIG,
  'current-affairs-interview': CURRENT_AFFAIRS_INTERVIEW_CONFIG,
  'medicine-mmi': MEDICINE_MMI_CONFIG,
  'medicine-mmi-manchester': MEDICINE_MMI_MANCHESTER_CONFIG,
  'medicine-oxford-pilot': pilotFeedbackConfig('medicine-oxford-pilot'),
  'medicine-cambridge-pilot': pilotFeedbackConfig('medicine-cambridge-pilot'),
  'medicine-imperial-pilot': pilotFeedbackConfig('medicine-imperial-pilot'),
  'chat-with-clara': CHAT_WITH_CLARA_CONFIG,
  'ielts': IELTS_CONFIG,
  // Placeholder configurations for future interview types
  'oxbridge': {
    ...ELEVEN_PLUS_CONFIG,
    name: 'Oxbridge',
    description: 'Oxford and Cambridge university entrance interview'
  },
  'grammar-school': {
    ...ELEVEN_PLUS_CONFIG,
    name: 'Grammar School',
    description: 'Grammar school entrance interview'
  },
  'scholarship': {
    ...ELEVEN_PLUS_CONFIG,
    name: 'Scholarship',
    description: 'Academic scholarship interview'
  }
};

// Helper functions (keeping original ones for backward compatibility)
export const getInterviewType = (id: string): InterviewType | undefined => {
  return INTERVIEW_TYPES[id];
};

export const getInterviewTypesByCategory = (category: InterviewType['category']): InterviewType[] => {
  return getAllInterviewTypes().filter(type => type.category === category);
};

export const getAllInterviewTypes = (): InterviewType[] => {
  return Object.values(INTERVIEW_TYPES).filter((iv) => !iv.adminOnly && !iv.retired);
};

export const getInterviewTypesForProduct = (product: '11plus' | 'medicine'): InterviewType[] =>
  getAllInterviewTypes().filter(iv => product === 'medicine' ? iv.category === 'medicine' : iv.category !== 'medicine');

export const getDefaultInterviewType = (): InterviewType => {
  return INTERVIEW_TYPES['11-plus'];
};

/**
 * New enhanced helper functions
 */
export const getInterviewTypeConfig = (type: ModernInterviewType): InterviewTypeConfig => {
  return INTERVIEW_TYPES_CONFIG[type];
};

export const getAllModernInterviewTypes = (): ModernInterviewType[] => {
  return Object.keys(INTERVIEW_TYPES_CONFIG) as ModernInterviewType[];
};

export const isValidInterviewType = (type: string): type is ModernInterviewType => {
  return type in INTERVIEW_TYPES_CONFIG;
};

/** Is this interview run by our own server-side interview brain (vs Anam's bundled LLM)? */
export const isEngineDriven = (id: string): boolean => {
  return Boolean(INTERVIEW_TYPES[id]?.engineDriven);
};
