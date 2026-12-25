import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmDialog } from './components/ConfirmDialog';
import { CourseLobby } from './components/CourseLobby';
import { LibraryStudio } from './components/LibraryStudio';
import { ModeListView, MockExamSetupView, RandomSetupView } from './components/PracticeViews';
import { QuestionSolver } from './components/QuestionSolver';
import { ReviewPlanView, SyllabusView } from './components/ReviewAndSyllabusViews';
import { SettingsView } from './components/SettingsView';
import { StudyHome } from './components/StudyHome';
import { WorkspaceShell } from './components/WorkspaceShell';
import { COPY } from './config/copy';
import { buildExportJson, parseAndValidateJsonImport } from './lib/bankParser';
import {
  computeCourseMetrics,
  createEmptyUserData,
  updateRecordOnSubmit,
} from './lib/spacedRepetition';
import {
  buildWorkspaceBackupPayload,
  clearCourseModeSessions,
  deleteBank,
  downloadTextFile,
  getResumeQuestionIndex,
  hasMeaningfulSessionProgress,
  hasUnsavedSessionDraft,
  importCoursesBatch,
  isSameQuestionList,
  isSessionFinished,
  loadAllBanks,
  loadCourseData,
  loadCourseModeSession,
  loadCourseSession,
  mergeCourseUserData,
  restoreDemoBank,
  saveCourseData,
  saveCourseModeSession,
  saveCourseSession,
  upsertBank,
} from './lib/storage';
import { initPwa } from './lib/pwa';
import {
  applyThemePreference,
  getSavedTheme,
  getSystemPrefersDark,
  subscribeThemeSync,
  toggleQuickTheme,
} from './lib/theme';
import type {
  CourseBackupEntry,
  CourseBank,
  CourseUserData,
  LibraryTab,
  PracticeSession,
  Question,
  ThemePreference,
  WorkspaceTab,
} from './types/zhixu';

type AppRoute =
  | { view: 'lobby' }
  | { view: 'library'; tab: LibraryTab }
  | { view: 'course'; courseId: string; tab: WorkspaceTab; solving: boolean };

interface PendingPractice {
  label: string;
  modeKey?: string;
  questionIds: string[];
  isExam: boolean;
  durationMinutes?: number;
  autoSeekUnattempted?: boolean;
}

