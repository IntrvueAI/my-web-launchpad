import { InterviewToolbar } from './interview/InterviewToolbar';
import { useCallQuality } from '@/hooks/useCallQuality';
import { ConnectionBars } from '@/components/interview/ConnectionBars';
import { QualityTip } from '@/components/interview/QualityTip';
import { logAppEvent } from '@/lib/appLogger';
import { StationTimePanel } from './interview/StationTimePanel';
import { useStationAnnouncements } from '@/hooks/useStationAnnouncements';
import { censorTranscript } from '@/interview/shared/transcript';
import { useQueryClient } from '@tanstack/react-query';
import { MedicineStationBrief } from '@/components/interview/MedicineStationBrief';
import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { InterviewControls } from './InterviewControls';
import { InterviewStatus } from './InterviewStatus';
import { FeedbackVersions } from './FeedbackVersions';
import { ChatHistory } from './ChatHistory';
import { useInterviewSession, type LabRun } from '@/hooks/useInterviewSession';
import { useAuth } from '@/contexts/AuthContext';
import { invokeEdgeFunction } from '@/lib/invokeEdgeFunction';
import { useToast } from '@/hooks/use-toast';
import { Play, Square, Mic, MicOff, RotateCcw, Eye, EyeOff, Keyboard, Send, AudioLines, RefreshCw } from 'lucide-react';
import { InterviewTimer } from './InterviewTimer';
import { MedicineTheme } from './medicine-dashboard/MedicineTheme';
import { usePreviewFeature } from '@/lib/previewFeatures';
import { InterviewType, getDefaultInterviewType } from '@/config/interviewTypes';
import { InterviewSetup, SetupChoice } from './InterviewSetup';
import { ShareFeedbackBox } from './ShareFeedbackBox';
import { getSubjectPack } from '@/interview/subjects';
import { useAdminStatus } from '@/hooks/useAdminStatus';
import { DebugConsole } from './interview/DebugConsole';
import { AcademicWorkpad, emptyReasoningNotes, type ReasoningNotes } from './interview/AcademicWorkpad';
import { InterviewDeviceCheck } from './interview/InterviewDeviceCheck';
import { PreSessionPrivacyNotice } from './interview/PreSessionPrivacyNotice';
import { getMedicinePilot } from '@/interview/subjects/medicine/pilots';
import { InterviewEndDialog, type EndReason } from './interview/InterviewEndDialog';
import { InterviewGuideButton } from './interview/InterviewGuideButton';
import { interviewWasRefunded } from '@/lib/interviewRefund';
import { medicineInterviewCost } from '@/config/medicinePricing';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from '@/components/ui/alert-dialog';

