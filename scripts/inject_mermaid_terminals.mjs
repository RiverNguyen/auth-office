/**
 * Bổ sung nút kết thúc dạng stadium và nối mọi node có vào nhưng không có ra
 * (theo cùng heuristic với audit_mermaid_branches.mjs).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mdPath = path.join(__dirname, '..', 'document_HDSD', '03_Danh_sach_chuc_nang_he_thong.md');

const ID = '([A-Za-z][A-Za-z0-9_]*)';

function findOrphanIds(body) {
  const outgoing = new Map();
  const incoming = new Map();
  const terminal = new Set();
  const blines = body.split(/\r?\n/);

  for (const raw of blines) {
    const line = raw.trim();
    if (!line || line.startsWith('%%')) continue;
    for (const m of line.matchAll(new RegExp(`-->\\s*${ID}\\s*\\(\\[`, 'g'))) {
      terminal.add(m[1]);
    }
    const soloSt = new RegExp(`^${ID}\\s*\\(\\[[^\\]]*\\]\\)\\s*$`).exec(line);
    if (soloSt) terminal.add(soloSt[1]);
  }

  for (const raw of blines) {
    const line = raw.trim();
    if (!line || line.startsWith('%%')) continue;
    const reSimple = new RegExp(`^${ID}\\s*-->\\s*${ID}(?:\\s|\\[|\\(|\\{|$)`);
    const reLabeled = new RegExp(
      `^${ID}\\s*--[^->\\n][^\\n]*?-->\\s*${ID}(?:\\s|\\[|\\(|\\{|$)`
    );
    let m = reSimple.exec(line);
    if (m) {
      outgoing.set(m[1], (outgoing.get(m[1]) || 0) + 1);
      incoming.set(m[2], (incoming.get(m[2]) || 0) + 1);
      continue;
    }
    m = reLabeled.exec(line);
    if (m) {
      outgoing.set(m[1], (outgoing.get(m[1]) || 0) + 1);
      incoming.set(m[2], (incoming.get(m[2]) || 0) + 1);
    }
  }

  const all = new Set([...outgoing.keys(), ...incoming.keys()]);
  const orphans = [];
  for (const id of all) {
    if ((outgoing.get(id) || 0) > 0) continue;
    if (!incoming.get(id)) continue;
    if (terminal.has(id)) continue;
    orphans.push(id);
  }
  return orphans.sort();
}

let text = fs.readFileSync(mdPath, 'utf8');
let patched = 0;
text = text.replace(/```mermaid\s*\n([\s\S]*?)```/g, (full, body) => {
  const ids = findOrphanIds(body);
  if (ids.length === 0) return full;
  patched++;
  const endId = `EndFlow_${Math.random().toString(36).slice(2, 10)}`;
  const indent = '    ';
  const extra = [
    `${indent}${endId}([Kết thúc luồng])`,
    ...ids.map((id) => `${indent}${id} --> ${endId}`),
  ].join('\n');
  const trimmed = body.replace(/\s+$/, '');
  return '```mermaid\n' + trimmed + '\n' + extra + '\n```';
});

fs.writeFileSync(mdPath, text, 'utf8');
console.log('Đã chèn nút kết thúc cho', patched, 'khối mermaid.');
