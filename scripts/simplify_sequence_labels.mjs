import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

const targets = [path.join(root, 'document_HDSD', '02_Tai_lieu_nghiep_vu.md')];

function prettyResource(seg) {
  const map = {
    'org-units': 'đơn vị tổ chức',
    users: 'người dùng',
    roles: 'vai trò',
    permissions: 'quyền',
    delegations: 'ủy quyền',
    positions: 'chức danh',
    domains: 'lĩnh vực',
    categories: 'danh mục',
    workflows: 'luồng xử lý',
    documents: 'văn bản',
    files: 'tệp đính kèm',
    notifications: 'thông báo',
    reports: 'báo cáo',
    archive: 'kho lưu trữ',
  };
  return map[seg] || seg.replace(/-/g, ' ');
}

function summarizeHttpLine(text) {
  const m = String(text).match(/^\s*(GET|POST|PUT|PATCH|DELETE)\s+([^\s{]+)/i);
  if (!m) return null;
  const verb = m[1].toUpperCase();
  const rawPath = m[2].split('?')[0];
  const segs = rawPath.split('/').filter(Boolean);
  const apiIx = segs.findIndex((s) => s === 'api');
  const pathSegs = apiIx >= 0 ? segs.slice(apiIx + 1) : segs;
  const first = pathSegs[0] || 'dữ liệu';
  const hasId = pathSegs.some((s) => /^:/.test(s)) || pathSegs.length > 1;
  const res = prettyResource(first);

  if (first === 'auth' && pathSegs[1] === 'login') return 'Yêu cầu đăng nhập';
  if (first === 'auth' && pathSegs[1] === 'logout') return 'Yêu cầu đăng xuất';
  if (first === 'auth' && /change-password/i.test(pathSegs[1] || '')) return 'Yêu cầu đổi mật khẩu';

  if (verb === 'POST') return `Yêu cầu tạo ${res}`;
  if (verb === 'GET') return `Yêu cầu tra cứu ${res}`;
  if (verb === 'DELETE') return `Yêu cầu xóa ${res}`;
  if (verb === 'PUT' || verb === 'PATCH') {
    return `Yêu cầu cập nhật ${res}${hasId ? '' : ''}`;
  }
  return `Yêu cầu xử lý ${res}`;
}

function normalizeText(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function summarizeDbResultLine(text) {
  const t = normalizeText(text);
  if (!t) return null;
  if (/^\[\]\s*\|\s*\[[^\]]+\]$/i.test(t)) return 'Trả kết quả tra cứu dữ liệu';
  if (/^\w+\s*\|\s*null$/i.test(t)) return 'Trả kết quả tra cứu dữ liệu';
  if (/^(created|updated|deleted)\w*$/i.test(t)) return 'Trả kết quả ghi dữ liệu';
  if (/^(ok|success|done)$/i.test(t)) return 'Trả kết quả xử lý';
  if (/^(record|rows?|result|data|items?|list)(\s*\|\s*null)?$/i.test(t)) return 'Trả kết quả tra cứu dữ liệu';
  return null;
}

function simplifyMessageText(text) {
  let t = normalizeText(text);
  if (!t) return t;
  if (/^(Yêu cầu|Phản hồi|Trả kết quả|Kiểm tra điều kiện nghiệp vụ|Thực hiện hành động nghiệp vụ)\b/i.test(t)) {
    return t;
  }

  const http = summarizeHttpLine(t);
  if (http) return http;

  const dbResult = summarizeDbResultLine(t);
  if (dbResult) return dbResult;

  if (/^\s*2\d{2}\b/.test(t) || /\b(OK|Created|Accepted|No Content)\b/i.test(t)) {
    return 'Trả kết quả thành công';
  }

  if (/^\d{3}\b/.test(t) || /\b(Unauthorized|Forbidden|Not Found|Bad Request|Conflict)\b/i.test(t)) {
    if (/401|Unauthorized/i.test(t)) return 'Phản hồi lỗi xác thực';
    if (/403|Forbidden/i.test(t)) return 'Phản hồi lỗi phân quyền';
    if (/404|Not Found/i.test(t)) return 'Phản hồi không tìm thấy dữ liệu';
    if (/409|Conflict/i.test(t)) return 'Phản hồi lỗi xung đột dữ liệu';
    if (/400|Bad Request|Validation/i.test(t)) return 'Phản hồi lỗi dữ liệu đầu vào';
    if (/429/i.test(t)) return 'Phản hồi giới hạn tần suất';
    return 'Phản hồi lỗi';
  }

  t = t.replace(/\{[^{}]*\}/g, '');
  t = t.replace(/\[[^\]]*\]/g, '');
  t = t.replace(/\([^()]*\)/g, (m) => {
    const inner = m.slice(1, -1).trim();
    if (!inner) return '()';
    if (/dto|actorId|userId|id|ipAddress|userAgent|password|token|roles?/i.test(inner)) return '()';
    return m;
  });
  t = t.replace(/\s+/g, ' ').trim();

  if (/^find(Unique|Many|First|Descendants|By)/i.test(t)) return 'Truy vấn dữ liệu';
  if (/^(create|createMany|insert)/i.test(t)) return 'Ghi dữ liệu mới';
  if (/^(update|updateMany|patch)/i.test(t)) return 'Cập nhật dữ liệu';
  if (/^(delete|deleteMany|remove)/i.test(t)) return 'Xóa dữ liệu';
  if (/^(count|aggregate|groupBy)/i.test(t)) return 'Thống kê dữ liệu';
  if (/^log\b|audit/i.test(t)) return 'Ghi nhật ký nghiệp vụ';
  if (/^(validate|xác thực|kiểm tra)\b/i.test(t)) return 'Kiểm tra điều kiện nghiệp vụ';
  if (/^map|transform|normalize|sanitize/i.test(t)) return 'Chuẩn hóa dữ liệu nghiệp vụ';
  if (/^build|compose|generate/i.test(t)) return 'Tạo dữ liệu phục vụ xử lý';
  if (/^(send|notify|dispatch)/i.test(t)) return 'Gửi thông báo';
  if (/^(sign|verifySignature)/i.test(t)) return 'Thực hiện nghiệp vụ ký số';
  if (/^(approve|reject|submit|publish|archive)/i.test(t)) return 'Thực hiện hành động nghiệp vụ';
  if (/^del\(|^set\(|^get\(/i.test(t)) return 'Thao tác cache';

  return t.length > 72 ? `${t.slice(0, 69)}...` : t;
}

function simplifySequenceBlock(block) {
  const lines = block.split(/\r?\n/);
  const out = ['sequenceDiagram', '    autonumber'];
  const mapped = [];
  let sawUser = false;
  let sawDb = false;

  function mapActor(raw) {
    const t = String(raw || '').trim();
    if (/^(C|U|USER|CLIENT|NGUOIIDUNG|NGUOI_DUNG)$/i.test(t)) return 'U';
    if (/^(DB|DATABASE|CSDL)$/i.test(t)) return 'DB';
    if (/^(A|API|S|L|FS|WE|CA|AUTH|SERVICE|SV|SVC)$/i.test(t)) return 'SYS';
    if (/DB|DATABASE|CSDL/i.test(t)) return 'DB';
    if (/CLIENT|USER|NGUOI|ACTOR/i.test(t)) return 'U';
    return 'SYS';
  }

  for (const line of lines) {
    if (/^\s*sequenceDiagram\b/i.test(line) || /^\s*autonumber\b/i.test(line)) continue;
    if (/^\s*participant\b/i.test(line)) continue;

    const m = line.match(/^(\s*)([^:\n\s]+)\s*([-]+>>)\s*([^:\n\s]+)\s*:\s*(.*)$/);
    if (!m) {
      if (/^\s*(alt|opt|else|end|loop|par|and)\b/i.test(line)) mapped.push(line);
      continue;
    }
    const indent = m[1] || '';
    const from = mapActor(m[2]);
    const arrow = m[3];
    const to = mapActor(m[4]);
    const rawMsg = (m[5] || '').trim();
    if (!rawMsg) continue;
    let msg = simplifyMessageText(rawMsg);
    if (to === 'U' && msg === 'Kiểm tra điều kiện nghiệp vụ') msg = 'Phản hồi lỗi xác thực';
    if (msg === 'Phản hồi lỗi') continue;

    if (from === 'SYS' && to === 'SYS') continue;
    if (from === 'U' || to === 'U') sawUser = true;
    if (from === 'DB' || to === 'DB') sawDb = true;
    mapped.push(`${indent}${from}${arrow}${to}: ${msg}`);
  }

  out.push('    participant U as Người dùng (theo vai trò chức năng)');
  out.push('    participant SYS as Hệ thống');
  if (sawDb) out.push('    participant DB as Cơ sở dữ liệu');
  out.push('');

  let dbExchanges = 0;
  let lastNorm = '';
  let branchDepth = 0;
  for (const line of mapped) {
    if (/^\s*(alt|opt|loop|par)\b/i.test(line)) {
      branchDepth += 1;
      out.push(line);
      continue;
    }
    if (/^\s*else\b/i.test(line)) {
      out.push(line);
      continue;
    }
    if (/^\s*end\b/i.test(line)) {
      if (branchDepth > 0) {
        branchDepth -= 1;
        out.push(line);
      }
      continue;
    }
    const mm = line.match(/^(\s*)(U|SYS|DB)\s*([-]+>>)\s*(U|SYS|DB)\s*:\s*(.+)$/);
    if (!mm) {
      out.push(line);
      continue;
    }
    const from = mm[2];
    const to = mm[4];
    const msg = mm[5].trim();
    const norm = `${from}->${to}:${msg}`;
    if (norm === lastNorm) continue;
    lastNorm = norm;

    if ((from === 'SYS' && to === 'DB') || (from === 'DB' && to === 'SYS')) {
      dbExchanges += 1;
      if (dbExchanges > 4) continue;
    }
    out.push(line);
  }

  if (!sawUser) {
    // Fail-safe: if parsing becomes too aggressive, keep original block.
    return block;
  }
  const cleaned = [];
  const stack = [];
  for (const line of out) {
    const open = line.match(/^(\s*)(alt|opt|loop|par)\b/i);
    if (open) {
      const node = { start: cleaned.length, hasMsg: false };
      stack.push(node);
      cleaned.push(line);
      continue;
    }
    if (/^\s*else\b/i.test(line)) {
      cleaned.push(line);
      continue;
    }
    if (/^\s*end\b/i.test(line)) {
      const node = stack.pop();
      if (node && !node.hasMsg) {
        cleaned.splice(node.start, cleaned.length - node.start);
      } else cleaned.push(line);
      continue;
    }
    if (/^\s*(U|SYS|DB)\s*[-]+>>\s*(U|SYS|DB)\s*:/.test(line)) {
      for (const n of stack) n.hasMsg = true;
      cleaned.push(line);
      continue;
    }
    cleaned.push(line);
  }
  return cleaned.join('\n');
}

function simplifyMarkdown(md) {
  return md.replace(/```mermaid\r?\n([\s\S]*?)```/g, (full, inner) => {
    if (!/^\s*sequenceDiagram\b/m.test(inner)) return full;
    const next = simplifySequenceBlock(inner);
    return `\`\`\`mermaid\n${next}\n\`\`\``;
  });
}

for (const p of targets) {
  if (!fs.existsSync(p)) continue;
  const md = fs.readFileSync(p, 'utf8');
  const next = simplifyMarkdown(md);
  fs.writeFileSync(p, next, 'utf8');
  console.log('Simplified sequence labels in', path.relative(root, p));
}
