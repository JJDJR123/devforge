import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { api } from '../api';
import { PublicBlockEditor } from './PublicBlockEditor';
import { useApp } from '../state/AppContext';
import { applyTheme, THEME_DEFAULTS } from '../theme';
import type { PublicBootstrap, ResumeCard, ResumeDetail, ResumeFact, ResumeProfile, ResumePublic } from '../types';

type OpenResume = ResumePublic & {
  profile: ResumeProfile;
  facts: ResumeFact[];
  cards: ResumeCard[];
};
import { getErrorMessage } from '../utils';
import '../styles/resume.css';

const PAPER_THEME = {
  ...THEME_DEFAULTS,
  preset: 'paper',
  accent: '#a93226',
  radius: 28,
  fontScale: 92,
};

function usePaperResumeTheme() {
  useEffect(() => {
    const root = document.documentElement;
    const previous = {
      preset: root.dataset.preset || '',
      density: root.dataset.density || '',
      accent: root.style.getPropertyValue('--accent'),
      accentRgb: root.style.getPropertyValue('--accent-rgb'),
      accentInk: root.style.getPropertyValue('--accent-ink'),
      radius: root.style.getPropertyValue('--radius'),
      fontScale: root.style.getPropertyValue('--font-scale'),
    };
    applyTheme(PAPER_THEME);
    return () => {
      if (previous.preset) root.dataset.preset = previous.preset;
      if (previous.density) root.dataset.density = previous.density;
      root.style.setProperty('--accent', previous.accent);
      root.style.setProperty('--accent-rgb', previous.accentRgb);
      root.style.setProperty('--accent-ink', previous.accentInk);
      root.style.setProperty('--radius', previous.radius);
      root.style.setProperty('--font-scale', previous.fontScale);
    };
  }, []);
}

function returnToAdmin() {
  sessionStorage.setItem('devforge.entry', 'admin');
  sessionStorage.removeItem('devforge.resumePreview');
  window.location.assign('/hiring');
}

function ResumeFrame({
  name,
  role,
  isolated,
  children,
}: {
  name: string;
  role: string;
  isolated: boolean;
  children: ReactNode;
}) {
  const { user } = useApp();
  const showReturn = user?.role === 'admin'
    && typeof sessionStorage !== 'undefined'
    && sessionStorage.getItem('devforge.resumePreview') === '1';
  usePaperResumeTheme();

  return (
    <div className="resume-site">
      <header className="resume-topbar">
        <Link className="resume-brand" to="/resume" title="简历概览">
          <span className="resume-mark">千</span>
          <span>{name || '杨浩源'}</span>
        </Link>
        <div className="resume-actions">
          {isolated ? <span className="resume-chip">仅管理员预览</span> : null}
          {role ? <span className="resume-chip">{role}</span> : null}
          <Link className="resume-btn primary" to="/library">大千图书馆</Link>
          {showReturn ? (
            <button type="button" className="resume-btn ghost" onClick={returnToAdmin}>返回后台</button>
          ) : null}
        </div>
      </header>
      {children}
    </div>
  );
}

function RoleChip({ typeLabel, roleLabel }: { typeLabel: string; roleLabel: string }) {
  if (!roleLabel || roleLabel === typeLabel) return null;
  return <span className="resume-chip muted">{roleLabel}</span>;
}

