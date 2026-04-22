import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const mdPath = path.join(root, 'document_HDSD', '02_Tai_lieu_nghiep_vu.md');

function laneFromId(id) {
  const c = String(id || '').charAt(0).toLowerCase();
  if (c === 'u') return 'U';
  if (c === 'w') return 'W';
  if (c === 'd') return 'D';
  return 'P';
}

function actorName(k) {
  if (k === 'U') return 'Người dùng';
  if (k === 'W') return 'Web';
  if (k === 'D') return 'CSDL (DB)';
  return 'API';
}

function nodeLabelFromLine(line) {
  const t = String(line).trim();
  const m = t.match(/^([uwpd]_\w+)\s*(.+)$/i);
  if (!m) return null;
  const id = m[1];
  const rest = m[2].trim();
  let raw = '';
  if (rest.startsWith('(("') && rest.endsWith('"))')) raw = rest.slice(3, -3);
  else if (rest.startsWith('["') && rest.endsWith('"]')) raw = rest.slice(2, -2);
  else if (rest.startsWith('{"') && rest.endsWith('"}')) raw = rest.slice(2, -2);
  else return null;
  return { id, label: raw };
}

function edgePartsFromLine(line) {
  const t = String(line).trim();
  if (!/-->/.test(t)) return [];
  if (/^(class|classDef|style|subgraph|direction|end|linkStyle)\b/i.test(t)) return [];
  const segs = t.split(/\s*-->\s*/);
  if (segs.length < 2) return [];
  const out = [];
  let cur = segs[0].trim();
  for (let i = 1; i < segs.length; i++) {
    const right = segs[i].trim();
    const lm = right.match(/^\|\"([^\"]*)\"\|\s*([uwpd]_\w+)\s*$/i);
    if (lm) {
      out.push({ from: cur, to: lm[2], label: lm[1] });
      cur = lm[2];
      continue;
    }
    const rm = right.match(/^([uwpd]_\w+)\s*$/i);
    if (!rm) break;
    out.push({ from: cur, to: rm[1], label: '' });
    cur = rm[1];
  }
  return out.filter((e) => /^[uwpd]_\w+$/i.test(e.from) && /^[uwpd]_\w+$/i.test(e.to));
}

function toSequence(inner) {
  const lines = inner.split(/\r?\n/);
  if (!lines.some((l) => /\b(flowchart|graph)\b/i.test(l))) return null;

  const nodeMap = new Map();
  const edges = [];
  for (const line of lines) {
    const n = nodeLabelFromLine(line);
    if (n) {
      nodeMap.set(n.id, n.label.replace(/^(Người dùng|Web|API|CSDL(?: \(DB\))?)\s*[·:]\s*/i, '').trim());
      continue;
    }
    edges.push(...edgePartsFromLine(line));
  }
  if (!edges.length) return null;

  const seq = [];
  seq.push('sequenceDiagram');
  seq.push('  autonumber');
  seq.push('  participant U as Người dùng');
  seq.push('  participant W as Web');
  seq.push('  participant P as API');
  seq.push('  participant D as CSDL (DB)');

  for (const e of edges) {
    const fromLane = laneFromId(e.from);
    const toLane = laneFromId(e.to);
    const from = fromLane;
    const to = toLane;
    const text = (e.label || nodeMap.get(e.to) || 'Tiếp tục xử lý').replace(/\|/g, '/');
    seq.push(`  ${from}->>${to}: ${text}`);
  }

  return seq.join('\n');
}

const md = fs.readFileSync(mdPath, 'utf8');
const out = md.replace(/```mermaid\n([\s\S]*?)```/gi, (full, inner) => {
  const seq = toSequence(inner.trimEnd());
  return seq ? `\`\`\`mermaid\n${seq}\n\`\`\`` : full;
});

fs.writeFileSync(mdPath, out, 'utf8');
console.log('Converted flowchart to sequence in', path.relative(root, mdPath));
