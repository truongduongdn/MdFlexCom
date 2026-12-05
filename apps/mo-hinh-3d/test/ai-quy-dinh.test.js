'use strict';
// Nạp quy định 3 tầng vào lời dặn hệ thống của AI, bằng máy chủ Claude giả.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { khoiDong, giaoMau, claudeGia, KQ_CHUA_DAT } = require('./tro-giup');

const ENV = (g) => ({ ANTHROPIC_API_KEY: 'sk-ant-thu-nghiem', ANTHROPIC_BASE_URL: g.url });
async function doiXong(s, ma) {
  for (let i = 0; i < 50; i++) {
    if (!s.docPhieu(ma).ai_dang_lam) return s.docPhieu(ma);
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('AI chưa xong sau 5 giây');
}
const qdDir = (s) => path.join(s.tmp, 'config', 'co-cau', 'vien-gut', 'quy-dinh');
function hieuLucHC(s) {
  const f = path.join(qdDir(s), 'HC.md');
  const t = fs.readFileSync(f, 'utf8').replace('trang_thai: Nháp', 'trang_thai: Hiệu lực').replace(/ngay_hieu_luc:[ \t]*\r?\n/, 'ngay_hieu_luc: 2026-12-02\n');
  fs.writeFileSync(f, t);
}
function ghiQcKt(s) {
  fs.writeFileSync(path.join(qdDir(s), 'QC-KT.md'), '---\nma: QC-KT\nphien_ban: v1.0\nap_dung: p-kt\ntrang_thai: Hiệu lực\nngay_hieu_luc: 2026-12-02\nmuc_du_lieu: Vàng\ntran_phieu_vnd: 80000\n---\n# Quy chế phòng Kỹ thuật\nLàm đúng quy trình.\n', 'utf8');
}
async function dung(t, opt = {}) {
  const g = await claudeGia(opt.gia); t.after(() => g.dong());
  const s = await khoiDong({ coCau: opt.mdflex ? undefined : 'vien-gut', env: ENV(g) }); t.after(() => s.dung());
  return { g, s };
}
const chayMot = async (s, phong) => {
  const r = await s.goi('/api/giao-viec', giaoMau(phong, { ai_lam_ngay: true }));
  assert.equal(r.status, 201, r.text);
  return r;
};

test('HC Nhap khong nap', async (t) => {
  const { g, s } = await dung(t);
  const r = await chayMot(s, ['p-kt']);
  const p = await doiXong(s, r.json.ai_chay[0]);
  const sys = g.yeuCau[0].body.system;
  assert.equal(typeof sys, 'string');
  assert.ok(!sys.includes('<quy_dinh'));
  assert.deepEqual(p.ket_qua_ai.quy_dinh_da_nap, []);
});

test('nap HC va quy che dung thu tu', async (t) => {
  const { g, s } = await dung(t);
  hieuLucHC(s); ghiQcKt(s);
  const r = await chayMot(s, ['p-kt']);
  const p = await doiXong(s, r.json.ai_chay[0]);
  const sys = g.yeuCau[0].body.system;
  assert.ok(Array.isArray(sys));
  const tx = sys[0].text;
  const a = tx.indexOf('ma="HC"'), b = tx.indexOf('ma="QC-KT"'), c = tx.indexOf('Thẻ vị trí của bạn:');
  assert.ok(a >= 0 && a < b && b < c, 'thứ tự khối');
  assert.equal(sys[0].cache_control.type, 'ephemeral');
  assert.ok(tx.includes('Quy định áp dụng: HC v1.0, QC-KT v1.0'));
  assert.deepEqual(p.ket_qua_ai.quy_dinh_da_nap, ['HC v1.0', 'QC-KT v1.0']);
  const cuoi = p.nhat_ky.filter((k) => !k.tu_dong).pop(); // dòng nhật ký cuối của lần làm (bỏ phản hồi tự động)
  assert.equal(cuoi.quy_dinh, 'HC v1.0, QC-KT v1.0');
  const ph = p.nhat_ky.filter((k) => k.tu_dong).pop();
  assert.equal(ph.quy_dinh, 'HC v1.0, QC-KT v1.0');
  assert.ok(!ph.ghi_chu.includes('Quy định đã nạp'));
  assert.ok(cuoi.ghi_chu.includes('Quy định đã nạp: HC v1.0, QC-KT v1.0'));
});

test('tran phieu theo quy che', async (t) => {
  const { g, s } = await dung(t, { gia: { kq: KQ_CHUA_DAT, usage: { input_tokens: 2e6, output_tokens: 0 } } });
  hieuLucHC(s); ghiQcKt(s);
  const r = await chayMot(s, ['p-kt']);
  const ma = r.json.ai_chay[0];
  await doiXong(s, ma);
  const l = await s.goi(`/api/phieu/${ma}/ai-lam`, { ai: 'CEO' });
  assert.equal(l.status, 402, l.text);
  assert.equal(s.docPhieu(ma).ai_cham_tran.tran_vnd, 80000);
  assert.equal(g.yeuCau.length, 1);
});

test('goi y nap Hien chuong', async (t) => {
  const { g, s } = await dung(t);
  hieuLucHC(s);
  const r = await s.goi('/api/giao-viec/goi-y', { muc_tieu: 'Viết báo cáo', dau_vao: 'Không có' });
  assert.equal(r.status, 200, r.text);
  const sys = g.yeuCau[0].body.system;
  assert.ok(Array.isArray(sys));
  assert.ok(sys[0].text.includes('ma="HC"'));
  assert.equal(sys[0].cache_control.type, 'ephemeral');
});

test('api quy dinh', async (t) => {
  const { s } = await dung(t);
  const r = await s.goi('/api/quy-dinh');
  assert.equal(r.status, 200, r.text);
  const dong = r.json.dong;
  assert.equal(dong.find((d) => d.ap_dung === 'chung').trang_thai, 'Nháp');
  const ph = JSON.parse(fs.readFileSync(path.join(s.tmp, 'config', 'co-cau', 'vien-gut', 'phong.json'), 'utf8')).phong;
  for (const p of ph) assert.equal(dong.find((d) => d.ap_dung === p.id).trang_thai, 'Thiếu');
});

test('MdFlex loi dan giu nguyen', async (t) => {
  const { g, s } = await dung(t, { mdflex: true });
  const r = await chayMot(s, ['kt']);
  await doiXong(s, r.json.ai_chay[0]);
  const body = g.yeuCau[0].body;
  assert.equal(typeof body.system, 'string');
  assert.ok(!body.system.includes('<quy_dinh'));
  assert.ok(body.system.includes('Quy định áp dụng: HC-v1.0, QC-KT-v1.0 (nháp)'));
  assert.ok(body.system.includes('Thẻ vị trí của bạn:'));
  assert.ok(!JSON.stringify(body).includes('cache_control'));
});
