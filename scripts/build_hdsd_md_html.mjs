/**
 * Sinh HTML đồng bộ mẫu 03 từ Markdown (BRD / SRS):
 * — Bìa + CSS + script Mermaid lấy từ 03
 * — Mục lục dạng bảng .toc-table / .toc-section / .toc-fn (có thể nhiều trang)
 * — Nội dung chia .doc-page theo h2; riêng mục D (chi tiết UC BRD) chia thêm theo nhóm h3
 * — Ảnh Markdown: src tương đối resolve theo thư mục file .md → đường dẫn tương đối tới file .html
 * — body.md-bridge-doc: mỗi trang nội dung đúng 297mm (screen+print), không tràn; Mermaid co theo .content-area (mdBridgeFitMermaid).
 * — Tách chunk: flowchart TD/TB ngắn cũng có thể sang trang riêng; ## dài / nhiều h3 / nhiều bảng → tách thêm; không gộp chunk có Mermaid.
 *
 * Chạy từ thư mục gốc repo: node scripts/build_hdsd_md_html.mjs
 */
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { marked } from 'marked';
import GithubSlugger from 'github-slugger';
import { parseSwimlanePoolMermaid } from './hdsd_swimlane_pool_html.mjs';

let currentSlugger = new GithubSlugger();
marked.use({
  gfm: true,
  renderer: {
    heading({ tokens, depth }) {
      const plain = plainFromTokens(tokens);
      const id = currentSlugger.slug(plain);
      const inner = this.parser.parseInline(tokens);
      return `<h${depth} id="${id}">${inner}</h${depth}>\n`;
    },
  },
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

const TOC_ROWS_PER_PAGE = 34;
const H3_PER_PAGE_IN_D_SECTION = 4;

/** Gộp chunk chữ ngắn với chunk trước (không vượt ngưỡng). */
const MERGE_MIN_CHARS = 2200;
const MERGE_MAX_COMBINED = 52000;
/** Sequence / flow lớn → trang .doc-page chỉ sơ đồ (PDF một tờ A4). */
const SEQ_OWN_PAGE_LINES = 20;
/** Flowchart LR/RL: ít dòng nhưng rộng — ngưỡng dòng cao hơn. */
/** LR rộng (swimlane) — tách sớm để sơ đồ không dồn chung trang với bảng dài */
const FLOW_LR_OWN_PAGE_LINES = 14;
/** Flowchart TD/TB/BT: vài dòng đã rất cao → tách sớm. */
const FLOW_VERT_OWN_PAGE_LINES = 12;
const FLOW_OTHER_OWN_PAGE_LINES = 34;
/** BPMN.js (NavigatedViewer) — phiên bản CDN cố định cho SRS phụ lục */
const BPMN_JS_CDN = 'https://unpkg.com/bpmn-js@17.11.1';
let inlineBpmnSeq = 0;
/** Tách theo h3 / bảng khi một mục ## quá “đầy”. */
const CHUNK_HEAVY_CHARS = 14000;
const CHUNK_HEAVY_H3 = 2;
const CHUNK_MEDIUM_CHARS = 7600;
const CHUNK_DENSE_H3 = 5;
const TABLE_SPLIT_CHARS = 11000;
// Split long data tables by body rows to avoid vertical overflow.
const TABLE_MAX_ROWS_PER_CHUNK = 11;
const GENERIC_SPLIT_MAX_CHARS = 4300;
/** Cuối chunk: nhiều h3 + ít chữ sau h3 cuối → đẩy sang chunk kế (tránh cắt như Word orphan). */
const ORPHAN_TAIL_MAX_CHARS = 3600;
const ORPHAN_MIN_BODY_AFTER_LAST_H3 = 520;

/** Chỉ `03_huong_dan_su_dung`: rule gộp/tách chunk + đo underfill lead có ảnh — không áp dụng 01/02. */
let activeChunkProfile = null;
/** Số dòng `<tr>` tối đa mỗi chunk bảng khi build — có thể ghi đè theo `cfg.tableMaxRowsPerChunk` (SRS thường cần cao hơn 11). */
let buildTableMaxRows = TABLE_MAX_ROWS_PER_CHUNK;

function escHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escAttr(s) {
  return escHtml(s).replace(/'/g, '&#39;');
}

function plainFromTokens(tokens) {
  if (!tokens || !tokens.length) return '';
  let out = '';
  for (const t of tokens) {
    if (t.type === 'text') out += t.text || t.raw || '';
    else if (t.type === 'codespan') out += t.text || '';
    else if (t.tokens) out += plainFromTokens(t.tokens);
    else if (t.text) out += t.text;
  }
  return out;
}

/** LR/RL/TB/TD từ dòng đầu (flowchart/graph/…); dùng cho rule co giãn sơ đồ theo khổ A4. */
function mermaidDataDirFromSource(txt) {
  const head = (txt || '')
    .trim()
    .split(/\n/)
    .slice(0, 6)
    .join('\n');
  if (/\b(flowchart|graph)\s+LR\b/i.test(head)) return 'LR';
  if (/\b(flowchart|graph)\s+RL\b/i.test(head)) return 'RL';
  if (/\b(flowchart|graph)\s+TB\b/i.test(head)) return 'TB';
  if (/\b(flowchart|graph)\s+BT\b/i.test(head)) return 'BT';
  if (/\b(flowchart|graph)\s+TD\b/i.test(head)) return 'TD';
  if (/\bsequenceDiagram\b/i.test(head)) return 'TD';
  if (/\b(classDiagram|stateDiagram|erDiagram|journey|gantt|pie)\b/i.test(head)) return 'TD';
  return 'TD';
}

function mermaidKindFromSource(txt) {
  const t = (txt || '').trim();
  if (/^\s*sequenceDiagram\b/im.test(t)) return 'sequence';
  if (/^\s*(flowchart|graph)\b/im.test(t)) return 'flow';
  return 'other';
}

function estimateMermaidComplexity(txt, kind) {
  const src = String(txt || '');
  const nonEmptyLines = src
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const labelChars = nonEmptyLines.reduce((sum, line) => sum + line.replace(/\s+/g, ' ').trim().length, 0);
  if (kind === 'sequence') {
    const actors = new Set();
    let messages = 0;
    let branches = 0;
    for (const line of nonEmptyLines) {
      const participant = line.match(/^(participant|actor)\s+([^\s]+)/i);
      if (participant) actors.add(participant[2]);
      const msg = line.match(/^([A-Za-z0-9_]+)\s*(-{1,2}>{1,2}|-{1,2}x|-->>|->>|->|-->|==>>|==>)\s*([A-Za-z0-9_]+)/);
      if (msg) {
        actors.add(msg[1]);
        actors.add(msg[3]);
        messages += 1;
      }
      if (/^(alt|opt|loop|par|critical|break|rect)\b/i.test(line)) branches += 1;
    }
    const actorCount = actors.size || Math.max(2, Math.min(8, Math.ceil(nonEmptyLines.length / 8)));
    const score = actorCount * 1.2 + messages * 0.35 + branches * 0.9 + labelChars * 0.015;
    const scaleFloor = score >= 26 ? 0.74 : score >= 19 ? 0.66 : 0.58;
    const widthFloor = score >= 26 ? 0.72 : score >= 19 ? 0.64 : 0.56;
    return {
      actors: actorCount,
      messages,
      branches,
      labelChars,
      complexityScore: Number(score.toFixed(2)),
      scaleFloor: Number(scaleFloor.toFixed(2)),
      widthFloor: Number(widthFloor.toFixed(2)),
      highComplexity: score >= 19 ? '1' : '0',
    };
  }

  let branches = 0;
  let nodeCount = 0;
  let edgeCount = 0;
  for (const line of nonEmptyLines) {
    if (/\b(yes|no|true|false)\b/i.test(line) || /\{.*\}/.test(line)) branches += 1;
    if (/-->|---|==>|-.->/.test(line)) edgeCount += 1;
    if (/\[[^\]]+\]|\([^)]+\)|\{[^}]+\}|>[^\]]+\]|"[^"]+"/.test(line)) nodeCount += 1;
  }
  const score = nodeCount * 0.45 + edgeCount * 0.35 + branches * 0.9 + labelChars * 0.012;
  const scaleFloor = score >= 18 ? 0.72 : score >= 12 ? 0.64 : 0.56;
  const widthFloor = score >= 18 ? 0.66 : score >= 12 ? 0.6 : 0.54;
  return {
    actors: 0,
    messages: edgeCount,
    branches,
    labelChars,
    complexityScore: Number(score.toFixed(2)),
    scaleFloor: Number(scaleFloor.toFixed(2)),
    widthFloor: Number(widthFloor.toFixed(2)),
    highComplexity: score >= 18 ? '1' : '0',
  };
}

function wrapBpmnLabel(text, max = 28) {
  const words = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > max && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3).join('&#10;');
}

