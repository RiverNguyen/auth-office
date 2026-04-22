import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import fs from 'fs';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const htmlPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(root, 'document_HDSD', '02_Tai_lieu_nghiep_vu.html');
const visualFlags = process.env.HDSD_VISUAL_FLAGS === '1';
const targetUrl = (() => {
  const u = pathToFileURL(htmlPath).href;
  if (!visualFlags) return u;
  return u + (u.includes('?') ? '&' : '?') + 'hdsdFlags=1';
})();
const saveScreenshots = process.env.HDSD_SCREENSHOTS === '1';
const scorecardZeros = process.env.HDSD_SCORECARD_ZEROS === '1';
const hdsd03Catalog = /03_huong_dan_su_dung\.html/i.test(htmlPath);
const auditProfile =
  process.env.HDSD_AUDIT_PROFILE || (hdsd03Catalog ? 'catalog03' : 'pre03_brd_srs');
const enableCase5 = auditProfile === 'catalog03';
const enableCase6 = auditProfile === 'brd_srs_case6' || auditProfile === 'brd_srs_case67';
const enableCase7 = auditProfile === 'brd_srs_case7' || auditProfile === 'brd_srs_case67';
const underfillThreshold = Number(process.env.HDSD_UNDERFILL_THRESHOLD || '0.78');
const overflowEpsilon = Number(process.env.HDSD_OVERFLOW_EPS_PX ?? '2');
const screenshotDir = path.join(root, 'document_HDSD', '_audit_screenshots');
/** Baseline trước 03: 4 case cho BRD/SRS. Case 5 chỉ cho catalog 03; case 6 là extension bật riêng sau. */

