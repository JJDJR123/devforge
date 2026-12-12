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
import { firstImageUrl, getErrorMessage } from '../utils';
import '../styles/resume.css';

const PAPER_THEME = {
  ...THEME_DEFAULTS,
  preset: 'paper',
  accent: '#a93226',
  radius: 6,
  fontScale: 100,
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
  sections,
  isolated,
  children,
}: {
  name: string;
  sections: ResumePublic['sections'];
  isolated: boolean;
  children: ReactNode;
}) {
  usePaperResumeTheme();
  const overview = useLocation().pathname.replace(/\/$/, '') === '/resume';

  return (
    <div className="resume-site">
      <header className="resume-topbar">
        <Link className="resume-brand" to={isolated ? "/resume?preview=1" : "/resume"} title="作品集">
          <span className="resume-mark">千</span>
          <span>{name || '杨浩源'}</span>
        </Link>
        <div className="resume-actions">
          {isolated ? <span className="resume-chip">仅管理员预览</span> : null}
          {overview && sections?.filter(({ id }) => id === 'works' || id === 'experience').map(({ id, title }) => (
            <a className="resume-jump" key={id} href={'#' + id}>{title}</a>
          ))}
          <Link className="resume-library" to="/library">大千图书馆</Link>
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

function Cover({ card, large = false }: { card: Pick<ResumeCard, 'coverUrl' | 'glyph' | 'tone' | 'title' | 'focus'>; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(card.coverUrl) && !failed;
  return (
    <div className={`resume-cover ${card.tone}${large ? ' resume-detail-cover' : ''}`}>
      {showImage
        ? <img style={{ objectPosition: '50% ' + (card.focus ?? 50) + '%' }} src={card.coverUrl} alt="" onError={() => setFailed(true)} />
        : <span className="glyph">{card.glyph}</span>}
    </div>
  );
}

function EditSection({ id, preview }: { id: string; preview: boolean }) {
  return preview ? <button className="resume-btn ghost" type="button" onClick={() => returnToAdmin(id)}>编辑此区块</button> : null;
}

function AccessLink({ profile }: { profile: ResumeProfile }) {
  const [message, setMessage] = useState('');
  if (!profile.portfolioUrl) return null;
  const code = profile.accessCode;
  async function copy() {
    try {
      await navigator.clipboard.writeText(code || '');
      setMessage('已复制');
    } catch {
      setMessage('请手动复制');
    }
  }
  return <div className="resume-archive">
    <a href={profile.portfolioUrl} target="_blank" rel="noopener noreferrer">完整作品集 ↗</a>
    {code && <button type="button" onClick={copy} aria-live="polite">提取码 {code} · {message || '复制'}</button>}
  </div>;
}

function WorkLinks({ card, preview, featured = false }: { card: ResumeCard; preview: boolean; featured?: boolean }) {
  const detail = '/resume/' + card.source + '/' + card.id + (preview ? '?preview=1' : '');
  const play = card.entryUrl && card.action !== 'detail' && (card.section !== 'works' || card.action === 'play' || featured);
  if (card.source === 'portfolio' && card.action === 'download') {
    return <a className="resume-btn primary" href={'/api/works/' + card.id + '/download'}>下载作品 ↓</a>;
  }
  return <>
    {play && <Link className="resume-btn primary" reloadDocument={card.section === 'demos' || card.entryUrl.startsWith('/games/') || card.entryUrl.startsWith('/games-static/')} to={card.entryUrl}>
      {featured ? '试玩' + card.title + ' ↗' : card.section === 'demos' ? '打开 Demo' : '立即试玩'}
    </Link>}
    {(!featured || !play) && <Link className={featured ? 'resume-btn primary' : 'resume-read'} to={detail}>{card.source === 'page' ? '阅读全文 →' : '查看详情 →'}</Link>}
  </>;
}

function Experience({ detail }: { detail: string }) {
  const lines = detail.trim().replace(/^-\s+/, '').split(/\n+|\s+-\s+(?=[^｜]{1,12}｜)/);
  return <>{lines.map((line, i) => {
    const split = line.indexOf('｜');
    return <p key={i}>{split > 0 && split < 13 ? <><b>{line.slice(0, split)}</b>{line.slice(split + 1)}</> : line}</p>;
  })}</>;
}

function summary(card: ResumeCard) {
  if (['站内小项目。', '自定义简历条目。', '站内笔记。'].includes(card.blurb)) return '';
  const text = card.blurb.startsWith(card.title) ? card.blurb.slice(card.title.length).trim() : card.blurb;
  if (card.source !== 'page' || !text.endsWith('…')) return text;
  const last = text.lastIndexOf('。');
  if (last > 14) return text.slice(0, last + 1);
  return text.split(/\s+(?:游戏名|发行商|开发组)[：:]/)[0];
}

function ResumeOverview({ data, preview }: { data: OpenResume; preview: boolean }) {
  useEffect(() => {
    const previous = document.title;
    document.title = data.profile.name + ' · 作品集';
    return () => { document.title = previous; };
  }, [data.profile.name]);

  const { profile, cards } = data;
  const automatic = !profile.featuredKey || profile.featuredKey === 'auto';
  const featured = automatic
    ? cards.find((card) => card.section === 'demos' && card.entryUrl) || cards.find((card) => card.section === 'prototypes' && card.entryUrl)
    : cards.find((card) => card.source + ':' + card.id === profile.featuredKey);
  const combat = featured?.entryUrl === '/games-static/combat-lab/index.html';
  const headline = profile.headline || (combat ? '一刀挥出去，\n手感差在哪？' : featured?.title || profile.name);
  const image = profile.heroCover || featured?.coverUrl;
  const label = profile.role || (combat ? '战斗手感　/　可玩原型' : data.sections?.find((section) => section.id === featured?.section)?.title);

  return (
    <main className="resume-wrap">
      <section className="resume-hero" id="hero">
        <div>
          {label && <div className="folio-label">{label}</div>}
          <h1>{headline}</h1>
          {profile.tagline && <p className="resume-role">{profile.tagline}</p>}
          {(profile.bio || featured) && <p className="resume-bio">{profile.bio || (featured && summary(featured))}</p>}
          {profile.achievement && <p className="resume-achievement">{profile.achievement}</p>}
          <div className="resume-actions">
            {featured ? <WorkLinks card={featured} preview={preview} featured /> :
              cards.some((card) => card.section === 'works') && <a className="resume-btn primary" href="#works">查看代表作品</a>}
            <AccessLink profile={profile} />
            <EditSection id="hero" preview={preview} />
          </div>
        </div>
        {image && <figure className="folio-plate">
          <img className="resume-hero-cover" src={image} alt={featured?.title || profile.name} />
          {featured && <figcaption><span>{featured.title}</span><Link to={'/resume/' + featured.source + '/' + featured.id + (preview ? '?preview=1' : '')}>作品详情 →</Link></figcaption>}
        </figure>}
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
                    <div><strong>{fact.title}</strong>{fact.detail ? <Experience detail={fact.detail} /> : null}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className={'resume-cards resume-cards-' + section.id}>
                {cards.map((card) => (
                  <article key={card.source + ':' + card.id} className="resume-card">
                    {(card.layout === 'cover' || (card.layout !== 'text' && section.id !== 'works')) && <Cover card={card} />}
                    <div className="resume-card-body">
                      <span className="folio-label">{card.roleLabel || card.typeLabel}</span>
                      <h3>{card.title}</h3>
                      {summary(card) && <p>{summary(card)}</p>}
                      <div className="resume-actions">
                        <WorkLinks card={card} preview={preview} />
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
        {card.coverUrl && firstImageUrl(card.blocks) !== card.coverUrl && <Cover card={card} large />}
        <div>
          <div className="resume-card-meta">
            <span className="resume-chip muted">{card.typeLabel}</span>
            <RoleChip typeLabel={card.typeLabel} roleLabel={card.roleLabel} />
          </div>
          <h1>{card.title}</h1>
          {summary(card) && <p className="resume-bio">{summary(card)}</p>}
        </div>
      </section>
      <article className="resume-prose">
        {card.source === 'page' && card.blocks.length ? (
          <>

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
  const [compact, setCompact] = useState(false);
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
    <>
      {preview && <button type="button" className="folio-viewport" onClick={() => setCompact(!compact)}>{compact ? '桌面预览' : '手机预览'}</button>}
      <div className={preview && compact ? 'folio-compact' : undefined}>
    <ResumeFrame name={resume.profile.name} sections={resume.sections?.filter(({ id }) => id === 'experience' ? resume.facts.length : resume.cards.some((card) => card.section === id))} isolated={preview}>
      <Routes>
        <Route path="/resume" element={<ResumeOverview data={resume} preview={preview} />} />
        <Route path="/resume/:source/:id" element={<ResumeDetailView profileName={resume.profile.name} preview={preview} />} />
        <Route path="*" element={<Navigate to={preview ? "/resume?preview=1" : "/resume"} replace />} />
      </Routes>
    </ResumeFrame>
      </div>
    </>
  );
}
