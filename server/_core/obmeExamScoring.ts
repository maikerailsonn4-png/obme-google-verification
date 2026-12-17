export type ExamAnswerMap = Record<string, number>;
export type ExamGradeStatus = "correct" | "incorrect" | "unanswered";
export type GradedQuestion = {
  questionNumber: number;
  selectedIndex: number | null;
  correctIndex: number;
  status: ExamGradeStatus;
};
export type ExamGrade = {
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  totalQuestions: number;
  points: number;
  maxPoints: number;
  percentage: number;
  questions: GradedQuestion[];
};

type Level = "1" | "2" | "3";

// Gabarito recebido pela organização. Mantido somente no código do servidor;
// nunca é importado pelo cliente nem incluído nos catálogos públicos.
const answerLetters: Record<Level, readonly string[]> = {
  "1": ["B", "D", "A", "D", "E", "C", "B", "A", "E", "C", "D", "A", "B", "E", "C", "B", "D", "A", "C", "E"],
  "2": ["D", "B", "E", "D", "A", "C", "B", "D", "A", "E", "B", "C", "A", "D", "E", "C", "E", "B", "D", "A"],
  "3": ["B", "A", "D", "C", "A", "E", "D", "B", "C", "E", "B", "E", "D", "C", "A", "D", "A", "C", "B", "E"],
};

export function gradeExam(level: string, answers: ExamAnswerMap): ExamGrade {
  if (!(level in answerLetters)) throw new Error("Nível inválido para correção.");
  const key = answerLetters[level as Level];
  const questions = key.map((letter, index): GradedQuestion => {
    const selected = answers[String(index + 1)];
    const selectedIndex = Number.isInteger(selected) && selected >= 0 && selected <= 4 ? selected : null;
    const correctIndex = letter.charCodeAt(0) - 65;
    return {
      questionNumber: index + 1,
      selectedIndex,
      correctIndex,
      status: selectedIndex === null ? "unanswered" : selectedIndex === correctIndex ? "correct" : "incorrect",
    };
  });
  const correctCount = questions.filter((question) => question.status === "correct").length;
  const incorrectCount = questions.filter((question) => question.status === "incorrect").length;
  const unansweredCount = questions.filter((question) => question.status === "unanswered").length;
  const totalQuestions = questions.length;
  return {
    correctCount,
    incorrectCount,
    unansweredCount,
    totalQuestions,
    points: correctCount,
    maxPoints: totalQuestions,
    percentage: Math.round((correctCount / totalQuestions) * 10000) / 100,
    questions,
  };
}
