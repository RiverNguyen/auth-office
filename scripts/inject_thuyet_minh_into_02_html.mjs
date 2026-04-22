import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const htmlPath = path.join(root, 'document_HDSD', '02_Tai_lieu_nghiep_vu.html');
const explainPath = path.join(root, 'document_HDSD', '02_Thuyet_minh_quy_trinh_tat_ca_chuc_nang.md');

const html = fs.readFileSync(htmlPath, 'utf8');
const explain = fs.readFileSync(explainPath, 'utf8');

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseExplain(md) {
  const re = /^###\s+(FR-[A-Z]+-\d{3}\s+—\s+.+)$/gm;
  const hits = [...md.matchAll(re)];
  const map = new Map();
  for (let i = 0; i < hits.length; i++) {
    const title = hits[i][1].trim();
    const start = hits[i].index;
    const end = i + 1 < hits.length ? hits[i + 1].index : md.length;
    const chunk = md.slice(start, end);
    const actor = (chunk.match(/\*\*Tác nhân chính:\*\*\s*(.+)/) || [,'Người dùng nghiệp vụ'])[1].trim();
    const action = (chunk.match(/\*\*Action nghiệp vụ:\*\*\s*(.+)/) || [,'Thực hiện tác vụ theo chức năng'])[1].trim();

    const flowBlock = (chunk.match(/\*\*Luồng xử lý theo từng bước\*\*([\s\S]*?)\n\*\*Các case Validation\*\*/) || [,''])[1]
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => /^\d+\.\s+/.test(s))
      .slice(0, 12);

    const valBlock = (chunk.match(/\*\*Các case Validation\*\*([\s\S]*?)\n\*\*Nhánh if\/else\*\*/) || [,''])[1]
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s.startsWith('- '))
      .slice(0, 8);

    const branchBlock = (chunk.match(/\*\*Nhánh if\/else\*\*([\s\S]*?)\n\*\*Case Success\*\*/) || [,''])[1]
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s.startsWith('- '))
      .slice(0, 5);

    const failBlock = (chunk.match(/\*\*Case Fail \/ Error\*\*([\s\S]*?)\n\*\*Danh sách lỗi rút ra từ sequence\*\*/) || [,''])[1]
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s.startsWith('- '))
      .slice(0, 8);

    const flowHtml = flowBlock.length ? `<ol>${flowBlock.map((s) => `<li>${esc(s.replace(/^\d+\.\s+/, ''))}</li>`).join('')}</ol>` : '<p>Chưa có luồng chi tiết.</p>';
    const valHtml = valBlock.length ? `<ul>${valBlock.map((s) => `<li>${esc(s.slice(2))}</li>`).join('')}</ul>` : '<p>Chưa khai báo.</p>';
    const branchHtml = branchBlock.length ? `<ul>${branchBlock.map((s) => `<li>${esc(s.slice(2))}</li>`).join('')}</ul>` : '<p>Không có nhánh rõ ràng.</p>';
    const failHtml = failBlock.length ? `<ul>${failBlock.map((s) => `<li>${esc(s.slice(2))}</li>`).join('')}</ul>` : '<p>Chưa khai báo.</p>';

    map.set(title, `
<div class="tm-seq-explain">
  <p><strong>Thuyết minh quy trình (từ Sequence):</strong></p>
  <p><strong>Tác nhân:</strong> ${esc(actor)}</p>
  <p><strong>Action:</strong> ${esc(action)}</p>
  <p><strong>Luồng xử lý:</strong></p>${flowHtml}
  <p><strong>Validation:</strong></p>${valHtml}
  <p><strong>Nhánh if/else:</strong></p>${branchHtml}
  <p><strong>Fail/Error:</strong></p>${failHtml}
</div>`);
  }
  return map;
}

const explainMap = parseExplain(explain);

let out = html.replace('</style>', `
.tm-seq-explain{margin:8px 0 12px;padding:8px 10px;border:1px dashed #9aa5b1;background:#f9fafb;font-size:12px;line-height:1.45;}
.tm-seq-explain p{margin:4px 0;}
.tm-seq-explain ol,.tm-seq-explain ul{margin:4px 0 6px 18px;padding:0;}
.tm-seq-explain li{margin:2px 0;}
</style>`);

for (const [title, htmlBlock] of explainMap.entries()) {
  const titleEsc = title
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\s+/g, '\\s+');
  const re = new RegExp(`(<h4[^>]*>${titleEsc}<\\/h4>[\\s\\S]*?<p><strong>Sequence Diagram:<\\/strong><\\/p>[\\s\\S]*?<\\/div>)`, 'm');
  out = out.replace(re, `$1\n${htmlBlock}`);
}

fs.writeFileSync(htmlPath, out, 'utf8');
console.log('Injected sequence explanations into', path.relative(root, htmlPath));
