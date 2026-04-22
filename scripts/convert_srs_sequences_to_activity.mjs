/**
 * Chuyển sequenceDiagram trong document_HDSD/02_Tai_lieu_nghiep_vu.md
 * → flowchart TB với swimlane (xếp lane theo chiều dọc) + một bảng đặc tả.
 * Đồng thời nâng cấp diagram cũ (pool lane ngang / dạng phẳng) → swimlane dọc khi chạy lại script.
 *
 * Chạy: node scripts/convert_srs_sequences_to_activity.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { escLabel } from './activity_swimlane_utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const mdPath = path.join(root, 'document_HDSD', '02_Tai_lieu_nghiep_vu.md');

const DB_P = /^(DB|Database)$/i;
const USER_P = /^(U|User|Actor)$/i;
const WEB_ALIAS = /^(C|Client|W|Web|React|Vite|SPA|FE|Frontend|Browser)$/i;

function parseParticipants(lines) {
  const map = new Map();
  const partAs = /^\s*participant\s+(\w+)\s+as\s+(.+?)\s*$/i;
  const partOnly = /^\s*participant\s+(\w+)\s*$/i;
  for (const raw of lines) {
    const t = raw.trim();
    let m = t.match(partAs);
    if (m) {
      map.set(m[1], m[2].trim());
      continue;
    }
    m = t.match(partOnly);
    if (m) map.set(m[1], m[1]);
  }
  return map;
}

/** 4 tác nhân cố định theo yêu cầu tài liệu khách hàng */
function agentFor(alias, participants) {
  const label = participants.get(alias) || alias;
  const l = String(label);
  if (DB_P.test(alias) || /\bDatabase\b/i.test(l) || /^DB$/i.test(alias)) return 'CSDL (DB)';
  if (USER_P.test(alias)) return 'Người dùng';
  if (WEB_ALIAS.test(alias)) return 'Web';
  if (/Client|Web|Browser|React|SPA|Frontend|Vite|ứng dụng/i.test(l) && !/Server|Service/i.test(l)) return 'Web';
  if (/Database|^DB\b/i.test(l)) return 'CSDL (DB)';
  return 'API';
}

function isErrText(text) {
  return /401|403|404|409|400|422|500|Exception|Unauthorized|Forbidden|Bad Request|Conflict|NotFound|thất bại|Vi phạm/i.test(
    String(text),
  );
}