interface InterviewPlatformProps {
  selectedInterviewType?: InterviewType | null;
  onAttemptFinished?: (feedbackReady: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
  /** Interview Lab: run a dated version or draft (administrators only; enforced by the server). */
  lab?: LabRun;
  /** Called with the saved session's reference once it exists (used by the Interview Lab for notes). */
  onSessionReference?: (reference: string) => void;
  /** Rejoin an interview that is still open (after a refresh), instead of starting a new one. */
  resume?: { id: string; reference: string } | null;
}

type BrainUiState = ReturnType<typeof useInterviewSession>['brainUiState'];

/** Interviews that end within this long of Clara starting return their credits automatically. */
const REFUND_WINDOW_MS = 15_000;

/**
 * Human progress label for the top bar / panel. Two-phase mocks (11+) show a friendly
 * "Getting to know you" during the about-you phase instead of "Question 1, 2, 3…", and number the
 * hard questions locally ("Question 2 of 3"). Single-phase subjects keep simple overall numbering.
 */
function progressLabel(ui: NonNullable<BrainUiState>): string {
  const total = ui.targetQuestions ?? 10;
  const idx = ui.questionIndex ?? 0;
  if (ui.phase === 'about-you') {
    const about = Math.max(1, ui.aboutYouCount ?? 0);
    return `Getting to know you · ${Math.min(idx + 1, about)} of ${about}`;
  }
  if (ui.phase === 'challenge') {
    const about = ui.aboutYouCount ?? 0;
    const local = Math.min(idx - about + 1, total - about);
    return `The challenge · ${Math.max(1, local)} of ${Math.max(1, total - about)}`;
  }
  if (!ui.onQuestion && idx === 0) return 'Warming up';
  return `Question ${Math.min(idx + 1, total)} of ${total}`;
}

/** m:ss for the per-station countdown badge — real per-school timing, see schoolModes.ts. */
function formatStationClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** Progress dots scoped to the CURRENT phase (so "getting to know you" doesn't appear to keep
 *  filling while the hard questions are underway). */
function phaseDots(ui: NonNullable<BrainUiState>): { count: number; idx: number } {
  const total = ui.targetQuestions ?? 10;
  const idx = ui.questionIndex ?? 0;
  const about = ui.aboutYouCount ?? 0;
  if (ui.phase === 'about-you') return { count: Math.max(1, about), idx };
  if (ui.phase === 'challenge') return { count: Math.max(1, total - about), idx: Math.max(0, idx - about) };
  return { count: total, idx };
}

/**
 * Main Interview Platform Component
 * Handles the complete interview preparation experience
 */
export const InterviewPlatform: React.FC<InterviewPlatformProps> = ({ 
  selectedInterviewType, onAttemptFinished, onBusyChange, lab, onSessionReference, resume
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // Focus mode: hide the live transcript + question progress and go fullscreen, so a mock feels
  // like a real interview (just you and the interviewer).
  const [hideTranscript, setHideTranscript] = useState(false);
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  // Push-to-talk (toggle, like focus mode): mic stays muted and the student HOLDS a button (or the
  // T key) to speak. Clara can't be interrupted by background noise / quiet chatter, and the
  // student controls exactly when they're heard. Choice is remembered across sessions.
  const [pushToTalk, setPushToTalk] = useState(() => {
    try { return localStorage.getItem('intrvue-ptt') === '1'; } catch { return false; }
  });
  const [pttHeld, setPttHeld] = useState(false);
  const pttMuteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Type mode: answer by keyboard instead of voice (testing exact prompts / accessibility).
  // Mic is muted while on so stray room noise can't interleave with typed answers.
  const [typeMode, setTypeMode] = useState(false);
  const [typedText, setTypedText] = useState('');
  // Voice only: hide Clara's video and keep her voice. Remembered in this browser.
  const [voiceOnly, setVoiceOnly] = useState(() => {
    try { return localStorage.getItem('intrvue-voice-only') === '1'; } catch { return false; }
  });
  const toggleVoiceOnly = useCallback(() => setVoiceOnly((on) => {
    try { localStorage.setItem('intrvue-voice-only', on ? '0' : '1'); } catch { /* Remembering is optional. */ }
    return !on;
  }), []);
  // An interview opened to be rejoined (after a refresh) starts from the saved session once.
  const [resumeTarget, setResumeTarget] = useState(resume ?? null);
  const [reasoningNotes, setReasoningNotes] = useState<Record<string, ReasoningNotes>>({});
  const [feedback, setFeedback] = useState(null);
  const [pendingTranscript, setPendingTranscript] = useState<string | null>(null);
  const [isGeneratingFeedback, setIsGeneratingFeedback] = useState(false);
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { isAdmin } = useAdminStatus();
  const { toast } = useToast();
  
  // Attention cues for ending early
  const [highlightEnd, setHighlightEnd] = useState(false);
  const [attentionNudged, setAttentionNudged] = useState(false);
  const [endHintText, setEndHintText] = useState<string>('');
  const controlsContainerRef = useRef<HTMLDivElement>(null);
  
  // Use selected interview type or default to 11-plus
  const interviewType = selectedInterviewType || getDefaultInterviewType();
  const engineDriven = Boolean(interviewType.engineDriven);
  const academic = getMedicinePilot(interviewType.id)?.style === 'academic';

  // Engine-driven interviews show a Practice/Mock setup gate before connecting.
  const [setupChoice, setSetupChoice] = useState<SetupChoice | null>(resume ? { mode: 'mock' } : null);
  const subjectPack = engineDriven ? getSubjectPack(interviewType.engineSubject || '') : undefined;

  // Custom hook to manage anam.ai interview session
  const {
    isConnected,
    isStreaming,
    isThinking,
    awaitingSend,
    sendNow,
    repeatLastResponse,
    error,
    chatHistory,
    sessionReference,
    sessionId,
    startInterview,
    stopInterview,
    sessionStatus,
    setMicMuted,
    setPushToTalkMode,
    flushPushToTalkTurn,
    sendTypedMessage,
    skipQuestion,
    switchTopic,
    brainUiState,
    interviewComplete,
    stationTimer, beginResponse, rejoinable, rejoin, micStream, getPeerConnection, lastReplyMs,
    micHold, claraSpeaking, endReason, answered, claraStartedAt, echoIgnoredCount
  } = useInterviewSession(videoRef, interviewType, lab);
  // Connection and microphone quality, measured on this device, with one suggestion at a time.
  const quality = useCallQuality({
    active: isStreaming,
    videoRef,
    getPeerConnection,
    micStream,
    thinking: isThinking,
    quietExpected: stationTimer?.phase === 'prep' || !!brainUiState?.roleplayPending || micHold,
    micListening: isAudioEnabled && !typeMode && !pushToTalk && !micHold,
    messages: chatHistory,
    lastReplyMs,
    typing: typeMode,
    echoIgnoredCount,
  });
  useEffect(() => {
    if (!quality.tip) return;
    void logAppEvent({ level: 'info', eventType: 'call_quality_tip', message: quality.tip, interviewSessionId: sessionId ?? undefined,
      metadata: { connection: quality.level, ...quality.details, interviewType: interviewType.id } }).catch(() => {});
  }, [quality.tip]); // eslint-disable-line react-hooks/exhaustive-deps
  const rejoining = !isStreaming && !!(rejoinable || resumeTarget);
  // Why the interview ended, shown in a popup once Clara has finished her closing line.
  const [endDialog, setEndDialog] = useState<{ reason: EndReason } | null>(null);
  const [endDialogSeen, setEndDialogSeen] = useState(false);
  // An interview that ended after Clara started but before any answer: there is no feedback to give.
  const [unansweredEnd, setUnansweredEnd] = useState<{ refunded: boolean } | null>(null);
  const [rejoinDialogClosed, setRejoinDialogClosed] = useState(false);
  const paid = !lab && !isAdmin && !user?.app_metadata?.mmi_guest_trial && (interviewType.category === 'medicine'
    ? (() => { const cost = medicineInterviewCost(interviewType.id); return typeof cost === 'number' && cost > 0; })()
    : (interviewType.costCredits ?? 1) > 0);
  const unit: 'station' | 'exercise' | 'question' = academic ? 'exercise' : interviewType.category === 'medicine' ? 'station' : 'question';
  const guideAudience = interviewType.category === 'medicine' ? 'medicine' : 'school';
  const sessionLimitMinutes = interviewType.sessionLimitMinutes ?? interviewType.duration;
  const answeredRef = useRef(answered);
  answeredRef.current = answered;
  const brainStartedRef = useRef(false);
  brainStartedRef.current = !!brainUiState;
  // Credits come back if the interview ends within 15 seconds of Clara starting (the server allows a
  // few seconds more for the end request to arrive), so the page only promises it inside 15.
  const [refundWindowOpen, setRefundWindowOpen] = useState(false);
  const refundWindowRef = useRef(false);
  refundWindowRef.current = refundWindowOpen;
  useEffect(() => {
    if (claraStartedAt === null) { setRefundWindowOpen(false); return; }
    const left = claraStartedAt + REFUND_WINDOW_MS - Date.now();
    setRefundWindowOpen(left > 0);
    if (left <= 0) return;
    const timer = setTimeout(() => setRefundWindowOpen(false), left);
    return () => clearTimeout(timer);
  }, [claraStartedAt]);

  const medicineTimer = interviewType.category === 'medicine' && isStreaming ? stationTimer : null;
  // Preview 'readable-room': the light Medicine theme plus 12.5% larger text while this page is open.
  const readableRoom = usePreviewFeature('readable-room') && interviewType.category === 'medicine';
  // Preview 'brief-delivery-choice': MMI formats with reading time let the candidate hear briefs aloud instead.
  const offerBriefChoice = usePreviewFeature('brief-delivery-choice') && interviewType.category === 'medicine' && !academic && (interviewType.timingSeconds?.prep ?? 0) > 0;
  useEffect(() => {
    if (!readableRoom) return;
    const root = document.documentElement, previous = root.style.fontSize;
    root.style.fontSize = '112.5%';
    return () => { root.style.fontSize = previous; };
  }, [readableRoom]);
  const stationAnnouncements = useStationAnnouncements(medicineTimer && brainUiState ? `${sessionReference}:${brainUiState.questionIndex}` : null, medicineTimer);

  useEffect(() => {
    onBusyChange?.(isGeneratingFeedback || ['connecting', 'connected', 'streaming'].includes(sessionStatus));
  }, [onBusyChange, isGeneratingFeedback, sessionStatus]);
  useEffect(() => {
    if (sessionReference) onSessionReference?.(sessionReference);
  }, [sessionReference, onSessionReference]);

  // Engine-driven runs emit an explicit completion signal — trust it directly.
  useEffect(() => {
    if (engineDriven && interviewComplete && isStreaming) {
      setHighlightEnd(true);
      setEndHintText(endReason === 'time_up' ? 'Time is up. Select "End Interview" to get your feedback.'
        : endReason === 'candidate' ? 'You asked to stop. Select "End Interview" to get your feedback.'
        : 'All done! Select "End Interview" to get your feedback.');
    }
  }, [engineDriven, interviewComplete, isStreaming, endReason]);
  // Once Clara has finished her closing line, say plainly why the interview ended.
  useEffect(() => {
    if (!engineDriven || !interviewComplete || !isStreaming || endDialogSeen || endDialog || claraSpeaking) return;
    const timer = setTimeout(() => setEndDialog({ reason: endReason ?? 'completed' }), 700);
    return () => clearTimeout(timer);
  }, [engineDriven, interviewComplete, isStreaming, endDialogSeen, endDialog, claraSpeaking, endReason]);
  // A new or rejoined call starts without any end-of-interview messages.
  useEffect(() => {
    if (!isStreaming) return;
    setEndDialog(null);
    setEndDialogSeen(false);
    setUnansweredEnd(null);
    setRejoinDialogClosed(false);
  }, [isStreaming]);

  // Detect when interviewer wraps up and nudge user to end
  useEffect(() => {
    if (!isStreaming) {
      setHighlightEnd(false);
      setAttentionNudged(false);
      setEndHintText('');
      return;
    }
    // Engine-driven completion is handled by interviewComplete above (no phrase-sniffing needed).
    if (engineDriven) return;

    const assistantMessages = chatHistory
      .filter(m => m.role === 'assistant')
      .map(m => (m.content || '').toLowerCase());
    const recent = assistantMessages.slice(-3);
    const combined = recent.join(' • ');

    const wrapUpPhrases = [
      "that's all for today",
      "that's all for now",
      'this concludes',
      'that concludes',
      'we are done',
      "we're done",
      'we have reached the end',
      'this ends the interview',
      'we will stop here',
      "we'll stop here",
      "let's end here",
      'let us end here',
      "let's wrap up",
      'to wrap up',
      'we will conclude',
      "we'll conclude",
      'this demo is complete',
      'the demo is complete',
      "that's the end of our demo",
      'thank you for your time today',
      'thanks for your time today',
    ];

    const primingPhrases = [
      'final question',
      'last question',
      'one last question',
      'final prompt',
      'final topic',
    ];

    const regexes: RegExp[] = [
      /thank(s| you)?[^.!?]{0,40}\b(time|today|chat|speaking|conversation)\b/i,
      /\b(time('?s)?\s*up|out of time|nearly out of time)\b/i,
      /\b(conclude|conclusion|wrap\s*up|end here|stop here)\b/i,
      /\b(this (?:ends|concludes) (?:the )?(?:interview|session|demo))\b/i,
    ];

    const matchedWrapUp = wrapUpPhrases.find(p => combined.includes(p));
    const matchedPriming = primingPhrases.find(p => combined.includes(p));
    const matchedRegex = regexes.find(r => r.test(combined));

    const shouldNudge = Boolean(matchedWrapUp || matchedRegex);
    const shouldPrime = Boolean(matchedPriming);

    if (shouldNudge) {
      if (!highlightEnd) setHighlightEnd(true);
      setEndHintText('Looks like the interviewer finished. Click "End Interview" to get feedback.');
      if (!attentionNudged) {
        setAttentionNudged(true);
        setTimeout(() => {
          controlsContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          document.getElementById('end-interview-button')?.focus();
        }, 150);
        toast({
          title: 'Interview complete',
          description: 'Tap End Interview to finish and get your feedback.',
          duration: 8000,
          action: (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                controlsContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                document.getElementById('end-interview-button')?.focus();
              }}
            >
              End now
            </Button>
          ),
        });
      }
      console.debug('[InterviewPlatform] wrap-up detected', { combined, matchedWrapUp, matchedRegex: matchedRegex?.toString() });
    } else if (shouldPrime && !highlightEnd) {
      setHighlightEnd(true);
      setEndHintText('Final question. When you finish, click "End Interview" to get feedback.');
      console.debug('[InterviewPlatform] final-question priming detected', { combined, matchedPriming });
    }
  }, [chatHistory, isStreaming, attentionNudged, highlightEnd, toast, engineDriven]);


  // Handle starting the interview session
  const handleStartInterview = useCallback(async () => {
    if (!user) {
      toast({
        title: "Authentication Required",
        description: "Please sign in to start an interview session.",
        variant: "destructive",
      });
      return;
    }

    try {
      if (interviewType.category === 'medicine') stationAnnouncements.prepareSound();
      if (rejoinable) { await rejoin(user.id); return; }
      if (resumeTarget) {
        setResumeTarget(null);
        await startInterview(user.id, { mode: 'mock', resume: resumeTarget });
        return;
      }
      setReasoningNotes({});
      setFeedback(null);
      setPendingTranscript(null);
      await startInterview(user.id, engineDriven ? (setupChoice ?? { mode: 'mock' }) : undefined);
    } catch (err) {
      console.error('Failed to start interview:', err);
    }
  }, [startInterview, user, toast, engineDriven, setupChoice, interviewType.category, stationAnnouncements.prepareSound, rejoinable, rejoin, resumeTarget]);

  // Handle stopping the interview session and generate feedback
  const handleStopInterview = useCallback(async () => {
    let feedbackReady = false;
    // Clara started but nothing was answered: there is no feedback to give.
    const started = brainStartedRef.current;
    const unanswered = engineDriven && started && !answeredRef.current;
    // Credits come back within the first 15 seconds, or (Medicine) when Clara never started.
    const mayRefund = paid && (refundWindowRef.current || unanswered || (!started && interviewType.category === 'medicine'));
    const endedSession = sessionId;
    try {
      setIsGeneratingFeedback(!unanswered);

      // Stop the interview and get transcription
      const transcription = await stopInterview();

      const refunded = !!endedSession && mayRefund && await interviewWasRefunded(endedSession, interviewType.category === 'medicine');
      if (refunded && user) {
        void queryClient.invalidateQueries({ queryKey: ['medicine-credits', user.id] });
        void queryClient.invalidateQueries({ queryKey: ['credits', user.id] });
      }
      if (unanswered) {
        setUnansweredEnd({ refunded });
        feedbackReady = true;
        return;
      }
      if (refunded && !transcription) {
        feedbackReady = true;
        toast({ title: 'Interview closed', description: "Clara hadn't started, so your credits have been returned." });
        return;
      }
      if (refunded) {
        toast({ title: 'Credits returned', description: 'The interview ended within its first 15 seconds, so your credits have been returned.' });
      }

      if (transcription && user) {
        setPendingTranscript(transcription);
        // Generate feedback using the edge function
        const { data, error } = await invokeEdgeFunction('generate-interview-feedback', {
          body: {
            transcription: transcription,
            sessionId: sessionReference || Date.now().toString(),
            userId: user.id,
            interviewType: interviewType.id,
            interviewCategory: interviewType.category,
            scoringSystem: interviewType.scoringSystem,
            sessionReference: sessionReference, // Include session reference
          },
          interviewSessionId: sessionId ?? undefined,
        });

        if (error) {
          console.error('Failed to generate feedback:', error);
          toast({
            title: "Feedback Generation Failed",
            description: "We couldn't generate feedback for your interview. Please try again.",
            variant: "destructive",
          });
        } else {
          feedbackReady = true;
          setFeedback(data);
          void queryClient.invalidateQueries({ queryKey: ['medicine-dashboard-stats', user.id] });
          void queryClient.invalidateQueries({ queryKey: ['dashboard-stats', user.id] });
          setPendingTranscript(null);
          toast({
            title: "Feedback Generated",
            description: "Your interview has been analyzed and feedback is ready!",
          });
        }
      } else if (!transcription) {
        feedbackReady = true;
        toast({
          title: "No Transcription Available",
          description: "Unable to generate feedback without interview transcription.",
          variant: "destructive",
        });
      }
    } catch (err) {
      console.error('Failed to stop interview:', err);
      toast({
        title: "Interview Stop Failed",
        description: "There was an error stopping the interview.",
        variant: "destructive",
      });
    } finally {
      setIsGeneratingFeedback(false);
      onAttemptFinished?.(feedbackReady);
    }
  }, [stopInterview, user, toast, sessionReference, sessionId, interviewType, onAttemptFinished, engineDriven, paid, queryClient]);

  // Regenerate feedback from existing transcript
  const handleRegenerateFeedback = useCallback(async () => {
    let feedbackReady = false;
    try {
      const t = (feedback as any)?.transcription || pendingTranscript;
      if (!t || !user) {
        toast({
          title: 'Cannot Regenerate',
          description: 'Missing transcript or user session.',
          variant: 'destructive',
        });
        return;
      }
      setIsGeneratingFeedback(true);
      const { data, error } = await invokeEdgeFunction('generate-interview-feedback', {
        body: {
          transcription: t,
          sessionId: sessionReference || Date.now().toString(),
          userId: user.id,
          interviewType: interviewType.id,
          interviewCategory: interviewType.category,
          scoringSystem: interviewType.scoringSystem,
          sessionReference: sessionReference, // Include session reference for regeneration
        },
        interviewSessionId: sessionId ?? undefined,
      });
      if (error) {
        console.error('Failed to regenerate feedback:', error);
        toast({
          title: 'Regeneration Failed',
          description: 'Please try again in a moment.',
          variant: 'destructive',
        });
      } else {
        feedbackReady = true;
        setFeedback(data);
        void queryClient.invalidateQueries({ queryKey: ['medicine-dashboard-stats', user.id] });
        void queryClient.invalidateQueries({ queryKey: ['dashboard-stats', user.id] });
        setPendingTranscript(null);
        toast({
          title: 'Feedback Regenerated',
          description: 'We re-analyzed your interview and updated the feedback.',
        });
      }
    } catch (err) {
      console.error('Error during regeneration:', err);
      toast({ title: 'Error', description: 'Unexpected error occurred.', variant: 'destructive' });
    } finally {
      setIsGeneratingFeedback(false);
      if (feedbackReady) onAttemptFinished?.(true);
    }
  }, [feedback, pendingTranscript, user, interviewType, toast, sessionReference, sessionId, onAttemptFinished]);

  const downloadPendingTranscript = () => {
    if (!pendingTranscript) return;
    const url = URL.createObjectURL(new Blob([censorTranscript(pendingTranscript)], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `interview-${sessionReference || 'transcript'}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Toggle audio input (microphone) on the live Anam session
  const toggleAudio = useCallback(() => {
    setIsAudioEnabled(prev => {
      const next = !prev;
      setMicMuted(!next, 'user'); // enabled => unmuted, disabled => muted
      return next;
    });
  }, [setMicMuted]);

  const togglePushToTalk = useCallback(() => {
    setPushToTalk(prev => {
      const next = !prev;
      try { localStorage.setItem('intrvue-ptt', next ? '1' : '0'); } catch { /* private mode */ }
      return next;
    });
  }, []);

  // Keep the actual mic state in sync with the mode: type mode => muted (typed answers only);
  // PTT on => muted until held; otherwise => whatever the normal mic button says.
  // setMicMuted/setPushToTalkMode are deliberately left out of the deps below: both are rebuilt
  // every render (sessionLogger, one of setMicMuted's own deps, returns a fresh object each time),
  // so including them made this effect re-fire on almost every render during active speech —
  // forcing setPttHeld(false) + re-muting a few hundred ms into every push-to-talk hold, which is
  // why holding the talk button only ever seemed to register for a split second.
  useEffect(() => {
    if (!isStreaming) return;
    setPushToTalkMode(pushToTalk && !typeMode);
    if (typeMode) { setPttHeld(false); setMicMuted(true, 'typing'); return; }
    if (pushToTalk) { setPttHeld(false); setMicMuted(true, 'push_to_talk'); }
    else setMicMuted(!isAudioEnabled, 'user');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeMode, pushToTalk, isStreaming, isAudioEnabled]);

  const pttStart = useCallback(() => {
    if (!pushToTalk || !isStreaming || typeMode) return;
    if (pttMuteTimerRef.current) { clearTimeout(pttMuteTimerRef.current); pttMuteTimerRef.current = null; }
    setPttHeld(true);
    setMicMuted(false, 'push_to_talk');
  }, [pushToTalk, isStreaming, typeMode, setMicMuted]);

  const pttEnd = useCallback(() => {
    if (!pushToTalk) return;
    setPttHeld(false);
    // Small grace period so the tail of the last word isn't clipped before it reaches the mic —
    // then flush whatever was buffered during the hold as ONE turn.
    if (pttMuteTimerRef.current) clearTimeout(pttMuteTimerRef.current);
    pttMuteTimerRef.current = setTimeout(() => {
      setMicMuted(true, 'push_to_talk');
      flushPushToTalkTurn();
    }, 350);
  }, [pushToTalk, setMicMuted, flushPushToTalkTurn]);

  // Hold T = talk (desktop). T rather than Space — Space is page-scroll, so holding it jumped the
  // page around. Ignores typing fields; releases on window blur so the mic can never get stuck open.
  useEffect(() => {
    if (!pushToTalk || !isStreaming || typeMode) return;
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'KeyT' || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      e.preventDefault();
      pttStart();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== 'KeyT') return;
      e.preventDefault();
      pttEnd();
    };
    const cancel = () => pttEnd();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', cancel);
    };
  }, [pushToTalk, isStreaming, typeMode, pttStart, pttEnd]);

  useEffect(() => () => { if (pttMuteTimerRef.current) clearTimeout(pttMuteTimerRef.current); }, []);

  // Focus mode: hide transcript/progress + go fullscreen (and back).
  const toggleFocusMode = useCallback(async () => {
    const next = !hideTranscript;
    setHideTranscript(next);
    try {
      if (next) await rootRef.current?.requestFullscreen?.();
      else if (document.fullscreenElement) await document.exitFullscreen();
    } catch { /* fullscreen can be blocked; the hide still works */ }
  }, [hideTranscript]);

  // If the user leaves fullscreen (Esc / browser chrome), bring the transcript back.
  useEffect(() => {
    const onFsChange = () => { if (!document.fullscreenElement) setHideTranscript(false); };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Clara's bridge lines between questions ("let's try something hard now...") don't ask anything,
  // so a student waiting to speak can't tell whether she's still mid-thought or genuinely done and
  // expecting just a brief "okay" to move on. Surface that explicitly instead of leaving it ambiguous.
  const lastClaraLine = [...chatHistory].reverse().find((m) => m.role === 'assistant')?.content ?? '';
  const awaitingAcknowledgementOnly = !!lastClaraLine.trim() && !lastClaraLine.includes('?');

  return (
    <div ref={rootRef}><MedicineTheme enabled={interviewType.category === 'medicine'} live={!readableRoom}><div className="min-h-screen bg-background text-foreground overflow-y-auto">
      {medicineTimer && !feedback && !pendingTranscript && !isGeneratingFeedback && <StationTimePanel clock={medicineTimer}
        progress={brainUiState ? progressLabel(brainUiState).replace('Question', academic ? 'Exercise' : 'Station') : 'Current station'}
        onBeginResponse={beginResponse} soundEnabled={stationAnnouncements.soundEnabled} onToggleSound={stationAnnouncements.toggleSound}/>}
      <div className={`container mx-auto px-4 pb-8 max-w-6xl ${medicineTimer ? 'pt-[calc(8.5rem+env(safe-area-inset-top))]' : 'pt-8'}`}>

        {!feedback && !pendingTranscript && !isGeneratingFeedback && <InterviewToolbar medicine={interviewType.category === 'medicine'} title={interviewType.name} live={isStreaming}
          progress={brainUiState ? (academic ? progressLabel(brainUiState).replace('Question', 'Exercise') : interviewType.category === 'medicine' ? progressLabel(brainUiState).replace('Question', 'Station') : progressLabel(brainUiState)) : sessionStatus === 'connecting' ? 'Connecting…' : sessionStatus === 'error' ? 'Connection needs attention' : 'Ready to begin'}
          timer={interviewType.category === 'medicine' ? null : stationTimer} onBeginResponse={beginResponse} typeMode={typeMode} pushToTalk={pushToTalk} hideTranscript={hideTranscript} microphoneEnabled={isAudioEnabled}
          onTypeMode={() => setTypeMode(value => !value)} onPushToTalk={togglePushToTalk} onFocus={toggleFocusMode}
          voiceOnly={voiceOnly} onVoiceOnly={toggleVoiceOnly}
          connection={<ConnectionBars level={quality.level} details={quality.details} />}/>}
        {rejoining && (
          <div role="status" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-primary/5 p-4">
            <div className="flex items-start gap-3">
              <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
              <div>
                <p className="font-semibold">Your interview is still open</p>
                <p className="text-sm text-muted-foreground">Your answers so far are saved. Rejoin and Clara will recap where you left off.</p>
              </div>
            </div>
            <Button onClick={() => void handleStartInterview()} disabled={sessionStatus === 'connecting'} className="gap-2">
              <Play className="h-4 w-4" aria-hidden /> Rejoin interview
            </Button>
          </div>
        )}
        {!isStreaming && !engineDriven && (
          <p className="text-muted-foreground text-sm max-w-2xl mb-5">{interviewType.description}</p>
        )}

        {/* Engine-driven setup gate (Practice vs Mock) — shown before connecting. */}
        {engineDriven && !setupChoice && !isStreaming && (
          <div className="mb-8">
            <InterviewSetup topics={subjectPack?.topics ?? []} onConfirm={setSetupChoice} note={interviewType.preStartNote} allowTopicPractice={interviewType.topicPracticeEnabled ?? true}
              briefChoice={offerBriefChoice ? { readingSeconds: interviewType.timingSeconds!.prep } : undefined} />
            <div className="mt-4 flex justify-center">
              <InterviewGuideButton audience={guideAudience} label="First time? How to set up for your interview" />
            </div>
          </div>
        )}

        {/* Main Interview Interface - Mobile First Layout */}
        {unansweredEnd && !isStreaming && (
          <Card className="mx-auto max-w-xl space-y-4 p-6 text-center" role="status">
            <h2 className="text-xl font-semibold">Interview closed</h2>
            <p className="leading-relaxed text-muted-foreground">
              You didn't answer anything this time, so there's no feedback for this interview.
              {unansweredEnd.refunded ? ' Your credits have been returned.' : ''}
            </p>
            <div className="flex flex-col justify-center gap-2 sm:flex-row">
              {/* Invited guests and Lab runs have their own way back on the surrounding page. */}
              {!user?.app_metadata?.mmi_guest_trial && !lab && <Button asChild className="min-h-11"><a href="/">Back to my dashboard</a></Button>}
              <InterviewGuideButton audience={guideAudience} label="Interview guide" />
            </div>
          </Card>
        )}

        {!unansweredEnd && !feedback && !pendingTranscript && !isGeneratingFeedback && (!engineDriven || setupChoice || isStreaming) && (
        <div className={hideTranscript ? "space-y-6" : "space-y-6 lg:grid lg:grid-cols-3 lg:gap-8 lg:space-y-0"}>

          {/* Video Interview Area */}
          <div className={hideTranscript ? "" : "lg:col-span-2"}>
            {brainUiState?.exercise && <div className="mb-4">
              {academic ? <AcademicWorkpad exercise={brainUiState.exercise}
                notes={reasoningNotes[brainUiState.exercise.id] ?? emptyReasoningNotes}
                onChange={notes=>setReasoningNotes(previous=>({...previous,[brainUiState.exercise!.id]:notes}))}
                onSubmit={sendTypedMessage} disabled={!isStreaming || isThinking} />
                : <MedicineStationBrief prompt={brainUiState.exercise.prompt} />}
            </div>}
            {isStreaming && quality.tip && (
              <QualityTip kind={quality.tip} onDismiss={quality.dismissTip} onType={() => setTypeMode(true)} />
            )}
            <Card className="p-4 md:p-6 shadow-medium">
              <div className="space-y-4">
                
                {/* Interview Status */}
                <InterviewStatus 
                  isConnected={isConnected}
                  isStreaming={isStreaming}
                  sessionStatus={sessionStatus}
                  error={error}
                />
                {sessionStatus !== 'connecting' && !isStreaming && <PreSessionPrivacyNotice />}
                {sessionStatus !== 'connecting' && !isStreaming && <InterviewDeviceCheck />}
                {sessionStatus !== 'connecting' && !isStreaming && (
                  <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    Find a quiet room, use headphones if you can, and speak in full sentences without long pauses.
                    <InterviewGuideButton audience={guideAudience} label="Full setup guide" />
                  </p>
                )}
                {isStreaming && engineDriven && <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                  {awaitingSend && !isThinking ? (
                    <span role="status" className="flex flex-wrap items-center gap-2 text-muted-foreground">
                      Still listening. Keep going, or
                      <Button size="sm" variant="secondary" onClick={sendNow}>Send now</Button>
                    </span>
                  ) : (
                    <span role="status" className="text-muted-foreground">{micHold ? 'Clara is introducing herself. Your microphone opens when she finishes.' : isThinking ? 'Clara is considering your answer…' : awaitingAcknowledgementOnly ? "No question yet — Clara's just getting ready. A quick \"okay\" or \"ready\" is all she needs to continue." : 'Take your time. You can speak or type.'}</span>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" disabled={isThinking || !chatHistory.some(m=>m.role==='assistant')} onClick={()=>void repeatLastResponse()}>Repeat last response</Button>
                    <InterviewGuideButton audience={guideAudience} label="Guide" className="min-h-9" />
                  </div>
                </div>}
                {!isStreaming && chatHistory.length > 0 && <Button variant="secondary" onClick={()=>void handleStopInterview()} disabled={isGeneratingFeedback}>Save transcript and get feedback</Button>}

                {/* Session Reference Display */}
                {sessionReference && isAdmin && (
                  <div className="text-xs text-muted-foreground text-center">
                    Session: <code className="bg-muted px-1 py-0.5 rounded text-xs">{sessionReference}</code>
                  </div>
                )}

                
                {/* Video Element for AI Interviewer - Mobile Optimized Aspect Ratio */}
                <div className="relative bg-muted rounded-2xl overflow-hidden aspect-video md:aspect-[16/10] lg:aspect-[16/9]">
                  <video
                    ref={videoRef}
                    id="interview-video"
                    autoPlay
                    playsInline
                    muted={false}
                    className={`w-full h-full object-cover transition-[filter,opacity] duration-700 ${voiceOnly ? 'opacity-0' : brainUiState?.roleplayPending ? 'opacity-30 blur-sm' : ''}`}
                  />
                  {/* Voice only: the video keeps playing (it carries Clara's voice) but stays hidden. */}
                  {voiceOnly && isStreaming && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-gradient-to-b from-muted to-background" aria-label="Clara, voice only">
                      <span className="relative flex h-24 w-24 items-center justify-center rounded-full bg-primary/15">
                        <span className={`absolute inset-0 rounded-full bg-primary/20 ${isThinking ? '' : 'animate-ping'} motion-reduce:animate-none`} style={{ animationDuration: '2.4s' }} aria-hidden />
                        <AudioLines className="relative h-10 w-10 text-primary" aria-hidden />
                      </span>
                      <p className="text-sm font-semibold">Clara · voice only</p>
                      <p className="text-xs text-muted-foreground">{isThinking ? 'Thinking about your answer…' : 'Listening'}</p>
                    </div>
                  )}
                  {/* Opening hold: the microphone is closed while Clara introduces herself. */}
                  {isStreaming && micHold && (
                    <div className="absolute inset-x-0 bottom-4 z-20 flex justify-center px-4" role="status" aria-live="polite">
                      <p className="flex items-center gap-2 rounded-full bg-black/65 px-4 py-2 text-center text-sm font-semibold text-white shadow-lg backdrop-blur-sm">
                        <MicOff className="h-4 w-4 shrink-0" aria-hidden /> Clara is introducing herself. Your microphone opens when she finishes.
                      </p>
                    </div>
                  )}
                  {/* Muted by the candidate: impossible to miss, with a one-tap way back. */}
                  {isStreaming && !micHold && !typeMode && !pushToTalk && !isAudioEnabled && (
                    <div className="absolute inset-x-0 bottom-4 z-20 flex justify-center px-4" role="alert">
                      <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl bg-black/75 px-4 py-3 text-white shadow-lg backdrop-blur-sm">
                        <span className="flex items-center gap-2 text-sm font-semibold"><MicOff className="h-4 w-4 shrink-0" aria-hidden /> Your microphone is off. Clara can't hear you.</span>
                        <Button size="sm" onClick={toggleAudio} className="min-h-9 gap-1.5"><Mic className="h-4 w-4" aria-hidden /> Turn it on</Button>
                      </div>
                    </div>
                  )}
                  {brainUiState?.roleplayPending && (
                    <div className="absolute inset-0 flex items-center justify-center p-6 text-center" role="status">
                      <p className="max-w-xs rounded-xl bg-background/85 px-4 py-3 text-sm font-medium shadow">
                        Read your brief. The roleplay begins when reading time ends, or when you select I'm ready.
                      </p>
                    </div>
                  )}

                  {/* Live pill (mock 1c) */}
                  {isStreaming && (
                    <span className="absolute top-4 left-4 z-10 flex items-center gap-1.5 rounded-full bg-primary/90 px-3.5 py-1.5 text-xs font-bold text-white">
                      <span className="h-1.5 w-1.5 rounded-full bg-white" /> Live
                    </span>
                  )}

                  {/* Push-to-talk: hold to open the mic. Sits on the video so it works in focus mode too. */}
                  {isStreaming && pushToTalk && !typeMode && !micHold && (
                    <button
                      type="button"
                      onMouseDown={pttStart}
                      onMouseUp={pttEnd}
                      onMouseLeave={pttEnd}
                      onTouchStart={(e) => { e.preventDefault(); pttStart(); }}
                      onTouchEnd={(e) => { e.preventDefault(); pttEnd(); }}
                      onTouchCancel={pttEnd}
                      onContextMenu={(e) => e.preventDefault()}
                      className={`absolute bottom-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 rounded-full px-6 py-3.5 text-[14px] font-extrabold text-white select-none touch-none transition-all ${
                        pttHeld
                          ? 'bg-gradient-to-br from-[#FB923C] to-[#F1730B] animate-pulsering scale-105'
                          : 'bg-black/55 border border-white/20 backdrop-blur-sm hover:bg-black/70'
                      }`}
                    >
                      {pttHeld ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
                      {pttHeld ? "I'm listening — release when done" : 'Hold to speak · or hold T'}
                    </button>
                  )}

                  {/* Video Overlay for Non-active States */}
                  {!isStreaming && (
                    <div
                      className="absolute inset-0 flex items-center justify-center"
                      style={{ background: 'repeating-linear-gradient(45deg, hsl(211 28% 20%) 0px, hsl(211 28% 20%) 14px, hsl(211 26% 22%) 14px, hsl(211 26% 22%) 28px)' }}
                    >
                      <div className="text-center space-y-4">
                        <div className="w-16 h-16 md:w-24 md:h-24 bg-primary/15 rounded-full flex items-center justify-center mx-auto">
                          <Mic className="w-8 h-8 md:w-12 md:h-12 text-primary" />
                        </div>
                        <p className="text-sm md:text-base text-cream/60 font-medium px-4">
                          {isConnected ? 'Ready to start interview' : 'Connect to begin'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Type mode: submit answers by keyboard (mic muted while on) */}
                {isStreaming && typeMode && (
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!typedText.trim()) return;
                      sendTypedMessage(typedText);
                      setTypedText('');
                    }}
                  >
                    <input
                      value={typedText}
                      onChange={(e) => setTypedText(e.target.value)}
                      placeholder="Type your answer to Clara and press Enter…"
                      aria-label="Your answer to Clara"
                      autoFocus
                      className="min-w-0 flex-1 rounded-full border border-input bg-background px-4 py-2.5 text-sm font-semibold text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/60"
                    />
                    <Button type="submit" size="sm" disabled={!typedText.trim()} className="rounded-full min-h-[42px] px-4 gap-1.5">
                      <Send className="w-4 h-4" /> Send
                    </Button>
                  </form>
                )}

                {/* Audio Controls and Timer - Mobile Optimized */}
                <div className="flex flex-col sm:flex-row justify-between items-center gap-3 sm:gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={toggleAudio}
                    disabled={pushToTalk || typeMode || (micHold && isAudioEnabled)}
                    className="gap-2 w-full sm:w-auto min-h-[44px]"
                    title={typeMode ? 'Your microphone is muted while you type answers' : pushToTalk ? 'Push to talk is on — hold the talk button to speak' : micHold ? 'Your microphone opens when Clara finishes introducing herself' : undefined}
                  >
                    {micHold && isAudioEnabled && !typeMode && !pushToTalk ? (
                      <>
                        <MicOff className="w-4 h-4" />
                        <span className="text-sm">Microphone opens shortly</span>
                      </>
                    ) : typeMode ? (
                      <>
                        <MicOff className="w-4 h-4" />
                        <span className="text-sm">Microphone off · typing</span>
                      </>
                    ) : pushToTalk ? (
                      <>
                        <MicOff className="w-4 h-4" />
                        <span className="text-sm">Push to talk on</span>
                      </>
                    ) : isAudioEnabled ? (
                      <>
                        <Mic className="w-4 h-4" />
                        <span className="text-sm">Microphone On</span>
                      </>
                    ) : (
                      <>
                        <MicOff className="w-4 h-4" />
                        <span className="text-sm">Microphone Off</span>
                      </>
                    )}
                  </Button>
                  
                  <div className={stationTimer ? 'sr-only' : 'w-full sm:w-auto'}>
                    <InterviewTimer
                      calm={interviewType.category === 'medicine'}
                      isActive={isStreaming}
                      duration={sessionLimitMinutes}
                      onTimeUp={() => {
                        // The call's overall limit: say so plainly, then stop and prepare feedback.
                        setEndDialogSeen(true);
                        setEndDialog({ reason: 'session_limit' });
                        void handleStopInterview();
                      }}
                    />
                  </div>
                </div>
              </div>
            </Card>

            {/* Interview Controls - Mobile Optimized */}
            <div className="mt-4 md:mt-6" ref={controlsContainerRef} id="interview-controls">
              <InterviewControls
                isStreaming={isStreaming}
                startLabel={rejoining ? 'Rejoin interview' : undefined}
                startHint={rejoining ? 'Clara will recap where you left off. Your answers so far are saved.' : undefined}
                onStartInterview={handleStartInterview}
                onStopInterview={handleStopInterview}
                disabled={sessionStatus === 'connecting' || isGeneratingFeedback}
                highlightEnd={highlightEnd}
                endHint={endHintText || undefined}
                endConfirmText={interviewComplete
                  ? "Clara has finished. We'll close the call and prepare your feedback."
                  : paid && refundWindowOpen
                    ? "You're within the first 15 seconds, so ending now returns your credits automatically."
                    : paid && !brainUiState && interviewType.category === 'medicine'
                      ? "Clara hasn't started yet, so ending now returns your credits automatically."
                      : engineDriven && brainUiState && !answered
                        ? `You haven't answered a question yet, so there won't be any feedback.${paid ? ' Credits are only returned in the first 15 seconds.' : ''}`
                        : "We'll stop the call and prepare feedback on what you've said so far."}
                onSkipQuestion={engineDriven ? skipQuestion : undefined}
                topics={
                  engineDriven && brainUiState?.mode === 'practice'
                    ? subjectPack?.topics.map((t) => ({ id: t.id, label: t.label }))
                    : undefined
                }
                onSwitchTopic={engineDriven ? switchTopic : undefined}
              />
            </div>
          </div>

          {/* Right column: current question + progress, then the conversation.
              Hidden in focus mode so a mock feels like a real interview. */}
          {!hideTranscript && (
          <div className="lg:block space-y-4">
            {isStreaming && brainUiState && interviewType.category !== 'medicine' && (
              <div className="tile p-5">
                <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#7E8BA6] mb-2">
                  {brainUiState.phase === 'about-you' ? 'Part 1 · About you' : brainUiState.phase === 'challenge' ? 'Part 2 · The challenge' : 'Progress'}
                </div>
                <div className="text-[15px] font-bold text-[#EAF0FA] leading-relaxed capitalize">
                  {progressLabel(brainUiState)}
                  {brainUiState.phase !== 'about-you' && brainUiState.topic ? ` · ${brainUiState.topic.replace(/-/g, ' ')}` : ''}
                </div>
                {stationTimer && (
                  <div className={`mt-2 text-[13px] font-extrabold tabular-nums ${stationTimer.phase === 'response' && stationTimer.secondsRemaining <= 20 ? 'text-destructive' : 'text-[#93A0B8]'}`}>
                    {stationTimer.phase === 'prep' ? 'Reading time' : 'Time remaining'}: {formatStationClock(stationTimer.secondsRemaining)}
                  </div>
                )}
                <div className="mt-4 flex gap-1.5 flex-wrap">
                  {(() => {
                    const { count, idx } = phaseDots(brainUiState);
                    return Array.from({ length: count }).map((_, i) => (
                      <span
                        key={i}
                        className="h-2 w-[22px] rounded-full"
                        style={{ background: i < idx ? 'hsl(var(--emerald))' : i === idx ? 'hsl(var(--primary))' : 'rgba(255,255,255,.1)' }}
                      />
                    ));
                  })()}
                </div>
              </div>
            )}
            <ChatHistory
              messages={chatHistory}
              isStreaming={isStreaming}
            />
          </div>
          )}
        </div>
        )}

        {/* Feedback Section */}
        {(feedback || pendingTranscript || isGeneratingFeedback) && (
          <div className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <p className="text-sm font-medium text-muted-foreground">{isGeneratingFeedback ? 'Reviewing your interview' : 'Interview complete'}</p>
              <Button
                variant="secondary"
                onClick={handleRegenerateFeedback}
                disabled={isGeneratingFeedback || (!feedback && !pendingTranscript)}
                className="gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                {isGeneratingFeedback ? 'Preparing feedback…' : feedback ? 'Regenerate Feedback' : 'Retry feedback'}
              </Button>
            </div>
            {pendingTranscript && !feedback && !isGeneratingFeedback && (
              <Card className="p-5 space-y-4 mb-6">
                <p role="status">Your interview has ended, but feedback could not be completed. You can retry without another interview.</p>
                <p className="text-sm text-muted-foreground">Your transcript is still available here. Download a copy before leaving this page or starting another interview.</p>
                <Button variant="outline" onClick={downloadPendingTranscript}>Download transcript</Button>
                <details>
                  <summary className="cursor-pointer text-sm font-semibold">View transcript</summary>
                  <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words text-sm font-sans">{censorTranscript(pendingTranscript)}</pre>
                </details>
              </Card>
            )}
            {(feedback || isGeneratingFeedback) && <FeedbackVersions
              feedback={feedback}
              isLoading={isGeneratingFeedback}
              interviewType={interviewType.id}
              scoringSystem={interviewType.scoringSystem}
            />}
            {feedback && !isGeneratingFeedback && !user?.app_metadata?.mmi_guest_trial && (
              <details className="mt-5 rounded-2xl border bg-card p-5"><summary className="cursor-pointer text-sm font-semibold">Tell us how this practice went</summary><ShareFeedbackBox
                sessionReference={sessionReference}
                interviewType={interviewType.id}
                transcript={(feedback as any)?.transcription}
              /></details>
            )}
          </div>
        )}
      </div>
      {isAdmin && <DebugConsole />}
      {endDialog && (
        <InterviewEndDialog
          open
          reason={endDialog.reason}
          unit={unit}
          single={brainUiState?.targetQuestions === 1}
          limitMinutes={sessionLimitMinutes}
          unanswered={engineDriven && !answered}
          preparing={endDialog.reason === 'session_limit' && isGeneratingFeedback}
          onFinish={() => {
            const reason = endDialog.reason;
            setEndDialog(null);
            setEndDialogSeen(true);
            if (reason !== 'session_limit') void handleStopInterview();
          }}
          onStay={endDialog.reason === 'session_limit' ? undefined : () => { setEndDialog(null); setEndDialogSeen(true); }}
        />
      )}
      {/* A dropped connection: the interview is still open on the server and can be rejoined. */}
      <AlertDialog open={!!rejoinable && !isStreaming && !rejoinDialogClosed && sessionStatus !== 'connecting'}>
        <AlertDialogContent className="max-w-[calc(100vw-2rem)] gap-0 overflow-hidden rounded-2xl border-2 border-primary/60 p-0 sm:max-w-md sm:rounded-2xl">
          <div className="flex items-center gap-4 bg-primary px-6 py-5 text-primary-foreground">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary-foreground/15"><RefreshCw className="h-6 w-6" aria-hidden /></span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide opacity-90">Connection lost</p>
              <AlertDialogTitle className="text-xl font-semibold leading-tight">Your interview is still open</AlertDialogTitle>
            </div>
          </div>
          <div className="space-y-5 p-6">
            <AlertDialogDescription className="text-base leading-relaxed text-foreground">
              The connection dropped, but your answers so far are saved. Rejoin and Clara will recap where you left off.
            </AlertDialogDescription>
            <div className="flex flex-col gap-2">
              <Button size="lg" onClick={() => void handleStartInterview()} className="min-h-12 w-full gap-2 text-base"><Play className="h-5 w-5" aria-hidden /> Rejoin interview</Button>
              <Button variant="ghost" onClick={() => setRejoinDialogClosed(true)} className="min-h-11 w-full">Not now</Button>
            </div>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div></MedicineTheme></div>
  );
};
