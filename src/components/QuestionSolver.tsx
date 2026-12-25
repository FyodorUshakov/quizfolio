import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  CheckCircle2,
  Clock,
  Flag,
  Grid2x2,
  Hand,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { COPY } from '../config/copy';
import { useLongPressOption } from '../hooks/useLongPress';
import { useSwipeNavigation } from '../hooks/useSwipeNavigation';
import { isObjectiveAnswerCorrect, normalizeOptionMap } from '../lib/bankParser';
import type { CourseBank, CourseUserData, PracticeSession, Question } from '../types/zhixu';
import { isObjectiveQuestion } from '../types/zhixu';
import { ConfirmDialog } from './ConfirmDialog';

interface OptionItemProps {
  letter: string;
  text: string;
  selected: boolean;
  eliminated: boolean;
  submitted: boolean;
  isCorrectAnswer: boolean;
  onSelect: (letter: string) => void;
  onToggleEliminate: (letter: string) => void;
}

function OptionItem({
  letter,
  text,
  selected,
  eliminated,
  submitted,
  isCorrectAnswer,
  onSelect,
  onToggleEliminate,
}: OptionItemProps) {
  const { isPressing, handlers } = useLongPressOption({
    disabled: submitted,
    thresholdMs: 400,
    onLongPress: () => onToggleEliminate(letter),
    onShortClick: () => {
      if (eliminated) return;
      onSelect(letter);
    },
  });

  const classes = ['option-btn'];
  if (eliminated && !submitted) classes.push('eliminated');
  if (submitted && isCorrectAnswer) classes.push('right');
  if (submitted && selected && !isCorrectAnswer) classes.push('wrong');

  return (
    <button
      type="button"
      className={classes.join(' ')}
      aria-pressed={selected}
      aria-label={`选项 ${letter}：${text}${eliminated ? '（已排除）' : ''}`}
      data-pressing={isPressing ? 'true' : undefined}
      disabled={submitted}
      {...handlers}
    >
      <span className="option-letter">{letter}</span>
      <span className="option-text">{text}</span>

      {!submitted && eliminated ? (
        <span className="option-tag">{COPY.solver.eliminatedTag}</span>
      ) : null}

      {submitted && isCorrectAnswer ? (
        <Check size={18} color="var(--success)" style={{ flexShrink: 0, marginTop: 4 }} />
      ) : null}

      {submitted && selected && !isCorrectAnswer ? (
        <X size={18} color="var(--danger)" style={{ flexShrink: 0, marginTop: 4 }} />
      ) : null}
    </button>
  );
}

interface QuestionSolverProps {
  bank: CourseBank;
  data: CourseUserData;
  session: PracticeSession;
  onUpdateSession: (next: PracticeSession) => void;
  onSubmitAnswer: (
    question: Question,
    score: number,
    answer: string,
    checkedPoints?: number[],
  ) => void;
  onToggleStar: (questionId: string) => void;
  onToggleFlag: (questionId: string) => void;
  onToggleEliminate: (questionId: string, optionLetter: string) => void;
  onExit: (completed?: boolean) => void;
  onRestartFromFirst?: () => void;
  onStartMistakeRetry: (questionIds: string[]) => void;
  onNotify: (msg: string) => void;
}