function summarizeStep(text) {
  const s = String(text).replace(/\s+/g, ' ').trim();
  if (/401|unauthorized/i.test(s)) return 'Không đạt xác thực — phản hồi lỗi';
  if (/403|forbidden/i.test(s)) return 'Không đủ quyền — phản hồi lỗi';
  if (/404|not.?found/i.test(s)) return 'Không tìm thấy dữ liệu — phản hồi lỗi';
  if (/409|conflict|trùng/i.test(s)) return 'Vi phạm ràng buộc / trùng dữ liệu — phản hồi lỗi';
  if (/400|bad request|validation/i.test(s)) return 'Dữ liệu không hợp lệ — phản hồi lỗi';
  if (/422/i.test(s)) return 'Không thể xử lý — phản hồi lỗi';
  if (/500|internal/i.test(s)) return 'Lỗi hệ thống — phản hồi lỗi';

  if (/jwt|token|xác thực.*jwt|authguard|session/i.test(s)) return 'Xác thực phiên làm việc';
  if (/quyền|rolesguard|permission|MANAGE_|ADMIN/i.test(s)) return 'Kiểm tra quyền thao tác';
  if (/validate|schema|chuẩn hóa|hợp lệ|kiểm tra dữ liệu đầu vào/i.test(s)) return 'Kiểm tra dữ liệu đầu vào';
  if (/^(POST|GET|PUT|PATCH|DELETE)\s+\//i.test(s)) return 'Tiếp nhận yêu cầu từ Web (REST)';
  if (/findMany|findUnique|findDescendants|count\(|query|select|truy vấn/i.test(s)) return 'Truy vấn / đọc CSDL';
  if (/createMany|create\(|insert|update\(|delete|lưu|cập nhật bản ghi/i.test(s)) return 'Ghi / cập nhật CSDL';
  if (/log\(|audit|nhật ký|ghi nhận/i.test(s)) return 'Ghi nhật ký / kiểm toán';
  if (/notify|thông báo|email|sms|sendMail|gateway/i.test(s)) return 'Gửi thông báo / kênh liên lạc';
  if (/^ok$/i.test(s.trim())) return 'Phản hồi kết quả từ CSDL';
  if (/200|201|202|204|success|thành công|Created|phản hồi thành công/i.test(s)) return 'Trả kết quả thành công cho Web';
  if (/emit|scheduler|checkDeadlines|cron/i.test(s)) return 'Kích hoạt / điều phối xử lý nền';
  if (/Chuyển.*tree|flatList|pattern|đệ quy/i.test(s)) return 'Xử lý logic nghiệp vụ (tổng hợp / biến đổi dữ liệu)';
  if (s.length > 70) return `${s.slice(0, 67)}…`;
  return s;
}

const msgRe = /^\s*(\w+)\s*(->>|-->>|->|-->)\s*(\w+)\s*:\s*(.+?)\s*$/;
const altRe = /^\s*alt\s+(.+?)\s*$/i;
const elseRe = /^\s*else\s+(.+?)\s*$/i;
const optRe = /^\s*opt\s+(.+?)\s*$/i;
const loopRe = /^\s*loop\s+(.+?)\s*$/i;
const endRe = /^\s*end\s*$/i;
const noteRe = /^\s*Note\s+over\s+[^:]+:\s*(.+?)\s*$/i;

function parseLineStmt(t) {
  if (!t) return null;
  let m = t.match(noteRe);
  if (m) return { t: 'note', text: m[1].trim() };
  m = t.match(msgRe);
  if (m) return { t: 'msg', from: m[1], to: m[3], text: m[4].trim(), arrow: m[2] };
  return null;
}

/** Cây alt/opt/loop + msg — phục vụ diagram nhánh đúng nghiệp vụ */
function parseStmtList(lines, i0) {
  const items = [];
  let i = i0;
  while (i < lines.length) {
    const t = lines[i].trim();
    if (!t || /^sequenceDiagram\b/i.test(t) || t === 'autonumber') {
      i++;
      continue;
    }
    if (/^(participant|par|and|activate|deactivate|rect|critical|break)\b/i.test(t)) {
      i++;
      continue;
    }
    if (elseRe.test(t)) return { items, i, stop: 'else' };
    if (endRe.test(t)) return { items, i: i + 1, stop: 'end' };

    const om = t.match(optRe);
    if (om) {
      const inner = parseStmtList(lines, i + 1);
      items.push({ t: 'opt', cond: om[1].trim(), body: inner.items });
      i = inner.i;
      continue;
    }
    const lm = t.match(loopRe);
    if (lm) {
      const inner = parseStmtList(lines, i + 1);
      items.push({ t: 'loop', label: lm[1].trim(), body: inner.items });
      i = inner.i;
      continue;
    }
    const am = t.match(altRe);
    if (am) {
      const ifPart = parseStmtList(lines, i + 1);
      i = ifPart.i;
      let elseItems = [];
      if (ifPart.stop === 'else') {
        const el = parseStmtList(lines, i + 1);
        elseItems = el.items;
        i = el.i;
      }
      items.push({ t: 'alt', cond: am[1].trim(), if: ifPart.items, else: elseItems });
      continue;
    }

    const st = parseLineStmt(t);
    if (st) {
      items.push(st);
      i++;
      continue;
    }
    i++;
  }
  return { items, i, stop: 'eof' };
}

function parseStructured(body) {
  const lines = body.split(/\r?\n/);
  const participants = parseParticipants(lines);
  let i = 0;
  while (i < lines.length) {
    const t = lines[i].trim();
    if (/^sequenceDiagram\b/i.test(t)) {
      i++;
      break;
    }
    if (!t || /^autonumber\b/i.test(t) || /^participant\b/i.test(t)) {
      i++;
      continue;
    }
    break;
  }
  const root = parseStmtList(lines, i);
  return { participants, stmts: root.items };
}

function flattenCtx(stmts, prefix, out) {
  for (const s of stmts) {
    if (s.t === 'note') {
      out.push({ type: 'note', text: s.text, ctx: prefix });
    } else if (s.t === 'msg') {
      out.push({ type: 'msg', from: s.from, to: s.to, text: s.text, arrow: s.arrow, ctx: prefix });
    } else if (s.t === 'opt') {
      flattenCtx(s.body, prefix ? `${prefix} > opt:${s.cond}` : `opt:${s.cond}`, out);
    } else if (s.t === 'loop') {
      flattenCtx(s.body, prefix ? `${prefix} > loop:${s.label}` : `loop:${s.label}`, out);
    } else if (s.t === 'alt') {
      flattenCtx(s.if, prefix ? `${prefix} > altIF:${s.cond}` : `altIF:${s.cond}`, out);
      flattenCtx(s.else, prefix ? `${prefix} > altELSE:${s.cond}` : `altELSE:${s.cond}`, out);
    }
  }
}

function eventsFromStructured(stmts) {
  const out = [];
  flattenCtx(stmts, '', out);
  return out;
}

/** Nhánh chỉ gồm phản hồi lỗi (async/-->>), kết thúc bằng lỗi trả về Web — không có thao tác tiến (→>) */
function isErrorOnlyArm(stmts, participants) {
  const msgs = stmts.filter((x) => x.t === 'msg');
  if (!msgs.length) return false;
  if (stmts.some((x) => x.t !== 'msg' && x.t !== 'note')) return false;
  const asyncOnly = msgs.every((m) => m.arrow === '-->>' || m.arrow === '-->');
  if (!asyncOnly) return false;
  const last = msgs[msgs.length - 1];
  return agentFor(last.to, participants) === 'Web' && isErrText(last.text);
}

function shortCond(cond) {
  const c = escLabel(cond.replace(/\s+/g, ' ').trim());
  return c.length > 42 ? `${c.slice(0, 39)}…` : c;
}

function displayName(alias, participants) {
  return participants.get(alias) || alias;
}

function buildSpecTable(events, participants) {
  const rows = [];
  rows.push(
    '| # | Tên bước (định nghĩa nghiệp vụ) | Tác nhân | Đặc tả (theo sequence) |',
    '|---:|---|---|---|',
  );
  let n = 0;
  for (const e of events) {
    if (e.type === 'note') {
      n += 1;
      const noteEsc = e.text.replace(/\|/g, '\\|');
      rows.push(`| ${n} | *Ghi chú luồng* | — | ${noteEsc} |`);
      continue;
    }
    if (e.type !== 'msg') continue;
    n += 1;
    const fromN = displayName(e.from, participants);
    const toN = displayName(e.to, participants);
    const agent = agentFor(e.from, participants);
    const title = escLabel(summarizeStep(e.text));
    const detail = `${fromN} → ${toN}: ${e.text.replace(/\|/g, '\\|')}`;
    const ctx = e.ctx ? ` *(Ngữ cảnh: ${e.ctx.replace(/\|/g, '/')})*` : '';
    rows.push(`| ${n} | ${title} | ${agent} | ${detail}${ctx} |`);
  }
  return rows.join('\n');
}

const LANE_LABEL = {
  U: 'Người dùng',
  W: 'Web',
  P: 'API',
  D: 'CSDL',
};

function labelWithLane(laneKey, text) {
  const L = LANE_LABEL[laneKey] || 'API';
  return escLabel(`${L} · ${text}`);
}

function stripLanePrefix(text) {
  return String(text)
    .replace(/^(Người dùng|Web|API|CSDL(?: \(DB\))?)\s*[·:]\s*/i, '')
    .trim();
}

function collectMessages(stmts) {
  const out = [];
  const walk = (slist) => {
    for (const s of slist || []) {
      if (s.t === 'msg') out.push(s);
      else if (s.t === 'opt' || s.t === 'loop') walk(s.body);
      else if (s.t === 'alt') {
        walk(s.if);
        walk(s.else);
      }
    }
  };
  walk(stmts);
  return out;
}

function buildActivityMermaidFromTree(stmts, participants) {
  const msgs = collectMessages(stmts);
  if (!msgs.length) return 'flowchart TB\n  A["(Không có bước message)"]';

  const nodes = [];
  const edges = [];
  let id = 0;
  const nid = (lane) => `${lane === 'U' ? 'u' : lane === 'W' ? 'w' : lane === 'D' ? 'd' : 'p'}_${++id}`;

  const addNode = (lane, label, extraClass = 'act') => {
    const i = nid(lane);
    nodes.push({ id: i, lane, extraClass, label: escLabel(label) });
    return i;
  };

  const connect = (from, to, label) => {
    if (label) edges.push(`${from} -->|"${escLabel(label)}"| ${to}`);
    else edges.push(`${from} --> ${to}`);
  };

  const hasWebCall = msgs.some(
    (m) => agentFor(m.from, participants) === 'Web' && agentFor(m.to, participants) === 'API',
  );

  const errSink = addNode('W', 'Kết thúc luồng lỗi tại Web', 'err');

  function emitMsgNode(m) {
    const af = agentFor(m.from, participants);
    const at = agentFor(m.to, participants);
    const isRet = m.arrow === '-->>' || m.arrow === '-->';
    if (af === 'Web' && at === 'API') return addNode('P', summarizeStep(m.text), 'act');
    if (af === 'API' && at === 'Web' && isRet) {
      const er = isErrText(m.text);
      return addNode('W', summarizeStep(m.text), er ? 'err' : 'act');
    }
    if (af === 'API' && at === 'CSDL (DB)') return addNode('D', summarizeStep(m.text), 'act');
    if (af === 'CSDL (DB)' && at === 'API' && isRet) {
      const short =
        /record|null|\[\]|ok|flatList|count|docType|created|updated|notif|unit \|/i.test(m.text) ||
        m.text.length < 52
          ? 'Phản hồi kết quả từ CSDL'
          : summarizeStep(m.text);
      return addNode('P', short, 'act');
    }
    if (af === 'API' && at === 'API') return addNode('P', summarizeStep(m.text), 'act');
    if (at === 'Web' && isRet) return addNode('W', summarizeStep(m.text), isErrText(m.text) ? 'err' : 'act');
    return addNode('P', summarizeStep(m.text), 'act');
  }

  /** entries: { id, label? }[] */
  function renderSeq(list, entries) {
    if (!list.length) return { exitIds: entries.map((e) => e.id) };

    const [head, ...tail] = list;
    if (head.t === 'note') return renderSeq(tail, entries);

    if (head.t === 'msg') {
      const n = emitMsgNode(head);
      for (const en of entries) connect(en.id, n, en.label);
      const nextEntries = [{ id: n }];
      if (
        !isErrText(head.text) &&
        agentFor(head.from, participants) === 'API' &&
        agentFor(head.to, participants) === 'Web' &&
        tail.length &&
        tail[0].t === 'msg' &&
        agentFor(tail[0].from, participants) === 'Web' &&
        agentFor(tail[0].to, participants) === 'API'
      ) {
        const uGap = addNode('U', 'Thao tác / yêu cầu tiếp theo', 'act');
        connect(n, uGap);
        return renderSeq(tail, [{ id: uGap }]);
      }
      return renderSeq(tail, nextEntries);
    }

    if (head.t === 'opt') {
      const gate = addNode('P', `Khi: ${shortCond(head.cond)}`, 'act');
      for (const en of entries) connect(en.id, gate, en.label);
      const inner = renderSeq(head.body, [{ id: gate }]);
      return renderSeq(tail, inner.exitIds.map((eid) => ({ id: eid })));
    }

    if (head.t === 'loop') {
      const gate = addNode('P', `Lặp: ${shortCond(head.label)}`, 'act');
      for (const en of entries) connect(en.id, gate, en.label);
      const inner = renderSeq(head.body, [{ id: gate }]);
      return renderSeq(tail, inner.exitIds.map((eid) => ({ id: eid })));
    }

    if (head.t === 'alt') {
      const dec = addNode('P', `Nhánh: ${shortCond(head.cond)}`, 'dec');
      for (const en of entries) connect(en.id, dec, en.label);

      if (isErrorOnlyArm(head.if, participants) && !head.else.length) {
        const er = renderSeq(head.if, [{ id: dec, label: 'Xảy ra' }]);
        for (const eid of er.exitIds) connect(eid, errSink, 'kết thúc');
        return renderSeq(tail, [{ id: dec, label: 'Không xảy ra / tiếp tục' }]);
      }

      const ifEx = renderSeq(head.if, [{ id: dec, label: `IF: ${shortCond(head.cond)}` }]);
      const elseEx = head.else.length
        ? renderSeq(head.else, [{ id: dec, label: 'ELSE' }])
        : { exitIds: [] };
      const merged = [...ifEx.exitIds, ...elseEx.exitIds].map((eid) => ({ id: eid }));
      return renderSeq(tail, merged);
    }

    return renderSeq(tail, entries);
  }

  let startEntries;
  if (hasWebCall) {
    const u0 = addNode('U', 'Bắt đầu', 'evtStart');
    const u1 = addNode('U', 'Thao tác theo nghiệp vụ use case', 'act');
    const u2 = addNode('U', 'Xác nhận và gửi yêu cầu', 'act');
    edges.push(`${u0} --> ${u1} --> ${u2}`);
    const firstC = msgs.find(
      (m) => agentFor(m.from, participants) === 'Web' && agentFor(m.to, participants) === 'API',
    );
    const w1 = addNode('W', shortenWebRequest(firstC?.text || ''), 'act');
    edges.push(`${u2} --> ${w1}`);
    startEntries = [{ id: w1 }];
  } else {
    const p0 = addNode('P', 'Bắt đầu (luồng hệ thống / tích hợp)', 'evtStart');
    startEntries = [{ id: p0 }];
    addNode('U', '—', 'act');
    addNode('W', '—', 'act');
  }

  const fin = renderSeq(stmts, startEntries);
  const pEnd = addNode('P', 'Kết thúc', 'evtEnd');
  for (const eid of fin.exitIds) connect(eid, pEnd);

  const byLane = { U: [], W: [], P: [], D: [] };
  for (const n of nodes) byLane[n.lane].push(n);

  const lines = [
    "%%{init: {'flowchart': {'curve': 'basis', 'padding': 18, 'rankSpacing': 44, 'nodeSpacing': 28, 'useMaxWidth': false}}}%%",
    'flowchart TB',
    '  %% Swimlane dọc: lane xếp từ trên xuống (TB); mỗi lane giữ các bước của đúng tác nhân',
    '  linkStyle default stroke:#1a1a1a,stroke-width:1.1px',
    '  classDef act fill:#ffffff,stroke:#333333,stroke-width:1px,color:#111111',
    '  classDef dec fill:#fffef7,stroke:#92400e,stroke-width:1.2px,color:#111111',
    '  classDef err fill:#fff5f5,stroke:#b91c1c,stroke-width:1px,color:#7f1d1d',
    '  classDef evtStart fill:#111111,stroke:#111111,color:#ffffff',
    '  classDef evtEnd fill:#ffffff,stroke:#111111,stroke-width:2.5px,color:#111111',
    '  subgraph pool_lanes[" "]',
    '    direction TB',
  ];

  for (const [key, title] of [
    ['U', 'Người dùng'],
    ['W', 'Web'],
    ['P', 'API'],
    ['D', 'CSDL (DB)'],
  ]) {
    lines.push(`    subgraph ${key}_lane["${title}"]`);
    lines.push('      direction TB');
    const laneNodes = byLane[key];
    if (!laneNodes.length) lines.push(`      ${key}_empty["—"]`);
    else {
      for (const n of laneNodes) {
        if (n.extraClass === 'evtStart' || n.extraClass === 'evtEnd') lines.push(`      ${n.id}(("${n.label}"))`);
        else if (n.extraClass === 'dec') lines.push(`      ${n.id}{"${n.label}"}`);
        else lines.push(`      ${n.id}["${n.label}"]`);
      }
    }
    lines.push('    end');
  }
  lines.push('  end');

  for (const e of edges) lines.push(`  ${e}`);

  const actIds = nodes
    .filter((n) => !['evtStart', 'evtEnd', 'dec'].includes(n.extraClass))
    .map((n) => n.id);
  const decIds = nodes.filter((n) => n.extraClass === 'dec').map((n) => n.id);
  const startIds = nodes.filter((n) => n.extraClass === 'evtStart').map((n) => n.id);
  const endIds = nodes.filter((n) => n.extraClass === 'evtEnd').map((n) => n.id);
  if (actIds.length) lines.push(`  class ${actIds.join(',')} act`);
  if (decIds.length) lines.push(`  class ${decIds.join(',')} dec`);
  if (startIds.length) lines.push(`  class ${startIds.join(',')} evtStart`);
  if (endIds.length) lines.push(`  class ${endIds.join(',')} evtEnd`);
  const errIds = nodes.filter((n) => n.extraClass === 'err').map((n) => n.id);
  if (errIds.length) lines.push(`  class ${errIds.join(',')} err`);
  const stubIds = ['U_empty', 'W_empty', 'P_empty', 'D_empty'].filter((sid) =>
    lines.some((ln) => ln.includes(sid)),
  );
  if (stubIds.length) lines.push(`  class ${stubIds.join(',')} act`);
  lines.push('  style U_lane fill:#f7f7f7,stroke:#222,stroke-width:1.1px');
  lines.push('  style W_lane fill:#f0f7ff,stroke:#222,stroke-width:1.1px');
  lines.push('  style P_lane fill:#fffaf0,stroke:#222,stroke-width:1.1px');
  lines.push('  style D_lane fill:#f5fff5,stroke:#222,stroke-width:1.1px');

  return lines.join('\n');
}

function shortenWebRequest(text) {
  if (!text) return 'Gửi yêu cầu qua ứng dụng Web';
  const one = String(text).replace(/\s+/g, ' ').trim();
  const m = one.match(/^(GET|POST|PUT|PATCH|DELETE)\s+(\S+)/i);
  if (m) {
    const v = m[1].toUpperCase();
    if (v === 'GET') return 'Gửi yêu cầu tra cứu / tải dữ liệu';
    return 'Gửi yêu cầu thao tác nghiệp vụ';
  }
  return 'Gửi yêu cầu qua ứng dụng Web';
}

function sequenceBlockToMarkdown(innerSequenceBody) {
  const inner = innerSequenceBody.trim();
  const body = inner.replace(/^sequenceDiagram\s*/i, '');
  const { participants, stmts } = parseStructured(body);
  const events = eventsFromStructured(stmts);
  const mermaid = buildActivityMermaidFromTree(stmts, participants);
  const table = buildSpecTable(events, participants);
  return { mermaid, table };
}

/** Xoá bảng đặc tả bước cũ (trùng với sequence) ngay sau diagram */
function stripLegacyStepBlock(mdFragment) {
  return mdFragment.replace(
    /\n{1,2}\*\*Đặc tả bước(?:\s+xử lý)?:\*\*\s*\n+(?:\|[^\n]+\n)+/gi,
    '\n\n',
  );
}

function laneLetterFromNodeId(id) {
  const c = String(id).charAt(0).toLowerCase();
  if (c === 'u') return 'U';
  if (c === 'w') return 'W';
  if (c === 'd') return 'D';
  return 'P';
}

/** Parse node line: u_12["..."], p_3{"..."}, d_8(("...")) */
function parsePoolNodeDefLine(raw) {
  const t = String(raw).trim();
  const pm = t.match(/^(u|w|p|d)_(\w+)/);
  if (!pm) return null;
  const id = `${pm[1]}_${pm[2]}`;
  const rest = t.slice(pm[0].length);
  if (rest.startsWith('(("') && rest.endsWith('"))')) {
    const inner = rest.slice(3, -3);
    return { id, kind: 'circ', inner };
  }
  if (rest.startsWith('["') && rest.endsWith('"]')) {
    const inner = rest.slice(2, -2);
    return { id, kind: 'rect', inner };
  }
  if (rest.startsWith('{"') && rest.endsWith('"}')) {
    const inner = rest.slice(2, -2);
    return { id, kind: 'dec', inner };
  }
  return null;
}

function flattenPoolMermaidBlock(t) {
  const lines = t.split(/\r?\n/);
  const poolIdx = lines.findIndex((l) => /^\s*subgraph\s+pool_lanes\b/.test(l));
  const firstEdge = lines.findIndex((l) => /^\s*[uwpd]_\w+.*-->/.test(l));
  if (poolIdx < 0 || firstEdge < 0 || firstEdge <= poolIdx) return null;

  const header = [];
  for (let i = 0; i < poolIdx; i++) {
    let line = lines[i];
    if (/%%\{init:/.test(line)) {
      line = line
        .replace(/'useMaxWidth':\s*true/gi, "'useMaxWidth': false")
        .replace(/'rankSpacing':\s*\d+/g, "'rankSpacing': 44")
        .replace(/'nodeSpacing':\s*\d+/g, "'nodeSpacing': 28")
        .replace(/'padding':\s*\d+/g, "'padding': 18");
    }
    if (/^\s*%%\s+Bể TB/i.test(line) || /^\s*%%\s*Swimlane:/i.test(line)) {
      line = '  %% Một cột từ trên xuống; tiền tố tác nhân trên mỗi bước — chi tiết ở bảng đặc tả';
    }
    header.push(line);
  }

  const nodeLines = [];
  for (let i = poolIdx; i < firstEdge; i++) {
    const ln = lines[i];
    const tr = ln.trim();
    if (
      /subgraph\s+pool_lanes/i.test(tr) ||
      /^\s*direction\s+LR\s*$/i.test(tr) ||
      /subgraph\s+\w+_lane/i.test(tr) ||
      /^\s*direction\s+TB\s*$/i.test(tr) ||
      /^end\s*$/i.test(tr)
    ) {
      continue;
    }
    const p = parsePoolNodeDefLine(ln);
    if (!p) continue;
    const L = laneLetterFromNodeId(p.id);
    const disp = labelWithLane(L, p.inner);
    if (p.kind === 'circ') nodeLines.push(`  ${p.id}(("${disp}"))`);
    else if (p.kind === 'dec') nodeLines.push(`  ${p.id}{"${disp}"}`);
    else nodeLines.push(`  ${p.id}["${disp}"]`);
  }

  const tail = lines
    .slice(firstEdge)
    .filter((l) => !/^\s*style\s+(U|W|P|D)_lane\b/i.test(l));

  return [...header, ...nodeLines, ...tail].join('\n');
}

function upgradePoolLanesToFlatTb(md) {
  return md.replace(/```mermaid\n([\s\S]*?)```/gi, (full, inner) => {
    const t = inner.trimEnd();
    if (!/\bsubgraph\s+pool_lanes\b/.test(t)) return full;
    const next = flattenPoolMermaidBlock(t);
    return next ? '```mermaid\n' + next + '\n```' : full;
  });
}

function toVerticalSwimlaneMermaid(t) {
  const lines = t.split(/\r?\n/);
  const firstNode = lines.findIndex((l) => parsePoolNodeDefLine(l));
  const firstEdge = lines.findIndex((l) => /^\s*[uwpd]_\w+.*-->/.test(l));
  if (firstNode < 0 || firstEdge < 0 || firstEdge <= firstNode) return null;

  const header = [];
  for (let i = 0; i < firstNode; i++) {
    let line = lines[i];
    if (/^\s*flowchart\s+LR\b/i.test(line)) line = line.replace(/\bLR\b/i, 'TB');
    if (/^\s*%%\s*(Bể TB|Swimlane:|Một cột từ trên xuống)/i.test(line)) {
      line = '  %% Swimlane dọc: lane xếp từ trên xuống (TB); mỗi lane giữ các bước của đúng tác nhân';
    }
    if (/^\s*subgraph\s+pool_lanes\b/i.test(line)) continue;
    if (/^\s*subgraph\s+[UWPD]_lane\b/i.test(line)) continue;
    if (/^\s*direction\s+(LR|TB)\s*$/i.test(line)) continue;
    if (/^\s*end\s*$/i.test(line)) continue;
    header.push(line);
  }

  const laneDefs = { U: [], W: [], P: [], D: [] };
  for (let i = firstNode; i < firstEdge; i++) {
    const p = parsePoolNodeDefLine(lines[i]);
    if (!p) continue;
    const lane = laneLetterFromNodeId(p.id);
    const inner = escLabel(stripLanePrefix(p.inner));
    laneDefs[lane].push({ id: p.id, kind: p.kind, inner });
  }

  const out = [...header, '  subgraph pool_lanes[" "]', '    direction TB'];
  for (const [key, title] of [
    ['U', 'Người dùng'],
    ['W', 'Web'],
    ['P', 'API'],
    ['D', 'CSDL (DB)'],
  ]) {
    out.push(`    subgraph ${key}_lane["${title}"]`);
    out.push('      direction TB');
    const list = laneDefs[key];
    if (!list.length) out.push(`      ${key}_empty["—"]`);
    else {
      for (const n of list) {
        if (n.kind === 'circ') out.push(`      ${n.id}(("${n.inner}"))`);
        else if (n.kind === 'dec') out.push(`      ${n.id}{"${n.inner}"}`);
        else out.push(`      ${n.id}["${n.inner}"]`);
      }
    }
    out.push('    end');
  }
  out.push('  end');

  const tail = lines
    .slice(firstEdge)
    .filter((l) => !/^\s*style\s+(U|W|P|D)_lane\b/i.test(l));
  out.push(...tail);
  out.push('  style U_lane fill:#f7f7f7,stroke:#222,stroke-width:1.1px');
  out.push('  style W_lane fill:#f0f7ff,stroke:#222,stroke-width:1.1px');
  out.push('  style P_lane fill:#fffaf0,stroke:#222,stroke-width:1.1px');
  out.push('  style D_lane fill:#f5fff5,stroke:#222,stroke-width:1.1px');

  return out.join('\n');
}

function upgradeAllActivitiesToVerticalSwimlane(md) {
  return md.replace(/```mermaid\n([\s\S]*?)```/gi, (full, inner) => {
    const t = inner.trimEnd();
    if (!/\b(flowchart|graph)\b/i.test(t)) return full;
    const next = toVerticalSwimlaneMermaid(t);
    return next ? '```mermaid\n' + next + '\n```' : full;
  });
}

/** Đồng bộ các activity swimlane cũ (flowchart LR) → TB + pool (lane = cột, bước trong lane = dọc). */
function upgradeSwimlaneActivityToTb(md) {
  return md.replace(/```mermaid\n([\s\S]*?)```/gi, (full, inner) => {
    const t = inner.trimEnd();
    if (!/\bflowchart\s+LR\b/i.test(t)) return full;
    if (!/\bsubgraph\s+U_lane\b/.test(t)) return full;
    if (/\bsubgraph\s+pool_lanes\b/.test(t)) return full;
    const lines = t.split(/\r?\n/);
    const laneStart = lines.findIndex((l) => /^\s*subgraph\s+U_lane\b/.test(l));
    const firstEdge = lines.findIndex((l) => /^  [uwpd]_\w+\s*-->/.test(l));
    if (laneStart < 0 || firstEdge < 0 || firstEdge <= laneStart) return full;
    const outs = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^\s*flowchart\s+LR\b/i.test(line)) {
        outs.push(line.replace(/\bLR\b/i, 'TB'));
        continue;
      }
      if (/^\s*%%\s*Swimlane:/.test(line)) {
        outs.push(
          '  %% Bể TB: các lane xếp cạnh nhau (LR); trong mỗi lane bước xếp dọc (TB) — chi tiết ở bảng đặc tả',
        );
        continue;
      }
      if (i === laneStart) {
        outs.push('  subgraph pool_lanes[" "]');
        outs.push('    direction LR');
      }
      if (i >= laneStart && i < firstEdge) {
        outs.push(/^  /.test(line) ? `  ${line}` : line);
        continue;
      }
      if (i === firstEdge) outs.push('  end');
      outs.push(line);
    }
    return '```mermaid\n' + outs.join('\n') + '\n```';
  });
}

function convertMarkdown(md) {
  let out = md.replace(
    /\*\*Sequence Diagram:\*\*(\s*\n)+```mermaid\s*\n(sequenceDiagram[\s\S]*?)```/gi,
    (_m, _sep, seqInner) => {
      const { mermaid, table } = sequenceBlockToMarkdown(seqInner);
      return (
        '**Activity diagram & bảng đặc tả luồng:**\n\n' +
        '```mermaid\n' +
        mermaid +
        '\n```\n\n' +
        '**Bảng đặc tả luồng (một bảng — đủ chi tiết như sequence):**\n\n' +
        table
      );
    },
  );
  out = stripLegacyStepBlock(out);
  return out;
}

const md = fs.readFileSync(mdPath, 'utf8');
let next = convertMarkdown(md);
next = upgradeSwimlaneActivityToTb(next);
next = upgradePoolLanesToFlatTb(next);
next = upgradeAllActivitiesToVerticalSwimlane(next);
fs.writeFileSync(mdPath, next, 'utf8');
console.log('Updated', path.relative(root, mdPath));
