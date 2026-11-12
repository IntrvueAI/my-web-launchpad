/**
 * Turn-taking between Clara and the candidate.
 *
 * Clara's words are sent to the avatar with talk(), which returns as soon as the line is queued,
 * not when she has finished saying it. Without knowing when she is actually speaking, speech the
 * candidate added while she was thinking was sent straight back and she answered twice in quick
 * succession, and noise during her introduction interrupted her. ClaraVoice follows her real audio
 * level (with an estimate from the length of the line when the level cannot be read), so the
 * interview can keep the microphone closed while she introduces herself, hold a second reply until
 * she has finished the first, and leave a short gap between two of her lines.
 */

/** Clara's speaking rate, used only when her audio level cannot be measured. */
const WORDS_PER_SECOND = 2.6;
/** Time allowed between sending a line and hearing it begin. */
const AUDIO_START_GRACE_MS = 3000;
/** Quiet needed before she counts as finished (the gaps between her words are shorter). */
const QUIET_HOLD_MS = 450;
/** The least time between the end of one of Clara's lines and the start of the next. */
export const REPLY_GAP_MS = 1200;
/** The microphone stays closed for at least this long at the start of every interview. */
export const OPENING_HOLD_MIN_MS = 2000;
/** Never keep the microphone closed longer than this, even if Clara's audio is never detected. */
export const OPENING_HOLD_MAX_MS = 30_000;

export class ClaraVoice {
  /** An audio meter is attached to Clara's voice. */
  private measuring = false;
  private audible = false;
  private lastLoudAt = 0;
  private stoppedAt = 0;
  private sentAt = 0;
  private heardSinceSent = false;
  private estimatedEnd = 0;

  /** A line was sent to the avatar. */
  spoke(text: string, now: number): void {
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    this.sentAt = now;
    this.heardSinceSent = false;
    this.estimatedEnd = now + Math.max(1200, (words / WORDS_PER_SECOND) * 1000) + 400;
  }

  /** One reading of Clara's audio level. */
  level(loud: boolean, now: number): void {
    this.measuring = true;
    if (loud) {
      this.lastLoudAt = now;
      this.audible = true;
      if (this.sentAt) this.heardSinceSent = true;
    } else if (this.audible && now - this.lastLoudAt > QUIET_HOLD_MS) {
      this.audible = false;
      this.stoppedAt = now;
    }
  }

  /** The meter stopped (call ended); fall back to estimates. */
  detach(): void {
    this.measuring = false;
    this.audible = false;
  }

  isSpeaking(now: number): boolean {
    if (!this.measuring) return now < this.estimatedEnd;
    if (this.audible) return true;
    if (this.sentAt && !this.heardSinceSent) {
      // Waiting for the line to start; if it never does (muted output), trust the estimate.
      return now - this.sentAt < AUDIO_START_GRACE_MS || now < this.estimatedEnd;
    }
    return false;
  }

  /** When Clara last finished speaking, by her audio if it was heard, otherwise by the estimate. */
  finishedAt(): number {
    return this.measuring && this.heardSinceSent ? Math.max(this.stoppedAt, this.lastLoudAt) : this.estimatedEnd;
  }

  /** How long to wait before Clara may start another line (0 = now). */
  waitBeforeNextLine(now: number): number {
    if (this.isSpeaking(now)) return 250;
    return Math.max(0, this.finishedAt() + REPLY_GAP_MS - now);
  }
}

const normalise = (text: string) => text.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).filter(Boolean);

/**
 * A short acknowledgement or filler said while Clara was talking ("okay", "yeah", "mm"). Answering
 * it after she finishes is the double reply candidates noticed, so it is not sent on its own.
 */
export function isBackchannel(text: string): boolean {
  const words = normalise(text);
  if (!words.length) return true;
  if (words.length > 3) return false;
  const fillers = new Set(["ok", "okay", "yeah", "yes", "yep", "yup", "mm", "mmm", "hmm", "hm", "uh", "um", "er", "erm", "ah", "oh", "right", "sure", "thanks", "thank", "you", "alright", "cool", "great", "got", "it", "i", "see", "fine", "good", "nice"]);
  return words.every((w) => fillers.has(w) || /^m+$/.test(w) || /^h?m+$/.test(w));
}

/**
 * Speech that sounds unfinished ("…and", "…because", "um"): wait longer before sending it, so a
 * breath in the middle of a sentence does not become an answer of its own.
 */
export function soundsUnfinished(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (/(?:,|\.\.\.|…|-|—)$/.test(trimmed)) return true;
  const last = normalise(trimmed).pop() ?? "";
  return /^(and|but|so|because|cause|or|then|um+|uh+|er+|erm|like|the|a|an|of|to|for|with|that|which|if|when|while|although|i|my|is|was|are|were|would|could|should|might|also|maybe)$/.test(last);
}

/** How long to wait after the candidate stops before sending their answer. */
export function answerPauseMs(text: string, basePauseMs: number): number {
  return soundsUnfinished(text) ? Math.max(basePauseMs, 2200) : basePauseMs;
}
