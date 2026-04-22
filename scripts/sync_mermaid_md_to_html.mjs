/**
 * Đồng bộ nội dung Mermaid từ 03_Danh_sach_chuc_nang_he_thong.md
 * sang 03_Danh_sach_chuc_nang_he_thong.html (cùng thứ tự, 81 khối).
 * Cập nhật data-lines / data-dir theo nội dung mới.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..', 'document_HDSD');
const mdPath = path.join(root, '03_Danh_sach_chuc_nang_he_thong.md');
const htmlPath = path.join(root, '03_Danh_sach_chuc_nang_he_thong.html');

function extractMdMermaidBodies(md) {
  const out = [];
  const re = /```mermaid\s*\n([\s\S]*?)```/g;
  let m;
  while ((m = re.exec(md))) {
    out.push(m[1].replace(/\s+$/, ''));
  }
  return out;
}

function flowDir(firstLine) {
  const t = firstLine.trim();
  if (/^flowchart\s+LR\b/i.test(t)) return 'LR';
  if (/^flowchart\s+TD\b/i.test(t)) return 'TD';
  return 'TD';
}

function lineCount(body) {
  return body.split(/\r?\n/).length;
}

const md = fs.readFileSync(mdPath, 'utf8');
const bodies = extractMdMermaidBodies(md);
if (bodies.length !== 81) {
  console.error('Số khối mermaid trong MD:', bodies.length, '(kỳ vọng 81)');
  process.exit(1);
}

let html = fs.readFileSync(htmlPath, 'utf8');
let i = 0;
html = html.replace(
  /<div class="mermaid" data-lines="[^"]*" data-dir="[^"]*">([\s\S]*?)<\/div>/g,
  (full, _oldInner) => {
    if (i >= bodies.length) {
      console.error('HTML có nhiều khối mermaid hơn MD');
      process.exit(1);
    }
    const body = bodies[i];
    const first = body.split(/\r?\n/)[0] || '';
    const dir = flowDir(first);
    const lines = String(lineCount(body));
    i++;
    return `<div class="mermaid" data-lines="${lines}" data-dir="${dir}">${body}</div>`;
  }
);

if (i !== bodies.length) {
  console.error('Đã thay', i, 'khối; MD có', bodies.length);
  process.exit(1);
}

fs.writeFileSync(htmlPath, html, 'utf8');
console.log('Đã đồng bộ', i, 'khối mermaid từ MD → HTML.');
