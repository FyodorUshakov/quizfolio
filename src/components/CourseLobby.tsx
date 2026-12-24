import {
  ArrowRight,
  Download,
  FilePlus2,
  FolderCog,
  GraduationCap,
  Moon,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import { useRef } from 'react';
import { COPY } from '../config/copy';
import { computeCourseMetrics } from '../lib/spacedRepetition';
import { loadCourseData } from '../lib/storage';
import type { CourseBank, LibraryTab, ThemePreference } from '../types/zhixu';

interface CourseLobbyProps {
  banks: CourseBank[];
  theme: ThemePreference;
  isDarkRendered: boolean;
  onToggleTheme: () => void;
  onSelectCourse: (courseId: string) => void;
  onOpenLibrary: (tab: LibraryTab) => void;
  onExportAll: () => void;
  onImportFiles: (files: FileList) => void;
}

export function CourseLobby({
  banks,
  isDarkRendered,
  onToggleTheme,
  onSelectCourse,
  onOpenLibrary,
  onExportAll,
  onImportFiles,
}: CourseLobbyProps) {
  const quickImportRef = useRef<HTMLInputElement | null>(null);

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <header className="site-header">
        <div className="site-header-inner">
          <div className="brand-mark">
            <div className="brand-logo" aria-hidden="true">
              <GraduationCap size={19} strokeWidth={2.2} />
            </div>
            <div>
              <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.2 }}>
                {COPY.brand.name}
              </div>
              <div className="subtle-text" style={{ fontSize: 12, lineHeight: 1.2 }}>
                {COPY.brand.subtitle}
              </div>
            </div>
          </div>

          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="icon-btn"
              onClick={onToggleTheme}
              title={isDarkRendered ? '切换浅色外观' : '切换深色外观'}
              aria-label={isDarkRendered ? '切换浅色外观' : '切换深色外观'}
            >
              {isDarkRendered ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onOpenLibrary('import')}
            >
              <Upload size={15} />
              <span>{COPY.lobby.importQuickBtn}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="container stack-lg" style={{ flex: 1 }}>
        <section className="stack-md">
          <div className="between wrap">
            <div className="stack-xs" style={{ gap: 2 }}>
              <h1 style={{ fontSize: 28, fontWeight: 600 }}>{COPY.lobby.coursesHeading}</h1>
              <p className="subtle-text">{COPY.brand.storageBadge}</p>
            </div>

            <div className="row wrap" style={{ gap: 8 }}>
              <input
                ref={quickImportRef}
                type="file"
                accept=".json,application/json"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onImportFiles(e.target.files);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="btn btn-tonal"
                onClick={() => quickImportRef.current?.click()}
                title="一键导入全量备份，或同时多选多个科目 JSON 文件"
              >
                <Upload size={15} />
                <span>{COPY.lobby.importAllBtn}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                disabled={banks.length === 0}
                onClick={onExportAll}
                title="一键导出所有科目题库与学习记录"
              >
                <Download size={15} />
                <span>{COPY.lobby.exportAllBtn}</span>
              </button>
            </div>
          </div>

          {banks.length === 0 ? (
            <div className="surface-card stack-sm" style={{ alignItems: 'flex-start' }}>
              <p className="muted">{COPY.lobby.coursesEmpty}</p>
              <div className="row wrap" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => quickImportRef.current?.click()}
                >
                  <Upload size={15} />
                  <span>{COPY.lobby.importAllBtn}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => onOpenLibrary('import')}
                >
                  <span>{COPY.lobby.customActions.import.title}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="course-grid">
              {banks.map((bank) => {
                const data = loadCourseData(bank.id, bank);
                const metrics = computeCourseMetrics(bank, data);
                return (
                  <button
                    key={bank.id}
                    type="button"
                    className="course-card"
                    onClick={() => onSelectCourse(bank.id)}
                  >
                    <div className="between" style={{ width: '100%' }}>
                      <span className={`badge ${bank.isBuiltin ? 'badge-brand' : ''}`}>
                        {bank.isBuiltin ? COPY.lobby.demoTag : COPY.lobby.customTag}
                      </span>
                      <span className="subtle-text tabular-nums">
                        {bank.questions.length} {COPY.lobby.questionCountUnit}
                      </span>
                    </div>

                    <div className="stack-xs" style={{ gap: 4 }}>
                      <div style={{ fontSize: 20, fontWeight: 600, color: 'var(--text-heading)' }}>
                        {bank.subject || bank.name}
                      </div>
                      <div className="subtle-text">
                        {bank.chapters.length} 章 · {bank.syllabus.length} 个考点
                      </div>
                    </div>

                    <div className="stack-xs" style={{ width: '100%', gap: 8, marginTop: 'auto' }}>
                      <div className="between subtle-text">
                        <span className="tabular-nums">进度 {metrics.completionRate}%</span>
                        <span
                          className="row arrow-shift"
                          style={{ gap: 4, color: 'var(--brand)', fontWeight: 600 }}
                        >
                          开始 <ArrowRight size={14} />
                        </span>
                      </div>
                      <div className="progress-track">
                        <div
                          className="progress-fill"
                          style={{ width: `${metrics.completionRate}%` }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="stack-md">
          <div className="between wrap">
            <h2 style={{ fontSize: 20, fontWeight: 600 }}>{COPY.lobby.customSectionHeading}</h2>
            <span className="subtle-text">{COPY.lobby.customSectionBadge}</span>
          </div>

          <div className="studio-grid">
            <button
              type="button"
              className="studio-tile"
              onClick={() => onOpenLibrary('import')}
            >
              <div className="studio-icon">
                <Upload size={19} />
              </div>
              <div className="stack-xs" style={{ gap: 4 }}>
                <div style={{ fontWeight: 600, fontSize: 15.5, color: 'var(--text-heading)' }}>
                  {COPY.lobby.customActions.import.title}
                </div>
                <div className="subtle-text">{COPY.lobby.customActions.import.desc}</div>
              </div>
            </button>

            <button
              type="button"
              className="studio-tile"
              onClick={() => onOpenLibrary('make')}
            >
              <div className="studio-icon">
                <FilePlus2 size={19} />
              </div>
              <div className="stack-xs" style={{ gap: 4 }}>
                <div style={{ fontWeight: 600, fontSize: 15.5, color: 'var(--text-heading)' }}>
                  {COPY.lobby.customActions.make.title}
                </div>
                <div className="subtle-text">{COPY.lobby.customActions.make.desc}</div>
              </div>
            </button>

            <button
              type="button"
              className="studio-tile"
              onClick={() => onOpenLibrary('manage')}
            >
              <div className="studio-icon">
                <FolderCog size={19} />
              </div>
              <div className="stack-xs" style={{ gap: 4 }}>
                <div style={{ fontWeight: 600, fontSize: 15.5, color: 'var(--text-heading)' }}>
                  {COPY.lobby.customActions.manage.title}
                </div>
                <div className="subtle-text">{COPY.lobby.customActions.manage.desc}</div>
              </div>
            </button>

            <button
              type="button"
              className="studio-tile"
              onClick={() => onOpenLibrary('ai')}
            >
              <div className="studio-icon">
                <Sparkles size={19} />
              </div>
              <div className="stack-xs" style={{ gap: 4 }}>
                <div style={{ fontWeight: 600, fontSize: 15.5, color: 'var(--text-heading)' }}>
                  {COPY.lobby.customActions.ai.title}
                </div>
                <div className="subtle-text">{COPY.lobby.customActions.ai.desc}</div>
              </div>
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
