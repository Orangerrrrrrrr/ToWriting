import path from 'node:path';
import mammoth from 'mammoth';
import { extractTitleFromMarkdown, normalizePlainTextToMarkdown } from '@towriting/core';

export interface ImportedDraft {
  title: string;
  markdown: string;
  warnings: string[];
}

export async function importDraftFromFile(filename: string, buffer: Buffer): Promise<ImportedDraft> {
  const ext = path.extname(filename).toLowerCase();
  const baseName = path.basename(filename, ext) || '导入稿件';
  const warnings: string[] = [];

  if (ext === '.md' || ext === '.markdown' || ext === '.txt') {
    const raw = buffer.toString('utf8');
    const markdown = ext === '.txt' ? normalizePlainTextToMarkdown(raw) : raw.replace(/\r\n/g, '\n');
    return {
      title: extractTitleFromMarkdown(markdown, baseName),
      markdown,
      warnings,
    };
  }

  if (ext === '.docx') {
    const result = await mammoth.extractRawText({ buffer });
    const raw = (result.value || '').trim();
    if (result.messages?.length) {
      warnings.push(...result.messages.slice(0, 3).map((m) => m.message));
    }
    const markdown = normalizePlainTextToMarkdown(raw);
    return {
      title: extractTitleFromMarkdown(markdown, baseName),
      markdown,
      warnings,
    };
  }

  throw new Error(`暂不支持导入 ${ext || '未知'} 格式，一期支持 .md / .txt / .docx`);
}
