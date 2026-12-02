'use strict';
// Sổ chi phí AI, trần ngày/phiếu và CEO nâng trần, bằng máy chủ Claude giả.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { khoiDong, giaoMau, claudeGia, KQ_CHUA_DAT } = require('./tro-giup');
const { ngayVN } = require('../so-chi-phi');

const HAI_USD = { input_tokens: 1e6, output_tokens: 0 }; // 2 USD Sonnet = 52.000 đ
const ENV = (g) => ({ ANTHROPIC_API_KEY: 'sk-ant-thu-nghiem', ANTHROPIC_BASE_URL: g.url });
async function doiXong(s, ma) {
  for (let i = 0; i < 50; i++) {
    if (!s.docPhieu(ma).ai_dang_lam) return s.docPhieu(ma);
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('AI chưa xong sau 5 giây');
}
// tran: ghi đè ai.json của Viện Gút trong bản sao tạm (ai.json đọc mỗi lần gọi)
async function dung(t, { tran, gia } = {}) {
  const g = await claudeGia(gia || { usage: HAI_USD }); t.after(() => g.dong());
  const s = await khoiDong({ coCau: 'vien-gut', env: ENV(g) }); t.after(() => s.dung());
  if (tran) {
    const f = path.join(s.tmp, 'config', 'co-cau', 'vien-gut', 'ai.json');
    const c = JSON.parse(fs.readFileSync(f, 'utf8')); c.tran = tran;
    fs.writeFileSync(f, JSON.stringify(c, null, 2));
  }
  return { g, s };
}
// Phiếu lá = phiếu của chuyên viên AI (phiếu không có phiếu con)
function phieuLa(s, r) {
  const ps = r.json.phieu.map((ma) => s.docPhieu(ma));
  return ps.filter((p) => !ps.some((q) => q.phieu_cha === p.ma)).map((p) => p.ma);
}
const tepSo = (s) => path.join(s.tmp, 'data', 'chi-phi', ngayVN(new Date()) + '.jsonl');

test('ghi so sau khi AI lam', async (t) => {
  const { s } = await dung(t);
  const r = await s.goi('/api/giao-viec', giaoMau(['p-kt'], { ai_lam_ngay: true }));
  assert.equal(r.status, 201, r.text);
  for (const ma of r.json.ai_chay) await doiXong(s, ma);
  const c = await s.goi('/api/ai/chi-phi', undefined);
  assert.equal(c.status, 200);
  assert.equal(c.json.hom_nay.vnd, 52000);
  assert.equal(c.json.hom_nay.so_lan, 1);
  assert.equal(c.json.tran.ngay_vnd, 500000);
  const dong = JSON.parse(fs.readFileSync(tepSo(s), 'utf8').trim().split('\n')[0]);
  assert.equal(dong.loai, 'lam_phieu');
  assert.equal(dong.co_cau, 'vien-gut');
  assert.equal(dong.vnd, 52000);
  assert.equal(dong.phieu, r.json.ai_chay[0]);
});

test('cham tran ngay chan moi phieu la, CEO nang tran roi AI lam duoc', async (t) => {
  const { g, s } = await dung(t, { tran: { ngay_vnd: 0, phieu_vnd: 50000 } });
  const r = await s.goi('/api/giao-viec', giaoMau(['p-kt', 'pk'], { ai_lam_ngay: true }));
  assert.equal(r.status, 201, r.text);
  assert.equal(g.yeuCau.length, 0);
  const las = phieuLa(s, r);
  assert.equal(las.length, 2);
  for (const ma of las) assert.equal(s.docPhieu(ma).ai_cham_tran.loai, 'ngay');
  const c = await s.goi('/api/ai/chi-phi', undefined);
  assert.equal(c.json.phieu_cham_tran.length, 2);
  assert.equal(c.json.phieu_cham_tran[0].loai, 'ngay');

  assert.equal((await s.goi('/api/ai/tran/ngay', { ai: 'TL-DP', them_vnd: 100000, ly_do: 'x' })).status, 403);
  assert.equal((await s.goi('/api/ai/tran/ngay', { ai: 'CEO', them_vnd: -5, ly_do: 'x' })).status, 400);
  assert.equal((await s.goi('/api/ai/tran/ngay', { ai: 'CEO', them_vnd: 1.5, ly_do: 'x' })).status, 400);
  assert.equal((await s.goi('/api/ai/tran/ngay', { ai: 'CEO', them_vnd: 100000 })).status, 400);
  const ok = await s.goi('/api/ai/tran/ngay', { ai: 'CEO', them_vnd: 100000, ly_do: 'Cần gấp' });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.tran.them_vnd, 100000);
  assert.equal(ok.json.phieu_cham_tran.length, 0);
  for (const ma of las) {
    const p = s.docPhieu(ma);
    assert.equal(p.ai_cham_tran, undefined);
    assert.ok(p.nhat_ky.some((n) => n.hanh_dong === 'CEO nâng trần chi phí ngày'));
  }
  const l = await s.goi(`/api/phieu/${las[0]}/ai-lam`, { ai: 'CEO' });
  assert.equal(l.status, 202, l.text);
  await doiXong(s, las[0]);
  assert.equal(g.yeuCau.length, 1);
});

