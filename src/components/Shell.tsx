import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Briefcase,
  ClipboardList,
  Gamepad2,
  IdCard,
  Images,
  LayoutDashboard,
  Megaphone,
  Menu,
  MessageCircle,
  Search,
  Settings,
  UserRound,
  Users,
} from 'lucide-react';
import { Sidebar } from './Sidebar';
import { SearchDialog } from './SearchDialog';
import { UpdateModal } from './UpdateModal';
import { Avatar } from './Avatar';
import { AIAssistant } from './AIAssistant';
import { PageCopyEditor } from './PageCopyEditor';
import { useApp } from '../state/AppContext';
import { hasUnseenUpdates, markUpdatesSeen } from '../updates';
import { cn, isApplePlatform } from '../utils';
import { Dashboard } from '../views/Dashboard';
import { ModuleView } from '../views/ModuleView';
import { PageView } from '../views/PageView';
import { HiringView } from '../views/HiringView';
import { SettingsView } from '../views/SettingsView';
import { KnowledgeView } from '../views/KnowledgeView';
import { AssetsView } from '../views/AssetsView';
import { PortfolioView } from '../views/PortfolioView';
import { ProjectsView } from '../views/ProjectsView';
import { AccountAdminView } from '../views/AccountAdminView';
import { ChatView } from '../views/ChatView';
import { FriendsView } from '../views/FriendsView';
import { PlanningWorkspace } from '../views/PlanningWorkspace';
import { NumericWorkbench } from '../views/NumericWorkbench';
import { RpgGame } from '../views/RpgGame';
import { PrototypeWorkspace } from '../views/PrototypeWorkspace';
import { NumericModels } from '../views/NumericModels';

