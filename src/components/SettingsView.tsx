import { Download, Keyboard, Monitor, Moon, RotateCcw, Sun, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { COPY } from '../config/copy';
import { buildExportJson, parseAndValidateJsonImport } from '../lib/bankParser';
import { downloadTextFile } from '../lib/storage';
import { getSystemPrefersDark } from '../lib/theme';
import type { CourseBank, CourseUserData, ThemePreference } from '../types/zhixu';
import { ConfirmDialog } from './ConfirmDialog';

interface SettingsViewProps {
  bank: CourseBank;
  data: CourseUserData;
  theme: ThemePreference;
  onChangeTheme: (pref: ThemePreference) => void;
  onImportToCourse: (bank?: CourseBank, data?: Partial<CourseUserData>) => void;
  onResetCourseProgress: () => void;
  onRestoreDemo: () => void;
  onNotify: (msg: string) => void;
}

export function SettingsView({
  bank,
  data,
  theme,
  onChangeTheme,
  onImportToCourse,
  onResetCourseProgress,
  onRestoreDemo,
  onNotify,
}: SettingsViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const osDark = getSystemPrefersDark();

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseAndValidateJsonImport(text);
      onImportToCourse(parsed.bank, parsed.data);
      onNotify(
        parsed.kind === 'full'
          ? '已导入题库与完整学习记录'
          : parsed.kind === 'bank'
            ? '已导入考纲与题库'
            : '已合并恢复学习记录',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '导入失败');
    }
  };

  return (
    <div className="stack-lg page-narrow">
      <header className="stack-xs">
        <h1 style={{ fontSize: 24, fontWeight: 700 }}>{COPY.settings.heading}</h1>
      </header>

      <section className="surface-card stack-md">
        <div className="stack-xs" style={{ gap: 4 }}>
          <h2 style={{ fontSize: 16, fontWeight: 700 }}>{COPY.settings.appearanceHeading}</h2>
          <p className="subtle-text">{COPY.settings.appearanceDesc}</p>
        </div>

        <div className="pill-tabs" role="radiogroup" aria-label={COPY.settings.appearanceHeading}>
          <button
            type="button"
            className={`pill-tab ${theme === 'system' ? 'active' : ''}`}
            onClick={() => onChangeTheme('system')}
          >
            <Monitor size={14} />
            <span>
              {COPY.settings.themeOptions.system}（当前{osDark ? '深色' : '浅色'}）
            </span>
          </button>
          <button
            type="button"
            className={`pill-tab ${theme === 'light' ? 'active' : ''}`}
            onClick={() => onChangeTheme('light')}
          >
            <Sun size={14} />
            <span>{COPY.settings.themeOptions.light}</span>
          </button>
          <button
            type="button"
            className={`pill-tab ${theme === 'dark' ? 'active' : ''}`}
            onClick={() => onChangeTheme('dark')}
          >
            <Moon size={14} />
            <span>{COPY.settings.themeOptions.dark}</span>
          </button>
        </div>
      </section>

      <section className="surface-card stack-md">
        <div className="stack-xs" style={{ gap: 4 }}>
          <h2 style={{ fontSize: 16, fontWeight: 700 }}>{COPY.settings.dataHeading}</h2>
          <p className="subtle-text">{COPY.settings.dataDesc}</p>
        </div>

        <div className="row wrap" style={{ gap: 10 }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              downloadTextFile(`${bank.name}-完整备份.json`, buildExportJson({ bank, data }));
              onNotify('已导出完整备份');
            }}
          >
            <Download size={15} />
            <span>{COPY.settings.exportFull}</span>
          </button>

          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              downloadTextFile(`${bank.name}-学习记录.json`, buildExportJson({ data }));
              onNotify('已导出学习记录');
            }}
          >
            <span>{COPY.settings.exportRecords}</span>
          </button>

          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              downloadTextFile(`${bank.name}-考纲与题库.json`, buildExportJson({ bank }));
              onNotify('已导出考纲与题库');
            }}
          >
            <span>{COPY.settings.exportBank}</span>
          </button>

          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={(e) => {
              void handleImportFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            className="btn btn-tonal"
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={15} />
            <span>{COPY.settings.importAny}</span>
          </button>
        </div>

        <div className="row wrap" style={{ gap: 10, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => setConfirmReset(true)}
          >
            <RotateCcw size={15} />
            <span>{COPY.settings.resetProgress}</span>
          </button>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              onRestoreDemo();
              onNotify('已恢复内置示例题库');
            }}
          >
            {COPY.settings.restoreDemo}
          </button>
        </div>
      </section>

      <section className="surface-card stack-sm">
        <div className="row" style={{ gap: 8 }}>
          <Keyboard size={17} color="var(--brand)" />
          <h2 style={{ fontSize: 16, fontWeight: 700 }}>{COPY.settings.shortcutsHeading}</h2>
        </div>

        <div className="stack-xs">
          {COPY.settings.shortcutsList.map((item) => (
            <div key={item.keys} className="between wrap" style={{ padding: '6px 0' }}>
              <span className="badge badge-brand" style={{ fontFamily: 'var(--font-mono)' }}>
                {item.keys}
              </span>
              <span className="muted" style={{ fontSize: 14 }}>
                {item.desc}
              </span>
            </div>
          ))}
        </div>
      </section>

      <ConfirmDialog
        open={confirmReset}
        title="清空当前课程学习进度？"
        description={`将清空「${bank.name}」的答题记录、收藏、标记与排除状态，题库本身会保留。`}
        confirmLabel="确认清空"
        cancelLabel="取消"
        danger
        onConfirm={() => {
          onResetCourseProgress();
          setConfirmReset(false);
          onNotify('已清空当前课程进度');
        }}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
}
