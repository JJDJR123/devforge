import type { BlockRecord } from './types';

export type TypographyChange = {
  id: string;
  blockId: string;
  beforeType: string;
  afterType: string;
  beforeText: string;
  afterText: string;
  reason: string;
  confidence: number;
  selectedByDefault: boolean;
  nextBlock: BlockRecord;
};

export type TypographySkipStats = {
  images: number;
  code: number;
  tables: number;
  media: number;
};

export type TypographyAnalysis = {
  changes: TypographyChange[];
  skipped: TypographySkipStats;
  textBlocks: number;
};

export type TypographyOptions = {
  spaceToComma: boolean;
};

const SKIP_TYPES = new Set(['image', 'video', 'audio', 'file', 'codeBlock', 'table']);
const CODE_TYPES = new Set(['codeBlock']);
const IMAGE_TYPES = new Set(['image']);
const TABLE_TYPES = new Set(['table']);

function plainInline(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((node) => {
    if (!node || typeof node !== 'object') return '';
    const item = node as Record<string, unknown>;
    if (typeof item.text === 'string') return item.text;
    if (Array.isArray(item.content)) return plainInline(item.content);
    return '';
  }).join('');
}

function blockText(block: BlockRecord): string {
  return plainInline(block.content).replace(/\u200b/g, '').trim();
}

function cloneBlock(block: BlockRecord): BlockRecord {
  return JSON.parse(JSON.stringify(block)) as BlockRecord;
}

function transformInline(content: unknown, transform: (text: string, index: number) => string, counter = { index: 0 }): unknown {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return content;
  return content.map((node) => {
    if (!node || typeof node !== 'object') return node;
    const item = node as Record<string, unknown>;
    if (item.type === 'text' && typeof item.text === 'string') {
      const styles = item.styles && typeof item.styles === 'object' ? item.styles as Record<string, unknown> : {};
      if (styles.code) return node;
      const index = counter.index;
      counter.index += 1;
      return { ...item, text: transform(item.text, index) };
    }
    if (Array.isArray(item.content)) {
      return { ...item, content: transformInline(item.content, transform, counter) };
    }
    return node;
  });
}

function spaceToChineseComma(text: string): string {
  return text.replace(/([\u4e00-\u9fff])[ \t]+(?=[\u4e00-\u9fff])/g, '$1，');
}

function hasSentencePunctuation(text: string): boolean {
  return /[。！？!?；;…]/.test(text);
}

function endsLikeHeading(text: string): boolean {
  return !/[。！？!?；;，,、：:]$/.test(text);
}

function headingLevelForMarker(level: number): number {
  return level <= 2 ? 2 : 3;
}

function looksLikeHeading(text: string): { level: number; confidence: number; reason: string } | null {
  const value = text.trim();
  if (value.length < 2 || value.length > 32) return null;
  if (/^(https?:|www\.)/i.test(value)) return null;
  if (/^[-*+]\s|^\d+[.)]\s|^\[\s?\]/.test(value)) return null;
  if (!endsLikeHeading(value)) return null;
  if (hasSentencePunctuation(value)) return null;
  if (/[，,；;]/.test(value)) return null;
  if (value.split(/\s+/).length > 8) return null;

  const chineseNumbered = /^(第[一二三四五六七八九十百千]+[章节部分篇]|[一二三四五六七八九十百]+[、.．])\s*/.test(value);
  if (chineseNumbered) {
    return { level: 2, confidence: 0.94, reason: '中文章节编号' };
  }
  const nestedNumber = /^\d+\.\d+(?:\.\d+)?[、.．\s]/.test(value);
  if (nestedNumber) {
    return { level: 3, confidence: 0.86, reason: '多级编号' };
  }
  const topNumber = /^\d+[、.．]\s+/.test(value);
  if (topNumber) {
    return { level: 2, confidence: 0.72, reason: '数字编号' };
  }
  return { level: 2, confidence: 0.58, reason: '短行且没有句末标点' };
}

