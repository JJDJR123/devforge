import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDown,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  Terminal,
  UserRound,
} from 'lucide-react';
import { api } from '../api';
import { useApp } from '../state/AppContext';
import { getErrorMessage } from '../utils';
import type { PublicBootstrap } from '../types';

type Mode = 'setup' | 'login';

const INTRO_MS = 2600;

export function AuthScreen({
  mode,
  allowGuest = false,
  autoGuest = false,
  skipIntro = false,
  onGuest,
  onLoginSuccess,
  onIntroComplete,
}: {
  mode: Mode;
  allowGuest?: boolean;
  autoGuest?: boolean;
  skipIntro?: boolean;
  onGuest?: () => void;
  onLoginSuccess?: () => void;
  onIntroComplete?: () => void;
}) {
  const { setup, login, icp } = useApp();
  const [token, setToken] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showResetHint, setShowResetHint] = useState(false);
  const [pub, setPub] = useState<PublicBootstrap | null>(null);
  const userRef = useRef<HTMLInputElement | null>(null);
  const guestRef = useRef(onGuest);
  guestRef.current = onGuest;
  const isSetup = mode === 'setup';

  useEffect(() => {
    if (isSetup) return;
    let alive = true;
    api.publicBootstrap()
      .then((data) => { if (alive) setPub(data); })
      .catch(() => { /* 私密站点没有公开内容 */ });
    return () => { alive = false; };
  }, [isSetup]);

  // 开场动画播完自动上拉
  useEffect(() => {
    if (isSetup || autoGuest || skipIntro) return;
    const timer = window.setTimeout(() => {
      document.getElementById('gate')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, INTRO_MS);
    return () => window.clearTimeout(timer);
  }, [isSetup, autoGuest, skipIntro]);

  useEffect(() => {
    if (!autoGuest || isSetup) return;
    const timer = window.setTimeout(() => {
      guestRef.current?.();
    }, skipIntro ? 0 : INTRO_MS);
    return () => window.clearTimeout(timer);
  }, [autoGuest, isSetup, skipIntro]);

  useEffect(() => {
    if (isSetup || autoGuest || skipIntro) return;
    const timer = window.setTimeout(() => onIntroComplete?.(), INTRO_MS);
    return () => window.clearTimeout(timer);
  }, [isSetup, autoGuest, skipIntro, onIntroComplete]);

  useEffect(() => {
    if (isSetup || autoGuest) return;
    const timer = window.setTimeout(
      () => userRef.current?.focus({ preventScroll: true }),
      skipIntro ? 0 : INTRO_MS + 700,
    );
    return () => window.clearTimeout(timer);
  }, [isSetup, autoGuest, skipIntro]);

  useEffect(() => {
    const onScroll = () => {
      document.documentElement.style.setProperty('--sy', String(window.scrollY));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');

    if (isSetup) {
      if (!token.trim()) {
        setError('请输入首次启动口令。');
        return;
      }
      if (username.trim().length < 2) {
        setError('用户名至少需要 2 个字符。');
        return;
      }
      if (password.length < 8) {
        setError('密码至少需要 8 个字符。');
        return;
      }
      if (password !== confirmPassword) {
        setError('两次输入的密码不一致。');
        return;
      }
    } else {
      if (!username.trim() || !password) {
        setError('请输入用户名和密码。');
        return;
      }
    }

    setBusy(true);
    try {
      if (isSetup) {
        await setup(token.trim(), username.trim(), password);
      } else {
        await login(username.trim(), password);
      }
      onLoginSuccess?.();
    } catch (submitError) {
      setError(getErrorMessage(submitError));
    } finally {
      setBusy(false);
    }
  }

  const tagline = pub?.site?.tagline || '独立游戏开发学习舱';
  const introName = pub?.site?.name || '大千';
  const copy = pub?.site?.copy;

  return (
    <div className={`site${isSetup ? ' is-setup' : ''}${skipIntro ? ' is-skip-intro' : ''}`}>
      {!isSetup ? (
        <section className="intro" aria-label="开场动画">
          <div className="intro-stage">
            <svg className="intro-mark" viewBox="0 0 132 132" role="presentation">
              <rect className="im-rule" x="6" y="6" width="120" height="120" />
              <rect className="im-seal" x="18" y="18" width="96" height="96" />
              <g className="im-ink">
                <path d="M32 48 98 38M38 78h62M66 30v74" />
              </g>
            </svg>
            <h1 className="intro-title">
              {introName.split('').map((ch, index) => (
                <span key={`${ch}-${index}`} style={{ animationDelay: `${260 + index * 55}ms` }}>{ch}</span>
              ))}
            </h1>
            <p className="intro-sub">{tagline}</p>
            <div className="intro-progress"><i /></div>
            <button
              type="button"
              className="intro-skip"
              onClick={() => {
                if (autoGuest) guestRef.current?.();
                else document.getElementById('gate')?.scrollIntoView({ behavior: 'smooth' });
              }}
            >
              跳过 <ArrowDown size={13} />
            </button>
          </div>
        </section>
      ) : null}

      <section className="gate" id="gate">
        <div className="gate-inner">
          <div className="gate-head">
            <span className="gate-kicker">{isSetup ? 'FIRST BOOT' : (copy?.loginKicker || 'ADMIN')}</span>
            <h2>{isSetup ? '建立你的学习舱' : (copy?.loginTitle || '进入学习舱')}</h2>
            <p>
              {isSetup
                ? '这是第一次启动。设置管理员账号后，这台服务器就归你了。'
                : (copy?.loginDescription || '管理员登录后可编辑内容；没有账号，也可以以游客身份浏览公开页面。')}
            </p>
          </div>

          <form className="gate-form" onSubmit={submit}>
            {isSetup ? (
              <label className="g-field">
                <span>首次启动口令</span>
                <input
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  placeholder="在服务器日志或 data/setup-token.txt 中"
                  autoComplete="one-time-code"
                  spellCheck={false}
                />
              </label>
            ) : null}

            <label className="g-field">
              <span><UserRound size={13} /> 用户名</span>
              <input
                ref={userRef}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="你的用户名"
                autoComplete="username"
                spellCheck={false}
              />
            </label>

            <label className="g-field">
              <span><LockKeyhole size={13} /> 密码</span>
              <span className="g-pw">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={isSetup ? '至少 8 个字符' : '输入密码'}
                  autoComplete={isSetup ? 'new-password' : 'current-password'}
                />
                <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label="显示密码">
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </span>
            </label>

            {isSetup ? (
              <label className="g-field">
                <span><ShieldCheck size={13} /> 确认密码</span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="再输入一次"
                  autoComplete="new-password"
                />
              </label>
            ) : null}

            {error ? <div className="g-error" role="alert"><AlertCircle size={14} /> {error}</div> : null}

            <button type="submit" className="g-submit" disabled={busy}>
              {busy ? <Loader2 size={15} className="spin" /> : null}
              {busy ? '正在进入…' : isSetup ? '建立学习舱' : '管理员登录'}
            </button>
          </form>

          {!isSetup && allowGuest ? (
            <button type="button" className="g-guest" onClick={onGuest}>
              <Eye size={14} /> 以游客身份浏览公开页面
            </button>
          ) : null}

          <div className="gate-foot">
            {!isSetup ? (
              <>
                <button type="button" className="link-button" onClick={() => setShowResetHint((value) => !value)}>
                  忘记密码？
                </button>
                <Link className="link-button" to="/apply">申请成员账号</Link>
              </>
            ) : (
              <span className="gate-hint">
                <Terminal size={12} /> 口令在 <code>data/setup-token.txt</code>
              </span>
            )}
          </div>

          {showResetHint ? (
            <div className="g-hint">
              <Terminal size={13} />
              <span>
                在服务器执行 <code>sudo runuser -u devforge -- /opt/node/bin/node /opt/devforge/server/reset-password.js &lt;用户名&gt; 新密码</code>
              </span>
            </div>
          ) : null}

          {icp?.number ? (
            <a className="gate-icp" href={icp.link || 'https://beian.miit.gov.cn/'} target="_blank" rel="noreferrer">
              {icp.number}
            </a>
          ) : null}
        </div>
      </section>
    </div>
  );
}
