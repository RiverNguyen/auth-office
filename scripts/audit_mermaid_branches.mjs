/**
 * Rà flowchart: node có incoming, không có outgoing,
 * và không được coi là nút kết thúc (stadium ([), hoặc mục tiêu --> Z([...]) ).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mdPath = path.join(__dirname, '..', 'document_HDSD', '03_Danh_sach_chuc_nang_he_thong.md');
const text = fs.readFileSync(mdPath, 'utf8');
const lines = text.split(/\r?\n/);

const blocks = [];
let buf = [];
let inM = false;
let startLine = 0;
for (let i = 0; i < lines.length; i++) {
  const t = lines[i].trim();
  if (t === '```mermaid') {
    inM = true;
    buf = [];
    startLine = i + 1;
    continue;
  }
  if (inM && t === '```') {
    blocks.push({ startLine, body: buf.join('\n') });
    inM = false;
    continue;
  }
  if (inM) buf.push(lines[i]);
}

const ID = '([A-Za-z][A-Za-z0-9_]*)';

function analyzeBlock(body) {
  const issues = [];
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
  for (const id of all) {
    if ((outgoing.get(id) || 0) > 0) continue;
    if (!incoming.get(id)) continue;
    if (terminal.has(id)) continue;
    issues.push(
      `"${id}" có cạnh vào, không có cạnh ra, không phải dạng kết thúc ([...]) — nên nối tới nút kết thúc hoặc quay lại bước trước`
    );
  }
  return issues;
}

let nIss = 0;
for (const { startLine, body } of blocks) {
  const iss = analyzeBlock(body);
  if (iss.length) {
    console.log(`\n~dòng ${startLine} (${iss.length}):`);
    iss.forEach((x) => console.log(' ', x));
    nIss += iss.length;
  }
}
console.log(`\nTổng ${blocks.length} khối, ${nIss} nhánh cần xem lại.`);