export function QuestionSolver({
  bank,
  data,
  session,
  onUpdateSession,
  onSubmitAnswer,
  onToggleStar,
  onToggleFlag,
  onToggleEliminate,
  onExit,
  onRestartFromFirst,
  onStartMistakeRetry,
  onNotify,
}: QuestionSolverProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [confirmExamOpen, setConfirmExamOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Always reset transient UI states when switching to a new practice/retry session
  useEffect(() => {
    setShowSummary(false);
    setSheetOpen(false);
    setConfirmExamOpen(false);
  }, [session.id]);

  const questionMap = useMemo(
    () => new Map(bank.questions.map((q) => [q.id, q])),
    [bank.questions],
  );

  const questions = useMemo(
    () =>
      session.questionIds
        .map((id) => questionMap.get(id))
        .filter((q): q is Question => !!q),
    [questionMap, session.questionIds],
  );

  const currentQuestion = questions[session.currentIndex];
  const total = questions.length;

  const isExamActive = session.isExam && !session.examSubmitted;

  // Live countdown timer for mock exam
  useEffect(() => {
    if (!isExamActive || !session.durationMinutes) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isExamActive, session.durationMinutes]);

  const remainingSec = useMemo(() => {
    if (!session.isExam || !session.durationMinutes) return null;
    const elapsedSec = Math.floor((nowMs - session.startedAt) / 1000);
    return Math.max(0, session.durationMinutes * 60 - elapsedSec);
  }, [nowMs, session.durationMinutes, session.isExam, session.startedAt]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const finalizeExam = useCallback(() => {
    const submittedIds: Record<string, boolean> = { ...session.submittedIds };
    for (const q of questions) {
      submittedIds[q.id] = true;
      if (isObjectiveQuestion(q)) {
        const ans = session.answers[q.id] ?? '';
        const isRight = isObjectiveAnswerCorrect(ans, q.answer);
        onSubmitAnswer(q, isRight ? q.points || 1 : 0, ans);
      }
    }
    onUpdateSession({
      ...session,
      submittedIds,
      examSubmitted: true,
    });
    setConfirmExamOpen(false);
    setShowSummary(true);
  }, [onSubmitAnswer, onUpdateSession, questions, session]);

  useEffect(() => {
    if (isExamActive && remainingSec === 0) {
      finalizeExam();
    }
  }, [finalizeExam, isExamActive, remainingSec]);

  const normalizedOptions = useMemo(
    () => normalizeOptionMap(currentQuestion?.options),
    [currentQuestion?.options],
  );
  const normalizedOptionAnalysis = useMemo(
    () => normalizeOptionMap(currentQuestion?.optionAnalysis),
    [currentQuestion?.optionAnalysis],
  );
  const optionEntries = useMemo(
    () => Object.entries(normalizedOptions ?? {}),
    [normalizedOptions],
  );

  const currentAnswer = currentQuestion ? session.answers[currentQuestion.id] ?? '' : '';
  const isSubmitted = currentQuestion
    ? Boolean(session.submittedIds[currentQuestion.id] && (!session.isExam || session.examSubmitted))
    : false;
  const eliminatedList = currentQuestion ? data.eliminated[currentQuestion.id] ?? [] : [];
  const isStarred = currentQuestion ? data.stars.includes(currentQuestion.id) : false;
  const isFlagged = currentQuestion ? data.flags.includes(currentQuestion.id) : false;

  const handleSelectOption = useCallback(
    (letter: string) => {
      if (!currentQuestion || isSubmitted) return;
      onUpdateSession({
        ...session,
        answers: {
          ...session.answers,
          [currentQuestion.id]: letter,
        },
      });
    },
    [currentQuestion, isSubmitted, onUpdateSession, session],
  );

  const handleEliminateOption = useCallback(
    (letter: string) => {
      if (!currentQuestion || isSubmitted) return;
      const alreadyEliminated = eliminatedList.includes(letter);
      onToggleEliminate(currentQuestion.id, letter);
      // If eliminating the currently selected option, clear selection so user isn't stuck submitting an eliminated option
      if (!alreadyEliminated && currentAnswer === letter) {
        const nextAnswers = { ...session.answers };
        delete nextAnswers[currentQuestion.id];
        onUpdateSession({ ...session, answers: nextAnswers });
      }
      onNotify(alreadyEliminated ? `已恢复选项 ${letter}` : `已排除选项 ${letter}`);
    },
    [
      currentAnswer,
      currentQuestion,
      eliminatedList,
      isSubmitted,
      onNotify,
      onToggleEliminate,
      onUpdateSession,
      session,
    ],
  );

  const handleSubmitCurrent = useCallback(() => {
    if (!currentQuestion) return;
    if (isObjectiveQuestion(currentQuestion)) {
      if (!currentAnswer) return;
      const isRight = isObjectiveAnswerCorrect(currentAnswer, currentQuestion.answer);
      onSubmitAnswer(currentQuestion, isRight ? currentQuestion.points || 1 : 0, currentAnswer);
      onUpdateSession({
        ...session,
        submittedIds: { ...session.submittedIds, [currentQuestion.id]: true },
      });
    } else {
      // Reveal subjective scoring points first
      onUpdateSession({
        ...session,
        submittedIds: { ...session.submittedIds, [currentQuestion.id]: true },
      });
    }
  }, [currentAnswer, currentQuestion, onSubmitAnswer, onUpdateSession, session]);

  const handleToggleScoringPoint = (idx: number) => {
    if (!currentQuestion) return;
    const prev = session.checkedScoringPoints[currentQuestion.id] ?? [];
    const next = prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx];
    const points = (currentQuestion.scoringPoints ?? []).reduce(
      (sum, sp, i) => (next.includes(i) ? sum + sp.score : sum),
      0,
    );
    onUpdateSession({
      ...session,
      checkedScoringPoints: {
        ...session.checkedScoringPoints,
        [currentQuestion.id]: next,
      },
    });
    onSubmitAnswer(currentQuestion, points, currentAnswer, next);
  };

  const goIndex = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(total - 1, idx));
      if (clamped === session.currentIndex) return;
      onUpdateSession({ ...session, currentIndex: clamped });
      if (typeof window !== 'undefined' && window.scrollY > 80) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [onUpdateSession, session, total],
  );

  const canPrev = session.currentIndex > 0;
  const canNext = session.currentIndex < total - 1;

  const swipe = useSwipeNavigation({
    disabled: showSummary || sheetOpen || confirmExamOpen || total <= 1,
    canPrev,
    canNext,
    onPrev: () => goIndex(session.currentIndex - 1),
    onNext: () => goIndex(session.currentIndex + 1),
    onBoundary: (edge) => {
      onNotify(edge === 'first' ? '已经是第一题了' : '已经是最后一题了');
    },
  });

  // Keyboard shortcuts
  useEffect(() => {
    if (!currentQuestion || showSummary) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;

      const key = e.key.toUpperCase();
      if (isObjectiveQuestion(currentQuestion) && !isSubmitted && normalizedOptions) {
        const digitIdx = /^[1-9]$/.test(e.key) ? Number(e.key) - 1 : -1;
        const letter =
          key.length === 1 && normalizedOptions[key]
            ? key
            : digitIdx >= 0
              ? optionEntries[digitIdx]?.[0]
              : undefined;
        if (letter && normalizedOptions[letter]) {
          e.preventDefault();
          if (e.shiftKey) {
            handleEliminateOption(letter);
          } else if (!eliminatedList.includes(letter)) {
            handleSelectOption(letter);
          }
          return;
        }
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (session.currentIndex < total - 1) goIndex(session.currentIndex + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (session.currentIndex > 0) goIndex(session.currentIndex - 1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (!isExamActive) {
          if (!isSubmitted && currentAnswer) {
            handleSubmitCurrent();
          } else if (isSubmitted && session.currentIndex < total - 1) {
            goIndex(session.currentIndex + 1);
          }
        }
      } else if (key === 'F') {
        e.preventDefault();
        onToggleStar(currentQuestion.id);
      } else if (key === 'M') {
        e.preventDefault();
        onToggleFlag(currentQuestion.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentAnswer,
    currentQuestion,
    eliminatedList,
    goIndex,
    handleEliminateOption,
    handleSelectOption,
    handleSubmitCurrent,
    isExamActive,
    isSubmitted,
    normalizedOptions,
    onToggleFlag,
    onToggleStar,
    optionEntries,
    session.currentIndex,
    showSummary,
    total,
  ]);

  if (!currentQuestion) {
    return (
      <div className="solver-wrap">
        <div className="surface-card stack-sm">
          <p>当前练习组没有可用题目。</p>
          <button type="button" className="btn btn-primary" onClick={() => onExit(false)}>
            返回
          </button>
        </div>
      </div>
    );
  }

  if (showSummary) {
    let earned = 0;
    let possible = 0;
    const wrongIds: string[] = [];
    for (const q of questions) {
      const maxP = q.points || 1;
      possible += maxP;
      if (isObjectiveQuestion(q)) {
        const ans = session.answers[q.id] ?? '';
        const right = isObjectiveAnswerCorrect(ans, q.answer);
        if (right) earned += maxP;
        else wrongIds.push(q.id);
      } else {
        const checked = session.checkedScoringPoints[q.id] ?? [];
        const pts = (q.scoringPoints ?? []).reduce(
          (s, sp, i) => (checked.includes(i) ? s + sp.score : s),
          0,
        );
        earned += pts;
        if (pts < maxP - 0.001) wrongIds.push(q.id);
      }
    }
    const pct = possible ? Math.round((earned / possible) * 100) : 0;

    return (
      <div className="solver-wrap">
        <div className="flutter-banner stack-md" style={{ textAlign: 'center', alignItems: 'center' }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: '#81ddf9' }}>
            {session.modeLabel}
          </span>
          <h1 style={{ fontSize: 28, fontWeight: 600 }}>{COPY.solver.summaryHeading}</h1>
          <div
            className="tabular-nums"
            style={{ fontSize: 48, fontWeight: 700, color: '#ffffff', lineHeight: 1.1 }}
          >
            {earned}{' '}
            <span style={{ fontSize: 20, color: 'rgba(255,255,255,0.68)' }}>/ {possible} 分</span>
          </div>
          <p className="flutter-banner-sub tabular-nums">
            得分率 {pct}% · 共 {questions.length} 题 · 待巩固 {wrongIds.length} 题
          </p>

          <div className="row wrap" style={{ justifyContent: 'center', marginTop: 8 }}>
            <button type="button" className="btn btn-white" onClick={() => onExit(true)}>
              {COPY.solver.summaryBackHome}
            </button>
            <button
              type="button"
              className="btn btn-white-quiet"
              onClick={() => setShowSummary(false)}
            >
              查看解析
            </button>
            {wrongIds.length > 0 ? (
              <button
                type="button"
                className="btn btn-white-quiet"
                onClick={() => {
                  setShowSummary(false);
                  onStartMistakeRetry(wrongIds);
                }}
              >
                <RotateCcw size={15} />
                <span>{COPY.solver.summaryReviewMistakes}</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  const objective = isObjectiveQuestion(currentQuestion);
  const isCorrect =
    objective &&
    isSubmitted &&
    isObjectiveAnswerCorrect(currentAnswer, currentQuestion.answer);

  const unansweredCount = questions.filter((q) => !session.answers[q.id]?.trim()).length;

  const swipeHintDir =
    swipe.isDragging && Math.abs(swipe.dragOffsetX) >= 18
      ? swipe.dragOffsetX < 0
        ? 'next'
        : 'prev'
      : null;
  const swipeHintReady =
    swipeHintDir === 'next'
      ? canNext && swipe.dragOffsetX <= -37
      : swipeHintDir === 'prev'
        ? canPrev && swipe.dragOffsetX >= 37
        : false;

  return (
    <div className="solver-shell">
      {swipeHintDir ? (
        <div
          className={`swipe-edge-hint ${swipeHintDir === 'next' ? 'right' : 'left'} ${swipeHintReady ? 'ready' : ''}`}
          aria-hidden="true"
        >
          {swipeHintDir === 'prev' ? (
            <>
              <ArrowLeft size={14} />
              <span>{canPrev ? COPY.solver.prevQuestion : '已是第一题'}</span>
            </>
          ) : (
            <>
              <span>{canNext ? COPY.solver.nextQuestion : '已是最后一题'}</span>
              <ArrowRight size={14} />
            </>
          )}
        </div>
      ) : null}

      <div className="solver-wrap">
      <header className="solver-topbar">
        <button type="button" className="btn btn-ghost" onClick={() => onExit(false)} style={{ paddingLeft: 6 }}>
          <ArrowLeft size={17} />
          <span>{isExamActive ? COPY.solver.pauseExamBtn : COPY.solver.homeBtn}</span>
        </button>

        <div className="row" style={{ gap: 8 }}>
          {remainingSec !== null && isExamActive ? (
            <span className={`badge ${remainingSec < 300 ? 'badge-danger' : 'badge-brand'}`}>
              <Clock size={13} />
              <span>{formatTimer(remainingSec)}</span>
            </span>
          ) : (
            <span className="badge">{session.modeLabel}</span>
          )}
        </div>

        <button
          type="button"
          className="btn btn-tonal"
          onClick={() => setSheetOpen((v) => !v)}
          style={{ minHeight: 34, padding: '0 12px', fontSize: 13 }}
        >
          <Grid2x2 size={15} />
          <span>
            {session.currentIndex + 1} / {total}
          </span>
        </button>
      </header>

      <div className="progress-track">
        <div
          className="progress-fill"
          style={{ width: `${Math.round(((session.currentIndex + 1) / total) * 100)}%` }}
        />
      </div>

      {sheetOpen ? (
        <section className="surface-card stack-sm" aria-label={COPY.solver.answerSheetTitle}>
          <div className="between wrap" style={{ gap: 8 }}>
            <div className="row wrap" style={{ gap: 8 }}>
              <strong style={{ fontSize: 14.5 }}>{COPY.solver.answerSheetTitle}</strong>
              <span className="subtle-text">{COPY.solver.answerSheetHint}</span>
            </div>
            {!session.isExam &&
            onRestartFromFirst &&
            (session.currentIndex > 0 || Object.keys(session.submittedIds).length > 0) ? (
              <button
                type="button"
                className="btn btn-ghost"
                style={{ minHeight: 30, padding: '0 10px', fontSize: 12.5 }}
                onClick={() => {
                  setSheetOpen(false);
                  onRestartFromFirst();
                }}
              >
                <RotateCcw size={13} />
                <span>从第 1 题重做</span>
              </button>
            ) : null}
          </div>
          <div className="sheet-grid">
            {questions.map((q, idx) => {
              const ans = session.answers[q.id];
              const sub = Boolean(session.submittedIds[q.id] && (!session.isExam || session.examSubmitted));
              const flagged = data.flags.includes(q.id);
              const cellClasses = ['sheet-cell'];
              if (idx === session.currentIndex) cellClasses.push('current');
              if (flagged) cellClasses.push('flagged');
              if (sub && isObjectiveQuestion(q)) {
                const ok = isObjectiveAnswerCorrect(ans, q.answer);
                cellClasses.push(ok ? 'right' : 'wrong');
              } else if (ans) {
                cellClasses.push('answered');
              }
              return (
                <button
                  key={q.id}
                  type="button"
                  className={cellClasses.join(' ')}
                  onClick={() => {
                    goIndex(idx);
                    setSheetOpen(false);
                  }}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      <div
        key={currentQuestion.id}
        className={[
          'solver-swipe-stage',
          swipe.isDragging ? 'is-dragging' : '',
          swipe.enterDir === 'left' ? 'swipe-enter-left' : '',
          swipe.enterDir === 'right' ? 'swipe-enter-right' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        style={
          swipe.dragOffsetX !== 0
            ? { transform: `translate3d(${swipe.dragOffsetX}px, 0, 0)` }
            : undefined
        }
      >
      <article className="surface-card stack-md" style={{ padding: '24px 22px' }}>
        <div className="between wrap">
          <div className="row wrap" style={{ gap: 8 }}>
            <span className="badge badge-brand">{currentQuestion.questionType}</span>
            <span className="subtle-text">
              {currentQuestion.chapter} · {currentQuestion.points || 1} 分
            </span>
          </div>

          <div className="row" style={{ gap: 4 }}>
            <button
              type="button"
              className={`icon-btn ${isStarred ? 'active' : ''}`}
              onClick={() => onToggleStar(currentQuestion.id)}
              title={COPY.solver.bookmarkTitle}
              aria-label={COPY.solver.bookmarkTitle}
              aria-pressed={isStarred}
            >
              <Bookmark size={18} fill={isStarred ? 'currentColor' : 'none'} />
            </button>
            <button
              type="button"
              className={`icon-btn ${isFlagged ? 'active-warn' : ''}`}
              onClick={() => onToggleFlag(currentQuestion.id)}
              title={COPY.solver.flagTitle}
              aria-label={COPY.solver.flagTitle}
              aria-pressed={isFlagged}
            >
              <Flag size={18} fill={isFlagged ? 'currentColor' : 'none'} />
            </button>
          </div>
        </div>

        {currentQuestion.caseStem ? (
          <div className="case-box stack-xs" style={{ gap: 4 }}>
            <span className="badge badge-brand" style={{ alignSelf: 'flex-start' }}>
              {COPY.solver.sharedCaseLabel}
            </span>
            <div>{currentQuestion.caseStem}</div>
          </div>
        ) : null}

        <h2 className="stem-text">{currentQuestion.stem}</h2>

        {objective ? (
          <div className="stack-sm">
            {!isSubmitted ? (
              <div className="row subtle-text" style={{ gap: 6, fontSize: 12.5 }}>
                <Hand size={14} color="var(--brand)" />
                <span>{COPY.solver.eliminateHint}</span>
              </div>
            ) : null}

            <div className="options-list">
              {optionEntries.map(([letter, text]) => (
                <OptionItem
                  key={letter}
                  letter={letter}
                  text={text}
                  selected={currentAnswer.trim().toUpperCase() === letter.toUpperCase()}
                  eliminated={eliminatedList.includes(letter)}
                  submitted={isSubmitted}
                  isCorrectAnswer={isObjectiveAnswerCorrect(letter, currentQuestion.answer)}
                  onSelect={handleSelectOption}
                  onToggleEliminate={handleEliminateOption}
                />
              ))}
            </div>
          </div>
        ) : (
          <div className="stack-sm">
            <textarea
              className="textarea"
              rows={5}
              placeholder={COPY.solver.subjectivePlaceholder}
              value={currentAnswer}
              onChange={(e) =>
                onUpdateSession({
                  ...session,
                  answers: { ...session.answers, [currentQuestion.id]: e.target.value },
                })
              }
            />
          </div>
        )}

        {!isExamActive && !isSubmitted ? (
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={objective && !currentAnswer}
              onClick={handleSubmitCurrent}
            >
              {objective ? COPY.solver.submitObjective : COPY.solver.submitSubjective}
            </button>
          </div>
        ) : null}
      </article>

      {isSubmitted ? (
        <section className="analysis-card">
          {objective ? (
            <div className={`analysis-banner ${isCorrect ? 'good' : 'bad'}`}>
              <span className="row" style={{ gap: 8 }}>
                {isCorrect ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
                <span>{isCorrect ? COPY.solver.correctBanner : COPY.solver.wrongBanner}</span>
              </span>
              <span>
                {COPY.solver.correctAnswerPrefix}：{currentQuestion.answer || '未设置'}
              </span>
            </div>
          ) : (
            <div className="stack-sm">
              <div className="between">
                <strong style={{ fontSize: 15 }}>参考答案与得分点</strong>
                <span className="subtle-text">{COPY.solver.rubricHint}</span>
              </div>
              {currentQuestion.answer ? (
                <p style={{ whiteSpace: 'pre-line', lineHeight: 1.7 }}>{currentQuestion.answer}</p>
              ) : null}

              {currentQuestion.scoringPoints && currentQuestion.scoringPoints.length > 0 ? (
                <div className="stack-xs">
                  {currentQuestion.scoringPoints.map((sp, i) => {
                    const checked = (session.checkedScoringPoints[currentQuestion.id] ?? []).includes(
                      i,
                    );
                    return (
                      <label key={i} className="rubric-item">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleScoringPoint(i)}
                        />
                        <span style={{ flex: 1 }}>{sp.text}</span>
                        <span className="badge badge-brand">+{sp.score} 分</span>
                      </label>
                    );
                  })}
                </div>
              ) : null}
            </div>
          )}

          {currentQuestion.explanation ? (
            <div className="stack-xs" style={{ gap: 4 }}>
              <h3 style={{ fontSize: 14.5, fontWeight: 700 }}>{COPY.solver.explanationHeading}</h3>
              <p className="muted" style={{ whiteSpace: 'pre-line' }}>
                {currentQuestion.explanation}
              </p>
            </div>
          ) : null}

          {normalizedOptionAnalysis && Object.keys(normalizedOptionAnalysis).length > 0 ? (
            <div className="stack-xs" style={{ gap: 6 }}>
              <h3 style={{ fontSize: 14.5, fontWeight: 700 }}>{COPY.solver.optionAnalysisHeading}</h3>
              <div className="stack-xs" style={{ gap: 6 }}>
                {Object.entries(normalizedOptionAnalysis).map(([k, v]) => (
                  <div
                    key={k}
                    className="row"
                    style={{ alignItems: 'flex-start', gap: 10, fontSize: 14 }}
                  >
                    <span className="badge">{k}</span>
                    <span className="muted">{v}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {currentQuestion.commonMistakes ? (
            <div
              className="stack-xs"
              style={{
                gap: 4,
                padding: '12px 14px',
                borderRadius: 12,
                background: 'var(--warn-soft)',
              }}
            >
              <h3 style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--warn)' }}>
                {COPY.solver.commonMistakesHeading}
              </h3>
              <p style={{ fontSize: 14 }}>{currentQuestion.commonMistakes}</p>
            </div>
          ) : null}

          <div className="between wrap subtle-text" style={{ paddingTop: 6, borderTop: '1px solid var(--border)' }}>
            <span>
              {currentQuestion.knowledgePoint ? `考点：${currentQuestion.knowledgePoint}` : currentQuestion.chapter}
              {currentQuestion.reference ? ` · ${currentQuestion.reference}` : ''}
            </span>
            <span>题号 {currentQuestion.id}</span>
          </div>
        </section>
      ) : null}
      </div>

      <footer className="between wrap">
        <button
          type="button"
          className="btn btn-outline"
          disabled={session.currentIndex === 0}
          onClick={() => goIndex(session.currentIndex - 1)}
        >
          <ArrowLeft size={16} />
          <span>{COPY.solver.prevQuestion}</span>
        </button>

        <div className="row" style={{ gap: 10 }}>
          {isExamActive ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (unansweredCount > 0) setConfirmExamOpen(true);
                else finalizeExam();
              }}
            >
              {COPY.solver.submitExam}
            </button>
          ) : null}

          {session.currentIndex < total - 1 ? (
            <button
              type="button"
              className={isSubmitted ? 'btn btn-primary' : 'btn btn-outline'}
              onClick={() => goIndex(session.currentIndex + 1)}
            >
              <span>{COPY.solver.nextQuestion}</span>
              <ArrowRight size={16} />
            </button>
          ) : !isExamActive ? (
            <button type="button" className="btn btn-primary" onClick={() => setShowSummary(true)}>
              {COPY.solver.finishSession}
            </button>
          ) : null}
        </div>
      </footer>

      <ConfirmDialog
        open={confirmExamOpen}
        title={COPY.exam.confirmSubmitTitle}
        description={`还有 ${unansweredCount} 题未作答。${COPY.exam.confirmSubmitDesc}`}
        confirmLabel="确认交卷"
        cancelLabel="继续作答"
        onConfirm={finalizeExam}
        onCancel={() => setConfirmExamOpen(false)}
      />
      </div>
    </div>
  );
}
