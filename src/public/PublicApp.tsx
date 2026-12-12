import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Eye,
  FileText,
  Globe2,
  Images,
  Inbox,
  Lock,
  LogIn,
  LogOut,
  Menu,
  Megaphone,
  MessageCircle,
  RefreshCw,
  Search,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react';
import { api } from '../api';
import { useApp } from '../state/AppContext';
import { applyTheme } from '../theme';
import type { Module, PageMeta, PublicBootstrap } from '../types';
import { cn, formatRelativeTime, getErrorMessage, isApplePlatform } from '../utils';
import { BrandLockup, BrandMark } from '../components/BrandMark';
import { ModuleIconContent } from '../components/ModuleIcon';
import { SearchDialog } from '../components/SearchDialog';
import { MemberHome } from './MemberHome';
import { GuestPreview } from './GuestPreview';
import { PlanningWorkspace } from '../views/PlanningWorkspace';
import { NumericWorkbench } from '../views/NumericWorkbench';
import { RpgGame } from '../views/RpgGame';
import { PrototypeWorkspace } from '../views/PrototypeWorkspace';
import { NumericModels } from '../views/NumericModels';
import { PublicModule } from './PublicModule';
import { PublicPage } from './PublicPage';
import { MemberKbView } from '../views/MemberKbView';
import { MemberAssetsView } from '../views/MemberAssetsView';
import { ChatView } from '../views/ChatView';
import { MailboxView } from '../views/MailboxView';
import { FriendsView } from '../views/FriendsView';
import { UpdateModal } from '../components/UpdateModal';
import { hasUnseenUpdates, markUpdatesSeen } from '../updates';
import { FEATURES } from '../features';
import { navStorageKey, readExpandedNav, writeExpandedNav } from '../state/navState';
import '../styles/public-guest.css';

