import { describe, it, expect } from 'vitest';
import {
  advanceAgent,
  buildSystemPrompt,
  initAgentState,
  type AgentDeps,
  type AgentState,
  type ChatMessage,
  type ChatResult,
} from '../agent';
import { mathsPack } from '../../subjects/maths/pack';
import { elevenplusPack } from '../../subjects/elevenplus/pack';
import { medicinePack } from '../../subjects/medicine/pack';
import { chatPack } from '../../subjects/chat/pack';
import { phaseInfo } from '../agent';
import type { BankQuestion } from '../types';

const BANK: BankQuestion[] = [
  { id: 'q1', subject: 'maths', topic: 'arithmetic', difficulty: 2, question: 'What is 7 times 8?', answer: '56' },
  { id: 'q2', subject: 'maths', topic: 'word-problems', difficulty: 2, question: 'Bus has 5 free seats…', answer: '5' },
];

const say = (content: string): ChatResult => ({ content, toolCalls: [], raw: [] });
const tool = (name: string, args: Record<string, any>): ChatResult => {
  const id = `c${Math.random().toString(36).slice(2)}`;
  return {
    content: '',
    toolCalls: [{ id, name, args }],
    raw: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }],
  };
};

/** A scripted fake chat LLM that returns queued responses in order, ignoring the messages. */
function fakeChat(queue: ChatResult[]) {
  return async () => {
    if (queue.length === 0) return say('(no more scripted responses)');
    return queue.shift()!;
  };
}

