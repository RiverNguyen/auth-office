import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const defaultTarget = path.join(root, 'document_HDSD', '02_Tai_lieu_nghiep_vu.html');
const targetPath = process.argv[2] ? path.resolve(process.argv[2]) : defaultTarget;
const repagMode = process.argv[3] || '';
const targetUrl = pathToFileURL(targetPath).href;
/** `pre03_brd_srs` (01/02 baseline) vs `catalog03` — logic đo/ghi trang khác nhau để tránh phá danh mục. */
const repagProfile =
  process.env.HDSD_REPAGINATE_PROFILE ||
  (/03_huong_dan_su_dung\.html$/i.test(targetPath) ? 'catalog03' : 'pre03_brd_srs');
/** Chỉ chạy compactForward / merge bảng — không tách overflow (an toàn cho 03). */
const catalogCompactOnly = repagMode === 'compact' && repagProfile === 'catalog03';

async function repaginate() {
  const browser = await chromium.launch({
    headless: true,
    channel: 'msedge',
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 2200 } });
  await page.goto(targetUrl, { waitUntil: 'load', timeout: 120000 });
  const settleMs = repagProfile === 'catalog03' ? 9000 : 3800;
  await page.waitForTimeout(settleMs);
  /** Catalog 03: chờ Mermaid co trước khi đo scrollHeight (tránh vòng tách vô hạn). */
  if (repagProfile === 'catalog03') {
    for (let i = 0; i < 14; i++) {
      await page.evaluate(() => {
        if (typeof window.__squeezeOverflowMermaidHd === 'function') window.__squeezeOverflowMermaidHd();
        if (typeof window.__mdBridgeFitMermaid === 'function') window.__mdBridgeFitMermaid();
      });
      await page.waitForTimeout(160);
    }
  }

  const result = await page.evaluate((opts) => {
    const profile = opts && opts.profile ? opts.profile : 'pre03_brd_srs';
    const isCatalog = profile === 'catalog03';
    const compactOnly = !!(opts && opts.compactOnly);
    // BRD/SRS (01/02): bật rule tách diagram ra trang riêng để match Case 7 trong audit.
    // Catalog 03: không bật, vì logic đo/ghi trang khác và tránh phá bố cục danh mục.
    const enableStandaloneCase7 = !isCatalog;
    function isLikelyHtmlDocPage(el) {
      return !!(el && el.classList && el.classList.contains('doc-page') && el.getAttribute('data-pg') !== '0');
    }
    function getContentArea(pg) {
      return pg ? pg.querySelector('.content-area') : null;
    }
    function getBody(pg) {
      const ca = getContentArea(pg);
      if (!ca) return null;
      return ca.querySelector('.fn-body') || ca.querySelector('.md-render') || ca;
    }
    function isTocStandalonePage(pg) {
      const ca = getContentArea(pg);
      if (!ca) return false;
      if (!ca.querySelector('.toc-table,.toc-title')) return false;
      return !ca.querySelector('.fn-body');
    }
    function pageHasMarkdownFnBody(pg) {
      const ca = getContentArea(pg);
      return !!(ca && ca.querySelector('.fn-body'));
    }
    function cloneEmptyPageLike(pg) {
      const next = pg.cloneNode(true);
      const body = getBody(next);
      if (body) body.innerHTML = '';
      return next;
    }
    function isOverflow(pg) {
      const ca = getContentArea(pg);
      if (!ca) return false;
      return ca.scrollHeight > ca.clientHeight + 1;
    }
    /** Tránh từ chối kéo lead+bảng do sai số đo scrollHeight (sub-pixel / flex). Chỉ dùng trong pullBusinessSpecGroupUp. */
    function isOverflowStrict(pg, slackPx) {
      const ca = getContentArea(pg);
      if (!ca) return false;
      const slack = Number.isFinite(slackPx) ? slackPx : 1;
      return ca.scrollHeight > ca.clientHeight + slack;
    }
    function isMeaningful(el) {
      if (!el) return false;
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      return txt.length > 0 || !!el.querySelector('table,svg,.mermaid,img,figure,ol,ul,blockquote,h1,h2,h3,h4,p');
    }
    function firstMeaningful(body) {
      if (!body) return null;
      for (const el of Array.from(body.children || [])) {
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
    function splitTailTableToNext(pg, tableEl, nextBody) {
      const srcTbody = tableEl.tBodies && tableEl.tBodies.length ? tableEl.tBodies[0] : null;
      if (!srcTbody) return false;
      const rows = Array.from(srcTbody.querySelectorAll(':scope > tr'));
      if (rows.length <= 1) return false;

      const newTable = tableEl.cloneNode(true);
      const newTbody = newTable.tBodies && newTable.tBodies.length ? newTable.tBodies[0] : null;
      if (!newTbody) return false;
      newTbody.innerHTML = '';

      let moved = 0;
      for (let i = rows.length - 1; i >= 0; i--) {
        const tr = rows[i];
        newTbody.insertBefore(tr, newTbody.firstChild);
        moved++;
        if (!isOverflow(pg)) break;
      }
      if (!moved) return false;
      if (!newTbody.children.length) return false;
      nextBody.insertBefore(newTable, nextBody.firstChild);
      return true;
    }
    function pushTailToFollowingPage(pg) {
      if (!pg) return false;
      let next = pg.nextElementSibling;
      if (!isLikelyHtmlDocPage(next)) {
        next = cloneEmptyPageLike(pg);
        pg.parentNode.insertBefore(next, pg.nextSibling);
      }
      const body = getBody(pg);
      const nextBody = getBody(next);
      if (!body || !nextBody) return false;
      const last = body.lastElementChild;
      if (!last) return false;
      if (last.tagName === 'TABLE') {
        const ok = splitTailTableToNext(pg, last, nextBody);
        if (!ok) nextBody.insertBefore(last, nextBody.firstChild);
      } else {
        nextBody.insertBefore(last, nextBody.firstChild);
      }
      return true;
    }
    /** Danh mục 03: .fn-card có thể cao hơn một tờ A4 — tách block con thay vì chỉ nhả cả thẻ. */
    function fnCardInnerForPeel(card) {
      if (!card || !card.classList || !card.classList.contains('fn-card')) return null;
      return (
        card.querySelector('.fn-logic-section .fn-body') ||
        card.querySelector('.fn-body') ||
        card.querySelector('.fn-logic-section') ||
        card
      );
    }
    function peelLastBlockFromFnCard(card) {
      const inner = fnCardInnerForPeel(card);
      if (!inner) return null;
      const kids = Array.from(inner.children || []).filter(isMeaningful);
      if (kids.length <= 1) return null;
      const tail = kids[kids.length - 1];
      inner.removeChild(tail);
      return tail;
    }
    function wrapDetachedCatalogBlock(el) {
      if (!el) return el;
      const bareMermaid =
        el.tagName === 'DIV' &&
        el.classList &&
        el.classList.contains('mermaid') &&
        !el.closest('.fn-card');
      if (!bareMermaid) return el;
      const wrap = document.createElement('div');
      wrap.className = 'fn-card fn-card--continue';
      wrap.setAttribute('aria-label', 'Tiếp nối chức năng');
      const sec = document.createElement('div');
      sec.className = 'fn-logic-section';
      const fb = document.createElement('div');
      fb.className = 'fn-body';
      fb.appendChild(el);
      sec.appendChild(fb);
      wrap.appendChild(sec);
      return wrap;
    }
    function tableSig(t) {
      if (!t) return '';
      const h = t.querySelector('thead');
      return (h ? h.textContent : '').replace(/\s+/g, ' ').trim().toLowerCase();
    }
    function tableFromBlockHost(host) {
      if (!host) return null;
      if (host.tagName === 'TABLE') return host;
      if (host.classList && host.classList.contains('hdsd-boundary-group')) {
        return host.querySelector(':scope > table');
      }
      return null;
    }
    function moveTableRowsUp(currPg, nextPg) {
      const currBody = getBody(currPg);
      const nextBody = getBody(nextPg);
      if (!currBody || !nextBody) return false;
      const curLastHost = currBody.lastElementChild;
      const nxFirstHost = nextBody.firstElementChild;
      if (!curLastHost || !nxFirstHost) return false;
      const curLast = tableFromBlockHost(curLastHost);
      const nxFirst = tableFromBlockHost(nxFirstHost);
      if (!curLast || !nxFirst) return false;
      if (!tableSig(curLast) || tableSig(curLast) !== tableSig(nxFirst)) return false;
      const curTb = curLast.tBodies && curLast.tBodies.length ? curLast.tBodies[0] : null;
      const nxTb = nxFirst.tBodies && nxFirst.tBodies.length ? nxFirst.tBodies[0] : null;
      if (!curTb || !nxTb) return false;
      const rows = Array.from(nxTb.querySelectorAll(':scope > tr'));
      if (!rows.length) return false;
      let moved = 0;
      for (const r of rows) {
        curTb.appendChild(r);
        if (isOverflow(currPg)) {
          nxTb.insertBefore(r, nxTb.firstChild);
          break;
        }
        moved++;
      }
      if (!nxTb.children.length) {
        if (nxFirstHost === nxFirst) nxFirst.remove();
        else nxFirstHost.remove();
      }
      return moved > 0;
    }
    function mergeAdjacentSameTablesInPage(pg) {
      const body = getBody(pg);
      if (!body) return false;
      function firstTableOf(el) {
        if (!el) return null;
        if (el.tagName === 'TABLE') return el;
        return el.querySelector(':scope > table, table');
      }
      function lastTableOf(el) {
        if (!el) return null;
        if (el.tagName === 'TABLE') return el;
        const ts = Array.from(el.querySelectorAll('table'));
        return ts.length ? ts[ts.length - 1] : null;
      }
      function pruneDuplicateHeaderRows(tbl) {
        const theadRow = tbl.querySelector('thead tr');
        if (!theadRow) return false;
        const sig = Array.from(theadRow.querySelectorAll('th,td'))
          .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase())
          .join('|');
        const tb = tbl.tBodies && tbl.tBodies.length ? tbl.tBodies[0] : null;
        if (!tb) return false;
        let changed = false;
        const rows = Array.from(tb.querySelectorAll(':scope > tr'));
        for (const r of rows) {
          const rs = Array.from(r.querySelectorAll('th,td'))
            .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase())
            .join('|');
          const hasTh = !!r.querySelector('th');
          if ((hasTh || rs === sig) && rs.length > 0) {
            r.remove();
            changed = true;
          }
        }
        return changed;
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
      const kids = Array.from(body.children || []);
      let changed = false;
      function isFragmentMergeExempt(t) {
        if (!t || !t.classList) return false;
        return (
          t.classList.contains('fn-sum-table') ||
          t.classList.contains('apx-table') ||
          t.classList.contains('toc-table')
        );
      }
      for (let i = 0; i < kids.length - 1; i++) {
        const a = kids[i];
        const b = kids[i + 1];
        if (!a || !b) continue;
        const ta = lastTableOf(a);
        const tb = firstTableOf(b);
        if (!ta || !tb) continue;
        if (isFragmentMergeExempt(ta) || isFragmentMergeExempt(tb)) continue;
        if (!tableSig(ta) || tableSig(ta) !== tableSig(tb)) continue;
        if (!isLikelyContinuation(ta, tb)) continue;
        const aBody = ta.tBodies && ta.tBodies.length ? ta.tBodies[0] : null;
        const bBody = tb.tBodies && tb.tBodies.length ? tb.tBodies[0] : null;
        if (!aBody || !bBody) continue;
        const rows = Array.from(bBody.querySelectorAll(':scope > tr'));
        if (!rows.length) continue;
        for (const r of rows) aBody.appendChild(r);
        tb.remove();
        if (b.tagName !== 'TABLE' && !b.querySelector('table') && !(b.textContent || '').trim()) b.remove();
        changed = true;
      }
      // Clean duplicate header rows accidentally left in tbody.
      for (const t of Array.from(body.querySelectorAll('table'))) {
        if (pruneDuplicateHeaderRows(t)) changed = true;
      }
      return changed;
    }
    function hasMermaidBlock(pg) {
      const body = getBody(pg);
      return !!(body && body.querySelector('.mermaid, .mermaid svg'));
    }
    function leadTextMatchesBusinessSpec(s) {
      const t = (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
      return (
        /^đặc tả nghiệp vụ:?/.test(t) ||
        /^sequence diagram:?/.test(t) ||
        /^sơ đồ trình tự:?/.test(t) ||
        /^bảng trạng thái hồ sơ:?/.test(t) ||
        /^lưu đồ xử lý:?/.test(t)
      );
    }
    function pullBusinessSpecGroupUp(currPg, nextPg) {
      if (!hasMermaidBlock(currPg)) return false;
      const currBody = getBody(currPg);
      const nextBody = getBody(nextPg);
      if (!currBody || !nextBody) return false;
      const first = firstMeaningful(nextBody);
      if (!first) return false;
      /** `normalizeBoundaryGroups` bọc (lead + table|mermaid) — text cả nhóm gồm cả bảng nên regex cũ không khớp. */
      if (first.classList && first.classList.contains('hdsd-boundary-group')) {
        const tbl = first.querySelector(':scope > table');
        if (!tbl) return false;
        const leadNodes = [];
        let n = first.firstElementChild;
        while (n && n !== tbl) {
          leadNodes.push(n);
          n = n.nextElementSibling;
        }
        if (!leadNodes.length) return false;
        const leadText = leadNodes
          .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase())
          .join(' ')
          .trim();
        if (!leadTextMatchesBusinessSpec(leadText)) return false;
        function tryPullBoundaryOnce() {
          const moved = [];
          for (const node of leadNodes.concat([tbl])) {
            currBody.appendChild(node);
            moved.push(node);
            if (isOverflowStrict(currPg, 8)) {
              for (let i = moved.length - 1; i >= 0; i--) {
                first.insertBefore(moved[i], first.firstChild);
              }
              return false;
            }
          }
          if (!isMeaningful(first)) first.remove();
          return true;
        }
        for (let z = 0; z < 14; z++) {
          if (tryPullBoundaryOnce()) return true;
          if (!isCatalog) break;
          if (!nudgeFirstMermaidSmaller(currPg)) break;
        }
        return false;
      }
      const firstText = (first.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const isLead =
        /^đặc tả nghiệp vụ:?$/.test(firstText) ||
        /^sequence diagram:?$/.test(firstText) ||
        /^sơ đồ trình tự:?$/.test(firstText);
      const second = first.nextElementSibling;
      if (!isLead || !second || second.tagName !== 'TABLE') return false;
      currBody.appendChild(first);
      currBody.appendChild(second);
      if (isOverflow(currPg)) {
        nextBody.insertBefore(second, nextBody.firstChild);
        nextBody.insertBefore(first, nextBody.firstChild);
        return false;
      }
      return true;
    }
    function isDiagramLeadIn(el) {
      if (!el) return false;
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
      return (
        txt === 'sequence diagram:' ||
        txt === 'sequence diagram' ||
        txt === 'sơ đồ trình tự:' ||
        txt === 'sơ đồ trình tự' ||
        txt === 'đặc tả nghiệp vụ:' ||
        txt === 'đặc tả nghiệp vụ' ||
        txt === 'bảng trạng thái hồ sơ:' ||
        txt === 'bảng trạng thái hồ sơ' ||
        txt === 'lưu đồ xử lý:' ||
        txt === 'lưu đồ xử lý'
      );
    }
    function isMermaidBlock(el) {
      if (!el) return false;
      return !!((el.classList && el.classList.contains('mermaid')) || el.querySelector('.mermaid,svg'));
    }
    function getMermaidWrap(el) {
      if (!el) return null;
      if (el.classList && el.classList.contains('mermaid')) return el;
      return el.querySelector ? el.querySelector('.mermaid') : null;
    }
    function getMermaidSvgMetrics(svg) {
      if (!svg) return null;
      const wrap = svg.closest('.mermaid');
      const vb = svg.viewBox && svg.viewBox.baseVal ? svg.viewBox.baseVal : null;
      const naturalWidth = (vb && vb.width) || parseFloat(svg.getAttribute('width')) || svg.clientWidth || 800;
      const naturalHeight = (vb && vb.height) || parseFloat(svg.getAttribute('height')) || svg.clientHeight || 500;
      const renderWidth = parseFloat(svg.getAttribute('width')) || svg.clientWidth || naturalWidth;
      const renderHeight = parseFloat(svg.getAttribute('height')) || svg.clientHeight || naturalHeight;
      const widthFloor = wrap ? parseFloat(wrap.getAttribute('data-width-floor')) || 0 : 0;
      const scaleFloor = wrap ? parseFloat(wrap.getAttribute('data-scale-floor')) || 0 : 0;
      const complexityScore = wrap ? parseFloat(wrap.getAttribute('data-complexity-score')) || 0 : 0;
      const highComplexity = wrap ? wrap.getAttribute('data-high-complexity') === '1' : false;
      const kind = wrap ? (wrap.getAttribute('data-kind') || '') : '';
      return {
        wrap,
        naturalWidth,
        naturalHeight,
        renderWidth,
        renderHeight,
        widthFloor,
        scaleFloor,
        complexityScore,
        highComplexity,
        kind,
      };
    }
    function getMermaidShrinkFloor(pg, svg) {
      const meta = getMermaidSvgMetrics(svg);
      if (!meta) return null;
      const ca = getContentArea(pg);
      const caWidth = ca ? ca.clientWidth || 0 : 0;
      const effectiveScaleFloor = meta.highComplexity ? Math.max(0.48, Math.min(0.62, meta.scaleFloor || 0)) : 0;
      const effectiveWidthFloor = meta.highComplexity ? Math.max(0.42, Math.min(0.56, meta.widthFloor || 0)) : 0;
      const byScale = meta.naturalWidth * Math.max(0.1, effectiveScaleFloor || 0);
      const byRatio = caWidth > 0 ? caWidth * Math.max(0.1, effectiveWidthFloor || 0) : 0;
      const minWidth = Math.max(220, Math.min(meta.naturalWidth, Math.max(byScale, byRatio)));
      const minHeight =
        meta.naturalWidth > 0 ? Math.max(140, Math.min(meta.naturalHeight, Math.round((meta.naturalHeight * minWidth) / meta.naturalWidth))) : 140;
      return {
        minWidth,
        minHeight,
        highComplexity: meta.highComplexity,
        complexityScore: meta.complexityScore,
        kind: meta.kind,
      };
    }
    function shrinkFirstMermaidToFit(pg) {
      const svg = pg ? pg.querySelector('.mermaid svg') : null;
      if (!svg) return false;
      let w = parseFloat(svg.getAttribute('width')) || svg.clientWidth || 800;
      let h = parseFloat(svg.getAttribute('height')) || svg.clientHeight || 500;
      const floor = getMermaidShrinkFloor(pg, svg);
      let changed = false;
      for (let i = 0; i < 24 && isOverflow(pg); i++) {
        const nextW = Math.max(220, Math.floor(w * 0.94));
        const nextH = Math.max(140, Math.floor(h * 0.94));
        if (floor && (nextW < floor.minWidth || nextH < floor.minHeight)) break;
        w = nextW;
        h = nextH;
        svg.setAttribute('width', String(w));
        svg.setAttribute('height', String(h));
        svg.style.width = w + 'px';
        svg.style.height = h + 'px';
        changed = true;
      }
      return changed;
    }
    /** Co nhẹ 1 bước dù trang chưa overflow — dùng trước khi kéo lead+bảng lên trang có sequence (SVG lớn vừa sát nên cần chỗ). */
    function nudgeFirstMermaidSmaller(pg) {
      const svg = pg ? pg.querySelector('.mermaid svg') : null;
      if (!svg) return false;
      let w = parseFloat(svg.getAttribute('width')) || svg.clientWidth || 800;
      let h = parseFloat(svg.getAttribute('height')) || svg.clientHeight || 500;
      const floor = getMermaidShrinkFloor(pg, svg);
      const w0 = w;
      const h0 = h;
      const nextW = Math.max(220, Math.floor(w * 0.94));
      const nextH = Math.max(140, Math.floor(h * 0.94));
      if (floor && (nextW < floor.minWidth || nextH < floor.minHeight)) return false;
      w = nextW;
      h = nextH;
      if (w === w0 && h === h0) return false;
      svg.setAttribute('width', String(w));
      svg.setAttribute('height', String(h));
      svg.style.width = w + 'px';
      svg.style.height = h + 'px';
      return true;
    }
    function compactForward() {
      let changed = false;
      const pages = Array.from(document.querySelectorAll('.doc-page[data-pg]')).filter((p) => p.getAttribute('data-pg') !== '0');
      for (let i = 0; i < pages.length - 1; i++) {
        const curr = pages[i];
        if (curr.getAttribute('data-standalone-diagram') === '1') continue;
        let next = curr.nextElementSibling;
        if (!isLikelyHtmlDocPage(next)) continue;
        if (next.getAttribute('data-standalone-diagram') === '1') continue;
        const currBody = getBody(curr);
        if (!currBody) continue;
        let guard = 0;
        while (guard < 260) {
          guard++;
          next = curr.nextElementSibling;
          if (!isLikelyHtmlDocPage(next)) break;
          const nextBody = getBody(next);
          if (!nextBody) break;
          if (!isCatalog && isTocStandalonePage(curr) && pageHasMarkdownFnBody(next)) break;
          if (pullBusinessSpecGroupUp(curr, next)) {
            changed = true;
            continue;
          }
          if (moveTableRowsUp(curr, next)) {
            changed = true;
            continue;
          }
          const cand = nextBody.firstElementChild;
          if (!cand) {
            next.remove();
            changed = true;
            continue;
          }
          currBody.appendChild(cand);
          if (isOverflow(curr)) {
            nextBody.insertBefore(cand, nextBody.firstChild);
            // If a table cannot be pulled up, keep trailing heading with that table on next page.
            if (cand.tagName === 'TABLE') {
              const tail = lastMeaningful(currBody);
              if (tail && /^H[2-4]$/i.test(tail.tagName || '')) {
                nextBody.insertBefore(tail, nextBody.firstChild);
                if (isOverflow(next)) {
                  currBody.appendChild(tail);
                }
              }
            } else if (isMermaidBlock(cand)) {
              const tail = lastMeaningful(currBody);
              if (tail && isDiagramLeadIn(tail)) {
                nextBody.insertBefore(tail, nextBody.firstChild);
                if (isOverflow(next)) {
                  if (!shrinkFirstMermaidToFit(next)) currBody.appendChild(tail);
                }
              }
            }
            break;
          }
          changed = true;
        }
      }
      return changed;
    }
    function carryTrailingTitleToNextContent() {
      let changed = false;
      const pages = Array.from(document.querySelectorAll('.doc-page[data-pg]')).filter((p) => p.getAttribute('data-pg') !== '0');
      for (let i = 0; i < pages.length - 1; i++) {
        const curr = pages[i];
        const next = pages[i + 1];
        if (!isLikelyHtmlDocPage(curr) || !isLikelyHtmlDocPage(next)) continue;
        if (curr.getAttribute('data-standalone-diagram') === '1') continue;
        if (next.getAttribute('data-standalone-diagram') === '1') continue;
        const currBody = getBody(curr);
        const nextBody = getBody(next);
        if (!currBody || !nextBody) continue;
        const last = lastMeaningful(currBody);
        const first = firstMeaningful(nextBody);
        if (!last || !first) continue;
        const lastIsHeading = /^H[2-4]$/i.test(last.tagName || '');
        const lastIsLead = isDiagramLeadIn(last);
        const firstIsTable = first.tagName === 'TABLE';
        const firstIsMermaid = isMermaidBlock(first);
        if (!((lastIsHeading && (firstIsTable || firstIsMermaid)) || (lastIsLead && (firstIsTable || firstIsMermaid)))) continue;
        nextBody.insertBefore(last, nextBody.firstChild);
        if (isOverflow(next)) {
          if (firstIsMermaid && shrinkFirstMermaidToFit(next)) {
            changed = true;
            continue;
          }
          let guard = 0;
          while (isOverflow(next) && guard < 20) {
            guard++;
            const ok = pushTailToFollowingPage(next);
            if (!ok) break;
          }
          if (isOverflow(next)) {
            currBody.appendChild(last);
            continue;
          }
        }
        changed = true;
      }
      return changed;
    }
    function updateTocPageNumbers() {
      function norm(s) {
        return String(s || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/&/g, ' va ')
          .replace(/[^a-z0-9\s]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      }
      const tocRows = Array.from(document.querySelectorAll('.toc-table tr[data-anchor]'));
      if (!tocRows.length) return;
      const pages = Array.from(document.querySelectorAll('.doc-page[data-pg]')).filter((p) => p.getAttribute('data-pg') !== '0');
      const anchorToPage = new Map();
      const headingIndex = [];
      for (const pg of pages) {
        const pageNo = Number(pg.getAttribute('data-pg'));
        const anchored = Array.from(pg.querySelectorAll('[id]'));
        for (const el of anchored) {
          const id = el.getAttribute('id');
          if (!id || anchorToPage.has(id)) continue;
          anchorToPage.set(id, pageNo);
        }
        const hs = Array.from(pg.querySelectorAll('h1,h2,h3,h4'));
        for (const h of hs) headingIndex.push({ pageNo, text: norm(h.textContent || '') });
      }
      for (const tr of tocRows) {
        const anchor = tr.getAttribute('data-anchor');
        const td = tr.querySelector('.toc-pg');
        if (!td) continue;
        let pg = anchorToPage.get(anchor);
        if (!Number.isFinite(pg)) {
          const linkText = norm((tr.querySelector('.toc-link')?.textContent || '').replace(/^phu luc a\s*/i, ''));
          const hit = headingIndex.find((h) => h.text.includes(linkText) || linkText.includes(h.text));
          if (hit) pg = hit.pageNo;
        }
        if (Number.isFinite(pg)) {
          td.textContent = String(pg);
        } else {
          // Keep TOC trustworthy: drop unresolved entries instead of showing wrong page.
          tr.remove();
        }
      }
    }
    function normalizeBoundaryGroups() {
      const pages = Array.from(document.querySelectorAll('.doc-page[data-pg]')).filter((p) => p.getAttribute('data-pg') !== '0');
      for (const pg of pages) {
        const body = getBody(pg);
        if (!body) continue;
        const kids = Array.from(body.children || []);
        for (let i = 0; i < kids.length - 1; i++) {
          const a = kids[i];
          const b = kids[i + 1];
          if (!a || !b) continue;
          if (a.classList && a.classList.contains('hdsd-boundary-group')) continue;
          const aTxt = (a.textContent || '').replace(/\s+/g, ' ').trim();
          const aIsHeading = /^H[2-4]$/i.test(a.tagName || '');
          const aIsLead = isDiagramLeadIn({ textContent: aTxt });
          const bIsTable = b.tagName === 'TABLE';
          const bIsMermaid = isMermaidBlock(b);
          if (!((aIsHeading && (bIsTable || bIsMermaid)) || (aIsLead && (bIsTable || bIsMermaid)))) continue;
          const g = document.createElement('div');
          g.className = 'hdsd-boundary-group';
          body.insertBefore(g, a);
          g.appendChild(a);
          g.appendChild(b);
        }
      }
    }

    function enforceStandaloneCase7Diagrams() {
      if (!enableStandaloneCase7) return false;
      let changed = false;
      const pages = Array.from(document.querySelectorAll('.doc-page[data-pg]')).filter((p) => p.getAttribute('data-pg') !== '0');
      for (const pg of pages) {
        if (pg.getAttribute('data-standalone-diagram') === '1') continue;
        const ca = getContentArea(pg);
        const body = getBody(pg);
        if (!ca || !body) continue;
        const caH = ca.clientHeight || 0;
        const caW = ca.clientWidth || 0;
        if (!caH || !caW) continue;
        const meaningfulKids = Array.from(body.children || []).filter(isMeaningful);
        if (!meaningfulKids.length) continue;

        let candidateDiagramWrap = null;
        let candidateDiagramKid = null;
        let candidateLeadNodes = [];

        for (const kid of meaningfulKids) {
          const wrap = kid.classList && kid.classList.contains('mermaid') ? kid : kid.querySelector && kid.querySelector('.mermaid');
          const svg = wrap && wrap.querySelector ? wrap.querySelector('svg') : null;
          if (!wrap || !svg) continue;
          const kind = wrap.getAttribute('data-kind') || '';
          const complexityScore = parseFloat(wrap.getAttribute('data-complexity-score') || '0') || 0;
          const highComplexity = wrap.getAttribute('data-high-complexity') === '1';
          const actors = parseInt(wrap.getAttribute('data-actors') || '0', 10) || 0;
          const messages = parseInt(wrap.getAttribute('data-messages') || '0', 10) || 0;
          const branches = parseInt(wrap.getAttribute('data-branches') || '0', 10) || 0;

          // Attached lead-in nodes directly before the diagram.
          const leadNodes = [];
          let prev = kid.previousElementSibling;
          while (prev) {
            if (!isMeaningful(prev)) {
              prev = prev.previousElementSibling;
              continue;
            }
            if (isDiagramLeadIn(prev)) {
              leadNodes.unshift(prev);
              prev = prev.previousElementSibling;
              continue;
            }
            break;
          }

          const box = wrap.getBoundingClientRect();
          const diagramH = box.height || 0;
          const diagramW = box.width || 0;
          const diagramShare = diagramH / Math.max(1, caH);
          const widthRatio = diagramW / Math.max(1, caW);

          let otherHeight = 0;
          let hasTableSibling = false;
          let hasLargeTextSibling = false;
          for (const other of meaningfulKids) {
            if (other === kid) continue;
            if (leadNodes.includes(other)) continue;
            otherHeight += other.getBoundingClientRect().height || 0;
            if (other.tagName === 'TABLE' || (other.querySelector && other.querySelector('table'))) hasTableSibling = true;
            const txt = (other.textContent || '').replace(/\s+/g, ' ').trim();
            if (txt.length >= 120) hasLargeTextSibling = true;
          }
          const otherShare = otherHeight / Math.max(1, caH);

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
            candidateDiagramWrap = wrap;
            candidateDiagramKid = kid;
            candidateLeadNodes = leadNodes;
            break;
          }
        }

        if (!candidateDiagramWrap || !candidateDiagramKid) continue;

        const groupStart = candidateLeadNodes.length ? candidateLeadNodes[0] : candidateDiagramKid;
        const groupEnd = candidateDiagramKid;
        const groupStartIdx = meaningfulKids.indexOf(groupStart);
        const groupEndIdx = meaningfulKids.indexOf(groupEnd);
        if (groupStartIdx < 0 || groupEndIdx < 0 || groupEndIdx < groupStartIdx) continue;

        const groupNodes = meaningfulKids.slice(groupStartIdx, groupEndIdx + 1);
        const tailNodes = meaningfulKids.slice(groupEndIdx + 1);

        let next = pg.nextElementSibling;
        if (!isLikelyHtmlDocPage(next)) {
          next = cloneEmptyPageLike(pg);
          pg.parentNode.insertBefore(next, pg.nextSibling);
        }
        const pgDiagram = cloneEmptyPageLike(pg);
        pgDiagram.setAttribute('data-standalone-diagram', '1');
        next.parentNode.insertBefore(pgDiagram, next);
        changed = true;

        const pgDiagramBody = getBody(pgDiagram);
        for (const node of groupNodes) pgDiagramBody.appendChild(node);

        const pgAfter = pgDiagram.nextElementSibling;
        const pgAfterBody = getBody(pgAfter);
        if (pgAfterBody && tailNodes.length) {
          for (let t = tailNodes.length - 1; t >= 0; t--) {
            if (isMeaningful(tailNodes[t]) && tailNodes[t].parentElement === body) {
              pgAfterBody.insertBefore(tailNodes[t], pgAfterBody.firstChild);
            }
          }
        }

        // Chỉ shrink nếu overflow đủ lớn (tránh sub-pixel làm co SVG quá mức => gây underfill).
        const pgDiagramCa = getContentArea(pgDiagram);
        const pgDiagramOver = pgDiagramCa ? Math.max(0, (pgDiagramCa.scrollHeight || 0) - (pgDiagramCa.clientHeight || 0)) : 0;
        if (pgDiagramOver > 8) shrinkFirstMermaidToFit(pgDiagram);
      }
      return changed;
    }
    function removeEmptyPages() {
      const pages = Array.from(document.querySelectorAll('.doc-page[data-pg]')).filter((p) => p.getAttribute('data-pg') !== '0');
      for (const pg of pages) {
        const body = getBody(pg);
        if (!body) continue;
        const txt = (body.textContent || '').replace(/\s+/g, '').trim();
        const hasMeaningful = body.querySelector('table, .mermaid, figure, img, h1, h2, h3, h4, p, ul, ol, blockquote');
        if (!txt && !hasMeaningful) pg.remove();
      }
    }
    function renumberPages() {
      const pages = Array.from(document.querySelectorAll('.doc-page[data-pg]')).filter((p) => p.getAttribute('data-pg') !== '0');
      pages.forEach((pg, i) => {
        const n = i + 1;
        pg.setAttribute('data-pg', String(n));
        const t = pg.querySelector('.ft-page');
        if (t) t.textContent = 'Trang ' + n;
      });
    }
    /** Tách phần thân khỏi trang chỉ có mục lục nếu bị dính chung (sau compact). */
    function enforceTocBodySeparation() {
      let changed = false;
      const pages = Array.from(document.querySelectorAll('.doc-page[data-pg]')).filter((p) => p.getAttribute('data-pg') !== '0');
      for (let i = 0; i < pages.length - 1; i++) {
        const pg = pages[i];
        const ca = getContentArea(pg);
        if (!ca) continue;
        const hasToc = !!ca.querySelector('.toc-table,.toc-title');
        if (!hasToc) continue;
        const mixedHeading = Array.from(ca.children || []).find((el) => /^H[1-4]$/i.test(el.tagName || ''));
        if (!mixedHeading) continue;
        let next = pg.nextElementSibling;
        if (!isLikelyHtmlDocPage(next)) {
          next = cloneEmptyPageLike(pg);
          pg.parentNode.insertBefore(next, pg.nextSibling);
        }
        const nextCa = getContentArea(next);
        if (!nextCa) continue;
        let nextBody = getBody(next);
        if (nextBody === nextCa && !nextCa.querySelector('.fn-body')) {
          const wrap = document.createElement('div');
          wrap.className = 'fn-body md-render';
          nextCa.appendChild(wrap);
          nextBody = wrap;
        }
        const moving = [];
        let n = mixedHeading;
        while (n) {
          moving.push(n);
          n = n.nextSibling;
        }
        for (let k = moving.length - 1; k >= 0; k--) {
          nextBody.insertBefore(moving[k], nextBody.firstChild);
        }
        changed = true;
      }
      return changed;
    }
    normalizeBoundaryGroups();
    let totalMoves = 0;
    const MAX_PASS = compactOnly ? 0 : isCatalog ? 14 : 24;
    const maxTotalTailMoves = isCatalog ? 4200 : 25000;
    const maxGuardPerPage = isCatalog ? 96 : 240;
    for (let pass = 0; pass < MAX_PASS; pass++) {
      if (totalMoves >= maxTotalTailMoves) break;
      let changed = false;
      const pages = Array.from(document.querySelectorAll('.doc-page[data-pg]')).filter((p) => p.getAttribute('data-pg') !== '0');
      for (let i = 0; i < pages.length; i++) {
        const pg = pages[i];
        if (!isLikelyHtmlDocPage(pg)) continue;
        const body = getBody(pg);
        if (!body) continue;
        let guard = 0;
        let tailMovesThisPage = 0;
        while (isOverflow(pg) && guard < maxGuardPerPage) {
          guard++;
          if (totalMoves >= maxTotalTailMoves) break;
          if (isCatalog && tailMovesThisPage >= 72) break;
          let next = pg.nextElementSibling;
          if (!isLikelyHtmlDocPage(next)) {
            next = cloneEmptyPageLike(pg);
            pg.parentNode.insertBefore(next, pg.nextSibling);
            changed = true;
          }
          const nextBody = getBody(next);
          if (!nextBody) break;
          const last = body.lastElementChild;
          if (!last) break;
          const ca = getContentArea(pg);
          const cap = ca ? ca.clientHeight || 0 : 0;
          const lastH = last.getBoundingClientRect ? last.getBoundingClientRect().height || 0 : 0;
          const overPx = ca ? Math.max(0, (ca.scrollHeight || 0) - (ca.clientHeight || 0)) : 0;
          const firstMermaidSvg = pg.querySelector('.mermaid svg');
          const firstMermaidFloor = getMermaidShrinkFloor(pg, firstMermaidSvg);
          const onlyMermaidPayload =
            body && Array.from(body.children || []).filter(isMeaningful).every((el) => isMermaidBlock(el) || isDiagramLeadIn(el));
          if (
            isMermaidBlock(last) &&
            (lastH > cap * 0.78 || overPx > 120 || (onlyMermaidPayload && overPx > 24) || (firstMermaidFloor && firstMermaidFloor.highComplexity && overPx > 40))
          ) {
            if (shrinkFirstMermaidToFit(pg)) {
              changed = true;
              continue;
            }
          }
          if (
            isCatalog &&
            !(last.classList && last.classList.contains('fn-card')) &&
            last.tagName !== 'TABLE' &&
            !tableFromBlockHost(last) &&
            lastH > cap * 0.4
          ) {
            if (!shrinkFirstMermaidToFit(pg)) break;
            continue;
          }
          if (last.classList && last.classList.contains('fn-card') && isOverflow(pg)) {
            const peeled = peelLastBlockFromFnCard(last);
            if (peeled) {
              nextBody.insertBefore(wrapDetachedCatalogBlock(peeled), nextBody.firstChild);
              changed = true;
              totalMoves++;
              tailMovesThisPage++;
              const inner = fnCardInnerForPeel(last);
              if (inner && !Array.from(inner.children || []).some(isMeaningful)) {
                last.remove();
              }
              continue;
            }
            if (isCatalog) break;
          }
          const tableEl = last.tagName === 'TABLE' ? last : tableFromBlockHost(last);
          if (tableEl) {
            const host =
              tableEl.parentElement &&
              tableEl.parentElement.classList &&
              tableEl.parentElement.classList.contains('hdsd-boundary-group')
                ? tableEl.parentElement
                : tableEl;
            const prev = host.previousElementSibling;
            if (prev && /^H[2-4]$/i.test(prev.tagName || '')) {
              nextBody.insertBefore(host, nextBody.firstChild);
              nextBody.insertBefore(prev, nextBody.firstChild);
              changed = true;
              totalMoves += 2;
              tailMovesThisPage += 2;
              continue;
            }
            const ok = splitTailTableToNext(pg, tableEl, nextBody);
            if (!ok) nextBody.insertBefore(host, nextBody.firstChild);
          } else {
            nextBody.insertBefore(last, nextBody.firstChild);
          }
          changed = true;
          totalMoves++;
          tailMovesThisPage++;
        }
        if (totalMoves >= maxTotalTailMoves) break;
      }
      if (!changed) break;
    }

    /** BRD/SRS vẫn cho thêm vài vòng compact sau khi co mermaid để thu về số trang hợp lý. */
    enforceStandaloneCase7Diagrams();
    const compactRounds = compactOnly ? 24 : isCatalog ? 10 : 14;
    for (let p = 0; p < compactRounds; p++) {
      const changed = compactForward();
      if (!changed) break;
      removeEmptyPages();
      renumberPages();
    }
    // Final boundary normalization:
    // Keep trailing title/lead-in with table/diagram on next page.
    for (let p = 0; p < 2; p++) {
      const changed = carryTrailingTitleToNextContent();
      if (!changed) break;
      removeEmptyPages();
      renumberPages();
    }
    removeEmptyPages();
    renumberPages();
    // Re-run Case 7 enforcement after compact/pull so we catch diagrams that only qualify later.
    enforceStandaloneCase7Diagrams();
    // Allow a small settle so the new pages don't create overflow/underfill regressions.
    for (let p = 0; p < 5; p++) {
      const changed = compactForward();
      if (!changed) break;
      removeEmptyPages();
      renumberPages();
    }
    for (let k = 0; k < 3; k++) {
      const ch = enforceTocBodySeparation();
      if (!ch) break;
      removeEmptyPages();
      renumberPages();
    }
    // Normalize split tables that accidentally ended up adjacent on the same page.
    const finalMergePages = Array.from(document.querySelectorAll('.doc-page[data-pg]')).filter((p) => p.getAttribute('data-pg') !== '0');
    for (const pg of finalMergePages) mergeAdjacentSameTablesInPage(pg);
    function pruneEmptyTablesForExport() {
      const pages = Array.from(document.querySelectorAll('.doc-page[data-pg]')).filter((p) => p.getAttribute('data-pg') !== '0');
      for (const pg of pages) {
        const body = getBody(pg);
        if (!body) continue;
        for (const tbl of Array.from(body.querySelectorAll('table'))) {
          const tb = tbl.tBodies && tbl.tBodies.length ? tbl.tBodies[0] : null;
          const rows = tb ? Array.from(tb.querySelectorAll(':scope > tr')) : [];
          const hasDataRows = rows.some((tr) => (tr.textContent || '').replace(/\s+/g, '').trim().length > 0);
          if (!hasDataRows) tbl.remove();
        }
        for (const grp of Array.from(body.querySelectorAll('.hdsd-boundary-group'))) {
          const hasPayload = Array.from(grp.children || []).some((el) => el.tagName === 'TABLE' || isMermaidBlock(el));
          if (!hasPayload) grp.remove();
        }
      }
    }
    pruneEmptyTablesForExport();
    removeEmptyPages();
    renumberPages();
    updateTocPageNumbers();

    const finalPages = Array.from(document.querySelectorAll('.doc-page[data-pg]')).filter((p) => p.getAttribute('data-pg') !== '0');
    const overflow = [];
    for (const pg of finalPages) {
      const ca = getContentArea(pg);
      if (!ca) continue;
      const over = Math.max(0, (ca.scrollHeight || 0) - (ca.clientHeight || 0));
      if (over > 2) overflow.push({ page: Number(pg.getAttribute('data-pg')), overflowPx: Math.round(over) });
    }

    // Remove runtime audit badges/attrs from final exported HTML.
    document.querySelectorAll('.hdsd-overflow-flag,.hdsd-underfill-flag,.hdsd-boundary-flag').forEach((el) => el.remove());
    finalPages.forEach((pg) => {
      pg.removeAttribute('data-overflow');
      pg.removeAttribute('data-underfill');
    });
    // Keep final HTML deterministic when opening file:// (no runtime relayout side-effects).
    // Diagrams are already rendered to static SVG during pagination in headless browser.
    document.querySelectorAll('script').forEach((s) => s.remove());

    return {
      movedNodes: totalMoves,
      totalPages: finalPages.length,
      overflow,
      html: '<!DOCTYPE html>\n' + document.documentElement.outerHTML,
    };
  }, { profile: repagProfile, compactOnly: catalogCompactOnly });

  await browser.close();
  fs.writeFileSync(targetPath, result.html, 'utf8');
  console.log(
    JSON.stringify(
      {
        target: path.relative(root, targetPath),
        movedNodes: result.movedNodes,
        totalPages: result.totalPages,
        overflow: result.overflow,
      },
      null,
      2,
    ),
  );
  if (result.overflow.length) process.exitCode = 1;
}

repaginate().catch((err) => {
  console.error('REPAGINATE_FAILED', err?.message || err);
  process.exitCode = 2;
});