export function PublicApp({ preview = false, member = false, onExitGuest }: { preview?: boolean; member?: boolean; onExitGuest?: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout, user } = useApp();
  const [data, setData] = useState<PublicBootstrap | null>(null);
  const library = /^\/(library\/?)?$/.test(location.pathname);
  const isPlanning = location.pathname.startsWith('/planning');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const publicNavKey = navStorageKey('public', member ? user?.id : null);
  const [navHydratedKey, setNavHydratedKey] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [searchOpen, setSearchOpen] = useState(false);
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const [updateUnread, setUpdateUnread] = useState(() => member && hasUnseenUpdates('reader'));
  const searchShortcut = isApplePlatform() ? '⌘ K' : 'Ctrl K';

  async function load() {
    setLoading(true);
    setError('');
    try {
      const result = await api.publicBootstrap();
      setData(result);
      applyTheme(result.theme);
      try { localStorage.setItem('devforge.theme', JSON.stringify(result.theme)); } catch { /* ignore */ }
      setLoading(false);
    } catch (loadError) {
      setError(getErrorMessage(loadError));
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (!data) return;
    document.title = `${data.site.name} · ${data.site.tagline}`;
    if (data.site.logoUrl) {
      const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (icon) icon.href = data.site.logoUrl;
    }
  }, [data]);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!publicNavKey) {
      setExpanded(new Set());
      setNavHydratedKey('');
      return;
    }
    if (navHydratedKey === publicNavKey) return;
    setExpanded(readExpandedNav(publicNavKey));
    setNavHydratedKey(publicNavKey);
  }, [publicNavKey, navHydratedKey]);

  useEffect(() => {
    if (!publicNavKey || navHydratedKey !== publicNavKey) return;
    writeExpandedNav(publicNavKey, expanded);
  }, [expanded, publicNavKey, navHydratedKey]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const searchSource = useMemo(
    () => (data ? { modules: data.modules, recent: data.recent } : null),
    [data],
  );

  if (loading) {
    return (
      <div className="public-loading-screen">
        <BrandMark size={56} />
        <span>大千</span>
        <em>正在打开公开学习舱…</em>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="boot-error-screen">
        <div className="boot-error-card">
          <BrandLockup compact />
          <div className="boot-error-icon"><Globe2 size={26} /></div>
          <h1>公开内容暂时无法加载</h1>
          <p>{error || '服务器没有响应，请稍后再试。'}</p>
          <button type="button" className="btn btn-primary" onClick={() => { void load(); }}>
            <RefreshCw size={16} /> 重试
          </button>
        </div>
      </div>
    );
  }

  const homePath = data.resumePublished ? '/library' : '/';
  const title = location.pathname.startsWith('/planning')
    ? '策划工作台'
    : location.pathname.startsWith('/module/')
    ? '模块'
    : location.pathname.startsWith('/page/')
      ? '页面'
      : location.pathname.startsWith('/kb')
        ? '知识库'
        : location.pathname.startsWith('/assets')
          ? '素材库'
          : location.pathname.startsWith('/chat')
            ? '聊天室'
            : location.pathname.startsWith('/mailbox')
              ? '信箱'
              : location.pathname.startsWith('/friends')
                ? '好友'
                : '总览';

  const topNav = member ? [
    { label: '公开首页', path: homePath, icon: Globe2 },
    { label: '策划工作台', path: '/planning', icon: ClipboardList },
    { label: '成员知识库', path: '/kb', icon: BookOpen },
    ...(FEATURES.memberAssets ? [{ label: '成员素材库', path: '/assets', icon: Images }] : []),
    { label: '聊天室', path: '/chat', icon: MessageCircle },
    { label: '信箱', path: '/mailbox', icon: Inbox },
    { label: '好友', path: '/friends', icon: UserRound },
  ] : [
    { label: '公开首页', path: homePath, icon: Globe2 },
    { label: '策划工作台', path: '/planning', icon: ClipboardList },
    ...(data.site.visibility?.knowledge !== false ? [{ label: '公开知识库', path: '/kb', icon: Lock, locked: false }] : []),
    ...(data.site.visibility?.mailbox !== false ? [{ label: '站内信箱', path: '/mailbox', icon: Lock, locked: true }] : []),
    ...(data.site.visibility?.chat ? [{ label: '成员聊天室', path: '/chat', icon: Lock, locked: true }] : []),
    ...(data.site.visibility?.friends ? [{ label: '好友与私信', path: '/friends', icon: Lock, locked: true }] : []),
  ];

  const isTopActive = (path: string) => path === '/' || path === '/library'
    ? location.pathname === path
    : location.pathname.startsWith(path);

  function toggleExpanded(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function handleLogout() {
    await logout();
    navigate('/admin');
  }

  function openDirectory() {
    setSidebarOpen(true);
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.library-drawer .sidebar-close')?.focus());
  }

  const topbar = (
        <header className="topbar public-topbar">
          <div className="topbar-left">
            <button type="button" className="icon-btn topbar-menu" onClick={() => setSidebarOpen((value) => !value)} aria-label="打开侧栏">
              <Menu size={19} />
            </button>
            <div className="topbar-crumb">
              <span className="crumb-root">{member ? '成员空间' : '公开站点'}</span>
              <span className="crumb-sep">/</span>
              <strong>{title}</strong>
            </div>
          </div>

          <nav className="public-topnav" aria-label="公开导航">
            {topNav.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.path}
                  type="button"
                  className={cn('public-topnav-item', isTopActive(item.path) && 'is-active')}
                  onClick={() => navigate(item.path)}
                  title={item.label}
                >
                  <Icon size={14} />
                  <span>{item.label}</span>
                  {!member && 'locked' in item && item.locked ? <em>申请</em> : null}
                </button>
              );
            })}
            {member ? (
              <button
                type="button"
                className="public-topnav-item"
                onClick={() => {
                  setSidebarOpen(false);
                  setUpdatesOpen(true);
                  setUpdateUnread(false);
                  markUpdatesSeen('reader');
                }}
              >
                <Megaphone size={14} />
                <span>更新公告</span>
                {updateUnread ? <em>NEW</em> : null}
              </button>
            ) : null}
          </nav>

          <button type="button" className="topbar-search" onClick={() => {setSidebarOpen(false); setSearchOpen(true);}}>
            <Search size={15} />
            <span>搜索公开内容</span>
            <kbd>{searchShortcut}</kbd>
          </button>

          <div className="topbar-right">
            {preview ? (
              <button
                type="button"
                className="public-preview-exit"
                onClick={() => {
                  sessionStorage.removeItem('devforge.preview');
                  window.location.href = '/admin';
                }}
              >
                返回管理 <ArrowLeft size={13} />
              </button>
            ) : member ? (
              <div className="public-member-actions">
                <span className="public-topbar-badge"><Eye size={12} /> 成员 · 只读</span>
                <button type="button" className="public-member-link" onClick={() => { void handleLogout(); }}>
                  <LogOut size={13} /> 退出
                </button>
              </div>
            ) : (
              <div className="public-member-actions">
                <span className="public-topbar-badge"><Eye size={12} /> 游客 · 只读</span>
                {onExitGuest ? (
                  <button type="button" className="public-member-link" onClick={onExitGuest}>
                    <LogIn size={13} /> 登录
                  </button>
                ) : null}
                <button type="button" className="public-member-link" onClick={() => navigate('/apply')}>
                  <UserPlus size={13} /> 注册
                </button>
              </div>
            )}
          </div>
        </header>
  );

  return (
    <div className={cn('app-shell public-shell', library && 'library-shell', sidebarOpen && 'sidebar-open', isPlanning && 'planning-mode')}>
      <div className={library ? 'library-drawer' : undefined} style={library ? undefined : {display:'contents'}}
        onKeyDown={e => { if (e.key === 'Escape') setSidebarOpen(false); }}>
      {library && topbar}
      <PublicSidebar
        data={data}
        member={member}
        expanded={expanded}
        onToggle={toggleExpanded}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />
      </div>
      {sidebarOpen ? <button type="button" className="sidebar-scrim" onClick={() => setSidebarOpen(false)} aria-label="关闭侧栏" /> : null}

      <div className="app-main">
        {!library && topbar}

        <main className="app-view" key={location.pathname}>
          <Routes>
            <Route
              path="/"
              element={<MemberHome onMenu={openDirectory} onSearch={() => setSearchOpen(true)} data={data} guest={!member} />}
            />
            <Route
              path="/library"
              element={<MemberHome onMenu={openDirectory} onSearch={() => setSearchOpen(true)} data={data} guest={!member} />}
            />
            <Route path="/planning" element={<PlanningWorkspace guest={!member} />} />
            <Route path="/planning/numeric" element={<NumericWorkbench guest={!member} />} />
            <Route path="/planning/prototypes" element={<PrototypeWorkspace />} />
            <Route path="/planning/games/rpg" element={<RpgGame />} />
            <Route path="/planning/models" element={<NumericModels />} />
            <Route path="/planning/models/:modelId" element={<NumericModels />} />
            <Route path="/module/:moduleId" element={<PublicModule data={data} />} />
            <Route path="/page/:pageId" element={<PublicPage data={data} />} />
            {member ? <Route path="/kb" element={<MemberKbView />} /> : null}
            {member && FEATURES.memberAssets ? <Route path="/assets" element={<MemberAssetsView />} /> : null}
            {member && !FEATURES.memberAssets ? <Route path="/assets" element={<Navigate to={homePath} replace />} /> : null}
            {member ? <Route path="/chat" element={<ChatView member />} /> : null}
            {member ? <Route path="/mailbox" element={<MailboxView />} /> : null}
            {member ? <Route path="/friends" element={<FriendsView member />} /> : null}
            {!member && data.site.visibility?.knowledge !== false ? <Route path="/kb" element={<MemberKbView publicMode />} /> : null}
            {!member && data.site.visibility?.chat ? <Route path="/chat" element={<GuestPreview feature="chat" />} /> : null}
            {!member && data.site.visibility?.mailbox !== false ? <Route path="/mailbox" element={<GuestPreview feature="mailbox" />} /> : null}
            {!member && data.site.visibility?.friends ? <Route path="/friends" element={<GuestPreview feature="friends" />} /> : null}
            <Route path="/settings" element={<Navigate to={homePath} replace />} />
            <Route path="*" element={<PublicMissing homePath={homePath} />} />
          </Routes>
          <footer className="public-global-foot">
            <span>{data.site.name} · {member ? '成员空间' : '公开学习舱'}</span>
            <span><Eye size={11} /> {member ? '成员浏览' : '游客浏览'} · 只读 · 内容由管理员维护</span>
            {data.icp?.number ? (
              <a href={data.icp.link || 'https://beian.miit.gov.cn/'} target="_blank" rel="noreferrer">
                {data.icp.number}
              </a>
            ) : null}
          </footer>
        </main>
      </div>

      <SearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        publicMode
        dataOverride={searchSource}
        searchOverride={api.publicSearch}
      />
    </div>
  );
}

