import { useEffect, useMemo, useState } from 'react';
import { Check, ImageOff, Loader2, Sparkles, X } from 'lucide-react';
import type { BlockRecord } from '../types';
import {
  analyzeTypography,
  applyTypographyChanges,
  typographyLabel,
  type TypographyChange,
} from '../typography';
import '../styles/typography.css';

type Props = {
  open: boolean;
  blocks: BlockRecord[];
  onClose: () => void;
  onApply: (nextBlocks: BlockRecord[], count: number) => void | Promise<void>;
};

export function TypographyDialog({ open, blocks, onClose, onApply }: Props) {
  const [spaceToComma, setSpaceToComma] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [applying, setApplying] = useState(false);
  const analysis = useMemo(
    () => analyzeTypography(blocks, { spaceToComma }),
    [blocks, spaceToComma],
  );

  useEffect(() => {
    if (!open) return;
    setSelected(new Set(analysis.changes.filter((change) => change.selectedByDefault).map((change) => change.blockId)));
  }, [open, analysis]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !applying) onClose();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, applying, onClose]);

  if (!open) return null;

  const headingCount = analysis.changes.filter((change) => change.afterType === 'heading').length;
  const textCount = analysis.changes.filter((change) => change.afterType !== 'heading').length;
  const selectedCount = analysis.changes.filter((change) => selected.has(change.blockId)).length;

  function toggle(change: TypographyChange) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(change.blockId)) next.delete(change.blockId);
      else next.add(change.blockId);
      return next;
    });
  }

  async function apply() {
    if (!selectedCount || applying) return;
    setApplying(true);
    try {
      const nextBlocks = applyTypographyChanges(blocks, analysis.changes, selected);
      await onApply(nextBlocks, selectedCount);
    } finally {
      setApplying(false);
    }
  }

  return (
    <>
      <button type="button" className="typography-scrim" onClick={onClose} aria-label="关闭智能排版" />
      <section className="typography-dialog" role="dialog" aria-modal="true" aria-labelledby="typography-title">
        <header className="typography-head">
          <div>
            <span className="eyebrow"><Sparkles size={12} /> LAYOUT / 智能排版</span>
            <h2 id="typography-title">整理这一页的文本</h2>
            <p>只识别标题和正文，修正中文之间当逗号打的空格。图片、表格、代码块完全不动。</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={17} />
          </button>
        </header>

        <div className="typography-options">
          <label className="typography-switch">
            <input type="checkbox" checked={spaceToComma} onChange={(event) => setSpaceToComma(event.target.checked)} />
            <span>
              <strong>把中文之间的空格改成逗号</strong>
              <em>例如「先拆模块 再拆页面」→「先拆模块，再拆页面」。英文、数字、链接和代码不处理。</em>
            </span>
          </label>
        </div>

        <div className="typography-stats">
          <div><strong>{headingCount}</strong><span>标题候选</span></div>
          <div><strong>{textCount}</strong><span>正文 / 标点候选</span></div>
          <div><strong>{analysis.skipped.images}</strong><span>跳过图片</span></div>
          <div><strong>{selectedCount}</strong><span>已选中</span></div>
        </div>

        <div className="typography-list">
          {analysis.changes.length === 0 ? (
            <div className="typography-empty"><Sparkles size={22} /><strong>这一页已经比较整齐</strong><span>没有发现需要调整的文本块。</span></div>
          ) : analysis.changes.map((change) => {
            const checked = selected.has(change.blockId);
            return (
              <label className={`typography-row${checked ? ' is-checked' : ''}`} key={change.id}>
                <input type="checkbox" checked={checked} onChange={() => toggle(change)} />
                <span className="typography-row-main">
                  <span className="typography-row-meta">
                    {change.beforeType === change.afterType ? (
                      <em>文本微调</em>
                    ) : (
                      <>
                        <em>{typographyLabel(change.beforeType)}</em>
                        <b>→</b>
                        <strong>{typographyLabel(change.afterType, change.nextBlock.props)}</strong>
                      </>
                    )}
                    <i>{change.reason} · {Math.round(change.confidence * 100)}%</i>
                  </span>
                  {change.afterText !== change.beforeText ? (
                    <span className="typography-text-diff">
                      <del>{change.beforeText}</del>
                      <ins>{change.afterText}</ins>
                    </span>
                  ) : (
                    <span className="typography-text-preview">{change.beforeText}</span>
                  )}
                </span>
              </label>
            );
          })}
        </div>

        <div className="typography-skips">
          <ImageOff size={13} />
          已跳过：图片 {analysis.skipped.images} · 代码块 {analysis.skipped.code} · 表格 {analysis.skipped.tables} · 其他媒体 {analysis.skipped.media}
        </div>

        <footer className="typography-foot">
          <span>应用前可以逐条取消；应用后可以撤销。</span>
          <div>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={applying}>取消</button>
            <button type="button" className="btn btn-primary" onClick={() => { void apply(); }} disabled={!selectedCount || applying}>
              {applying ? <Loader2 size={15} className="spin" /> : <Check size={15} />}
              {applying ? '应用中…' : `应用选中 ${selectedCount} 处`}
            </button>
          </div>
        </footer>
      </section>
    </>
  );
}
