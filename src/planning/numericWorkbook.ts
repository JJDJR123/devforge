import * as XLSX from 'xlsx';
import { HyperFormula, type CellValue } from 'hyperformula';

export type RawCell = string | number | boolean | null;
export type CellBorderSide = { style: string; color: string } | null;
export type WorkbookCellStyle = {
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string;
  fill?: string;
  align?: 'left' | 'center' | 'right' | 'justify';
  vertical?: 'top' | 'middle' | 'bottom';
  wrap?: boolean;
  numFmt?: string;
  borders?: {
    top?: CellBorderSide;
    right?: CellBorderSide;
    bottom?: CellBorderSide;
    left?: CellBorderSide;
  };
};
export type WorkbookMerge = { s: { r: number; c: number }; e: { r: number; c: number } };
export type WorkbookValidation = { r: number; c: number; values: string[] };
export type WorkbookColorScale = { s: { r: number; c: number }; e: { r: number; c: number }; colors: [string, string, string]; mid: number };
export type WorkbookSheet = {
  name: string;
  displayName: string;
  rows: RawCell[][];
  styles?: (WorkbookCellStyle | null)[][];
  merges?: WorkbookMerge[];
  colWidths?: number[];
  rowHeights?: number[];
  freeze?: { rows: number; cols: number };
  validations?: WorkbookValidation[];
  colorScales?: WorkbookColorScale[];
};
export type WorkbookData = {
  fileName: string;
  sheets: WorkbookSheet[];
  savedAt: string;
};
export type LoadedWorkbook = WorkbookData & {
  hash: string;
  engine: HyperFormula;
};

const MAX_FILE_BYTES = 30 * 1024 * 1024;
const MAX_CELLS = 120_000;

function safeSheetName(name: string, used: Set<string>, index: number): string {
  let base = name.replace(/[\\/?*[\]:]/g, '_').trim() || `Sheet${index + 1}`;
  if (base.length > 31) base = base.slice(0, 31);
  let next = base;
  let suffix = 2;
  while (used.has(next.toLowerCase())) {
    next = `${base.slice(0, 28)}_${suffix}`;
    suffix += 1;
  }
  used.add(next.toLowerCase());
  return next;
}

function cellValue(cell: XLSX.CellObject | undefined): RawCell {
  if (!cell) return null;
  if (cell.f) return `=${cell.f}`;
  if (cell.v === undefined || cell.v === null) return null;
  if (cell.v instanceof Date) return cell.v.toISOString();
  if (typeof cell.v === 'number' || typeof cell.v === 'string' || typeof cell.v === 'boolean') return cell.v;
  return String(cell.v);
}

export function createEngine(sheets: WorkbookSheet[]): HyperFormula {
  const data: Record<string, RawCell[][]> = {};
  for (const sheet of sheets) data[sheet.name] = sheet.rows;
  return HyperFormula.buildFromSheets(data, { licenseKey: 'gpl-v3' });
}

export async function hashFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function argbColor(value: { argb?: string; rgb?: string; theme?: number; indexed?: number } | undefined): string | undefined {
  if (!value) return undefined;
  const raw = value.argb || value.rgb;
  if (!raw || typeof raw !== 'string') return undefined;
  const hex = raw.length === 8 ? raw.slice(2) : raw;
  return /^[0-9a-f]{6}$/i.test(hex) ? '#' + hex : undefined;
}

function borderSide(side: { style?: string; color?: { argb?: string; rgb?: string; theme?: number; indexed?: number } } | undefined): CellBorderSide {
  if (!side?.style) return null;
  return { style: side.style, color: argbColor(side.color) || '#c9bda9' };
}

function parseExcelStyle(cell: any): WorkbookCellStyle | null {
  const style = cell?.style;
  if (!style) return null;
  const result: WorkbookCellStyle = {};
  const font = style.font || {};
  if (font.name) result.fontFamily = font.name;
  if (typeof font.size === 'number') result.fontSize = font.size;
  if (font.bold) result.bold = true;
  if (font.italic) result.italic = true;
  if (font.underline) result.underline = true;
  const color = argbColor(font.color);
  if (color) result.color = color;
  if (style.fill?.type === 'pattern' && style.fill.pattern === 'solid') {
    const fill = argbColor(style.fill.fgColor) || argbColor(style.fill.bgColor);
    if (fill) result.fill = fill;
  }
  const alignment = style.alignment || {};
  if (['left', 'center', 'right', 'justify'].includes(alignment.horizontal)) result.align = alignment.horizontal;
  if (['top', 'middle', 'bottom'].includes(alignment.vertical)) result.vertical = alignment.vertical;
  if (alignment.wrapText) result.wrap = true;
  if (cell.numFmt) result.numFmt = cell.numFmt;
  const borders = style.border || {};
  const top = borderSide(borders.top);
  const right = borderSide(borders.right);
  const bottom = borderSide(borders.bottom);
  const left = borderSide(borders.left);
  if (top || right || bottom || left) result.borders = { top, right, bottom, left };
  return Object.keys(result).length ? result : null;
}