function PublicSidebar({
  data,
  member,
  open,
  onClose,
  expanded,
  onToggle,
}: {
  data: PublicBootstrap;
  member: boolean;
  open: boolean;
  onClose: () => void;
  expanded: Set<string>;
  onToggle: (key: string) => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const modules = useMemo(
    () => [...data.modules].sort((a, b) => a.sortOrder - b.sortOrder),
    [data.modules],
  );
  const modulesByParent = useMemo(() => {
    const map = new Map<string, Module[]>();
    for (const module of modules) {
      const key = module.parentId || 'root';
      const list = map.get(key) || [];
      list.push(module);
      map.set(key, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.sortOrder - b.sortOrder);
    return map;
  }, [modules]);
  const topModules = modulesByParent.get('root') || [];
  const pagesByParent = useMemo(() => {
    const map = new Map<string, PageMeta[]>();
    for (const page of data.pages) {
      const key = page.parentId || `module:${page.moduleId}`;
      const list = map.get(key) || [];
      list.push(page);
      map.set(key, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.sortOrder - b.sortOrder);
    return map;
  }, [data.pages]);



  function go(path: string) {
    navigate(path);
    onClose();
  }

  const activePageId = location.pathname.startsWith('/page/')
    ? decodeURIComponent(location.pathname.slice('/page/'.length).split('/')[0] || '')
    : '';

  function renderPage(page: PageMeta, depth: number): ReactElement {
    const children = pagesByParent.get(page.id) || [];
    const key = `page:${page.id}`;
    const isCollapsed = !expanded.has(key);
    return (
      <div key={page.id}>
        <div className={cn('side-page-row', activePageId === page.id && 'is-active')} style={{ paddingLeft: 12 + depth * 14 }}>
          {children.length ? (
            <button type="button" className="side-collapse page-collapse" onClick={() => onToggle(key)} aria-label={isCollapsed ? '展开子页面' : '收起子页面'}>
              {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
            </button>
          ) : <span className="page-indent" />}
          <button type="button" className="side-page-link" onClick={() => go(`/page/${page.id}`)}>
            <span className="side-page-icon">{page.icon}</span>
            <span className="side-page-title">{page.title}</span>
          </button>
        </div>
        {!isCollapsed && children.map((child) => renderPage(child, depth + 1))}
      </div>
    );
  }

  function renderModule(module: Module, depth: number): ReactElement {
    const key = `module:${module.id}`;
    const isCollapsed = !expanded.has(key);
    const pages = pagesByParent.get(key) || [];
    const children = modulesByParent.get(module.id) || [];
    return (
      <div className="side-module" key={module.id} style={depth > 0 ? { marginLeft: 10 + depth * 4 } : undefined}>
        <div className="side-module-head">
          <button type="button" className="side-collapse" onClick={() => onToggle(key)} aria-label={isCollapsed ? '展开模块' : '收起模块'}>
            {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          </button>
          <button type="button" className="side-module-link" onClick={() => go(`/module/${module.id}`)}>
            <span className="side-module-icon" style={{ backgroundColor: `${module.accent}1a`, color: module.accent }}>
              <ModuleIconContent module={module} />
            </span>
            <span className="side-module-name">{module.title}</span>
            <span className="side-module-count">{pages.length + children.length}</span>
          </button>
        </div>
        {!isCollapsed ? (
          <div className="side-pages">
            {pages.map((page) => renderPage(page, depth))}
            {children.map((child) => renderModule(child, depth + 1))}
            {pages.length === 0 && children.length === 0 ? (
              <span className="side-page-empty">暂无公开页面</span>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <aside className={cn('sidebar public-sidebar', open && 'is-open')}>
      <div className="sidebar-head">
        <button type="button" className="brand-button" onClick={() => go('/')} aria-label="公开首页">
          <BrandLockup
            name={data.site.name}
            tagline={data.site.tagline}
            logoUrl={data.site.logoUrl}
          />
        </button>
        <button type="button" className="icon-btn sidebar-close" onClick={onClose} aria-label="关闭侧栏">
          <X size={18} />
        </button>
      </div>

      <div className="sidebar-tree-head">
        <span>学习模块</span>
        <span className="tree-count">{modules.length}</span>
      </div>

      <div className="sidebar-tree">
        {topModules.length === 0 ? (
          <div className="sidebar-empty">
            <Globe2 size={22} />
            <p>还没有公开模块</p>
          </div>
        ) : topModules.map((module) => renderModule(module, 0))}
      </div>

      <div className="sidebar-foot public-sidebar-foot">
        <div className="public-sidebar-note">
          <Eye size={13} />
          <span>{member ? '成员只读模式' : '游客浏览模式'}</span>
        </div>
        <div className="public-sidebar-note is-muted">
          <FileText size={12} />
          <span>内容由管理员维护</span>
        </div>
      </div>
    </aside>
  );
}

function PublicMissing({ homePath }: { homePath: string }) {
  const navigate = useNavigate();
  return (
    <div className="page-missing public-missing">
      <div className="page-missing-icon"><Globe2 size={26} /></div>
      <h1>这个页面不存在</h1>
      <p>链接可能不完整，或者内容还没有公开。</p>
      <button type="button" className="btn btn-primary" onClick={() => navigate(homePath)}>回到公开首页</button>
    </div>
  );
}
