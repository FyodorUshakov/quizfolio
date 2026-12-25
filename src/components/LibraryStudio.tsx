import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  FilePlus2,
  FolderCog,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { COPY } from '../config/copy';
import {
  AI_JSON_PROMPT_TEMPLATE,
  AI_PROMPT_TEMPLATE,
  SAMPLE_TEXT_TEMPLATE,
  buildExportJson,
  countTextBlocks,
  parseAndValidateJsonImport,
  parseTextToBank,
} from '../lib/bankParser';
import { downloadTextFile, loadCourseData } from '../lib/storage';
import type {
  CourseBackupEntry,
  CourseBank,
  CourseUserData,
  LibraryTab,
  ThemePreference,
} from '../types/zhixu';
import { ConfirmDialog } from './ConfirmDialog';

interface LibraryStudioProps {
  banks: CourseBank[];
  activeTab: LibraryTab;
  onChangeTab: (tab: LibraryTab) => void;
  onBackToLobby: () => void;
  onImportBank: (bank: CourseBank, data?: Partial<CourseUserData>) => void;
  onImportWorkspace: (entries: CourseBackupEntry[], importedTheme?: ThemePreference) => void;
  onImportFiles: (files: FileList) => Promise<void> | void;
  onExportAll: () => void;
  onDeleteBank: (bankId: string) => void;
  onOpenCourse: (bankId: string) => void;
  onNotify: (msg: string) => void;
}