test('cham tran phieu', async (t) => {
  const { g, s } = await dung(t, { gia: { kq: KQ_CHUA_DAT, usage: HAI_USD }, tran: { ngay_vnd: 500000, phieu_vnd: 50000 } });
  const r = await s.goi('/api/giao-viec', giaoMau(['p-kt'], { ai_lam_ngay: true }));
  assert.equal(r.status, 201, r.text);
  const ma = r.json.ai_chay[0];
  assert.equal((await doiXong(s, ma)).trang_thai, 'Đang làm');
  const l2 = await s.goi(`/api/phieu/${ma}/ai-lam`, { ai: 'CEO' });
  assert.equal(l2.status, 402, l2.text);
  assert.match(l2.json.error, /trần phiếu/);
  assert.match(l2.json.error, /52\.000 đ/);
  assert.match(l2.json.error, /50\.000 đ/);
  assert.match(l2.json.error, /chờ CEO cho phép/);
  assert.equal(g.yeuCau.length, 1);
  const p = s.docPhieu(ma);
  assert.equal(p.ai_cham_tran.loai, 'phieu');
  assert.ok(p.nhat_ky.some((n) => n.hanh_dong === 'AI dừng: chạm trần chi phí'));
  const c = await s.goi('/api/ai/chi-phi', undefined);
  assert.equal(c.json.phieu_cham_tran.length, 1);
  assert.equal(c.json.phieu_cham_tran[0].loai, 'phieu');

  assert.equal((await s.goi(`/api/phieu/${ma}/ai-tran`, { ai: 'TL-DP', them_vnd: 60000, ly_do: 'x' })).status, 403);
  assert.equal((await s.goi(`/api/phieu/${ma}/ai-tran`, { ai: 'CEO', them_vnd: 0, ly_do: 'x' })).status, 400);
  assert.equal((await s.goi(`/api/phieu/${ma}/ai-tran`, { ai: 'CEO', them_vnd: 60000, ly_do: ' ' })).status, 400);
  const ok = await s.goi(`/api/phieu/${ma}/ai-tran`, { ai: 'CEO', them_vnd: 60000, ly_do: 'Bổ sung' });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.tran_them_vnd, 60000);
  assert.equal(ok.json.ai_cham_tran, undefined);
  assert.ok(s.docPhieu(ma).nhat_ky.some((n) => n.hanh_dong === 'CEO cho phép thêm chi phí AI'));
  const l3 = await s.goi(`/api/phieu/${ma}/ai-lam`, { ai: 'CEO' });
  assert.equal(l3.status, 202, l3.text);
  await doiXong(s, ma);
  assert.equal(g.yeuCau.length, 2);
});

test('co ngay cu het han', async (t) => {
  const { g, s } = await dung(t);
  const r = await s.goi('/api/giao-viec', giaoMau(['p-kt']));
  assert.equal(r.status, 201, r.text);
  const ma = phieuLa(s, r)[0];
  const p = s.docPhieu(ma); p.ai_cham_tran = { loai: 'ngay', luc: '2026-01-01T00:00:00Z', da_tieu_vnd: 1, tran_vnd: 1 }; s.ghiPhieu(p);
  const c = await s.goi('/api/ai/chi-phi', undefined);
  assert.equal(c.json.phieu_cham_tran.some((x) => x.ma === ma), false);
  const l = await s.goi(`/api/phieu/${ma}/ai-lam`, { ai: 'CEO' });
  assert.equal(l.status, 202, l.text);
  await doiXong(s, ma);
  assert.equal(g.yeuCau.length, 1);
  assert.equal(s.docPhieu(ma).ai_cham_tran, undefined);
});

