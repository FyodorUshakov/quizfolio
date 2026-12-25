import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  CalendarClock,
  FileText,
  Flame,
  Layers,
  Play,
  Shuffle,
  Stethoscope,
  Timer,
} from 'lucide-react';
import { COPY } from '../config/copy';
import type { CourseMetrics } from '../lib/spacedRepetition';
import type { CourseBank, CourseUserData, PracticeSession, WorkspaceTab } from '../types/zhixu';

interface StudyHomeProps {
  bank: CourseBank;
  data: CourseUserData;
  metrics: CourseMetrics;
  activeDraft: PracticeSession | null;
  resumePosition: number;
  nextSequentialIndex: number;
  onStartQuickPractice: () => void;
  onResumeDraft: () => void;
  onNavigateTab: (tab: WorkspaceTab) => void;
}

export function StudyHome({
  bank,
  data,
  metrics,
  activeDraft,
  resumePosition,
  nextSequentialIndex,
  onStartQuickPractice,
  onResumeDraft,
  onNavigateTab,
}: StudyHomeProps) {
  const modeCards: Array<{
    tab: WorkspaceTab;
    title: string;
    desc: string;
    icon: typeof Layers;
  }> = [
    {
      tab: 'review',
      title: COPY.nav.review,
      desc: `到期 ${metrics.dueIds.length} · 薄弱 ${metrics.weakIds.length}`,
      icon: CalendarClock,
    },
    {
      tab: 'chapter',
      title: COPY.nav.chapter,
      desc: `${bank.chapters.length} 章 · 按考纲顺序`,
      icon: Layers,
    },
    {
      tab: 'highFreq',
      title: COPY.nav.highFreq,
      desc: `${metrics.highFreqIds.length} 题`,
      icon: Flame,
    },
    {
      tab: 'random',
      title: COPY.nav.random,
      desc: '自选章节、题型与题量',
      icon: Shuffle,
    },
    {
      tab: 'mistakes',
      title: COPY.nav.mistakes,
      desc: `${metrics.mistakeIds.length} 题待订正`,
      icon: AlertCircle,
    },
    {
      tab: 'favorites',
      title: COPY.nav.favorites,
      desc: `${data.stars.length} 收藏 · ${data.flags.length} 标记`,
      icon: Bookmark,
    },
    {
      tab: 'cases',
      title: COPY.nav.cases,
      desc: `${metrics.caseIds.length} 道病例题`,
      icon: Stethoscope,
    },
    {
      tab: 'subjective',
      title: COPY.nav.subjective,
      desc: `${metrics.subjectiveIds.length} 道主观题`,
      icon: FileText,
    },
    {
      tab: 'exam',
      title: COPY.nav.exam,
      desc: bank.exam ? `${bank.exam.minutes} 分钟闭卷自测` : '限时模拟组卷',
      icon: Timer,
    },
  ];

  const nextHint =
    metrics.dueIds.length > 0
      ? `到期 ${metrics.dueIds.length} 题待复习`
      : metrics.mistakeIds.length > 0
        ? `错题本还有 ${metrics.mistakeIds.length} 题未订正`
        : '暂无待复习项目，可按章节继续练习';

  const quickStartLabel =
    nextSequentialIndex > 0 && nextSequentialIndex < bank.questions.length
      ? `继续顺序练习（${nextSequentialIndex + 1}/${bank.questions.length}）`
      : COPY.studyHome.startPractice;

  return (
    <div className="stack-lg">
      {/* Authentic flutter.dev #042b59 Get Started Banner with geometric facets */}
      <section className="flutter-banner stack-md">
        <div className="between wrap" style={{ alignItems: 'flex-start' }}>
          <div className="stack-xs" style={{ gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: '#81ddf9' }}>
              {bank.subject}
            </span>
            <h1 style={{ fontSize: 30, fontWeight: 600 }}>{bank.name}</h1>
            <p className="flutter-banner-sub">
              已完成 {metrics.attemptedCount} / {metrics.totalQuestions} 题（{metrics.completionRate}%）
              {activeDraft
                ? ` · 上次停在「${activeDraft.modeLabel}」第 ${resumePosition}/${activeDraft.questionIds.length} 题`
                : ''}
            </p>
          </div>
        </div>

        <div className="progress-track" style={{ maxWidth: 460 }}>
          <div className="progress-fill" style={{ width: `${metrics.completionRate}%` }} />
        </div>

        <div className="row wrap" style={{ gap: 10 }}>
          {activeDraft ? (
            <>
              <button type="button" className="btn btn-white" onClick={onResumeDraft}>
                <Play size={15} />
                <span>
                  {activeDraft.isExam
                    ? `继续模拟考试（${resumePosition}/${activeDraft.questionIds.length}）`
                    : `继续上次练习（${resumePosition}/${activeDraft.questionIds.length}）`}
                </span>
              </button>
              <button
                type="button"
                className="btn btn-white-quiet"
                onClick={onStartQuickPractice}
              >
                <span>{quickStartLabel}</span>
                <ArrowRight size={15} />
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-white" onClick={onStartQuickPractice}>
                <Play size={15} />
                <span>{quickStartLabel}</span>
              </button>
              <button
                type="button"
                className="btn btn-white-quiet"
                onClick={() =>
                  onNavigateTab(
                    metrics.dueIds.length > 0
                      ? 'review'
                      : metrics.mistakeIds.length > 0
                        ? 'mistakes'
                        : 'chapter',
                  )
                }
              >
                <span>{nextHint}</span>
                <ArrowRight size={15} />
              </button>
            </>
          )}
        </div>
      </section>

      <section className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-value">{metrics.totalQuestions}</div>
          <div className="kpi-label">{COPY.studyHome.metrics.total}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-value">{metrics.completionRate}%</div>
          <div className="kpi-label">{COPY.studyHome.metrics.completion}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-value">
            {metrics.objectiveAttempted > 0 ? `${metrics.objectiveAccuracy}%` : '—'}
          </div>
          <div className="kpi-label">{COPY.studyHome.metrics.accuracy}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-value">
            {metrics.syllabusPracticed}
            <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--text-muted)' }}>
              /{metrics.syllabusTotal}
            </span>
          </div>
          <div className="kpi-label">{COPY.studyHome.metrics.pointsPracticed}</div>
        </div>
      </section>

      <section className="stack-sm">
        <h2 style={{ fontSize: 18, fontWeight: 600 }}>{COPY.studyHome.modesHeading}</h2>
        <div className="mode-grid">
          {modeCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.tab}
                type="button"
                className="mode-card"
                onClick={() => onNavigateTab(card.tab)}
              >
                <div className="between" style={{ width: '100%' }}>
                  <div
                    className="studio-icon"
                    style={{ width: 36, height: 36, borderRadius: 11 }}
                  >
                    <Icon size={17} />
                  </div>
                  <ArrowRight size={15} className="arrow-shift" color="var(--text-muted)" />
                </div>
                <div className="stack-xs" style={{ gap: 2 }}>
                  <div style={{ fontWeight: 600, fontSize: 15.5, color: 'var(--text-heading)' }}>
                    {card.title}
                  </div>
                  <div className="subtle-text">{card.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
