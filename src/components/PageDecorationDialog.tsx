import { useEffect, useRef, useState } from 'react';
import { Check, Flower2, ImagePlus, Loader2, RotateCcw, X } from 'lucide-react';
import { api } from '../api';
import type { PageDecoration, PageMeta } from '../types';
import { useToast } from './Toast';
import { getErrorMessage } from '../utils';
import '../styles/page-decoration-dialog.css';

const BUILT_IN_PLUM = '/docs/decor/plum.png';

const DEFAULT_DECORATION: PageDecoration = {
  enabled: false,
  src: '',
  top: 88,
  width: 340,
  right: 18,
  opacity: 0.92,
  shadow: true,
  sway: true,
};

function normalize(value?: PageDecoration | null): PageDecoration {
  return {
    ...DEFAULT_DECORATION,
    ...(value || {}),
    opacity: value?.opacity ?? DEFAULT_DECORATION.opacity,
  };
}

export function PageDecorationDialog({
  open,
  pageId,
  value,
  onClose,
  onSaved,
}: {
  open: boolean;
  pageId: string;
  value?: PageDecoration | null;
  onClose: () => void;
  onSaved: (page: PageMeta) => void;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState<PageDecoration>(() => normalize(value));
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) setForm(normalize(value));
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, saving, onClose]);

  if (!open) return null;

  function update<K extends keyof PageDecoration>(key: K, next: PageDecoration[K]) {
    setForm((current) => ({ ...current, [key]: next }));
  }

  async function upload(file: File) {
    if (!/^image\//.test(file.type)) {
      toast('请选择图片文件。', 'error');
      return;
    }
    setUploading(true);
    try {
      const result = await api.upload(file, 'note');
      setForm((current) => ({ ...current, src: result.url, enabled: true }));
      toast('装饰图已上传，保存后生效。', 'success');
    } catch (error) {
      toast(getErrorMessage(error), 'error');
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    if (saving) return;
    if (form.enabled && !form.src) {
      toast('先上传一张装饰图，或者关闭启用。', 'error');
      return;
    }
    setSaving(true);
    try {
      const result = await api.updatePageDecoration(pageId, form);
      onSaved(result.page);
      toast(form.enabled ? '页面装饰已保存。' : '页面装饰已关闭。', 'success');
      onClose();
    } catch (error) {
      toast(getErrorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" className="page-decoration-scrim" onClick={onClose} aria-label="关闭页面装饰设置" />
      <section className="page-decoration-dialog" role="dialog" aria-modal="true" aria-labelledby="page-decoration-title">
        <header className="page-decoration-head">
          <div>
            <span className="eyebrow"><Flower2 size={12} /> DECOR / 页面装饰</span>
            <h2 id="page-decoration-title">给这一页加一枝花</h2>
            <p>装饰独立于正文，跟着页面滚动，不占正文宽度，也不能在编辑器里误删。</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={17} />
          </button>
        </header>

        <div className="page-decoration-body">
          <div className="page-decoration-preview">
            {form.src ? (
              <img src={form.src} alt="当前页面装饰预览" />
            ) : (
              <div className="page-decoration-empty">
                <ImagePlus size={24} />
                <span>还没有装饰图</span>
                <em>建议使用透明 PNG，白底会在纸面上留下一个方块。</em>
              </div>
            )}
            <div className="page-decoration-asset-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
                {uploading ? <Loader2 size={14} className="spin" /> : <ImagePlus size={14} />}
                {form.src ? '替换图片' : '上传图片'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setForm((current) => ({ ...current, src: BUILT_IN_PLUM, enabled: true }))}
              >
                <RotateCcw size={14} /> 用内置梅花
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/webp,image/jpeg,image/gif"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void upload(file);
                  event.target.value = '';
                }}
              />
            </div>
          </div>

          <div className="page-decoration-fields">
            <label className="page-decoration-enable">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(event) => update('enabled', event.target.checked)}
              />
              <span>
                <strong>在这一页显示装饰</strong>
                <em>关闭后图片会保留，下次打开再启用即可。</em>
              </span>
            </label>

            <label className="page-decoration-range">
              <span><strong>顶部位置</strong><em>{form.top}px</em></span>
              <input type="range" min={0} max={300} step={1} value={form.top} onChange={(event) => update('top', Number(event.target.value))} />
            </label>
            <label className="page-decoration-range">
              <span><strong>图片宽度</strong><em>{form.width}px</em></span>
              <input type="range" min={120} max={600} step={10} value={form.width} onChange={(event) => update('width', Number(event.target.value))} />
            </label>
            <label className="page-decoration-range">
              <span><strong>右侧距离</strong><em>{form.right}px</em></span>
              <input type="range" min={0} max={120} step={2} value={form.right} onChange={(event) => update('right', Number(event.target.value))} />
            </label>
            <label className="page-decoration-range">
              <span><strong>透明度</strong><em>{Math.round(form.opacity * 100)}%</em></span>
              <input type="range" min={10} max={100} step={1} value={Math.round(form.opacity * 100)} onChange={(event) => update('opacity', Number(event.target.value) / 100)} />
            </label>

            <div className="page-decoration-checks">
              <label><input type="checkbox" checked={form.shadow} onChange={(event) => update('shadow', event.target.checked)} /> 加一层柔和阴影</label>
              <label><input type="checkbox" checked={form.sway} onChange={(event) => update('sway', event.target.checked)} /> 极轻微飘动</label>
            </div>
          </div>
        </div>

        <footer className="page-decoration-foot">
          <span>桌面端显示，窄屏自动隐藏；打印时不会出现。</span>
          <div>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>取消</button>
            <button type="button" className="btn btn-primary" onClick={() => { void save(); }} disabled={saving}>
              {saving ? <Loader2 size={15} className="spin" /> : <Check size={15} />}
              {saving ? '保存中…' : '保存装饰'}
            </button>
          </div>
        </footer>
      </section>
    </>
  );
}
