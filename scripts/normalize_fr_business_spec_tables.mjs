/**
 * Chuẩn hóa bảng "Đặc tả nghiệp vụ" trong document_HDSD/02_Tai_lieu_nghiep_vu.md
 * từ 6 cột (có API/DB generic) sang 4 cột theo hướng use case / ISO 29148:
 * tương tác, quy tắc có thể xác minh, kết quả/ngoại lệ; gộp cặp Truy vấn+Trả kết quả.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const mdPath = path.join(root, 'document_HDSD', '02_Tai_lieu_nghiep_vu.md');

const OLD_HEADER =
  '| # | Bước trên Sequence | Ý nghĩa bước | API/Function tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |';
const NEW_HEADER =
  '| # | Tương tác (bám message trên sequence) | Quy tắc & điều kiện (có thể xác minh) | Kết quả / ngoại lệ hệ thống |';
const OLD_SEP = '|---|---|---|---|---|---|';
const NEW_SEP = '|---|---------|--------|--------|';

function clean(s) {
  return String(s || '')
    .trim()
    .replace(/\|/g, '/');
}

function isBoilerplateValidation(v) {
  const x = clean(v);
  if (!x || x === '—') return true;
  if (/^Áp dụng rule nghiệp vụ của chức năng\.?$/.test(x)) return true;
  if (/^Điều kiện lọc đúng theo ngữ cảnh nghiệp vụ\.?$/.test(x)) return true;
  return false;
}

function isBoilerplateApi(a) {
  const x = clean(a);
  if (!x) return true;
  if (/^Service nghiệp vụ nội bộ\.?$/.test(x)) return true;
  if (/^Repository\/ORM query nội bộ\.?$/.test(x)) return true;
  return false;
}

function isBoilerplateDb(d) {
  const x = clean(d);
  if (!x) return true;
  if (/^Không tác động DB trực tiếp\.?$/.test(x)) return true;
  if (/^Các bảng nghiệp vụ liên quan của chức năng\.?$/.test(x)) return true;
  if (/^Theo bảng nghiệp vụ của chức năng\.?$/.test(x)) return true;
  return false;
}

function splitPipeRow(ln) {
  const t = ln.trim();
  if (!t.startsWith('|') || !t.endsWith('|')) return [];
  return t
    .slice(1, -1)
    .split('|')
    .map((s) => s.trim());
}

function parseDataRows(lines) {
  const rows = [];
  for (const ln of lines) {
    if (!ln.startsWith('|')) break;
    const cols = splitPipeRow(ln);
    if (cols.length < 6) continue;
    if (cols[0] === '#' && /^-+$/.test(cols[1])) continue;
    const [num, step, meaning, api, val, db] = cols;
    if (!/^\d+$/.test(num)) continue;
    rows.push({ num, step, meaning, api, val, db });
  }
  return rows;
}

function refineRuleForErrorStep(step, val) {
  const s = clean(step);
  const v = clean(val);
  if (/Phản hồi lỗi xác thực/i.test(s) && /Token\/JWT hợp lệ/i.test(v))
    return 'Điều kiện nhánh lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối.';
  if (/Phản hồi lỗi phân quyền/i.test(s) && /role\/permission/i.test(v))
    return 'Điều kiện nhánh lỗi: người dùng không có quyền nghiệp vụ bắt buộc cho thao tác.';
  if (/Phản hồi lỗi dữ liệu đầu vào/i.test(s) && /Payload đúng schema/i.test(v))
    return 'Điều kiện nhánh lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố.';
  if (/Phản hồi lỗi xung đột/i.test(s) && /Không vi phạm/i.test(v))
    return 'Điều kiện nhánh lỗi: vi phạm duy nhất (mã, tên, cặp khóa nghiệp vụ) hoặc trùng lặp theo rule đã công bố.';
  if (/Phản hồi không tìm thấy/i.test(s) && /Bản ghi tham chiếu bắt buộc phải tồn tại/i.test(v))
    return 'Điều kiện nhánh lỗi: tham chiếu bắt buộc không tồn tại hoặc không ở trạng thái hợp lệ (ví dụ inactive).';
  return v;
}

function buildRules(api, val, db, step) {
  const val2 = /Phản hồi|lỗi xác thực|lỗi phân quyền|Không tìm thấy/i.test(step)
    ? refineRuleForErrorStep(step, val)
    : val;
  const parts = [];
  if (!isBoilerplateValidation(val2)) parts.push(clean(val2));
  if (!isBoilerplateApi(api)) parts.push(`Triển khai tham chiếu: ${clean(api)}`);
  if (!isBoilerplateDb(db)) parts.push(`Thực thể dữ liệu: ${clean(db)}`);
  return parts.length ? parts.join(' · ') : '—';
}

function outcomeFor(step) {
  const s = clean(step);
  if (/Đọc CSDL và nhận kết quả tra cứu/.test(s))
    return 'Luồng tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định';
  if (/Phản hồi lỗi xác thực|^Lỗi xác thực/i.test(s))
    return 'Ngoại lệ: từ chối — chưa xác thực hoặc phiên không hợp lệ';
  if (/Phản hồi lỗi phân quyền|lỗi phân quyền/i.test(s))
    return 'Ngoại lệ: từ chối — không đủ quyền thực hiện';
  if (/Phản hồi lỗi dữ liệu đầu vào|Validation thất bại|lỗi dữ liệu đầu vào/i.test(s))
    return 'Ngoại lệ: từ chối — dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ';
  if (/Phản hồi lỗi xung đột|xung đột dữ liệu/i.test(s))
    return 'Ngoại lệ: từ chối — vi phạm duy nhất hoặc trùng lặp theo quy tắc nghiệp vụ';
  if (/Phản hồi không tìm thấy|Không tìm thấy/i.test(s))
    return 'Ngoại lệ: từ chối — tham chiếu bắt buộc không tồn tại';
  if (/Truy vấn dữ liệu/.test(s)) return 'Luồng tiếp tục: đọc CSDL phục vụ kiểm tra điều kiện';
  if (/Trả kết quả tra cứu/.test(s)) return 'Luồng tiếp tục: đã có tập kết quả để quyết định nhánh';
  if (/Ghi dữ liệu mới|Ghi nhật ký/i.test(s)) return 'Thành công: cập nhật trạng thái nghiệp vụ / nhật ký';
  if (/docType|validPerms|created|updated|buffer|excel/i.test(s))
    return 'Thành công: dữ liệu hoặc tệp đầu ra sẵn sàng cho bước kế';
  if (/Yêu cầu /.test(s)) return 'Luồng tiếp tục: yêu cầu được tiếp nhận';
  if (/Phản hồi lỗi|Phản hồi/.test(s) && /lỗi/i.test(s)) return 'Ngoại lệ: từ chối — theo điều kiện nhánh trên sequence';
  return 'Luồng tiếp tục';
}

function interaction(step, meaning) {
  const s = clean(step);
  const m = clean(meaning);
  if (m && m !== s) return `${s} — ${m}`;
  return s || m;
}

function mergeQueryPairs(rows) {
  const out = [];
  for (let i = 0; i < rows.length; ) {
    const a = rows[i];
    const b = rows[i + 1];
    if (
      a &&
      b &&
      a.step === 'Truy vấn dữ liệu' &&
      b.step === 'Trả kết quả tra cứu dữ liệu'
    ) {
      out.push({
        num: a.num,
        step: 'Đọc CSDL và nhận kết quả tra cứu',
        meaning:
          'Hệ thống truy vấn và nhận kết quả phục vụ đánh giá điều kiện nghiệp vụ của bước liền kề trên sequence.',
        api: a.api,
        val: [a.val, b.val].filter((v) => !isBoilerplateValidation(v)).join(' · ') || '—',
        db: !isBoilerplateDb(b.db) ? b.db : !isBoilerplateDb(a.db) ? a.db : '—',
      });
      i += 2;
    } else {
      out.push({ ...a });
      i += 1;
    }
  }
  return out;
}

function transformTable(oldBlock) {
  const lines = oldBlock.split(/\r?\n/).filter(Boolean);
  if (lines[0] !== OLD_HEADER) return oldBlock;
  if (lines[1] !== OLD_SEP) return oldBlock;
  const dataLines = lines.slice(2);
  let rows = parseDataRows(dataLines);
  rows = mergeQueryPairs(rows);
  rows = rows.map((r, i) => ({ ...r, num: String(i + 1) }));
  const out = [NEW_HEADER, NEW_SEP];
  for (const r of rows) {
    const rules = buildRules(r.api, r.val, r.db, r.step);
    const oc = outcomeFor(r.step);
    const inter = interaction(r.step, r.meaning);
    out.push(`| ${r.num} | ${inter} | ${rules} | ${oc} |`);
  }
  return out.join('\n');
}

function extractTable(content, start) {
  const nl0 = content.indexOf('\n', start);
  if (nl0 < 0) return null;
  const line0 = content.slice(start, nl0);
  if (line0 !== OLD_HEADER) return null;
  let pos = nl0 + 1;
  const nl1 = content.indexOf('\n', pos);
  if (nl1 < 0) return null;
  const line1 = content.slice(pos, nl1);
  if (line1 !== OLD_SEP) return null;
  pos = nl1 + 1;
  while (pos < content.length) {
    const nl = content.indexOf('\n', pos);
    const line = nl === -1 ? content.slice(pos) : content.slice(pos, nl);
    if (!line.startsWith('|')) break;
    pos = nl === -1 ? content.length : nl + 1;
  }
  return { text: content.slice(start, pos), end: pos };
}

let content = fs.readFileSync(mdPath, 'utf8');

content = content.replace(/\*\*Đặc tả nghiệp vụ:\*\*/g, '**Kịch bản nghiệp vụ (bám sequence):**');

let from = 0;
let rebuilt = '';
while (true) {
  const s = content.indexOf(OLD_HEADER, from);
  if (s < 0) {
    rebuilt += content.slice(from);
    break;
  }
  rebuilt += content.slice(from, s);
  const ext = extractTable(content, s);
  if (!ext) {
    rebuilt += content.slice(s, s + OLD_HEADER.length);
    from = s + OLD_HEADER.length;
    continue;
  }
  rebuilt += transformTable(ext.text.replace(/\s+$/, ''));
  from = ext.end;
}

content = rebuilt;

fs.writeFileSync(mdPath, content, 'utf8');
console.log('normalize_fr_business_spec_tables: wrote', mdPath);