test('goi y cham tran ngay tra mau', async (t) => {
  const { g, s } = await dung(t, { tran: { ngay_vnd: 0, phieu_vnd: 50000 } });
  const r = await s.goi('/api/giao-viec/goi-y', { muc_tieu: 'Soạn báo cáo kỹ thuật', dau_vao: 'Số liệu quý', muc_du_lieu: 'Vàng' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.nguon, 'mau');
  assert.match(r.json.ly_do, /trần/);
  assert.equal(g.yeuCau.length, 0);
});

test('goi y ghi so loai goi_y', async (t) => {
  const { s } = await dung(t);
  const r = await s.goi('/api/giao-viec/goi-y', { muc_tieu: 'Soạn báo cáo kỹ thuật', dau_vao: 'Số liệu quý' });
  assert.equal(r.json.nguon, 'claude');
  const dong = JSON.parse(fs.readFileSync(tepSo(s), 'utf8').trim().split('\n')[0]);
  assert.equal(dong.loai, 'goi_y');
  assert.equal(dong.phieu, undefined);
});

test('phieu Do khong ghi so', async (t) => {
  const { g, s } = await dung(t);
  const r = await s.goi('/api/giao-viec', giaoMau(['p-kt'], { muc_du_lieu: 'Đỏ', ai_lam_ngay: true }));
  assert.equal(r.status, 201, r.text);
  assert.equal(g.yeuCau.length, 0);
  assert.equal(fs.existsSync(path.join(s.tmp, 'data', 'chi-phi')), false);
});

test('MdFlex khong co ai.json: chi-phi tran null, khong ghi so', async (t) => {
  const g = await claudeGia({ usage: HAI_USD }); t.after(() => g.dong());
  const s = await khoiDong({ env: ENV(g) }); t.after(() => s.dung());
  const c = await s.goi('/api/ai/chi-phi', undefined);
  assert.equal(c.status, 200);
  assert.equal(c.json.tran, null);
  assert.equal(c.json.hom_nay.vnd, 0);
});

test('so chi phi loi doc thi khong goi Claude', async (t) => {
  const { g, s } = await dung(t);
  const r = await s.goi('/api/giao-viec', giaoMau(['p-kt']));
  assert.equal(r.status, 201, r.text);
  const ma = phieuLa(s, r)[0];
  fs.mkdirSync(tepSo(s), { recursive: true }); // tệp sổ hôm nay thành thư mục: đọc lỗi EISDIR
  const l = await s.goi(`/api/phieu/${ma}/ai-lam`, { ai: 'CEO' });
  assert.ok(l.status >= 400, l.text);
  assert.match(l.json.error, /[Ll]ỗi|sổ/);
  assert.equal(g.yeuCau.length, 0);
  const r2 = await s.goi('/api/giao-viec', giaoMau(['pk'], { ai_lam_ngay: true }));
  assert.equal(r2.status, 201, r2.text);
  assert.equal(g.yeuCau.length, 0);
  const gy = await s.goi('/api/giao-viec/goi-y', { muc_tieu: 'Soạn báo cáo kỹ thuật', dau_vao: 'Số liệu quý', muc_du_lieu: 'Vàng' });
  assert.equal(gy.json.nguon, 'mau');
  assert.equal(g.yeuCau.length, 0);
});

test('nang tran chi nhan tu trang cung may va JSON', async (t) => {
  const { s } = await dung(t, { tran: { ngay_vnd: 0, phieu_vnd: 50000 } });
  const r = await s.goi('/api/giao-viec', giaoMau(['p-kt']));
  const ma = phieuLa(s, r)[0];
  const body = JSON.stringify({ ai: 'CEO', them_vnd: 100000, ly_do: 'x' });
  const nang = path.join(s.tmp, 'data', 'chi-phi', ngayVN(new Date()) + '.nang-tran.json');
  for (const u of ['/api/ai/tran/ngay', `/api/phieu/${ma}/ai-tran`]) {
    const xa = await fetch(s.base + u, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body });
    assert.equal(xa.status, 403, u);
    const tp = await fetch(s.base + u, { method: 'POST', headers: { 'content-type': 'text/plain' }, body });
    assert.equal(tp.status, 415, u);
  }
  assert.equal(fs.existsSync(nang), false);
  assert.equal(s.docPhieu(ma).tran_them_vnd, undefined);
});
