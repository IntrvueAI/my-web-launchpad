import { useState, useCallback, useRef, useEffect } from 'react';
import { createClient, type AnamClient } from '@anam-ai/js-sdk';
import { AnamEvent } from "@anam-ai/js-sdk/dist/module/types";
import { InterviewType } from '@/config/interviewTypes';
import { useInterviewSessionLogger } from './useInterviewSessionLogger';
import { useConnectionHealthCheck } from './useConnectionHealthCheck';
import { useDeepgramMic } from './useDeepgramMic';
import { useToast } from './use-toast';
import { brainTurn } from '@/api/interviewBrain';
import type { BrainResponse, Mode } from '@/interview/engine/types';
import { logDebug } from '@/interview/debug/debugBus';
import { invokeEdgeFunction } from '@/lib/invokeEdgeFunction';
import { logAppEvent } from '@/lib/appLogger';
import { StationControlQueue } from '@/interview/engine/controlQueue';
import { ClaraVoice, OPENING_HOLD_MAX_MS, OPENING_HOLD_MIN_MS } from '@/lib/claraVoice';

type SessionStatus = 'idle' | 'connecting' | 'connected' | 'streaming' | 'error';

// Coalesce window is longer than V1's (650ms): Deepgram's own turn-end already absorbs most
// natural thinking pauses (that's its job), so this only needs to catch a genuinely separate
// follow-on burst arriving right after a turn was already closed out.
const COALESCE_MS = 400;

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp?: Date;
}

export interface StartOptions {
  mode?: Mode;
  topic?: string;
}

interface UseInterviewSessionV2Return {
  /** The microphone is closed while Clara gives her opening line. */
  micHold: boolean;
  isConnected: boolean;
  isStreaming: boolean;
  error: string | null;
  sessionStatus: SessionStatus;
  chatHistory: ChatMessage[];
  liveCaption: string;
  sessionReference: string | null;
  /** The real interview_sessions.id (UUID) — for tagging app_logs rows from outside the hook. */
  sessionId: string | null;
  connectionHealth: 'good' | 'poor' | 'offline';
  startInterview: (userId: string, opts?: StartOptions) => Promise<void>;
  stopInterview: () => Promise<string | null>;
  setMicMuted: (muted: boolean) => void;
  /** While true, Deepgram's own turn-end (VAD) is ignored — only flushPushToTalkTurn() submits. */
  setPushToTalkMode: (active: boolean) => void;
  /** Called on push-to-talk release: asks Deepgram to finalize any trailing audio, briefly waits
   *  for it, then submits whatever's been said as ONE turn. Resolves once the turn has been read
   *  out of the buffer, so callers can safely mute the mic only after this settles. */
  flushPushToTalkTurn: () => Promise<void>;
  sendTypedMessage: (text: string) => void;
  skipQuestion: () => Promise<void>;
  switchTopic: (topic: string) => Promise<void>;
  brainUiState: BrainResponse['uiState'] | null;
  interviewComplete: boolean;
}

/**
 * 11-plus-v2: same engine-driven brain loop as useInterviewSession, but STT + turn-detection come
 * from Deepgram (useDeepgramMic) instead of Anam's own listening — Anam's input audio is disabled
 * entirely (`disableInputAudio: true`), so it never processes the mic itself. Anam is used purely
 * for avatar rendering + TTS here: we tell it what to say (`client.talk()`) and, for its own
 * internal bookkeeping, what the student said (`client.sendUserMessage()`) — but WE decide when a
 * student turn is complete (Deepgram's turn-end signal), not Anam's endOfSpeechSensitivity.
 */