function buildInlineSwimBpmnXml(webLabel, apiSteps, idx) {
  const pX = 24;
  const pY = 24;
  const laneY = 54;
  const laneW = 220;
  const taskW = 172;
  const taskH = 92;
  const step = 118;
  const ux = pX + 16 + Math.floor((laneW - taskW) / 2);
  const wx = ux + laneW;
  const ax = wx + laneW;
  const startX = ux + Math.floor((taskW - 40) / 2);
  const endX = ax + Math.floor((taskW - 40) / 2);
  const u0Y = 190;
  const u1Y = u0Y + step;
  const w1Y = u1Y;
  const p1Y = w1Y + step;
  const apiYs = apiSteps.map((_, i) => p1Y + i * step);
  const endY = apiYs[apiYs.length - 1] + step;
  const poolH = endY + 120 - pY;
  const laneH = poolH - (laneY - pY) - 18;
  const dX = ax + laneW;

  const defId = `Defs_Inline_${idx}`;
  const procId = `Process_Inline_${idx}`;
  const collabId = `Collab_Inline_${idx}`;
  const partId = `Part_Inline_${idx}`;
  const laneU = `Lane_U_${idx}`;
  const laneWId = `Lane_W_${idx}`;
  const laneP = `Lane_P_${idx}`;

  const flowNodesApi = apiSteps.map((_, i) => `Task_P_${idx}_${i + 1}`);
  const apiTaskModel = apiSteps
    .map((s, i) => `    <task id="${flowNodesApi[i]}" name="${wrapBpmnLabel(`${i + 4}. ${s}`)}" />`)
    .join('\n');
  const apiTaskShape = apiSteps
    .map((_, i) => {
      const y = apiYs[i];
      return `      <bpmndi:BPMNShape id="Shape_${flowNodesApi[i]}" bpmnElement="${flowNodesApi[i]}">
        <dc:Bounds x="${ax}" y="${y}" width="${taskW}" height="${taskH}" />
      </bpmndi:BPMNShape>`;
    })
    .join('\n');
  const apiFlowModel = apiSteps
    .map((_, i) => {
      if (i === apiSteps.length - 1) return `    <sequenceFlow id="Flow_PEnd_${idx}" sourceRef="${flowNodesApi[i]}" targetRef="End_${idx}" />`;
      return `    <sequenceFlow id="Flow_P_${idx}_${i + 1}" sourceRef="${flowNodesApi[i]}" targetRef="${flowNodesApi[i + 1]}" />`;
    })
    .join('\n');
  const apiFlowEdge = apiSteps
    .map((_, i) => {
      if (i === apiSteps.length - 1) {
        const y0 = apiYs[i] + taskH;
        return `      <bpmndi:BPMNEdge id="Edge_Flow_PEnd_${idx}" bpmnElement="Flow_PEnd_${idx}">
        <di:waypoint x="${endX + 20}" y="${y0}" />
        <di:waypoint x="${endX + 20}" y="${endY}" />
      </bpmndi:BPMNEdge>`;
      }
      const y0 = apiYs[i] + taskH;
      const y1 = apiYs[i + 1];
      return `      <bpmndi:BPMNEdge id="Edge_Flow_P_${idx}_${i + 1}" bpmnElement="Flow_P_${idx}_${i + 1}">
        <di:waypoint x="${ax + Math.floor(taskW / 2)}" y="${y0}" />
        <di:waypoint x="${ax + Math.floor(taskW / 2)}" y="${y1}" />
      </bpmndi:BPMNEdge>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
  xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
  xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
  xmlns:di="http://www.omg.org/spec/DD/20100524/DI"
  id="${defId}" targetNamespace="http://unicom.bateco.eoffice/inline-bpmn">
  <collaboration id="${collabId}">
    <participant id="${partId}" name="Luồng nghiệp vụ" processRef="${procId}" />
  </collaboration>
  <process id="${procId}" isExecutable="false">
    <laneSet id="LaneSet_${idx}">
      <lane id="${laneU}" name="Người dùng">
        <flowNodeRef>Start_${idx}</flowNodeRef>
        <flowNodeRef>Task_U0_${idx}</flowNodeRef>
        <flowNodeRef>Task_U1_${idx}</flowNodeRef>
      </lane>
      <lane id="${laneWId}" name="Web (client)">
        <flowNodeRef>Task_W1_${idx}</flowNodeRef>
      </lane>
      <lane id="${laneP}" name="API (server)">
        ${flowNodesApi.map((id) => `<flowNodeRef>${id}</flowNodeRef>`).join('\n        ')}
        <flowNodeRef>End_${idx}</flowNodeRef>
      </lane>
    </laneSet>
    <startEvent id="Start_${idx}" />
    <userTask id="Task_U0_${idx}" name="1. Thao tác trên giao diện&#10;theo use case" />
    <userTask id="Task_U1_${idx}" name="2. Xác nhận và gửi yêu cầu" />
    <serviceTask id="Task_W1_${idx}" name="${wrapBpmnLabel(`3. ${webLabel}`)}" />
${apiTaskModel}
    <endEvent id="End_${idx}" />
    <sequenceFlow id="Flow_01_${idx}" sourceRef="Start_${idx}" targetRef="Task_U0_${idx}" />
    <sequenceFlow id="Flow_02_${idx}" sourceRef="Task_U0_${idx}" targetRef="Task_U1_${idx}" />
    <sequenceFlow id="Flow_03_${idx}" sourceRef="Task_U1_${idx}" targetRef="Task_W1_${idx}" />
    <sequenceFlow id="Flow_04_${idx}" sourceRef="Task_W1_${idx}" targetRef="${flowNodesApi[0]}" />
${apiFlowModel}
  </process>
  <bpmndi:BPMNDiagram id="Diagram_${idx}">
    <bpmndi:BPMNPlane id="Plane_${idx}" bpmnElement="${collabId}">
      <bpmndi:BPMNShape id="Shape_${partId}" bpmnElement="${partId}" isHorizontal="false">
        <dc:Bounds x="${pX}" y="${pY}" width="${dX - pX}" height="${poolH}" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Shape_${laneU}" bpmnElement="${laneU}" isHorizontal="false">
        <dc:Bounds x="${pX + 16}" y="${laneY}" width="${laneW}" height="${laneH}" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Shape_${laneWId}" bpmnElement="${laneWId}" isHorizontal="false">
        <dc:Bounds x="${pX + 16 + laneW}" y="${laneY}" width="${laneW}" height="${laneH}" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Shape_${laneP}" bpmnElement="${laneP}" isHorizontal="false">
        <dc:Bounds x="${pX + 16 + laneW * 2}" y="${laneY}" width="${laneW}" height="${laneH}" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Shape_Start_${idx}" bpmnElement="Start_${idx}">
        <dc:Bounds x="${startX}" y="${u0Y - 66}" width="40" height="40" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Shape_Task_U0_${idx}" bpmnElement="Task_U0_${idx}">
        <dc:Bounds x="${ux}" y="${u0Y}" width="${taskW}" height="${taskH}" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Shape_Task_U1_${idx}" bpmnElement="Task_U1_${idx}">
        <dc:Bounds x="${ux}" y="${u1Y}" width="${taskW}" height="${taskH}" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Shape_Task_W1_${idx}" bpmnElement="Task_W1_${idx}">
        <dc:Bounds x="${wx}" y="${w1Y}" width="${taskW}" height="${taskH}" />
      </bpmndi:BPMNShape>
${apiTaskShape}
      <bpmndi:BPMNShape id="Shape_End_${idx}" bpmnElement="End_${idx}">
        <dc:Bounds x="${endX}" y="${endY}" width="40" height="40" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNEdge id="Edge_Flow_01_${idx}" bpmnElement="Flow_01_${idx}">
        <di:waypoint x="${startX + 20}" y="${u0Y - 26}" />
        <di:waypoint x="${startX + 20}" y="${u0Y}" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Edge_Flow_02_${idx}" bpmnElement="Flow_02_${idx}">
        <di:waypoint x="${ux + Math.floor(taskW / 2)}" y="${u0Y + taskH}" />
        <di:waypoint x="${ux + Math.floor(taskW / 2)}" y="${u1Y}" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Edge_Flow_03_${idx}" bpmnElement="Flow_03_${idx}">
        <di:waypoint x="${ux + taskW}" y="${u1Y + Math.floor(taskH / 2)}" />
        <di:waypoint x="${wx}" y="${w1Y + Math.floor(taskH / 2)}" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Edge_Flow_04_${idx}" bpmnElement="Flow_04_${idx}">
        <di:waypoint x="${wx + taskW}" y="${w1Y + Math.floor(taskH / 2)}" />
        <di:waypoint x="${ax}" y="${apiYs[0] + Math.floor(taskH / 2)}" />
      </bpmndi:BPMNEdge>
${apiFlowEdge}
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</definitions>`;
}

function mermaidFromCodeBlocks(html) {
  return html.replace(/<pre><code class="language-mermaid">([\s\S]*?)<\/code><\/pre>/gi, (_, inner) => {
    const txt = inner
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
    const swim = parseSwimlanePoolMermaid(txt);
    if (swim) inlineBpmnSeq += 1;
    const lines = Math.max(1, txt.split('\n').length);
    const dir = mermaidDataDirFromSource(txt);
    const kind = mermaidKindFromSource(txt);
    const metrics = estimateMermaidComplexity(txt, kind);
    return `<div class="mermaid" data-lines="${lines}" data-dir="${dir}" data-kind="${kind}" data-actors="${metrics.actors}" data-messages="${metrics.messages}" data-branches="${metrics.branches}" data-label-chars="${metrics.labelChars}" data-complexity-score="${metrics.complexityScore}" data-scale-floor="${metrics.scaleFloor}" data-width-floor="${metrics.widthFloor}" data-high-complexity="${metrics.highComplexity}">${txt.trim()}</div>`;
  });
}

/** Gỡ khối "## Mục lục" … "---" trước mục nội dung đầu tiên; trả về phần thân mục lục để parse bảng. */
function extractTocBlock(md) {
  const re = /\r?\n## Mục lục\r?\n([\s\S]*?)\r?\n---\r?\n(?=\r?\n*## )/;
  const m = md.match(re);
  if (!m) return { mdBody: md, tocBody: null };
  const tocBody = m[1];
  const mdBody = md.replace(re, '\n');
  return { mdBody, tocBody };
}

/** Parse dòng mục lục BRD/SRS: **§** hoặc `- link` / `  - link` */
function parseTocRows(tocBody) {
  if (!tocBody) return [];
  const rows = [];
  for (const rawLine of tocBody.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (!line.trim()) continue;
    const sec = line.match(/^\*\*\[(.+?)\]\((#[^)]+)\)\*\*\s*$/);
    if (sec) {
      rows.push({ kind: 'section', text: sec[1], anchor: sec[2].slice(1) });
      continue;
    }
    const lead = line.match(/^(\s*)- \[(.+?)\]\((#[^)]+)\)\s*$/);
    if (lead) {
      rows.push({
        kind: 'item',
        text: lead[2],
        anchor: lead[3].slice(1),
        depth: Math.floor(lead[1].length / 2),
      });
    }
  }
  return rows;
}

function tocRowHtml(row) {
  const cls =
    row.kind === 'section'
      ? 'toc-section toc-row'
      : `toc-fn toc-row${row.depth > 0 ? ` toc-depth-${row.depth}` : ''}`;
  const anchor = row.anchor;
  return `<tr class="${cls}" data-anchor="${escAttr(anchor)}">
      <td class="toc-dots"><a class="toc-link" href="#${escAttr(anchor)}">${escHtml(row.text)}</a></td>
      <td class="toc-pg">—</td>
    </tr>`;
}

function chunkArray(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function buildTocDocPages(cfg, tocRows, startPg) {
  if (!tocRows.length) return { html: '', nextPg: startPg };
  const rows = tocRows.map(tocRowHtml).join('');
  const content = `<div class="toc-title">Mục lục</div>\n      <table class="toc-table">${rows}</table>`;
  return { html: buildDocPage(cfg, startPg, content), nextPg: startPg + 1 };
}

/**
 * Trang A4 cuối SRS: viewer BPMN (XML nhúng base64 + thư viện CDN).
 * UTF-8: decode trong trình duyệt bằng TextDecoder.
 */
function buildBpmnAppendixHtmlPage(cfg, pgNum, bpmnXmlUtf8) {
  const b64 = Buffer.from(bpmnXmlUtf8, 'utf8').toString('base64');
  const inner = `<link rel="stylesheet" href="${BPMN_JS_CDN}/dist/assets/diagram-js.css" crossorigin="anonymous"/>
<link rel="stylesheet" href="${BPMN_JS_CDN}/dist/assets/bpmn-js.css" crossorigin="anonymous"/>
<link rel="stylesheet" href="${BPMN_JS_CDN}/dist/assets/bpmn-font/css/bpmn.css" crossorigin="anonymous"/>
<div class="eoffice-bpmn-appendix-outer" id="eoffice-bpmn-appendix-outer">
<div class="fn-body md-render eoffice-bpmn-appendix">
  <h2 id="phu-luc-bpmn-tao-don-vi">Phụ lục — BPMN 2.0 (mẫu)</h2>
  <div class="eoffice-bpmn-canvas-wrap" id="eoffice-bpmn-canvas-wrap">
    <div id="eoffice-bpmn-canvas" class="eoffice-bpmn-canvas" role="img" aria-label="Luồng tạo đơn vị tổ chức (BPMN)"></div>
  </div>
</div>
</div>
<script>
(function(){
  var root=document.getElementById('eoffice-bpmn-canvas');
  var wrap=document.getElementById('eoffice-bpmn-canvas-wrap');
  var outer=document.getElementById('eoffice-bpmn-appendix-outer');
  if(!root)return;
  var POOL_W=1000,POOL_H=1240;
  var b64='${b64}';
  function b64ToUtf8(s){
    var bin=atob(s);
    var u8=new Uint8Array(bin.length);
    for(var i=0;i<bin.length;i++)u8[i]=bin.charCodeAt(i)&255;
    return new TextDecoder('utf-8').decode(u8);
  }
  var xml=b64ToUtf8(b64);
  var src='${BPMN_JS_CDN}/dist/bpmn-viewer.production.min.js';
  var sc=document.createElement('script');
  sc.src=src;
  sc.crossOrigin='anonymous';
  sc.onload=function(){
    try{
      var Viewer=window.BpmnJS;
      if(!Viewer){root.textContent='Không tìm thấy BpmnJS sau khi tải script.';return;}
      var v=new Viewer({container:root});
      var fitT=null;
      function syncCanvasPixels(){
        if(!wrap)return;
        var r=wrap.getBoundingClientRect();
        var W=Math.max(0,Math.floor(r.width));
        var H=Math.max(0,Math.floor(r.height));
        if(W<64||H<64)return;
        var ar=POOL_W/POOL_H;
        var w,h;
        if(W/H>ar){h=H;w=Math.floor(h*ar);}
        else{w=W;h=Math.floor(w/ar);}
        root.style.width=w+'px';
        root.style.height=h+'px';
        root.style.maxWidth='none';
        root.style.maxHeight='none';
      }
      function fitToBox(){
        clearTimeout(fitT);
        fitT=setTimeout(function(){
          try{
            syncCanvasPixels();
            var canvas=v.get('canvas');
            if(!canvas||!root.clientWidth||!root.clientHeight)return;
            if(typeof canvas.resized==='function')canvas.resized();
            canvas.zoom('fit-viewport');
            try{
              root.querySelectorAll('.djs-label foreignObject').forEach(function(fo){
                fo.style.overflow='hidden';
                var d=fo.querySelector('div');
                if(d){
                  d.style.display='flex';
                  d.style.alignItems='center';
                  d.style.justifyContent='center';
                  d.style.textAlign='center';
                  d.style.width='100%';
                  d.style.maxWidth='100%';
                  d.style.height='100%';
                  d.style.maxHeight='100%';
                  d.style.boxSizing='border-box';
                  d.style.margin='0';
                  d.style.overflow='hidden';
                  d.style.overflowWrap='break-word';
                  d.style.wordWrap='break-word';
                  d.style.padding='8px 10px';
                  d.style.lineHeight='1.35';
                }
              });
            }catch(__){}
          }catch(_){}
        },16);
      }
      v.importXML(xml).then(function(){
        requestAnimationFrame(function(){
          requestAnimationFrame(function(){
            fitToBox();
            setTimeout(fitToBox,80);
            setTimeout(fitToBox,350);
          });
        });
        if(typeof ResizeObserver!=='undefined'){
          var ro=new ResizeObserver(function(){fitToBox();});
          ro.observe(root);
          if(wrap)ro.observe(wrap);
          if(outer)ro.observe(outer);
        }
        window.addEventListener('resize',fitToBox);
        window.addEventListener('load',function(){
          setTimeout(fitToBox,700);
          setTimeout(fitToBox,1600);
        });
        if(document.readyState==='complete'){setTimeout(fitToBox,700);setTimeout(fitToBox,1600);}
      }).catch(function(err){
        root.innerHTML='';
        root.textContent='Lỗi import BPMN: '+(err&&err.message?err.message:String(err));
      });
    }catch(e){
      root.textContent='Lỗi khởi tạo viewer: '+(e&&e.message?e.message:String(e));
    }
  };
  sc.onerror=function(){
    root.textContent='Không tải được bpmn-js (CDN). Kiểm tra mạng hoặc chặn script.';
  };
  document.head.appendChild(sc);
})();
</script>`;
  return buildDocPage(cfg, pgNum, inner, 'doc-page--bpmn-appendix');
}

function chunkHasMermaid(html) {
  return /<div class="mermaid\b/i.test(html);
}

function chunkPageExtraClass(html) {
  return chunkHasMermaid(html) ? 'doc-page--has-mermaid' : '';
}

function buildDocPage(cfg, pgNum, contentAreaInner, pageExtraClass = '') {
  const pageClass = ['doc-page', pageExtraClass].filter(Boolean).join(' ');
  return `<div class="${pageClass}" data-pg="${pgNum}">
    <div class="inner-brd-header"><div class="inner-brd-code">Mã tài liệu: <span>${escHtml(cfg.docCode)}</span></div><div class="inner-brd-right"><span class="inner-brd-ft-muted">${escHtml(cfg.headerMuted)}</span></div></div><div class="inner-brd-divider"></div>
    <div class="content-area">
      ${contentAreaInner}
    </div>
    <div class="inner-brd-footer"><div class="inner-brd-footer-l">UNICOM TECHNOLOGY SOLUTIONS CO., LTD</div><div class="inner-brd-footer-r"><span class="ft-page">Trang ${pgNum}</span></div></div>
  </div>`;
}

/** Chia HTML theo thẻ <h2 id="...">; khối D (BRD) quá dài thì chia theo <h3>. */
function splitBodyIntoPages(html) {
  const h2Re = /<h2\b[^>]*\bid="([^"]+)"[^>]*>/gi;
  const matches = [...html.matchAll(h2Re)];
  if (!matches.length) return [html];

  const segments = [];
  if (matches[0].index > 0) segments.push(html.slice(0, matches[0].index));

  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index;
    const end = i + 1 < matches.length ? matches[i + 1].index : html.length;
    let chunk = html.slice(start, end);
    const id = matches[i][1];
    if (shouldSplitDChunk(id, chunk)) segments.push(...splitChunkByH3(chunk, H3_PER_PAGE_IN_D_SECTION));
    else if (chunk.length > 42000) segments.push(...splitChunkByH3(chunk, 6));
    else segments.push(chunk);
  }

  return segments.filter((s) => s && s.trim());
}

/** Tách một khối HTML: mermaid rất lớng → trang riêng (chỉ sơ đồ), phần còn lại giữ nguyên luồng. */
function splitOversizedMermaidInHtml(html) {
  const re =
    /(<p><strong>Activity diagram[\s\S]*?<\/strong><\/p>\s*)?(<div class="mermaid"([^>]*)>[\s\S]*?<\/div>|<figure class="hdsd-swimlane-pool-figure"([^>]*)>[\s\S]*?<\/figure>|<div class="eoffice-inline-bpmn-figure"([^>]*)>[\s\S]*?<\/div>\s*<script>[\s\S]*?<\/script>)/gi;
  let last = 0;
  const out = [];
  let buf = '';
  let m;
  while ((m = re.exec(html)) !== null) {
    const preface = m[1] || '';
    const bodyBlock = m[2] || '';
    const merAttrs = m[3] || '';
    const figAttrs = m[4] || '';
    const inlineAttrs = m[5] || '';
    const block = preface + bodyBlock;
    const pre = html.slice(last, m.index);
    last = m.index + block.length;
    const attrs = merAttrs || figAttrs || inlineAttrs;
    const lineM = attrs.match(/data-lines="(\d+)"/);
    const lines = lineM ? parseInt(lineM[1], 10) : 1;
    const isSwimFigure =
      /<figure class="hdsd-swimlane-pool-figure"/i.test(bodyBlock) ||
      /<div class="eoffice-inline-bpmn-figure"/i.test(bodyBlock);
    const km = attrs.match(/data-kind="([^"]+)"/);
    const kind = km ? km[1] : isSwimFigure ? 'swim' : 'other';
    const dirM = attrs.match(/data-dir="([^"]+)"/);
    const dir = (dirM ? dirM[1] : 'TB').toUpperCase();
    const vert = dir === 'TD' || dir === 'TB' || dir === 'BT';
    let big = false;
    const scoreM = attrs.match(/data-complexity-score="([^"]+)"/);
    const complexityScore = scoreM ? parseFloat(scoreM[1]) || 0 : 0;
    const highComplexity = /data-high-complexity="1"/.test(attrs);
    if (isSwimFigure) big = true;
    // Customer-facing docs: always place sequence diagram on its own page
    // to avoid being clipped when a long table appears right before it.
    else if (kind === 'sequence') big = true;
    else if (kind === 'flow') {
      if (vert) big = lines >= FLOW_VERT_OWN_PAGE_LINES || complexityScore >= 18;
      else big = lines >= FLOW_LR_OWN_PAGE_LINES || complexityScore >= 16;
    } else big = lines >= FLOW_OTHER_OWN_PAGE_LINES || highComplexity;
    if (big) {
      const chunk = buf + pre;
      if (chunk.trim()) out.push(chunk);
      out.push(block);
      buf = '';
    } else {
      buf += pre + block;
    }
  }
  const tail = buf + html.slice(last);
  if (tail.trim()) out.push(tail);
  return out.length ? out : [html];
}

/** Chunk chỉ tiêu đề # (trước ## đầu tiên) → dồn lên đầu chunk kế để không bỏ trống cả trang. */
function mergeLeadTitleOnly(segments) {
  if (segments.length < 2) return segments;
  const first = segments[0].trim();
  if (first.length > 3200) return segments;
  const onlyH1 =
    /^<h1\b[^>]*>[\s\S]*?<\/h1>\s*$/i.test(first) ||
    /^<h1\b[^>]*>[\s\S]*?<\/h1>\s*<p>\s*<\/p>\s*$/i.test(first);
  if (!onlyH1) return segments;
  const rest = segments.slice(1);
  rest[0] = segments[0] + rest[0];
  return rest;
}

function isMermaidOnlyChunk(html) {
  return /^\s*<div class="mermaid\b/i.test(html.trim());
}

function chunkContainsMermaid(html) {
  return /<div class="mermaid\b/i.test(html);
}

/** Dùng khi gộp chunk: sơ đồ thường bị tách riêng (Mermaid / swimlane / BPMN inline). */
function chunkContainsIsolatedDiagram(html) {
  return (
    /<div class="mermaid\b/i.test(html) ||
    /<figure class="hdsd-swimlane-pool-figure"/i.test(html) ||
    /<div class="eoffice-inline-bpmn-figure"/i.test(html)
  );
}

/** Chunk ngắn dồn lên chunk trước (không gộp trang chỉ có mermaid lớn / không gộp nếu có Mermaid). */
function mergeUndersizedForward(segments) {
  const out = [];
  const compactScore = (html) => {
    const s = String(html || '');
    const textLen = s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().length;
    const rowCount = (s.match(/<tr\b/gi) || []).length;
    return textLen + rowCount * 42;
  };
  const isSmallTableChunk = (html) => {
    const s = String(html || '');
    const tableCount = (s.match(/<table\b/gi) || []).length;
    if (tableCount !== 1) return false;
    if (/<h[1-3]\b/i.test(s)) return false;
    return compactScore(s) < 1200;
  };
  const minMergeChars = activeChunkProfile === 'hdsd03' ? MERGE_MIN_CHARS : 1200;
  for (let i = 0; i < segments.length; i++) {
    const cur = segments[i];
    const prev = out.length ? out[out.length - 1] : '';
    const curIsSmallTable = isSmallTableChunk(cur);
    const prevHasMajorHeading = /<h[1-3]\b/i.test(prev);
    const curCompact = compactScore(cur);
    if (
      out.length &&
      (cur.length < minMergeChars || curCompact < 900 || curIsSmallTable) &&
      !isMermaidOnlyChunk(cur) &&
      !chunkContainsMermaid(cur) &&
      !chunkContainsMermaid(prev) &&
      prev.length + cur.length <= MERGE_MAX_COMBINED &&
      !(curIsSmallTable && prevHasMajorHeading)
    ) {
      out[out.length - 1] += cur;
    } else {
      out.push(cur);
    }
  }
  return out;
}

function refineBodyPageChunks(html) {
  let segs = splitBodyIntoPages(html);
  segs = segs.flatMap((ch) => splitOversizedMermaidInHtml(ch));
  segs = mergeLeadTitleOnly(segs);
  segs = mergeUndersizedForward(segs);
  segs = mergeSparseForward(segs);
  return segs;
}

function stripTagsForLen(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Độ dài HTML cho ngưỡng gộp chunk — data URL base64 làm `length` nổ tầm MB, không phản ánh “cỡ” thật của markup. */
function htmlMergeWeightApprox(html) {
  return String(html || '')
    .replace(/src="data:[^"]*"/gi, 'src="data:…"')
    .replace(/href="data:[^"]*"/gi, 'href="data:…"')
    .length;
}

function isSparseChunk(html) {
  const t = stripTagsForLen(html);
  if (!t) return true;
  if (chunkContainsMermaid(html)) return false;
  const tableCount = (html.match(/<table\b/gi) || []).length;
  if (tableCount > 0) return false;
  const headingCount = (html.match(/<h[1-4]\b/gi) || []).length;
  if (t.length < 320) return true;
  if (headingCount <= 1 && t.length < 520) return true;
  if (/<hr\b/i.test(html) && t.length < 760) return true;
  return false;
}

function mergeSparseForward(segments) {
  const out = [];
  const arr = [...segments];
  for (let i = 0; i < arr.length; i++) {
    const cur = arr[i];
    if (!cur || !cur.trim()) continue;
    if (i < arr.length - 1 && isSparseChunk(cur)) {
      const next = arr[i + 1];
      if (activeChunkProfile === 'hdsd03') {
        const nextHasDiagram = chunkContainsIsolatedDiagram(next);
        const curTextLen = stripTagsForLen(cur).length;
        const curHasShot = /<div class="fn-screenshot\b/i.test(cur);
        if (
          !curHasShot &&
          (!nextHasDiagram || curTextLen < 12000)
        ) {
          arr[i + 1] = cur + next;
          continue;
        }
      } else if (!chunkContainsMermaid(next)) {
        arr[i + 1] = cur + arr[i + 1];
        continue;
      }
    }
    out.push(cur);
  }
  return out;
}

/**
 * Gộp chunk chỉ có ảnh minh họa (.fn-screenshot, chú thích ngắn) vào chunk trước nếu trước đó vừa kết thúc bảng.
 * Chỉ khi phần “chữ hiển thị” của chunk trước tương đối ngắn — tránh bảng đặc tả CN dài + ảnh → tràn trang.
 */
function mergeOrphanScreenshotChunkBackward(segments) {
  if (activeChunkProfile !== 'hdsd03') return segments;
  const out = [];
  for (let i = 0; i < segments.length; i++) {
    const cur = segments[i];
    if (!cur || !cur.trim()) continue;
    const prev = out.length ? out[out.length - 1] : '';
    const trimmed = cur.trim();
    const hasShotDiv = /<div class="fn-screenshot\b/i.test(trimmed);
    const hasFigureShot =
      /<figure\b/i.test(trimmed) &&
      /<img\b/i.test(trimmed) &&
      !/hdsd-swimlane-pool-figure|eoffice-inline-bpmn-figure/i.test(trimmed);
    const hasShot = hasShotDiv || hasFigureShot;
    const noDiagram = !chunkContainsIsolatedDiagram(cur);
    const noTable = !/<table\b/i.test(trimmed);
    /** Không gộp nếu có h1–h3 (mục lớn); h4 “tiếp theo — Luồng…” thường dính sau ảnh khi tách theo </table>. */
    const noMajorHeading = !/<h[1-3]\b/i.test(trimmed);
    const briefLead = stripTagsForLen(cur).length < 1600;
    const prevStrip = stripTagsForLen(prev).length;
    const prevAlreadyShot = /<div class="fn-screenshot\b/i.test(prev) || /<figure\b/i.test(prev);
    if (
      prev &&
      hasShot &&
      noDiagram &&
      noTable &&
      noMajorHeading &&
      briefLead &&
      prevStrip > 0 &&
      prevStrip < 12000 &&
      !prevAlreadyShot &&
      /<\/table>\s*(?:<p>\s*<\/p>\s*)?$/i.test(prev.trim()) &&
      !chunkContainsIsolatedDiagram(prev) &&
      htmlMergeWeightApprox(prev) + htmlMergeWeightApprox(cur) <= MERGE_MAX_COMBINED
    ) {
      out[out.length - 1] = prev + cur;
      continue;
    }
    out.push(cur);
  }
  return out;
}

/** Chia chunk có ≥2 bảng và quá dài — tách theo ranh giới </table>. */
function splitLargeTableBlocks(html, maxLen = TABLE_SPLIT_CHARS) {
  if (html.length <= maxLen) return [html];
  const tc = (html.match(/<table\b/gi) || []).length;
  if (tc < 2) return [html];
  const parts = [];
  const re = /<table\b[\s\S]*?<\/table>/gi;
  let pos = 0;
  let buf = '';
  let m;
  while ((m = re.exec(html)) !== null) {
    const before = html.slice(pos, m.index);
    const tbl = m[0];
    pos = m.index + tbl.length;
    if (buf.length + before.length + tbl.length > maxLen && buf) {
      parts.push(buf + before);
      buf = tbl;
    } else {
      buf += before + tbl;
    }
  }
  buf += html.slice(pos);
  if (buf.trim()) parts.push(buf);
  return parts.length > 1 ? parts : [html];
}

function splitSingleTableByRows(tableHtml, maxRows = buildTableMaxRows) {
  const open = tableHtml.match(/^<table\b[^>]*>/i)?.[0];
  if (!open) return [tableHtml];
  const close = '</table>';
  const tbodyMatch = tableHtml.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i);
  // Only split canonical tables that already have tbody.
  // Fallback to original to avoid generating empty duplicate tables.
  if (!tbodyMatch) return [tableHtml];
  const thead = tableHtml.match(/<thead\b[\s\S]*?<\/thead>/i)?.[0] || '';
  const bodyInner = tbodyMatch[1];
  const rows = [...bodyInner.matchAll(/<tr\b[\s\S]*?<\/tr>/gi)].map((m) => m[0]);
  if (rows.length <= maxRows) return [tableHtml];

  const out = [];
  for (let i = 0; i < rows.length; i += maxRows) {
    const slice = rows.slice(i, i + maxRows).join('');
    out.push(`${open}${thead}<tbody>${slice}</tbody>${close}`);
  }
  return out;
}

function splitOversizedTablesByRows(html, maxRows = buildTableMaxRows) {
  const out = [];
  const re = /<table\b[\s\S]*?<\/table>/gi;
  let pos = 0;
  let m;
  while ((m = re.exec(html)) !== null) {
    const pre = html.slice(pos, m.index);
    if (pre.trim()) out.push(pre);
    const table = m[0];
    const parts = splitSingleTableByRows(table, maxRows);
    out.push(...parts);
    pos = m.index + table.length;
  }
  const tail = html.slice(pos);
  if (tail.trim()) out.push(tail);
  return out.length ? out : [html];
}

function splitGenericByBoundaries(html, maxLen = GENERIC_SPLIT_MAX_CHARS) {
  if (html.length <= maxLen) return [html];
  if (chunkContainsMermaid(html)) return [html];
  const boundaryRe = /(<\/table>|<\/ol>|<\/ul>|<\/blockquote>|<\/p>|<\/h3>|<hr\b[^>]*>)/gi;
  const marks = [];
  let m;
  while ((m = boundaryRe.exec(html)) !== null) {
    marks.push(m.index + m[0].length);
  }
  if (!marks.length) return [html];

  const out = [];
  let start = 0;
  while (start < html.length) {
    let cut = -1;
    for (const p of marks) {
      if (p <= start) continue;
      if (p - start <= maxLen) cut = p;
      else break;
    }
    if (cut < 0) {
      // fallback: force cut only if we cannot find boundary in range
      cut = Math.min(html.length, start + maxLen);
    }
    const part = html.slice(start, cut);
    if (part.trim()) out.push(part);
    start = cut;
  }
  return out.length ? out : [html];
}

/** Tách thêm theo h3 / bảng để mỗi .doc-page gần đủ vừa một khung A4 khi in PDF. */
function splitVolumeAndTables(segments) {
  const out = [];
  for (const seg of segments) {
    const byRows = splitOversizedTablesByRows(seg);
    const blocks = byRows.flatMap((s) => splitLargeTableBlocks(s)).flatMap((s) => splitGenericByBoundaries(s));
    for (const p of blocks) {
      const h3n = (p.match(/<h3\b/gi) || []).length;
      let parts = [p];
      if (p.length > CHUNK_HEAVY_CHARS) parts = splitChunkByH3(p, CHUNK_HEAVY_H3);
      else if (p.length > CHUNK_MEDIUM_CHARS && h3n >= 2) parts = splitChunkByH3(p, CHUNK_HEAVY_H3);
      else if (p.length > CHUNK_MEDIUM_CHARS && h3n >= CHUNK_DENSE_H3) parts = splitChunkByH3(p, 3);
      out.push(...parts);
    }
  }
  return out;
}

/**
 * Tách phần cuối chunk: cụm h3 cuối + ít nội dung sau </h3> cuối → ghép đầu chunk kế
 * (giống Word: không để tiêu đề mục ở đáy trang rồi nội dung bị ẩn).
 */
function splitOrphanTailFromChunk(html) {
  const opens = [...html.matchAll(/<h3\b[^>]*>/gi)].map((m) => m.index);
  if (!opens.length) return { main: html, tail: '' };
  let bestCut = -1;
  for (let i = opens.length - 1; i >= 0; i--) {
    const cut = opens[i];
    const tail = html.slice(cut);
    const lc = tail.lastIndexOf('</h3>');
    if (lc < 0) continue;
    const after = tail.slice(lc + 5).replace(/\s/g, '').length;
    if (after >= ORPHAN_MIN_BODY_AFTER_LAST_H3) break;
    if (tail.length <= ORPHAN_TAIL_MAX_CHARS) bestCut = cut;
    else break;
  }
  if (bestCut < 0) return { main: html, tail: '' };
  const main = html.slice(0, bestCut);
  const tail = html.slice(bestCut);
  if (!main.trim()) return { main: html, tail: '' };
  return { main, tail };
}

function reflowOrphanTails(segments) {
  const out = [...segments];
  for (let i = 0; i < out.length - 1; i++) {
    const { main, tail } = splitOrphanTailFromChunk(out[i]);
    if (!tail) continue;
    out[i] = main;
    out[i + 1] = tail + out[i + 1];
  }
  const li = out.length - 1;
  if (li >= 0) {
    const { main, tail } = splitOrphanTailFromChunk(out[li]);
    if (tail && main.trim()) {
      out[li] = main;
      out.push(tail);
    }
  }
  return out.filter((s) => s && s.trim());
}

function shouldSplitDChunk(h2Id, chunk) {
  if (/d-chi-tiết-use-case/i.test(h2Id)) return true;
  if (/chi-tiết-use-case/i.test(h2Id)) return true;
  return false;
}

/** Chia một khối HTML theo vị trí <h3>; mỗi phần tối đa perPage mục h3 (phần đầu giữ nguyên từ đầu chunk tới h3 thứ perPage). */
function splitChunkByH3(html, perPage) {
  const h3Re = /<h3\b[^>]*\bid="([^"]+)"[^>]*>/gi;
  const m = [...html.matchAll(h3Re)];
  if (m.length <= perPage) return [html];
  const out = [];
  let k = 0;
  while (k < m.length) {
    const start = k === 0 ? 0 : m[k].index;
    const endK = Math.min(k + perPage, m.length);
    const end = endK < m.length ? m[endK].index : html.length;
    out.push(html.slice(start, end));
    k = endK;
  }
  return out;
}

function resolveImgSources(html, mdPath, outHtmlPath) {
  const mdDir = path.dirname(mdPath);
  const outDir = path.dirname(outHtmlPath);
  return html.replace(/<img\b([^>]*?)\bsrc="([^"]+)"/gi, (full, pre, src) => {
    if (/^(https?:|data:)/i.test(src)) return full;
    const abs = path.resolve(mdDir, decodeURI(src));
    let rel = path.relative(outDir, abs).replace(/\\/g, '/');
    if (!rel.startsWith('.') && !rel.startsWith('/')) rel = `./${rel}`;
    return `<img${pre}src="${escAttr(rel)}"`;
  });
}

