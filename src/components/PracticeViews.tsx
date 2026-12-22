import { ArrowRight, Play, Shuffle, Timer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { COPY } from '../config/copy';
import type { CourseMetrics } from '../lib/spacedRepetition';
import type { CourseBank, CourseUserData } from '../types/zhixu';

interface ModeListViewProps {
  mode: 'chapter' | 'highFreq' | 'mistakes' | 'favorites' | 'cases' | 'subjective';
  bank: CourseBank;
  data: CourseUserData;
  metrics: CourseMetrics;
  onStartPractice: (label: string, questionIds: string[]) => void;
}

export function ModeListView({
  mode,
  bank,
  data,
  metrics,
  onStartPractice,
}: ModeListViewProps) {
  const [favSubTab, setFavSubTab] = useState<'stars' | 'flags'>('stars');

  const meta = {
    chapter: { title: COPY.nav.chapter, desc: '按考纲章节顺序系统巩固知识点。' },
    highFreq: { title: COPY.nav.highFreq, desc: '聚焦高频与核心重要度考点题目。' },
    mistakes: { title: COPY.nav.mistakes, desc: '收录最近一次作答未满分的题目，答对后自动移出。' },
    favorites: { title: COPY.nav.favorites, desc: '答题时点击书签收藏或旗标标记的重点题目。' },
    cases: { title: COPY.nav.cases, desc: '集中训练 A3 共用病例与综合案例分析题。' },
    subjective: { title: COPY.nav.subjective, desc: '简答、论述与病例大题背诵及得分点核对。' },
  }[mode];

  const poolIds = useMemo(() => {
    if (mode === 'chapter') return bank.questions.map((q) => q.id);
    if (mode === 'highFreq') return metrics.highFreqIds;
    if (mode === 'mistakes') return metrics.mistakeIds;
    if (mode === 'cases') return metrics.caseIds;
    if (mode === 'subjective') return metrics.subjectiveIds;
    return favSubTab === 'stars' ? data.stars : data.flags;
  }, [bank.questions, data.flags, data.stars, favSubTab, metrics, mode]);

  const poolSet = useMemo(() => new Set(poolIds), [poolIds]);

  const chapterRows = useMemo(() => {
    return bank.chapters.map((ch) => {
      const qs = bank.questions.filter((q) => q.chapter === ch.name && poolSet.has(q.id));
      const done = qs.filter((q) => data.records[q.id]?.attempts > 0).length;
      return { name: ch.name, weight: ch.weight, ids: qs.map((q) => q.id), done };
    });
  }, [bank.chapters, bank.questions, data.records, poolSet]);

  return (
    <div className="stack-lg">
      <header className="between wrap">
        <div className="stack-xs" style={{ gap: 4 }}>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>{meta.title}</h1>
          <p className="muted">{meta.desc}</p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          disabled={poolIds.length === 0}
          onClick={() => onStartPractice(`${meta.title} · 全部`, poolIds)}
        >
          <Play size={15} />
          <span>练习全部 · {poolIds.length} 题</span>
        </button>
      </header>

      {mode === 'favorites' ? (
        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className={`chip ${favSubTab === 'stars' ? 'active' : ''}`}
            onClick={() => setFavSubTab('stars')}
          >
            收藏（{data.stars.length}）
          </button>
          <button
            type="button"
            className={`chip ${favSubTab === 'flags' ? 'active' : ''}`}
            onClick={() => setFavSubTab('flags')}
          >
            标记（{data.flags.length}）
          </button>
        </div>
      ) : null}

      {poolIds.length === 0 ? (
        <div className="surface-card muted">当前模式下暂无题目。</div>
      ) : (
        <div className="stack-xs">
          {chapterRows
            .filter((row) => row.ids.length > 0)
            .map((row) => (
              <button
                key={row.name}
                type="button"
                className="list-row"
                onClick={() => onStartPractice(`${meta.title} · ${row.name}`, row.ids)}
              >
                <div>
                  <div style={{ fontWeight: 600 }}>{row.name}</div>
                  <div className="subtle-text">
                    已做 {row.done} / {row.ids.length} 题
                    {row.weight ? ` · 卷面约 ${row.weight}%` : ''}
                  </div>
                </div>
                <ArrowRight size={16} color="var(--text-muted)" />
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

interface RandomSetupViewProps {
  bank: CourseBank;
  onStartRandom: (label: string, questionIds: string[]) => void;
}

export function RandomSetupView({ bank, onStartRandom }: RandomSetupViewProps) {
  const [chapter, setChapter] = useState('ALL');
  const [qType, setQType] = useState('ALL');
  const [count, setCount] = useState(10);

  const types = useMemo(
    () => Array.from(new Set(bank.questions.map((q) => q.questionType))),
    [bank.questions],
  );

  const matched = useMemo(() => {
    return bank.questions.filter((q) => {
      if (chapter !== 'ALL' && q.chapter !== chapter) return false;
      if (qType !== 'ALL' && q.questionType !== qType) return false;
      return true;
    });
  }, [bank.questions, chapter, qType]);

  const actualCount = Math.min(count, matched.length);

  const handleStart = () => {
    const shuffled = [...matched].sort(() => Math.random() - 0.5).slice(0, actualCount);
    onStartRandom(
      `随机刷题 · ${actualCount} 题`,
      shuffled.map((q) => q.id),
    );
  };

  return (
    <div className="stack-lg page-narrow">
      <header className="stack-xs">
        <h1 style={{ fontSize: 24, fontWeight: 700 }}>{COPY.nav.random}</h1>
        <p className="muted">自定义章节、题型与题量，快速抽题检验薄弱点。</p>
      </header>

      <div className="surface-card stack-md">
        <div className="field">
          <label htmlFor="rand-chapter">章节范围</label>
          <select
            id="rand-chapter"
            className="select"
            value={chapter}
            onChange={(e) => setChapter(e.target.value)}
          >
            <option value="ALL">全部章节（{bank.questions.length} 题）</option>
            {bank.chapters.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="rand-type">题型筛选</label>
          <select
            id="rand-type"
            className="select"
            value={qType}
            onChange={(e) => setQType(e.target.value)}
          >
            <option value="ALL">全部题型</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>抽题数量</label>
          <div className="row wrap" style={{ gap: 8 }}>
            {[5, 10, 20, 30, 50].map((n) => (
              <button
                key={n}
                type="button"
                className={`chip ${count === n ? 'active' : ''}`}
                onClick={() => setCount(n)}
              >
                {n} 题
              </button>
            ))}
          </div>
        </div>

        <div className="between wrap" style={{ paddingTop: 6 }}>
          <span className="subtle-text">当前条件共匹配 {matched.length} 道题</span>
          <button
            type="button"
            className="btn btn-primary"
            disabled={actualCount === 0}
            onClick={handleStart}
          >
            <Shuffle size={15} />
            <span>随机开始 · {actualCount} 题</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface MockExamSetupViewProps {
  bank: CourseBank;
  hasActiveExam: boolean;
  onStartExam: (questionIds: string[], minutes: number) => void;
  onResumeExam: () => void;
}

export function MockExamSetupView({
  bank,
  hasActiveExam,
  onStartExam,
  onResumeExam,
}: MockExamSetupViewProps) {
  const examConfig = useMemo(() => {
    if (bank.exam && bank.exam.slots.length > 0) return bank.exam;
    const typeMap = new Map<string, { count: number; points: number }>();
    for (const q of bank.questions) {
      const prev = typeMap.get(q.questionType);
      if (prev) prev.count += 1;
      else typeMap.set(q.questionType, { count: 1, points: q.points || 1 });
    }
    return {
      minutes: 60,
      slots: Array.from(typeMap.entries()).map(([type, v]) => ({
        type,
        count: v.count,
        points: v.points,
      })),
    };
  }, [bank.exam, bank.questions]);

  const totalScore = examConfig.slots.reduce((s, slot) => s + slot.count * slot.points, 0);
  const totalCount = examConfig.slots.reduce((s, slot) => s + slot.count, 0);

  const buildPaper = () => {
    const selected: string[] = [];
    for (const slot of examConfig.slots) {
      const candidates = bank.questions
        .filter((q) => q.questionType === slot.type)
        .sort(() => Math.random() - 0.5)
        .slice(0, slot.count);
      selected.push(...candidates.map((q) => q.id));
    }
    onStartExam(
      selected.length > 0 ? selected : bank.questions.map((q) => q.id),
      examConfig.minutes,
    );
  };

  return (
    <div className="stack-lg page-narrow">
      <div className="flutter-banner stack-md">
        <span style={{ fontSize: 13, fontWeight: 600, color: '#81ddf9' }}>
          {COPY.exam.badge}
        </span>
        <h1 style={{ fontSize: 28, fontWeight: 600 }} className="tabular-nums">
          {examConfig.minutes} 分钟 · {totalScore} 分
        </h1>
        <p className="flutter-banner-sub">{COPY.exam.ruleNote}</p>

        <div className="row wrap" style={{ gap: 8 }}>
          {examConfig.slots.map((slot) => (
            <span
              key={slot.type}
              className="badge"
              style={{ background: 'rgba(255,255,255,0.14)', color: '#ffffff' }}
            >
              {slot.type} {slot.count}×{slot.points}分
            </span>
          ))}
          <span
            className="badge"
            style={{ background: 'rgba(19,185,253,0.22)', color: '#e7f8ff' }}
          >
            共 {totalCount} 题
          </span>
        </div>

        <div className="row wrap" style={{ marginTop: 4 }}>
          <button type="button" className="btn btn-white" onClick={buildPaper}>
            <Timer size={15} />
            <span>{COPY.exam.startBtn}</span>
          </button>
          {hasActiveExam ? (
            <button type="button" className="btn btn-white-quiet" onClick={onResumeExam}>
              {COPY.exam.resumeBtn}
            </button>
          ) : null}
        </div>
      </div>

      <section className="surface-card stack-sm">
        <h2 style={{ fontSize: 15.5, fontWeight: 700 }}>章节题量分布</h2>
        <div className="stack-xs">
          {bank.chapters.map((ch) => {
            const count = bank.questions.filter((q) => q.chapter === ch.name).length;
            return (
              <div key={ch.name} className="between" style={{ padding: '6px 0' }}>
                <span>{ch.name}</span>
                <span className="subtle-text">
                  {count} 题{ch.weight ? ` · 约 ${ch.weight}%` : ''}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
