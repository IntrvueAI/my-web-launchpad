import { describe, expect, it } from "vitest";
import { advanceAgent, initAgentState, interviewWasAnswered, type AgentState, type ChatResult } from "../agent";
import { medicinePack } from "../../subjects/medicine/pack";
import { packForMedicinePractice, MEDICINE_PRACTICE_MODES } from "../../subjects/medicine/practiceModes";
import { getBank } from "../../bank";
import type { BankQuestion } from "../types";

const bank = getBank("medicine");
const ethics = bank.find((q) => q.id === "MED-E2")!;
const prose = (content: string): ChatResult => ({ content, toolCalls: [], raw: [] });
const finish: ChatResult = { content: "Thank you.", toolCalls: [{ id: "f", name: "finish_interview", args: { outcome: "correct_method", method_quality: "sound", note: "Done." } }], raw: [] };
const onStation = (q: BankQuestion, extra: Partial<AgentState> = {}): AgentState => ({
  ...initAgentState({ subject: "medicine", mode: "mock", pack: medicinePack, seed: 0 }),
  current: q,
  askedIds: [q.id],
  targetQuestions: 1,
  currentStudentTurns: ["I would weigh the patient's wishes against the risks."],
  ...extra,
});

describe("Why a Medicine interview ended", () => {
  it("says the clock ran out when the last station's time is up", async () => {
    const r = await advanceAgent(onStation(ethics), { action: "time_up" }, { bank: [ethics], pack: medicinePack, chat: async () => prose("unused") });
    expect(r.done).toBe(true);
    expect(r.state.endReason).toBe("time_up");
    expect(r.say).toMatch(/^That's time\. The clock has run out on the last station, so the interview is now finished\./);
    expect(r.say).toContain("Select End interview to see your feedback");
  });

  it("names the single station in a mini interview", async () => {
    const pack = packForMedicinePractice(MEDICINE_PRACTICE_MODES[0]);
    const r = await advanceAgent(onStation(ethics), { action: "time_up" }, { bank: [ethics], pack, chat: async () => prose("unused") });
    expect(r.say).toMatch(/^That's time\. The clock has run out on this station/);
  });

  it("says the candidate asked to stop", async () => {
    const r = await advanceAgent(onStation(ethics), { action: "answer", studentText: "Can we stop the interview?" }, { bank: [ethics], pack: medicinePack, chat: async () => finish });
    expect(r.done).toBe(true);
    expect(r.state.endReason).toBe("candidate");
    expect(r.say).toMatch(/^No problem, we'll stop there\. The interview is now finished\./);
  });

  it("says every station is done when the last one is completed", async () => {
    const r = await advanceAgent(
      onStation(ethics, { currentStudentTurns: ["First answer.", "Second answer.", "Third answer."] }),
      { action: "answer", studentText: "That's everything I would do." },
      { bank: [ethics], pack: medicinePack, chat: async () => finish },
    );
    expect(r.done).toBe(true);
    expect(r.state.endReason).toBe("completed");
    expect(r.say).toMatch(/^That completes the last station, so the interview is now finished\./);
  });
});

describe("Whether anything was answered (credits are returned until it is)", () => {
  const base = { evidence: [], currentStudentTurns: [] } as Pick<AgentState, "evidence" | "currentStudentTurns">;
  it("counts recorded answers and deliberate skips, not silence or the clock", () => {
    expect(interviewWasAnswered(null)).toBe(false);
    expect(interviewWasAnswered(base)).toBe(false);
    expect(interviewWasAnswered({ ...base, currentStudentTurns: ["  "] })).toBe(false);
    expect(interviewWasAnswered({ ...base, currentStudentTurns: ["My answer."] })).toBe(true);
    const evidence = (e: Record<string, unknown>) => ({ ...base, evidence: [e] }) as unknown as Pick<AgentState, "evidence" | "currentStudentTurns">;
    expect(interviewWasAnswered(evidence({ studentAnswer: "", skipped: false, completionReason: "time_up" }))).toBe(false);
    expect(interviewWasAnswered(evidence({ studentAnswer: "", skipped: true }))).toBe(true);
    expect(interviewWasAnswered(evidence({ studentAnswer: "Benefits and risks.", skipped: false }))).toBe(true);
  });
});