/** Ảnh chụp màn hình theo CN từ bản HTML danh mục cũ (fn-card + fn-screenshot). */
function extractLegacyFnScreenshots(legacyHtml) {
  const map = new Map();
  const re =
    /<div class="fn-card[^"]*" id="(cn-\d+)"[\s\S]*?<div class="fn-screenshot">\s*([\s\S]*?)\s*<\/div>/gi;
  let m;
  while ((m = re.exec(legacyHtml)) !== null) {
    const id = String(m[1]).toLowerCase();
    const inner = String(m[2] || '').trim();
    if (inner) map.set(id, inner);
  }
  return map;
}

function loadLegacyCnScreenshotMap(legacyPath) {
  if (!legacyPath || !fs.existsSync(legacyPath)) return new Map();
  return extractLegacyFnScreenshots(fs.readFileSync(legacyPath, 'utf8'));
}

/**
 * Chèn ảnh màn hình ngay sau bảng đặc tả của từng mục ### CN-xx (Markdown → HTML).
 * Id heading dạng slug: cn-01-đăng-nhập-… — khớp tiền tố cn-01.
 */
function injectLegacyScreenshotsIntoBody(html, shotMap) {
  if (!shotMap || !shotMap.size) return html;
  const keys = [...shotMap.keys()].sort((a, b) => {
    const na = parseInt(/^cn-(\d+)$/i.exec(a)?.[1] || '0', 10);
    const nb = parseInt(/^cn-(\d+)$/i.exec(b)?.[1] || '0', 10);
    return nb - na;
  });
  let out = html;
  for (const cn of keys) {
    const inner = shotMap.get(cn);
    if (!inner) continue;
    const esc = cn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(
      `(<h3\\s+id="${esc}(?:-[^\\"]*)?"(?:[^>]*>)[\\s\\S]*?</table>)`,
      'i',
    );
    const before = out;
    const wrapper = `\n<div class="fn-screenshot md-ss-legacy">${inner}</div>`;
    out = out.replace(re, `$1${wrapper}`);
    if (out === before) {
      // Không có bảng sau h3 (bản MD lệch cấu trúc) — chèn ngay sau thẻ đóng h3
      const re2 = new RegExp(`(<h3\\s+id="${esc}(?:-[^\\"]*)?"(?:[^>]*>)[\\s\\S]*?</h3>)`, 'i');
      out = out.replace(re2, `$1${wrapper}`);
    }
  }
  return out;
}

