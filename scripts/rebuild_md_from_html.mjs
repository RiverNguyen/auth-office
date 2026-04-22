/**
 * Tái tạo Markdown từ template HTML (mỗi fn-card: tiêu đề, meta, bảng, mermaid).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..', 'document_HDSD');
const htmlPath = path.join(root, '03_Danh_sach_chuc_nang_he_thong.html');
const outPath = path.join(root, '03_Danh_sach_chuc_nang_he_thong.md');

const html = fs.readFileSync(htmlPath, 'utf8');

function stripTags(s) {
  return s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&middot;/g, '·')
    .replace(/&mdash;/g, '—')
    .replace(/\s+\n/g, '\n')
    .trim();
}

function tableToMd(tbl) {
  const rows = [...tbl.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const lines = [];
  for (const [, inner] of rows) {
    const cells = [...inner.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) =>
      stripTags(m[1]).replace(/\|/g, '\\|').replace(/\n/g, ' ')
    );
    if (cells.length) lines.push('| ' + cells.join(' | ') + ' |');
  }
  if (lines.length < 2) return '';
  const sep = '| ' + lines[0].split('|').slice(1, -1).map(() => '---').join(' | ') + ' |';
  return [lines[0], sep, ...lines.slice(1)].join('\n');
}

const rawChunks = html.split(/(?=<div class="fn-card)/i);
/** @type {string[]} */
const parts = [];
parts.push(
  '# Danh sách chức năng hệ thống\n\n' +
    '> Nội dung tái tạo từ `03_Danh_sach_chuc_nang_he_thong.html` (khôi phục sau mất bản .md chi tiết).\n\n' +
    '---\n\n'
);

for (const chunk of rawChunks) {
  if (!chunk.startsWith('<div class="fn-card')) continue;
  const titleM = chunk.match(/<div class="fn-title[^"]*">\s*<strong>(CN-\d+)\.<\/strong>\s*([^<]+)/i);
  if (!titleM) continue;
  const cn = titleM[1];
  const name = titleM[2].replace(/\s*\(.*tiếp theo.*/i, '').trim();
  const isContinue = /fn-card--continue/.test(chunk) || /fn-title--continue/.test(chunk);

  if (!isContinue) {
    parts.push(`### ${cn}. ${name}\n\n`);
    const meta = chunk.match(/<div class="fn-meta">([\s\S]*?)<\/div>/i);
    if (meta) {
      for (const [, p] of meta[1].matchAll(/<p class="meta-p">([\s\S]*?)<\/p>/gi)) {
        const t = stripTags(p);
        if (t) parts.push(t + '\n\n');
      }
    }
    const tbl = chunk.match(/<table class="fn-sum-table"[\s\S]*?<\/table>/i);
    if (tbl) {
      const md = tableToMd(tbl[0]);
      if (md) parts.push(md + '\n\n');
    }
  } else {
    parts.push(`\n#### ${cn}. ${name} (tiếp theo — Luồng xử lý)\n\n`);
  }

  const mer = chunk.match(/<div class="mermaid"[^>]*>([\s\S]*?)<\/div>/i);
  if (mer) {
    parts.push('```mermaid\n' + mer[1].trim() + '\n```\n\n---\n\n');
  }
}

fs.writeFileSync(outPath, parts.join(''), 'utf8');
const nM = (parts.join('').match(/```mermaid/g) || []).length;
console.log('Đã ghi', outPath, '—', nM, 'khối mermaid.');
