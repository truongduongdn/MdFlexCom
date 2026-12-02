'use strict';
// Chọn model và mức suy luận theo việc (ai.json), bằng máy chủ Claude giả.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { khoiDong, giaoMau, claudeGia } = require('./tro-giup');

const ENV = (g) => ({ ANTHROPIC_API_KEY: 'sk-ant-thu-nghiem', ANTHROPIC_BASE_URL: g.url });
// Chờ phiếu hết ai_dang_lam (tối đa 5 giây)
async function doiXong(s, ma) {
  for (let i = 0; i < 50; i++) {
    if (!s.docPhieu(ma).ai_dang_lam) return s.docPhieu(ma);
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('AI chưa xong sau 5 giây');
}
async function dung(coCau, t, env) {
  const g = await claudeGia(); t.after(() => g.dong());
  const s = await khoiDong({ coCau, env: { ...ENV(g), ...(env || {}) } }); t.after(() => s.dung());
  return { g, s };
}
// Giao việc cho một phòng, chờ AI làm xong phiếu lá (phiếu chuyên viên AI)
async function giaoVaDoi(s, phong, them) {
  const r = await s.goi('/api/giao-viec', giaoMau(phong, { ai_lam_ngay: true, ...(them || {}) }));
  assert.equal(r.status, 201, r.text);
  assert.ok(r.json.ai_chay.length >= 1, 'không có phiếu lá nào cho AI làm');
  for (const ma of r.json.ai_chay) await doiXong(s, ma);
  return r;
}

test('vien gut mac dinh dung Sonnet medium', async (t) => {
  const { g, s } = await dung('vien-gut', t);
  await giaoVaDoi(s, ['p-kt']);
  const b = g.yeuCau[0].body;
  assert.equal(b.model, 'claude-sonnet-5-5');
  assert.equal(b.output_config.effort, 'medium');
  assert.equal(b.fallbacks, 'default');
});

test('muc phieu Nhanh dung Haiku khong du phong', async (t) => {
  const { g, s } = await dung('vien-gut', t);
  const r = await giaoVaDoi(s, ['p-kt'], { muc_ai: 'nhanh' });
  const b = g.yeuCau[0].body;
  assert.equal(b.model, 'claude-haiku-5-5');
  assert.equal(b.output_config.effort, 'low');
  assert.equal('fallbacks' in b, false);
  assert.equal(g.yeuCau[0].headers['anthropic-beta'], undefined);
  const la = s.docPhieu(r.json.ai_chay[0]);
  assert.equal(la.muc_ai, 'nhanh');
  assert.equal(la.ket_qua_ai.muc, 'nhanh');
  assert.equal(la.ket_qua_ai.effort, 'low');
  assert.ok(la.ket_qua_ai.chi_phi_usd > 0);
});

test('theo phong ttnc dung Opus high', async (t) => {
  const { g, s } = await dung('vien-gut', t);
  await giaoVaDoi(s, ['ttnc']);
  const b = g.yeuCau[0].body;
  assert.equal(b.model, 'claude-opus-5-5');
  assert.equal(b.output_config.effort, 'high');
});

test('muc_ai sai bi tu choi', async (t) => {
  const { s } = await dung('vien-gut', t);
  const r = await s.goi('/api/giao-viec', giaoMau(['p-kt'], { muc_ai: 'xyz' }));
  assert.equal(r.status, 400);
  assert.match(r.json.error, /Mức AI không hợp lệ/);
});

test('goi y giao viec dung muc Nhanh', async (t) => {
  const { g, s } = await dung('vien-gut', t);
  const r = await s.goi('/api/giao-viec/goi-y', { muc_tieu: 'Báo cáo PCCC' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.nguon, 'claude');
  assert.equal(g.yeuCau[0].body.model, 'claude-haiku-5-5');
  assert.equal(g.yeuCau[0].body.output_config.effort, 'low');
});

test('ai.json hong', async (t) => {
  const { g, s } = await dung('vien-gut', t);
  const r = await s.goi('/api/giao-viec', giaoMau(['p-kt']));
  assert.equal(r.status, 201, r.text);
  const la = r.json.phieu[r.json.phieu.length - 1];
  fs.writeFileSync(path.join(s.tmp, 'config', 'co-cau', 'vien-gut', 'ai.json'), '{');
  const a = await s.goi('/api/ai');
  assert.match(a.json.loi_cau_hinh, /ai\.json/);
  assert.equal(a.json.muc, null);
  const l = await s.goi('/api/phieu/' + la + '/ai-lam', { ai: 'CEO' });
  assert.equal(l.status, 503, l.text);
  assert.match(l.json.error, /^Cấu hình AI \(ai\.json\) lỗi: /);
  // giao việc tự chạy AI: không phiếu nào chạy, nhật ký ghi lỗi, gợi ý trả mẫu
  const r2 = await s.goi('/api/giao-viec', giaoMau(['p-kt'], { ai_lam_ngay: true }));
  assert.equal(r2.status, 201, r2.text);
  assert.deepEqual(r2.json.ai_chay, []);
  const la2 = s.docPhieu(r2.json.phieu[r2.json.phieu.length - 1]);
  assert.match(la2.nhat_ky[la2.nhat_ky.length - 1].ghi_chu, /Cấu hình AI \(ai\.json\) lỗi/);
  const gy = await s.goi('/api/giao-viec/goi-y', { muc_tieu: 'Báo cáo PCCC' });
  assert.equal(gy.json.nguon, 'mau');
  assert.match(gy.json.ly_do, /Cấu hình AI \(ai\.json\) lỗi/);
  assert.equal(g.yeuCau.length, 0);
});

test('MdFlex giu nguyen', async (t) => {
  const { g, s } = await dung(undefined, t);
  await giaoVaDoi(s, ['kt']);
  const b = g.yeuCau[0].body;
  assert.equal(b.model, 'claude-opus-5-5');
  assert.equal(b.output_config.effort, 'high');
  assert.equal(typeof b.system, 'string');
  assert.equal(b.fallbacks, 'default');
  assert.equal(g.yeuCau[0].headers['anthropic-beta'], 'server-side-fallback-2026-07-01');
  const a = await s.goi('/api/ai');
  assert.equal(a.json.muc, null);
  assert.equal(a.json.loi_cau_hinh, null);
  assert.equal(fs.existsSync(path.join(s.tmp, 'data', 'chi-phi')), false);
});