describe('LLM-driven agent', () => {
  it('runs a full turn loop: greet → ask → record → next → finish, building the evidence log', async () => {
    const queue: ChatResult[] = [
      say("Hi, I'm Clara! What do you enjoy about maths?"), // start
      tool('next_problem', {}), // after warm-up reply → fetch Q1
      say('Lovely. Here is your first one.'), // asks Q1
      tool('next_problem', { outcome: 'correct_method', method_quality: 'sound', note: 'clear working' }), // log Q1, fetch Q2
      say('Well done! Next one.'), // asks Q2
      tool('finish_interview', { outcome: 'incorrect', method_quality: 'partial', note: 'slipped at the end' }), // log Q2, finish
      say('Thank you so much — please end the interview to see your feedback.'),
    ];
    const deps: AgentDeps = { bank: BANK, pack: mathsPack, chat: fakeChat(queue) };
    let s: AgentState = { ...initAgentState({ subject: 'maths', mode: 'mock', pack: mathsPack, seed: 1 }), welcomed: true };

    let r = await advanceAgent(s, { action: 'start' }, deps);
    expect(r.say).toContain('Clara');
    expect(r.state.current).toBeNull();
    expect(r.state.evidence).toHaveLength(0);

    r = await advanceAgent(r.state, { action: 'answer', studentText: 'I like number puzzles' }, deps);
    expect(r.state.current).not.toBeNull(); // Q1 now on the table
    expect(r.state.askedIds).toHaveLength(1);
    expect(r.say).not.toContain('56'); // never leak the answer

    r = await advanceAgent(r.state, { action: 'answer', studentText: 'It is 56, seven eights are fifty-six' }, deps);
    expect(r.state.evidence).toHaveLength(1);
    expect(r.state.evidence[0].outcome).toBe('correct_method');
    expect(r.state.evidence[0].studentAnswer).toContain('56');

    r = await advanceAgent(r.state, { action: 'end' }, deps);
    expect(r.done).toBe(true);
    expect(r.state.evidence).toHaveLength(2);
    expect(r.state.evidence[1].outcome).toBe('incorrect');
  });

  it('11+ two-phase mock: about-you first, then guarantees a current-affairs AND a 4-star challenge question', async () => {
    // Bank spanning the primary (elevenplus) + the three challenge subjects, incl. 4-star maths/logic
    // and current-affairs that only exists at 2-star (mirrors the real bank).
    const bank: BankQuestion[] = [
      ...Array.from({ length: 6 }, (_, i) => ({ id: `ep${i}`, subject: 'elevenplus', topic: `t${i}`, difficulty: 2 as const, question: `About you ${i}?`, answer: 'n/a' })),
      { id: 'm3', subject: 'maths', topic: 'arithmetic', difficulty: 3, question: 'maths 3?', answer: 'x' },
      { id: 'm4', subject: 'maths', topic: 'ratio', difficulty: 4, question: 'maths 4?', answer: 'x' },
      { id: 'l3', subject: 'logic', topic: 'deduction', difficulty: 3, question: 'logic 3?', answer: 'x' },
      { id: 'l4', subject: 'logic', topic: 'knights', difficulty: 4, question: 'logic 4?', answer: 'x' },
      { id: 'c2a', subject: 'currentaffairs', topic: 'ethics', difficulty: 2, question: 'ca a?', answer: 'x' },
      { id: 'c2b', subject: 'currentaffairs', topic: 'world', difficulty: 2, question: 'ca b?', answer: 'x' },
    ];
    const byId = new Map(bank.map((q) => [q.id, q]));

    // Script: warm-up fetch, then log+fetch each subsequent turn (enough to exhaust the run).
    const queue: ChatResult[] = [say('Hi, I am Clara. Tell me about yourself.')];
    for (let i = 0; i < 12; i++) {
      queue.push(tool('next_problem', i === 0 ? {} : { outcome: 'correct_method', method_quality: 'sound' }));
      queue.push(say(`ok ${i}`));
    }
    const deps: AgentDeps = { bank, pack: elevenplusPack, chat: fakeChat(queue) };
    let r = await advanceAgent({ ...initAgentState({ subject: 'elevenplus', mode: 'mock', pack: elevenplusPack, seed: 7 }), welcomed: true }, { action: 'start' }, deps);
    for (let i = 0; i < 12 && !r.done; i++) {
      r = await advanceAgent(r.state, { action: 'answer', studentText: `answer ${i}` }, deps);
    }

    const { aboutYouCount } = phaseInfo(elevenplusPack, r.state);
    const asked = r.state.askedIds.map((id) => byId.get(id)!).filter(Boolean);
    const aboutYou = asked.slice(0, aboutYouCount);
    const challenge = asked.slice(aboutYouCount);

    // First phase is entirely "about you" (elevenplus); challenge phase covers the hard subjects.
    expect(aboutYou.every((q) => q.subject === 'elevenplus')).toBe(true);
    expect(challenge.some((q) => q.subject === 'currentaffairs')).toBe(true); // ≥1 current affairs
    expect(challenge.some((q) => q.difficulty === 4)).toBe(true);             // ≥1 four-star
    // Every hard subject asked at least once.
    for (const s of ['maths', 'logic', 'currentaffairs']) {
      expect(challenge.some((q) => q.subject === s)).toBe(true);
    }
  });

  it('rejects next_problem while a question is unrecorded, so no question vanishes from evidence', async () => {
    const queue: ChatResult[] = [
      say('Hi! Quick warm-up?'),
      tool('next_problem', {}), // fetch Q1 (fine — nothing on the table yet)
      say('Here is your first problem.'),
      // Model tries to move on WITHOUT recording Q1 → must be rejected…
      tool('next_problem', {}),
      // …after which it retries correctly with the outcome and gets Q2.
      tool('next_problem', { outcome: 'correct_method', method_quality: 'sound' }),
      say('Nice — next one.'),
    ];
    const deps: AgentDeps = { bank: BANK, pack: mathsPack, chat: fakeChat(queue) };
    let r = await advanceAgent({ ...initAgentState({ subject: 'maths', mode: 'mock', pack: mathsPack, seed: 3 }), welcomed: true }, { action: 'start' }, deps);
    r = await advanceAgent(r.state, { action: 'answer', studentText: 'ready' }, deps);
    const q1 = r.state.current!.id;
    expect(r.state.evidence).toHaveLength(0);

    r = await advanceAgent(r.state, { action: 'answer', studentText: '56, because seven eights' }, deps);
    // Q1 was recorded (not dropped) and a fresh question is on the table.
    expect(r.state.evidence).toHaveLength(1);
    expect(r.state.evidence[0].outcome).toBe('correct_method');
    expect(r.state.current!.id).not.toBe(q1);
    expect(r.state.questionIndex).toBe(1); // phase/progress advances
  });

  it('guarantees a freshly fetched question is actually spoken, even if the model only speaks a bridge', async () => {
    // Reproduces a real observed failure: the model announces a transition ("let's try something
    // hard now...") and calls next_problem, but the question itself never arrives in any turn's
    // spoken content — the station is left promised but never asked.
    const bridgeOnlyWithTool: ChatResult = {
      content: "Let's try something hard now...",
      toolCalls: [{ id: 'c1', name: 'next_problem', args: { outcome: 'correct_method', method_quality: 'sound' } }],
      raw: [{ id: 'c1', type: 'function', function: { name: 'next_problem', arguments: JSON.stringify({ outcome: 'correct_method', method_quality: 'sound' }) } }],
    };
    const queue: ChatResult[] = [
      say('Hi! Warm-up question?'),
      tool('next_problem', {}), // fetch Q1
      say('Here is your first problem.'),
      bridgeOnlyWithTool, // logs Q1, fetches Q2, but speaks only a bridge — never the question itself
      say(''), // model has nothing more to add this turn
    ];
    const deps: AgentDeps = { bank: BANK, pack: mathsPack, chat: fakeChat(queue) };
    let r = await advanceAgent({ ...initAgentState({ subject: 'maths', mode: 'mock', pack: mathsPack, seed: 5 }), welcomed: true }, { action: 'start' }, deps);
    r = await advanceAgent(r.state, { action: 'answer', studentText: 'ready' }, deps);
    const q1 = r.state.current!.id;
    r = await advanceAgent(r.state, { action: 'answer', studentText: '56' }, deps);

    expect(r.state.current!.id).not.toBe(q1); // Q2 is now on the table
    expect(r.say).toContain("Let's try something hard now..."); // the bridge is preserved
    expect(r.say).toContain(r.state.current!.question); // but the fetched question is ALWAYS actually asked
  });

  it('records a skip when the model marks the current problem skipped', async () => {
    const queue: ChatResult[] = [
      say('Hi! Warm-up question?'),
      tool('next_problem', {}), // fetch Q1
      say('Here is your first problem.'),
      tool('next_problem', { outcome: 'skipped' }), // student skipped Q1 → log + fetch Q2
      say("No problem, here's another."),
    ];
    const deps: AgentDeps = { bank: BANK, pack: mathsPack, chat: fakeChat(queue) };
    let s = { ...initAgentState({ subject: 'maths', mode: 'mock', pack: mathsPack, seed: 2 }), welcomed: true };
    let r = await advanceAgent(s, { action: 'start' }, deps);
    r = await advanceAgent(r.state, { action: 'answer', studentText: 'ready' }, deps);
    r = await advanceAgent(r.state, { action: 'skip' }, deps);
    expect(r.state.evidence).toHaveLength(1);
    expect(r.state.evidence[0].skipped).toBe(true);
    expect(r.state.evidence[0].outcome).toBe('skipped');
  });

  it('audience-conditioned prompt lines: medicine (has pack.audience) never says "child"; maths (no pack.audience) is untouched', () => {
    const mathsState = initAgentState({ subject: 'maths', mode: 'mock', pack: mathsPack, seed: 1 });
    const mathsPrompt = buildSystemPrompt(mathsPack, mathsState);
    expect(mathsPrompt).toContain('10–11 year old'); // original wording, byte-for-byte, unaffected
    expect(mathsPrompt).toContain('a real teacher SPEAKING OUT LOUD to a 10–11 year old');

    const medState = initAgentState({ subject: 'medicine', mode: 'mock', pack: medicinePack, seed: 1 });
    const medPrompt = buildSystemPrompt(medicinePack, medState);
    // The 5 specific 11+-flavoured phrases swapped out for medicine — not a bare "child" ban, since
    // the pack's own persona text intentionally says "treat the candidate as a near-adult, not a child".
    expect(medPrompt).not.toContain('let the child talk');
    expect(medPrompt).not.toContain('the child tries to chat');
    expect(medPrompt).not.toContain('a child says something unexpected');
    expect(medPrompt).not.toContain('a child goes quiet');
    expect(medPrompt).not.toContain('a child is mid-interview');
    expect(medPrompt).toContain('professional admissions interviewer');
    expect(medPrompt).not.toContain('what\'s seven times eight');
    expect(medPrompt).not.toContain('like a real school interviewer');
    expect(medPrompt).toContain('candidate');
  });

  it('singleQuestionPerTurn packs (chat) get a stacked double-question turn truncated to one; packs without it (maths) do not', async () => {
    // Reproduces a real observed failure: Clara asks a follow-up AND jumps to a brand new question
    // in the same breath ("...do you have a favourite character? ... What's your favourite subject
    // at school?"). enforceSingleAsk should cut this down to the first question only for a pack that
    // opts in via singleQuestionPerTurn (chat), and leave it untouched for one that doesn't (maths),
    // preserving the existing behavior for packs with legitimately compound authored content.
    const stackedTurn =
      "Brilliant — do you have a favourite character? What makes them stand out? Let's switch over… What's your favourite subject at school these days, and what do you like about it?";

    const chatBank: BankQuestion[] = [
      { id: 'c1', subject: 'chat', topic: 'about-you', difficulty: 2, question: 'Tell me about yourself?', answer: 'n/a' },
    ];
    const chatDeps: AgentDeps = { bank: chatBank, pack: chatPack, chat: fakeChat([say(stackedTurn)]) };
    const chatState = initAgentState({ subject: 'chat', mode: 'mock', pack: chatPack, seed: 1 });
    const chatResult = await advanceAgent(chatState, { action: 'start' }, chatDeps);
    expect((chatResult.say.match(/\?/g) || []).length).toBe(1);
    expect(chatResult.say).toContain('do you have a favourite character?');
    expect(chatResult.say).not.toContain('favourite subject');

    const mathsDeps: AgentDeps = { bank: BANK, pack: mathsPack, chat: fakeChat([say(stackedTurn)]) };
    const mathsState2 = { ...initAgentState({ subject: 'maths', mode: 'mock', pack: mathsPack, seed: 1 }), welcomed: true };
    const mathsResult = await advanceAgent(mathsState2, { action: 'start' }, mathsDeps);
    expect(mathsResult.say).toBe(stackedTurn); // untouched — no backstop applies to this pack/phase
  });

  it('a roleplay-format question replaces the normal Q&A prompt with in-character instructions', () => {
    const roleplayQuestion: BankQuestion = {
      id: 'MED-RP-TEST', subject: 'medicine', topic: 'roleplay-stations', difficulty: 3,
      format: 'RP', question: 'Opening line spoken in character.', answer: 'N/A — roleplay station.',
      roleplay: {
        name: 'Elaine Prosser', role: 'anxious patient',
        applicantRole: 'You are a volunteer with no access to records.',
        openingStatement: 'Opening line spoken in character.',
        actorStateInitial: 'Anxious.', actorStateTrajectory: 'Settles if reassured honestly.',
        hiddenFacts: [{ fact: 'Her sister had cancer.', disclosureCondition: 'Only if asked what worries her specifically.' }],
        escalationTriggers: ['False reassurance'], deEscalationTriggers: ['Honest limits'],
        resistancePatterns: ['Asks again in different words'],
        interruptionRule: 'Do not interrupt; use silence.',
        plantedMisunderstanding: 'Believes a recall always means bad news.',
        desiredOutcomes: ['Declines to speculate clinically'],
        endings: [{ id: 'A', condition: 'Limits held', description: 'She thanks them.' }],
        redFlags: ['Speculating about her diagnosis'],
        actorResponseToStrong: 'Opens up.', actorResponseToWeak: 'Withdraws.',
      },
    };
    let state = initAgentState({ subject: 'medicine', mode: 'mock', pack: medicinePack, seed: 1 });
    state = { ...state, current: roleplayQuestion };
    const prompt = buildSystemPrompt(medicinePack, state);

    expect(prompt).toContain('ROLEPLAY STATION');
    expect(prompt).toContain('Elaine Prosser');
    expect(prompt).toContain('Opening line spoken in character.');
    // The hidden fact and its gating condition must both reach the model — it needs the fact to
    // know what NOT to say, and the condition to know when it becomes sayable.
    expect(prompt).toContain('Her sister had cancer.');
    expect(prompt).toContain('Only if asked what worries her specifically.');
    expect(prompt).toMatch(/NEVER volunteer/);
    // The normal Q&A framing (which would leak the "answer" as a real fact to withhold from the
    // student) must NOT appear for a roleplay station — the override replaces it entirely.
    expect(prompt).not.toContain('Its final answer is PRIVATE');
  });

  it("a 'time_up' action injects a real-clock-ran-out note, exactly like a real MMI bell", async () => {
    const capturedMessages: ChatMessage[][] = [];
    const capturingChat: AgentDeps['chat'] = async ({ messages }) => {
      capturedMessages.push(messages);
      return say('Right — thank you, let\'s move on.');
    };
    const deps: AgentDeps = { bank: BANK, pack: mathsPack, chat: capturingChat };
    let state = initAgentState({ subject: 'maths', mode: 'mock', pack: mathsPack, seed: 1 });
    state = { ...state, current: BANK[0] }; // a question is already on the table

    await advanceAgent(state, { action: 'time_up' }, deps);

    const lastCall = capturedMessages[capturedMessages.length - 1];
    const lastUserMessage = [...lastCall].reverse().find((m) => m.role === 'user');
    expect(lastUserMessage?.content).toContain('station clock has just run out');
    expect(lastUserMessage?.content).toContain('do not apologise');
  });

  it('tells the model the student\'s name when known, and says nothing about it when unknown', () => {
    const named = initAgentState({ subject: 'maths', mode: 'mock', pack: mathsPack, seed: 1, studentName: 'Dillon' });
    expect(named.studentName).toBe('Dillon');
    const namedPrompt = buildSystemPrompt(mathsPack, named);
    expect(namedPrompt).toContain('DILLON');
    expect(namedPrompt).toContain('Thanks for sharing that, Dillon');

    const anon = initAgentState({ subject: 'maths', mode: 'mock', pack: mathsPack, seed: 1 });
    expect(anon.studentName).toBeUndefined();
    const anonPrompt = buildSystemPrompt(mathsPack, anon);
    expect(anonPrompt).not.toContain("STUDENT'S NAME");
  });

  it('flags a genuine topic change so the model is told to signpost it, but not a same-topic follow-up', () => {
    let state = initAgentState({ subject: 'maths', mode: 'mock', pack: mathsPack, seed: 1 });
    state = { ...state, current: BANK[0], previousTopic: 'about-you' }; // BANK[0].topic = 'arithmetic'
    const changedPrompt = buildSystemPrompt(mathsPack, state);
    expect(changedPrompt).toContain('a NEW topic');

    state = { ...state, previousTopic: 'arithmetic' }; // same topic as BANK[0]
    const samePrompt = buildSystemPrompt(mathsPack, state);
    expect(samePrompt).not.toContain('a NEW topic');
  });
});