export function Shell() {
  const { data } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const isPlanning = location.pathname.startsWith('/planning');
  const [searchOpen, setSearchOpen] = useState(false);
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const [updateUnread, setUpdateUnread] = useState(() => hasUnseenUpdates('admin'));
  const searchShortcut = isApplePlatform() ? '⌘ K' : 'Ctrl K';
  const navItems = [
    { label: '总览', path: '/', icon: LayoutDashboard },
    { label: '策划', path: '/planning', icon: ClipboardList },
    { label: '设置', path: '/settings', icon: Settings },
    { label: '求职模式', path: '/hiring', icon: IdCard },
    { label: '知识库', path: '/kb', icon: BookOpen },
    { label: '素材库', path: '/assets', icon: Images },
    { label: '作品集', path: '/portfolio', icon: Briefcase },
    { label: '小项目', path: '/projects', icon: Gamepad2 },
    { label: '账号管理', path: '/accounts', icon: Users },
    { label: '聊天室', path: '/chat', icon: MessageCircle },
    { label: '好友', path: '/friends', icon: UserRound },
  ];
  const isNavActive = (path: string) => path === '/'
    ? location.pathname === '/'
    : location.pathname.startsWith(path);
  const isAccountsActive = ['/accounts', '/requests', '/invites', '/mailbox'].some((path) => location.pathname.startsWith(path));

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!data?.site) return;
    document.title = `${data.site.name} · ${data.site.tagline}`;
    if (data.site.logoUrl) {
      const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (icon) icon.href = data.site.logoUrl;
    }
  }, [data?.site]);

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

  const title = location.pathname.startsWith('/planning')
    ? '策划工作台'
    : location.pathname.startsWith('/page/')
    ? '页面'
    : location.pathname.startsWith('/module/')
      ? '模块'
      : location.pathname.startsWith('/hiring')
        ? '求职模式'
        : location.pathname.startsWith('/settings')
          ? '设置'
        : location.pathname.startsWith('/kb')
          ? '知识库'
          : location.pathname.startsWith('/assets')
            ? '素材库'
            : location.pathname.startsWith('/portfolio')
              ? '作品集'
              : location.pathname.startsWith('/projects')
                ? '小项目'
              : location.pathname.startsWith('/requests')
              ? '账号管理'
              : location.pathname.startsWith('/chat')
                ? '聊天室'
                : location.pathname.startsWith('/friends')
                  ? '好友'
                  : location.pathname.startsWith('/mailbox')
                  ? '账号管理'
                  : location.pathname.startsWith('/invites')
                    ? '账号管理'
                    : location.pathname.startsWith('/accounts')
                      ? '账号管理'
                      : '总览';

  return (
    <div className={cn('app-shell', sidebarOpen && 'sidebar-open', isPlanning && 'planning-mode')}>
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} onOpenSearch={() => setSearchOpen(true)} />
      {sidebarOpen ? <button type="button" className="sidebar-scrim" onClick={() => setSidebarOpen(false)} aria-label="关闭侧栏" /> : null}

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="icon-btn topbar-menu" onClick={() => setSidebarOpen((value) => !value)} aria-label="打开侧栏">
              <Menu size={19} />
            </button>
            <div className="topbar-crumb">
              <span className="crumb-root">工作台</span>
              <span className="crumb-sep">/</span>
              <strong>{title}</strong>
            </div>
          </div>

          <nav className="topbar-nav" aria-label="后台导航">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = item.path === '/accounts' ? isAccountsActive : isNavActive(item.path);
              return (
                <button
                  key={item.path}
                  type="button"
                  className={cn('topbar-nav-item', active && 'is-active')}
                  onClick={() => navigate(item.path)}
                  title={item.label}
                  aria-label={item.label}
                >
                  <Icon size={13} />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              className="topbar-nav-item"
              onClick={() => {
                setUpdatesOpen(true);
                setUpdateUnread(false);
                markUpdatesSeen('admin');
              }}
            >
              <Megaphone size={13} />
              <span>更新公告</span>
              {updateUnread ? <em>NEW</em> : null}
            </button>
          </nav>

          <button type="button" className="topbar-search" onClick={() => setSearchOpen(true)}>
            <Search size={15} />
            <span>搜索</span>
            <kbd>{searchShortcut}</kbd>
          </button>

          <div className="topbar-right">
            <span className="topbar-connection">
              <i className="status-dot" />
              已连接
            </span>
            <button
              type="button"
              className="topbar-avatar"
              onClick={() => navigate('/settings')}
              aria-label="账户与设置"
            >
              <Avatar name="ADMIN" size={32} />
            </button>
            <button
              type="button"
              className="icon-btn topbar-settings"
              onClick={() => navigate('/settings')}
              aria-label="设置"
            >
              <Settings size={18} />
            </button>
          </div>
        </header>

        <main className="app-view" key={location.pathname}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/planning" element={<PlanningWorkspace guest={false} />} />
            <Route path="/planning/numeric" element={<NumericWorkbench guest={false} />} />
            <Route path="/planning/prototypes" element={<PrototypeWorkspace />} />
            <Route path="/planning/games/rpg" element={<RpgGame />} />
            <Route path="/planning/models" element={<NumericModels />} />
            <Route path="/planning/models/:modelId" element={<NumericModels />} />
            <Route path="/module/:moduleId" element={<ModuleView />} />
            <Route path="/page/:pageId" element={<PageView />} />
            <Route path="/kb" element={<KnowledgeView />} />
            <Route path="/assets" element={<AssetsView />} />
            <Route path="/portfolio" element={<PortfolioView />} />
            <Route path="/projects" element={<ProjectsView />} />
            <Route path="/accounts" element={<AccountAdminView />} />
            <Route path="/requests" element={<Navigate to="/accounts?tab=requests" replace />} />
            <Route path="/invites" element={<Navigate to="/accounts?tab=invites" replace />} />
            <Route path="/mailbox" element={<Navigate to="/accounts?tab=mailbox" replace />} />
            <Route path="/chat" element={<ChatView />} />
            <Route path="/friends" element={<FriendsView />} />
            <Route path="/settings" element={<SettingsView />} />
            <Route path="/hiring" element={<HiringView />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>

      <SearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} />
      <UpdateModal open={updatesOpen} role="admin" onClose={() => setUpdatesOpen(false)} />
      <PageCopyEditor />
      <AIAssistant />
    </div>
  );
}