/** Lấy phần <head> + bìa (đến trước trang nội dung đầu tiên). Ưu tiên 03 gốc, fallback 01 nếu 03 hỏng / thiếu. */
function extractDocShellPrefix() {
  const candidates = [
    path.join(root, 'document_HDSD', '03_Danh_sach_chuc_nang_he_thong.html'),
    path.join(root, 'document_HDSD', '01_Tai_lieu_thiet_ke_he_thong.html'),
  ];
  const marker = '<div class="doc-page" data-pg="1">';
  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const html = fs.readFileSync(filePath, 'utf8');
    const i = html.indexOf(marker);
    if (i >= 0) {
      if (filePath !== candidates[0]) {
        console.warn('Dùng mẫu vỏ tài liệu từ 01 (01_Tai_lieu_thiet_ke_he_thong.html) vì 03 HTML không đọc được marker trang 1.');
      }
      return html.slice(0, i);
    }
  }
  throw new Error(
    'Không tìm thấy file HTML mẫu có marker trang 1 (03_Danh_sach_chuc_nang_he_thong.html hoặc 01_Tai_lieu_thiet_ke_he_thong.html).',
  );
}

function extractMermaidTailFrom03(html) {
  const start = html.indexOf('(function(){');
  const end = html.lastIndexOf('</script>');
  if (start < 0 || end < 0) throw new Error('Không tìm thấy script Mermaid trong 03 HTML');
  return html.slice(start, end);
}

/** Kế thừa đúng nhánh resize của 03: với MD không bọc .fn-card thì pgFns=0 → cần coi như solo nếu ≤1 Mermaid/trang. */
function patchMermaidTailForMdBridge(tail) {
  const from =
    "var pgFns=ca?ca.querySelectorAll('.fn-card').length:1;\n      var isSolo=(pgFns===1);";
  const to =
    "var pgFns=ca?ca.querySelectorAll('.fn-card').length:1;\n" +
    "      var merInCa=ca?ca.querySelectorAll('.mermaid').length:0;\n" +
    "      var isSolo=(pgFns===1)||(document.body&&document.body.classList.contains('md-bridge-doc')&&pgFns===0&&merInCa<=1);";
  if (!tail.includes(from)) {
    throw new Error('patchMermaidTailForMdBridge: không tìm thấy đoạn resizeMermaid (03 đổi format?)');
  }
  let t = tail.replace(from, to);

  const initFrom = "themeVariables:{fontSize:'16px',fontFamily:'Segoe UI, Arial, sans-serif'}";
  if (!t.includes(initFrom)) {
    throw new Error('patchMermaidTailForMdBridge: không tìm thấy mermaid.initialize themeVariables');
  }
  t = t.replace(
    initFrom,
    "themeVariables:{fontSize:((document.body&&document.body.classList.contains('md-bridge-doc'))?'17px':'16px'),fontFamily:'Segoe UI, Arial, sans-serif'}",
  );

  const syncFrom = `function syncMermaidFont16(){
    document.querySelectorAll('.mermaid svg text, .mermaid svg tspan').forEach(function(el){
      el.setAttribute('font-size','16');
      el.style.fontSize='16px';
    });
  }`;
  const syncTo = `function syncMermaidFont16(){
    var __fsPx=((document.body&&document.body.classList.contains('md-bridge-doc'))?17:16);
    document.querySelectorAll('.mermaid svg text, .mermaid svg tspan').forEach(function(el){
      el.setAttribute('font-size',String(__fsPx));
      el.style.fontSize=__fsPx+'px';
    });
  }`;
  if (!t.includes(syncFrom)) {
    throw new Error('patchMermaidTailForMdBridge: không tìm thấy syncMermaidFont16');
  }
  t = t.replace(syncFrom, syncTo);
  return t;
}