function parseExcelLayout(worksheet: any, range: XLSX.Range) {
  const styles: (WorkbookCellStyle | null)[][] = [];
  for (let r = range.s.r; r <= range.e.r; r += 1) {
    const row: (WorkbookCellStyle | null)[] = [];
    for (let c = range.s.c; c <= range.e.c; c += 1) row.push(parseExcelStyle(worksheet.getCell(r + 1, c + 1)));
    styles.push(row);
  }
  const merges: WorkbookMerge[] = (worksheet.model?.merges || []).flatMap((merge: string) => {
    const match = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(merge);
    if (!match) return [];
    const start = XLSX.utils.decode_cell(match[1] + match[2]);
    const end = XLSX.utils.decode_cell(match[3] + match[4]);
    return [{ s: { r: start.r - range.s.r, c: start.c - range.s.c }, e: { r: end.r - range.s.r, c: end.c - range.s.c } }];
  });
  const colWidths = Array.from({ length: range.e.c - range.s.c + 1 }, (_, index) => {
    const width = worksheet.getColumn(range.s.c + index + 1)?.width;
    return typeof width === 'number' ? Math.max(40, Math.min(420, Math.round(width * 7.2 + 8))) : 96;
  });
  const rowHeights = Array.from({ length: range.e.r - range.s.r + 1 }, (_, index) => {
    const height = worksheet.getRow(range.s.r + index + 1)?.height;
    return typeof height === 'number' ? Math.max(20, Math.min(240, Math.round(height * 4 / 3))) : 28;
  });
  const validations: WorkbookValidation[] = [];
  const validationModel = worksheet.dataValidations?.model || {};
  for (const [address, rule] of Object.entries<any>(validationModel)) {
    if (rule?.type !== 'list' || !rule.formulae?.[0]) continue;
    const parsed = XLSX.utils.decode_cell(address);
    const formula = String(rule.formulae[0]).replace(/^"|"$/g, '');
    validations.push({ r: parsed.r - range.s.r, c: parsed.c - range.s.c, values: formula.split(',').map((value) => value.trim()).filter(Boolean) });
  }
  const colorScales: WorkbookColorScale[] = [];
  for (const formatting of worksheet.conditionalFormattings || []) {
    const rule = formatting.rules?.find((item: any) => item.type === 'colorScale');
    if (!rule?.color?.length) continue;
    const parts = String(formatting.ref).split(':');
    if (parts.length !== 2) continue;
    const start = XLSX.utils.decode_cell(parts[0]);
    const end = XLSX.utils.decode_cell(parts[1]);
    const colors = rule.color.slice(0, 3).map((color: any) => argbColor(color) || '#eeeeee') as [string, string, string];
    const mid = Number(rule.cfvo?.[1]?.value) || 50;
    colorScales.push({ s: { r: start.r - range.s.r, c: start.c - range.s.c }, e: { r: end.r - range.s.r, c: end.c - range.s.c }, colors, mid });
  }
  const view = worksheet.views?.find((item: any) => item.state === 'frozen');
  return {
    styles,
    merges,
    colWidths,
    rowHeights,
    freeze: { rows: Number(view?.ySplit) || 0, cols: Number(view?.xSplit) || 0 },
    validations,
    colorScales,
  };
}

export async function parseWorkbook(file: File): Promise<LoadedWorkbook> {
  if (file.size > MAX_FILE_BYTES) throw new Error('文件超过 30 MB，请先拆分后再上传。');
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellFormula: true, cellDates: false });
  const ExcelJS = (await import('exceljs')).default;
  const styledWorkbook = new ExcelJS.Workbook();
  await styledWorkbook.xlsx.load(buffer);
  const used = new Set<string>();
  const sheets: WorkbookSheet[] = [];
  let cellCount = 0;

  for (let index = 0; index < workbook.SheetNames.length; index += 1) {
    const displayName = workbook.SheetNames[index];
    const ws = workbook.Sheets[displayName];
    if (!ws || !ws['!ref']) {
      sheets.push({ name: safeSheetName(displayName, used, index), displayName, rows: [] });
      continue;
    }
    const range = XLSX.utils.decode_range(ws['!ref']);
    cellCount += (range.e.r - range.s.r + 1) * (range.e.c - range.s.c + 1);
    if (cellCount > MAX_CELLS) throw new Error('工作簿单元格超过 12 万，请先拆分后再上传。');
    const rows: RawCell[][] = [];
    for (let r = range.s.r; r <= range.e.r; r += 1) {
      const row: RawCell[] = [];
      for (let c = range.s.c; c <= range.e.c; c += 1) {
        row.push(cellValue(ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined));
      }
      rows.push(row);
    }
    const worksheet = styledWorkbook.getWorksheet(displayName);
    const layout = worksheet ? parseExcelLayout(worksheet, range) : undefined;
    if (worksheet) {
      for (let r = range.s.r; r <= range.e.r; r += 1) {
        for (let c = range.s.c; c <= range.e.c; c += 1) {
          const cell = worksheet.getCell(r + 1, c + 1);
          if (cell.formula) rows[r - range.s.r][c - range.s.c] = '=' + cell.formula;
          else if (rows[r - range.s.r][c - range.s.c] == null && cell.value != null && typeof cell.value !== 'object') {
            rows[r - range.s.r][c - range.s.c] = cell.value as RawCell;
          }
        }
      }
    }
    sheets.push({ name: safeSheetName(displayName, used, index), displayName, rows, ...layout });
  }

  const engine = createEngine(sheets);
  const hash = await hashFile(file);
  return { fileName: file.name, sheets, savedAt: new Date().toISOString(), hash, engine };
}