export function LibraryStudio({
  banks,
  activeTab,
  onChangeTab,
  onBackToLobby,
  onImportBank,
  onImportWorkspace,
  onImportFiles,
  onExportAll,
  onDeleteBank,
  onOpenCourse,
  onNotify,
}: LibraryStudioProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const manageImportRef = useRef<HTMLInputElement | null>(null);
  const [importJsonText, setImportJsonText] = useState('');
  const [importError, setImportError] = useState('');
  const [aiPromptMode, setAiPromptMode] = useState<'json' | 'text'>('json');

  // Make bank form state
  const [bankName, setBankName] = useState('');
  const [subject, setSubject] = useState('');
  const [defaultChapter, setDefaultChapter] = useState('第一章');
  const [enableExam, setEnableExam] = useState(true);
  const [examMinutes, setExamMinutes] = useState(60);
  const [rawText, setRawText] = useState('');
  const [previewJson, setPreviewJson] = useState('');
  const [previewBank, setPreviewBank] = useState<CourseBank | null>(null);
  const [previewWarnings, setPreviewWarnings] = useState<string[]>([]);
  const [previewErrors, setPreviewErrors] = useState<string[]>([]);
  const [editingJson, setEditingJson] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<CourseBank | null>(null);

  const detectedBlocks = useMemo(() => countTextBlocks(rawText), [rawText]);
  const totalQuestionsCount = useMemo(
    () => banks.reduce((sum, b) => sum + b.questions.length, 0),
    [banks],
  );

  const handleCopyPrompt = async (mode: 'json' | 'text') => {
    const content = mode === 'json' ? AI_JSON_PROMPT_TEMPLATE : AI_PROMPT_TEMPLATE;
    try {
      await navigator.clipboard.writeText(content);
      onNotify(mode === 'json' ? '已复制 AI 生成 JSON 提示词' : '已复制 AI 纯文本制题提示词');
    } catch {
      onNotify('复制失败，请手动选中复制');
    }
  };

  const handleDownloadTemplate = () => {
    downloadTextFile('题册题库模板.txt', SAMPLE_TEXT_TEMPLATE, 'text/plain;charset=utf-8');
    onNotify('已下载文本模板：题册题库模板.txt');
  };

  const handleFileChange = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (files.length > 1) {
      setImportError('');
      await onImportFiles(files);
      onChangeTab('manage');
      return;
    }
    const text = await files[0].text();
    setImportJsonText(text);
    setImportError('');
  };

  const handleRunJsonImport = () => {
    setImportError('');
    try {
      const normalized = parseAndValidateJsonImport(importJsonText);
      if (normalized.kind === 'workspace' && normalized.courses) {
        onImportWorkspace(normalized.courses, normalized.theme);
        setImportJsonText('');
        onChangeTab('manage');
        return;
      }
      if (!normalized.bank) {
        setImportError('此文件仅包含学习记录。若要恢复学习记录，请进入对应课程的「设置与数据」导入。');
        return;
      }
      onImportBank(normalized.bank, normalized.data);
      onNotify(`成功导入题库「${normalized.bank.name}」（共 ${normalized.bank.questions.length} 题）`);
      setImportJsonText('');
      onChangeTab('manage');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleGeneratePreview = () => {
    const res = parseTextToBank({
      rawText,
      bankName: bankName || subject || '新建自定义题库',
      subject: subject || bankName || '自定义课程',
      defaultChapter,
      enableExam,
      examMinutes,
    });
    setPreviewWarnings(res.warnings);
    setPreviewErrors(res.errors);
    if (res.errors.length === 0) {
      setPreviewBank(res.bank);
      setPreviewJson(buildExportJson({ bank: res.bank }));
      setEditingJson(false);
    } else {
      setPreviewBank(null);
      setPreviewJson('');
    }
  };

  const handleRevalidateEditedJson = () => {
    try {
      const normalized = parseAndValidateJsonImport(previewJson);
      if (!normalized.bank) {
        setPreviewErrors(['JSON 中未找到有效的题库结构']);
        return;
      }
      setPreviewBank(normalized.bank);
      setPreviewErrors([]);
      setPreviewWarnings(normalized.warnings);
      onNotify('JSON 校验通过');
    } catch (err) {
      setPreviewErrors([err instanceof Error ? err.message : String(err)]);
    }
  };

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <header className="site-header">
        <div className="site-header-inner">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onBackToLobby}
            style={{ paddingLeft: 6 }}
          >
            <ArrowLeft size={17} />
            <span>返回课程</span>
          </button>
          <div className="row" style={{ gap: 10 }}>
            <span className="subtle-text">{COPY.brand.storageBadge}</span>
            <button type="button" className="btn btn-outline" onClick={handleDownloadTemplate}>
              <Download size={15} />
              <span>{COPY.library.downloadTemplate}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="container stack-lg" style={{ flex: 1 }}>
      <div className="stack-xs">
        <h1 style={{ fontSize: 26, fontWeight: 600 }}>{COPY.library.heading}</h1>
        <p className="muted">{COPY.library.subtitle}</p>
      </div>

      <div className="pill-tabs" role="tablist" aria-label={COPY.library.heading}>
        {(
          [
            ['manage', COPY.library.tabs.manage, FolderCog],
            ['import', COPY.library.tabs.import, Upload],
            ['make', COPY.library.tabs.make, FilePlus2],
            ['ai', COPY.library.tabs.ai, Sparkles],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={`pill-tab ${activeTab === id ? 'active' : ''}`}
            onClick={() => onChangeTab(id)}
          >
            <Icon size={14} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {activeTab === 'manage' ? (
        <section className="stack-sm">
          <div className="surface-card between wrap" style={{ background: 'var(--bg-subtle)' }}>
            <div className="stack-xs" style={{ gap: 2 }}>
              <strong style={{ fontSize: 15 }}>全部课程一键备份与恢复</strong>
              <span className="subtle-text">
                当前共 {banks.length} 门课程 · {totalQuestionsCount} 题（导出包含全部题库、学习记录与进度）
              </span>
            </div>
            <div className="row wrap" style={{ gap: 8 }}>
              <input
                ref={manageImportRef}
                type="file"
                accept=".json,application/json"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    void onImportFiles(e.target.files);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="btn btn-tonal"
                onClick={() => manageImportRef.current?.click()}
              >
                <Upload size={14} />
                <span>一键导入（全量/多选）</span>
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={banks.length === 0}
                onClick={onExportAll}
              >
                <Download size={14} />
                <span>一键导出全部</span>
              </button>
            </div>
          </div>

          {banks.map((b) => (
            <div key={b.id} className="surface-card between wrap">
              <div className="stack-xs" style={{ gap: 3 }}>
                <div className="row" style={{ gap: 8 }}>
                  <strong style={{ fontSize: 16 }}>{b.name}</strong>
                  <span className={`badge ${b.isBuiltin ? 'badge-brand' : ''}`}>
                    {b.isBuiltin ? '内置示例' : '本地题库'}
                  </span>
                </div>
                <span className="subtle-text">
                  {b.subject} · {b.chapters.length} 章 · {b.questions.length} 题
                </span>
              </div>

              <div className="row wrap" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-tonal"
                  onClick={() => onOpenCourse(b.id)}
                >
                  打开课程
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    const payload = buildExportJson({ bank: b, data: loadCourseData(b.id, b) });
                    downloadTextFile(`${b.name}-完整备份.json`, payload);
                    onNotify(`已导出「${b.name}」完整备份`);
                  }}
                >
                  <Download size={14} />
                  <span>备份 JSON</span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="删除题库"
                  aria-label={`删除 ${b.name}`}
                  onClick={() => setDeleteTarget(b)}
                >
                  <Trash2 size={16} color="var(--danger)" />
                </button>
              </div>
            </div>
          ))}
        </section>
      ) : null}

      {activeTab === 'import' ? (
        <section className="surface-card stack-md">
          <div className="between wrap">
            <div>
              <h2 style={{ fontSize: 16, fontWeight: 700 }}>导入单科 JSON 或多科全量备份</h2>
              <p className="subtle-text">
                支持单科 `zhixu.custom.v1`、全量备份 `zhixu.workspace.v1`，以及同时多选多个 JSON 文件一键批量导入。
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                void handleFileChange(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="btn btn-tonal"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={15} />
              <span>选择 JSON 文件（支持多选）</span>
            </button>
          </div>

          <textarea
            className="textarea mono"
            rows={10}
            placeholder='粘贴 JSON 内容，或点击上方“选择 JSON 文件”上传…'
            value={importJsonText}
            onChange={(e) => setImportJsonText(e.target.value)}
          />

          {importError ? (
            <div className="analysis-banner bad" style={{ fontSize: 13.5 }}>
              {importError}
            </div>
          ) : null}

          <div className="between wrap">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void handleCopyPrompt('json')}
            >
              <Sparkles size={14} />
              <span>复制 AI 生成 JSON 提示词</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!importJsonText.trim()}
              onClick={handleRunJsonImport}
            >
              <Check size={15} />
              <span>校验并导入题库</span>
            </button>
          </div>
        </section>
      ) : null}

      {activeTab === 'make' ? (
        <section className="stack-md">
          <div className="surface-card stack-md">
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: 12,
              }}
            >
              <div className="field">
                <label htmlFor="mk-name">题库名称</label>
                <input
                  id="mk-name"
                  className="input"
                  placeholder="例如：内科学期末题库"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="mk-subject">课程名称</label>
                <input
                  id="mk-subject"
                  className="input"
                  placeholder="例如：内科学"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="mk-ch">默认章节</label>
                <input
                  id="mk-ch"
                  className="input"
                  value={defaultChapter}
                  onChange={(e) => setDefaultChapter(e.target.value)}
                />
              </div>
            </div>

            <div className="row wrap" style={{ gap: 16 }}>
              <label className="row" style={{ gap: 8, cursor: 'pointer', fontSize: 14 }}>
                <input
                  type="checkbox"
                  checked={enableExam}
                  onChange={(e) => setEnableExam(e.target.checked)}
                />
                <span>配置模拟考试</span>
              </label>
              {enableExam ? (
                <div className="row" style={{ gap: 8 }}>
                  <span className="subtle-text">考试分钟</span>
                  <input
                    type="number"
                    className="input"
                    style={{ width: 88, padding: '6px 10px' }}
                    min={5}
                    max={240}
                    value={examMinutes}
                    onChange={(e) => setExamMinutes(Number(e.target.value) || 60)}
                  />
                </div>
              ) : null}
            </div>

            <div className="field">
              <div className="between wrap">
                <label htmlFor="mk-text">试卷文本（题块之间用 --- 分隔）</label>
                <span className="badge badge-brand">识别到 {detectedBlocks} 个题块</span>
              </div>
              <textarea
                id="mk-text"
                className="textarea mono"
                rows={12}
                placeholder="粘贴格式化题目文本，或点击下方「填入格式示例」快速体验…"
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
              />
            </div>

            <div className="between wrap">
              <div className="row wrap" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    setRawText(SAMPLE_TEXT_TEMPLATE);
                    if (!bankName) setBankName('神经病学自制示例');
                    if (!subject) setSubject('神经病学');
                  }}
                >
                  填入格式示例
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => void handleCopyPrompt('text')}
                >
                  <Copy size={14} />
                  <span>复制 AI 文本提示词</span>
                </button>
              </div>
              <button type="button" className="btn btn-primary" onClick={handleGeneratePreview}>
                生成并校验
              </button>
            </div>
          </div>

          {previewErrors.length > 0 ? (
            <div className="surface-card stack-xs" style={{ borderColor: 'var(--danger)' }}>
              <strong style={{ color: 'var(--danger)' }}>校验未通过</strong>
              {previewErrors.map((err, i) => (
                <div key={i} style={{ fontSize: 13.5, color: 'var(--danger)' }}>
                  • {err}
                </div>
              ))}
            </div>
          ) : null}

          {previewBank ? (
            <div className="surface-card stack-md">
              <div className="between wrap">
                <div>
                  <strong style={{ fontSize: 16 }}>导入预览 · {previewBank.name}</strong>
                  <div className="subtle-text">
                    共解析 {previewBank.questions.length} 题 · {previewBank.chapters.length} 个章节
                  </div>
                </div>
                <div className="row wrap" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setEditingJson((v) => !v)}
                  >
                    {editingJson ? '收起 JSON 编辑' : '修改生成的 JSON'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => downloadTextFile(`${previewBank.name}.json`, previewJson)}
                  >
                    <Download size={14} />
                    <span>下载 JSON</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      onImportBank(previewBank);
                      onNotify(`已导入题库「${previewBank.name}」`);
                      onChangeTab('manage');
                    }}
                  >
                    直接导入题册
                  </button>
                </div>
              </div>

              {previewWarnings.length > 0 ? (
                <div className="subtle-text" style={{ color: 'var(--warn)' }}>
                  {previewWarnings.join('；')}
                </div>
              ) : null}

              {editingJson ? (
                <div className="stack-sm">
                  <textarea
                    className="textarea mono"
                    rows={12}
                    value={previewJson}
                    onChange={(e) => setPreviewJson(e.target.value)}
                  />
                  <div className="row" style={{ justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-tonal"
                      onClick={handleRevalidateEditedJson}
                    >
                      重新校验 JSON
                    </button>
                  </div>
                </div>
              ) : (
                <div className="stack-xs">
                  {previewBank.questions.slice(0, 10).map((q, idx) => (
                    <div
                      key={q.id}
                      className="between"
                      style={{
                        padding: '10px 12px',
                        borderRadius: 10,
                        background: 'var(--bg-subtle)',
                        fontSize: 14,
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {idx + 1}. [{q.questionType}] {q.stem}
                      </span>
                      <span className="badge">{q.answer || '主观题'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </section>
      ) : null}

      {activeTab === 'ai' ? (
        <section className="surface-card stack-md">
          <div className="between wrap" style={{ gap: 12 }}>
            <div>
              <h2 style={{ fontSize: 16, fontWeight: 700 }}>AI 制题提示词模板</h2>
              <p className="subtle-text">
                {aiPromptMode === 'json'
                  ? '推荐使用 JSON 模式：支持完整考纲、章节权重、模拟考试与 A–E 逐项解析，AI 输出可直接粘贴到「导入题库」或保存为 .json 导入。'
                  : '纯文本模式更简洁：复制发给任意大模型，输出结果粘贴到「制作题库」即可一键解析生成题库。'}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handleCopyPrompt(aiPromptMode)}
            >
              <Copy size={15} />
              <span>{aiPromptMode === 'json' ? '复制 JSON 提示词' : '复制文本提示词'}</span>
            </button>
          </div>

          <div className="pill-tabs" role="tablist" aria-label="AI 提示词格式">
            <button
              type="button"
              role="tab"
              aria-selected={aiPromptMode === 'json'}
              className={`pill-tab ${aiPromptMode === 'json' ? 'active' : ''}`}
              onClick={() => setAiPromptMode('json')}
            >
              <span>JSON 完整格式（推荐）</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={aiPromptMode === 'text'}
              className={`pill-tab ${aiPromptMode === 'text' ? 'active' : ''}`}
              onClick={() => setAiPromptMode('text')}
            >
              <span>纯文本快捷格式</span>
            </button>
          </div>

          <pre
            style={{
              margin: 0,
              padding: 16,
              borderRadius: 12,
              background: 'var(--bg-subtle)',
              whiteSpace: 'pre-wrap',
              fontFamily: 'var(--font-mono)',
              fontSize: 13,
              lineHeight: 1.7,
              maxHeight: 540,
              overflowY: 'auto',
            }}
          >
            {aiPromptMode === 'json' ? AI_JSON_PROMPT_TEMPLATE : AI_PROMPT_TEMPLATE}
          </pre>
        </section>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`删除题库「${deleteTarget?.name ?? ''}」？`}
        description="删除后该课程的题目与本地刷题记录将一并移除，建议删除前先导出备份 JSON。"
        confirmLabel="确认删除"
        cancelLabel="取消"
        danger
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteBank(deleteTarget.id);
            onNotify(`已删除「${deleteTarget.name}」`);
          }
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
      </main>
    </div>
  );
}