function patchPrefix(prefix, cfg) {
  let p = prefix;
  // Drop all inherited runtime scripts from template 03 to avoid
  // file:// origin/frame security side effects in generated docs.
  p = p.replace(/<script[\s\S]*?<\/script>/gi, '');
  p = p.replace(/<title>[^<]*<\/title>/, `<title>${escHtml(cfg.title)}</title>`);
  p = p.replace('<body>', '<body class="md-bridge-doc">');
  if (cfg.hdsdCatalogLayout) {
    p = p.replace('<body class="md-bridge-doc">', '<body class="md-bridge-doc" data-hdsd-doc="hdsd-03">');
  }
  if (cfg.defaultVisualFlags) {
    p = p.replace('<body class="md-bridge-doc"', '<body class="md-bridge-doc" data-hdsd-default-flags="1"');
  }
  p = p.replaceAll('UNICOM/HDSD-EOFFICE-003', cfg.docCode);
  p = p.replaceAll('UNICOM/BRD-EOFFICE-001', cfg.docCode);
  p = p.replaceAll('UNICOM/SRS-EOFFICE-002', cfg.docCode);
  p = p.replace('TÀI LIỆU HƯỚNG DẪN SỬ DỤNG', cfg.docLabel);
  p = p.replace(/<div class="doc-label">[^<]*<\/div>/, `<div class="doc-label">${escHtml(cfg.docLabel)}</div>`);
  const verLine = `Phiên bản ${cfg.version} &nbsp;&middot;&nbsp; ${cfg.date}`;
  p = p.replaceAll('Phiên bản 3.0 &nbsp;&middot;&nbsp; 11/04/2026', verLine);
  p = p.replaceAll('Phiên bản 3.0 &nbsp;·&nbsp; 11/04/2026', verLine);
  if (cfg.coverSubtitle) {
    p = p.replace(/<div class="subtitle">[^<]*<\/div>/, `<div class="subtitle">${escHtml(cfg.coverSubtitle)}</div>`);
  }
  const extraStyle = `
@import url('${BPMN_JS_CDN}/dist/assets/diagram-js.css');
@import url('${BPMN_JS_CDN}/dist/assets/bpmn-js.css');
@import url('${BPMN_JS_CDN}/dist/assets/bpmn-font/css/bpmn.css');
.toc-row.toc-depth-1 .toc-dots{padding-left:18px;}
.toc-row.toc-depth-2 .toc-dots{padding-left:32px;}
.toc-title{display:block;font-size:18px;font-weight:700;margin:0 0 8px;}
.toc-table{display:table!important;width:100%!important;border-collapse:collapse;table-layout:fixed;}
.toc-table tbody{display:table-row-group;}
.toc-table tr{display:table-row!important;}
.toc-table td{display:table-cell!important;vertical-align:bottom;}
.toc-table .toc-dots{width:auto;white-space:normal;}
.toc-table .toc-pg{width:42px;text-align:right;white-space:nowrap;}
/* Trình bày kiểu BRD đọc tự nhiên: không ép khổ A4 cố định, không cắt tràn. */
@media screen,print{
  body.md-bridge-doc .doc-page[data-pg]:not([data-pg="0"]){
    height:auto;min-height:auto;max-height:none;overflow:visible;
    box-sizing:border-box;
  }
  body.md-bridge-doc .doc-page[data-pg]:not([data-pg="0"]) .content-area{
    flex:1 1 auto;min-height:0;max-height:none;overflow:visible;
  }
}
body.md-bridge-doc[data-hdsd-doc="hdsd-03"] .content-area .md-render .mermaid{
  font-size:14px;
  overflow:visible!important;
}
body.md-bridge-doc[data-hdsd-doc="hdsd-03"] .content-area .md-render .mermaid svg text,
body.md-bridge-doc[data-hdsd-doc="hdsd-03"] .content-area .md-render .mermaid svg tspan{font-size:14px!important;}
body.md-bridge-doc[data-hdsd-doc="hdsd-03"] .content-area .md-render .mermaid .nodeLabel,
body.md-bridge-doc[data-hdsd-doc="hdsd-03"] .content-area .md-render .mermaid .edgeLabel,
body.md-bridge-doc[data-hdsd-doc="hdsd-03"] .content-area .md-render .mermaid foreignObject div,
body.md-bridge-doc[data-hdsd-doc="hdsd-03"] .content-area .md-render .mermaid foreignObject span{font-size:14px!important;line-height:1.36;}
.md-render{font-size:13px;line-height:1.45;color:#333;}
.md-render .mermaid{overflow:visible!important;}
.md-render .mermaid svg{display:block;margin:0 auto;max-width:none!important;width:100%!important;height:auto!important;}
.md-render .mermaid[data-kind="sequence"] svg{width:96%!important;max-width:96%!important;}
.md-render .mermaid svg text,.md-render .mermaid svg tspan{font-size:18px!important;}
.md-render .mermaid .nodeLabel,.md-render .mermaid .edgeLabel,.md-render .mermaid foreignObject div,.md-render .mermaid foreignObject span{
  font-size:18px!important;line-height:1.4!important;
}
.md-render h1{font-size:18px;font-weight:900;color:#000;margin:16px 0 10px;line-height:1.25;}
.md-render h2{font-size:16px;font-weight:700;color:#000;margin:14px 0 8px;padding-bottom:4px;border-bottom:1px solid #000;}
.md-render h3{font-size:14px;font-weight:700;color:#000;margin:12px 0 6px;}
.md-render h4{font-size:14px;font-weight:600;margin:10px 0 4px;}
.md-render p{margin:6px 0;}
.md-render ul,.md-render ol{margin:6px 0;padding-left:22px;}
.md-render li{margin:2px 0;line-height:1.45;}
.md-render table{width:100%;border-collapse:collapse;font-size:12px;margin:8px 0;table-layout:fixed;}
.md-render td,.md-render th{word-wrap:break-word;overflow-wrap:break-word;}
.md-render th,.md-render td{border:1px solid #cbd5e0;padding:4px 6px;vertical-align:top;text-align:left;}
.md-render th{background:#edf2f7;color:#1e3a5f;font-weight:700;}
.md-render hr{border:none;border-top:1px dashed #ccc;margin:12px 0;}
.md-render a{color:#1e3a5f;}
.md-render pre{background:#f8fafc;border:1px solid #e2e8f0;border-radius:4px;padding:10px;overflow:auto;font-size:12px;line-height:1.4;}
.md-render code{font-size:12px;}
.md-render blockquote{margin:8px 0;padding-left:12px;border-left:3px solid #3b6cb5;color:#2d3748;}
.content-area .md-render img{max-width:100%;height:auto;display:block;margin:12px 0;object-fit:contain;}
body.md-bridge-doc[data-hdsd-doc="hdsd-03"] .content-area .md-render .fn-screenshot{margin:10px 0 14px;text-align:center;}
/* Giới hạn chiều cao — chỉ catalog 03 (ảnh base64 legacy); BRD/SRS giữ CSS vỏ gốc */
body.md-bridge-doc[data-hdsd-doc="hdsd-03"] .content-area .md-render .fn-screenshot img,
body.md-bridge-doc[data-hdsd-doc="hdsd-03"] .content-area .md-render .fn-screenshot .ss-img{
  width:100%;
  max-width:100%;
  max-height:min(38vh,220px);
  min-height:80px;
  height:auto;
  object-fit:contain;
  object-position:center top;
  display:block;
  border:1px solid #e2e8f0;
  border-radius:4px;
  box-shadow:0 1px 3px rgba(0,0,0,.06);
}
@media print{
  .content-area .md-render .mermaid{break-inside:avoid-page;}
  body.md-bridge-doc .content-area .md-render figure.hdsd-swimlane-pool-figure{break-inside:avoid-page;}
  body.md-bridge-doc .content-area .md-render table{break-inside:auto;}
  body.md-bridge-doc .content-area .md-render tr{break-inside:auto;}
  body.md-bridge-doc[data-hdsd-doc="hdsd-03"] .content-area .md-render .fn-screenshot img,
  body.md-bridge-doc[data-hdsd-doc="hdsd-03"] .content-area .md-render .fn-screenshot .ss-img{max-height:220px;}
}
/* Pool 3 swimlane ngang (HTML) — thay Mermaid cho luồng SRS chuẩn */
body.md-bridge-doc .content-area .md-render figure.hdsd-swimlane-pool-figure{
  margin:10px 0 12px;
  max-width:100%;
  padding:0;
}
body.md-bridge-doc .content-area .md-render .eoffice-inline-bpmn-figure{
  margin:10px 0 12px;
  max-width:100%;
  padding:0;
  break-inside:avoid-page;
  height:min(222mm,calc(100vh - 210px));
  min-height:170mm;
}
body.md-bridge-doc .content-area .md-render .eoffice-inline-bpmn-canvas{
  width:100%;
  height:100%;
  min-height:100%;
  border:none;
  background:#fff;
  overflow:hidden;
}
body.md-bridge-doc .content-area .md-render .eoffice-inline-bpmn-canvas .djs-container,
body.md-bridge-doc .content-area .md-render .eoffice-inline-bpmn-canvas .bjs-container,
body.md-bridge-doc .content-area .md-render .eoffice-inline-bpmn-canvas .djs-parent{
  width:100%!important;
  height:100%!important;
}
body.md-bridge-doc .content-area .md-render .eoffice-inline-bpmn-canvas .bjs-powered-by{
  display:none!important;
}
body.md-bridge-doc .content-area .md-render .hdsd-swimlane-pool-figcap{
  margin:6px 0 0;
  font-size:11px;
  color:#4a5568;
  line-height:1.35;
  text-align:center;
}
body.md-bridge-doc .content-area .md-render .hdsd-swimlane-pool__grid{
  display:grid;
  grid-template-columns:minmax(0,1fr) 22px minmax(0,1fr) 22px minmax(0,1fr);
  gap:0;
  align-items:stretch;
  width:100%;
  box-sizing:border-box;
  border:1.5px solid #111;
  background:#fff;
}
body.md-bridge-doc .content-area .md-render .hdsd-swimlane-pool__grid > *:not(:last-child){
  border-right:1px solid #111;
}
body.md-bridge-doc .content-area .md-render .hdsd-swimlane{
  display:flex;
  flex-direction:column;
  min-width:0;
  background:#fafafa;
}
body.md-bridge-doc .content-area .md-render .hdsd-swim-arrow{
  display:flex;
  align-items:center;
  justify-content:center;
  font-size:15px;
  font-weight:700;
  color:#111;
  background:#f0f0f0;
  user-select:none;
}
body.md-bridge-doc .content-area .md-render .hdsd-swimlane__title{
  text-align:center;
  font-weight:700;
  font-size:11.5px;
  letter-spacing:0.02em;
  padding:6px 4px;
  border-bottom:1px solid #111;
  background:#ececec;
  color:#000;
}
body.md-bridge-doc .content-area .md-render .hdsd-swimlane__stack{
  display:flex;
  flex-direction:column;
  align-items:center;
  padding:8px 5px 10px;
  flex:1;
  width:100%;
  box-sizing:border-box;
}
body.md-bridge-doc .content-area .md-render .hdsd-swimlane[data-lane="web"] .hdsd-swimlane__stack{padding-top:18px;}
body.md-bridge-doc .content-area .md-render .hdsd-swim-vline{
  width:2px;
  min-height:10px;
  height:10px;
  background:#111;
  margin:0 auto;
  flex-shrink:0;
}
body.md-bridge-doc .content-area .md-render .hdsd-swim-node--task{
  width:100%;
  max-width:100%;
  box-sizing:border-box;
  text-align:center;
  font-size:11.5px;
  line-height:1.35;
  padding:6px 7px;
  border:1px solid #333;
  border-radius:10px;
  background:#fff;
  color:#111;
}
body.md-bridge-doc .content-area .md-render .hdsd-swim-node--start{
  display:flex;
  flex-direction:column;
  align-items:center;
  gap:3px;
  text-align:center;
}
body.md-bridge-doc .content-area .md-render .hdsd-swim-node__dot{
  width:18px;
  height:18px;
  border-radius:50%;
  background:#111;
}
body.md-bridge-doc .content-area .md-render .hdsd-swim-node__start-txt{
  font-size:10px;
  font-weight:600;
  color:#111;
}
body.md-bridge-doc .content-area .md-render .hdsd-swim-node--end{
  display:flex;
  flex-direction:column;
  align-items:center;
  gap:4px;
  text-align:center;
}
body.md-bridge-doc .content-area .md-render .hdsd-swim-node__end-ring{
  display:block;
  width:22px;
  height:22px;
  border:2px solid #111;
  border-radius:50%;
  box-sizing:border-box;
  position:relative;
  background:#fff;
}
body.md-bridge-doc .content-area .md-render .hdsd-swim-node__end-ring::after{
  content:'';
  position:absolute;
  left:50%;
  top:50%;
  transform:translate(-50%,-50%);
  width:7px;
  height:7px;
  border:1.5px solid #111;
  border-radius:50%;
  box-sizing:border-box;
}
body.md-bridge-doc .content-area .md-render .hdsd-swim-node__end-txt{
  font-size:10px;
  font-weight:600;
  color:#111;
}
@media screen and (max-width:520px){
  body.md-bridge-doc .content-area .md-render .hdsd-swimlane-pool__grid{
    grid-template-columns:1fr;
  }
  body.md-bridge-doc .content-area .md-render .hdsd-swimlane-pool__grid > *:not(:last-child){
    border-right:none;
    border-bottom:1px solid #111;
  }
  body.md-bridge-doc .content-area .md-render .hdsd-swim-arrow{
    padding:6px 0;
    transform:rotate(90deg);
  }
}
/* Phụ lục BPMN: một flex-child (.eoffice-bpmn-appendix-outer) ôm cả <link>+nội dung; syncCanvasPixels() dùng POOL_W/POOL_H khớp dc:Bounds pool trong file .bpmn. Không viền HTML — viền ngoài là pool SVG; ẩn outline chọn của diagram-js. */
body.md-bridge-doc .doc-page.doc-page--bpmn-appendix .content-area{
  display:flex;
  flex-direction:column;
  min-height:0;
}
body.md-bridge-doc .doc-page.doc-page--bpmn-appendix .content-area > .eoffice-bpmn-appendix-outer{
  flex:1 1 auto;
  min-height:0;
  display:flex;
  flex-direction:column;
}
body.md-bridge-doc .content-area .eoffice-bpmn-appendix{
  margin-top:2px;
  flex:1 1 auto;
  min-height:0;
  display:flex;
  flex-direction:column;
}
body.md-bridge-doc .content-area .eoffice-bpmn-appendix h2{
  margin-bottom:6px;
  flex-shrink:0;
}
body.md-bridge-doc .content-area .eoffice-bpmn-appendix .eoffice-bpmn-canvas-wrap{
  flex:1 1 auto;
  min-height:0;
  width:100%;
  min-height:120px;
  display:flex;
  align-items:center;
  justify-content:center;
  padding:0;
  margin:0;
  border:none;
  outline:none;
  box-shadow:none;
  background:transparent;
}
body.md-bridge-doc .content-area #eoffice-bpmn-canvas.eoffice-bpmn-canvas{
  box-sizing:border-box;
  flex-shrink:0;
  align-self:center;
  width:360px;
  height:446px;
  max-width:none;
  max-height:none;
  min-height:0;
  background:#fff;
  border:none;
  margin:0;
  padding:0;
  overflow:hidden;
  outline:none;
}
body.md-bridge-doc .content-area #eoffice-bpmn-canvas .djs-outline,
body.md-bridge-doc .content-area #eoffice-bpmn-canvas rect.djs-outline,
body.md-bridge-doc .content-area #eoffice-bpmn-canvas .djs-selection-outline{
  display:none!important;
  opacity:0!important;
  stroke:transparent!important;
  fill:transparent!important;
}
body.md-bridge-doc .content-area #eoffice-bpmn-canvas .djs-connection path{
  stroke-width:2.75px;
}
/* Không set text-anchor: bpmn-js gán x từng dòng; middle làm chữ tràn trái khỏi ô */
body.md-bridge-doc .content-area #eoffice-bpmn-canvas .djs-shape .djs-label text,
body.md-bridge-doc .content-area #eoffice-bpmn-canvas .djs-shape .djs-label tspan{
  font-size:13px!important;
  font-weight:500;
}
body.md-bridge-doc .content-area #eoffice-bpmn-canvas .djs-shape .djs-label foreignObject{
  display:block!important;
  overflow:hidden!important;
}
body.md-bridge-doc .content-area #eoffice-bpmn-canvas .djs-shape .djs-label foreignObject > div,
body.md-bridge-doc .content-area #eoffice-bpmn-canvas .djs-shape .djs-label foreignObject .djs-label-div{
  display:flex!important;
  align-items:center!important;
  justify-content:center!important;
  text-align:center!important;
  width:100%!important;
  max-width:100%!important;
  height:100%!important;
  max-height:100%!important;
  box-sizing:border-box!important;
  margin:0!important;
  overflow:hidden!important;
  overflow-wrap:break-word!important;
  word-wrap:break-word!important;
  padding:8px 12px!important;
  line-height:1.38!important;
  font-size:13px!important;
  font-weight:500!important;
}
body.md-bridge-doc .content-area #eoffice-bpmn-canvas .djs-shape.djs-type-participant text,
body.md-bridge-doc .content-area #eoffice-bpmn-canvas .djs-shape.djs-type-participant tspan{
  font-size:13px!important;
  font-weight:600;
}
body.md-bridge-doc .content-area #eoffice-bpmn-canvas .djs-container,
body.md-bridge-doc .content-area #eoffice-bpmn-canvas .bjs-container{
  width:100%!important;
  height:100%!important;
  box-sizing:border-box;
  background:#fff;
}
body.md-bridge-doc .content-area #eoffice-bpmn-canvas .djs-parent{
  width:100%!important;
  height:100%!important;
}
body.md-bridge-doc .content-area #eoffice-bpmn-canvas .bjs-powered-by,
body.md-bridge-doc .content-area #eoffice-bpmn-canvas a[href*="bpmn.io"]{
  display:none!important;
}
@media print{
  body.md-bridge-doc .content-area #eoffice-bpmn-canvas.eoffice-bpmn-canvas{break-inside:avoid-page;}
}
/* Hard override: only cover + toc separated; all detail pages are long-flow. */
@media screen,print{
  body.md-bridge-doc .doc-page[data-pg]:not([data-pg="0"]){
    height:auto!important;
    min-height:auto!important;
    max-height:none!important;
    overflow:visible!important;
  }
  body.md-bridge-doc .doc-page[data-pg]:not([data-pg="0"]) .content-area{
    min-height:0!important;
    max-height:none!important;
    overflow:visible!important;
  }
}
@media print{
  /* Diagram luôn thấp hơn khổ A4 để nằm trọn một trang in. */
  .md-render .mermaid svg{max-height:230mm!important;}
}
`;
  p = p.replace('</style>', `${extraStyle}\n</style>`);
  return p;
}

function renderMarkdown(md) {
  currentSlugger = new GithubSlugger();
  let html = marked.parse(md);
  html = mermaidFromCodeBlocks(html);
  return html;
}

