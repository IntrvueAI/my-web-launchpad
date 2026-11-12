import { describe, expect, it } from "vitest";
import { ClaraVoice, REPLY_GAP_MS, answerPauseMs, isBackchannel, soundsUnfinished } from "./claraVoice";

describe("Clara's speaking state", () => {
  it("follows her measured voice, with a gap before her next line", () => {
    const voice = new ClaraVoice();
    voice.level(false, 0);
    voice.spoke("Thank you. What would you do next?", 1000);
    // Sent but not yet audible: still counts as speaking while the audio starts.
    expect(voice.isSpeaking(1500)).toBe(true);
    voice.level(true, 1800);
    voice.level(true, 3000);
    expect(voice.isSpeaking(3100)).toBe(true);
    // Short gaps between words do not end her line; a longer quiet does.
    voice.level(false, 3200);
    expect(voice.isSpeaking(3300)).toBe(true);
    voice.level(false, 3600);
    expect(voice.isSpeaking(3600)).toBe(false);
    // She finished at 3600, so her next line may start after the reply gap.
    expect(voice.waitBeforeNextLine(3600)).toBe(REPLY_GAP_MS);
    expect(voice.waitBeforeNextLine(3700)).toBe(REPLY_GAP_MS - 100);
    expect(voice.waitBeforeNextLine(3600 + REPLY_GAP_MS)).toBe(0);
  });

  it("estimates from the length of the line when her voice cannot be measured", () => {
    const voice = new ClaraVoice();
    voice.spoke("one two three four five six seven eight nine ten eleven twelve thirteen", 0);
    expect(voice.isSpeaking(4000)).toBe(true);
    expect(voice.isSpeaking(6000)).toBe(false);
    expect(voice.waitBeforeNextLine(6000)).toBeGreaterThan(0);
    expect(voice.waitBeforeNextLine(9000)).toBe(0);
  });

  it("falls back to the estimate when a sent line is never heard", () => {
    const voice = new ClaraVoice();
    voice.level(false, 0);
    voice.spoke("A short line.", 100);
    expect(voice.isSpeaking(2000)).toBe(true);
    expect(voice.isSpeaking(3200)).toBe(false);
  });
});

describe("What counts as an answer", () => {
  it("treats short acknowledgements said over Clara as backchannel, not answers", () => {
    for (const text of ["Okay.", "yeah", "Mm.", "mmm", "Right, okay", "Thank you", "um", ""]) {
      expect(isBackchannel(text)).toBe(true);
    }
    for (const text of ["Sorry?", "What?", "Can you repeat that?", "No.", "I would call the consultant.", "Okay so I think the first thing"]) {
      expect(isBackchannel(text)).toBe(false);
    }
  });

  it("waits longer for speech that sounds unfinished", () => {
    expect(soundsUnfinished("I think the main issue is")).toBe(true);
    expect(soundsUnfinished("and then, um")).toBe(true);
    expect(soundsUnfinished("because,")).toBe(true);
    expect(soundsUnfinished("I'm ready.")).toBe(false);
    expect(soundsUnfinished("Yes")).toBe(false);
    expect(soundsUnfinished("I would speak to the patient first.")).toBe(false);
    expect(answerPauseMs("I think the main issue is", 650)).toBe(2200);
    expect(answerPauseMs("I think the main issue is", 3000)).toBe(3000);
    expect(answerPauseMs("That's my answer.", 650)).toBe(650);
  });
});
