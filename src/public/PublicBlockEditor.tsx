import { useEffect, useRef } from 'react';
import { useCreateBlockNote } from '@blocknote/react';
import { BlockNoteView } from '@blocknote/mantine';
import { zh } from '@blocknote/core/locales';
import type { PartialBlock } from '@blocknote/core';
import type { BlockRecord, Module, PageMeta, Theme } from '../types';
import { devforgeSchema } from '../components/BlockEditor';
import { wikiLinksToMarks } from '../wikilinks';

export function PublicBlockEditor({
  blocks,
  pages,
  modules,
  theme,
  onLinkClick,
}: {
  blocks: BlockRecord[];
  pages: PageMeta[];
  modules: Module[];
  theme: Theme;
  onLinkClick?: (href: string) => void;
}) {
  const editor = useCreateBlockNote({
    schema: devforgeSchema,
    dictionary: zh,
    initialContent: blocks.length
      ? (wikiLinksToMarks(blocks, pages, modules) as unknown as PartialBlock[])
      : undefined,
  });
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleLinkClick = (event: MouseEvent) => {
      if (!onLinkClick) return;
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.('a[href]');
      if (!anchor || !anchor.closest('.public-editor')) return;
      const href = anchor.getAttribute('href') || '';
      if (!href || href.startsWith('#') || href.startsWith('mailto:')) return;
      if (!/^\/(page|module)\//.test(href) && !/^https?:\/\//i.test(href)) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      onLinkClick(href);
    };
    document.addEventListener('click', handleLinkClick, true);
    return () => document.removeEventListener('click', handleLinkClick, true);
  }, [onLinkClick]);

  useEffect(() => {
    if (!onLinkClick) return;
    const originalOpen = window.open;
    const patchedOpen: typeof window.open = (url, target, features) => {
      const href = typeof url === 'string' ? url : url?.toString() || '';
      if (/^https?:\/\//i.test(href)) {
        onLinkClick(href);
        return null;
      }
      return originalOpen.call(window, url, target, features);
    };
    window.open = patchedOpen;
    return () => { window.open = originalOpen; };
  }, [onLinkClick]);

  return (
    <div
      ref={wrapRef}
      className="public-editor-wrap"
      onClickCapture={(event) => {
        if (!onLinkClick) return;
        const target = event.target as HTMLElement;
        const anchor = target.closest<HTMLAnchorElement>('a[href]');
        if (!anchor || !anchor.closest('.public-editor')) return;
        const href = anchor.getAttribute('href') || '';
        if (!href || href.startsWith('#') || href.startsWith('mailto:')) return;
        if (!/^\/(page|module)\//.test(href) && !/^https?:\/\//i.test(href)) return;
        event.preventDefault();
        event.stopPropagation();
        onLinkClick(href);
      }}
      onDragStart={(event) => {
        const target = event.target as HTMLElement;
        if (target.closest('.bn-side-menu, .bn-drag-handle, [data-test="drag-handle"]')) return;
        const selection = window.getSelection();
        if (selection && !selection.isCollapsed) event.preventDefault();
      }}
    >
      <BlockNoteView
        editor={editor}
        editable={false}
        theme={theme.preset === 'paper' ? 'light' : 'dark'}
        className="devforge-editor public-editor"
        slashMenu={false}
        formattingToolbar={false}
        sideMenu={false}
        linkToolbar={false}
        filePanel={false}
        tableHandles={false}
        emojiPicker={false}
      />
    </div>
  );
}