/**
 * Analyze only text blocks at the top level. Images, tables, media and code
 * blocks are counted but never copied or modified.
 */
export function analyzeTypography(blocks: BlockRecord[], options: TypographyOptions): TypographyAnalysis {
  const skipped: TypographySkipStats = { images: 0, code: 0, tables: 0, media: 0 };
  const changes: TypographyChange[] = [];
  let textBlocks = 0;

  blocks.forEach((block, index) => {
    if (SKIP_TYPES.has(block.type)) {
      if (IMAGE_TYPES.has(block.type)) skipped.images += 1;
      else if (TABLE_TYPES.has(block.type)) skipped.tables += 1;
      else if (CODE_TYPES.has(block.type)) skipped.code += 1;
      else skipped.media += 1;
      return;
    }
    if (block.type !== 'paragraph') return;

    const beforeText = blockText(block);
    if (!beforeText) return;
    textBlocks += 1;

    let nextBlock = cloneBlock(block);
    let afterText = beforeText;
    let afterType = block.type;
    let reason = '';
    let confidence = 0;
    let kind: 'heading' | 'text' = 'text';

    const markdown = beforeText.match(/^(#{1,6})\s+(.+)$/s);
    if (markdown) {
      afterType = 'heading';
      afterText = markdown[2].trim();
      reason = '发现 Markdown 标题标记';
      confidence = 0.99;
      kind = 'heading';
      nextBlock = cloneBlock(block);
      nextBlock.type = 'heading';
      nextBlock.props = { ...nextBlock.props, level: headingLevelForMarker(markdown[1].length) };
      let stripped = false;
      nextBlock.content = transformInline(nextBlock.content, (text) => {
        if (stripped) return text;
        const replaced = text.replace(/^(\s*)(#{1,6})\s+/, '$1');
        if (replaced !== text) stripped = true;
        return replaced;
      });
    } else {
      const heading = looksLikeHeading(beforeText);
      const converted = options.spaceToComma ? spaceToChineseComma(beforeText) : beforeText;
      // Explicit numbered headings win over the space-as-comma habit.
      if (heading && heading.confidence >= 0.8) {
        afterType = 'heading';
        reason = heading.reason;
        confidence = heading.confidence;
        kind = 'heading';
        nextBlock = cloneBlock(block);
        nextBlock.type = 'heading';
        nextBlock.props = { ...nextBlock.props, level: heading.level };
      } else if (converted !== beforeText) {
        afterText = converted;
        reason = '中文之间的空格按逗号处理';
        confidence = 0.84;
        kind = 'text';
        nextBlock = cloneBlock(block);
        nextBlock.content = transformInline(nextBlock.content, (text) => spaceToChineseComma(text));
      } else if (heading) {
        afterType = 'heading';
        reason = heading.reason;
        confidence = heading.confidence;
        kind = 'heading';
        nextBlock = cloneBlock(block);
        nextBlock.type = 'heading';
        nextBlock.props = { ...nextBlock.props, level: heading.level };
      }
    }

    if (afterType === block.type && afterText === beforeText) return;
    changes.push({
      id: block.id,
      blockId: block.id,
      beforeType: block.type,
      afterType,
      beforeText,
      afterText,
      reason,
      confidence,
      selectedByDefault: confidence >= 0.8,
      nextBlock,
    });
    // Keep the index for future rules that need surrounding blocks.
    void index;
  });

  return { changes, skipped, textBlocks };
}

export function applyTypographyChanges(blocks: BlockRecord[], changes: TypographyChange[], selected: Set<string>): BlockRecord[] {
  const byId = new Map(changes.map((change) => [change.blockId, change]));
  return blocks.map((block) => {
    const change = byId.get(block.id);
    return change && selected.has(change.blockId) ? change.nextBlock : block;
  });
}

export function typographyLabel(type: string, props?: Record<string, unknown>): string {
  if (type === 'heading') return `H${Number(props?.level) || 2} 标题`;
  if (type === 'paragraph') return '正文段落';
  if (type === 'quote') return '引用';
  return '文本块';
}