const DOCS = [
  {
    md: path.join(root, 'document_HDSD', '01_Tai_lieu_thiet_ke_he_thong.md'),
    out: path.join(root, 'document_HDSD', '01_Tai_lieu_thiet_ke_he_thong.html'),
    title: 'Tài liệu yêu cầu hệ thống (BRD) — BATECO E-Office',
    docCode: 'UNICOM/BRD-EOFFICE-001',
    docLabel: 'TÀI LIỆU YÊU CẦU HỆ THỐNG (BRD)',
    headerMuted: 'Tài liệu thiết kế nghiệp vụ — BATECO E-OFFICE',
    coverSubtitle: 'E-Office Bateco — Quản trị và văn phòng số',
    version: '3.0',
    date: '10/04/2026',
    defaultVisualFlags: true,
  },
  {
    md: path.join(root, 'document_HDSD', '02_Tai_lieu_nghiep_vu.md'),
    out: path.join(root, 'document_HDSD', '02_Tai_lieu_nghiep_vu.html'),
    title: 'Đặc tả yêu cầu phần mềm (SRS) — BATECO E-Office',
    docCode: 'UNICOM/SRS-EOFFICE-002',
    docLabel: 'ĐẶC TẢ YÊU CẦU PHẦN MỀM (SRS)',
    headerMuted: 'Đặc tả yêu cầu phần mềm — BATECO E-OFFICE',
    coverSubtitle: 'E-Office Bateco — Quản trị và Văn phòng số',
    version: '2.0',
    date: '11/04/2026',
    defaultVisualFlags: true,
    /**
     * SRS: bảng sequence nhiều cột — 11 dòng/chunk dễ tách sớm (trang thưa + lặp header).
     * 14–16 thường vừa A4; >~20 có thể tràn (xem audit overflow trang chứa bảng).
     */
    tableMaxRowsPerChunk: 12,
    /** Tạm tắt BPMN viewer runtime để tránh treo trang khi mở file lớn local */
    // bpmnAppendixPath: path.join(root, 'document_HDSD', 'bpmn', 'Tao_don_vi_to_chuc_POST_org_units.bpmn'),
  },
  {
    md: path.join(root, 'document_HDSD', '04_Tai_lieu_kiem_thu.md'),
    out: path.join(root, 'document_HDSD', '04_Tai_lieu_kiem_thu.html'),
    title: 'Tài liệu kiểm thử — BATECO E-Office',
    docCode: 'UNICOM/TP-EOFFICE-004',
    docLabel: 'TÀI LIỆU KIỂM THỬ VÀ KẾ HOẠCH KIỂM THỬ',
    headerMuted: 'Kiểm thử phần mềm — BATECO E-OFFICE',
    coverSubtitle: 'E-Office Bateco — Quản trị và Văn phòng số',
    version: '1.0',
    date: '22/04/2026',
    defaultVisualFlags: true,
    tableMaxRowsPerChunk: 12,
  },
  /** Bản tách riêng từ cùng nguồn MD danh mục CN — không ghi đè 03_Danh_sach_chuc_nang_he_thong.html (dễ khôi phục / chụp màn hình). */
  {
    md: path.join(root, 'document_HDSD', '03_Danh_sach_chuc_nang_he_thong.md'),
    out: path.join(root, 'document_HDSD', '03_huong_dan_su_dung.html'),
    title: 'Danh mục chức năng — Hướng dẫn sử dụng — BATECO E-Office',
    docCode: 'UNICOM/HDSD-EOFFICE-003',
    docLabel: 'DANH MỤC CHỨC NĂNG VÀ HƯỚNG DẪN SỬ DỤNG',
    headerMuted: 'Hướng dẫn sử dụng — BATECO E-OFFICE',
    coverSubtitle: 'E-Office Bateco — Danh mục chức năng và luồng nghiệp vụ',
    version: '1.0',
    date: '15/04/2026',
    defaultVisualFlags: true,
    /** Ảnh màn hình theo CN: lấy từ bản HTML danh mục (data URL), không ghi đè file đó. */
    legacyScreenshotSourceHtml: path.join(root, 'document_HDSD', '03_Danh_sach_chuc_nang_he_thong.html'),
    /** Bật rule chunk / underfill lead (ảnh) chỉ cho file này — không ảnh hưởng 01/02. */
    hdsdCatalogLayout: true,
  },
];

