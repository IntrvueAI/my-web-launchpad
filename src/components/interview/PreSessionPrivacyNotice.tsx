/** Shown before the microphone permission prompt, every practice session: who/what the
 *  student is talking to and what we keep, per the Privacy Policy. */
export function PreSessionPrivacyNotice() {
  return (
    <div className="rounded-xl border bg-muted/40 p-3 text-xs text-muted-foreground space-y-1">
      <p>
        <strong className="text-foreground">Before you start:</strong> the
        interviewer is an AI, not a person. We keep the transcript and
        feedback from this session, but we never keep a recording. We only
        ask for microphone access, never your camera.
      </p>
      <p>
        <a href="/privacy#for-children" className="underline">
          Privacy for children
        </a>
      </p>
    </div>
  );
}
