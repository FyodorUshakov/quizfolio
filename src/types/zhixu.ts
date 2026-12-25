export type QuestionType = 'A1' | 'A2' | 'A3' | 'B' | '简答题' | '案例分析题' | '论述题';

export interface ScoringPoint {
  text: string;
  score: number;
}

export interface ChapterMeta {
  name: string;
  weight?: number;
}

export interface SyllabusPoint {
  id: string;
  chapter: string;
  topic?: string;
  knowledgePoint: string;
  importance?: '核心' | '重要' | '一般' | string;
  level?: '掌握' | '熟悉' | '了解' | string;
  syllabusReference?: string;
  frequency?: '高频' | '中频' | '低频' | string;
  frequencyBasis?: string;
}

export interface Question {
  id: string;
  questionType: QuestionType | string;
  points: number;
  subject?: string;
  difficulty?: string;
  stem: string;
  group?: string;
  caseStem?: string;
  options?: Record<string, string>;
  answer?: string;
  optionAnalysis?: Record<string, string>;
  explanation?: string;
  commonMistakes?: string;
  reference?: string;
  referenceUrl?: string;
  tags?: string[];
  scoringPoints?: ScoringPoint[];
  clinicalNote?: string;
  pointId?: string;
  chapter: string;
  topic?: string;
  knowledgePoint?: string;
  highFrequency?: boolean;
}

export interface ExamSlot {
  type: string;
  count: number;
  points: number;
}

export interface ExamConfig {
  minutes: number;
  slots: ExamSlot[];
  percent?: Record<string, number>;
}

export interface CourseBank {
  id: string;
  format: 'zhixu.custom.v1' | string;
  name: string;
  version?: number;
  subject: string;
  subtitle?: string;
  isBuiltin?: boolean;
  chapters: ChapterMeta[];
  syllabus: SyllabusPoint[];
  questions: Question[];
  exam?: ExamConfig;
  updatedAt?: number;
}

export interface QuestionRecord {
  attempts: number;
  correctCount: number;
  wrongStreak: number;
  correctStreak: number;
  lastScore: number;
  maxScore: number;
  lastAnswer?: string;
  lastCheckedPoints?: number[];
  lastAttemptAt: number;
  nextReviewAt: number;
  intervalDays: number;
}

export interface CourseUserData {
  records: Record<string, QuestionRecord>;
  stars: string[];
  flags: string[];
  eliminated: Record<string, string[]>;
  theme?: ThemePreference;
}

export interface ZhixuExportPayload {
  bank?: CourseBank;
  data?: Partial<CourseUserData>;
}

export interface CourseBackupEntry {
  bank: CourseBank;
  data?: Partial<CourseUserData>;
  session?: PracticeSession | null;
}

export interface ZhixuWorkspaceBackupPayload {
  format: 'zhixu.workspace.v1';
  version: 1;
  exportedAt: number;
  theme?: ThemePreference;
  courses: CourseBackupEntry[];
}

export type ThemePreference = 'system' | 'light' | 'dark';

export type WorkspaceTab =
  | 'home'
  | 'review'
  | 'syllabus'
  | 'chapter'
  | 'highFreq'
  | 'random'
  | 'mistakes'
  | 'favorites'
  | 'cases'
  | 'subjective'
  | 'exam'
  | 'settings';

export type LibraryTab = 'manage' | 'import' | 'make' | 'ai';

export interface PracticeSession {
  id: string;
  modeKey?: string;
  modeLabel: string;
  isExam: boolean;
  questionIds: string[];
  currentIndex: number;
  answers: Record<string, string>;
  checkedScoringPoints: Record<string, number[]>;
  submittedIds: Record<string, boolean>;
  examSubmitted?: boolean;
  completed?: boolean;
  startedAt: number;
  updatedAt?: number;
  durationMinutes?: number;
}

export function isObjectiveQuestion(q: Question): boolean {
  if (q.options && Object.keys(q.options).length > 0) return true;
  return ['A1', 'A2', 'A3', 'B'].includes(q.questionType);
}
