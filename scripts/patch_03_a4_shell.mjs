/**
 * Đồng bộ vỏ A4 với 01/02: thêm body.md-bridge-doc + CSS cố định 297mm cho trang nội dung.
 * Chạy một lần sau khi khôi phục bản `03_Danh_sach_chuc_nang_he_thong.html` (idempotent).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const p = path.join(__dirname, '..', 'document_HDSD', '03_Danh_sach_chuc_nang_he_thong.html');
let s = fs.readFileSync(p, 'utf8');
const cssBlock = `/* Đồng bộ khổ A4 với 01/02 (body.md-bridge-doc): màn hình + repaginate đo overflow theo .content-area */
@media screen,print{
  body.md-bridge-doc .doc-page[data-pg]:not([data-pg="0"]){
    height:297mm;min-height:297mm;max-height:297mm;overflow:hidden;
    box-sizing:border-box;
  }
  body.md-bridge-doc .doc-page[data-pg]:not([data-pg="0"]) .content-area{
    flex:1 1 auto;min-height:0;max-height:100%;overflow:hidden;
  }
}
@media screen{
  body.md-bridge-doc .doc-page[data-pg]:not([data-pg="0"]){
    height:297mm!important;min-height:297mm!important;max-height:297mm!important;overflow:hidden!important;
  }
  body.md-bridge-doc .doc-page[data-pg]:not([data-pg="0"]) .content-area{
    overflow:hidden!important;max-height:100%!important;
  }
}
`;
if (!s.includes('body.md-bridge-doc .doc-page[data-pg]:not([data-pg="0"])')) {
  const needle = '@media screen{\n  .doc-page{max-height:none;}\n}\n/* Mọi trang nội dung';
  if (!s.includes(needle)) {
    console.error('Không tìm thấy vị trí chèn CSS (mẫu 03 đổi cấu trúc?).');
    process.exit(1);
  }
  s = s.replace(needle, `@media screen{\n  .doc-page{max-height:none;}\n}\n${cssBlock}/* Mọi trang nội dung`);
}
s = s.replace('<body>', '<body class="md-bridge-doc">');
s = s.replace('<body class="md-bridge-doc" class="md-bridge-doc">', '<body class="md-bridge-doc">');
fs.writeFileSync(p, s, 'utf8');
console.log('OK:', path.relative(path.join(__dirname, '..'), p));
