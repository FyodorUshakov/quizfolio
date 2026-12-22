import { ArrowRight, Play } from 'lucide-react';
import { useMemo, useState } from 'react';
import { COPY } from '../config/copy';
import type { CourseMetrics } from '../lib/spacedRepetition';
import { getReviewQueue, isQuestionMastered, isQuestionWeak } from '../lib/spacedRepetition';
import type { CourseBank, CourseUserData } from '../types/zhixu';

interface ReviewPlanViewProps {
  bank: CourseBank;
  data: CourseUserData;
  metrics: CourseMetrics;
  onStartPractice: (label: string, questionIds: string[]) => void;
}

export function ReviewPlanView({
  bank,
  data,
  metrics,
  onStartPractice,
}: ReviewPlanViewProps) {
  const queue = useMemo(() => getReviewQueue(bank, data), [bank, data]);

  const chapterStats = useMemo(() => {
    return bank.chapters.map((ch) => {
      const qs = bank.questions.filter((q) => q.chapter === ch.name);
      const weak = qs.filter((q) => isQuestionWeak(data.records[q.id]));
      return { name: ch.name, total: qs.length, weakIds: weak.map((q) => q.id) };
    });
  }, [bank.chapters, bank.questions, data.records]);

  return (
    <div className="stack-lg">
      <header className="stack-xs">
        <h1 style={{ fontSize: 24, fontWeight: 700 }}>{COPY.review.heading}</h1>
        <p className="muted">{COPY.review.subtitle}</p>
      </header>

      <section className="kpi-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <div className="kpi-card">
          <div className="kpi-value" style={{ color: 'var(--brand)' }}>
            {metrics.dueIds.length}
          </div>
          <div className="kpi-label">{COPY.review.dueLabel}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-value" style={{ color: 'var(--danger)' }}>
            {metrics.weakIds.length}
          </div>
          <div className="kpi-label">{COPY.review.weakLabel}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-value" style={{ color: 'var(--success)' }}>
            {metrics.masteredIds.length}
          </div>
          <div className="kpi-label">{COPY.review.masteredLabel}</div>
        </div>
      </section>

      <div className="row wrap">
        <button
          type="button"
          className="btn btn-primary"
          disabled={metrics.dueIds.length === 0}
          onClick={() => onStartPractice(COPY.review.reviewDueBtn, metrics.dueIds)}
        >
          <Play size={15} />
          <span>
            {COPY.review.reviewDueBtn}（{metrics.dueIds.length}）
          </span>
        </button>
        <button
          type="button"
          className="btn btn-tonal"
          disabled={metrics.weakIds.length === 0}
          onClick={() => onStartPractice(COPY.review.practiceWeakBtn, metrics.weakIds)}
        >
          <span>
            {COPY.review.practiceWeakBtn}（{metrics.weakIds.length}）
          </span>
        </button>
      </div>

      <section className="stack-sm">
        <h2 style={{ fontSize: 16, fontWeight: 700 }}>{COPY.review.weakChaptersHeading}</h2>
        <div className="stack-xs">
          {chapterStats.map((ch) => (
            <button
              key={ch.name}
              type="button"
              className="list-row"
              disabled={ch.weakIds.length === 0}
              onClick={() => onStartPractice(`${ch.name} · 薄弱强化`, ch.weakIds)}
            >
              <div>
                <div style={{ fontWeight: 600 }}>{ch.name}</div>
                <div className="subtle-text">
                  共 {ch.total} 题 · 薄弱 {ch.weakIds.length} 题
                </div>
              </div>
              <span className={`badge ${ch.weakIds.length > 0 ? 'badge-danger' : 'badge-success'}`}>
                {ch.weakIds.length > 0 ? '去强化' : '状态良好'}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="stack-sm">
        <h2 style={{ fontSize: 16, fontWeight: 700 }}>{COPY.review.scheduleHeading}</h2>
        {queue.length === 0 ? (
          <div className="surface-card muted">{COPY.review.emptyQueue}</div>
        ) : (
          <div className="stack-xs">
            {queue.slice(0, 12).map((q) => {
              const rec = data.records[q.id];
              const due = rec.nextReviewAt <= Date.now();
              return (
                <button
                  key={q.id}
                  type="button"
                  className="list-row"
                  onClick={() => onStartPractice('定向复习', [q.id])}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 600,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {q.knowledgePoint || q.stem}
                    </div>
                    <div className="subtle-text">
                      {q.chapter} · 已练 {rec.attempts} 次 · 间隔 {rec.intervalDays} 天
                    </div>
                  </div>
                  <div className="row" style={{ gap: 8, flexShrink: 0 }}>
                    <span className={`badge ${due ? 'badge-brand' : ''}`}>
                      {due ? '已到期' : '计划中'}
                    </span>
                    <ArrowRight size={15} color="var(--text-muted)" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

type SyllabusFilter = 'all' | 'covered' | 'uncovered' | 'practiced' | 'unpracticed' | 'weak' | 'mastered';

interface SyllabusViewProps {
  bank: CourseBank;
  data: CourseUserData;
  metrics: CourseMetrics;
  onStartPractice: (label: string, questionIds: string[]) => void;
}

export function SyllabusView({ bank, data, metrics, onStartPractice }: SyllabusViewProps) {
  const [filter, setFilter] = useState<SyllabusFilter>('all');

  const items = useMemo(() => {
    return bank.syllabus.map((sp) => {
      const qs = bank.questions.filter((q) => q.pointId === sp.id);
      const recs = qs.map((q) => data.records[q.id]).filter(Boolean);
      const practiced = recs.length > 0;
      const weak = recs.some((r) => isQuestionWeak(r));
      const mastered = practiced && recs.every((r) => isQuestionMastered(r));
      return { sp, qs, practiced, weak, mastered };
    });
  }, [bank.questions, bank.syllabus, data.records]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (filter === 'covered') return item.qs.length > 0;
      if (filter === 'uncovered') return item.qs.length === 0;
      if (filter === 'practiced') return item.practiced;
      if (filter === 'unpracticed') return !item.practiced;
      if (filter === 'weak') return item.weak;
      if (filter === 'mastered') return item.mastered;
      return true;
    });
  }, [filter, items]);

  const coveragePct = metrics.syllabusTotal
    ? Math.round((metrics.syllabusCovered / metrics.syllabusTotal) * 100)
    : 0;

  return (
    <div className="stack-lg">
      <header className="stack-xs">
        <h1 style={{ fontSize: 24, fontWeight: 700 }}>{COPY.syllabus.heading}</h1>
        <p className="muted">{COPY.syllabus.subtitle}</p>
      </header>

      <section className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-value">{coveragePct}%</div>
          <div className="kpi-label">题库覆盖</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-value">{metrics.syllabusPracticed}</div>
          <div className="kpi-label">个人已练</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-value" style={{ color: 'var(--success)' }}>
            {metrics.syllabusMastered}
          </div>
          <div className="kpi-label">已掌握</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-value" style={{ color: 'var(--danger)' }}>
            {metrics.syllabusWeak}
          </div>
          <div className="kpi-label">薄弱考点</div>
        </div>
      </section>

      <div className="row wrap" style={{ gap: 8 }}>
        {(Object.keys(COPY.syllabus.filters) as SyllabusFilter[]).map((key) => (
          <button
            key={key}
            type="button"
            className={`chip ${filter === key ? 'active' : ''}`}
            onClick={() => setFilter(key)}
          >
            {COPY.syllabus.filters[key]}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="surface-card muted">当前筛选条件下暂无考点。</div>
      ) : (
        <div className="stack-xs">
          {filtered.map(({ sp, qs, weak, mastered }) => (
            <button
              key={sp.id}
              type="button"
              className="list-row"
              disabled={qs.length === 0}
              onClick={() => onStartPractice(sp.knowledgePoint, qs.map((q) => q.id))}
            >
              <div className="stack-xs" style={{ gap: 3, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{sp.knowledgePoint}</div>
                <div className="subtle-text">
                  {sp.chapter}
                  {sp.level ? ` · ${sp.level}` : ''}
                  {sp.syllabusReference ? ` · ${sp.syllabusReference}` : ''}
                </div>
              </div>
              <div className="row" style={{ gap: 8, flexShrink: 0 }}>
                {sp.frequency === '高频' ? <span className="badge badge-brand">高频</span> : null}
                {weak ? <span className="badge badge-danger">薄弱</span> : null}
                {mastered ? <span className="badge badge-success">已掌握</span> : null}
                <span className="badge">{qs.length} 题</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
