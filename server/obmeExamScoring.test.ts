import { describe, expect, it } from "vitest";
import { gradeExam } from "./_core/obmeExamScoring";

const indexes = (letters: string) => Object.fromEntries(letters.split("").map((letter, index) => [String(index + 1), letter.charCodeAt(0) - 65]));

const keys = {
  "1": "BDADE CBAEC DABECB DAC E".replace(/\s/g, ""),
  "2": "DBEDACBDAEBCAD ECEBDA".replace(/\s/g, ""),
  "3": "BADCAEDBCEBEDCADACBE",
};

describe("admin-only exam scoring", () => {
  it("scores all 20 answers in each level from the supplied answer key", () => {
    for (const [level, key] of Object.entries(keys)) {
      const result = gradeExam(level, indexes(key));
      expect(result.correctCount).toBe(20);
      expect(result.incorrectCount).toBe(0);
      expect(result.unansweredCount).toBe(0);
      expect(result.points).toBe(20);
      expect(result.percentage).toBe(100);
    }
  });

  it("counts incorrect and unanswered questions separately", () => {
    const result = gradeExam("3", { "1": 1, "2": 1, "3": 3 });
    expect(result.correctCount).toBe(2);
    expect(result.incorrectCount).toBe(1);
    expect(result.unansweredCount).toBe(17);
    expect(result.questions[0].status).toBe("correct");
    expect(result.questions[1].status).toBe("incorrect");
    expect(result.questions[2].status).toBe("correct");
  });

  it("regrades answer maps persisted by earlier attempts when read later", () => {
    const earlierAnswers = indexes(keys["1"]);
    earlierAnswers["1"] = 0;
    delete earlierAnswers["20"];
    const answersReadFromStorage = JSON.parse(JSON.stringify(earlierAnswers)) as Record<string, number>;
    const result = gradeExam("1", answersReadFromStorage);
    expect(result.correctCount).toBe(18);
    expect(result.incorrectCount).toBe(1);
    expect(result.unansweredCount).toBe(1);
    expect(result.questions[0].status).toBe("incorrect");
    expect(result.questions[19].status).toBe("unanswered");
  });

  it("does not accept unsupported levels", () => {
    expect(() => gradeExam("4", {})).toThrow("Nível inválido para correção.");
  });
});
