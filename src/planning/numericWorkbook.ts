import * as XLSX from 'xlsx';
import { HyperFormula, type CellValue } from 'hyperformula';

export type RawCell = string | number | boolean | null;
export type WorkbookSheet = {
  name: string;
  displayName: string;
  rows: RawCell[][];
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

export async function parseWorkbook(file: File): Promise<LoadedWorkbook> {
  if (file.size > MAX_FILE_BYTES) throw new Error('文件超过 30 MB，请先拆分后再上传。');
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellFormula: true, cellDates: false });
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
    sheets.push({ name: safeSheetName(displayName, used, index), displayName, rows });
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

export function exportWorkbook(data: WorkbookData): void {
  const workbook = XLSX.utils.book_new();
  for (const sheet of data.sheets) {
    const ws = XLSX.utils.aoa_to_sheet(sheet.rows);
    XLSX.utils.book_append_sheet(workbook, ws, sheet.displayName.slice(0, 31));
  }
  XLSX.writeFile(workbook, data.fileName.replace(/\.xlsx$/i, '') + '-scenario.xlsx');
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
