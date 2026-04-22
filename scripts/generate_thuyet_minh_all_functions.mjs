import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const src = path.join(root, 'document_HDSD', '02_Tai_lieu_nghiep_vu.md');
const out = path.join(root, 'document_HDSD', '02_Thuyet_minh_quy_trinh_tat_ca_chuc_nang.md');

const text = fs.readFileSync(src, 'utf8');

function getSections(md) {
  const re = /^####\s+(FR-[A-Z]+-[0-9]{3}\s+—\s+.+)$/gm;
  const hits = [...md.matchAll(re)];
  const sections = [];
  for (let i = 0; i < hits.length; i++) {
    const start = hits[i].index;
    const end = i + 1 < hits.length ? hits[i + 1].index : md.length;
    sections.push({ title: hits[i][1].trim(), body: md.slice(start, end) });
  }
  return sections;
}

function pickActor(section) {
  const m = section.match(/\|\s*\*\*Actor\*\*\s*\|\s*([^|]+)\|/i);
  return m ? m[1].trim() : 'Người dùng nghiệp vụ';
}

function pickMainFlow(section) {
  const m = section.match(/\*\*Luồng chính:\*\*\s*([^\n]+)/i);
  return m ? m[1].trim() : '';
}

function parseStepTable(section) {
  const lines = section.split(/\r?\n/);
  const start = lines.findIndex((l) => /^\|\s*#\s*\|\s*Bước\s*\|/i.test(l));
  if (start < 0) return [];
  const steps = [];
  for (let i = start + 2; i < lines.length; i++) {
    const ln = lines[i];
    if (!ln.startsWith('|')) break;
    const cols = ln
      .split('|')
      .slice(1, -1)
      .map((s) => s.trim());
    if (cols.length < 6) continue;
    const [idx, step, comp, cond, result, err] = cols;
    if (!idx || idx === '---') continue;
    steps.push({ idx, step, comp, cond, result, err });
  }
  return steps;
}

function parseFieldTable(section) {
  const lines = section.split(/\r?\n/);
  const start = lines.findIndex((l) => /^\|\s*Trường\s*\|\s*Bảng\.Cột\s*\|/i.test(l));
  if (start < 0) return [];
  const rows = [];
  for (let i = start + 2; i < lines.length; i++) {
    const ln = lines[i];
    if (!ln.startsWith('|')) break;
    const cols = ln
      .split('|')
      .slice(1, -1)
      .map((s) => s.trim());
    if (cols.length < 6) continue;
    const [field, column, type, required, validation, error] = cols;
    if (!field || field === '---') continue;
    rows.push({ field, column, type, required, validation, error });
  }
  return rows;
}

function extractDbImpactFromText(text) {
  const t = String(text || '');
  const tables = new Set();
  const known = [
    'org_units',
    'org_unit_domains',
    'users',
    'roles',
    'permissions',
    'delegations',
    'positions',
    'domains',
    'categories',
    'documents',
    'document_files',
    'workflows',
    'workflow_steps',
    'workflow_actions',
    'case_steps',
    'audit_logs',
    'notifications',
    'reports',
  ];
  for (const k of known) {
    if (new RegExp(`\\b${k}\\b`, 'i').test(t)) tables.add(k);
  }
  const paren = [...t.matchAll(/\(([^()]+)\)/g)].map((m) => m[1]);
  for (const seg of paren) {
    const c = seg.trim();
    if (/^[a-z_][a-z0-9_]*(\s|$)/i.test(c)) {
      const nm = c.split(/\s+/)[0];
      if (/^[a-z_][a-z0-9_]*$/i.test(nm)) tables.add(nm.toLowerCase());
    }
  }
  if (!tables.size) return 'Không tác động DB trực tiếp';
  return [...tables]
    .slice(0, 3)
    .map((tb) => `${tb}.*`)
    .join(', ');
}

function inferBusinessMeaning(message) {
  const m = String(message || '').trim();
  if (/^\s*(GET|POST|PUT|PATCH|DELETE)\b/i.test(m)) return `Tiếp nhận yêu cầu API: ${m}`;
  if (/xác thực|jwt|token/i.test(m)) return 'Kiểm tra định danh và phiên đăng nhập hợp lệ';
  if (/quyền|role|permission/i.test(m)) return 'Kiểm tra quyền nghiệp vụ của người thực hiện';
  if (/validate|hợp lệ|kiểm tra/i.test(m)) return 'Thực hiện kiểm tra điều kiện/ràng buộc đầu vào';
  if (/find|query|tra cứu/i.test(m)) return 'Tra cứu dữ liệu phục vụ xử lý';
  if (/create|insert|ghi dữ liệu mới|tạo/i.test(m)) return 'Tạo mới dữ liệu nghiệp vụ';
  if (/update|cập nhật/i.test(m)) return 'Cập nhật dữ liệu nghiệp vụ';
  if (/delete|remove|xóa/i.test(m)) return 'Xóa dữ liệu theo quy tắc nghiệp vụ';
  if (/conflict|trùng|xung đột/i.test(m)) return 'Phát hiện xung đột dữ liệu và chặn xử lý';
  if (/not.?found|không tìm thấy/i.test(m)) return 'Phát hiện thiếu dữ liệu bắt buộc';
  if (/forbidden|401|403|404|409|400/i.test(m)) return 'Trả phản hồi lỗi theo quy ước API';
  if (/log|audit/i.test(m)) return 'Ghi nhận vết kiểm toán nghiệp vụ';
  return 'Thực hiện bước xử lý nghiệp vụ theo luồng chức năng';
}

function inferApiAndFunction(message) {
  const t = String(message || '').trim();
  const http = t.match(/^\s*(GET|POST|PUT|PATCH|DELETE)\s+([^\s]+)/i);
  if (http) return `${http[1].toUpperCase()} ${http[2]} / API endpoint`;
  const fn = t.match(/\b([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/);
  if (fn) return `Nội bộ hệ thống / ${fn[1]}()`;
  if (/findUnique|findMany|createMany|create|update|delete|remove/i.test(t)) {
    const op = t.match(/\b(findUnique|findMany|createMany|create|update|delete|remove)\b/i);
    return `Truy cập dữ liệu / ${op ? op[1] : 'query'}()`;
  }
  return 'Theo service nghiệp vụ / Theo hàm xử lý nội bộ';
}

function inferValidationHighlight(message) {
  const t = String(message || '').trim();
  if (/401|unauthorized|jwt|token/i.test(t)) return 'Bắt buộc token hợp lệ, còn hạn';
  if (/403|forbidden|quyền|permission|role/i.test(t)) return 'Bắt buộc đúng quyền theo chức năng';
  if (/404|not.?found|không tìm thấy/i.test(t)) return 'Bản ghi tham chiếu phải tồn tại';
  if (/409|conflict|trùng|xung đột/i.test(t)) return 'Không được vi phạm ràng buộc unique/nghiệp vụ';
  if (/400|bad request|validation|validate|dữ liệu đầu vào/i.test(t)) return 'Dữ liệu đầu vào đúng schema + rule nghiệp vụ';
  if (/500|exception/i.test(t)) return 'Xử lý an toàn lỗi hệ thống, rollback khi cần';
  if (/active|inactive|status/i.test(t)) return 'Kiểm tra trạng thái bản ghi trước khi xử lý';
  return 'Tuân thủ các rule nghiệp vụ của chức năng';
}

function inferComponentFromActors(from, to) {
  const s = `${from} ${to}`.toLowerCase();
  if (/\bdb\b|database|csdl/.test(s)) return 'Cơ sở dữ liệu';
  return 'Hệ thống';
}

function inferResultFromMessage(msg) {
  const m = msg.toLowerCase();
  if (/phản hồi lỗi/.test(m)) return 'Trả lỗi cho người dùng';
  if (/trả kết quả|thành công/.test(m)) return 'Trả kết quả thành công';
  if (/truy vấn/.test(m)) return 'Đọc dữ liệu';
  if (/tạo|ghi dữ liệu mới/.test(m)) return 'Tạo dữ liệu';
  if (/cập nhật/.test(m)) return 'Cập nhật dữ liệu';
  if (/xóa/.test(m)) return 'Xóa dữ liệu';
  return 'Tiếp tục xử lý';
}

function inferErrorCode(msg) {
  const m = msg.toLowerCase();
  if (/xác thực/.test(m)) return '401';
  if (/phân quyền/.test(m)) return '403';
  if (/không tìm thấy/.test(m)) return '404';
  if (/xung đột/.test(m)) return '409';
  if (/dữ liệu đầu vào/.test(m)) return '400';
  return '—';
}

function parseSequenceMessages(section) {
  const fence = section.match(/```mermaid\s*([\s\S]*?)```/i);
  if (!fence) return [];
  const lines = fence[1].split(/\r?\n/);
  const msgs = [];
  let idx = 1;
  for (const ln of lines) {
    const m = ln.match(/^\s*([A-Za-z0-9_]+)\s*[-]+>>\s*([A-Za-z0-9_]+)\s*:\s*(.+)$/);
    if (!m) continue;
    const from = m[1].trim();
    const to = m[2].trim();
    const message = m[3].trim();
    if (!message) continue;
    msgs.push({
      idx: String(idx++),
      step: message,
      comp: inferComponentFromActors(from, to),
      cond: 'Theo quy tắc nghiệp vụ của chức năng',
      result: inferResultFromMessage(message),
      err: inferErrorCode(message),
    });
  }
  return msgs;
}

function parseSequenceBranches(section) {
  const fence = section.match(/```mermaid\s*([\s\S]*?)```/i);
  if (!fence) return { ifElse: [], errors: [] };
  const body = fence[1];
  const lines = body.split(/\r?\n/).map((s) => s.trim());
  const ifElse = [];
  const errors = [];
  let currentAlt = '';
  for (const ln of lines) {
    const alt = ln.match(/^alt\s+(.+)$/i);
    if (alt) {
      currentAlt = alt[1].trim();
      continue;
    }
    const els = ln.match(/^else\s+(.+)$/i);
    if (els) {
      ifElse.push(`Nếu ${currentAlt} thì nhánh A, ngược lại ${els[1].trim()} thì nhánh B.`);
      continue;
    }
    const msg = ln.match(/-->>\s*\w+\s*:\s*(.+)$/);
    if (msg && /(400|401|403|404|409|422|500|error|lỗi|exception)/i.test(msg[1])) {
      errors.push(msg[1].trim());
    }
  }
  return { ifElse: [...new Set(ifElse)], errors: [...new Set(errors)] };
}

function classify(steps) {
  const validation = [];
  const fail = [];
  const success = [];
  for (const s of steps) {
    const t = `${s.step} ${s.cond}`.toLowerCase();
    if (/validate|kiểm tra|ràng buộc|hợp lệ|trùng|quyền|xác thực/.test(t)) validation.push(s);
    if (s.err && s.err !== '—' && s.err !== '-') fail.push(s);
    if (s.result && /201|200|ok|created|thành công|data|tiếp tục/i.test(s.result)) success.push(s);
  }
  return { validation, fail, success };
}

function toMdSection(item) {
  const actor = pickActor(item.body);
  const flow = pickMainFlow(item.body);
  const tableSteps = parseStepTable(item.body);
  const seqSteps = parseSequenceMessages(item.body);
  const steps = tableSteps.length ? tableSteps : seqSteps;
  const fields = parseFieldTable(item.body);
  const branches = parseSequenceBranches(item.body);
  const { validation, fail, success } = classify(steps);

  const stepLines = steps.length
    ? steps.map((s) => `${s.idx}. **${s.step}** (${s.comp}) - điều kiện: ${s.cond}; kết quả: ${s.result}; lỗi: ${s.err}`).join('\n')
    : '1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.';

  const seqRows = parseSequenceMessages(item.body);
  const finalRows = seqRows.length ? seqRows : steps;
  const stepTable = finalRows.length
    ? `| # | Tương tác (bám sequence) | Quy tắc / điều kiện (có thể xác minh) | Kết quả / ngoại lệ |
|---|---------|--------|--------|
${finalRows
  .map((s) => {
    const src = s.step || '';
    const relatedFields = fields
      .filter((f) => new RegExp(`\\b${f.field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(`${src} ${s.cond || ''}`))
      .map((f) => `${f.column}`)
      .slice(0, 3)
      .join(', ');
    const dbImpactFromMsg = extractDbImpactFromText(src);
    const dbImpact = relatedFields || dbImpactFromMsg;
    const rules = [inferValidationHighlight(src), inferApiAndFunction(src), dbImpact && dbImpact !== '—' ? `Thực thể: ${dbImpact}` : '']
      .filter(Boolean)
      .join(' · ');
    const outcome =
      s.err && s.err !== '—' && s.err !== '-'
        ? `Ngoại lệ: ${s.err}`
        : /lỗi|401|403|404|409|400|500/i.test(`${s.result} ${s.err}`)
          ? `Ngoại lệ / lỗi: ${s.result || s.err}`
          : `Luồng: ${s.result || 'tiếp tục'}`;
    return `| ${s.idx} | ${src} — ${inferBusinessMeaning(src)} | ${rules || '—'} | ${outcome} |`;
  })
  .join('\n')}`
    : '_Chưa có dữ liệu sequence để lập bảng kịch bản nghiệp vụ._';

  const valLines = validation.length
    ? validation.map((s) => `- [Bước ${s.idx}] ${s.step} -> điều kiện: ${s.cond}; lỗi khi vi phạm: ${s.err}`).join('\n')
    : '- Không tách riêng mục validation trong bảng bước.';

  const succLines = success.length
    ? success.map((s) => `- [Bước ${s.idx}] ${s.step} -> kết quả thành công: ${s.result}`).join('\n')
    : '- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.';

  const failLines = fail.length
    ? fail.map((s) => `- [Bước ${s.idx}] ${s.step} -> lỗi: ${s.err}`).join('\n')
    : '- Chưa khai báo lỗi chi tiết trong bảng bước.';

  const ifElseLines = branches.ifElse.length ? branches.ifElse.map((s) => `- ${s}`).join('\n') : '- Không có nhánh if/else rõ ràng trong sequence.';
  const errCaseLines = branches.errors.length ? branches.errors.map((s) => `- ${s}`).join('\n') : '- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.';

  return `### ${item.title}

**Tác nhân chính:** ${actor}

**Action nghiệp vụ:** ${flow || 'Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.'}

**Luồng xử lý theo từng bước**
${stepLines}

**Bảng kịch bản nghiệp vụ (bám sequence, quy ước giống document_HDSD/02_Tai_lieu_nghiep_vu.md)**
${stepTable}

**Các case Validation**
${valLines}

**Nhánh if/else**
${ifElseLines}

**Case Success**
${succLines}

**Case Fail / Error**
${failLines}

**Danh sách lỗi rút ra từ sequence**
${errCaseLines}
`;
}

const sections = getSections(text);
const header = `# THUYẾT MINH CHI TIẾT TẤT CẢ CHỨC NĂNG
## Nguồn dữ liệu: document_HDSD/02_Tai_lieu_nghiep_vu.md

Tài liệu này diễn giải toàn bộ chức năng FR theo từng bước, bao gồm: tác nhân, action, luồng xử lý, validation, nhánh if/else, success/fail/error.

Tổng số chức năng FR được thuyết minh: **${sections.length}**

---
`;

const body = sections.map(toMdSection).join('\n\n---\n\n');
fs.writeFileSync(out, `${header}\n${body}\n`, 'utf8');
console.log('Wrote', path.relative(root, out), 'with', sections.length, 'sections');
