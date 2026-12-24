import { DEMO_BANK, DEMO_COURSE_ID } from '../data/demoBank';
import type {
  CourseBackupEntry,
  CourseBank,
  CourseUserData,
  PracticeSession,
  ThemePreference,
  ZhixuWorkspaceBackupPayload,
} from '../types/zhixu';
import {
  normalizeCourseBank,
  normalizeCourseUserData,
  normalizePracticeSession,
} from './bankParser';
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
      let changed = false;
      const normalized = parsed.map((bank) => {
        const res = normalizeCourseBank(bank);
        if (res.changed) changed = true;
        return res.bank;
      });
      if (changed) {
        saveAllBanks(normalized);
      }
      return normalized;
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
  const normalizedBank = normalizeCourseBank(nextBank).bank;
  const idx = banks.findIndex((b) => b.id === normalizedBank.id);
  const updated =
    idx >= 0
      ? banks.map((b, i) => (i === idx ? { ...normalizedBank, updatedAt: Date.now() } : b))
      : [...banks, { ...normalizedBank, updatedAt: Date.now() }];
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

export function loadCourseData(courseId: string, bank?: CourseBank): CourseUserData {
  try {
    const raw = localStorage.getItem(`${DATA_PREFIX}${courseId}`);
    if (!raw) return createEmptyUserData();
    const parsed = JSON.parse(raw) as Partial<CourseUserData>;
    const data: CourseUserData = {
      records: parsed.records ?? {},
      stars: Array.isArray(parsed.stars) ? parsed.stars : [],
      flags: Array.isArray(parsed.flags) ? parsed.flags : [],
      eliminated: parsed.eliminated ?? {},
      theme: parsed.theme,
    };

    const { data: normalized, changed } = normalizeCourseUserData(data, bank);
    if (changed) {
      saveCourseData(courseId, normalized);
    }
    return normalized;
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

export function mergeCourseUserData(
  existing: CourseUserData,
  incoming: Partial<CourseUserData>,
  bank?: CourseBank,
): CourseUserData {
  const mergedRecords: CourseUserData['records'] = { ...existing.records };
  for (const [qId, rec] of Object.entries(incoming.records ?? {})) {
    const prev = mergedRecords[qId];
    if (!prev || (rec.lastAttemptAt ?? 0) >= (prev.lastAttemptAt ?? 0)) {
      mergedRecords[qId] = rec;
    }
  }

  const mergedEliminated: Record<string, string[]> = { ...existing.eliminated };
  for (const [qId, letters] of Object.entries(incoming.eliminated ?? {})) {
    if (!Array.isArray(letters)) continue;
    const combined = Array.from(new Set([...(mergedEliminated[qId] ?? []), ...letters]));
    if (combined.length > 0) mergedEliminated[qId] = combined;
  }

  const merged: CourseUserData = {
    records: mergedRecords,
    stars: Array.from(new Set([...existing.stars, ...(incoming.stars ?? [])])),
    flags: Array.from(new Set([...existing.flags, ...(incoming.flags ?? [])])),
    eliminated: mergedEliminated,
    theme: incoming.theme ?? existing.theme,
  };

  return normalizeCourseUserData(merged, bank).data;
}

export function loadCourseSession(courseId: string, bank?: CourseBank): PracticeSession | null {
  try {
    const raw = localStorage.getItem(`${SESSION_PREFIX}${courseId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    const { session, changed } = normalizePracticeSession(parsed, bank);
    if (changed && session) {
      saveCourseSession(courseId, session);
    }
    return session;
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

export function buildWorkspaceBackupPayload(
  banks: CourseBank[],
  theme?: ThemePreference,
): ZhixuWorkspaceBackupPayload {
  const courses: CourseBackupEntry[] = banks.map((rawBank) => {
    const bank = normalizeCourseBank(rawBank).bank;
    const data = loadCourseData(bank.id, bank);
    const session = loadCourseSession(bank.id, bank);
    return {
      bank,
      data,
      session: session ?? undefined,
    };
  });

  return {
    format: 'zhixu.workspace.v1',
    version: 1,
    exportedAt: Date.now(),
    theme,
    courses,
  };
}

export interface BatchImportSummary {
  banks: CourseBank[];
  importedCourseCount: number;
  totalQuestions: number;
  restoredDataCount: number;
  restoredSessionCount: number;
}

export function importCoursesBatch(
  existingBanks: CourseBank[],
  entries: CourseBackupEntry[],
): BatchImportSummary {
  let nextBanks = [...existingBanks];
  let totalQuestions = 0;
  let restoredDataCount = 0;
  let restoredSessionCount = 0;
  const seenIds = new Set<string>();

  for (const entry of entries) {
    const bank = normalizeCourseBank(entry.bank).bank;
    const idx = nextBanks.findIndex((b) => b.id === bank.id);
    const stamped: CourseBank = { ...bank, updatedAt: Date.now() };
    if (idx >= 0) {
      nextBanks = nextBanks.map((b, i) => (i === idx ? stamped : b));
    } else {
      nextBanks = [...nextBanks, stamped];
    }

    if (!seenIds.has(bank.id)) {
      seenIds.add(bank.id);
      totalQuestions += bank.questions.length;
    }

    if (entry.data) {
      const existingData = loadCourseData(bank.id, bank);
      const merged = mergeCourseUserData(existingData, entry.data, bank);
      saveCourseData(bank.id, merged);
      restoredDataCount += 1;
    }

    if (entry.session) {
      const normalized = normalizePracticeSession(entry.session, bank).session;
      if (normalized) {
        const existingSession = loadCourseSession(bank.id, bank);
        if (!existingSession || (normalized.startedAt ?? 0) >= (existingSession.startedAt ?? 0)) {
          saveCourseSession(bank.id, normalized);
          restoredSessionCount += 1;
        }
      }
    }
  }

  saveAllBanks(nextBanks);

  return {
    banks: nextBanks,
    importedCourseCount: seenIds.size,
    totalQuestions,
    restoredDataCount,
    restoredSessionCount,
  };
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
