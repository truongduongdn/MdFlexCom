// CLI notebooklm giả cho kiểm thử (NOTEBOOKLM_CMD trỏ vào tệp này). Không gọi Google.
// NLM_GIA: "ok" (mặc định) | "het-phien". NLM_GIA_LOG: tệp ghi mỗi lần gọi { args, stdin }.
'use strict';
const fs = require('fs');
const args = process.argv.slice(2);
const mode = process.env.NLM_GIA || 'ok';
let stdin = '';
try { stdin = fs.readFileSync(0, 'utf8'); } catch { /* không có stdin */ }
if (process.env.NLM_GIA_LOG) fs.appendFileSync(process.env.NLM_GIA_LOG, JSON.stringify({ args, stdin }) + '\n');
const out = (code, j) => { process.stdout.write(JSON.stringify(j)); process.exit(code); };
if (mode === 'het-phien') {
  if (args.includes('auth')) out(1, { status: 'error', details: { error: 'Authentication expired or invalid.' } });
  out(1, { error: true, code: 'AUTH_ERROR', message: 'Authentication expired or invalid.' });
}
if (args.includes('auth')) out(0, { status: 'ok', account: { email: 'thuvien@example.com' } });
if (args.includes('ask')) out(0, { answer: 'Hồ sơ bệnh án điện tử phải được ký số [1].', conversation_id: 'c1', references: [{ source_id: 'src-13', citation_number: 1, cited_text: 'Hồ sơ bệnh án điện tử được ký số theo quy định.' }] });
if (args.includes('list')) out(0, { sources: [{ id: 'src-13', title: '13_2025_TT-BYT_Ho_so_benh_an_dien_tu.pdf' }] });
if (args.includes('fulltext')) out(0, { source_id: 'src-13', title: '13_2025_TT-BYT_Ho_so_benh_an_dien_tu.pdf', content: 'Điều 1. Phạm vi điều chỉnh' });
if (args.includes('login')) out(0, { ok: true });
out(2, { error: true, code: 'X', message: 'lệnh giả không hỗ trợ: ' + args.join(' ') });
