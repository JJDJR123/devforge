import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BarChart3,
  Download,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
  Upload,
} from 'lucide-react';
import type { HyperFormula } from 'hyperformula';
import { useApp } from '../state/AppContext';
import {
  createEngine,
  displayValue,
  formattedValue,
  exportWorkbook,
  loadLocalWorkbook,
  parseWorkbook,
  saveLocalWorkbook,
  type LoadedWorkbook,
  type WorkbookCellStyle,
  type WorkbookData,
  type WorkbookSheet,
} from '../planning/numericWorkbook';
import '../styles/numeric-workbench.css';

const MAX_RENDER_ROWS = 500;
const MAX_RENDER_COLS = 30;

function columnLabel(index: number): string {
  let value = index + 1;
  let label = '';
  while (value > 0) {
    const mod = (value - 1) % 26;
    label = String.fromCharCode(65 + mod) + label;
    value = Math.floor((value - 1) / 26);
  }
  return label;
}

function cellCss(style: WorkbookCellStyle | null | undefined, fillOverride?: string): React.CSSProperties | undefined {
  if (!style && !fillOverride) return undefined;
  const css: Record<string, string | number> = {};
  if (!style) { css.backgroundColor = fillOverride as string; return css as React.CSSProperties; }
  if (style.fontFamily) css.fontFamily = style.fontFamily;
  if (style.fontSize) css.fontSize = Math.max(8, Math.min(28, style.fontSize)) + 'px';
  if (style.bold) css.fontWeight = 600;
  if (style.italic) css.fontStyle = 'italic';
  if (style.underline) css.textDecoration = 'underline';
  if (style.color) css.color = style.color;
  const fill = fillOverride || style.fill;
  if (fill) css.backgroundColor = fill;
  if (style.align) css.textAlign = style.align;
  if (style.vertical) css.verticalAlign = style.vertical;
  if (style.wrap) css.whiteSpace = 'pre-wrap';
  const border = style.borders;
  const borderMap: Record<string, string> = { thin: '1px', hair: '1px', dotted: '1px', dashed: '1px', medium: '2px', thick: '3px', double: '3px' };
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    const value = border?.[side];
    if (value) {
      css['border' + side[0].toUpperCase() + side.slice(1)] = (borderMap[value.style] || '1px') + ' ' + (value.style === 'double' ? 'double' : value.style) + ' ' + value.color;
    }
  }
  return css as React.CSSProperties;
}

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
}
function mixColor(from: string, to: string, ratio: number): string {
  const a = hexToRgb(from); const b = hexToRgb(to);
  return '#' + a.map((value, index) => Math.round(value + (b[index] - value) * ratio).toString(16).padStart(2, '0')).join('');
}
function colorScaleFill(sheet: WorkbookSheet, engine: HyperFormula | null, sheetIndex: number, row: number, col: number): string | undefined {
  const scale = sheet.colorScales?.find((item) => row >= item.s.r && row <= item.e.r && col >= item.s.c && col <= item.e.c);
  if (!scale || !engine) return undefined;
  const values: number[] = [];
  for (let r = scale.s.r; r <= scale.e.r; r += 1) {
    for (let c = scale.s.c; c <= scale.e.c; c += 1) {
      const value = Number(engine.getCellValue({ sheet: sheetIndex, row: r, col: c }));
      if (Number.isFinite(value)) values.push(value);
    }
  }
  const value = Number(engine.getCellValue({ sheet: sheetIndex, row, col }));
  if (!Number.isFinite(value) || values.length < 2) return undefined;
  const min = Math.min(...values); const max = Math.max(...values);
  if (max === min) return scale.colors[1];
  const ratio = (value - min) / (max - min);
  return ratio < 0.5 ? mixColor(scale.colors[0], scale.colors[1], ratio * 2) : mixColor(scale.colors[1], scale.colors[2], (ratio - 0.5) * 2);
}

function parseInput(value: string): string | number | boolean | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('=')) return trimmed;
  if (trimmed.toLowerCase() === 'true') return true;
  if (trimmed.toLowerCase() === 'false') return false;
  const number = Number(trimmed);
  return Number.isFinite(number) && trimmed !== '' ? number : value;
}