function Cover({ card, large = false }: { card: Pick<ResumeCard, 'coverUrl' | 'glyph' | 'tone' | 'title'>; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(card.coverUrl) && !failed;
  return (
    <div className={`resume-cover ${card.tone}${large ? ' resume-detail-cover' : ''}`}>
      {showImage
        ? <img src={card.coverUrl} alt="" onError={() => setFailed(true)} />
        : <span className="glyph">{card.glyph}</span>}
    </div>
  );
}

function ResumeOverview({ data }: { data: OpenResume }) {
  useEffect(() => {
    const previous = document.title;
    document.title = `${data.profile.name} · 个人简历`;
    return () => { document.title = previous; };
  }, [data.profile.name]);

  return (
    <main className="resume-wrap">
      <section>
        <p className="resume-kicker">个人简历 · /resume</p>
        <h1>{data.profile.name}</h1>
        <p className="resume-role">{[data.profile.role, data.profile.tagline].filter(Boolean).join(' · ')}</p>
        {data.profile.bio ? <p className="resume-bio">{data.profile.bio}</p> : null}
      </section>

      <div className="resume-section-head">
        <h2>作品与笔记</h2>
        <span>精选作品与笔记</span>
      </div>
      {data.cards.length ? (
        <div className="resume-cards">
          {data.cards.map((card) => (
            <Link key={`${card.source}:${card.id}`} className="resume-card" to={`/resume/${card.source}/${card.id}`}>
              <Cover card={card} />
              <div className="resume-card-body">
                <div className="resume-card-meta">
                  <span className="resume-chip muted">{card.typeLabel}</span>
                  <RoleChip typeLabel={card.typeLabel} roleLabel={card.roleLabel} />
                </div>
                <h3>{card.title}</h3>
                <p>{card.blurb}</p>
                <div className="resume-card-foot">查看详情 →</div>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="resume-empty">还没有放上作品卡片。管理员可以在后台「求职模式」里勾选站内内容，或新建一条。</div>
      )}

      {data.facts.length ? (
        <section className="resume-timeline">
          <h2>经历</h2>
          {data.facts.map((fact) => (
            <div className="resume-tl" key={fact.title}>
              <div className="resume-when">{fact.when}</div>
              <div>
                <strong>{fact.title}</strong>
                {fact.detail ? <span>{fact.detail}</span> : null}
              </div>
            </div>
          ))}
        </section>
      ) : null}

      <footer className="resume-foot">
        <span>大千 · {data.profile.name}</span>
        <span>无公开联系方式 · 无 PDF</span>
      </footer>
    </main>
  );
}

function ResumeDetailView({ profileName }: { profileName: string }) {
  const { source = '', id = '' } = useParams();
  const [card, setCard] = useState<ResumeDetail | null>(null);
  const [bootstrap, setBootstrap] = useState<PublicBootstrap | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api.publicResumeCard(source, id)
      .then((result) => {
        if (cancelled) return;
        setCard(result);
        setLoading(false);
      })
      .catch((reason) => {
        if (cancelled) return;
        setError(getErrorMessage(reason));
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [source, id]);

  useEffect(() => {
    if (card?.source !== 'page') return;
    let cancelled = false;
    api.publicBootstrap()
      .then((result) => { if (!cancelled) setBootstrap(result); })
      .catch(() => { if (!cancelled) setBootstrap(null); });
    return () => { cancelled = true; };
  }, [card?.source]);

  useEffect(() => {
    if (!card) return;
    const previous = document.title;
    document.title = `${card.title} · ${profileName}`;
    return () => { document.title = previous; };
  }, [card, profileName]);

  if (loading) {
    return <main className="resume-wrap"><p className="resume-note">正在打开作品…</p></main>;
  }
  if (error || !card) {
    return (
      <main className="resume-wrap">
        <h1>这篇作品不在简历上</h1>
        <p className="resume-bio">{error || '它可能未公开，或没有被放进简历卡片。'}</p>
        <p><Link to="/resume">← 返回简历概览</Link></p>
      </main>
    );
  }

  const paragraphs = card.body.split(/\n+/).map((line) => line.trim()).filter(Boolean);

  return (
    <main className="resume-wrap">
      <div>
        <Link className="resume-btn ghost" to="/resume">← 返回简历概览</Link>
      </div>
      <section className="resume-detail-hero">
        <Cover card={card} large />
        <div>
          <div className="resume-card-meta">
            <span className="resume-chip muted">{card.typeLabel}</span>
            <RoleChip typeLabel={card.typeLabel} roleLabel={card.roleLabel} />
          </div>
          <h1>{card.title}</h1>
          <p className="resume-bio">{card.blurb}</p>
        </div>
      </section>
      <article className="resume-prose">
        {card.source === 'page' && card.blocks.length ? (
          <>
            <h3>笔记正文</h3>
            <div className="resume-editor">
              <PublicBlockEditor
                blocks={card.blocks}
                pages={bootstrap?.pages || []}
                modules={bootstrap?.modules || []}
                theme={PAPER_THEME}
              />
            </div>
          </>
        ) : null}
        {card.source !== 'page' && paragraphs.length ? (
          <>
            <h3>{card.source === 'portfolio' ? '关于这份作品' : '说明'}</h3>
            {paragraphs.map((line) => <p key={line}>{line}</p>)}
          </>
        ) : null}
        {card.source === 'portfolio' ? (
          <>
            <h3>作品文件</h3>
            <p>这是站内作品集里的文件，作为作品卡放在这里，不是联系入口。</p>
            {card.downloadUrl ? (
              <p><a href={card.downloadUrl}>{card.fileName ? `下载作品文件（${card.fileName}）` : '下载作品文件'}</a></p>
            ) : null}
          </>
        ) : null}
        {card.entryUrl ? <p><a href={card.entryUrl}>打开项目</a></p> : null}
        {card.libraryUrl ? <p><Link to={card.libraryUrl}>在大千图书馆中打开</Link></p> : null}
        <p><Link to="/resume">← 回到作品卡片</Link></p>
      </article>
      <footer className="resume-foot">
        <span>作品详情 · 只读</span>
        <Link to="/resume">简历概览</Link>
      </footer>
    </main>
  );
}

export function ResumeSite() {
  const { user } = useApp();
  const [data, setData] = useState<ResumePublic | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api.publicResume()
      .then((result) => { if (!cancelled) setData(result); })
      .catch((reason) => { if (!cancelled) setError(getErrorMessage(reason)); });
    return () => { cancelled = true; };
  }, []);

  if (!data?.published && user?.role !== 'admin' && (data || error)) {
    return <Navigate to="/" replace />;
  }
  if (error) {
    return (
      <div className="resume-site">
        <div className="resume-error">
          <div>
            <h1>简历暂时无法打开</h1>
            <p className="resume-bio">{error}</p>
          </div>
        </div>
      </div>
    );
  }
  if (!data?.profile || !data.facts || !data.cards) {
    if (data) return <Navigate to="/" replace />;
    return (
      <div className="resume-site">
        <div className="resume-loading"><p>正在打开简历…</p></div>
      </div>
    );
  }

  const resume: OpenResume = data as OpenResume;

  return (
    <ResumeFrame name={resume.profile.name} role={resume.profile.role} isolated={!resume.published}>
      <Routes>
        <Route path="/resume" element={<ResumeOverview data={resume} />} />
        <Route path="/resume/:source/:id" element={<ResumeDetailView profileName={resume.profile.name} />} />
        <Route path="*" element={<Navigate to="/resume" replace />} />
      </Routes>
    </ResumeFrame>
  );
}
