import type {
  CourseBank,
  CourseUserData,
  Question,
  QuestionRecord,
  SyllabusPoint,
} from '../types/zhixu';
import { isObjectiveQuestion } from '../types/zhixu';

const DAY_MS = 24 * 60 * 60 * 1000;

export function createEmptyUserData(): CourseUserData {
  return {
    records: {},
    stars: [],
    flags: [],
    eliminated: {},
  };
}

export function updateRecordOnSubmit(
  prev: QuestionRecord | undefined,
  question: Question,
  score: number,
  answer?: string,
  checkedPoints?: number[],
  now = Date.now(),
): QuestionRecord {
  const maxScore = question.points || 1;
  const isFull = score >= maxScore - 0.001;
  const attempts = (prev?.attempts ?? 0) + 1;
  const correctCount = (prev?.correctCount ?? 0) + (isFull ? 1 : 0);
  const wrongStreak = isFull ? 0 : (prev?.wrongStreak ?? 0) + 1;
  const correctStreak = isFull ? (prev?.correctStreak ?? 0) + 1 : 0;

  let intervalDays: number;
  if (!isFull) {
    intervalDays = wrongStreak >= 2 ? 0.5 : 1;
  } else if (correctStreak === 1) {
    intervalDays = 1;
  } else if (correctStreak === 2) {
    intervalDays = 3;
  } else if (correctStreak === 3) {
    intervalDays = 7;
  } else {
    intervalDays = Math.min(30, Math.round((prev?.intervalDays ?? 7) * 1.8));
  }

  return {
    attempts,
    correctCount,
    wrongStreak,
    correctStreak,
    lastScore: score,
    maxScore,
    lastAnswer: answer,
    lastCheckedPoints: checkedPoints,
    lastAttemptAt: now,
    nextReviewAt: now + intervalDays * DAY_MS,
    intervalDays,
  };
}

export interface CourseMetrics {
  totalQuestions: number;
  attemptedCount: number;
  completionRate: number;
  objectiveAttempted: number;
  objectiveCorrect: number;
  objectiveAccuracy: number;
  mistakeIds: string[];
  dueIds: string[];
  weakIds: string[];
  masteredIds: string[];
  highFreqIds: string[];
  caseIds: string[];
  subjectiveIds: string[];
  syllabusTotal: number;
  syllabusCovered: number;
  syllabusPracticed: number;
  syllabusWeak: number;
  syllabusMastered: number;
}

export function isQuestionWeak(rec: QuestionRecord | undefined): boolean {
  if (!rec) return false;
  return rec.lastScore < rec.maxScore - 0.001 || rec.wrongStreak > 0;
}

export function isQuestionMastered(rec: QuestionRecord | undefined): boolean {
  if (!rec) return false;
  return rec.lastScore >= rec.maxScore - 0.001 && rec.correctStreak >= 2;
}

export function isQuestionDue(rec: QuestionRecord | undefined, now = Date.now()): boolean {
  if (!rec) return false;
  return rec.nextReviewAt <= now;
}

export function computeCourseMetrics(
  bank: CourseBank,
  data: CourseUserData,
  now = Date.now(),
): CourseMetrics {
  const questions = bank.questions;
  let attemptedCount = 0;
  let objectiveAttempted = 0;
  let objectiveCorrect = 0;
  const mistakeIds: string[] = [];
  const dueIds: string[] = [];
  const weakIds: string[] = [];
  const masteredIds: string[] = [];
  const highFreqIds: string[] = [];
  const caseIds: string[] = [];
  const subjectiveIds: string[] = [];

  const syllabusPointMap = new Map<string, SyllabusPoint>();
  for (const sp of bank.syllabus) {
    syllabusPointMap.set(sp.id, sp);
  }

  const questionsByPoint = new Map<string, Question[]>();

  for (const q of questions) {
    const rec = data.records[q.id];
    const obj = isObjectiveQuestion(q);
    if (rec && rec.attempts > 0) {
      attemptedCount += 1;
      if (obj) {
        objectiveAttempted += 1;
        if (rec.lastScore >= rec.maxScore - 0.001) {
          objectiveCorrect += 1;
        }
      }
      if (rec.lastScore < rec.maxScore - 0.001) {
        mistakeIds.push(q.id);
      }
      if (isQuestionDue(rec, now)) {
        dueIds.push(q.id);
      }
      if (isQuestionWeak(rec)) {
        weakIds.push(q.id);
      } else if (isQuestionMastered(rec)) {
        masteredIds.push(q.id);
      }
    }

    const sp = q.pointId ? syllabusPointMap.get(q.pointId) : undefined;
    if (q.highFrequency || sp?.frequency === '高频' || sp?.importance === '核心') {
      highFreqIds.push(q.id);
    }
    if (q.questionType === 'A3' || q.questionType === '案例分析题' || q.caseStem) {
      caseIds.push(q.id);
    }
    if (!obj) {
      subjectiveIds.push(q.id);
    }

    if (q.pointId) {
      const list = questionsByPoint.get(q.pointId) ?? [];
      list.push(q);
      questionsByPoint.set(q.pointId, list);
    }
  }

  let syllabusCovered = 0;
  let syllabusPracticed = 0;
  let syllabusWeak = 0;
  let syllabusMastered = 0;

  for (const sp of bank.syllabus) {
    const qs = questionsByPoint.get(sp.id) ?? [];
    if (qs.length > 0) syllabusCovered += 1;
    const recs = qs.map((q) => data.records[q.id]).filter((r): r is QuestionRecord => !!r && r.attempts > 0);
    if (recs.length > 0) {
      syllabusPracticed += 1;
      if (recs.some((r) => isQuestionWeak(r))) {
        syllabusWeak += 1;
      } else if (recs.every((r) => isQuestionMastered(r))) {
        syllabusMastered += 1;
      }
    }
  }

  return {
    totalQuestions: questions.length,
    attemptedCount,
    completionRate: questions.length ? Math.round((attemptedCount / questions.length) * 100) : 0,
    objectiveAttempted,
    objectiveCorrect,
    objectiveAccuracy: objectiveAttempted ? Math.round((objectiveCorrect / objectiveAttempted) * 100) : 0,
    mistakeIds,
    dueIds,
    weakIds,
    masteredIds,
    highFreqIds,
    caseIds,
    subjectiveIds,
    syllabusTotal: bank.syllabus.length,
    syllabusCovered,
    syllabusPracticed,
    syllabusWeak,
    syllabusMastered,
  };
}

export function getReviewQueue(bank: CourseBank, data: CourseUserData, now = Date.now()): Question[] {
  const spMap = new Map(bank.syllabus.map((s) => [s.id, s]));
  return [...bank.questions]
    .filter((q) => {
      const r = data.records[q.id];
      return r && r.attempts > 0;
    })
    .sort((a, b) => {
      const ra = data.records[a.id];
      const rb = data.records[b.id];
      const scoreItem = (q: Question, r: QuestionRecord) => {
        let priority = 0;
        if (r.nextReviewAt <= now) priority += 100;
        if (r.lastScore < r.maxScore - 0.001) priority += 60;
        priority += r.wrongStreak * 25;
        const sp = q.pointId ? spMap.get(q.pointId) : undefined;
        if (sp?.importance === '核心' || q.highFrequency) priority += 15;
        return priority - r.intervalDays;
      };
      return scoreItem(b, rb) - scoreItem(a, ra);
    });
}
