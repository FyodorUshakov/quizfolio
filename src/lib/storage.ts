import { DEMO_BANK, DEMO_COURSE_ID } from '../data/demoBank';
import type { CourseBank, CourseUserData, PracticeSession } from '../types/zhixu';
import { createEmptyUserData } from './spacedRepetition';

const BANKS_KEY = 'zhixu.studio.banks.v1';
const DATA_PREFIX = 'zhixu.studio.data.v1:';
const SESSION_PREFIX = 'zhixu.studio.session.v1:';

export function loadAllBanks(): CourseBank[] {
  try {
    const raw = localStorage.getItem(BANKS_KEY);
    if (!raw) {
      const initial = [DEMO_BANK];
      localStorage.setItem(BANKS_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as CourseBank[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // fallback to demo bank
  }
  return [DEMO_BANK];
}

export function saveAllBanks(banks: CourseBank[]): void {
  try {
    localStorage.setItem(BANKS_KEY, JSON.stringify(banks));
  } catch {
    // storage quota error handled gracefully
  }
}

export function upsertBank(banks: CourseBank[], nextBank: CourseBank): CourseBank[] {
  const idx = banks.findIndex((b) => b.id === nextBank.id);
  const updated =
    idx >= 0
      ? banks.map((b, i) => (i === idx ? { ...nextBank, updatedAt: Date.now() } : b))
      : [...banks, { ...nextBank, updatedAt: Date.now() }];
  saveAllBanks(updated);
  return updated;
}

export function deleteBank(banks: CourseBank[], bankId: string): CourseBank[] {
  const updated = banks.filter((b) => b.id !== bankId);
  saveAllBanks(updated);
  try {
    localStorage.removeItem(`${DATA_PREFIX}${bankId}`);
    localStorage.removeItem(`${SESSION_PREFIX}${bankId}`);
  } catch {
    // ignore
  }
  return updated;
}

export function restoreDemoBank(banks: CourseBank[]): CourseBank[] {
  const filtered = banks.filter((b) => b.id !== DEMO_COURSE_ID);
  const updated = [DEMO_BANK, ...filtered];
  saveAllBanks(updated);
  return updated;
}

export function loadCourseData(courseId: string): CourseUserData {
  try {
    const raw = localStorage.getItem(`${DATA_PREFIX}${courseId}`);
    if (!raw) return createEmptyUserData();
    const parsed = JSON.parse(raw) as Partial<CourseUserData>;
    return {
      records: parsed.records ?? {},
      stars: Array.isArray(parsed.stars) ? parsed.stars : [],
      flags: Array.isArray(parsed.flags) ? parsed.flags : [],
      eliminated: parsed.eliminated ?? {},
      theme: parsed.theme,
    };
  } catch {
    return createEmptyUserData();
  }
}

export function saveCourseData(courseId: string, data: CourseUserData): void {
  try {
    localStorage.setItem(`${DATA_PREFIX}${courseId}`, JSON.stringify(data));
  } catch {
    // ignore
  }
}

export function loadCourseSession(courseId: string): PracticeSession | null {
  try {
    const raw = localStorage.getItem(`${SESSION_PREFIX}${courseId}`);
    if (!raw) return null;
    return JSON.parse(raw) as PracticeSession;
  } catch {
    return null;
  }
}

export function saveCourseSession(courseId: string, session: PracticeSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(`${SESSION_PREFIX}${courseId}`);
    } else {
      localStorage.setItem(`${SESSION_PREFIX}${courseId}`, JSON.stringify(session));
    }
  } catch {
    // ignore
  }
}

export function downloadTextFile(filename: string, content: string, mime = 'application/json;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