export function App() {
  const [banks, setBanks] = useState<CourseBank[]>(() => loadAllBanks());
  const [route, setRoute] = useState<AppRoute>({ view: 'lobby' });
  const [theme, setTheme] = useState<ThemePreference>(() => getSavedTheme());
  const [systemDark, setSystemDark] = useState<boolean>(() => getSystemPrefersDark());

  const [courseData, setCourseData] = useState<CourseUserData>(() => createEmptyUserData());
  const [activeSession, setActiveSession] = useState<PracticeSession | null>(null);
  const [pendingPractice, setPendingPractice] = useState<PendingPractice | null>(null);
  const [pwaApplyUpdate, setPwaApplyUpdate] = useState<(() => void) | null>(null);
  const [toastMsg, setToastMsg] = useState('');
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    initPwa((applyUpdate) => {
      setPwaApplyUpdate(() => applyUpdate);
    });
  }, []);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg('');
      toastTimerRef.current = null;
    }, 2200);
  }, []);

  // Sync system dark mode preference & cross-tab storage
  useEffect(() => {
    applyThemePreference(theme);
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onMqChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq?.addEventListener('change', onMqChange);
    const unsub = subscribeThemeSync((next) => setTheme(next));
    return () => {
      mq?.removeEventListener('change', onMqChange);
      unsub();
    };
  }, [theme]);

  const isDarkRendered = theme === 'system' ? systemDark : theme === 'dark';

  const activeBank = useMemo(() => {
    if (route.view !== 'course') return null;
    return banks.find((b) => b.id === route.courseId) ?? null;
  }, [banks, route]);

  // Load course user data & draft session when entering a course
  useEffect(() => {
    if (route.view === 'course') {
      const targetBank = banks.find((b) => b.id === route.courseId);
      setCourseData(loadCourseData(route.courseId, targetBank));
      setActiveSession(loadCourseSession(route.courseId, targetBank));
    }
  }, [route.view === 'course' ? route.courseId : '']);

  // Keep document title updated
  useEffect(() => {
    if (route.view === 'course' && activeBank) {
      document.title = `${COPY.brand.name} · ${activeBank.subject}`;
    } else if (route.view === 'library') {
      document.title = `${COPY.brand.name} · ${COPY.library.heading}`;
    } else {
      document.title = COPY.brand.lobbyTitle;
    }
  }, [activeBank, route.view]);

  const handleChangeTheme = (next: ThemePreference) => {
    setTheme(next);
    applyThemePreference(next);
  };

  const handleToggleQuickTheme = () => {
    const next = toggleQuickTheme(theme);
    setTheme(next);
  };

  const persistCourseData = useCallback(
    (courseId: string, updater: (prev: CourseUserData) => CourseUserData) => {
      setCourseData((prev) => {
        const next = updater(prev);
        saveCourseData(courseId, next);
        return next;
      });
    },
    [],
  );

  const persistSession = useCallback((courseId: string, session: PracticeSession | null) => {
    const stamped = session ? { ...session, updatedAt: Date.now() } : null;
    setActiveSession(stamped);
    saveCourseSession(courseId, stamped);
    if (stamped?.modeKey && !stamped.isExam) {
      if (isSessionFinished(stamped)) {
        saveCourseModeSession(courseId, stamped.modeKey, null);
      } else if (hasMeaningfulSessionProgress(stamped)) {
        saveCourseModeSession(courseId, stamped.modeKey, stamped);
      }
    }
  }, []);

  const resumeSession = useCallback(
    (courseId: string, session: PracticeSession, showToast = false) => {
      const resumeIdx = getResumeQuestionIndex(session);
      const next: PracticeSession = {
        ...session,
        currentIndex: resumeIdx,
        updatedAt: Date.now(),
      };
      persistSession(courseId, next);
      setRoute((prev) => (prev.view === 'course' ? { ...prev, solving: true } : prev));
      if (showToast) {
        notify(`已接续「${next.modeLabel}」第 ${resumeIdx + 1} / ${next.questionIds.length} 题`);
      }
    },
    [notify, persistSession],
  );

  const launchPracticeImmediate = useCallback(
    (courseId: string, req: PendingPractice, options?: { forceFresh?: boolean }) => {
      if (req.questionIds.length === 0) {
        notify('当前范围暂无题目');
        return;
      }

      if (!options?.forceFresh && !req.isExam && req.modeKey) {
        if (
          activeSession &&
          !isSessionFinished(activeSession) &&
          activeSession.modeKey === req.modeKey &&
          isSameQuestionList(activeSession.questionIds, req.questionIds)
        ) {
          resumeSession(courseId, activeSession, true);
          return;
        }
        const savedModeSession = loadCourseModeSession(courseId, req.modeKey, activeBank ?? undefined);
        if (
          savedModeSession &&
          !isSessionFinished(savedModeSession) &&
          isSameQuestionList(savedModeSession.questionIds, req.questionIds)
        ) {
          resumeSession(courseId, savedModeSession, true);
          return;
        }
      }

      let startIndex = 0;
      if (!options?.forceFresh && req.autoSeekUnattempted && !req.isExam) {
        const firstUnattempted = req.questionIds.findIndex(
          (id) => !(courseData.records[id]?.attempts > 0),
        );
        if (firstUnattempted > 0) {
          startIndex = firstUnattempted;
        }
      }

      const nextSession: PracticeSession = {
        id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        modeKey: req.modeKey,
        modeLabel: req.label,
        isExam: req.isExam,
        questionIds: req.questionIds,
        currentIndex: startIndex,
        answers: {},
        checkedScoringPoints: {},
        submittedIds: {},
        examSubmitted: false,
        completed: false,
        startedAt: Date.now(),
        updatedAt: Date.now(),
        durationMinutes: req.durationMinutes,
      };
      persistSession(courseId, nextSession);
      setRoute((prev) =>
        prev.view === 'course' ? { ...prev, solving: true } : prev,
      );
      if (startIndex > 0) {
        notify(`已自动接续至第 ${startIndex + 1} 题（跳过已练 ${startIndex} 题）`);
      }
    },
    [activeBank, activeSession, courseData.records, notify, persistSession, resumeSession],
  );

  const requestStartPractice = useCallback(
    (req: PendingPractice) => {
      if (route.view !== 'course') return;

      // Directly resume if user clicked the exact same unfinished session
      if (
        !req.isExam &&
        req.modeKey &&
        activeSession &&
        !isSessionFinished(activeSession) &&
        activeSession.modeKey === req.modeKey &&
        isSameQuestionList(activeSession.questionIds, req.questionIds)
      ) {
        resumeSession(route.courseId, activeSession, true);
        return;
      }

      // Only warn when an active timed exam or genuinely unsubmitted answer would be discarded
      if (hasUnsavedSessionDraft(activeSession)) {
        setPendingPractice(req);
      } else {
        launchPracticeImmediate(route.courseId, req);
      }
    },
    [activeSession, launchPracticeImmediate, resumeSession, route],
  );

  const handleExitSolver = useCallback(
    (completed = false) => {
      if (route.view === 'course' && activeSession) {
        const finished = completed || isSessionFinished(activeSession);
        if (finished) {
          if (activeSession.modeKey) {
            saveCourseModeSession(route.courseId, activeSession.modeKey, null);
          }
          persistSession(route.courseId, null);
        } else if (!hasMeaningfulSessionProgress(activeSession)) {
          persistSession(route.courseId, null);
        }
      }
      setRoute((prev) => (prev.view === 'course' ? { ...prev, solving: false } : prev));
    },
    [activeSession, persistSession, route],
  );

  const handleImportBank = (bank: CourseBank, data?: Partial<CourseUserData>) => {
    setBanks((prev) => upsertBank(prev, bank));
    if (data) {
      const existing = loadCourseData(bank.id, bank);
      saveCourseData(bank.id, mergeCourseUserData(existing, data, bank));
    }
  };

  const handleExportAllWorkspace = useCallback(() => {
    if (banks.length === 0) {
      notify('当前没有可导出的课程题库');
      return;
    }
    const payload = buildWorkspaceBackupPayload(banks, theme);
    const dateStr = new Date().toISOString().slice(0, 10);
    downloadTextFile(`题册-全量备份-${dateStr}.json`, buildExportJson(payload));
    const totalQuestions = banks.reduce((sum, b) => sum + b.questions.length, 0);
    notify(`已一键导出全部 ${banks.length} 门课程（共 ${totalQuestions} 题）完整备份`);
  }, [banks, notify, theme]);

  const handleImportWorkspace = useCallback(
    (entries: CourseBackupEntry[], importedTheme?: ThemePreference) => {
      if (entries.length === 0) return;
      const summary = importCoursesBatch(banks, entries);
      setBanks(summary.banks);
      if (importedTheme) {
        setTheme(importedTheme);
        applyThemePreference(importedTheme);
      }
      if (route.view === 'course') {
        const updatedCurrent = summary.banks.find((b) => b.id === route.courseId);
        if (updatedCurrent && entries.some((e) => e.bank.id === route.courseId)) {
          setCourseData(loadCourseData(route.courseId, updatedCurrent));
          setActiveSession(loadCourseSession(route.courseId, updatedCurrent));
        }
      }
      const parts = [
        `已一键导入 ${summary.importedCourseCount} 门课程（共 ${summary.totalQuestions} 题）`,
      ];
      if (summary.restoredDataCount > 0) {
        parts.push(`含 ${summary.restoredDataCount} 门学习记录`);
      }
      notify(parts.join('，'));
    },
    [banks, notify, route],
  );

  const handleImportJsonFiles = useCallback(
    async (files: FileList | File[]) => {
      const fileArr = Array.from(files);
      if (fileArr.length === 0) return;

      const entries: CourseBackupEntry[] = [];
      let importedTheme: ThemePreference | undefined;
      const errors: string[] = [];
      let skippedRecordsOnly = 0;

      for (const file of fileArr) {
        try {
          const text = await file.text();
          const normalized = parseAndValidateJsonImport(text);
          if (normalized.kind === 'workspace' && normalized.courses) {
            entries.push(...normalized.courses);
            if (normalized.theme) importedTheme = normalized.theme;
          } else if (normalized.bank) {
            entries.push({
              bank: normalized.bank,
              data: normalized.data,
              session: normalized.session,
            });
          } else if (normalized.kind === 'records') {
            skippedRecordsOnly += 1;
          }
        } catch (err) {
          errors.push(`${file.name}：${err instanceof Error ? err.message : String(err)}`);
        }
      }

      if (entries.length > 0) {
        const summary = importCoursesBatch(banks, entries);
        setBanks(summary.banks);
        if (importedTheme) {
          setTheme(importedTheme);
          applyThemePreference(importedTheme);
        }
        if (route.view === 'course') {
          const updatedCurrent = summary.banks.find((b) => b.id === route.courseId);
          if (updatedCurrent && entries.some((e) => e.bank.id === route.courseId)) {
            setCourseData(loadCourseData(route.courseId, updatedCurrent));
            setActiveSession(loadCourseSession(route.courseId, updatedCurrent));
          }
        }
        const parts = [
          `已一键导入 ${summary.importedCourseCount} 门课程（共 ${summary.totalQuestions} 题）`,
        ];
        if (summary.restoredDataCount > 0) {
          parts.push(`含 ${summary.restoredDataCount} 门学习记录`);
        }
        if (errors.length > 0) {
          parts.push(`${errors.length} 个文件失败`);
        }
        notify(parts.join('，'));
      } else if (skippedRecordsOnly > 0 && errors.length === 0) {
        notify('所选文件仅包含单科学习记录，请进入对应课程的「设置与数据」导入');
      } else if (errors.length > 0) {
        notify(`导入失败：${errors[0]}`);
      }
    },
    [banks, notify, route],
  );

  const handleDeleteBank = (bankId: string) => {
    setBanks((prev) => deleteBank(prev, bankId));
    if (route.view === 'course' && route.courseId === bankId) {
      setRoute({ view: 'lobby' });
    }
  };

  const handleSubmitAnswer = useCallback(
    (question: Question, score: number, answer: string, checkedPoints?: number[]) => {
      if (route.view !== 'course') return;
      persistCourseData(route.courseId, (prev) => ({
        ...prev,
        records: {
          ...prev.records,
          [question.id]: updateRecordOnSubmit(
            prev.records[question.id],
            question,
            score,
            answer,
            checkedPoints,
          ),
        },
      }));
    },
    [persistCourseData, route],
  );

  const handleToggleStar = useCallback(
    (questionId: string) => {
      if (route.view !== 'course') return;
      persistCourseData(route.courseId, (prev) => {
        const exists = prev.stars.includes(questionId);
        return {
          ...prev,
          stars: exists
            ? prev.stars.filter((id) => id !== questionId)
            : [...prev.stars, questionId],
        };
      });
    },
    [persistCourseData, route],
  );

  const handleToggleFlag = useCallback(
    (questionId: string) => {
      if (route.view !== 'course') return;
      persistCourseData(route.courseId, (prev) => {
        const exists = prev.flags.includes(questionId);
        return {
          ...prev,
          flags: exists
            ? prev.flags.filter((id) => id !== questionId)
            : [...prev.flags, questionId],
        };
      });
    },
    [persistCourseData, route],
  );

  const handleToggleEliminate = useCallback(
    (questionId: string, optionLetter: string) => {
      if (route.view !== 'course') return;
      persistCourseData(route.courseId, (prev) => {
        const list = prev.eliminated[questionId] ?? [];
        const exists = list.includes(optionLetter);
        const nextList = exists
          ? list.filter((l) => l !== optionLetter)
          : [...list, optionLetter];
        const nextEliminated = { ...prev.eliminated };
        if (nextList.length === 0) delete nextEliminated[questionId];
        else nextEliminated[questionId] = nextList;
        return {
          ...prev,
          eliminated: nextEliminated,
        };
      });
    },
    [persistCourseData, route],
  );

  const metrics = useMemo(() => {
    if (!activeBank) return null;
    return computeCourseMetrics(activeBank, courseData);
  }, [activeBank, courseData]);

  return (
    <>
      {route.view === 'lobby' ? (
        <CourseLobby
          banks={banks}
          theme={theme}
          isDarkRendered={isDarkRendered}
          onToggleTheme={handleToggleQuickTheme}
          onSelectCourse={(courseId) =>
            setRoute({ view: 'course', courseId, tab: 'home', solving: false })
          }
          onOpenLibrary={(tab) => setRoute({ view: 'library', tab })}
          onExportAll={handleExportAllWorkspace}
          onImportFiles={(files) => void handleImportJsonFiles(files)}
        />
      ) : null}

      {route.view === 'library' ? (
        <LibraryStudio
          banks={banks}
          activeTab={route.tab}
          onChangeTab={(tab) => setRoute({ view: 'library', tab })}
          onBackToLobby={() => setRoute({ view: 'lobby' })}
          onImportBank={handleImportBank}
          onImportWorkspace={handleImportWorkspace}
          onImportFiles={handleImportJsonFiles}
          onExportAll={handleExportAllWorkspace}
          onDeleteBank={handleDeleteBank}
          onOpenCourse={(courseId) =>
            setRoute({ view: 'course', courseId, tab: 'home', solving: false })
          }
          onNotify={notify}
        />
      ) : null}

      {route.view === 'course' && activeBank && metrics ? (
        route.solving && activeSession ? (
          <QuestionSolver
            key={activeSession.id}
            bank={activeBank}
            data={courseData}
            session={activeSession}
            onUpdateSession={(next) => persistSession(activeBank.id, next)}
            onSubmitAnswer={handleSubmitAnswer}
            onToggleStar={handleToggleStar}
            onToggleFlag={handleToggleFlag}
            onToggleEliminate={handleToggleEliminate}
            onExit={handleExitSolver}
            onRestartFromFirst={() =>
              launchPracticeImmediate(
                activeBank.id,
                {
                  label: activeSession.modeLabel,
                  modeKey: activeSession.modeKey,
                  questionIds: activeSession.questionIds,
                  isExam: false,
                  autoSeekUnattempted: false,
                },
                { forceFresh: true },
              )
            }
            onStartMistakeRetry={(ids) =>
              launchPracticeImmediate(
                activeBank.id,
                {
                  label: '错题重做',
                  questionIds: ids,
                  isExam: false,
                  autoSeekUnattempted: false,
                },
                { forceFresh: true },
              )
            }
            onNotify={notify}
          />
        ) : (
          <WorkspaceShell
            bank={activeBank}
            activeTab={route.tab}
            mistakeCount={metrics.mistakeIds.length}
            dueCount={metrics.dueIds.length}
            isDarkRendered={isDarkRendered}
            onSelectTab={(tab) => setRoute({ ...route, tab, solving: false })}
            onBackToLobby={() => setRoute({ view: 'lobby' })}
            onToggleTheme={handleToggleQuickTheme}
          >
            {route.tab === 'home' ? (
              (() => {
                const resumableDraft = hasMeaningfulSessionProgress(activeSession)
                  ? activeSession
                  : null;
                const resumePosition = resumableDraft
                  ? getResumeQuestionIndex(resumableDraft) + 1
                  : 0;
                const nextSequentialIndex = activeBank.questions.findIndex(
                  (q) => !(courseData.records[q.id]?.attempts > 0),
                );
                return (
                  <StudyHome
                    bank={activeBank}
                    data={courseData}
                    metrics={metrics}
                    activeDraft={resumableDraft}
                    resumePosition={resumePosition}
                    nextSequentialIndex={nextSequentialIndex}
                    onStartQuickPractice={() =>
                      requestStartPractice({
                        label: '顺序练习',
                        modeKey: 'seq',
                        questionIds: activeBank.questions.map((q) => q.id),
                        isExam: false,
                        autoSeekUnattempted: true,
                      })
                    }
                    onResumeDraft={() => {
                      if (resumableDraft) {
                        resumeSession(activeBank.id, resumableDraft);
                      }
                    }}
                    onNavigateTab={(tab) => setRoute({ ...route, tab })}
                  />
                );
              })()
            ) : null}

            {route.tab === 'review' ? (
              <ReviewPlanView
                bank={activeBank}
                data={courseData}
                metrics={metrics}
                onStartPractice={(label, questionIds) =>
                  requestStartPractice({
                    label,
                    questionIds,
                    isExam: false,
                    autoSeekUnattempted: false,
                  })
                }
              />
            ) : null}

            {route.tab === 'syllabus' ? (
              <SyllabusView
                bank={activeBank}
                data={courseData}
                metrics={metrics}
                onStartPractice={(label, questionIds) =>
                  requestStartPractice({
                    label,
                    modeKey: `syllabus:${label}`,
                    questionIds,
                    isExam: false,
                    autoSeekUnattempted: true,
                  })
                }
              />
            ) : null}

            {route.tab === 'chapter' ||
            route.tab === 'highFreq' ||
            route.tab === 'mistakes' ||
            route.tab === 'favorites' ||
            route.tab === 'cases' ||
            route.tab === 'subjective' ? (
              <ModeListView
                mode={route.tab}
                bank={activeBank}
                data={courseData}
                metrics={metrics}
                onStartPractice={(label, questionIds) =>
                  requestStartPractice({
                    label,
                    modeKey: route.tab === 'mistakes' ? undefined : `${route.tab}:${label}`,
                    questionIds,
                    isExam: false,
                    autoSeekUnattempted: route.tab !== 'mistakes',
                  })
                }
              />
            ) : null}

            {route.tab === 'random' ? (
              <RandomSetupView
                bank={activeBank}
                onStartRandom={(label, questionIds) =>
                  requestStartPractice({
                    label,
                    questionIds,
                    isExam: false,
                    autoSeekUnattempted: false,
                  })
                }
              />
            ) : null}

            {route.tab === 'exam' ? (
              <MockExamSetupView
                bank={activeBank}
                hasActiveExam={Boolean(activeSession?.isExam && !activeSession.examSubmitted)}
                onStartExam={(questionIds, minutes) =>
                  requestStartPractice({
                    label: '模拟考试',
                    modeKey: 'exam',
                    questionIds,
                    isExam: true,
                    durationMinutes: minutes,
                    autoSeekUnattempted: false,
                  })
                }
                onResumeExam={() => {
                  if (activeSession) {
                    resumeSession(activeBank.id, activeSession);
                  }
                }}
              />
            ) : null}

            {route.tab === 'settings' ? (
              <SettingsView
                bank={activeBank}
                allBanksCount={banks.length}
                data={courseData}
                theme={theme}
                onChangeTheme={handleChangeTheme}
                onExportAll={handleExportAllWorkspace}
                onImportWorkspace={handleImportWorkspace}
                onImportToCourse={(importedBank, importedData) => {
                  const targetBank = importedBank
                    ? { ...importedBank, id: activeBank.id }
                    : activeBank;
                  if (importedBank) {
                    setBanks((prev) => upsertBank(prev, targetBank));
                  }
                  if (importedData) {
                    persistCourseData(activeBank.id, (prev) =>
                      mergeCourseUserData(prev, importedData, targetBank),
                    );
                  }
                }}
                onResetCourseProgress={() => {
                  const empty = createEmptyUserData();
                  setCourseData(empty);
                  saveCourseData(activeBank.id, empty);
                  clearCourseModeSessions(activeBank.id);
                  persistSession(activeBank.id, null);
                }}
                onRestoreDemo={() => {
                  setBanks((prev) => restoreDemoBank(prev));
                }}
                onNotify={notify}
              />
            ) : null}
          </WorkspaceShell>
        )
      ) : null}

      <ConfirmDialog
        open={Boolean(pendingPractice)}
        title={activeSession?.isExam ? '替换当前模拟考试？' : COPY.exam.confirmReplaceTitle}
        description={
          activeSession?.isExam
            ? '当前模拟考试尚未交卷，替换后将丢弃本场考试的未交卷作答与计时。'
            : COPY.exam.confirmReplaceDesc
        }
        confirmLabel="替换并开始"
        cancelLabel="保留当前进度"
        onConfirm={() => {
          if (pendingPractice && route.view === 'course') {
            launchPracticeImmediate(route.courseId, pendingPractice);
          }
          setPendingPractice(null);
        }}
        onCancel={() => setPendingPractice(null)}
      />

      {pwaApplyUpdate ? (
        <div
          className="surface-card row"
          role="status"
          style={{
            position: 'fixed',
            right: 20,
            bottom: 24,
            zIndex: 55,
            padding: '10px 14px 10px 18px',
            borderRadius: 9999,
            boxShadow: 'var(--shadow-md)',
          }}
        >
          <span style={{ fontSize: 13.5, fontWeight: 500 }}>发现新版本</span>
          <button
            type="button"
            className="btn btn-primary"
            style={{ minHeight: 32, padding: '0 14px', fontSize: 13 }}
            onClick={() => pwaApplyUpdate()}
          >
            刷新更新
          </button>
        </div>
      ) : null}

      {toastMsg ? (
        <div className="toast" role="status" aria-live="polite">
          {toastMsg}
        </div>
      ) : null}
    </>
  );
}
export default App;
