import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  BookOpenCheck,
  CalendarClock,
  ClipboardList,
  FileText,
  Flame,
  GraduationCap,
  Home,
  Layers,
  Menu,
  Moon,
  Settings,
  Shuffle,
  Stethoscope,
  Sun,
  Timer,
  X,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import type React from 'react';
import { COPY } from '../config/copy';
import type { CourseBank, WorkspaceTab } from '../types/zhixu';

interface WorkspaceShellProps {
  bank: CourseBank;
  activeTab: WorkspaceTab;
  mistakeCount: number;
  dueCount: number;
  isDarkRendered: boolean;
  onSelectTab: (tab: WorkspaceTab) => void;
  onBackToLobby: () => void;
  onToggleTheme: () => void;
  children: React.ReactNode;
}

interface NavDef {
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ size?: number }>;
  badge?: number;
}

export function WorkspaceShell({
  bank,
  activeTab,
  mistakeCount,
  dueCount,
  isDarkRendered,
  onSelectTab,
  onBackToLobby,
  onToggleTheme,
  children,
}: WorkspaceShellProps) {
  const drawerRef = useRef<HTMLDialogElement | null>(null);

  const primaryNav: NavDef[] = [
    { id: 'home', label: COPY.nav.home, icon: Home },
    { id: 'review', label: COPY.nav.review, icon: CalendarClock, badge: dueCount || undefined },
    { id: 'syllabus', label: COPY.nav.syllabus, icon: ClipboardList },
  ];

  const practiceNav: NavDef[] = [
    { id: 'chapter', label: COPY.nav.chapter, icon: Layers },
    { id: 'highFreq', label: COPY.nav.highFreq, icon: Flame },
    { id: 'random', label: COPY.nav.random, icon: Shuffle },
    { id: 'mistakes', label: COPY.nav.mistakes, icon: AlertCircle, badge: mistakeCount || undefined },
    { id: 'favorites', label: COPY.nav.favorites, icon: Bookmark },
    { id: 'cases', label: COPY.nav.cases, icon: Stethoscope },
    { id: 'subjective', label: COPY.nav.subjective, icon: FileText },
    { id: 'exam', label: COPY.nav.exam, icon: Timer },
  ];

  const openDrawer = () => {
    const dialog = drawerRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  };

  const closeDrawer = () => {
    const dialog = drawerRef.current;
    if (dialog && dialog.open) dialog.close();
  };

  useEffect(() => {
    const dialog = drawerRef.current;
    if (!dialog) return;
    const onClick = (e: MouseEvent) => {
      if (e.target === dialog) closeDrawer();
    };
    dialog.addEventListener('click', onClick);
    return () => dialog.removeEventListener('click', onClick);
  }, []);

  const handleSelect = (tab: WorkspaceTab) => {
    onSelectTab(tab);
    closeDrawer();
  };

  const renderNavList = (items: NavDef[]) =>
    items.map((item) => {
      const Icon = item.icon;
      return (
        <button
          key={item.id}
          type="button"
          className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
          onClick={() => handleSelect(item.id)}
        >
          <span className="nav-item-left">
            <Icon size={17} />
            <span>{item.label}</span>
          </span>
          {item.badge ? <span className="badge badge-brand">{item.badge}</span> : null}
        </button>
      );
    });

  const navContent = (
    <>
      <div className="between" style={{ padding: '0 6px' }}>
        <div className="row" style={{ gap: 10 }}>
          <div className="brand-logo" style={{ width: 32, height: 32, borderRadius: 10 }}>
            <GraduationCap size={17} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{COPY.brand.name}</div>
            <div className="subtle-text" style={{ fontSize: 12 }}>
              {bank.subject}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          aria-label="切换主题"
          title="切换主题"
        >
          {isDarkRendered ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>

      <nav className="stack-xs" aria-label="课程导航">
        <div className="nav-group-label">{COPY.nav.primaryGroup}</div>
        {renderNavList(primaryNav)}

        <div className="nav-group-label" style={{ marginTop: 8 }}>
          {COPY.nav.practiceGroup}
        </div>
        {renderNavList(practiceNav)}
      </nav>

      <div className="stack-xs" style={{ marginTop: 'auto', paddingTop: 12, borderTop: '1px solid var(--border)' }}>
        <button
          type="button"
          className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => handleSelect('settings')}
        >
          <span className="nav-item-left">
            <Settings size={17} />
            <span>{COPY.nav.settings}</span>
          </span>
        </button>
        <button type="button" className="nav-item" onClick={onBackToLobby}>
          <span className="nav-item-left">
            <ArrowLeft size={17} />
            <span>{COPY.nav.backToLobby}</span>
          </span>
        </button>
      </div>
    </>
  );

  return (
    <div className="workspace-shell">
      <aside className="sidebar">{navContent}</aside>

      <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <header className="mobile-topbar">
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="icon-btn"
              onClick={openDrawer}
              aria-label="打开课程菜单"
            >
              <Menu size={20} />
            </button>
            <div style={{ fontWeight: 700, fontSize: 15.5 }}>{bank.subject}</div>
          </div>
          <div className="row" style={{ gap: 4 }}>
            <button
              type="button"
              className="icon-btn"
              onClick={onToggleTheme}
              aria-label="切换主题"
            >
              {isDarkRendered ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onBackToLobby}
              style={{ minHeight: 34, padding: '0 10px', fontSize: 13 }}
            >
              {COPY.nav.backToLobby}
            </button>
          </div>
        </header>

        <main className="workspace-main">{children}</main>

        <nav className="mobile-bottomnav" aria-label="快捷导航">
          <button
            type="button"
            className={`mobile-nav-btn ${activeTab === 'home' ? 'active' : ''}`}
            onClick={() => onSelectTab('home')}
          >
            <Home size={19} />
            <span>首页</span>
          </button>
          <button
            type="button"
            className={`mobile-nav-btn ${activeTab === 'chapter' ? 'active' : ''}`}
            onClick={() => onSelectTab('chapter')}
          >
            <Layers size={19} />
            <span>章节</span>
          </button>
          <button
            type="button"
            className={`mobile-nav-btn ${activeTab === 'mistakes' ? 'active' : ''}`}
            onClick={() => onSelectTab('mistakes')}
          >
            <AlertCircle size={19} />
            <span>错题{mistakeCount ? `(${mistakeCount})` : ''}</span>
          </button>
          <button
            type="button"
            className={`mobile-nav-btn ${activeTab === 'exam' ? 'active' : ''}`}
            onClick={() => onSelectTab('exam')}
          >
            <BookOpenCheck size={19} />
            <span>模考</span>
          </button>
          <button
            type="button"
            className={`mobile-nav-btn ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => onSelectTab('settings')}
          >
            <Settings size={19} />
            <span>设置</span>
          </button>
        </nav>
      </div>

      <dialog ref={drawerRef} className="drawer-dialog" aria-label="课程导航菜单">
        <div className="drawer-panel">
          <div className="between" style={{ paddingBottom: 4 }}>
            <span style={{ fontWeight: 700, fontSize: 15 }}>{bank.subject}</span>
            <button
              type="button"
              className="icon-btn"
              onClick={closeDrawer}
              aria-label="关闭菜单"
              autoFocus
            >
              <X size={18} />
            </button>
          </div>
          {navContent}
        </div>
      </dialog>
    </div>
  );
}