export function NumericWorkbench({ guest }: { guest: boolean }) {
  const navigate = useNavigate();
  const { user } = useApp();
  const inputRef = useRef<HTMLInputElement>(null);
  const engineRef = useRef<LoadedWorkbook['engine'] | null>(null);
  const [workbook, setWorkbook] = useState<WorkbookData | null>(null);
  const [baseline, setBaseline] = useState<WorkbookData | null>(null);
  const [activeSheet, setActiveSheet] = useState(0);
  const [revision, setRevision] = useState(0);
  const [chartColumn, setChartColumn] = useState(0);
  const [loading, setLoading] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const storageKey = user?.id && !guest ? `planning.numeric:${user.id}` : '';

  useEffect(() => {
    if (!storageKey) {
      setRestoring(false);
      return;
    }
    let cancelled = false;
    loadLocalWorkbook(storageKey).then((data) => {
      if (cancelled || !data) return;
      setBaseline(data);
      setWorkbook(data);
      engineRef.current?.destroy();
      engineRef.current = createEngine(data.sheets);
      setActiveSheet(0);
      setRevision((value) => value + 1);
    }).catch(() => {
      /* a missing local draft is not an error */
    }).finally(() => {
      if (!cancelled) setRestoring(false);
    });
    return () => { cancelled = true; };
  }, [storageKey]);

  useEffect(() => () => {
    engineRef.current?.destroy();
  }, []);

  const sheet: WorkbookSheet | null = workbook?.sheets[activeSheet] || null;
  const engine = engineRef.current;
  const columnCount = Math.min(Math.max(1, ...(sheet?.rows.map((row) => row.length) || [1]), sheet?.colWidths?.length || 0), MAX_RENDER_COLS);
  const mergeStarts = new Map<string, { rowSpan: number; colSpan: number }>();
  const mergedCells = new Set<string>();
  const validationMap = new Map<string, string[]>();
  for (const validation of sheet?.validations || []) validationMap.set(validation.r + ',' + validation.c, validation.values);
  for (const merge of sheet?.merges || []) {
    mergeStarts.set(merge.s.r + ',' + merge.s.c, { rowSpan: merge.e.r - merge.s.r + 1, colSpan: merge.e.c - merge.s.c + 1 });
    for (let r = merge.s.r; r <= merge.e.r; r += 1) {
      for (let c = merge.s.c; c <= merge.e.c; c += 1) {
        if (r !== merge.s.r || c !== merge.s.c) mergedCells.add(r + ',' + c);
      }
    }
  }

  const numericColumns = useMemo(() => {
    if (!sheet || !engine) return [] as number[];
    const columns: number[] = [];
    const width = Math.min(sheet.rows[0]?.length || 0, MAX_RENDER_COLS);
    for (let col = 0; col < width; col += 1) {
      let numeric = 0;
      for (let row = 1; row < Math.min(sheet.rows.length, 80); row += 1) {
        const value = Number(displayValue(engine, activeSheet, row, col).replace(/,/g, ''));
        if (Number.isFinite(value)) numeric += 1;
      }
      if (numeric >= 2) columns.push(col);
    }
    return columns;
  }, [sheet, engine, activeSheet, revision]);

  useEffect(() => {
    if (!numericColumns.length) return;
    if (!numericColumns.includes(chartColumn)) setChartColumn(numericColumns[numericColumns.length - 1]);
  }, [numericColumns, chartColumn]);

  async function loadFile(file: File | undefined) {
    if (!file) return;
    setLoading(true);
    setError('');
    try {
      const loaded = await parseWorkbook(file);
      engineRef.current?.destroy();
      engineRef.current = loaded.engine;
      const data: WorkbookData = { fileName: loaded.fileName, sheets: loaded.sheets, savedAt: loaded.savedAt };
      setBaseline(data);
      setWorkbook(data);
      setActiveSheet(0);
      setRevision((value) => value + 1);
      setChartColumn(0);
      if (storageKey) {
        await saveLocalWorkbook(storageKey, data);
        setSaved(true);
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '无法读取这个工作簿。');
    } finally {
      setLoading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  useEffect(() => {
    if (!workbook || !storageKey) return;
    const timer = window.setTimeout(() => {
      void saveLocalWorkbook(storageKey, workbook).then(() => {
        setSaved(true);
        window.setTimeout(() => setSaved(false), 1200);
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [workbook, storageKey]);

  function commitCell(row: number, col: number, value: string) {
    if (!sheet || !engineRef.current) return;
    try {
      const raw = parseInput(value);
      sheet.rows[row] ||= [];
      sheet.rows[row][col] = raw;
      engineRef.current.setCellContents({ sheet: activeSheet, row, col }, raw as string | number | boolean | null);
      setWorkbook(workbook ? { ...workbook, sheets: [...workbook.sheets] } : workbook);
      setRevision((value) => value + 1);
      setError('');
    } catch (cellError) {
      setError(cellError instanceof Error ? cellError.message : '这个单元格无法计算。');
    }
  }

  function resetScenario() {
    if (!baseline) return;
    engineRef.current?.destroy();
    engineRef.current = createEngine(baseline.sheets);
    setWorkbook(baseline);
    setActiveSheet(0);
    setRevision((value) => value + 1);
    setError('');
  }

  async function downloadScenario() {
    if (!workbook) return;
    try { await exportWorkbook(workbook); }
    catch (downloadError) { setError(downloadError instanceof Error ? downloadError.message : '导出失败'); }
  }

  function selectSheet(index: number) {
    setActiveSheet(index);
    setChartColumn(0);
  }

  return (
    <section className="numeric-workbench">
      <header className="numeric-head">
        <button type="button" className="numeric-back" onClick={() => navigate('/planning')}>
          <ArrowLeft size={14} /> 策划工作台
        </button>
        <div>
          <span className="eyebrow">NUMERIC / 数值实验台</span>
          <h1>{workbook ? workbook.fileName : '上传一个数值工作簿'}</h1>
          <p>
            原始工作簿只读。单元格修改会进入本地草稿，基准和草稿分开保存。
          </p>
        </div>
        <div className="numeric-head-actions">
          <span className="numeric-access">{guest ? '游客模式 · 不保存' : saved ? '本地草稿已保存' : '本地草稿'}</span>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx"
            hidden
            onChange={(event) => { void loadFile(event.target.files?.[0]); }}
          />
          <button type="button" className="btn btn-primary" onClick={() => inputRef.current?.click()} disabled={loading}>
            {loading ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}
            {workbook ? '换一个工作簿' : '上传 xlsx'}
          </button>
        </div>
      </header>

      {error ? <div className="numeric-error">{error}</div> : null}
      {restoring ? <div className="numeric-loading"><Loader2 size={16} className="spin" /> 正在恢复本地草稿…</div> : null}

      {!workbook && !restoring ? (
        <div className="numeric-empty">
          <FileSpreadsheet size={38} />
          <h2>先放入一个数值工作簿</h2>
          <p>支持 `.xlsx`，上限 30 MB / 12 万单元格。所有修改只保存在本地草稿。</p>
          <button type="button" className="btn btn-primary" onClick={() => inputRef.current?.click()}>
            <Upload size={14} /> 选择 xlsx
          </button>
        </div>
      ) : null}

      {workbook && sheet ? (
        <>
          <div className="numeric-toolbar">
            <div className="numeric-sheets" role="tablist">
              {workbook.sheets.map((item, index) => (
                <button
                  key={item.name}
                  type="button"
                  role="tab"
                  aria-selected={index === activeSheet}
                  className={index === activeSheet ? 'is-active' : ''}
                  onClick={() => selectSheet(index)}
                >
                  {item.displayName}
                </button>
              ))}
            </div>
            <div className="numeric-toolbar-actions">
              <button type="button" className="btn btn-ghost" onClick={resetScenario}>
                <RotateCcw size={13} /> 恢复基准
              </button>
              <button type="button" className="btn btn-ghost" onClick={downloadScenario}>
                <Download size={13} /> 下载修改版
              </button>
            </div>
          </div>

          <div className="numeric-body">
            <div className="numeric-grid-wrap">
              <table className="numeric-grid">
                <colgroup>
                  <col style={{ width: 38 }} />
                  {Array.from({ length: columnCount }, (_, col) => (
                    <col key={col} style={{ width: sheet.colWidths?.[col] || 96 }} />
                  ))}
                </colgroup>
                <thead>
                  <tr style={{ height: sheet.rowHeights?.[0] || 28 }}>
                    <th className="numeric-corner" />
                    {Array.from({ length: columnCount }, (_, col) => (
                      <th key={col}>{columnLabel(col)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sheet.rows.slice(0, MAX_RENDER_ROWS).map((row, rowIndex) => (
                    <tr key={rowIndex} style={{ height: sheet.rowHeights?.[rowIndex] || 28 }}>
                      <th className="numeric-row-number">{rowIndex + 1}</th>
                      {Array.from({ length: columnCount }, (_, col) => {
                        const key = rowIndex + ',' + col;
                        if (mergedCells.has(key)) return null;
                        const span = mergeStarts.get(key);
                        const raw = row[col];
                        const style = sheet.styles?.[rowIndex]?.[col];
                        const shown = engine ? formattedValue(engine, activeSheet, rowIndex, col, style?.numFmt) : '';
                        const validation = validationMap.get(key);
                        const listId = validation ? `numeric-list-${rowIndex}-${col}` : undefined;
                        return (
                          <td key={col} rowSpan={span?.rowSpan} colSpan={span?.colSpan} style={cellCss(style, colorScaleFill(sheet, engine, activeSheet, rowIndex, col))}>
                            <input
                              list={listId}
                              key={`${activeSheet}:${rowIndex}:${col}:${revision}`}
                              className="numeric-cell-input"
                              defaultValue={shown}
                              style={cellCss(style)}
                              title={shown !== String(raw ?? '') ? `原始内容：${String(raw ?? '')}` : undefined}
                              onFocus={(event) => {
                                if (typeof raw === 'string' && raw.startsWith('=')) {
                                  event.currentTarget.value = raw;
                                  event.currentTarget.select();
                                }
                              }}
                              onBlur={(event) => {
                                const cancelled = event.currentTarget.dataset.cancel === '1';
                                delete event.currentTarget.dataset.cancel;
                                if (cancelled) return;
                                if (event.currentTarget.value !== String(raw ?? '')) {
                                  commitCell(rowIndex, col, event.currentTarget.value);
                                }
                              }}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') event.currentTarget.blur();
                                if (event.key === 'Escape') {
                                  event.currentTarget.dataset.cancel = '1';
                                  event.currentTarget.value = shown;
                                  event.currentTarget.blur();
                                }
                              }}
                            />
                            {validation ? <datalist id={listId}>{validation.map((value) => <option key={value} value={value} />)}</datalist> : null}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              {sheet.rows.length > MAX_RENDER_ROWS ? (
                <div className="numeric-more">当前只渲染前 {MAX_RENDER_ROWS} 行，后续接服务端分块。</div>
              ) : null}
            </div>

            <aside className="numeric-side">
              <div className="numeric-side-head">
                <span><BarChart3 size={14} /> 趋势观察</span>
                <em>{sheet.displayName}</em>
              </div>
              {numericColumns.length ? (
                <>
                  <select value={chartColumn} onChange={(event) => setChartColumn(Number(event.target.value))}>
                    {numericColumns.map((col) => (
                      <option key={col} value={col}>{columnLabel(col)} 列</option>
                    ))}
                  </select>
                  <TrendChart sheet={sheet} engine={engine} sheetIndex={activeSheet} column={chartColumn} />
                </>
              ) : <p className="numeric-side-empty">这一页还没有连续数值列。</p>}
              <div className="numeric-side-note">
                改参数后，工作表会即时重算；右侧曲线只用于观察趋势。下载按钮会导出当前草稿。
              </div>
            </aside>
          </div>
        </>
      ) : null}
    </section>
  );
}

function TrendChart({
  sheet,
  engine,
  sheetIndex,
  column,
}: {
  sheet: WorkbookSheet;
  engine: LoadedWorkbook['engine'] | null;
  sheetIndex: number;
  column: number;
}) {
  const width = 420;
  const height = 180;
  const padding = 18;
  const values: number[] = [];
  if (engine) {
    for (let row = 0; row < Math.min(sheet.rows.length, 120); row += 1) {
      const value = Number(displayValue(engine, sheetIndex, row, column).replace(/,/g, ''));
      if (Number.isFinite(value)) values.push(value);
    }
  }
  if (values.length < 2) return <p className="numeric-side-empty">这一列的数据不足。</p>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((value, index) => {
    const x = padding + (index / (values.length - 1)) * (width - padding * 2);
    const y = height - padding - ((value - min) / span) * (height - padding * 2);
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(' ');
  return (
    <div className="numeric-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="数值趋势图">
        <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} />
        <line x1={padding} y1={padding} x2={padding} y2={height - padding} />
        <polyline points={points} />
      </svg>
      <div className="numeric-chart-range">
        <span>最小 {Number(min.toFixed(4))}</span>
        <span>最大 {Number(max.toFixed(4))}</span>
      </div>
    </div>
  );
}
