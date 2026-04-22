/**
 * Trong các khối ```mermaid```:
 * - Nút dạng [CN-xx] hoặc [CN-xx: mô tả] → bổ sung tên chức năng + " — kết thúc minh họa luồng"
 * - Mọi tham chiếu CN-xx còn lại → "CN-xx · <tên>" (không lặp nếu đã có " · ")
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mdPath = path.join(__dirname, '..', 'document_HDSD', '03_Danh_sach_chuc_nang_he_thong.md');

const END = ' — kết thúc minh họa luồng';

function buildCnTitleMap(text) {
  const map = new Map();
  for (const m of text.matchAll(/^### (CN-\d+)\.\s+(.+)$/gm)) {
    map.set(m[1], m[2].trim());
  }
  return map;
}

function expandMermaidBody(body, cnMap) {
  let b = body;

  b = b.replace(/\[CN-(\d+):\s*([^\]]+)\]/g, (full, num, rest) => {
    const id = `CN-${num.padStart(2, '0')}`;
    const title = cnMap.get(id);
    if (!title) return full;
    return `[${id} · ${title}: ${rest.trim()}${END}]`;
  });

  b = b.replace(/\[CN-(\d+)\]/g, (full, num) => {
    const id = `CN-${num.padStart(2, '0')}`;
    const title = cnMap.get(id);
    if (!title) return full;
    return `[${id} · ${title}${END}]`;
  });

  b = b.replace(/\b(CN-\d+)\b(?! ·)/g, (id) => {
    const title = cnMap.get(id);
    return title ? `${id} · ${title}` : id;
  });

  return b;
}

let text = fs.readFileSync(mdPath, 'utf8');
const cnMap = buildCnTitleMap(text);
let n = 0;
text = text.replace(/```mermaid\s*\n([\s\S]*?)```/g, (_, body) => {
  n++;
  return '```mermaid\n' + expandMermaidBody(body, cnMap) + '```';
});

fs.writeFileSync(mdPath, text, 'utf8');
console.log('Đã mở rộng tham chiếu CN trong', n, 'khối mermaid (map', cnMap.size, 'chức năng).');