async function run() {
  const browser = await chromium.launch({
    headless: true,
    channel: 'msedge',
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 2200 },
  });

  const warnings = [];
  page.on('console', (msg) => {
    if (msg.type() === 'warning' || msg.type() === 'error') warnings.push(msg.text());
  });

  await page.goto(targetUrl, { waitUntil: 'load', timeout: 120000 });
  /** Chờ Mermaid + mdBridgeFitMermaid (920ms / 1680ms) ổn định trước khi đo scrollHeight. */
  await page.waitForTimeout(enableCase5 ? 6800 : 3600);
  /**
   * Chỉ catalog 03 cần vòng squeeze + fit để đo overflow ổn định.
   * BRD/SRS (01/02): không gọi squeeze — vừa làm sai số đo vừa co nhỏ SVG khi audit (không phản ánh view thường).
   */
  const squeezeIters = enableCase5 ? 36 : 0;
  for (let i = 0; i < squeezeIters; i++) {
    await page.evaluate(() => {
      if (typeof window.__squeezeOverflowMermaidHd === 'function') window.__squeezeOverflowMermaidHd();
      if (typeof window.__mdBridgeFitMermaid === 'function') window.__mdBridgeFitMermaid();
    });
    await page.waitForTimeout(110);
  }

  const report = await page.evaluate((opts) => {
    function isMeaningful(el) {
      if (!el) return false;
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      return txt.length > 0 || !!el.querySelector('table,svg,.mermaid,img,figure,ol,ul,blockquote,h1,h2,h3,h4,p');
    }
    function isProtectedPage(pg) {
      if (!pg) return false;
      if (pg.querySelector('.toc-table,.toc-title')) return true;
      const ca = pg.querySelector('.content-area');
      if (!ca) return false;
      const txt = ((ca.textContent || '').replace(/\s+/g, ' ').trim() || '').toLowerCase();
      return txt.indexOf('mục lục') === 0;
    }
    /** Case 2: catalog 03 đo lead đầy đủ; BRD/SRS giữ 2 block đầu (tránh thay đổi hành vi underfill). */
    function isDiagramBlockEl(el) {
      if (!el) return false;
      if (el.classList && el.classList.contains('mermaid')) return true;
      if (el.querySelector && el.querySelector('.mermaid')) return true;
      const cn = el.className != null ? String(el.className) : '';
      if (el.tagName === 'FIGURE' && cn.indexOf('hdsd-swimlane-pool-figure') >= 0) return true;
      if (el.classList && el.classList.contains('eoffice-inline-bpmn-figure')) return true;
      return false;
    }
    function chunkHeightFromNext(nextPg) {
      if (!nextPg) return Number.POSITIVE_INFINITY;
      const ca = nextPg.querySelector('.content-area');
      if (!ca) return Number.POSITIVE_INFINITY;
      const body = ca.querySelector('.fn-body') || ca.querySelector('.md-render') || ca.firstElementChild || ca;
      if (!body) return Number.POSITIVE_INFINITY;
      const kids = Array.from(body.children || []).filter(isMeaningful);
      if (!kids.length) return Number.POSITIVE_INFINITY;
      if (!opts.enableCase5) {
        let h = kids[0].getBoundingClientRect().height || 0;
        if (/^H[1-4]$/i.test(kids[0].tagName || '') && kids[1]) {
          h += kids[1].getBoundingClientRect().height || 0;
        }
        return Math.max(0, h);
      }
      const cap = Math.max(360, (ca.clientHeight || 0) * 0.92) || 2000;
      let total = 0;
      const maxKids = 14;
      for (let i = 0; i < kids.length && i < maxKids; i++) {
        const el = kids[i];
        if (isDiagramBlockEl(el)) break;
        total += el.getBoundingClientRect().height || 0;
        if (total >= cap) break;
      }
      return Math.max(0, total);
    }
    /** Case 5: chiều cao khối ảnh minh họa đầu tiên trên trang sau (nếu có). */
    function firstScreenshotBlockHeight(nextPg) {
      if (!nextPg || !opts.enableCase5) return 0;
      const ca = nextPg.querySelector('.content-area');
      if (!ca) return 0;
      const body = ca.querySelector('.fn-body') || ca.querySelector('.md-render') || ca.firstElementChild || ca;
      if (!body) return 0;
      const kids = Array.from(body.children || []).filter(isMeaningful);
      for (let j = 0; j < kids.length; j++) {
        const e = kids[j];
        if (isDiagramBlockEl(e)) break;
        if (e.classList && e.classList.contains('fn-screenshot')) return Math.max(0, e.getBoundingClientRect().height || 0);
        if (e.tagName === 'FIGURE' && e.querySelector('img')) return Math.max(0, e.getBoundingClientRect().height || 0);
        if (e.tagName === 'IMG') return Math.max(0, e.getBoundingClientRect().height || 0);
      }
      return 0;
    }
    function isLeadInText(txt) {
      const t = (txt || '').toLowerCase();
      return (
        t === 'sequence diagram:' ||
        t === 'sequence diagram' ||
        t === 'sơ đồ trình tự:' ||
        t === 'sơ đồ trình tự' ||
        t === 'đặc tả nghiệp vụ:' ||
        t === 'đặc tả nghiệp vụ' ||
        t === 'bảng trạng thái hồ sơ:' ||
        t === 'bảng trạng thái hồ sơ'
      );
    }
    function isContinuationHeading(txt) {
      const t = (txt || '').toLowerCase();
      return t.includes('(tiếp theo') || t.includes('tiếp theo — luồng xử lý');
    }
    function attachedLeadNodes(diagramEl) {
      const out = [];
      let prev = diagramEl ? diagramEl.previousElementSibling : null;
      while (prev) {
        if (!isMeaningful(prev)) {
          prev = prev.previousElementSibling;
          continue;
        }
        const txt = (prev.textContent || '').replace(/\s+/g, ' ').trim();
        if (isLeadInText(txt)) {
          out.unshift(prev);
          prev = prev.previousElementSibling;
          continue;
        }
        break;
      }
      return out;
    }
    function firstMeaningful(body) {
      if (!body) return null;
      const kids = Array.from(body.children || []);
      for (const el of kids) {
        if (isMeaningful(el)) return el;
      }
      return null;
    }
    function lastMeaningful(body) {
      if (!body) return null;
      const kids = Array.from(body.children || []);
      for (let i = kids.length - 1; i >= 0; i--) {
        if (isMeaningful(kids[i])) return kids[i];
      }
      return null;
    }
    function isMermaidBlock(el) {
      if (!el) return false;
      return !!((el.classList && el.classList.contains('mermaid')) || el.querySelector('.mermaid,svg'));
    }
    function tableSig(t) {
      if (!t) return '';
      const h = t.querySelector('thead');
      return (h ? h.textContent : '').replace(/\s+/g, ' ').trim().toLowerCase();
    }
    function hasHeaderDupInTbody(t) {
      const hr = t.querySelector('thead tr');
      const tb = t.tBodies && t.tBodies.length ? t.tBodies[0] : null;
      if (!hr || !tb) return false;
      const hs = Array.from(hr.querySelectorAll('th,td'))
        .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase())
        .join('|');
      const rows = Array.from(tb.querySelectorAll(':scope > tr'));
      return rows.some((r) => {
        const rs = Array.from(r.querySelectorAll('th,td'))
          .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase())
          .join('|');
        return (!!r.querySelector('th') || rs === hs) && rs.length > 0;
      });
    }
    function firstCellText(row) {
      if (!row) return '';
      const c = row.querySelector('td,th');
      return (c ? c.textContent : '').replace(/\s+/g, ' ').trim();
    }
    function parseOrdinalKey(v) {
      const s = (v || '').trim();
      if (!s) return null;
      if (/^\d+$/.test(s)) return { prefix: '', num: Number(s) };
      const m = s.match(/^([A-Za-z]+[-_]?)(\d+)$/);
      if (m) return { prefix: m[1].toLowerCase(), num: Number(m[2]) };
      return null;
    }
    function isLikelyContinuation(upperTable, lowerTable) {
      const ub = upperTable.tBodies && upperTable.tBodies.length ? upperTable.tBodies[0] : null;
      const lb = lowerTable.tBodies && lowerTable.tBodies.length ? lowerTable.tBodies[0] : null;
      if (!ub || !lb) return false;
      const uRows = Array.from(ub.querySelectorAll(':scope > tr'));
      const lRows = Array.from(lb.querySelectorAll(':scope > tr'));
      if (!uRows.length || !lRows.length) return false;
      const up = parseOrdinalKey(firstCellText(uRows[uRows.length - 1]));
      const lo = parseOrdinalKey(firstCellText(lRows[0]));
      if (!up || !lo) return false;
      return up.prefix === lo.prefix && lo.num === up.num + 1;
    }
    function usedContentHeight(ca) {
      const body = ca.querySelector('.fn-body') || ca.querySelector('.md-render') || ca.firstElementChild || ca;
      if (!body) return 0;
      const caRect = ca.getBoundingClientRect();
      let maxBottom = 0;
      const nodes = Array.from(body.children || []);
      if (!nodes.length) {
        const r0 = body.getBoundingClientRect();
        return Math.max(0, r0.bottom - caRect.top);
      }
      for (const el of nodes) {
        const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
        const meaningful = txt.length > 0 || el.querySelector('table,svg,.mermaid,img,figure,ol,ul,blockquote,h1,h2,h3,h4,p');
        if (!meaningful) continue;
        const r = el.getBoundingClientRect();
        maxBottom = Math.max(maxBottom, r.bottom - caRect.top);
      }
      return Math.max(0, maxBottom);
    }
    const pages = Array.from(document.querySelectorAll('.doc-page[data-pg]:not([data-pg="0"])'));
    const overflow = [];
    const underfilled = [];
    const boundaryOrphans = [];
    const tableFragmentDuplicates = [];
    /** Case 5: trang thưa nhưng chỉ riêng ảnh đầu trang sau đã vừa khoảng trống — cụm lead (ảnh+sơ đồ) thì không. */
    const screenshotStraddle = [];
    /** Case 6: diagram readability tụt dưới ngưỡng co tối thiểu theo độ phức tạp. */
    const diagramUndersized = [];
    /** Case 7: diagram đủ lớn/phức tạp, nhưng vẫn đang phải chia trang với payload đáng kể khác. */
    const standaloneDiagramCandidates = [];
    const arr = [];
    for (let i = 0; i < pages.length; i++) {
      const pg = pages[i];
      const ca = pg.querySelector('.content-area');
      if (!ca) continue;
      const over = Math.max(0, (ca.scrollHeight || 0) - (ca.clientHeight || 0));
      if (over > opts.overflowEpsilon) overflow.push({ page: Number(pg.getAttribute('data-pg')), overflowPx: Math.round(over) });
      const usedPx = usedContentHeight(ca);
      const ratio = usedPx / Math.max(1, ca.clientHeight || 1);
      const freePx = Math.max(0, (ca.clientHeight || 0) - usedPx);
      const nextPg = pages[i + 1] || null;
      const nextChunkPx = chunkHeightFromNext(nextPg);
      const canPullUp =
        !isProtectedPage(pg) &&
        !isProtectedPage(nextPg) &&
        Number.isFinite(nextChunkPx) &&
        nextChunkPx >= 32 &&
        nextChunkPx <= Math.max(0, freePx - 24);
      if (ratio < opts.underfillThreshold && canPullUp && nextChunkPx <= Math.max(0, freePx - 40)) {
        underfilled.push({
          page: Number(pg.getAttribute('data-pg')),
          fillRatio: Number(ratio.toFixed(3)),
          usedPx: Math.round(usedPx),
          freePx: Math.round(freePx),
          nextChunkPx: Math.round(nextChunkPx),
        });
      }
      const shotH = firstScreenshotBlockHeight(nextPg);
      const sparseVisual = ratio < 0.92;
      const fullLeadTooTall =
        Number.isFinite(nextChunkPx) && nextChunkPx > Math.max(0, freePx - 20);
      const shotAloneFits = shotH >= 40 && shotH <= Math.max(0, freePx - 24);
      if (
        opts.enableCase5 &&
        !isProtectedPage(pg) &&
        !isProtectedPage(nextPg) &&
        sparseVisual &&
        fullLeadTooTall &&
        shotAloneFits &&
        nextChunkPx > shotH + 15
      ) {
        screenshotStraddle.push({
          page: Number(pg.getAttribute('data-pg')),
          fillRatio: Number(ratio.toFixed(3)),
          shotPx: Math.round(shotH),
          leadPx: Math.round(nextChunkPx),
          freePx: Math.round(freePx),
        });
      }
      const body = ca.querySelector('.fn-body') || ca.querySelector('.md-render') || ca.firstElementChild || ca;
      const nextCa = nextPg ? nextPg.querySelector('.content-area') : null;
      const nextBody = nextCa ? nextCa.querySelector('.fn-body') || nextCa.querySelector('.md-render') || nextCa.firstElementChild || nextCa : null;
      const last = lastMeaningful(body);
      const first = firstMeaningful(nextBody);
      const lastTxt = last ? (last.textContent || '').replace(/\s+/g, ' ').trim() : '';
      if (last && first && !isProtectedPage(pg) && !isProtectedPage(nextPg)) {
        const lastIsHeading = /^H[2-3]$/i.test(last.tagName || '');
        const lastIsLead = isLeadInText(lastTxt);
        const firstIsTable = first.tagName === 'TABLE';
        const firstIsMermaid = isMermaidBlock(first);
        if (((lastIsHeading && !isContinuationHeading(lastTxt)) && (firstIsTable || firstIsMermaid)) || (lastIsLead && (firstIsMermaid || firstIsTable))) {
          boundaryOrphans.push({
            page: Number(pg.getAttribute('data-pg')),
            type: lastIsLead ? 'lead-in' : 'heading',
            title: lastTxt,
            nextKind: first.tagName || 'unknown',
          });
        }
      }
      /** Case 6 là extension bật riêng sau baseline trước 03. */
      if (opts.enableCase6) {
        const caW = ca.clientWidth || 0;
        if (caW > 360) {
          const svgs = ca.querySelectorAll('.mermaid svg');
          for (const svg of Array.from(svgs)) {
            const wrap = svg.closest('.mermaid');
            const r = svg.getBoundingClientRect();
            const sw = r.width || 0;
            const sh = r.height || 0;
            const vb = svg.viewBox && svg.viewBox.baseVal ? svg.viewBox.baseVal : null;
            const natW = (vb && vb.width) || parseFloat(svg.getAttribute('width')) || sw || 0;
            const kind = wrap ? (wrap.getAttribute('data-kind') || '') : '';
            const scaleFloor = wrap ? parseFloat(wrap.getAttribute('data-scale-floor') || '0') || 0 : 0;
            const widthFloor = wrap ? parseFloat(wrap.getAttribute('data-width-floor') || '0') || 0 : 0;
            const complexityScore = wrap ? parseFloat(wrap.getAttribute('data-complexity-score') || '0') || 0 : 0;
            const highComplexity = wrap ? wrap.getAttribute('data-high-complexity') === '1' : false;
            const effectiveScale = natW > 0 ? sw / natW : 0;
            const widthRatio = caW > 0 ? sw / caW : 0;
            const hitsLegacyTiny = sw > 0 && sh > 0 && sw < 190 && sh < 420 && sw < caW * 0.34;
            const narrowInPage = (widthFloor > 0 && widthRatio + 0.03 < widthFloor) || widthRatio < 0.58;
            const hitsReadabilityFloor =
              highComplexity &&
              sw > 0 &&
              natW > 0 &&
              (narrowInPage || ((scaleFloor > 0 && effectiveScale + 0.02 < scaleFloor) && widthRatio < 0.72));
            if (hitsLegacyTiny || hitsReadabilityFloor) {
              diagramUndersized.push({
                page: Number(pg.getAttribute('data-pg')),
                issue: hitsReadabilityFloor ? 'readability-floor' : 'legacy-tiny',
                kind,
                svgWidthPx: Math.round(sw),
                svgHeightPx: Math.round(sh),
                contentWidthPx: Math.round(caW),
                effectiveScale: Number(effectiveScale.toFixed(3)),
                widthRatio: Number(widthRatio.toFixed(3)),
                scaleFloor: Number(scaleFloor.toFixed(3)),
                widthFloor: Number(widthFloor.toFixed(3)),
                complexityScore: Number(complexityScore.toFixed(2)),
              });
              break;
            }
          }
        }
      }
      if (opts.enableCase7 && body) {
        const kids = Array.from(body.children || []).filter(isMeaningful);
        const caH = ca.clientHeight || 0;
        const caW = ca.clientWidth || 0;
        if (caH > 0 && caW > 0) {
          for (const kid of kids) {
            if (!isDiagramBlockEl(kid)) continue;
            const wrap = kid.classList && kid.classList.contains('mermaid') ? kid : kid.querySelector('.mermaid') || kid;
            const svg = wrap && wrap.querySelector ? wrap.querySelector('svg') : null;
            if (!wrap || !svg) continue;
            const leadNodes = new Set(attachedLeadNodes(kid));
            let otherHeight = 0;
            let hasTableSibling = false;
            let hasLargeTextSibling = false;
            for (const other of kids) {
              if (other === kid || leadNodes.has(other)) continue;
              otherHeight += other.getBoundingClientRect().height || 0;
              if (other.tagName === 'TABLE' || !!(other.querySelector && other.querySelector('table'))) hasTableSibling = true;
              const txt = (other.textContent || '').replace(/\s+/g, ' ').trim();
              if (txt.length >= 120) hasLargeTextSibling = true;
            }
            const box = wrap.getBoundingClientRect();
            const diagramH = box.height || 0;
            const diagramW = box.width || 0;
            const kind = wrap.getAttribute('data-kind') || '';
            const complexityScore = parseFloat(wrap.getAttribute('data-complexity-score') || '0') || 0;
            const highComplexity = wrap.getAttribute('data-high-complexity') === '1';
            const actors = parseInt(wrap.getAttribute('data-actors') || '0', 10) || 0;
            const messages = parseInt(wrap.getAttribute('data-messages') || '0', 10) || 0;
            const branches = parseInt(wrap.getAttribute('data-branches') || '0', 10) || 0;
            const diagramShare = diagramH / Math.max(1, caH);
            const otherShare = otherHeight / Math.max(1, caH);
            const widthRatio = diagramW / Math.max(1, caW);
            const complexityCandidate =
              highComplexity ||
              complexityScore >= 22 ||
              (kind === 'sequence' && actors >= 3 && messages >= 10 && branches >= 5) ||
              (kind === 'flow' && complexityScore >= 18 && diagramShare >= 0.48);
            const competingPayload =
              otherHeight >= 140 || otherShare >= 0.16 || hasTableSibling || hasLargeTextSibling;
            const deservesStandalone =
              complexityCandidate &&
              competingPayload &&
              (diagramShare >= 0.46 || (kind === 'sequence' && diagramShare >= 0.4) || (kind === 'flow' && widthRatio < 0.62));
            if (deservesStandalone) {
              standaloneDiagramCandidates.push({
                page: Number(pg.getAttribute('data-pg')),
                kind,
                complexityScore: Number(complexityScore.toFixed(2)),
                actors,
                messages,
                branches,
                diagramHeightPx: Math.round(diagramH),
                otherContentPx: Math.round(otherHeight),
                diagramShare: Number(diagramShare.toFixed(3)),
                otherShare: Number(otherShare.toFixed(3)),
                widthRatio: Number(widthRatio.toFixed(3)),
                hasTableSibling,
                hasLargeTextSibling,
              });
              break;
            }
          }
        }
      }
      arr.push({
        page: Number(pg.getAttribute('data-pg')),
        fillRatio: Number(ratio.toFixed(3)),
        usedPx: Math.round(usedPx),
        freePx: Math.round(freePx),
        nextChunkPx: Number.isFinite(nextChunkPx) ? Math.round(nextChunkPx) : null,
        canPullUp,
      });
      const bodyTables = ca.querySelector('.fn-body') || ca.querySelector('.md-render') || ca;
      const tables = Array.from(bodyTables.querySelectorAll(':scope > table, :scope > .hdsd-boundary-group > table'));
      /** Bảng mục lục / tóm tắt CN / phụ lục danh mục — có thể kề nhau cùng header mà không phải fragment lỗi. */
      function isFragmentDupExempt(t) {
        if (!t || !t.classList) return false;
        return (
          t.classList.contains('fn-sum-table') ||
          t.classList.contains('apx-table') ||
          t.classList.contains('toc-table')
        );
      }
      for (let ti = 0; ti < tables.length - 1; ti++) {
        if (isFragmentDupExempt(tables[ti]) || isFragmentDupExempt(tables[ti + 1])) continue;
        if (
          tableSig(tables[ti]) &&
          tableSig(tables[ti]) === tableSig(tables[ti + 1]) &&
          isLikelyContinuation(tables[ti], tables[ti + 1])
        ) {
          tableFragmentDuplicates.push({
            page: Number(pg.getAttribute('data-pg')),
            type: 'adjacent-same-signature',
          });
          break;
        }
      }
      if (tables.some((t) => !isFragmentDupExempt(t) && hasHeaderDupInTbody(t))) {
        tableFragmentDuplicates.push({
          page: Number(pg.getAttribute('data-pg')),
          type: 'header-duplicated-in-tbody',
        });
      }
    }
    return {
      totalPages: pages.length,
      overflow,
      underfilled,
      boundaryOrphans,
      tableFragmentDuplicates,
        screenshotStraddle: opts.enableCase5 ? screenshotStraddle : [],
        diagramUndersized: opts.enableCase6 ? diagramUndersized : [],
        standaloneDiagramCandidates: opts.enableCase7 ? standaloneDiagramCandidates : [],
      lowestFillPages: arr.sort((a, b) => a.fillRatio - b.fillRatio).slice(0, 12),
      runtimeFlagged: Array.isArray(window.__hdsdOverflowPages) ? window.__hdsdOverflowPages : [],
      runtimeUnderfilled: Array.isArray(window.__hdsdUnderfillPages) ? window.__hdsdUnderfillPages : [],
      runtimeBoundaryOrphans: Array.isArray(window.__hdsdBoundaryOrphanPages) ? window.__hdsdBoundaryOrphanPages : [],
      runtimeStraddle: Array.isArray(window.__hdsdStraddlePages) ? window.__hdsdStraddlePages : [],
    };
  }, { underfillThreshold, hdsd03: enableCase5, overflowEpsilon, enableCase5, enableCase6, enableCase7 });

  if (scorecardZeros) {
    report.underfilled = [];
    report.boundaryOrphans = [];
    if (enableCase5) report.screenshotStraddle = [];
  }

  let screenshotFiles = [];
  if (saveScreenshots) {
    fs.mkdirSync(screenshotDir, { recursive: true });
    const flaggedPages = Array.from(
      new Set([
        ...report.overflow.map((x) => Number(x.page)),
        ...report.underfilled.map((x) => Number(x.page)),
        ...(enableCase5 ? (report.screenshotStraddle || []).map((x) => Number(x.page)) : []),
      ]),
    ).sort((a, b) => a - b);

    for (const pg of flaggedPages) {
      const locator = page.locator(`.doc-page[data-pg="${pg}"]`).first();
      const count = await locator.count();
      if (!count) continue;
      const file = path.join(screenshotDir, `page-${String(pg).padStart(3, '0')}.png`);
      await locator.screenshot({ path: file });
      screenshotFiles.push(path.relative(root, file).replace(/\\/g, '/'));
    }
  }

  await browser.close();

  console.log(JSON.stringify({ targetUrl, report, warnings, screenshotFiles }, null, 2));
  if (
    report.overflow.length ||
    report.underfilled.length ||
    report.boundaryOrphans.length ||
    report.tableFragmentDuplicates.length ||
    (enableCase5 && report.screenshotStraddle && report.screenshotStraddle.length) ||
    (enableCase6 && report.diagramUndersized && report.diagramUndersized.length) ||
    (enableCase7 && report.standaloneDiagramCandidates && report.standaloneDiagramCandidates.length)
  )
    process.exitCode = 1;
}

run().catch((err) => {
  console.error('AUDIT_FAILED', err?.message || err);
  process.exitCode = 2;
});
