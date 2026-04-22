/**
 * Xóa CN-79 (hướng dẫn soạn thảo) và CN-80 (trùng tìm kiếm AI),
 * đánh lại CN-81..83 → CN-79..81 trong document_HDSD/03_Danh_sach_chuc_nang_he_thong.md
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mdPath = path.join(__dirname, '..', 'document_HDSD', '03_Danh_sach_chuc_nang_he_thong.md');
let s = fs.readFileSync(mdPath, 'utf8');

// 1) Xóa hai mục chức năng (chỉ khối ###, không nuốt cả tiêu đề ## mục sau)
s = s.replace(/\r?\n### CN-79\.[\s\S]*?(?=\r?\n### CN-80\.)/, '');
s = s.replace(/\r?\n### CN-80\.[\s\S]*?(?=\r?\n## |\r?\n### CN-81\.)/, '');

// 2) Xóa hai dòng phụ lục (bảng markdown) tương ứng
s = s.replace(/\r?\n\| CN-79 \|[^\n]+\n/, '');
s = s.replace(/\r?\n\| CN-80 \|[^\n]+\n/, '');

// 3) Đánh lại số: CN-81→CN-79 … CN-83→CN-81 (dùng token để tránh chồng)
for (const n of [83, 82, 81]) {
  s = s.replace(new RegExp(`\\bCN-${n}\\b`, 'g'), `__CNR_${n}__`);
}
s = s.replace(/\b__CNR_83__\b/g, 'CN-81');
s = s.replace(/\b__CNR_82__\b/g, 'CN-80');
s = s.replace(/\b__CNR_81__\b/g, 'CN-79');

// 4) Bảng tổng hợp mục lớn + tổng số
s = s.replace(
  /\| 15 \| (\[Trợ lý AI\]\(#15-trợ-lý-ai\)) \| CN-78 – CN-80 \| 3 \|/,
  '| 15 | $1 | CN-78 | 1 |'
);
s = s.replace(
  /\| 16 \| (\[Nhật ký và kiểm toán\]\(#16-nhật-ký-và-kiểm-toán\)) \| CN-81 – CN-83 \| 3 \|/,
  '| 16 | $1 | CN-79 – CN-81 | 3 |'
);
s = s.replace(
  /\| \*\*Tổng cộng\*\* \| \*\*CN-01 – CN-83\*\* \| \*\*83\*\* \|/,
  '| **Tổng cộng** | **CN-01 – CN-81** | **81** |'
);

fs.writeFileSync(mdPath, s, 'utf8');
console.log('OK:', mdPath);
