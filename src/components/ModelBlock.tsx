import { useEffect, useState } from 'react';
import { createReactBlockSpec } from '@blocknote/react';
import { Download, FileSpreadsheet, Loader2 } from 'lucide-react';
import '../styles/model-block.css';

type ModelProps = {
  file: string;
  sheet: string;
  range: string;
  params: string;
};

function modelUrl(file: string): string {
  return `/docs/${file.split('/').map(encodeURIComponent).join('/')}`;
}

function cleanRange(value: string, ref: string) {
  const candidate = value || ref || 'A1:F30';
  try {
    return candidate;
  } catch {
    return ref || 'A1:F30';
  }
}

function ModelRenderer({ block }: { block: any }) {
  const props = block.props as ModelProps;
  const [rows, setRows] = useState<string[][]>([]);
  const [cols, setCols] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const file = String(props.file || '').trim();
        if (!file) throw new Error('缺少模型文件路径。');
        const response = await fetch(modelUrl(file));
        if (!response.ok) throw new Error(`模型文件不存在（HTTP ${response.status}）。`);
        const XLSX = await import('xlsx');
        const workbook = XLSX.read(await response.arrayBuffer(), { type: 'array', cellDates: false });
        const sheet = workbook.Sheets[String(props.sheet || '')] || workbook.Sheets[workbook.SheetNames[0]];
        if (!sheet) throw new Error('工作簿里没有可读取的工作表。');
        const actualRange = sheet['!ref'] || 'A1:F30';
        const range = XLSX.utils.decode_range(cleanRange(String(props.range || ''), actualRange));
        const nextRows: string[][] = [];
        const width = Math.min(range.e.c - range.s.c + 1, 12);
        const height = Math.min(range.e.r - range.s.r + 1, 200);
        for (let r = 0; r < height; r += 1) {
          const row: string[] = [];
          for (let c = 0; c < width; c += 1) {
            const address = XLSX.utils.encode_cell({ r: range.s.r + r, c: range.s.c + c });
            const cell = sheet[address];
            row.push(cell ? String(cell.w ?? cell.v ?? '') : '');
          }
          nextRows.push(row);
        }
        if (!cancelled) {
          setRows(nextRows);
          setCols(Array.from({ length: width }, (_, i) => XLSX.utils.encode_col(range.s.c + i)));
        }
      } catch (loadError) {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : '模型读取失败。');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [props.file, props.sheet, props.range]);

  const download = modelUrl(String(props.file || ''));

  return (
    <section className="model-block" contentEditable={false}>
      <header className="model-block-head">
        <div>
          <span><FileSpreadsheet size={14} /> MODEL / 数值模型</span>
          <strong>{String(props.file || '').split('/').pop() || '未命名模型'}</strong>
        </div>
        <a href={download} download><Download size={13} /> 下载 xlsx</a>
      </header>
      <div className="model-block-meta">
        <span>Sheet：{props.sheet || '默认'}</span>
        <span>范围：{props.range || '自动'}</span>
        {props.params ? <span>参数区：{props.params}</span> : null}
      </div>
      {loading ? <div className="model-block-state"><Loader2 size={15} className="spin" /> 正在读取模型…</div> : null}
      {error ? <div className="model-block-error">{error}</div> : null}
      {!loading && !error ? (
        <div className="model-block-table-wrap">
          <table className="model-block-table">
            <thead><tr><th className="model-row-head" /><th className="model-col-head" />{cols.map((col) => <th key={col}>{col}</th>)}</tr></thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex}><th className="model-row-head">{rowIndex + 1}</th><th className="model-col-head" />{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <footer className="model-block-foot">只读预览 · 完整工作簿请下载 xlsx</footer>
    </section>
  );
}

export const ModelBlock = createReactBlockSpec(
  {
    type: 'model',
    content: 'none',
    propSchema: {
      file: { default: '' },
      sheet: { default: '' },
      range: { default: '' },
      params: { default: '' },
    },
  },
  {
    render: ({ block }) => <ModelRenderer block={block} />,
  },
);
