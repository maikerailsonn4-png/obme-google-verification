import { describe, expect, it } from "vitest";
import catalog from "../shared/obmeExams.json";

describe("catálogo de provas digitais OBME", () => {
  it("contém três níveis com 20 questões numeradas e cinco opções cada", () => {
    expect(catalog.levels).toHaveLength(3);
    for (const [index, level] of catalog.levels.entries()) {
      expect(level.level).toBe(index + 1);
      expect(level.questions).toHaveLength(20);
      expect(level.questions.map((question) => question.number)).toEqual(
        Array.from({ length: 20 }, (_, questionIndex) => questionIndex + 1),
      );
      for (const question of level.questions) {
        expect(question.prompt.trim().length).toBeGreaterThan(0);
        expect(question.options).toHaveLength(5);
        expect(question.options.every((option) => option.trim().length > 0)).toBe(true);
      }
    }
  });
});
