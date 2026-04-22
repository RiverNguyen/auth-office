/**
 * Runner tổng hợp theo profile:
 * - `pre03_brd_srs`: 01/02 với 4 case nền trước khi có 03
 * - `catalog03`: 03 với 4 case nền + case 5 (screenshotStraddle)
 * - `brd_srs_case6`: extension sau này cho 01/02, không mặc định bật
 * - `brd_srs_case7`: audit diagram nên đứng riêng một trang
 */
import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const mode = process.argv[2] || 'with03';
const includeCase6 = process.env.HDSD_INCLUDE_CASE6 === '1';
const includeCase7 = process.env.HDSD_INCLUDE_CASE7 === '1';
const brdProfile = includeCase6 && includeCase7 ? 'brd_srs_case67' : includeCase6 ? 'brd_srs_case6' : includeCase7 ? 'brd_srs_case7' : 'pre03_brd_srs';
const jobs = [
  {
    file: path.join(root, 'document_HDSD', '01_Tai_lieu_thiet_ke_he_thong.html'),
    profile: brdProfile,
  },
  {
    file: path.join(root, 'document_HDSD', '02_Tai_lieu_nghiep_vu.html'),
    profile: brdProfile,
  },
];
if (mode !== 'pre03-only') {
  jobs.push({
    file: path.join(root, 'document_HDSD', '03_huong_dan_su_dung.html'),
    profile: 'catalog03',
  });
}

console.log(
  '[hdsd_layout_audit_all] Lan luot tung file theo profile; moi file mot evaluate, khong tron rule 01/02 voi 03.\n',
);

const rows = [];
let anyFail = false;

for (const job of jobs) {
  const abs = job.file;
  const r = spawnSync(process.execPath, ['audit_hdsd_overflow.mjs', abs], {
    cwd: __dirname,
    encoding: 'utf8',
    env: { ...process.env, HDSD_AUDIT_PROFILE: job.profile },
  });
  let report;
  try {
    report = JSON.parse(r.stdout || '{}').report;
  } catch {
    console.error('AUDIT_PARSE_FAIL', path.basename(abs), (r.stderr || r.stdout || '').slice(0, 400));
    anyFail = true;
    continue;
  }
  if (!report) {
    anyFail = true;
    continue;
  }
  const o = (report.overflow || []).length;
  const u = (report.underfilled || []).length;
  const b = (report.boundaryOrphans || []).length;
  const t = (report.tableFragmentDuplicates || []).length;
  const s = (report.screenshotStraddle || []).length;
  const d = (report.diagramUndersized || []).length;
  const g = (report.standaloneDiagramCandidates || []).length;
  const bad = o + u + b + t + s + d + g > 0 || r.status !== 0;
  if (bad) anyFail = true;
  const row = {
    file: path.basename(abs),
    profile: job.profile,
    pages: report.totalPages ?? '',
    case1_overflow: o,
    case2_underfill: u,
    case3_boundary: b,
    case4_tableDup: t,
  };
  if (job.profile === 'catalog03') row.case5_straddle = s;
  if (job.profile === 'brd_srs_case6' || job.profile === 'brd_srs_case67') row.case6_diagram = d;
  if (job.profile === 'brd_srs_case7' || job.profile === 'brd_srs_case67') row.case7_standalone = g;
  row.exit = r.status ?? '';
  rows.push(row);
}

console.table(rows);
console.log(
  JSON.stringify(
    {
      summary:
        'pre03_brd_srs: case1=overflow, case2=underfilled, case3=boundaryOrphans, case4=tableFragmentDuplicates; catalog03 adds case5=screenshotStraddle; brd_srs_case6 adds case6=diagramUndersized; brd_srs_case7 adds case7=standaloneDiagramCandidates',
      anyFail,
    },
    null,
    2,
  ),
);
process.exit(anyFail ? 1 : 0);
