/**
 * Kiểm tra nhanh: mọi data-anchor mục lục có id tương ứng trong tài liệu.
 * Chạy: node scripts/audit_ds_html.cjs
 */
const fs = require('fs');
const path = require('path');

const htmlPath = path.join(__dirname, '..', 'document_HDSD', '03_Danh_sach_chuc_nang_he_thong.html');
const html = fs.readFileSync(htmlPath, 'utf8');

const idSet = new Set();
for (const m of html.matchAll(/\bid="([^"]+)"/g)) {
  idSet.add(m[1]);
}

const tocAnchors = [];
for (const m of html.matchAll(/<tr[^>]*class="[^"]*toc-row[^"]*"[^>]*data-anchor="([^"]+)"/g)) {
  tocAnchors.push(m[1]);
}

const missing = tocAnchors.filter((a) => !idSet.has(a));

if (missing.length) {
  console.error('AUDIT_FAIL missing ids:', missing.slice(0, 25), missing.length > 25 ? `...+${missing.length - 25}` : '');
  process.exit(1);
}
console.log('AUDIT_OK toc anchors:', tocAnchors.length, '| ids in doc:', idSet.size);
