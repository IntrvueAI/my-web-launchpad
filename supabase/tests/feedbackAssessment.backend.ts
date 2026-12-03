import { describe, expect, it } from "vitest";
import {
  assessmentFields,
  assessmentResponseFormat,
  assessmentTranscript,
  groundAssessment,
  groundedAnnotations,
  groundAnswerCoaching,
} from "../functions/_shared/feedbackAssessment";
import { asksToClarifyTask } from "../../src/interview/engine/publicPrompt";

const transcript =
  "Interviewer: I would listen carefully.\nStudent: I would ask what matters most to them.\nStudent: Then I would check with the organiser.\nInterviewer: Thank you.";
const fields = assessmentFields("medicine");
const assessment = () => ({
  ...Object.fromEntries(fields.map((field) => [field, 3])),
  detailed_feedback: { overall: "You considered their priorities." },
  score_evidence: Object.fromEntries(
    fields.map((field) => [field, "I would ask what matters most to them."]),
  ),
});
describe("Evidence-grounded feedback", () => {
  const evidence=[{index:1,question:'How would you respond to this concern?',studentAnswer:'I would ask what matters most to them.'}];
  const coaching=()=>({question_index:1,original_quote:'I would ask what matters most to them.',improved_answer:'What is worrying you most about this? I would listen to their answer before offering a next step.',why:'An open question makes the listening visible.',structure:['Acknowledge the concern.','Ask what matters to them.','Agree a realistic next step.']});
  it('keeps a grounded rewrite attached to its actual station',()=>{
    expect(groundAnswerCoaching(coaching(),evidence,transcript)).toEqual(coaching());
    const format=assessmentResponseFormat('medicine',true);
    expect((format.json_schema.schema.properties.detailed_feedback as any).required).toContain('answer_coaching');
    expect((assessmentResponseFormat('elevenplus').json_schema.schema.properties.detailed_feedback as any).properties).not.toHaveProperty('answer_coaching');
  });
  it.each([
    {original_quote:'I would listen carefully.'},
    {original_quote:'I treated the patient myself.'},
    {question_index:2},
    {structure:['One generic tip.']},
    {improved_answer:'x'.repeat(901)},
  ])('discards invented, cross-station or malformed coaching %j',change=>{
    expect(groundAnswerCoaching({...coaching(),...change},evidence,transcript)).toBeNull();
  });
  it('rejects a real quote from another station and masked clarification',()=>{
    expect(groundAnswerCoaching({...coaching(),original_quote:'Then I would check with the organiser.'},evidence,transcript)).toBeNull();
    const clarification='Sorry, what is the question?';
    expect(groundAnswerCoaching({...coaching(),original_quote:clarification},[{...evidence[0],studentAnswer:clarification}],assessmentTranscript('Student: '+clarification,()=>true))).toBeNull();
  });
  it('allows a structure without pretending an unanswered question was answered',()=>{
    const guide={...coaching(),original_quote:null,improved_answer:null};
    expect(groundAnswerCoaching(guide,[{...evidence[0],studentAnswer:''}],'Interviewer: Your task.')).toEqual(guide);
  });
  it("excludes clarification from assessment without changing highlight positions", () => {
    const original =
      transcript +
      "\nStudent: Sorry, what's the question?\nInterviewer: Here is the task.\nStudent: I would check the evidence.";
    const masked = assessmentTranscript(original, asksToClarifyTask);
    expect(masked.length).toBe(original.length);
    expect(masked).not.toContain("Sorry, what's the question?");
    const result = groundedAnnotations(masked, [
      {
        quote: "Sorry, what's the question?",
        category: "development",
        explanation: "Invalid criticism",
      },
      {
        quote: "I would check the evidence.",
        category: "strength",
        explanation: "Checks evidence",
      },
    ]);
    expect(result).toHaveLength(1);
    expect(original.slice(result[0].start, result[0].end)).toBe(
      "I would check the evidence.",
    );
    const data = assessment();
    data.score_evidence[fields[0]] = "Sorry, what's the question?";
    expect(groundAssessment(data, "medicine", masked)[fields[0]]).toBeNull();
  });
  it("computes a complete total from validated scores, ignoring a supplied total", () => {
    const data = groundAssessment(
      { ...assessment(), total_score: 100 },
      "medicine",
      transcript,
    );
    expect(data.total_score).toBe(12);
    expect(Object.keys(data.detailed_feedback.evidence_quotes)).toHaveLength(4);
  });
  it("caps, rather than nulls, the score when exactly one station was skipped or left open", () => {
    const data = assessment();
    for (const field of fields) data[field] = 5; // a perfect 20/20 run except for the gap below
    const evidenceLog = [
      { index: 1, outcome: "assessed" },
      { index: 2, outcome: "assessed" },
      { index: 3, outcome: "skipped", topic: "ethics-scenarios" },
      { index: 4, outcome: "assessed" },
      { index: 5, outcome: "assessed" },
    ];
    const result = groundAssessment(data, "medicine", transcript, evidenceLog, 5);
    // 20/20 raw, but one of five stations (worth 4 points) earned no marks: capped at 16/20.
    expect(result.total_score).toBe(16);
    expect(result.detailed_feedback.completion_note).toContain("16/20");
    expect(result.detailed_feedback.completion_note).toContain("Q3 (ethics scenarios)");
  });
  it("still scores — and clearly explains — an interview that ended well before the last station", () => {
    const data = assessment();
    for (const field of fields) data[field] = 5;
    const evidenceLog = [
      { index: 1, outcome: "assessed" },
      { index: 2, outcome: "assessed" },
    ];
    const result = groundAssessment(data, "medicine", transcript, evidenceLog, 5);
    // Only 2 of 5 stations reached: capped at 20 - 3*4 = 8/20, never a bare null/no-score result.
    expect(result.total_score).toBe(8);
    expect(result.detailed_feedback.completion_note).toContain("ended early");
    expect(result.detailed_feedback.completion_note).toContain("final 3 stations");
  });
  it("leaves a fully-completed interview's scoring untouched (no evidence/targetQuestions supplied)", () => {
    const data = { ...assessment(), total_score: 999 };
    const result = groundAssessment(data, "medicine", transcript);
    expect(result.total_score).toBe(12);
    expect(result.detailed_feedback.completion_note).toBeUndefined();
  });
  it("does not turn an unobserved skill into zero or an incomplete total into an admission band", () => {
    const data = assessment();
    data[fields[3]] = null;
    const result = groundAssessment(data, "medicine", transcript);
    expect(result.total_score).toBeNull();
    expect(result[fields[3]]).toBeNull();
    expect(result.detailed_feedback.clarity_of_thought).toContain(
      "Not assessed",
    );
    expect(result.detailed_feedback.band_assessment).toContain(
      "Partial assessment",
    );
  });
  it("rejects invented quotes and interviewer quotes as scoring evidence", () => {
    const data = assessment();
    data.score_evidence[fields[0]] = "I would listen carefully.";
    data.score_evidence[fields[1]] = "I was calm and confident.";
    const result = groundAssessment(data, "medicine", transcript);
    expect(result[fields[0]]).toBeNull();
    expect(result[fields[1]]).toBeNull();
  });
  it.each([-1, 6, "3", undefined, NaN])(
    "does not accept malformed score %s",
    (score) => {
      expect(() =>
        groundAssessment(
          { ...assessment(), [fields[0]]: score },
          "medicine",
          transcript,
        ),
      ).toThrow("Invalid");
    },
  );
  it("keeps valid zero evidence distinct from no assessment", () => {
    expect(
      groundAssessment(
        { ...assessment(), [fields[0]]: 0 },
        "medicine",
        transcript,
      )[fields[0]],
    ).toBe(0);
  });
  it("finds exact student quotes across consecutive turns and discards incorrect categories and duplicates", () => {
    const quote = "check with the organiser";
    const raw = [
      {
        quote,
        category: "development",
        explanation: "Make your next step specific.",
        start: 0,
        end: 10,
      },
      { quote, category: "development", explanation: "Duplicate" },
      {
        quote: "I would listen carefully.",
        category: "strength",
        explanation: "Interviewer words",
      },
      { quote, category: "fluency", explanation: "Assumed speaking speed" },
      {
        quote: "not in the transcript",
        category: "strength",
        explanation: "Invented",
      },
    ];
    const result = groundedAnnotations(transcript, raw);
    expect(result).toHaveLength(1);
    expect(transcript.slice(result[0].start, result[0].end)).toBe(quote);
  });
  it("requires evidence and nullable score fields in the provider schema for both rubrics", () => {
    for (const subject of ["medicine", "elevenplus"]) {
      const format = assessmentResponseFormat(subject);
      expect(format.json_schema.strict).toBe(true);
      const schema = format.json_schema.schema;
      expect(schema.required).toContain("score_evidence");
      expect(schema.additionalProperties).toBe(false);
      for (const field of assessmentFields(subject))
        expect(schema.properties[field]).toMatchObject({
          type: ["number", "null"],
        });
    }
  });
});
