/**
 * Nút dạng Id[CN-xx · … — kết thúc minh họa luồng] là điểm kết thúc minh họa:
 * đổi thành stadium Id([…]) và bỏ cạnh Id --> EndFlow_* (tránh lặp với nút Kết thúc luồng).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mdPath = path.join(__dirname, '..', 'document_HDSD', '03_Danh_sach_chuc_nang_he_thong.md');

function processBlock(body) {
  let b = body.replace(
    /\b(\w+)\[(CN-\d+ ·[^\]\n]+— kết thúc minh họa luồng)\]/g,
    '$1([$2])'
  );

  const lines = b.split('\n');
  const filtered = [];
  for (const line of lines) {
    const m = line.match(/^\s*(\w+)\s*-->\s*EndFlow_\w+\s*$/);
    if (m) {
      const id = m[1];
      if (new RegExp(`\\b${id}\\(\\[CN-`).test(b)) continue;
    }
    filtered.push(line);
  }
  b = filtered.join('\n');

  const endIds = [...b.matchAll(/^\s*(EndFlow_\w+)\(\[Kết thúc luồng\]\)\s*$/gm)].map((m) => m[1]);
  for (const eid of endIds) {
    if (!new RegExp(`\\b\\w+\\s*-->\\s*${eid}\\b`, 'm').test(b)) {
      b = b.replace(new RegExp(`^\\s*${eid}\\(\\[Kết thúc luồng\\]\\)\\s*$`, 'm'), '');
    }
  }

  return b.replace(/\n{3,}/g, '\n\n');
}

let text = fs.readFileSync(mdPath, 'utf8');
let n = 0;
text = text.replace(/```mermaid\s*\n([\s\S]*?)```/g, (_, body) => {
  n++;
  return '```mermaid\n' + processBlock(body) + '```';
});

fs.writeFileSync(mdPath, text, 'utf8');
console.log('Đã chuẩn hóa', n, 'khối mermaid (delegation → stadium, bỏ EndFlow thừa).');
