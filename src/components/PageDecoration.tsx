import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import '../styles/page-decoration.css';

type Decoration = {
  src: string;
  alt: string;
  width?: string;
  top?: number;
  opacity?: number;
  sway?: boolean;
};

const PAGE_DECORATIONS: Record<string, Decoration> = {
  '708f9a89-6e8c-4f9b-8cba-57feef2817b6': {
    src: '/docs/decor/plum.png',
    alt: '',
    top: 88,
    opacity: 0.92,
    sway: true,
  },
};

export function PageDecoration({ pageId }: { pageId: string }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setHost(document.querySelector<HTMLElement>('.app-view'));
  }, []);
  const decoration = PAGE_DECORATIONS[pageId];
  if (!decoration || !host) return null;
  const style = {
    '--decoration-top': `${decoration.top ?? 88}px`,
    '--decoration-opacity': decoration.opacity ?? 0.92,
    '--decoration-width': decoration.width,
  } as CSSProperties;

  return createPortal(
    <div className={`page-decoration${decoration.sway ? ' has-sway' : ''}`} style={style} aria-hidden="true">
      <img src={decoration.src} alt={decoration.alt} draggable={false} />
    </div>,
    host,
  );
}
