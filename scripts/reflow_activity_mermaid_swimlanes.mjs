/**
 * Chuẩn hóa activity Mermaid trong 02_Tai_lieu_nghiep_vu.md:
 * - flowchart TB, 3 swimlane dọc (pool BPMN/UML), nút bắt đầu/kết thúc, task bo trò
 * - Nhận cả flowchart LR/TB cũ (cùng subgraph U/W/P)
 *
 * Chạy: node scripts/reflow_activity_mermaid_swimlanes.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { buildSwimlaneMermaid, extractNodeLabel, extractApiLabelsFromDiagram } from './activity_swimlane_utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const mdPath = path.join(root, 'document_HDSD', '02_Tai_lieu_nghiep_vu.md');

/** Bỏ %%{init:...}%% ở đầu (Mermaid cho phép) để nhận diện flowchart */
function stripLeadingMermaidInit(s) {
  return s.replace(/^%%\{init:[\s\S]*?\}%%\s*/m, '').trim();
}

function parseOurSwimlane(code) {
  const working = stripLeadingMermaidInit(code.trim());
  if (!/^flowchart\s+(TB|LR)\b/i.test(working)) return null;
  if (!/subgraph\s+U\[/i.test(working) || !/subgraph\s+W\[/i.test(working) || !/subgraph\s+P\[/i.test(working))
    return null;

  const webRaw = extractNodeLabel(working, 'w1');
  if (webRaw == null) return null;
  const pLabels = extractApiLabelsFromDiagram(working);
  if (!pLabels.length) return null;
  const apiBlob = pLabels.join('\n');

  return { webRaw, apiBlob };
}

function transformMermaidFences(md) {
  const fenceRe = /```mermaid\s*([\s\S]*?)```/gi;
  let n = 0;
  const out = md.replace(fenceRe, (full, inner) => {
    const parsed = parseOurSwimlane(inner);
    if (!parsed) return full;
    n++;
    const body = buildSwimlaneMermaid(parsed.webRaw.replace(/\n/g, ' '), parsed.apiBlob);
    return '```mermaid\n' + body + '\n```';
  });
  return { out, n };
}

const md = fs.readFileSync(mdPath, 'utf8');
const { out, n } = transformMermaidFences(md);
fs.writeFileSync(mdPath, out, 'utf8');
console.log('Reflowed mermaid blocks:', n, path.relative(root, mdPath));
