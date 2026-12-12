import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Image as ImageIcon } from 'lucide-react';
import { api } from '../api';
import { extractPlainText, firstImageUrl, formatRelativeTime } from '../utils';
import type { HomeSettings, PageMeta } from '../types';
import '../styles/home.css';

type PageDetail = { excerpt: string; cover: string | null };

type Props = {
  pages: PageMeta[];
  home: HomeSettings;
  mode: 'admin' | 'public';
  onNavigate: (path: string) => void;
};

export function HomeFeatureCard({ pages, home, mode, onNavigate }: Props) {
  const [details, setDetails] = useState<Record<string, PageDetail>>({});
  const [index, setIndex] = useState(0);
  const [flipping, setFlipping] = useState(false);


  const selected = pages.slice(0, 4);
  const current = selected[index] || selected[0];

  useEffect(() => {
    setIndex(0);
  }, [selected.map((page) => page.id).join('|')]);

  useEffect(() => {
    if (!selected.length) return;
    let cancelled = false;
    Promise.all(selected.map(async (page) => {
      try {
        const result = mode === 'public' ? await api.publicPage(page.id) : await api.getPage(page.id);
        return [page.id, {
          excerpt: extractPlainText(result.page.blocks).slice(0, 180),
          cover: firstImageUrl(result.page.blocks),
        }] as const;
      } catch {
        return [page.id, { excerpt: '', cover: null }] as const;
      }
    })).then((entries) => {
      if (!cancelled) setDetails(Object.fromEntries(entries));
    });
    return () => { cancelled = true; };
  }, [mode, selected.map((page) => page.id).join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!current) return null;

  function move(delta: number) {
    goTo((index + delta + selected.length) % selected.length);
  }

  function goTo(next: number) {
    if (mode === 'public') { setIndex(next); return; }
    if (flipping || next === index) return;
    setFlipping(true);
    window.setTimeout(() => {
      setIndex(next);
      window.setTimeout(() => setFlipping(false), 360);
    }, 260);
  }

  // Keep a numbered game title together with its sequel number.
  const titleParts = current.title.match(/^(.{2,10}?\d+)([\u4e00-\u9fff].{2,9})$/);
  const excerpt = details[current.id]?.excerpt || '';
  const summary = excerpt.replace(/^(?:游戏对象|拆解对象)[：:][^。]+。\s*/, '')
    .replace(/^游戏类型[：:][^。]*?游戏介绍[：:]/, '') || excerpt;
  const previous = selected[(index - 1 + selected.length) % selected.length];
  const next = selected[(index + 1) % selected.length];
  const crop = home.backgroundCrop || { x: 50, y: 50, zoom: 1 };
  const backgroundOpacity = Math.max(0, Math.min(100, home.backgroundOpacity ?? 100));
  const backgroundOverlay = Math.max(0, Math.min(100, home.backgroundOverlay ?? 28));

  return (
    <article className="home-feature">
      {home.backgroundUrl ? (
        <div
          className="home-feature-bg"
          style={{
            backgroundImage: `url(${home.backgroundUrl})`,
            backgroundSize: `${Math.max(1, crop.zoom) * 100}%`,
            backgroundPosition: `${crop.x}% ${crop.y}%`,
            opacity: backgroundOpacity / 100,
          }}
        />
      ) : null}
      {home.backgroundUrl && backgroundOverlay > 0 ? (
        <div className="home-feature-veil" style={{ backgroundColor: `rgba(24,18,12,${backgroundOverlay / 100})` }} />
      ) : null}
      {mode === 'public' ? <div className="library-lead">
        <span>精选文章</span>
        <div aria-live="polite">
          <h2><button onClick={() => onNavigate('/page/' + current.id)}>{titleParts ? <>{titleParts[1]}<br />{titleParts[2]}</> : current.title}</button></h2>
          <p>{summary}</p>
        </div>
        <button className="library-read" onClick={() => onNavigate('/page/' + current.id)}>阅读全文 →</button>
        {selected.length > 1 && <nav aria-label="切换精选文章">
          <button onClick={() => move(-1)} aria-label="上一篇">←</button>
          <span>{String(index+1).padStart(2,'0')} &nbsp;/&nbsp; {String(selected.length).padStart(2,'0')}</span>
          <button onClick={() => move(1)} aria-label="下一篇">→</button>
        </nav>}
      </div> : <>
      <div className="home-feature-preview">
        <div className="home-page-stack">
          {selected.length > 1 && <button type="button" className="home-page-side" onClick={() => goTo((index - 1 + selected.length) % selected.length)} aria-label="上一页">
            <PageFace page={previous} detail={details[previous.id]} compact />
          </button>}
          <button type="button" className={`home-page-main${flipping ? ' is-flipping' : ''}`} onClick={() => onNavigate(`/page/${current.id}`)} aria-label={`打开 ${current.title}`}>
            <PageFace page={current} detail={details[current.id]} />
          </button>
          {selected.length > 1 && <button type="button" className="home-page-side" onClick={() => goTo((index + 1) % selected.length)} aria-label="下一页">
            <PageFace page={next} detail={details[next.id]} compact />
          </button>}
        </div>
        {selected.length > 1 && <div className="home-preview-nav">
          <button type="button" onClick={() => move(-1)} aria-label="上一页"><ChevronLeft size={13} /></button>
          <span>{String(index + 1).padStart(2, '0')} / {String(selected.length).padStart(2, '0')}</span>
          <button type="button" onClick={() => move(1)} aria-label="下一页"><ChevronRight size={13} /></button>
        </div>}
      </div>
      <div className="home-feature-copy">
        <span className="home-feature-kicker">精选文章</span>
        <button type="button" className="home-feature-open" onClick={() => onNavigate(`/page/${current.id}`)}>继续阅读 ↗</button>
        <h2>{current.title}</h2>
        <p>{details[current.id]?.excerpt || '打开页面继续阅读。'}</p>
        <div className="home-feature-foot">
          <time dateTime={current.updatedAt}>更新于 {new Date(current.updatedAt).toLocaleDateString('zh-CN')}</time>
        </div>
      </div>
      </>}
    </article>
  );
}

function PageFace({ page, detail, compact = false }: { page: PageMeta; detail?: PageDetail; compact?: boolean }) {
  if (!page) return null;
  const style = detail?.cover ? { backgroundImage: `url(${detail.cover})` } : undefined;
  return (
    <span className={`home-page-face${style ? ' has-image' : ''}${compact ? ' is-compact' : ''}`} style={style}>
      <span className="home-page-shade" />
      <span className="home-page-mark">{page.icon || <ImageIcon size={16} />}</span>
      {!compact ? <><strong>{page.title}</strong><small>{formatRelativeTime(page.updatedAt)}</small></> : null}
      <span className="home-page-lines"><i /><i /><i /></span>
    </span>
  );
}
