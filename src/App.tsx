import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from './state/AppContext';
import { SplashScreen } from './components/SplashScreen';
import { AuthScreen } from './components/AuthScreen';
import { ApplyScreen } from './components/ApplyScreen';
import { BootError } from './components/BootError';
import { Shell } from './components/Shell';
import { PublicApp } from './public/PublicApp';
import { ResumeSite } from './public/ResumeSite';
import { WorksPage } from './public/WorksPage';

const ENTRY_KEY = 'devforge.entry';
const INTRO_KEY = 'devforge.intro.seen';
type EntryMode = 'admin' | 'guest' | null;

function readEntryMode(): EntryMode {
  if (typeof sessionStorage === 'undefined') return null;
  const value = sessionStorage.getItem(ENTRY_KEY);
  return value === 'admin' || value === 'guest' ? value : null;
}

function readIntroSeen(): boolean {
  if (typeof sessionStorage === 'undefined') return false;
  return sessionStorage.getItem(INTRO_KEY) === '1';
}

function PublicGate({
  preview = false,
  member = false,
  onExitGuest,
}: {
  preview?: boolean;
  member?: boolean;
  onExitGuest?: () => void;
}) {
  const location = useLocation();
  const { resumePublished } = useApp();
  const path = location.pathname.replace(/\/+$/, '') || '/';
  if (resumePublished && path === '/') return <Navigate to="/resume" replace />;
  if (!resumePublished && path === '/library') return <Navigate to="/" replace />;
  return <PublicApp preview={preview} member={member} onExitGuest={onExitGuest} />;
}

export function App() {
  const { phase, data, user, resumePublished } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [entryMode, setEntryMode] = useState<EntryMode>(readEntryMode);
  const [introSeen, setIntroSeen] = useState(readIntroSeen);
  const isAdminEntry = location.pathname.replace(/\/+$/, '') === '/admin';
  const isPlanningEntry = location.pathname.startsWith('/planning');
  const isApplyEntry = location.pathname.replace(/\/+$/, '') === '/apply';
  const isWorksEntry = location.pathname.replace(/\/+$/, '') === '/works';
  const isResumeEntry = location.pathname === '/resume' || location.pathname.startsWith('/resume/');
  const isLibraryEntry = location.pathname === '/library';
  const isForgePreview = location.pathname.replace(/\/+$/, '') === '/forge-preview';
  const preview = typeof sessionStorage !== 'undefined'
    && sessionStorage.getItem('devforge.preview') === '1';

  function rememberEntry(mode: Exclude<EntryMode, null>) {
    sessionStorage.setItem(ENTRY_KEY, mode);
    setEntryMode(mode);
  }

  function exitGuest() {
    sessionStorage.removeItem(ENTRY_KEY);
    setEntryMode(null);
    navigate('/admin', { replace: true });
  }

  function enterPublic() {
    sessionStorage.setItem(INTRO_KEY, '1');
    setIntroSeen(true);
    rememberEntry('guest');
  }

  function markIntroSeen() {
    sessionStorage.setItem(INTRO_KEY, '1');
    setIntroSeen(true);
  }

  function enterPublicFromLogin() {
    enterPublic();
    navigate('/', { replace: true });
  }

  useEffect(() => {
    if (phase === 'ready' && isPlanningEntry && !user && entryMode !== 'guest') {
      rememberEntry('guest');
    }
    // Entering through /admin with an existing session should keep the admin
    // in admin mode when they later navigate to /.
    if (phase === 'ready' && isAdminEntry && entryMode !== 'admin') {
      rememberEntry('admin');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, isAdminEntry, entryMode]);

  if (phase === 'loading') return <SplashScreen />;
  if (phase === 'error') return <BootError />;
  if (isWorksEntry) return <WorksPage />;
  if (isResumeEntry) return <ResumeSite />;
  if (location.pathname.replace(/\/+$/, '') === '/hiring' && user?.role === 'admin' && phase === 'ready') return <Shell />;
  if (isApplyEntry) return <ApplyScreen />;
  if (phase === 'setup') {
    return <AuthScreen mode="setup" onLoginSuccess={() => rememberEntry('admin')} />;
  }
  if (user?.role === 'reader' && !isApplyEntry) {
    if (isAdminEntry || isForgePreview) return <Navigate to="/" replace />;
    return <PublicGate member />;
  }
  if (phase === 'login') {
    const enterGuest = () => {
      enterPublic();
      navigate('/', { replace: true });
    };
    if (isPlanningEntry || isLibraryEntry) return <PublicGate onExitGuest={exitGuest} />;
    if (isAdminEntry) {
      return (
        <AuthScreen
          mode="login"
          allowGuest
          skipIntro={introSeen}
          onGuest={enterGuest}
          onLoginSuccess={() => rememberEntry('admin')}
          onIntroComplete={markIntroSeen}
        />
      );
    }
    if (resumePublished && location.pathname.replace(/\/+$/, '') === '/') {
      return <Navigate to="/resume" replace />;
    }
    if (entryMode === 'guest') return <PublicGate onExitGuest={exitGuest} />;
    if (introSeen) return <PublicGate onExitGuest={exitGuest} />;
    return (
      <AuthScreen
        mode="login"
        allowGuest
        autoGuest
        onGuest={enterPublic}
        onLoginSuccess={() => rememberEntry('admin')}
      />
    );
  }
  if (phase === 'ready' && data) {
    if (isForgePreview) return <Navigate to="/" replace />;
    if (isPlanningEntry || isLibraryEntry) {
      if (user?.role === 'admin' && !isLibraryEntry) return <Shell />;
      return <PublicGate member={user?.role === 'reader'} onExitGuest={exitGuest} />;
    }
    if (preview && !isAdminEntry) return <PublicGate preview />;
    if (isAdminEntry) return <Shell />;
    if (entryMode === 'guest') return <PublicGate onExitGuest={exitGuest} />;
    if (entryMode === 'admin') return <Shell />;
    if (!user) {
      if (introSeen) return <PublicGate onExitGuest={exitGuest} />;
      return (
        <AuthScreen
          mode="login"
          allowGuest
          autoGuest
          onGuest={enterPublic}
          onLoginSuccess={() => rememberEntry('admin')}
        />
      );
    }
    return (
      <AuthScreen
        mode="login"
        allowGuest
        skipIntro={introSeen}
        onGuest={enterPublicFromLogin}
        onLoginSuccess={() => rememberEntry('admin')}
        onIntroComplete={markIntroSeen}
      />
    );
  }
  return <SplashScreen />;
}