export const useInterviewSessionV2 = (
  videoRef: React.RefObject<HTMLVideoElement>,
  interviewType: InterviewType
): UseInterviewSessionV2Return => {
  const [isConnected, setIsConnected] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionStatus, setSessionStatus] = useState<SessionStatus>('idle');
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [liveCaption, setLiveCaption] = useState('');
  const [brainUiState, setBrainUiState] = useState<BrainResponse['uiState'] | null>(null);
  const [interviewComplete, setInterviewComplete] = useState(false);

  const clientRef = useRef<AnamClient | null>(null);
  const generationRef = useRef(0);
  const startingRef = useRef(false);
  const lastMessageTimeRef = useRef<number>(Date.now());

  const sessionRefRef = useRef<string | null>(null);
  const startOptsRef = useRef<StartOptions>({});
  const transcriptRef = useRef<string[]>([]);
  const brainBusyRef = useRef<boolean>(false);
  const uiStateRef = useRef<BrainResponse['uiState'] | null>(null);
  const controlsRef = useRef(new StationControlQueue());
  const answerRetriesRef = useRef(0);
  type TurnAction = 'start' | 'answer' | 'skip' | 'switch_topic';
  type TurnPayload = { studentText?: string; mode?: Mode; topic?: string; turnId?: string; expectedQuestionIndex?: number };
  const retryTurnRef = useRef<{ action: TurnAction; payload: TurnPayload } | null>(null);
  const turnRef = useRef<(action: TurnAction, payload?: TurnPayload) => Promise<void>>(async () => {});
  const startedRef = useRef<boolean>(false);
  const pendingStudentRef = useRef<string[]>([]);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushRef = useRef<() => void>(() => {});
  // Accumulates finalized Deepgram segments for the CURRENT (not-yet-ended) turn.
  const utteranceBufferRef = useRef<string>('');
  // While held, Deepgram's own turn-end (VAD-based, tuned for continuous listening) is ignored —
  // a mid-answer thinking pause was getting mistaken for the end of the turn, splitting one held
  // answer into two separate messages to Clara. The button itself is the turn boundary instead;
  // see flushPushToTalkTurn, called only on release.
  const pushToTalkModeRef = useRef(false);
  const peerAudioRef = useRef<{ ctx: AudioContext; raf: number } | null>(null);
  // Resolves the in-flight flushPushToTalkTurn()'s wait for Deepgram's finalize ack — see onFinalizeAck below.
  const finalizeAckRef = useRef<(() => void) | null>(null);
  // Opening hold, as in every interview: nothing heard before Clara has finished her opening line
  // (and at least two seconds have passed) counts as an answer. See lib/claraVoice.ts.
  const voiceRef = useRef(new ClaraVoice());
  const openingHoldRef = useRef(false);
  const openingLineAtRef = useRef<number | null>(null);
  const holdLoopRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [micHold, setMicHold] = useState(false);
  const endOpeningHold = useCallback(() => {
    if (holdLoopRef.current) { clearInterval(holdLoopRef.current); holdLoopRef.current = null; }
    openingHoldRef.current = false;
    setMicHold(false);
  }, []);
  const beginOpeningHold = useCallback(() => {
    voiceRef.current = new ClaraVoice();
    openingHoldRef.current = true;
    openingLineAtRef.current = null;
    setMicHold(true);
    const startedAt = Date.now();
    if (holdLoopRef.current) clearInterval(holdLoopRef.current);
    holdLoopRef.current = setInterval(() => {
      const now = Date.now();
      const opened = openingLineAtRef.current;
      if (now - startedAt > OPENING_HOLD_MAX_MS || (opened !== null && now - opened >= OPENING_HOLD_MIN_MS && !voiceRef.current.isSpeaking(now))) endOpeningHold();
    }, 150);
  }, [endOpeningHold]);

  const sessionLogger = useInterviewSessionLogger();
  const { toast } = useToast();
  const connectionHealth = useConnectionHealthCheck(15000);
  const deepgramMic = useDeepgramMic();

  const pushTranscript = useCallback((role: 'user' | 'assistant', content: string) => {
    if (!content?.trim()) return;
    transcriptRef.current.push(`${role === 'user' ? 'Student' : 'Interviewer'}: ${content.trim()}`);
    setChatHistory((prev) => [...prev, { role, content: content.trim(), timestamp: new Date() }]);
  }, []);

  const speak = useCallback(async (say: string) => {
    const client = clientRef.current;
    const speakingSession = sessionRefRef.current;
    if (!client || !say?.trim()) return;
    logDebug({ source: 'anam', kind: 'request', label: 'client.talk()', detail: say });
    voiceRef.current.spoke(say, Date.now());
    if (openingHoldRef.current && openingLineAtRef.current === null) openingLineAtRef.current = Date.now();
    try {
      await client.talk(say);
    } catch (err) {
      console.error('Failed to talk:', err);
      logDebug({ source: 'anam', kind: 'error', label: 'client.talk() failed', detail: (err as Error)?.message || String(err) });
    }
    if (speakingSession === sessionRefRef.current && client === clientRef.current) pushTranscript('assistant', say);
  }, [pushTranscript]);

  const runBrainTurn = useCallback(async (
    action: TurnAction,
    payload: TurnPayload = {},
  ) => {
    const sessionId = sessionRefRef.current;
    if (!sessionId) return;
    payload = { ...payload, turnId: payload.turnId ?? crypto.randomUUID() };
    const isControl = action === 'skip' || action === 'switch_topic';
    if (action !== 'start') payload.expectedQuestionIndex ??= uiStateRef.current?.questionIndex;
    if (isControl && pendingStudentRef.current.length) {
      payload.studentText = [payload.studentText, ...pendingStudentRef.current].filter(Boolean).join(' ');
      pendingStudentRef.current = [];
    }
    if (brainBusyRef.current) {
      if (isControl) controlsRef.current.enqueue({ action, stationIndex: payload.expectedQuestionIndex, topic: payload.topic, studentText: payload.studentText });
      return;
    }
    if (payload.expectedQuestionIndex !== undefined && payload.expectedQuestionIndex !== uiStateRef.current?.questionIndex) return;
    brainBusyRef.current = true;
    const requestBody = { sessionId, action, ...payload, interviewSessionId: sessionLogger.sessionId };
    logDebug({ source: 'brain', kind: 'request', label: `interview-brain: ${action}`, detail: requestBody });
    try {
      const res = await brainTurn(requestBody);
      if (sessionRefRef.current !== sessionId) return;
      logDebug({ source: 'brain', kind: 'response', label: `interview-brain: ${action} → "${res.say.slice(0, 60)}${res.say.length > 60 ? '…' : ''}"`, detail: res });
      const changedStation = uiStateRef.current !== null && uiStateRef.current.questionIndex !== res.uiState.questionIndex;
      uiStateRef.current = res.uiState;
      setBrainUiState(res.uiState);
      answerRetriesRef.current = 0;
      if (changedStation || res.done) pendingStudentRef.current = [];
      await speak(res.say);
      if (sessionRefRef.current !== sessionId) return;
      if (res.done) setInterviewComplete(true);
      lastMessageTimeRef.current = Date.now();
    } catch (err) {
      if (sessionRefRef.current !== sessionId) return;
      console.error('Brain turn failed:', err);
      logDebug({ source: 'brain', kind: 'error', label: `interview-brain: ${action} failed`, detail: (err as Error)?.message || String(err) });
      sessionLogger.logError(`Brain turn (${action}) failed: ${(err as Error)?.message || err}`)
        .catch(() => {});
      // Keep the same operation identity and payload. Merging a new answer into a retry
      // could score two different utterances twice if the first request had committed.
      if (answerRetriesRef.current < 2) {
        answerRetriesRef.current += 1;
        retryTurnRef.current = { action, payload };
      }
      toast({
        title: 'The reply was delayed',
        description: retryTurnRef.current ? 'Retrying your last action…' : 'Please try your last action again. Your answer remains in the transcript.',
      });
    } finally {
      if (sessionRefRef.current !== sessionId) return;
      brainBusyRef.current = false;
      if (retryTurnRef.current) {
        if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
        flushTimerRef.current = setTimeout(() => flushRef.current(), COALESCE_MS * (answerRetriesRef.current + 1));
        return;
      }
      const queued = controlsRef.current.take(uiStateRef.current?.questionIndex);
      if (queued && uiStateRef.current?.onQuestion) {
        void turnRef.current(queued.action as TurnAction, { topic: queued.topic, studentText: queued.studentText, expectedQuestionIndex: queued.stationIndex });
        return;
      }
      if (pendingStudentRef.current.length > 0 && !pushToTalkModeRef.current) {
        if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
        flushTimerRef.current = setTimeout(() => flushRef.current(), COALESCE_MS);
      }
    }
  }, [speak, sessionLogger, toast]);
  turnRef.current = runBrainTurn;

  const flushStudentBuffer = useCallback(() => {
    if (flushTimerRef.current) { clearTimeout(flushTimerRef.current); flushTimerRef.current = null; }
    if (brainBusyRef.current) return;
    if (retryTurnRef.current) {
      const retry = retryTurnRef.current;
      retryTurnRef.current = null;
      void runBrainTurn(retry.action, retry.payload);
      return;
    }
    const buffered = pendingStudentRef.current.join(' ').replace(/\s+/g, ' ').trim();
    if (!buffered) return;
    pendingStudentRef.current = [];
    runBrainTurn('answer', { studentText: buffered });
  }, [runBrainTurn]);

  useEffect(() => { flushRef.current = flushStudentBuffer; }, [flushStudentBuffer]);

  const getSessionToken = async (): Promise<string> => {
    try {
      const personaConfig: Record<string, unknown> = {
        name: `${interviewType.name} Assistant`,
        avatarId: "bb4f5306-ffdb-4437-a837-da6fdc23cbff",
        avatarModel: "cara-4",
        voiceId: "04965b9e-ff4c-4b54-a4dc-fba6e458c760",
        maxSessionLengthSeconds: interviewType.duration * 60,
        llmId: 'CUSTOMER_CLIENT_V1',
      };

      const { data, error } = await invokeEdgeFunction<{ sessionToken: string }>('get-anam-session-token', {
        body: { personaConfig, engineDriven: true, sessionReference: sessionRefRef.current },
        interviewSessionId: sessionLogger.sessionId ?? undefined,
      });

      if (error) throw new Error(`Edge function error: ${error.message}`);
      if (!data?.sessionToken) throw new Error('No session token received from server');
      return data.sessionToken;
    } catch (err) {
      console.error('Error getting session token:', err);
      if (err instanceof Error) throw new Error(`Unable to connect to interview service: ${err.message}`);
      throw new Error('Unable to connect to interview service. Please try again.');
    }
  };

  /** A real turn just ended (Deepgram's own endpointing/utterance-end decided so) — flush it. */
  const handleStudentTurn = useCallback((text: string, source: 'speech' | 'typed' = 'speech') => {
    if (!text?.trim() || !startedRef.current) return;
    if (source === 'speech' && openingHoldRef.current) {
      logDebug({ source: 'deepgram', kind: 'info', label: 'Ignored speech during the opening', detail: text });
      return;
    }
    pushTranscript('user', text);
    try { clientRef.current?.sendUserMessage(text); } catch { /* purely informational to Anam */ }
    pendingStudentRef.current.push(text.trim());
    if (brainBusyRef.current) return;
    if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
    flushTimerRef.current = setTimeout(() => flushRef.current(), COALESCE_MS);
  }, [pushTranscript]);

  /** Watches Clara's own output audio level (from the video element's stream) and gates the
   *  Deepgram mic while she's audibly speaking. Retries briefly if the stream isn't attached to
   *  the video element yet (streamToVideoElement's promise resolving doesn't strictly guarantee
   *  srcObject is already populated by the time we check). */
  const startPeerAudioWatch = useCallback((attempt = 0) => {
    const stream = videoRef.current?.srcObject as MediaStream | null;
    if (!stream || stream.getAudioTracks().length === 0) {
      if (attempt < 8) setTimeout(() => startPeerAudioWatch(attempt + 1), 250);
      return;
    }

    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);

    // Empirical thresholds, not measured against real hardware — may need tuning after live testing.
    const LOUD_RMS = 6;
    const QUIET_HOLD_MS = 350; // small tail so reverb/echo right as she stops doesn't leak through

    let speaking = false;
    let quietSince = 0;
    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let sumSquares = 0;
      for (let i = 0; i < data.length; i++) {
        const v = data[i] - 128;
        sumSquares += v * v;
      }
      const rms = Math.sqrt(sumSquares / data.length);
      voiceRef.current.level(rms > LOUD_RMS, Date.now());
      if (rms > LOUD_RMS) {
        quietSince = 0;
        if (!speaking) { speaking = true; deepgramMic.setPeerActive(true); }
      } else if (speaking) {
        if (!quietSince) quietSince = performance.now();
        else if (performance.now() - quietSince > QUIET_HOLD_MS) {
          speaking = false;
          deepgramMic.setPeerActive(false);
        }
      }
      if (peerAudioRef.current) peerAudioRef.current.raf = requestAnimationFrame(tick);
    };
    peerAudioRef.current = { ctx, raf: requestAnimationFrame(tick) };
  }, [videoRef, deepgramMic]);

  const stopPeerAudioWatch = useCallback(() => {
    if (peerAudioRef.current) {
      cancelAnimationFrame(peerAudioRef.current.raf);
      peerAudioRef.current.ctx.close().catch(() => {});
      peerAudioRef.current = null;
    }
    deepgramMic.setPeerActive(false);
    endOpeningHold();
  }, [deepgramMic, endOpeningHold]);

  const startInterview = useCallback(async (userId: string, opts: StartOptions = {}) => {
    if (startingRef.current || clientRef.current) return;
    if (!videoRef.current) {
      setError('Video element not found');
      return;
    }

    startingRef.current = true;
    const generation = ++generationRef.current;
    const current = () => generation === generationRef.current;
    try {
      setError(null);
      setSessionStatus('connecting');
      setInterviewComplete(false);
      transcriptRef.current = [];
      pendingStudentRef.current = [];
      retryTurnRef.current = null;
      controlsRef.current.clear();
      uiStateRef.current = null;
      answerRetriesRef.current = 0;
      brainBusyRef.current = false;
      setBrainUiState(null);
      setChatHistory([]);
      utteranceBufferRef.current = '';
      if (flushTimerRef.current) { clearTimeout(flushTimerRef.current); flushTimerRef.current = null; }
      startedRef.current = false;
      startOptsRef.current = opts;

      const sessionRef = await sessionLogger.startSession(interviewType, userId);
      if (!current()) { await sessionLogger.endSession('error'); return; }
      sessionRefRef.current = sessionRef;
      sessionLogger.logEvent('session_start', 'Interview session initialization started').catch(() => {});

      connectionHealth.startMonitoring();

      const sessionToken = await getSessionToken();
      if (!current()) return;
      sessionLogger.logEvent('anam_token', 'Successfully obtained Anam session token').catch(() => {});

      // Anam never touches the mic here — Deepgram (useDeepgramMic) does the listening instead.
      const client = createClient(sessionToken, { disableInputAudio: true });
      clientRef.current = client;
      beginOpeningHold();

      client.addListener(AnamEvent.MESSAGE_HISTORY_UPDATED, () => {
        lastMessageTimeRef.current = Date.now();
        sessionLogger.updateActivity().catch(() => {});
      });

      const kickOff = () => {
        if (!current() || startedRef.current) return;
        startedRef.current = true;
        runBrainTurn('start', { mode: opts.mode ?? 'mock', topic: opts.topic });
      };
      client.addListener(AnamEvent.SESSION_READY, kickOff);

      if (!videoRef.current) throw new Error('Video element lost during initialization');
      await client.streamToVideoElement('interview-video');
      if (!current()) { await client.stopStreaming(); return; }
      startPeerAudioWatch();

      // Deepgram is our mic now — start it alongside the avatar stream.
      await deepgramMic.start({
        onInterim: (text) => setLiveCaption(text),
        onSegmentFinal: (text) => {
          utteranceBufferRef.current = (utteranceBufferRef.current + ' ' + text).trim();
          setLiveCaption('');
          logDebug({ source: 'deepgram', kind: 'info', label: 'segment finalized', detail: text });
        },
        onTurnEnd: () => {
          // In push-to-talk mode the button is the turn boundary, not Deepgram's VAD — keep
          // accumulating through the pause and wait for flushPushToTalkTurn() on release.
          if (pushToTalkModeRef.current) return;
          const text = utteranceBufferRef.current.trim();
          utteranceBufferRef.current = '';
          setLiveCaption('');
          logDebug({ source: 'deepgram', kind: 'info', label: 'turn end (VAD)', detail: text || '(empty)' });
          if (text) handleStudentTurn(text);
        },
        onError: (message) => {
          console.error('Deepgram mic error:', message);
          logDebug({ source: 'deepgram', kind: 'error', label: 'mic error', detail: message });
          sessionLogger.logError(`Deepgram error: ${message}`).catch(() => {});
          logAppEvent({
            level: 'error',
            eventType: 'deepgram_mic_error',
            message,
            interviewSessionId: sessionLogger.sessionId,
          }).catch(() => {});
        },
        onFinalizeAck: () => {
          logDebug({ source: 'deepgram', kind: 'info', label: 'finalize ack received' });
          finalizeAckRef.current?.();
        },
      }, { sessionId: sessionLogger.sessionId ?? undefined });
      if (!current()) { deepgramMic.stop(); return; }

      setIsConnected(true);
      setIsStreaming(true);
      setSessionStatus('streaming');
      sessionLogger.logEvent('streaming_start', 'Video streaming started successfully').catch(() => {});

      if (!startedRef.current) kickOff();
    } catch (err) {
      if (!current()) return;
      sessionRefRef.current = null;
      startedRef.current = false;
      deepgramMic.stop();
      stopPeerAudioWatch();
      const failedClient = clientRef.current;
      clientRef.current = null;
      void failedClient?.stopStreaming().catch(() => {});
      connectionHealth.stopMonitoring();
      void sessionLogger.endSession('error').catch(() => {});
      console.error('❌ Failed to start interview (v2):', err);
      const errorMessage = err instanceof Error ? err.message : 'Failed to start interview';
      logDebug({ source: 'session', kind: 'error', label: 'startInterview failed', detail: errorMessage });
      sessionLogger.logError(`Failed to start interview: ${errorMessage}`).catch(() => {});
      setError(errorMessage);
      setSessionStatus('error');
      setIsConnected(false);
      setIsStreaming(false);
    } finally {
      startingRef.current = false;
    }
  }, [videoRef, sessionLogger, connectionHealth, interviewType, runBrainTurn, handleStudentTurn, deepgramMic, startPeerAudioWatch, stopPeerAudioWatch, beginOpeningHold]);

  const sendTypedMessage = useCallback((text: string) => {
    const t = (text || '').trim();
    if (!t) return;
    handleStudentTurn(t, 'typed');
  }, [handleStudentTurn]);

  const skipQuestion = useCallback(async () => {
    if (interviewComplete) return;
    await runBrainTurn('skip');
  }, [runBrainTurn, interviewComplete]);

  const switchTopic = useCallback(async (topic: string) => {
    await runBrainTurn('switch_topic', { topic });
  }, [runBrainTurn]);

  const buildTranscription = (): string | null => {
    const t = transcriptRef.current.join('\n\n');
    return t.trim().length > 0 ? t : null;
  };

  const stopInterview = useCallback(async (): Promise<string | null> => {
    generationRef.current += 1;
    sessionRefRef.current = null;
    startedRef.current = false;
    retryTurnRef.current = null;
    controlsRef.current.clear();
    if (flushTimerRef.current) { clearTimeout(flushTimerRef.current); flushTimerRef.current = null; }
    try {
      let transcription: string | null = buildTranscription();
      void sessionLogger.logEvent('stop_interview', 'Interview stop initiated').catch(() => {});

      deepgramMic.stop();
      stopPeerAudioWatch();

      if (clientRef.current) {
        try {
          transcription = buildTranscription();
          const hasStudent = (transcription || '').includes('Student:');
          if (!hasStudent) {
            console.warn('No student responses detected in transcription.');
            await sessionLogger.logError('No student responses detected in transcription');
          }
          void sessionLogger.logEvent('transcription_generated', 'Transcription built', 'info', {
            has_student_responses: hasStudent,
            engine_driven: true,
            stt_provider: 'deepgram',
          }).catch(() => {});
        } catch (transcriptionError) {
          console.warn('Could not build transcription:', transcriptionError);
          await sessionLogger.logError(`Transcription error: ${transcriptionError}`);
        }

        const stoppingClient = clientRef.current;
        clientRef.current = null;
        try { await stoppingClient.stopStreaming(); } catch (err) { console.warn('Avatar shutdown failed; preserving transcript:', err); }
      }

      if (flushTimerRef.current) { clearTimeout(flushTimerRef.current); flushTimerRef.current = null; }
      pendingStudentRef.current = [];

      connectionHealth.stopMonitoring();
      await sessionLogger.endSession(transcription ? 'completed' : 'error');

      setIsConnected(false);
      setIsStreaming(false);
      setSessionStatus('idle');
      uiStateRef.current = null;
      setBrainUiState(null);
      brainBusyRef.current = false;
      setError(null);
      setChatHistory([]);
      setLiveCaption('');
      startedRef.current = false;

      return transcription;
    } catch (err) {
      console.error('Failed to stop interview:', err);
      const errorMessage = err instanceof Error ? err.message : 'Failed to stop interview';
      await sessionLogger.logError(`Stop interview error: ${errorMessage}`);
      setError(errorMessage);
      return null;
    }
  }, [sessionLogger, connectionHealth, deepgramMic, stopPeerAudioWatch]);

  useEffect(() => {
    if (!isStreaming) return;
    const timeoutCheck = setInterval(() => {
      void sessionLogger.updateActivity().catch(() => {});
      const timeSinceLastMessage = Date.now() - lastMessageTimeRef.current;
      if (timeSinceLastMessage > 120000) {
        sessionLogger.logError(`Session timeout detected - no activity for ${Math.round(timeSinceLastMessage / 1000)} seconds`, {
          connection_quality: connectionHealth.connectionQuality,
        });
      }
    }, 30000);
    return () => clearInterval(timeoutCheck);
  }, [isStreaming, sessionLogger, connectionHealth.connectionQuality]);

  useEffect(() => {
    return () => {
      generationRef.current += 1;
      sessionRefRef.current = null;
      startedRef.current = false;
      retryTurnRef.current = null;
      controlsRef.current.clear();
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
      deepgramMic.stop();
      if (peerAudioRef.current) {
        cancelAnimationFrame(peerAudioRef.current.raf);
        peerAudioRef.current.ctx.close().catch(() => {});
        peerAudioRef.current = null;
      }
      if (holdLoopRef.current) clearInterval(holdLoopRef.current);
      if (clientRef.current) {
        clientRef.current.stopStreaming().catch(console.error);
      }
      connectionHealth.stopMonitoring();
      sessionLogger.endSession('error').catch(console.error);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setMicMuted = useCallback((muted: boolean) => {
    deepgramMic.setMuted(muted);
  }, [deepgramMic]);

  const setPushToTalkMode = useCallback((active: boolean) => {
    pushToTalkModeRef.current = active;
  }, []);

  const flushPushToTalkTurn = useCallback(async () => {
    // Actively ask Deepgram to finalize instead of just hoping enough time has passed — its own
    // silence-based endpointing (utterance_end_ms) never fires here because we're about to mute the
    // mic, so it would never see the further silence it needs to decide the trailing words are done.
    logDebug({ source: 'deepgram', kind: 'request', label: 'push-to-talk release: finalize()' });
    await new Promise<void>((resolve) => {
      let settled = false;
      const settle = () => { if (!settled) { settled = true; resolve(); } };
      finalizeAckRef.current = settle;
      deepgramMic.finalize();
      // Ack isn't guaranteed (Deepgram only sends it when there was real buffered audio to flush),
      // so this bounded fallback is what actually guarantees we never hang — 500ms comfortably
      // covers normal finalize latency without making every push-to-talk release feel laggy.
      setTimeout(settle, 500);
    });
    finalizeAckRef.current = null;
    const text = utteranceBufferRef.current.trim();
    utteranceBufferRef.current = '';
    setLiveCaption('');
    if (text) handleStudentTurn(text);
  }, [handleStudentTurn, deepgramMic]);

  return {
    isConnected,
    isStreaming,
    error,
    sessionStatus,
    chatHistory,
    liveCaption,
    sessionReference: sessionLogger.sessionReference,
    sessionId: sessionLogger.sessionId,
    connectionHealth: connectionHealth.connectionQuality,
    startInterview,
    stopInterview,
    setMicMuted,
    setPushToTalkMode,
    flushPushToTalkTurn,
    sendTypedMessage,
    skipQuestion,
    switchTopic,
    brainUiState,
    interviewComplete,
    micHold,
  };
};
