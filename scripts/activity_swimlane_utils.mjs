/** Dùng chung cho reflow MD và convert sequence → activity */

export function escLabel(s) {
  return String(s)
    .replace(/"/g, "'")
    .replace(/\|/g, '/')
    .trim();
}

export function shortenWebLabel(raw) {
  const one = raw.replace(/\s+/g, ' ').trim();
  const m = one.match(/^(GET|POST|PUT|PATCH|DELETE)\s+([^\s{]+)/i);
  if (m) {
    const verb = m[1].toUpperCase();
    if (verb === 'GET') return 'Gửi yêu cầu tra cứu từ giao diện web';
    if (verb === 'DELETE') return 'Gửi yêu cầu xóa từ giao diện web';
    return 'Gửi yêu cầu xử lý từ giao diện web';
  }
  const t = one.slice(0, 64);
  return t.length < one.length ? `${t}…` : t;
}

/** Đảm bảo pipeline REST điển hình khi suy từ nhãn ngắn bị thiếu bước CSDL / kết thúc */
function ensureApiPipeline(steps) {
  const out = [...steps];
  const hasDb = out.some((s) => /CSDL|truy vấn và cập nhật/i.test(s));
  const hasFin = out.some((s) => /Hoàn tất và trả kết quả|Trả kết quả cho client/i.test(s));
  const logIx = out.findIndex((s) => /Ghi nhật ký|hậu xử lý/i.test(s));
  if (logIx !== -1 && !hasDb) out.splice(logIx, 0, 'Thực hiện truy vấn và cập nhật CSDL');
  if (!hasFin) out.push('Hoàn tất và trả kết quả cho client');
  const seen = new Set();
  return out.filter((s) => (seen.has(s) ? false : (seen.add(s), true)));
}

export function inferApiSteps(apiBlob) {
  const raw = String(apiBlob).trim();
  const t = raw.replace(/\s+/g, ' ');
  /** Đã là nhãn bước ngắn (reflow lần 2+) — giữ nguyên từng dòng, chỉ bù pipeline nếu thiếu */
  const looksTechnical =
    /→|findUnique|findMany|create\(|update\(|deleteMany|S→DB|DB→|A→C|Exception|JWT|MANAGE_ORG/i.test(raw);
  if (!looksTechnical && raw.includes('\n')) {
    const lines = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (lines.length) return ensureApiPipeline(lines);
  }
  const has = (re) => re.test(t);
  const steps = [];

  if (has(/JWT|401|403|quyền|MANAGE|ADMIN|token|AuthGuard|RolesGuard|session/i))
    steps.push('Xác thực session và phân quyền');
  if (has(/Validate|Validation|400|dto|đầu vào|chuẩn hóa/i))
    steps.push('Kiểm tra và chuẩn hóa dữ liệu đầu vào');
  if (has(/NotFound|404|Conflict|409|Forbidden|ràng buộc|điều kiện|duy nhất|tồn tại/i))
    steps.push('Đối chiếu trạng thái và ràng buộc nghiệp vụ');
  if (has(/findUnique|findMany|create\(|update\(|delete|insert|S→DB|DB→|transaction/i))
    steps.push('Thực hiện truy vấn và cập nhật CSDL');
  if (has(/CA|SMTP|email|SMS|OpenRouter|Gemini|fetch\(|axios|HTTP client|tích hợp ngoài/i))
    steps.push('Gọi dịch vụ / tích hợp bên ngoài (nếu có)');
  if (has(/log\(|audit|L→|nhật ký|NOTIF|notify|push|side effect/i))
    steps.push('Ghi nhật ký, thông báo và các tác vụ hậu xử lý');
  if (has(/A→C:\s*(200|201|202|204)|Trả về|phản hồi|Created|OK/i))
    steps.push('Hoàn tất và trả kết quả cho client');

  const seen = new Set();
  let out = steps.filter((s) => (seen.has(s) ? false : (seen.add(s), true)));

  if (out.length === 0) out = ['Xử lý nghiệp vụ theo use case', 'Trả kết quả cho client'];
  else out = ensureApiPipeline(out);

  return out;
}

/**
 * Pool kiểu BPMN/UML: 3 swimlane dọc (TB), luồng xuống, chuyển lane ngang.
 * Mermaid không phải BPMN 2.0 XML — chỉ mô phỏng gần (bắt đầu/kết thúc, task bo trò, lane nền).
 */
export function buildSwimlaneMermaid(webLine, apiBlob) {
  const wLabel = escLabel(shortenWebLabel(String(webLine).replace(/\n/g, ' ')));
  const apiSteps = inferApiSteps(apiBlob).map(escLabel);
  const nP = apiSteps.length;

  const lines = [
    "%%{init: {'flowchart': {'curve': 'basis', 'padding': 14, 'rankSpacing': 36, 'nodeSpacing': 32, 'useMaxWidth': true}}}%%",
    'flowchart TB',
    '  %% Swimlane pool (Người dùng | Web | API) — chi tiết kỹ thuật ở bảng đặc tả',
    '  linkStyle default stroke:#1a1a1a,stroke-width:1.15px',
    '  classDef act fill:#ffffff,stroke:#333333,stroke-width:1px,color:#111111',
    '  classDef evtStart fill:#111111,stroke:#111111,color:#ffffff',
    '  classDef evtEnd fill:#ffffff,stroke:#111111,stroke-width:3px,color:#111111',
    '  subgraph U["Người dùng"]',
    '    direction TB',
    '    uStart((Bắt đầu))',
    '    u0("Thao tác trên giao diện theo use case")',
    '    u1("Xác nhận và gửi yêu cầu")',
    '  end',
    '  subgraph W["Web (client)"]',
    '    direction TB',
    `    w1("${wLabel}")`,
    '  end',
    '  subgraph P["API (server)"]',
    '    direction TB',
  ];
  apiSteps.forEach((label, i) => {
    lines.push(`    p${i + 1}("${label}")`);
  });
  lines.push('    pEnd(((Kết thúc)))');
  lines.push('  end');

  lines.push('  uStart --> u0 --> u1');
  lines.push('  u1 --> w1');
  lines.push('  w1 --> p1');
  for (let i = 1; i < nP; i++) {
    lines.push(`  p${i} --> p${i + 1}`);
  }
  lines.push(`  p${nP} --> pEnd`);

  const actNodes = ['u0', 'u1', 'w1', ...apiSteps.map((_, i) => `p${i + 1}`)].join(',');
  lines.push('  class uStart evtStart');
  lines.push(`  class ${actNodes} act`);
  lines.push('  class pEnd evtEnd');
  lines.push('  style U fill:#f6f6f6,stroke:#222222,stroke-width:1.2px');
  lines.push('  style W fill:#f6f6f6,stroke:#222222,stroke-width:1.2px');
  lines.push('  style P fill:#f6f6f6,stroke:#222222,stroke-width:1.2px');

  return lines.join('\n');
}

/** Lấy nhãn nút w1 / pN — hỗ trợ ["…"] hoặc ("…") */
export function extractNodeLabel(code, id) {
  const br = new RegExp(`\\b${id}\\["([\\s\\S]*?)"\\]`);
  const pr = new RegExp(`\\b${id}\\("([\\s\\S]*?)"\\)`);
  const m = code.match(br) || code.match(pr);
  return m ? m[1] : null;
}

export function extractApiLabelsFromDiagram(code) {
  const nums = [...code.matchAll(/\bp(\d+)\b/g)]
    .map((x) => parseInt(x[1], 10))
    .filter((n, i, a) => a.indexOf(n) === i)
    .sort((a, b) => a - b);
  const out = [];
  for (const n of nums) {
    const lab = extractNodeLabel(code, `p${n}`);
    if (lab != null) out.push(lab);
  }
  return out;
}