function buildDocument(cfg, prefix0) {
  activeChunkProfile = cfg.hdsdCatalogLayout ? 'hdsd03' : null;
  buildTableMaxRows = cfg.tableMaxRowsPerChunk ?? TABLE_MAX_ROWS_PER_CHUNK;
  try {
  const mdRaw = fs.readFileSync(cfg.md, 'utf8');
  const { mdBody, tocBody } = extractTocBlock(mdRaw);
  const tocRows = parseTocRows(tocBody);

  let bodyHtml = renderMarkdown(mdBody);
  bodyHtml = resolveImgSources(bodyHtml, cfg.md, cfg.out);
  if (cfg.legacyScreenshotSourceHtml) {
    const shots = loadLegacyCnScreenshotMap(cfg.legacyScreenshotSourceHtml);
    bodyHtml = injectLegacyScreenshotsIntoBody(bodyHtml, shots);
    if (!shots.size) {
      console.warn(
        `[build_hdsd_md_html] Không trích được ảnh legacy từ: ${cfg.legacyScreenshotSourceHtml}`,
      );
    }
  }

  const prefix = patchPrefix(prefix0, cfg);
  let pg = 1;
  const pieces = [prefix];

  const { html: tocHtml, nextPg } = buildTocDocPages(cfg, tocRows, pg);
  pieces.push(tocHtml);
  pg = nextPg;

  // Theo format BRD mẫu: bìa + mục lục tách trang, toàn bộ nội dung chi tiết là 1 trang dài.
  pieces.push(buildDocPage(cfg, pg, `<div class="fn-body md-render">${bodyHtml}</div>`));
  pg++;

  if (cfg.bpmnAppendixPath && fs.existsSync(cfg.bpmnAppendixPath)) {
    const bpmnXml = fs.readFileSync(cfg.bpmnAppendixPath, 'utf8');
    pieces.push(buildBpmnAppendixHtmlPage(cfg, pg, bpmnXml));
    pg++;
  }

  const mdPdfLayoutScript = `
<script>
(function(){
  if(!document.body||!document.body.classList.contains('md-bridge-doc'))return;
  function getSvgDims(svg){
    var vb=svg.getAttribute('viewBox');
    if(vb){var p=vb.split(/\\s+/);if(p.length>=4)return{w:parseFloat(p[2]),h:parseFloat(p[3])};}
    return{w:svg.width.baseVal.value||400,h:svg.height.baseVal.value||200};
  }
  function contentAreaInnerPad(ca){
    if(!ca)return 32;
    var st=window.getComputedStyle(ca);
    var pl=parseFloat(st.paddingLeft)||0,pr=parseFloat(st.paddingRight)||0;
    return Math.ceil(pl+pr+12);
  }
  function layoutZoom(){
    var vv=window.visualViewport;
    var z=(vv&&typeof vv.scale==='number'&&isFinite(vv.scale)&&vv.scale>0)?vv.scale:1;
    return Math.max(0.35,Math.min(z,2.5));
  }
  function mdBridgeFitMermaid(){
    var is03=document.body&&document.body.getAttribute('data-hdsd-doc')==='hdsd-03';
    document.querySelectorAll('body.md-bridge-doc .doc-page[data-pg]:not([data-pg="0"])').forEach(function(pg){
      var ca=pg.querySelector('.content-area');
      if(!ca)return;
      var mers=[].slice.call(ca.querySelectorAll('.mermaid'));
      if(!mers.length)return;
      var vh=window.innerHeight||800;
      var caH=ca.clientHeight||0;
      var viewBudget=Math.floor(vh*0.84)-48;
      var H=Math.max(160,Math.max(caH-28,viewBudget));
      var z=layoutZoom();
      var rawW=Math.max(0,ca.clientWidth-contentAreaInnerPad(ca));
      var avW=Math.max(260,Math.round(rawW*z));
      var n=mers.length;
      var weights=mers.map(function(w){
        var L=parseInt(w.getAttribute('data-lines')||'8',10);
        L=Math.max(1,Math.min(L,90));
        return 0.5+Math.pow(L,0.48)*0.095;
      });
      var sum=weights.reduce(function(a,b){return a+b;},0)||1;
      var bigPage=pg.classList&&pg.classList.contains('doc-page--has-mermaid');
      var room=is03?Math.max(140,caH-64):0;
      for(var i=0;i<mers.length;i++){
        var wrap=mers[i];
        var svg=wrap.querySelector('svg');
        if(!svg)continue;
        var cap;
        if(is03){
          cap=n===1
            ?Math.min(room,Math.max(bigPage?430:290,Math.floor(H*(bigPage?0.93:0.91))))
            :Math.max(140,Math.floor(H*0.82*(weights[i]/sum)));
        }else{
          cap=n===1
            ?Math.max(bigPage?620:320,Math.floor(H*(bigPage?1.04:0.94)))
            :Math.max(140,Math.floor(H*0.82*(weights[i]/sum)));
        }
        var d=getSvgDims(svg);
        var natW=d.w,natH=d.h;
        if(!natW||!natH)continue;
        var scaleW=avW/natW;
        var scaleH=cap/natH;
        var merKind=(wrap.getAttribute&&wrap.getAttribute('data-kind'))||'';
        var scale;
        if(!is03&&merKind==='sequence'){
          scale=bigPage?Math.min(scaleW,4.1):Math.min(scaleW,2.85);
        }else{
          scale=bigPage
            ?Math.min(scaleW,scaleH,4.1)
            :Math.min(scaleW,scaleH,2.85);
        }
        var fW=Math.ceil(natW*scale);
        var fH=Math.ceil(natH*scale);
        svg.setAttribute('width',String(fW));
        svg.setAttribute('height',String(fH));
        svg.style.width=fW+'px';
        svg.style.height=fH+'px';
        svg.style.maxWidth='none';
        svg.style.display='block';
        svg.style.margin=bigPage?'0':'0 auto';
        if(is03){
          var boxH=fH+18;
          wrap.style.height=boxH+'px';
          wrap.style.maxHeight=boxH+'px';
          wrap.style.overflow='hidden';
        }else if(merKind==='sequence'){
          wrap.style.minHeight=(fH+8)+'px';
          wrap.style.height='auto';
          wrap.style.maxHeight='none';
          wrap.style.overflow='visible';
        }else{
          wrap.style.height=(fH+8)+'px';
          wrap.style.maxHeight='none';
          wrap.style.overflow='hidden';
        }
      }
    });
  }
  window.__mdBridgeFitMermaid=mdBridgeFitMermaid;
  function schedule(){
    clearTimeout(window.__mdPdfFitT);
    window.__mdPdfFitT=setTimeout(function(){
      requestAnimationFrame(function(){requestAnimationFrame(mdBridgeFitMermaid);});
    },300);
  }
  window.addEventListener('resize',schedule);
  if(window.visualViewport)window.visualViewport.addEventListener('resize',schedule);
  window.addEventListener('load',function(){setTimeout(schedule,920);setTimeout(schedule,1680);setTimeout(schedule,2600);});
  if(document.readyState==='complete'){setTimeout(schedule,920);setTimeout(schedule,1680);setTimeout(schedule,2600);}
})();
</script>`;

  const lightweightMermaidScript = `
<script>
(function(){
  function auditOverflowPages(){
    var SHOW_VISUAL_FLAGS=/[?&]hdsdFlags=1/i.test((location&&location.search)||'')||/#hdsd-flags(?:=1)?/i.test((location&&location.hash)||'')||((document.body&&document.body.getAttribute('data-hdsd-default-flags'))==='1');
    var AUDIT_LAYOUT_LOG=(function(){
      var q=(location&&location.search)||'';
      var h=(location&&location.hash)||'';
      return /[?&]hdsdLog=1/i.test(q)||/#hdsd-log(?:=1)?/i.test(h);
    })();
    function isMeaningful(el){
      if(!el)return false;
      var txt=((el.textContent||'').replace(/\s+/g,' ').trim());
      return txt.length>0||!!el.querySelector('table,svg,.mermaid,img,figure,ol,ul,blockquote,h1,h2,h3,h4,p');
    }
    /** Case 2: chỉ catalog 03 đo “lead” dài (ảnh+bảng); 01/02 giữ cách cũ (2 block đầu). */
    function isDiagramBlockEl(el){
      if(!el)return false;
      if(el.classList&&el.classList.contains('mermaid'))return true;
      if(el.querySelector&&el.querySelector('.mermaid'))return true;
      var cn=el.className!=null?String(el.className):'';
      if(el.tagName==='FIGURE'&&cn.indexOf('hdsd-swimlane-pool-figure')>=0)return true;
      if(el.classList&&el.classList.contains('eoffice-inline-bpmn-figure'))return true;
      return false;
    }
    function chunkHeightFromNext(nextPg){
      if(!nextPg)return Infinity;
      var ca=nextPg.querySelector('.content-area');
      if(!ca)return Infinity;
      var body=(ca.querySelector('.fn-body')||ca.querySelector('.md-render')||ca.firstElementChild||ca);
      if(!body)return Infinity;
      var kids=[].slice.call(body.children||[]).filter(isMeaningful);
      if(!kids.length)return Infinity;
      var h03=document.body&&document.body.getAttribute('data-hdsd-doc')==='hdsd-03';
      if(!h03){
        var first=kids[0];
        var h0=(first.getBoundingClientRect().height||0);
        if(/^H[1-4]$/i.test(first.tagName||'')&&kids[1]){
          h0+=(kids[1].getBoundingClientRect().height||0);
        }
        return Math.max(0,h0);
      }
      var cap=Math.max(360,(ca.clientHeight||0)*0.92)||2000;
      var total=0;
      var maxKids=14;
      for(var i=0;i<kids.length&&i<maxKids;i++){
        var el=kids[i];
        if(isDiagramBlockEl(el))break;
        total+=(el.getBoundingClientRect().height||0);
        if(total>=cap)break;
      }
      return Math.max(0,total);
    }
    function firstScreenshotBlockHeight(nextPg){
      if(!nextPg)return Infinity;
      var ca=nextPg.querySelector('.content-area');
      if(!ca)return Infinity;
      var body=(ca.querySelector('.fn-body')||ca.querySelector('.md-render')||ca.firstElementChild||ca);
      if(!body)return Infinity;
      var kids=[].slice.call(body.children||[]).filter(isMeaningful);
      for(var j=0;j<kids.length;j++){
        var e=kids[j];
        if(isDiagramBlockEl(e))break;
        if(e.classList&&e.classList.contains('fn-screenshot'))return Math.max(0,e.getBoundingClientRect().height||0);
        if(e.tagName==='FIGURE'&&e.querySelector('img'))return Math.max(0,e.getBoundingClientRect().height||0);
        if(e.tagName==='IMG')return Math.max(0,e.getBoundingClientRect().height||0);
      }
      return 0;
    }
    function isProtectedPage(pg){
      if(!pg)return false;
      if(pg.querySelector('.toc-table,.toc-title'))return true;
      var ca=pg.querySelector('.content-area');
      if(!ca)return false;
      var txt=((ca.textContent||'').replace(/\s+/g,' ').trim()||'').toLowerCase();
      return txt.indexOf('mục lục')===0;
    }
    function isLeadInText(txt){
      var t=(txt||'').toLowerCase();
      return t==='sequence diagram:'||t==='sequence diagram'||
        t==='sơ đồ trình tự:'||t==='sơ đồ trình tự'||
        t==='đặc tả nghiệp vụ:'||t==='đặc tả nghiệp vụ'||
        t==='bảng trạng thái hồ sơ:'||t==='bảng trạng thái hồ sơ';
    }
    function isContinuationHeading(txt){
      var t=(txt||'').toLowerCase();
      return t.indexOf('(tiếp theo')>=0||t.indexOf('tiếp theo — luồng xử lý')>=0;
    }
    function firstMeaningfulChild(body){
      if(!body)return null;
      var kids=[].slice.call(body.children||[]);
      for(var i=0;i<kids.length;i++){
        var el=kids[i];
        if(isMeaningful(el))return el;
      }
      return null;
    }
    function lastMeaningfulChild(body){
      if(!body)return null;
      var kids=[].slice.call(body.children||[]);
      for(var i=kids.length-1;i>=0;i--){
        var el=kids[i];
        if(isMeaningful(el))return el;
      }
      return null;
    }
    function isMermaidBlock(el){
      return !!(el&&((el.classList&&el.classList.contains('mermaid'))||(el.querySelector&&el.querySelector('.mermaid,svg'))));
    }
    function usedContentHeight(ca){
      var body=(ca.querySelector('.fn-body')||ca.querySelector('.md-render')||ca.firstElementChild||ca);
      if(!body)return 0;
      var caRect=ca.getBoundingClientRect();
      var maxBottom=0;
      var nodes=[].slice.call(body.children||[]);
      if(!nodes.length){
        var r0=body.getBoundingClientRect();
        return Math.max(0,r0.bottom-caRect.top);
      }
      nodes.forEach(function(el){
        var txt=((el.textContent||'').replace(/\s+/g,' ').trim());
        var meaningful=txt.length>0||el.querySelector('table,svg,.mermaid,img,figure,ol,ul,blockquote,h1,h2,h3,h4,p');
        if(!meaningful)return;
        var r=el.getBoundingClientRect();
        maxBottom=Math.max(maxBottom,r.bottom-caRect.top);
      });
      return Math.max(0,maxBottom);
    }
    var pages=[].slice.call(document.querySelectorAll('.doc-page[data-pg]:not([data-pg="0"])'));
    var flagged=[];
    var underfilled=[];
    var boundaryOrphans=[];
    var straddle=[];
    pages.forEach(function(pg,idx){
      var ca=pg.querySelector('.content-area');
      if(!ca)return;
      var over=Math.max(0,(ca.scrollHeight||0)-(ca.clientHeight||0));
      var badge=pg.querySelector('.hdsd-overflow-flag');
      var underBadge=pg.querySelector('.hdsd-underfill-flag');
      var stBadge=pg.querySelector('.hdsd-straddle-flag');
      var usedPx=usedContentHeight(ca);
      var fillRatio=usedPx/Math.max(1,(ca.clientHeight||1));
      var freePx=Math.max(0,(ca.clientHeight||0)-usedPx);
      var nextPg=pages[idx+1]||null;
      var nextChunkPx=chunkHeightFromNext(nextPg);
      var b1=pg.querySelector('.hdsd-boundary-flag');
      // Keep a safety margin for CSS margins/border/pixel rounding.
      var canPullUp=!isProtectedPage(pg)&&!isProtectedPage(nextPg)&&Number.isFinite(nextChunkPx)&&nextChunkPx>=32&&nextChunkPx<=Math.max(0,freePx-24);
      var currBody=(ca.querySelector('.fn-body')||ca.querySelector('.md-render')||ca.firstElementChild||ca);
      var nextCa=nextPg?nextPg.querySelector('.content-area'):null;
      var nextBody=nextCa?(nextCa.querySelector('.fn-body')||nextCa.querySelector('.md-render')||nextCa.firstElementChild||nextCa):null;
      var last=lastMeaningfulChild(currBody);
      var first=firstMeaningfulChild(nextBody);
      var lastTxt=last?((last.textContent||'').replace(/\s+/g,' ').trim()):'';
      var boundaryType='';
      var is03c=document.body&&document.body.getAttribute('data-hdsd-doc')==='hdsd-03';
      if(last&&first&&!isProtectedPage(pg)&&!isProtectedPage(nextPg)){
        var lastIsHeading=/^H[2-3]$/i.test(last.tagName||'');
        var lastIsLead=isLeadInText(lastTxt);
        var firstIsTable=(first.tagName==='TABLE');
        var firstIsMermaid=isMermaidBlock(first);
        if(lastIsLead&&(firstIsMermaid||firstIsTable))boundaryType='lead-in';
        else if(lastIsHeading&&!isContinuationHeading(lastTxt)&&(firstIsTable||firstIsMermaid))boundaryType='heading';
      }
      var overflowEps=2;
      if(over>overflowEps){
        flagged.push({page:pg.getAttribute('data-pg'),overflowPx:over});
        pg.setAttribute('data-overflow','1');
        if(!badge){
          badge=document.createElement('div');
          badge.className='hdsd-overflow-flag';
          badge.style.cssText='position:absolute;top:6px;right:10px;background:#b91c1c;color:#fff;font:600 10px/1.2 Segoe UI,Arial;padding:2px 6px;border-radius:999px;z-index:9;';
          pg.appendChild(badge);
        }
        badge.textContent='OVERFLOW '+Math.round(over)+'px';
      }else{
        pg.removeAttribute('data-overflow');
        if(badge)badge.remove();
      }
      // Only flag underfill when next chunk can truly fit into remaining space.
      if(fillRatio<0.78&&canPullUp&&nextChunkPx<=Math.max(0,freePx-40)){
        underfilled.push({
          page:pg.getAttribute('data-pg'),
          fillRatio:Math.round(fillRatio*100)/100,
          usedPx:Math.round(usedPx),
          freePx:Math.round(freePx),
          nextChunkPx:Math.round(nextChunkPx),
        });
        pg.setAttribute('data-underfill','1');
        if(!underBadge){
          underBadge=document.createElement('div');
          underBadge.className='hdsd-underfill-flag';
          underBadge.style.cssText='position:absolute;top:6px;left:10px;background:#b45309;color:#fff;font:600 10px/1.2 Segoe UI,Arial;padding:2px 6px;border-radius:999px;z-index:9;';
          pg.appendChild(underBadge);
        }
        underBadge.textContent='UNDERFILL '+Math.round(fillRatio*100)+'% | fit '+Math.round(nextChunkPx)+'px';
      }else{
        pg.removeAttribute('data-underfill');
        if(underBadge)underBadge.remove();
      }
      var h03b=is03c;
      var shotH=h03b?firstScreenshotBlockHeight(nextPg):0;
      var fullLeadTooTall=Number.isFinite(nextChunkPx)&&nextChunkPx>Math.max(0,freePx-20);
      var shotAloneFits=shotH>=40&&shotH<=Math.max(0,freePx-24);
      if(h03b&&!isProtectedPage(pg)&&!isProtectedPage(nextPg)&&fillRatio<0.92&&fullLeadTooTall&&shotAloneFits&&nextChunkPx>shotH+15){
        straddle.push({page:pg.getAttribute('data-pg'),fillRatio:Math.round(fillRatio*100)/100,shotPx:Math.round(shotH),leadPx:Math.round(nextChunkPx),freePx:Math.round(freePx)});
        pg.setAttribute('data-straddle','1');
        if(!stBadge){
          stBadge=document.createElement('div');
          stBadge.className='hdsd-straddle-flag';
          stBadge.style.cssText='position:absolute;top:26px;left:10px;background:#6b21a8;color:#fff;font:600 9px/1.2 Segoe UI,Arial;padding:2px 6px;border-radius:999px;z-index:9;';
          pg.appendChild(stBadge);
        }
        stBadge.textContent='STRADDLE shot '+Math.round(shotH)+' / lead '+Math.round(nextChunkPx);
      }else{
        pg.removeAttribute('data-straddle');
        if(stBadge)stBadge.remove();
      }
      if(boundaryType){
        boundaryOrphans.push({
          page:pg.getAttribute('data-pg'),
          type:boundaryType,
          title:lastTxt,
          nextKind:(first&&first.tagName)||'unknown'
        });
        pg.setAttribute('data-boundary-orphan','1');
        if(!b1){
          b1=document.createElement('div');
          b1.className='hdsd-boundary-flag';
          b1.style.cssText='position:absolute;top:6px;right:10px;background:#7c2d12;color:#fff;font:600 10px/1.2 Segoe UI,Arial;padding:2px 6px;border-radius:999px;z-index:9;';
          pg.appendChild(b1);
        }
        b1.textContent='BOUNDARY '+boundaryType.toUpperCase();
      }else{
        pg.removeAttribute('data-boundary-orphan');
        if(b1)b1.remove();
      }
      if(!SHOW_VISUAL_FLAGS){
        if(badge)badge.remove();
        if(underBadge)underBadge.remove();
        if(b1)b1.remove();
        if(stBadge)stBadge.remove();
      }
    });
    window.__hdsdOverflowPages=flagged;
    window.__hdsdUnderfillPages=underfilled;
    window.__hdsdBoundaryOrphanPages=boundaryOrphans;
    window.__hdsdStraddlePages=straddle;
    if(AUDIT_LAYOUT_LOG){
      if(flagged.length){
        console.warn('[HDSD_OVERFLOW]', flagged);
      }else{
        console.info('[HDSD_OVERFLOW] none');
      }
      if(underfilled.length){
        console.warn('[HDSD_UNDERFILL]', underfilled);
      }else{
        console.info('[HDSD_UNDERFILL] none');
      }
      if(boundaryOrphans.length){
        console.warn('[HDSD_BOUNDARY_ORPHAN]', boundaryOrphans);
      }else{
        console.info('[HDSD_BOUNDARY_ORPHAN] none');
      }
      if(straddle.length){
        console.warn('[HDSD_STRADDLE]', straddle);
      }else{
        console.info('[HDSD_STRADDLE] none');
      }
    }
    return flagged;
  }
  function squeezeOverflowMermaid(){
    var flagged=auditOverflowPages();
    if(!flagged.length)return;
    flagged.forEach(function(item){
      var pg=document.querySelector('.doc-page[data-pg=\"'+item.page+'\"]');
      if(!pg)return;
      var ca=pg.querySelector('.content-area');
      var svgs=[].slice.call(pg.querySelectorAll('.mermaid svg'));
      if(!ca||!svgs.length)return;
      var is03=document.body&&document.body.getAttribute('data-hdsd-doc')==='hdsd-03';
      var ratio=Math.max(is03?0.31:0.78,Math.min(0.98,(ca.clientHeight-4)/Math.max(ca.clientHeight+1,ca.scrollHeight)));
      svgs.forEach(function(svg){
        var w=parseFloat(svg.getAttribute('width'))||svg.clientWidth||800;
        var h=parseFloat(svg.getAttribute('height'))||svg.clientHeight||500;
        var nw=Math.max(200,Math.floor(w*ratio));
        var nh=Math.max(120,Math.floor(h*ratio));
        svg.setAttribute('width',String(nw));
        svg.setAttribute('height',String(nh));
        svg.style.width=nw+'px';
        svg.style.height=nh+'px';
      });
    });
    setTimeout(auditOverflowPages,120);
  }
  window.__squeezeOverflowMermaidHd=squeezeOverflowMermaid;
  function compactUnderfilledPages(){
    function usedContentHeight(ca){
      var body=(ca.querySelector('.fn-body')||ca.querySelector('.md-render')||ca.firstElementChild||ca);
      if(!body)return 0;
      var caRect=ca.getBoundingClientRect();
      var maxBottom=0;
      var nodes=[].slice.call(body.children||[]);
      if(!nodes.length){
        var r0=body.getBoundingClientRect();
        return Math.max(0,r0.bottom-caRect.top);
      }
      nodes.forEach(function(el){
        var txt=((el.textContent||'').replace(/\s+/g,' ').trim());
        var meaningful=txt.length>0||el.querySelector('table,svg,.mermaid,img,figure,ol,ul,blockquote,h1,h2,h3,h4,p');
        if(!meaningful)return;
        var r=el.getBoundingClientRect();
        maxBottom=Math.max(maxBottom,r.bottom-caRect.top);
      });
      return Math.max(0,maxBottom);
    }
    function bodyOf(pg){
      var ca=pg&&pg.querySelector('.content-area');
      if(!ca)return null;
      return ca.querySelector('.fn-body')||ca.querySelector('.md-render')||ca.firstElementChild||ca;
    }
    function isDoc(pg){
      return !!(pg&&pg.classList&&pg.classList.contains('doc-page')&&pg.getAttribute('data-pg')!=='0');
    }
    function isProtectedPage(pg){
      if(!pg)return false;
      // Keep cover/TOC/front-matter stable; never compact across these pages.
      if(pg.querySelector('.toc-table,.toc-title'))return true;
      var ca=pg.querySelector('.content-area');
      if(!ca)return false;
      var txt=((ca.textContent||'').replace(/\s+/g,' ').trim()||'').toLowerCase();
      return txt.indexOf('mục lục')===0;
    }
    function moveOrphanHeadingDown(curr,next){
      var cb=bodyOf(curr), nb=bodyOf(next);
      if(!cb||!nb)return false;
      var kids=[].slice.call(cb.children||[]).filter(function(el){
        var txt=((el.textContent||'').replace(/\s+/g,' ').trim());
        return txt.length>0||el.querySelector('table,svg,.mermaid,img,figure,ol,ul,blockquote,h1,h2,h3,h4,p');
      });
      if(!kids.length)return false;
      var last=kids[kids.length-1];
      if(!/^H[1-4]$/i.test(last.tagName||''))return false;
      nb.insertBefore(last,nb.firstChild);
      if(isOverflow(next)){
        cb.appendChild(last);
        return false;
      }
      return true;
    }
    function isDiagramLeadIn(el){
      if(!el)return false;
      var txt=((el.textContent||'').replace(/\s+/g,' ').trim()||'').toLowerCase();
      if(!txt)return false;
      return txt==='sequence diagram:'||txt==='sequence diagram'||
        txt==='sơ đồ trình tự:'||txt==='sơ đồ trình tự'||
        txt==='lưu đồ xử lý:'||txt==='lưu đồ xử lý';
    }
    function moveDiagramLeadInDown(curr,next){
      var cb=bodyOf(curr), nb=bodyOf(next);
      if(!cb||!nb)return false;
      var currKids=[].slice.call(cb.children||[]).filter(function(el){
        var txt=((el.textContent||'').replace(/\s+/g,' ').trim());
        return txt.length>0||el.querySelector('table,svg,.mermaid,img,figure,ol,ul,blockquote,h1,h2,h3,h4,p');
      });
      if(!currKids.length)return false;
      var last=currKids[currKids.length-1];
      if(!isDiagramLeadIn(last))return false;
      var nextFirst=nb.firstElementChild;
      var hasMermaid=!!(nextFirst&&(nextFirst.classList&&nextFirst.classList.contains('mermaid')||nextFirst.querySelector&&nextFirst.querySelector('.mermaid,svg')));
      if(!hasMermaid)return false;
      nb.insertBefore(last,nb.firstChild);
      if(isOverflow(next)){
        cb.appendChild(last);
        return false;
      }
      return true;
    }
    function isOverflow(pg){
      var ca=pg&&pg.querySelector('.content-area');
      if(!ca)return false;
      return (ca.scrollHeight||0)>(ca.clientHeight||0)+1;
    }
    function isScreenshotLike(el){
      if(!el)return false;
      if(el.classList&&el.classList.contains('fn-screenshot'))return true;
      if(el.tagName==='IMG')return true;
      if(el.tagName==='FIGURE'&&el.querySelector&&el.querySelector('img'))return true;
      return !!(el.querySelector&&el.querySelector('.fn-screenshot,img'));
    }
    function nodeHeight(el){
      return Math.max(0,(el&&el.getBoundingClientRect&&el.getBoundingClientRect().height)||0);
    }
    function collectMovableLeadSet(nextBody, freePx){
      if(!nextBody)return [];
      var meaningful=[].slice.call(nextBody.children||[]).filter(function(el){
        var txt=((el.textContent||'').replace(/\s+/g,' ').trim());
        return txt.length>0||el.querySelector('table,svg,.mermaid,img,figure,ol,ul,blockquote,h1,h2,h3,h4,p');
      });
      if(!meaningful.length)return [];
      var first=meaningful[0];
      var firstH=nodeHeight(first);
      if(firstH<1)return [];
      var room=Math.max(0,freePx-20);
      if(room<42)return [];
      var second=meaningful[1]||null;
      if(isScreenshotLike(first)&&firstH<=room)return [first];
      if(/^H[2-4]$/i.test(first.tagName||'')&&second){
        var secondH=nodeHeight(second);
        var secondGood=(second.tagName==='TABLE')||isScreenshotLike(second)||isMermaidBlock(second);
        if(secondGood&&firstH+secondH<=room)return [first,second];
      }
      if((first.tagName==='TABLE'||isMermaidBlock(first))&&firstH<=Math.min(room,760))return [first];
      if(firstH<=Math.min(room,260))return [first];
      return [];
    }
    function tableSig(t){
      var h=t&&t.querySelector('thead');
      return ((h?h.textContent:'')||'').replace(/\s+/g,' ').trim().toLowerCase();
    }
    function unwrapTableHolder(el){
      if(!el)return null;
      if(el.tagName==='TABLE')return el;
      if(el.classList&&el.classList.contains('hdsd-boundary-group')){
        var t=el.querySelector(':scope > table');
        return t||null;
      }
      return null;
    }
    function moveTableRowsUp(curr,next){
      var cb=bodyOf(curr), nb=bodyOf(next);
      if(!cb||!nb)return false;
      var lastHost=cb.lastElementChild, firstHost=nb.firstElementChild;
      var last=unwrapTableHolder(lastHost), first=unwrapTableHolder(firstHost);
      if(!last||!first)return false;
      if(!tableSig(last)||tableSig(last)!==tableSig(first))return false;
      var ct=last.tBodies&&last.tBodies.length?last.tBodies[0]:null;
      var nt=first.tBodies&&first.tBodies.length?first.tBodies[0]:null;
      if(!ct||!nt)return false;
      var rows=[].slice.call(nt.querySelectorAll(':scope > tr'));
      var moved=0;
      for(var i=0;i<rows.length;i++){
        var r=rows[i];
        ct.appendChild(r);
        if(isOverflow(curr)){
          nt.insertBefore(r,nt.firstChild);
          break;
        }
        moved++;
      }
      if(!nt.children.length){
        if(firstHost===first&&first.parentElement)first.remove();
        else if(firstHost&&firstHost.parentElement)firstHost.remove();
      }
      return moved>0;
    }
    var changed=false;
    var pages=[].slice.call(document.querySelectorAll('.doc-page[data-pg]:not([data-pg="0"])'));
    for(var i=0;i<pages.length-1;i++){
      var curr=pages[i], next=curr.nextElementSibling;
      if(!isDoc(next))continue;
      if(isProtectedPage(curr)||isProtectedPage(next))continue;
      var ca=curr.querySelector('.content-area');
      if(!ca)continue;
      var used=usedContentHeight(ca);
      var cap=Math.max(1,(ca.clientHeight||1));
      var ratio=used/cap;
      if(ratio>0.95)continue;
      var guard=0;
      while(guard<30){
        guard++;
        next=curr.nextElementSibling;
        if(!isDoc(next))break;
        var nb=bodyOf(next), cb=bodyOf(curr);
        if(!nb||!cb)break;
        if(moveDiagramLeadInDown(curr,next)){changed=true;continue;}
        if(moveOrphanHeadingDown(curr,next)){changed=true;continue;}
        if(moveTableRowsUp(curr,next)){changed=true;continue;}
        var freePx=Math.max(0,(ca.clientHeight||0)-usedContentHeight(ca));
        var moveSet=collectMovableLeadSet(nb,freePx);
        if(!moveSet.length){
          var cand=nb.firstElementChild;
          if(!cand)break;
          cb.appendChild(cand);
          if(isOverflow(curr)){
            nb.insertBefore(cand,nb.firstChild);
            break;
          }
          changed=true;
          if(!nb.children.length){next.remove();changed=true;}
          continue;
        }
        moveSet.forEach(function(el){cb.appendChild(el);});
        if(isOverflow(curr)){
          for(var ri=moveSet.length-1;ri>=0;ri--){
            nb.insertBefore(moveSet[ri],nb.firstChild);
          }
          break;
        }
        changed=true;
        if(!nb.children.length){next.remove();changed=true;}
      }
    }
    if(changed){
      var ps=[].slice.call(document.querySelectorAll('.doc-page[data-pg]:not([data-pg="0"])'));
      ps.forEach(function(pg,idx){
        pg.setAttribute('data-pg',String(idx+1));
        var t=pg.querySelector('.ft-page');
        if(t)t.textContent='Trang '+(idx+1);
      });
    }
    return changed;
  }
  window.__compactUnderfilledPages=compactUnderfilledPages;
  function run(){
    if(!window.mermaid)return;
    try{
      window.mermaid.initialize({
        startOnLoad:false,
        securityLevel:'loose',
        theme:'default',
        themeVariables:{fontSize:'18px',fontFamily:'Segoe UI, Arial, sans-serif'}
      });
      var nodes=[].slice.call(document.querySelectorAll('.mermaid'));
      var BATCH=2;
      function applyMermaidSvgSizes(){
        var is03=document.body&&document.body.getAttribute('data-hdsd-doc')==='hdsd-03';
        var MAX_DIAGRAM_MM=230;
        var PX_PER_MM=96/25.4;
        var maxDiagramPx=Math.floor(MAX_DIAGRAM_MM*PX_PER_MM);
        document.querySelectorAll('.mermaid svg').forEach(function(svg){
          var wrap=svg.closest('.mermaid');
          var page=svg.closest('.doc-page');
          var ca=page?page.querySelector('.content-area'):null;
          var body=ca?(ca.querySelector('.fn-body')||ca):null;
          var w=(svg.viewBox&&svg.viewBox.baseVal&&svg.viewBox.baseVal.width)||parseFloat(svg.getAttribute('width'))||svg.clientWidth||800;
          var h=(svg.viewBox&&svg.viewBox.baseVal&&svg.viewBox.baseVal.height)||parseFloat(svg.getAttribute('height'))||svg.clientHeight||500;
          var mk=(wrap&&wrap.getAttribute)?(wrap.getAttribute('data-kind')||''):'';
          var rawDef=((wrap&&wrap.textContent)?String(wrap.textContent):'').trim();
          var isSeq=(mk==='sequence')||(/^sequenceDiagram\b/i.test(rawDef));
          // Sequence diagrams: enforce one uniform sizing profile across all documents.
          var targetW=isSeq
            ?(ca?Math.max(760,Math.floor((ca.clientWidth||920)*0.96)):920)
            :(ca?Math.max(560,ca.clientWidth-16):Math.max(560,svg.clientWidth||900));
          var scaleW=targetW/Math.max(1,w);
          // Natural-flow docs: prioritize readability, never shrink by page height.
          var scaleCapH=maxDiagramPx/Math.max(1,h);
          if(isSeq){
            // Match sample behavior: fixed visual profile for all sequence diagrams
            // (same width across docs), only cap max height to keep one-page fit.
            svg.removeAttribute('width');
            svg.removeAttribute('height');
            svg.style.width='96%';
            svg.style.maxWidth='96%';
            svg.style.height='auto';
            svg.style.maxHeight=maxDiagramPx+'px';
            svg.style.display='block';
            svg.style.margin='0 auto';
            if(wrap){
              wrap.style.removeProperty('height');
              wrap.style.removeProperty('max-height');
              wrap.style.removeProperty('overflow');
            }
            return;
          }
          var scale;
          scale=Math.max(1,Math.min(scaleW,2.25,scaleCapH));
          var fw=Math.max(560,Math.floor(w*scale));
          var fh=Math.max(240,Math.min(maxDiagramPx,Math.floor(h*scale)));
          svg.setAttribute('width',String(fw));
          svg.setAttribute('height',String(fh));
          svg.style.width=fw+'px';
          svg.style.height=fh+'px';
          svg.style.maxWidth='none';
          svg.style.display='block';
          svg.style.margin='0 auto';
          if(wrap){
            wrap.style.removeProperty('height');
            wrap.style.removeProperty('max-height');
            wrap.style.removeProperty('overflow');
          }
        });
      }
      function postStyle(){
        applyMermaidSvgSizes();
        var is03=document.body&&document.body.getAttribute('data-hdsd-doc')==='hdsd-03';
        var AUTO_LAYOUT=/[?&]hdsdAutoLayout=1/i.test((location&&location.search)||'')||/#hdsd-auto(?:=1)?/i.test((location&&location.hash)||'')||((document.body&&document.body.getAttribute('data-hdsd-auto-layout'))==='1');
        if(is03){
          setTimeout(function(){
            if(typeof window.__mdBridgeFitMermaid==='function'){
              requestAnimationFrame(function(){requestAnimationFrame(window.__mdBridgeFitMermaid);});
            }
          },0);
          setTimeout(applyMermaidSvgSizes,420);
          setTimeout(function(){
            applyMermaidSvgSizes();
            setTimeout(function(){
              if(typeof window.__mdBridgeFitMermaid==='function'){
                requestAnimationFrame(function(){requestAnimationFrame(window.__mdBridgeFitMermaid);});
              }
            },50);
          },900);
        }
        if(AUTO_LAYOUT){
          setTimeout(function(){
            try{
              if(compactUnderfilledPages()){
                if(typeof window.__mdBridgeFitMermaid==='function'){
                  requestAnimationFrame(function(){requestAnimationFrame(window.__mdBridgeFitMermaid);});
                }
              }
            }catch(_){}
            auditOverflowPages();
          },60);
          setTimeout(squeezeOverflowMermaid,140);
          setTimeout(squeezeOverflowMermaid,260);
          setTimeout(function(){
            try{
              if(compactUnderfilledPages()&&typeof window.__mdBridgeFitMermaid==='function'){
                requestAnimationFrame(function(){requestAnimationFrame(window.__mdBridgeFitMermaid);});
              }
            }catch(_){}
            auditOverflowPages();
          },760);
        }
      }
      function renderBatch(i){
        if(i>=nodes.length){postStyle();return;}
        var part=nodes.slice(i,i+BATCH);
        window.mermaid.run({nodes:part,suppressErrors:true})
          .catch(function(){})
          .finally(function(){
            setTimeout(function(){renderBatch(i+BATCH);},0);
          });
      }
      if(!nodes.length){postStyle();return;}
      renderBatch(0);
    }catch(_){}
  }
  window.addEventListener('load',function(){
    var AUTO_LAYOUT=/[?&]hdsdAutoLayout=1/i.test((location&&location.search)||'')||/#hdsd-auto(?:=1)?/i.test((location&&location.hash)||'')||((document.body&&document.body.getAttribute('data-hdsd-auto-layout'))==='1');
    if(!AUTO_LAYOUT)return;
    setTimeout(auditOverflowPages,140);
    setTimeout(auditOverflowPages,700);
    setTimeout(function(){
      try{
        if(compactUnderfilledPages()){
          if(typeof window.__mdBridgeFitMermaid==='function'){
            requestAnimationFrame(function(){requestAnimationFrame(window.__mdBridgeFitMermaid);});
          }
          auditOverflowPages();
        }
      }catch(_){}
    },1200);
    if(document.body&&document.body.getAttribute('data-hdsd-doc')==='hdsd-03'){
      setTimeout(function(){
        try{if(typeof window.__squeezeOverflowMermaidHd==='function')window.__squeezeOverflowMermaidHd();}catch(_){}
      },2400);
      setTimeout(function(){
        try{if(typeof window.__mdBridgeFitMermaid==='function'){
          requestAnimationFrame(function(){requestAnimationFrame(window.__mdBridgeFitMermaid);});
        }}catch(_){}
      },2900);
    }
  });
  if(window.mermaid){run();return;}
  var sc=document.createElement('script');
  sc.src='https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js';
  sc.defer=true;
  sc.onload=run;
  sc.onerror=function(){};
  document.head.appendChild(sc);
})();
</script>`;

  pieces.push(`\n${lightweightMermaidScript}\n</body>\n</html>\n`);
  return pieces.join('\n');
  } finally {
    activeChunkProfile = null;
    buildTableMaxRows = TABLE_MAX_ROWS_PER_CHUNK;
  }
}

function buildAll() {
  const prefix0 = extractDocShellPrefix();
  // Phần đuôi Mermaid từng trích từ script trong 03; bản dựng hiện chỉ nối lightweightMermaidScript
  // trong buildDocument — không còn phụ thuộc script IIFE trong file 03 (tránh hỏng khi repaginate xóa script).

  for (const cfg of DOCS) {
    const full = buildDocument(cfg, prefix0);
    fs.writeFileSync(cfg.out, full, 'utf8');
    console.log('Wrote', path.relative(root, cfg.out), `(${Math.round(full.length / 1024)} KB)`);
  }
  console.log('[build_hdsd_md_html] repaginate disabled: HTML uses BRD-style natural flow layout.');
}

buildAll();
