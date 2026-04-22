/**
 * Trong các khối ```mermaid```: thêm \\n trước "— kết thúc minh họa luồng"
 * và gói dòng dài trong [...] / ([...]) bằng cách chèn \\n sau " · " gần giữa nhãn.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mdPath = path.join(__dirname, '..', 'document_HDSD', '03_Danh_sach_chuc_nang_he_thong.md');

/** Xuống dòng trong nhãn Mermaid: trong file phải là hai ký tự \\ và n (không phải newline thật). */
const BR = '\\n';

function wrapBracketLabel(inner, maxChunk = 38) {
  if (inner.includes('\n')) return inner;
  if (inner.includes(BR)) return inner;
  if (inner.length <= maxChunk * 2) return inner;
  const parts = inner.split(' · ');
  if (parts.length < 2) return inner;
  const out = [];
  let buf = parts[0];
  for (let i = 1; i < parts.length; i++) {
    const add = ' · ' + parts[i];
    if ((buf + add).length > maxChunk * 1.35 && buf.length > 18) {
      out.push(buf);
      buf = parts[i];
    } else {
      buf += ' · ' + parts[i];
    }
  }
  out.push(buf);
  return out.join(BR);
}

function processLine(line) {
  let s = line.replace(/ — kết thúc minh họa luồng/g, `${BR}— kết thúc minh họa luồng`);
  s = s.replace(/\\n— kết thúc minh họa luồng\\n— kết thúc/g, `${BR}— kết thúc`);

  const replRound = (m, inner) => {
    const w = wrapBracketLabel(inner);
    return w === inner ? m : `([${w}])`;
  };
  s = s.replace(/\(\[([^\]\n]+)\]\)/g, (m, inner) => {
    if (inner.length < 72) return m;
    return replRound(m, inner);
  });

  s = s.replace(/\[([^\]\n]{80,})\]/g, (m, inner) => {
    if (inner.includes('\n')) return m;
    const w = wrapBracketLabel(inner);
    return w === inner ? m : `[${w}]`;
  });

  return s;
}

let text = fs.readFileSync(mdPath, 'utf8');
let n = 0;
text = text.replace(/```mermaid\s*\n([\s\S]*?)```/g, (_, body) => {
  n++;
  const lines = body.split('\n');
  const out = lines.map((ln) => processLine(ln));
  return '```mermaid\n' + out.join('\n') + '```';
});

fs.writeFileSync(mdPath, text, 'utf8');
console.log('Đã xử lý', n, 'khối mermaid (xuống dòng nhãn dài).');
