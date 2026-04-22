/**
 * Nhận diện Mermaid swimlane pool (SRS) → HTML/CSS 3 cột ngang (Người dùng | Web | API).
 * Dùng trong build_hdsd_md_html.mjs (không cần Mermaid render cho khối này).
 */
import { extractNodeLabel, extractApiLabelsFromDiagram } from './activity_swimlane_utils.mjs';

function escHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function stripLeadingMermaidInit(s) {
  return s.replace(/^%%\{init:[\s\S]*?\}%%\s*/m, '').trim();
}

/** Chỉ khớc sơ đồ swimlane do activity_swimlane_utils sinh (có comment đặc trưng). */
export function parseSwimlanePoolMermaid(txt) {
  const t = stripLeadingMermaidInit(String(txt || '').trim());
  if (!/^flowchart\s+TB\b/i.test(t)) return null;
  if (!/Swimlane pool \(Người dùng/i.test(t)) return null;
  if (!/subgraph\s+U\[/i.test(t) || !/subgraph\s+W\[/i.test(t) || !/subgraph\s+P\[/i.test(t)) return null;
  if (!/\buStart\b/i.test(t)) return null;

  const webLabel = extractNodeLabel(t, 'w1');
  if (webLabel == null) return null;

  let apiSteps = extractApiLabelsFromDiagram(t).filter(Boolean);
  if (!apiSteps.length) return null;

  return { webLabel, apiSteps };
}

function nodeTask(text) {
  return `<div class="hdsd-swim-node hdsd-swim-node--task">${escHtml(text)}</div>`;
}

function vline() {
  return '<div class="hdsd-swim-vline" aria-hidden="true"></div>';
}

export function buildSwimlanePoolFigureInnerHtml(webLabel, apiSteps) {
  const userStack = [
    '<div class="hdsd-swim-node hdsd-swim-node--start"><span class="hdsd-swim-node__dot" aria-hidden="true"></span><span class="hdsd-swim-node__start-txt">Bắt đầu</span></div>',
    vline(),
    nodeTask('Thao tác trên giao diện theo use case'),
    vline(),
    nodeTask('Xác nhận và gửi yêu cầu'),
  ].join('');

  const webStack = nodeTask(webLabel);

  const apiParts = [];
  for (let i = 0; i < apiSteps.length; i++) {
    apiParts.push(nodeTask(apiSteps[i]));
    apiParts.push(vline());
  }
  apiParts.push(
    '<div class="hdsd-swim-node hdsd-swim-node--end"><span class="hdsd-swim-node__end-ring" aria-hidden="true"></span><span class="hdsd-swim-node__end-txt">Kết thúc</span></div>',
  );
  const apiStack = apiParts.join('');

  return `<div class="hdsd-swimlane-pool__grid" role="presentation">
  <section class="hdsd-swimlane" data-lane="user" aria-label="Người dùng">
    <header class="hdsd-swimlane__title">Người dùng</header>
    <div class="hdsd-swimlane__stack">${userStack}</div>
  </section>
  <div class="hdsd-swim-arrow" aria-hidden="true">→</div>
  <section class="hdsd-swimlane" data-lane="web" aria-label="Web">
    <header class="hdsd-swimlane__title">Web (client)</header>
    <div class="hdsd-swimlane__stack">${webStack}</div>
  </section>
  <div class="hdsd-swim-arrow" aria-hidden="true">→</div>
  <section class="hdsd-swimlane" data-lane="api" aria-label="API">
    <header class="hdsd-swimlane__title">API (server)</header>
    <div class="hdsd-swimlane__stack">${apiStack}</div>
  </section>
</div>`;
}

/** Ước lượng “chiều cao” cho rule tách trang (tương đương số dòng Mermaid cũ). */
export function swimlanePoolEstimatedLines(apiSteps) {
  return Math.min(90, 8 + apiSteps.length * 3);
}