export function displayValue(engine: HyperFormula, sheetIndex: number, row: number, col: number): string {
  const value: CellValue = engine.getCellValue({ sheet: sheetIndex, row, col });
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    if ('value' in value && typeof value.value === 'string') return value.value;
    if ('type' in value) return `#${String(value.type)}`;
    return '';
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(6)));
  }
  return String(value);
}

export function formattedValue(engine: HyperFormula, sheetIndex: number, row: number, col: number, numFmt?: string): string {
  const value = engine.getCellValue({ sheet: sheetIndex, row, col });
  if (numFmt && typeof value === 'number' && Number.isFinite(value)) {
    try { return XLSX.SSF.format(numFmt, value); } catch { /* fall through */ }
  }
  return displayValue(engine, sheetIndex, row, col);
}

export async function exportWorkbook(data: WorkbookData): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  for (const sheet of data.sheets) {
    const worksheet = workbook.addWorksheet(sheet.displayName.slice(0, 31));
    const maxCols = Math.max(1, ...sheet.rows.map((row) => row.length), sheet.colWidths?.length || 0);
    for (let r = 0; r < sheet.rows.length; r += 1) {
      for (let c = 0; c < maxCols; c += 1) {
        const raw = sheet.rows[r]?.[c];
        if (raw == null) continue;
        const cell = worksheet.getCell(r + 1, c + 1);
        if (typeof raw === 'string' && raw.startsWith('=')) cell.value = { formula: raw.slice(1) };
        else cell.value = raw;
        const style = sheet.styles?.[r]?.[c];
        if (style) {
          if (style.fontFamily || style.fontSize || style.bold || style.italic || style.color) {
            cell.font = {
              name: style.fontFamily, size: style.fontSize, bold: style.bold, italic: style.italic,
              underline: style.underline, color: style.color ? { argb: 'FF' + style.color.slice(1) } : undefined,
            };
          }
          if (style.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + style.fill.slice(1) } };
          if (style.numFmt) cell.numFmt = style.numFmt;
          if (style.align || style.vertical || style.wrap) {
            cell.alignment = { horizontal: style.align, vertical: style.vertical, wrapText: style.wrap };
          }
          if (style.borders) {
            cell.border = {};
            for (const side of ['top', 'right', 'bottom', 'left'] as const) {
              const border = style.borders[side];
              if (border) cell.border[side] = { style: border.style as any, color: { argb: 'FF' + border.color.slice(1) } };
            }
          }
        }
      }
    }
    sheet.merges?.forEach((merge) => worksheet.mergeCells(merge.s.r + 1, merge.s.c + 1, merge.e.r + 1, merge.e.c + 1));
    sheet.colWidths?.forEach((width, index) => { worksheet.getColumn(index + 1).width = Math.max(4, width / 7.2); });
    sheet.rowHeights?.forEach((height, index) => { worksheet.getRow(index + 1).height = Math.max(12, height * 3 / 4); });
    if (sheet.freeze?.rows || sheet.freeze?.cols) {
      worksheet.views = [{ state: 'frozen', xSplit: sheet.freeze.cols, ySplit: sheet.freeze.rows }];
    }
  }
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = data.fileName.replace(/\.xlsx$/i, '') + '-scenario.xlsx';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const DB_NAME = 'devforge-planning';
const STORE = 'numeric-workbooks';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveLocalWorkbook(key: string, data: WorkbookData): Promise<void> {
  if (!key) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(data, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadLocalWorkbook(key: string): Promise<WorkbookData | null> {
  if (!key) return null;
  const db = await openDb();
  const data = await new Promise<WorkbookData | null>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).get(key);
    request.onsuccess = () => resolve((request.result as WorkbookData | undefined) || null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return data;
}
