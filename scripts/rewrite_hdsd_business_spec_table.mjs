import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const target = path.join(root, 'document_HDSD', '02_Tai_lieu_nghiep_vu.md');

function inferMeaning(msg) {
  const t = msg.toLowerCase();
  if (/^yêu cầu /.test(t)) return 'Người dùng gửi yêu cầu nghiệp vụ vào hệ thống';
  if (/xác thực/.test(t)) return 'Hệ thống kiểm tra định danh và phiên đăng nhập';
  if (/phân quyền|quyền/.test(t)) return 'Hệ thống kiểm tra quyền thực hiện chức năng';
  if (/truy vấn dữ liệu/.test(t)) return 'Hệ thống đọc dữ liệu để đối soát điều kiện';
  if (/trả kết quả tra cứu dữ liệu/.test(t)) return 'DB trả dữ liệu để hệ thống quyết định nhánh xử lý';
  if (/phản hồi lỗi/.test(t)) return 'Hệ thống trả lỗi nghiệp vụ cho người dùng';
  if (/trả kết quả thành công/.test(t)) return 'Hệ thống trả kết quả thành công cho người dùng';
  if (/ghi dữ liệu mới|tạo /.test(t)) return 'Hệ thống ghi bản ghi mới theo quy tắc nghiệp vụ';
  if (/cập nhật/.test(t)) return 'Hệ thống cập nhật dữ liệu theo trạng thái nghiệp vụ';
  if (/xóa dữ liệu/.test(t)) return 'Hệ thống loại bỏ dữ liệu theo quy định';
  return 'Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng';
}

function inferApiFn(msg) {
  const t = msg.trim();
  const http = t.match(/^(GET|POST|PUT|PATCH|DELETE)\s+(\S+)/i);
  if (http) return `${http[1].toUpperCase()} ${http[2]} / API endpoint`;
  if (/^yêu cầu tạo đơn vị tổ chức$/i.test(t)) return 'POST /api/org-units / createOrgUnit()';
  if (/^yêu cầu cập nhật đơn vị tổ chức$/i.test(t)) return 'PATCH /api/org-units/:id / updateOrgUnit()';
  if (/^yêu cầu vô hiệu hóa đơn vị tổ chức$/i.test(t)) return 'PATCH /api/org-units/:id/deactivate / deactivateOrgUnit()';
  if (/^yêu cầu di chuyển đơn vị tổ chức$/i.test(t)) return 'PATCH /api/org-units/:id/move / moveOrgUnit()';
  if (/^yêu cầu tra cứu đơn vị tổ chức$/i.test(t)) return 'GET /api/org-units / getOrgTree()';
  if (/truy vấn dữ liệu|trả kết quả tra cứu dữ liệu/i.test(t)) return 'Repository/ORM query nội bộ';
  return 'Service nghiệp vụ nội bộ';
}

function inferValidation(msg) {
  const t = msg.toLowerCase();
  if (/xác thực/.test(t)) return 'Token/JWT hợp lệ và còn hạn';
  if (/phân quyền/.test(t)) return 'Đúng role/permission theo chức năng';
  if (/không tìm thấy/.test(t)) return 'Bản ghi tham chiếu bắt buộc phải tồn tại';
  if (/xung đột/.test(t)) return 'Không vi phạm ràng buộc unique hoặc rule trùng';
  if (/dữ liệu đầu vào/.test(t)) return 'Payload đúng schema + rule nghiệp vụ';
  if (/truy vấn dữ liệu/.test(t)) return 'Điều kiện lọc đúng theo ngữ cảnh nghiệp vụ';
  return 'Áp dụng rule nghiệp vụ của chức năng';
}

function inferDbImpact(msg) {
  const t = msg.toLowerCase();
  if (/đơn vị tổ chức|org/.test(t)) return 'org_units.*';
  if (/người dùng|user/.test(t)) return 'users.*';
  if (/lĩnh vực|domain/.test(t)) return 'org_unit_domains.domainId';
  if (/truy vấn dữ liệu|trả kết quả tra cứu dữ liệu/.test(t)) return 'Các bảng nghiệp vụ liên quan của chức năng';
  if (/phản hồi lỗi|xác thực|phân quyền/.test(t)) return 'Không tác động DB trực tiếp';
  return 'Theo bảng nghiệp vụ của chức năng';
}

function parseSequenceRows(sectionText) {
  const m = sectionText.match(/```mermaid\s*([\s\S]*?)```/i);
  if (!m) return [];
  const lines = m[1].split(/\r?\n/);
  const rows = [];
  let i = 1;
  for (const ln of lines) {
    const mm = ln.match(/^\s*[A-Za-z0-9_]+\s*[-]+>>\s*[A-Za-z0-9_]+\s*:\s*(.+)$/);
    if (!mm) continue;
    const msg = mm[1].trim();
    if (!msg) continue;
    rows.push({ idx: i++, msg });
  }
  return rows;
}

function buildBusinessTable(rows) {
  if (!rows.length) return '_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._';
  const header = [
    '| # | Bước trên Sequence | Ý nghĩa bước | API/Function tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |',
    '|---|---|---|---|---|---|',
  ];
  const body = rows.map((r) => {
    return `| ${r.idx} | ${r.msg} | ${inferMeaning(r.msg)} | ${inferApiFn(r.msg)} | ${inferValidation(r.msg)} | ${inferDbImpact(r.msg)} |`;
  });
  return `${header.join('\n')}\n${body.join('\n')}`;
}

function rewriteSection(sectionText) {
  const rows = parseSequenceRows(sectionText);
  const table = buildBusinessTable(rows);
  const businessBlock = `**Đặc tả nghiệp vụ:**\n\n${table}\n`;

  let out = sectionText;
  const stepBlockRe = /\*\*Đặc tả bước xử lý:\*\*[\s\S]*?(?=(\n\*\*Đặc tả trường dữ liệu(?:\s*\(có thể cập nhật\))?:\*\*|\n---\n|\n####\s+FR-|\n###\s+FR-|$))/i;
  if (stepBlockRe.test(out)) {
    out = out.replace(stepBlockRe, businessBlock);
  } else {
    out = out.replace(/(```mermaid[\s\S]*?```)\s*/i, `$1\n\n${businessBlock}\n`);
  }

  const fieldBlockRe = /\n\*\*Đặc tả trường dữ liệu(?:\s*\(có thể cập nhật\))?:\*\*[\s\S]*?(?=(\n---\n|\n####\s+FR-|\n###\s+FR-|$))/gi;
  out = out.replace(fieldBlockRe, '\n');
  return out;
}

function rewriteDocument(md) {
  const parts = md.split(/\n(?=####\s+FR-)/g);
  if (!parts.length) return md;
  const head = parts[0];
  const rest = parts.slice(1).map(rewriteSection);
  return [head, ...rest].join('\n');
}

const md = fs.readFileSync(target, 'utf8');
const next = rewriteDocument(md);
fs.writeFileSync(target, next, 'utf8');
console.log('Rewrote business spec tables in', path.relative(root, target));
