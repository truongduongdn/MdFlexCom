'use strict';
// Agent tự phản hồi khi nhận phiếu và khi AI làm xong / không làm được (thiet-ke/agent-tu-phan-hoi.md)
const test = require('node:test');
const assert = require('node:assert/strict');
const { khoiDong, giaoMau, claudeGia, KQ_CHUA_DAT } = require('./tro-giup');

const ENV = (g) => ({ ANTHROPIC_API_KEY: 'sk-ant-thu-nghiem', ANTHROPIC_BASE_URL: g.url });
const phanHoi = (p) => p.nhat_ky.filter((k) => k.hanh_dong === 'Phản hồi');
const chuoi = (s, r) => {
  const ps = r.json.phieu.map((ma) => s.docPhieu(ma));
  const tp = ps.find((p) => p.nguoi_giao === 'TL-DP');
  const la = ps.find((p) => p.phieu_cha === tp.ma);
  return { tp, la };
};
async function doiXong(s, ma) {
  for (let i = 0; i < 50; i++) {
    if (!s.docPhieu(ma).ai_dang_lam) return s.docPhieu(ma);
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('AI chưa xong sau 5 giây');
}

test('phan hoi khi nhan phieu', async (t) => {
  const s = await khoiDong({ coCau: 'vien-gut' });
  t.after(() => s.dung());

  await t.test('truong phong ghi bao cao tien do', async () => {
    const r = await s.goi('/api/giao-viec', giaoMau(['p-kt']));
    assert.equal(r.status, 201, r.text);
    const { tp, la } = chuoi(s, r);
    const ph = phanHoi(tp);
    assert.equal(ph.length, 1);
    assert.equal(ph[0].loai, 'Báo cáo tiến độ');
    assert.equal(ph[0].tu_dong, true);
    assert.equal(ph[0].ai, tp.nguoi_nhan);
    assert.match(ph[0].ghi_chu, /Đã nhận/);
    assert.ok(ph[0].ghi_chu.includes(la.nguoi_nhan));
    assert.match(ph[0].ghi_chu, /Claude làm ngay: không/);
    assert.equal(tp.trang_thai, 'Đang làm');
  });

  await t.test('lam ngay ma chua co khoa', async () => {
    const r = await s.goi('/api/giao-viec', giaoMau(['p-kt'], { ai_lam_ngay: true }));
    const { tp } = chuoi(s, r);
    assert.match(phanHoi(tp)[0].ghi_chu, /chưa gắn khoá Claude/);
  });

  await t.test('phan hoi tu dong lam het im lang, qua 48 gio thi im lang lai', async () => {
    const r = await s.goi('/api/giao-viec', giaoMau(['pk']));
    const lui = (iso, gio) => new Date(Date.parse(iso) - gio * 3600e3).toISOString();
    for (const ma of r.json.phieu) {
      const p = s.docPhieu(ma);
      p.tao_luc = lui(p.tao_luc, 72);
      for (const k of p.nhat_ky) if (k.hanh_dong === 'Phản hồi') k.luc = lui(k.luc, 1);
      s.ghiPhieu(p);
    }
    const imLang = async () => {
      const j = (await s.goi('/api/truong-phong')).json;
      const ds = Array.isArray(j) ? j : (j.phong || j.don_vi || j.the || Object.values(j).find(Array.isArray));
      return ds.find((x) => (x.phong || x.id) === 'pk').im_lang;
    };
    assert.equal(await imLang(), false);
    for (const ma of r.json.phieu) {
      const p = s.docPhieu(ma);
      for (const k of p.nhat_ky) if (k.hanh_dong === 'Phản hồi') k.luc = lui(k.luc, 72);
      s.ghiPhieu(p);
    }
    assert.equal(await imLang(), true);
  });

  await t.test('chuyen Tro ly dieu phoi cung ghi phan hoi nhan', async () => {
    const c = await s.goi('/api/phieu', { ...giaoMau(undefined), loai: 'Giao việc', ai: 'CEO', nguoi_giao: 'CEO', nguoi_nhan: 'P-KT-TP', phieu_cha: '' });
    assert.equal(c.status, 201, c.text);
    const r = await s.goi(`/api/phieu/${c.json.ma}/dieu-phoi`, { ai: 'CEO', phong: ['pk'] });
    assert.equal(r.status, 200, r.text);
    const { tp } = chuoi(s, r);
    assert.equal(phanHoi(tp).length, 1);
    assert.equal(phanHoi(tp)[0].tu_dong, true);
  });
});

test('phieu Do: chuyen vien ghi kho khan, khong goi Claude', async (t) => {
  const g = await claudeGia(); t.after(() => g.dong());
  const s = await khoiDong({ coCau: 'vien-gut', env: ENV(g) }); t.after(() => s.dung());
  const r = await s.goi('/api/giao-viec', giaoMau(['p-kt'], { muc_du_lieu: 'Đỏ', ai_lam_ngay: true }));
  assert.equal(r.status, 201, r.text);
  const { tp, la } = chuoi(s, r);
  assert.match(phanHoi(tp)[0].ghi_chu, /dữ liệu Đỏ/);
  const kk = phanHoi(la);
  assert.equal(kk.length, 1);
  assert.equal(kk[0].loai, 'Khó khăn');
  assert.equal(kk[0].ai, la.nguoi_nhan);
  assert.match(kk[0].ghi_chu, /Dữ liệu Đỏ/);
  assert.equal(g.yeuCau.length, 0);
});

module.exports = { ENV, phanHoi, chuoi, doiXong, KQ_CHUA_DAT };
