import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { BrainResponse } from "@/interview/engine/types";

const mocks = vi.hoisted(() => ({
  brain: vi.fn(),
  talk: vi.fn(async () => {}),
  stop: vi.fn(async () => {}),
  start: vi.fn(async () => "session-one"),
  resume: vi.fn((_id: string, reference: string) => reference),
  token: vi.fn(async () => ({
    data: { sessionToken: "mock-token" },
    error: null,
  })),
  stream: vi.fn(async () => {}),
  end: vi.fn(async () => {}),
  logEvent: vi.fn(async () => {}),
  listeners: new Map<string, (...args: any[]) => void>(),
  create: vi.fn(),
  mute: vi.fn(),
  unmute: vi.fn(),
  // Whether Clara is speaking, as the voice tracker would report it from her audio.
  claraSpeaking: false,
}));
// Clara's real audio level is not available here, so the tests decide when she is speaking.
vi.mock("@/lib/claraVoice", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/claraVoice")>();
  class TestVoice {
    spoke() {}
    level() {}
    detach() {}
    isSpeaking() { return mocks.claraSpeaking; }
    finishedAt() { return 0; }
    waitBeforeNextLine() { return mocks.claraSpeaking ? 250 : 0; }
  }
  return { ...real, ClaraVoice: TestVoice };
});
vi.mock("@/api/interviewBrain", () => ({ brainTurn: mocks.brain }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { refreshSession: vi.fn(async () => ({ error: null })) } } }));
vi.mock("@/lib/invokeEdgeFunction", () => ({
  invokeEdgeFunction: mocks.token,
}));
vi.mock("@anam-ai/js-sdk", () => ({
  createClient: () => {
    mocks.create();
    return {
      talk: mocks.talk,
      stopStreaming: mocks.stop,
      addListener: (name: string, callback: (...args: any[]) => void) =>
        mocks.listeners.set(name, callback),
      streamToVideoElement: mocks.stream,
      muteInputAudio: mocks.mute,
      unmuteInputAudio: mocks.unmute,
    };
  },
}));
vi.mock("@anam-ai/js-sdk/dist/module/types", () => ({
  AnamEvent: {
    MESSAGE_HISTORY_UPDATED: "history",
    SESSION_READY: "ready",
    CONNECTION_CLOSED: "closed",
    AUDIO_STREAM_STARTED: "audio",
    INPUT_AUDIO_STREAM_STARTED: "input",
  },
}));
vi.mock("../useInterviewSessionLogger", () => ({
  useInterviewSessionLogger: () => ({
    startSession: mocks.start,
    resumeSession: mocks.resume,
    current: () => ({ id: "uuid", reference: "session-one" }),
    sessionId: "uuid",
    sessionReference: "session-one",
    logEvent: mocks.logEvent,
    logError: async () => {},
    endSession: mocks.end,
    updateActivity: async () => {},
  }),
}));
vi.mock("../useConnectionHealthCheck", () => ({
  useConnectionHealthCheck: () => ({
    connectionQuality: "good",
    startMonitoring: vi.fn(),
    stopMonitoring: vi.fn(),
  }),
}));
vi.mock("../use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/interview/debug/debugBus", () => ({ logDebug: vi.fn() }));
import { useInterviewSession } from "../useInterviewSession";
import { setPreviewFeature } from "@/lib/previewFeatures";
import type { InterviewType } from "@/config/interviewTypes";
const type: InterviewType = {
  id: "medicine-mmi",
  name: "test",
  description: "",
  category: "medicine",
  promptFile: "",
  duration: 70,
  scoringSystem: "0-5",
  scoringCriteria: [],
  difficultyLevel: 2,
  tags: [],
  icon: "",
  engineDriven: true,
};
let session: ReturnType<typeof useInterviewSession>;
let labRun: Parameters<typeof useInterviewSession>[2];
function Harness() {
  const video = useRef<HTMLVideoElement>(null);
  session = useInterviewSession(video, type, labRun);
  return <video id="interview-video" ref={video} />;
}
function response(index: number): BrainResponse {
  return {
    say: `Station ${index + 1}`,
    done: false,
    uiState: {
      mode: "mock",
      difficulty: 2,
      questionIndex: index,
      targetQuestions: 3,
      onQuestion: true,
      timingSeconds: { prep: 0, response: 2 },
    },
  };
}
describe("Live session control delivery", () => {
  let root: Root, node: HTMLDivElement;
  beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    mocks.brain.mockReset();
    mocks.talk.mockReset().mockResolvedValue(undefined);
    mocks.stop.mockReset().mockResolvedValue(undefined);
    mocks.stream.mockReset().mockResolvedValue(undefined);
    mocks.token
      .mockReset()
      .mockResolvedValue({ data: { sessionToken: "mock-token" }, error: null });
    mocks.end.mockClear();
    mocks.logEvent.mockReset().mockResolvedValue(undefined);
    mocks.create.mockClear();
    mocks.mute.mockClear();
    mocks.unmute.mockClear();
    mocks.claraSpeaking = false;
    mocks.listeners.clear();
    mocks.start.mockReset().mockResolvedValue("session-one");
    node = document.createElement("div");
    document.body.append(node);
    root = createRoot(node);
    act(() => root.render(<Harness />));
  });
  afterEach(() => {
    act(() => root.unmount());
    node.remove();
    vi.useRealTimers();
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
  });
  it("queues a timer bell behind an in-flight answer and delivers it once", async () => {
    let finishAnswer!: (r: BrainResponse) => void;
    mocks.brain
      .mockResolvedValueOnce(response(0))
      .mockImplementationOnce(
        () =>
          new Promise<BrainResponse>((resolve) => {
            finishAnswer = resolve;
          }),
      )
      .mockResolvedValueOnce(response(1));
    await act(async () => {
      await session.startInterview("user");
    });
    act(() => session.sendTypedMessage("My first answer."));
    await act(async () => {
      vi.advanceTimersByTime(650);
    });
    expect(mocks.brain).toHaveBeenCalledTimes(2);
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(mocks.brain).toHaveBeenCalledTimes(2);
    await act(async () => {
      finishAnswer(response(0));
    });
    expect(mocks.brain).toHaveBeenCalledTimes(3);
    expect(mocks.brain.mock.calls[2][0]).toMatchObject({
      action: "time_up",
      expectedQuestionIndex: 0,
    });
    expect(session.brainUiState?.questionIndex).toBe(1);
  });
  it("preview thinking pause waits about three seconds and can be sent early", async () => {
    setPreviewFeature("thinking-pause", true);
    try {
      const station = { ...response(0), uiState: { ...response(0).uiState, timingSeconds: { prep: 0, response: 300 } } };
      mocks.brain.mockResolvedValueOnce(station).mockResolvedValue(station);
      await act(async () => {
        await session.startInterview("user");
      });
      act(() => session.sendTypedMessage("First part of my answer."));
      await act(async () => {
        vi.advanceTimersByTime(650);
      });
      expect(mocks.brain).toHaveBeenCalledTimes(1);
      expect(session.awaitingSend).toBe(true);
      act(() => session.sendTypedMessage("and the second part."));
      await act(async () => {
        vi.advanceTimersByTime(2900);
      });
      expect(mocks.brain).toHaveBeenCalledTimes(1);
      await act(async () => {
        session.sendNow();
      });
      expect(mocks.brain).toHaveBeenCalledTimes(2);
      expect(mocks.brain.mock.calls[1][0].studentText).toBe("First part of my answer. and the second part.");
      expect(session.awaitingSend).toBe(false);
    } finally {
      setPreviewFeature("thinking-pause", null);
    }
  });
  it("preview silent reading holds answers until reading time ends", async () => {
    const reading = { ...response(0), uiState: { ...response(0).uiState, timingSeconds: { prep: 60, response: 300 } } };
    mocks.brain.mockResolvedValueOnce(reading).mockResolvedValue(reading);
    await act(async () => {
      await session.startInterview("user");
    });
    expect(session.stationTimer?.phase).toBe("prep");
    setPreviewFeature("silent-reading", true);
    try {
      act(() => session.sendTypedMessage("Talking during reading time."));
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(mocks.brain).toHaveBeenCalledTimes(1);
      expect(session.stationTimer?.phase).toBe("prep");
      act(() => session.sendTypedMessage("Could you repeat the scenario please?"));
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(mocks.brain).toHaveBeenCalledTimes(2);
    } finally {
      setPreviewFeature("silent-reading", null);
    }
    act(() => session.sendTypedMessage("Answering with the preview off."));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(mocks.brain).toHaveBeenCalledTimes(3);
  });
  it("asks the actor to begin once a roleplay's reading time ends", async () => {
    const pending = { ...response(0), uiState: { ...response(0).uiState, roleplayPending: true, timingSeconds: { prep: 1, response: 300 } } };
    mocks.brain.mockResolvedValueOnce(pending).mockResolvedValue({ ...pending, say: "Actor line", uiState: { ...pending.uiState, roleplayPending: false } });
    await act(async () => {
      await session.startInterview("user");
    });
    expect(session.stationTimer?.phase).toBe("prep");
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    const begins = mocks.brain.mock.calls.filter(([body]) => body.action === "begin_roleplay");
    expect(begins).toHaveLength(1);
    expect(begins[0][0].expectedQuestionIndex).toBe(0);
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(mocks.brain.mock.calls.filter(([body]) => body.action === "begin_roleplay")).toHaveLength(1);
  });
  it("invites the answer once a brief read first reaches the end of its reading time", async () => {
    const pending = { ...response(0), uiState: { ...response(0).uiState, briefPending: true, timingSeconds: { prep: 1, response: 300 } } };
    mocks.brain.mockResolvedValueOnce(pending).mockResolvedValue({ ...pending, say: "Over to you.", uiState: { ...pending.uiState, briefPending: false } });
    await act(async () => {
      await session.startInterview("user", { mode: "mock", briefDelivery: "read" });
    });
    expect(mocks.brain.mock.calls[0][0]).toMatchObject({ action: "start", briefDelivery: "read" });
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    const begins = mocks.brain.mock.calls.filter(([body]) => body.action === "begin_station");
    expect(begins).toHaveLength(1);
    expect(begins[0][0].expectedQuestionIndex).toBe(0);
    expect(mocks.brain.mock.calls.filter(([body]) => body.action === "begin_roleplay")).toHaveLength(0);
  });
  it("sends the seconds left on the answer clock with each answer", async () => {
    const timed = { ...response(0), uiState: { ...response(0).uiState, timingSeconds: { prep: 0, response: 300 } } };
    mocks.brain.mockResolvedValue(timed);
    await act(async () => {
      await session.startInterview("user");
    });
    await act(async () => { vi.advanceTimersByTime(20_000); });
    act(() => session.sendTypedMessage("An answer."));
    await act(async () => { vi.advanceTimersByTime(650); });
    const sent = mocks.brain.mock.calls.find(([body]) => body.action === "answer")![0];
    expect(sent.stationSecondsLeft).toBeGreaterThan(270);
    expect(sent.stationSecondsLeft).toBeLessThanOrEqual(280);
  });
  it("sends lab settings only when a lab run starts", async () => {
    mocks.brain.mockResolvedValue(response(0));
    labRun = { version: "2026-10-12", draftId: "11111111-1111-4111-8111-111111111111", previews: ["hidden-station-themes"] };
    try {
      act(() => root.render(<Harness />));
      await act(async () => {
        await session.startInterview("user");
      });
      expect(mocks.brain.mock.calls[0][0]).toMatchObject({
        action: "start",
        lab: { version: "2026-10-12", draftId: "11111111-1111-4111-8111-111111111111" },
        preview: ["hidden-station-themes"],
      });
      act(() => session.sendTypedMessage("An answer."));
      await act(async () => { vi.advanceTimersByTime(650); });
      expect(mocks.brain.mock.calls[1][0].lab).toBeUndefined();
    } finally {
      labRun = undefined;
    }
  });
  it("discards the queued bell when the answer already advances the station", async () => {
    let finishAnswer!: (r: BrainResponse) => void;
    mocks.brain.mockResolvedValueOnce(response(0)).mockImplementationOnce(
      () =>
        new Promise<BrainResponse>((resolve) => {
          finishAnswer = resolve;
        }),
    );
    await act(async () => {
      await session.startInterview("user");
    });
    act(() => session.sendTypedMessage("A complete answer."));
    await act(async () => {
      vi.advanceTimersByTime(2650);
    });
    await act(async () => {
      finishAnswer(response(1));
    });
    expect(mocks.brain).toHaveBeenCalledTimes(2);
    expect(session.brainUiState?.questionIndex).toBe(1);
  });
  it("ignores a late model response after the session has stopped", async () => {
    let finishAnswer!: (r: BrainResponse) => void;
    mocks.brain.mockResolvedValueOnce(response(0)).mockImplementationOnce(
      () =>
        new Promise<BrainResponse>((resolve) => {
          finishAnswer = resolve;
        }),
    );
    await act(async () => {
      await session.startInterview("user");
    });
    act(() => session.sendTypedMessage("Preserve this answer."));
    await act(async () => {
      vi.advanceTimersByTime(650);
    });
    let transcript: string | null = null;
    await act(async () => {
      transcript = await session.stopInterview();
    });
    expect(transcript).toContain("Preserve this answer.");
    const spoken = mocks.talk.mock.calls.length;
    await act(async () => {
      finishAnswer(response(1));
    });
    expect(mocks.talk).toHaveBeenCalledTimes(spoken);
    expect(session.brainUiState).toBeNull();
    expect(session.isStreaming).toBe(false);
  });
  it("retries the same turn identifier without merging in a different answer", async () => {
    mocks.brain
      .mockResolvedValueOnce(response(0))
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(response(0));
    await act(async () => {
      await session.startInterview("user");
    });
    act(() => session.sendTypedMessage("Keep this exact answer."));
    await act(async () => {
      vi.advanceTimersByTime(650);
    });
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });
    const first = mocks.brain.mock.calls[1][0],
      retry = mocks.brain.mock.calls[2][0];
    expect(retry.turnId).toBe(first.turnId);
    expect(retry.studentText).toBe(first.studentText);
    expect(retry.expectedQuestionIndex).toBe(0);
  });
  it("retries a failed timer delivery with the same identifier", async () => {
    mocks.brain
      .mockResolvedValueOnce(response(0))
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(response(1));
    await act(async () => {
      await session.startInterview("user");
    });
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });
    const first = mocks.brain.mock.calls[1][0],
      retry = mocks.brain.mock.calls[2][0];
    expect(first.action).toBe("time_up");
    expect(retry.turnId).toBe(first.turnId);
    expect(session.brainUiState?.questionIndex).toBe(1);
  });
  it("keeps an answer entered while the opening greeting is still loading", async () => {
    let finish!: (r: BrainResponse) => void;
    mocks.brain
      .mockImplementationOnce(
        () =>
          new Promise<BrainResponse>((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValueOnce(response(0));
    await act(async () => {
      await session.startInterview("user");
    });
    act(() =>
      session.sendTypedMessage("I want to test a scientific explanation."),
    );
    await act(async () => {
      finish({
        ...response(0),
        uiState: { ...response(0).uiState, onQuestion: false },
      });
    });
    await act(async () => {
      vi.advanceTimersByTime(650);
    });
    expect(mocks.brain).toHaveBeenCalledTimes(2);
    expect(mocks.brain.mock.calls[1][0].studentText).toBe(
      "I want to test a scientific explanation.",
    );
  });
  it("does not open a late avatar connection after stopping during token creation", async () => {
    let finish!: (r: any) => void;
    mocks.token.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    let connecting!: Promise<void>;
    await act(async () => {
      connecting = session.startInterview("user");
    });
    await act(async () => {
      await session.stopInterview();
    });
    await act(async () => {
      finish({ data: { sessionToken: "late" }, error: null });
      await connecting;
    });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(session.isStreaming).toBe(false);
  });
  it("cleans up a rejected stream and closes the database session", async () => {
    mocks.stream.mockRejectedValueOnce(new Error("Microphone denied"));
    await act(async () => {
      await session.startInterview("user");
    });
    expect(mocks.stop).toHaveBeenCalled();
    expect(mocks.end).toHaveBeenCalledWith("error");
    expect(session.sessionStatus).toBe("error");
    expect(session.isStreaming).toBe(false);
  });
  it("keeps a dropped interview open to rejoin, and still preserves the transcript", async () => {
    mocks.brain.mockResolvedValueOnce(response(0));
    await act(async () => {
      await session.startInterview("user");
    });
    act(() => session.sendTypedMessage("My reasoning is worth keeping."));
    await act(async () => {
      mocks.listeners.get("closed")?.("network");
    });
    expect(session.isStreaming).toBe(false);
    expect(session.error).toContain("rejoin");
    expect(session.rejoinable).toEqual({ id: "uuid", reference: "session-one" });
    expect(mocks.end).not.toHaveBeenCalled();
    let transcript: string | null = null;
    await act(async () => {
      transcript = await session.stopInterview();
    });
    expect(transcript).toContain("My reasoning is worth keeping.");
    expect(session.rejoinable).toBeNull();
  });
  it("rejoins the same session after a drop and shows the conversation so far", async () => {
    mocks.brain.mockResolvedValueOnce(response(0));
    await act(async () => {
      await session.startInterview("user");
    });
    await act(async () => {
      mocks.listeners.get("closed")?.("network");
    });
    mocks.brain.mockResolvedValueOnce({
      ...response(1), say: "Welcome back. Station 2", resumed: true,
      transcript: [{ role: "assistant", content: "Station 1" }, { role: "user", content: "My answer" }],
    });
    await act(async () => {
      await session.rejoin("user");
    });
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(mocks.resume).toHaveBeenCalledWith("uuid", "session-one");
    expect(mocks.brain).toHaveBeenLastCalledWith(expect.objectContaining({ action: "start", resume: true, sessionId: "session-one" }));
    expect(session.chatHistory.map((m) => m.content)).toEqual(["Station 1", "My answer", "Welcome back. Station 2"]);
    expect(session.rejoinable).toBeNull();
    expect(session.isStreaming).toBe(true);
  });
  it("resumes a session left open by a refresh without creating a new one", async () => {
    mocks.brain.mockResolvedValueOnce({ ...response(2), say: "Welcome back.", resumed: true, transcript: [] });
    await act(async () => {
      await session.startInterview("user", { mode: "mock", resume: { id: "uuid-2", reference: "REF2" } });
    });
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.resume).toHaveBeenCalledWith("uuid-2", "REF2");
    expect(mocks.token).toHaveBeenCalledWith("get-anam-session-token", expect.objectContaining({ body: expect.objectContaining({ sessionReference: "REF2" }) }));
    expect(mocks.brain).toHaveBeenCalledWith(expect.objectContaining({ action: "start", resume: true }));
    // A rejoined interview is past its first 15 seconds, so no refund clock starts.
    expect(session.claraStartedAt).toBeNull();
  });
  it("starts the 15-second refund clock with Clara's first line in a new interview", async () => {
    mocks.brain.mockResolvedValue(response(0));
    expect(session.claraStartedAt).toBeNull();
    const before = Date.now();
    await act(async () => {
      await session.startInterview("user");
    });
    expect(session.claraStartedAt).toBeGreaterThanOrEqual(before);
    const first = session.claraStartedAt;
    act(() => session.sendTypedMessage("An answer."));
    await act(async () => { vi.advanceTimersByTime(2000); });
    expect(session.claraStartedAt).toBe(first);
  });
  it("repeats a reply without advancing or duplicating the transcript", async () => {
    mocks.brain.mockResolvedValueOnce(response(0));
    await act(async () => {
      await session.startInterview("user");
    });
    const messages = session.chatHistory.length;
    await act(async () => {
      await session.repeatLastResponse();
    });
    expect(mocks.brain).toHaveBeenCalledTimes(1);
    expect(mocks.talk).toHaveBeenCalledTimes(2);
    expect(session.chatHistory).toHaveLength(messages);
  });
  it("times out a stalled connection and closes a stream that resolves late", async () => {
    let resolveStream!: () => void;
    mocks.stream.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveStream = resolve;
        }),
    );
    let connecting!: Promise<void>;
    await act(async () => {
      connecting = session.startInterview("user");
    });
    await act(async () => {
      vi.advanceTimersByTime(45000);
      await connecting;
    });
    expect(session.error).toContain("Connection timed out");
    expect(mocks.stop).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveStream();
    });
    expect(mocks.stop).toHaveBeenCalledTimes(2);
    expect(session.isStreaming).toBe(false);
    expect(mocks.brain).not.toHaveBeenCalled();
  });
  it("coalesces repeated starts into one saved session and avatar connection", async () => {
    let resolveToken!: (result: any) => void;
    mocks.token.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveToken = resolve;
        }),
    );
    mocks.brain.mockResolvedValueOnce(response(0));
    let first!: Promise<void>;
    await act(async () => {
      first = session.startInterview("user");
    });
    await act(async () => {
      await session.startInterview("user");
    });
    await act(async () => {
      resolveToken({ data: { sessionToken: "token" }, error: null });
      await first;
    });
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });
  it("closes the microphone and returns the transcript even if diagnostic writes stall", async () => {
    mocks.brain.mockResolvedValueOnce(response(0));
    await act(async () => {
      await session.startInterview("user");
    });
    act(() =>
      session.sendTypedMessage("Keep my work when logging is unavailable."),
    );
    mocks.logEvent.mockImplementation(() => new Promise<void>(() => {}));
    let transcript: string | null = null;
    await act(async () => {
      transcript = await session.stopInterview();
    });
    expect(mocks.stop).toHaveBeenCalledTimes(1);
    expect(transcript).toContain("Keep my work when logging is unavailable.");
    expect(session.isStreaming).toBe(false);
  });
  // Speech as the avatar service reports it: the full history, with the newest user message.
  let said = 0;
  const hear = (text: string) => {
    said += 1;
    mocks.listeners.get("history")?.([{ id: `u${said}`, role: "user", content: text }]);
  };
  const timed = () => ({ ...response(0), uiState: { ...response(0).uiState, timingSeconds: { prep: 0, response: 300 } } });
  const answers = () => mocks.brain.mock.calls.filter(([body]) => body.action === "answer").map(([body]) => body.studentText);

  it("keeps the microphone closed while Clara gives her opening line, then opens it", async () => {
    mocks.brain.mockResolvedValue(timed());
    await act(async () => {
      await session.startInterview("user");
    });
    expect(session.micHold).toBe(true);
    expect(mocks.mute).toHaveBeenCalled();
    expect(mocks.unmute).not.toHaveBeenCalled();
    // Noise or an early hello during the opening is not an answer.
    act(() => hear("Hello? Hello, can you hear me?"));
    await act(async () => { vi.advanceTimersByTime(1500); });
    expect(answers()).toEqual([]);
    expect(session.micHold).toBe(true);
    // At least two seconds in and Clara has finished: the microphone opens by itself.
    await act(async () => { vi.advanceTimersByTime(700); });
    expect(session.micHold).toBe(false);
    expect(mocks.unmute).toHaveBeenCalled();
    act(() => hear("I would start by speaking to the patient."));
    await act(async () => { vi.advanceTimersByTime(650); });
    expect(answers()).toEqual(["I would start by speaking to the patient."]);
  });

  it("stays closed while Clara is still speaking her opening line, and remembers a mute chosen meanwhile", async () => {
    mocks.brain.mockResolvedValue(timed());
    await act(async () => {
      await session.startInterview("user");
    });
    // Her opening line is playing.
    mocks.claraSpeaking = true;
    act(() => session.setMicMuted(true, "user"));
    await act(async () => { vi.advanceTimersByTime(5000); });
    expect(session.micHold).toBe(true);
    mocks.claraSpeaking = false;
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(session.micHold).toBe(false);
    // The candidate muted during the opening, so the microphone stays off.
    expect(mocks.unmute).not.toHaveBeenCalled();
  });

  it("holds an answer until Clara has finished, and ignores an 'okay' said over her", async () => {
    mocks.brain.mockResolvedValue(timed());
    await act(async () => {
      await session.startInterview("user");
    });
    await act(async () => { vi.advanceTimersByTime(2200); });
    mocks.claraSpeaking = true;
    act(() => hear("Okay."));
    await act(async () => { vi.advanceTimersByTime(1500); });
    expect(answers()).toEqual([]);
    mocks.claraSpeaking = false;
    await act(async () => { vi.advanceTimersByTime(500); });
    expect(answers()).toEqual([]);
    // A real question said over her is kept and sent once she has finished.
    mocks.claraSpeaking = true;
    act(() => hear("Sorry, could you repeat the question?"));
    await act(async () => { vi.advanceTimersByTime(1500); });
    expect(answers()).toEqual([]);
    mocks.claraSpeaking = false;
    await act(async () => { vi.advanceTimersByTime(500); });
    expect(answers()).toEqual(["Sorry, could you repeat the question?"]);
  });

  it("never starts Clara's next line while her last one is still playing", async () => {
    mocks.brain.mockResolvedValueOnce(timed()).mockResolvedValueOnce({ ...timed(), say: "Thank you. What would you do next?" });
    await act(async () => {
      await session.startInterview("user");
    });
    await act(async () => { vi.advanceTimersByTime(2200); });
    expect(mocks.talk).toHaveBeenCalledTimes(1);
    mocks.claraSpeaking = true;
    act(() => session.sendTypedMessage("I would check the notes first."));
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(answers()).toEqual(["I would check the notes first."]);
    expect(mocks.talk).toHaveBeenCalledTimes(1);
    mocks.claraSpeaking = false;
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(mocks.talk).toHaveBeenCalledTimes(2);
    expect((mocks.talk.mock.calls[1] as unknown[])[0]).toBe("Thank you. What would you do next?");
  });

  it("waits longer when an answer sounds unfinished, so a breath does not split it", async () => {
    mocks.brain.mockResolvedValue(timed());
    await act(async () => {
      await session.startInterview("user");
    });
    await act(async () => { vi.advanceTimersByTime(2200); });
    act(() => hear("I think the most important thing is"));
    await act(async () => { vi.advanceTimersByTime(1200); });
    expect(answers()).toEqual([]);
    act(() => hear("keeping the patient safe."));
    await act(async () => { vi.advanceTimersByTime(650); });
    expect(answers()).toEqual(["I think the most important thing is keeping the patient safe."]);
  });

  it("ignores speech that arrives while the candidate has muted, but not typed answers", async () => {
    mocks.brain.mockResolvedValue(timed());
    await act(async () => {
      await session.startInterview("user");
    });
    await act(async () => { vi.advanceTimersByTime(2200); });
    act(() => session.setMicMuted(true, "user"));
    expect(mocks.logEvent).toHaveBeenCalledWith("mic_muted", expect.any(String));
    await act(async () => { vi.advanceTimersByTime(2000); });
    act(() => hear("Someone talking in the background."));
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(answers()).toEqual([]);
    expect(mocks.logEvent).toHaveBeenCalledWith("speech_while_muted", expect.any(String), "warn", expect.any(Object));
    act(() => session.sendTypedMessage("A typed answer."));
    await act(async () => { vi.advanceTimersByTime(650); });
    expect(answers()).toEqual(["A typed answer."]);
    // Push to talk mutes between holds, which is not the candidate switching off.
    act(() => session.setMicMuted(true, "push_to_talk"));
    act(() => hear("My spoken answer."));
    await act(async () => { vi.advanceTimersByTime(650); });
    expect(answers()).toEqual(["A typed answer.", "My spoken answer."]);
  });

  it("reports why the interview ended and whether anything was answered", async () => {
    mocks.brain
      .mockResolvedValueOnce({ ...timed(), uiState: { ...timed().uiState, answered: false } })
      .mockResolvedValueOnce({ ...timed(), done: true, say: "That's time.", uiState: { ...timed().uiState, endReason: "time_up", answered: true } });
    expect(session.answered).toBe(false);
    await act(async () => {
      await session.startInterview("user");
    });
    expect(session.endReason).toBeNull();
    expect(session.answered).toBe(false);
    act(() => session.sendTypedMessage("My answer."));
    await act(async () => { vi.advanceTimersByTime(650); });
    expect(session.interviewComplete).toBe(true);
    expect(session.endReason).toBe("time_up");
    expect(session.answered).toBe(true);
  });

  it("treats an interview server that does not report answers as answered, so feedback is never skipped", async () => {
    mocks.brain.mockResolvedValue(timed());
    await act(async () => {
      await session.startInterview("user");
    });
    expect(session.answered).toBe(true);
  });

  it("does not consume a provider session when saving the interview fails", async () => {
    mocks.start.mockRejectedValueOnce(
      new Error("Your interview could not be saved."),
    );
    await act(async () => {
      await session.startInterview("user");
    });
    expect(mocks.token).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(session.error).toContain("could not be saved");
  });
});
