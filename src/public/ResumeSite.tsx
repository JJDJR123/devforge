import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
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

function returnToAdmin(section = '') {
  sessionStorage.setItem('devforge.entry', 'admin');
  window.location.assign('/hiring' + (section ? '#' + section : ''));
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
  usePaperResumeTheme();

  return (
    <div className="resume-site">
      <header className="resume-topbar">
        <Link className="resume-brand" to={isolated ? "/resume?preview=1" : "/resume"} title="作品集">
          <span className="resume-mark">千</span>
          <span>{name || '杨浩源'}</span>
        </Link>
        <div className="resume-actions">
          {isolated ? <span className="resume-chip">仅管理员预览</span> : null}
          {role ? <span className="resume-chip">{role}</span> : null}
          <Link className="resume-btn primary" to="/library">大千图书馆</Link>
          {isolated ? (
            <button type="button" className="resume-btn ghost" onClick={() => returnToAdmin()}>返回后台</button>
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

function EditSection({ id, preview }: { id: string; preview: boolean }) {
  return preview ? <button className="resume-btn ghost" type="button" onClick={() => returnToAdmin(id)}>编辑此区块</button> : null;
}

function ResumeOverview({ data, preview }: { data: OpenResume; preview: boolean }) {
  useEffect(() => {
    const previous = document.title;
    document.title = data.profile.name + ' · 作品集';
    return () => { document.title = previous; };
  }, [data.profile.name]);

  return (
    <main className="resume-wrap">
      <section className="resume-hero" id="hero">
        <div>
          <h1>{data.profile.name}{data.profile.role ? <span>{data.profile.role}</span> : null}</h1>
          {data.profile.tagline ? <p className="resume-role">{data.profile.tagline}</p> : null}
          {data.profile.bio ? <p className="resume-bio">{data.profile.bio}</p> : null}
          {data.profile.achievement ? <p className="resume-achievement">{data.profile.achievement}</p> : null}
          <div className="resume-actions">
            {data.cards.some((card) => card.section === 'works') ? <a className="resume-btn primary" href="#works">查看代表作品</a> : null}
            <EditSection id="hero" preview={preview} />
          </div>
        </div>
        {data.profile.heroCover ? <img className="resume-hero-cover" src={data.profile.heroCover} alt="" /> : null}
      </section>

      {data.sections?.map((section) => {
        const cards = data.cards.filter((card) => card.section === section.id);
        const empty = section.id === 'experience' ? !data.facts.length : section.id !== 'library' && !cards.length;
        if (!preview && empty) return null;

        return (
          <section key={section.id} id={section.id} className="resume-home-section">
            <div className="resume-section-head">
              <h2>{section.title}</h2>
              <EditSection id={section.id} preview={preview} />
            </div>
            {section.id === 'library' ? (
              <div><p className="resume-bio">{data.libraryIntro}</p><Link to="/library" className="resume-btn">浏览大千图书馆</Link></div>
            ) : section.id === 'experience' ? (
              <div className="resume-timeline">
                {data.facts.map((fact, index) => (
                  <div className="resume-tl" key={index}>
                    <div className="resume-when">{fact.when}</div>
                    <div><strong>{fact.title}</strong>{fact.detail ? <span>{fact.detail}</span> : null}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className={'resume-cards resume-cards-' + section.id}>
                {cards.map((card) => (
                  <article key={card.source + ':' + card.id} className="resume-card">
                    <Cover card={card} />
                    <div className="resume-card-body">
                      <h3>{card.title}</h3>
                      <p>{card.blurb}</p>
                      <div className="resume-actions">
                        {card.entryUrl && (section.id === 'prototypes' || section.id === 'demos') ? (
                          <Link className="resume-btn primary" to={card.entryUrl} reloadDocument={section.id === 'demos'}>{section.id === 'demos' ? '打开 Demo' : '立即试玩'}</Link>
                        ) : null}
                        <Link to={'/resume/' + card.source + '/' + card.id + (preview ? '?preview=1' : '')}>查看详情 →</Link>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        );
      })}
      <footer className="resume-foot"><span>大千 · {data.profile.name}</span></footer>
    </main>
  );
}

function ResumeDetailView({ profileName, preview }: { profileName: string; preview: boolean }) {
  const { source = '', id = '' } = useParams();
  const [card, setCard] = useState<ResumeDetail | null>(null);
  const [bootstrap, setBootstrap] = useState<PublicBootstrap | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api.publicResumeCard(source, id, preview)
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
  }, [source, id, preview]);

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
        <p><Link to={preview ? "/resume?preview=1" : "/resume"}>← 返回简历概览</Link></p>
      </main>
    );
  }

  const paragraphs = card.body.split(/\n+/).map((line) => line.trim()).filter(Boolean);

  return (
    <main className="resume-wrap">
      <div>
        <Link className="resume-btn ghost" to={preview ? "/resume?preview=1" : "/resume"}>← 返回简历概览</Link>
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
        <p><Link to={preview ? "/resume?preview=1" : "/resume"}>← 回到作品卡片</Link></p>
      </article>
      <footer className="resume-foot">
        <span>作品详情 · 只读</span>
        <Link to={preview ? "/resume?preview=1" : "/resume"}>简历概览</Link>
      </footer>
    </main>
  );
}

export function ResumeSite() {
  const { user } = useApp();
  const location = useLocation();
  const preview = user?.role === 'admin' && new URLSearchParams(location.search).get('preview') === '1';
  const [data, setData] = useState<ResumePublic | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError('');
    api.publicResume(preview)
      .then((result) => { if (!cancelled) setData(result); })
      .catch((reason) => { if (!cancelled) setError(getErrorMessage(reason)); });
    return () => { cancelled = true; };
  }, [preview]);

  if (!data?.published && !preview && data) {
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
    <ResumeFrame name={resume.profile.name} role={resume.profile.role} isolated={preview}>
      <Routes>
        <Route path="/resume" element={<ResumeOverview data={resume} preview={preview} />} />
        <Route path="/resume/:source/:id" element={<ResumeDetailView profileName={resume.profile.name} preview={preview} />} />
        <Route path="*" element={<Navigate to={preview ? "/resume?preview=1" : "/resume"} replace />} />
      </Routes>
    </ResumeFrame>
  );
}
