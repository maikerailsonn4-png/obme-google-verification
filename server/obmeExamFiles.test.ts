import { describe, expect, it } from "vitest";
import examCatalog from "../shared/obmeExams.json";
import { parseQuestionNumber, questionNumberFromCalculationFileName } from "../shared/obmeExamFiles";

describe("OBME calculation file metadata", () => {
  it("accepts a valid question number in each exam level", () => {
    for (const level of examCatalog.levels) {
      const question = level.questions[0];
      expect(parseQuestionNumber(String(question.number), level.questions.map((item) => item.number))).toBe(question.number);
    }
  });

  it("rejects missing, malformed and out-of-range question numbers", () => {
    expect(parseQuestionNumber(undefined, [1, 2])).toBeNull();
    expect(parseQuestionNumber("0", [1, 2])).toBeNull();
    expect(parseQuestionNumber("1.5", [1, 2])).toBeNull();
    expect(parseQuestionNumber("3", [1, 2])).toBeNull();
  });

  it("recovers the question number from server-generated filenames and leaves legacy files unassigned", () => {
    expect(questionNumberFromCalculationFileName("Questao-12-Calculo-3.png")).toBe(12);
    expect(questionNumberFromCalculationFileName("Questao-2-Calculo-1.pdf")).toBe(2);
    expect(questionNumberFromCalculationFileName("Calculo-1.jpg")).toBeNull();
  });
});
