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
      return (await s.goi('/api/truong-phong')).json.find((x) => x.phong === 'pk').im_lang;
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


// ---------- Task 2: AI làm xong hoặc không làm được ----------
async function lamAI(t, kq, { envThem, tran } = {}) {
  const g = await claudeGia(kq ? { kq } : {}); t.after(() => g.dong());
  const s = await khoiDong({ coCau: 'vien-gut', env: { ...ENV(g), ...(envThem || {}) } }); t.after(() => s.dung());
  if (tran) {
    const fs = require('fs'), path = require('path');
    const f = path.join(s.tmp, 'config', 'co-cau', 'vien-gut', 'ai.json');
    const c = JSON.parse(fs.readFileSync(f, 'utf8')); c.tran = tran; fs.writeFileSync(f, JSON.stringify(c, null, 2));
  }
  const r = await s.goi('/api/giao-viec', giaoMau(['p-kt'], { ai_lam_ngay: true }));
  assert.equal(r.status, 201, r.text);
  const { la } = chuoi(s, r);
  return { s, g, la: await doiXong(s, la.ma) };
}
const KQ = { tom_tat: 'Đã làm xong bản nháp.', ket_qua: 'Kết quả thử nghiệm.', viec_can_nguoi: [], cau_hoi: [], vuong: '',
  tieu_chi: [{ noi_dung: 'Đủ', dat: true, bang_chung: 'x' }, { noi_dung: 'Đúng hạn', dat: true, bang_chung: 'x' }] };

test('AI dat du tieu chi: bao cao tien do', async (t) => {
  const { la } = await lamAI(t);
  const ph = phanHoi(la);
  assert.equal(ph.length, 1);
  assert.equal(ph[0].loai, 'Báo cáo tiến độ');
  assert.equal(ph[0].tu_dong, true);
  assert.equal(ph[0].ai, la.nguoi_nhan);
  assert.match(ph[0].ghi_chu, /2\/2 tiêu chí/);
  assert.match(ph[0].ghi_chu, /chờ Trưởng phòng nghiệm thu/);
  assert.match(ph[0].ghi_chu, /Đã làm xong bản nháp\./);
});

test('AI chua dat: neu tieu chi con thieu', async (t) => {
  const { la } = await lamAI(t, KQ_CHUA_DAT);
  const ph = phanHoi(la);
  assert.equal(ph[0].loai, 'Báo cáo tiến độ');
  assert.match(ph[0].ghi_chu, /0\/2 tiêu chí/);
  assert.match(ph[0].ghi_chu, /Còn thiếu: Đủ; Đúng hạn/);
});

test('AI co cau hoi: them Hoi lai', async (t) => {
  const { la } = await lamAI(t, { ...KQ, cau_hoi: ['Dùng cho ai?'] });
  const hl = phanHoi(la).filter((k) => k.loai === 'Hỏi lại');
  assert.equal(hl.length, 1);
  assert.match(hl[0].ghi_chu, /Dùng cho ai\?/);
});

test('AI bao vuong: Kho khan kem phieu De xuat', async (t) => {
  const { la } = await lamAI(t, { ...KQ, vuong: 'Thiếu số liệu' });
  const kk = phanHoi(la).filter((k) => k.loai === 'Khó khăn');
  assert.equal(kk.length, 1);
  assert.match(kk[0].ghi_chu, /Thiếu số liệu/);
  assert.match(kk[0].ghi_chu, /PH-\d{4}/);
});

test('goi Claude loi: Kho khan', async (t) => {
  const { la } = await lamAI(t, null, { envThem: { ANTHROPIC_BASE_URL: 'http://127.0.0.1:9' } });
  const kk = phanHoi(la).filter((k) => k.loai === 'Khó khăn');
  assert.equal(kk.length, 1);
  assert.ok(la.ai_loi);
  assert.ok(kk[0].ghi_chu.includes(la.ai_loi.slice(0, 20)));
});

test('cham tran: Kho khan cho CEO', async (t) => {
  const { la, g } = await lamAI(t, null, { tran: { ngay_vnd: 0, phieu_vnd: 50000 } });
  assert.equal(g.yeuCau.length, 0);
  const kk = phanHoi(la).filter((k) => k.loai === 'Khó khăn');
  assert.equal(kk.length, 1);
  assert.match(kk[0].ghi_chu, /Chạm trần/);
  assert.match(kk[0].ghi_chu, /chờ CEO/);
});

test('tom tat dai bi cat', async (t) => {
  const { la } = await lamAI(t, { ...KQ, tom_tat: 'a'.repeat(1000) });
  const ph = phanHoi(la)[0];
  assert.ok(ph.ghi_chu.length <= 2000);
  assert.ok(ph.ghi_chu.includes('…'));
  assert.ok(!ph.ghi_chu.includes('a'.repeat(700)));
});

// ---------- Task 3: cờ tu_dong ra API và nhãn "tự động" trên trang ----------
test('API muc tieu mang co tu_dong; trang hien nhan tu dong', async (t) => {
  const s = await khoiDong({ coCau: 'vien-gut' }); t.after(() => s.dung());
  const m = await s.goi('/api/muc-tieu', { ai: 'CEO', ten: 'Mục tiêu thử', ky: { loai: 'quy', tu: '2026-10-01', den: '2099-12-31', ten: 'Q4/2026' }, don_vi: ['pk'], muc_du_lieu: 'Vàng' });
  assert.equal(m.status, 201, m.text);
  const g = await s.goi(`/api/muc-tieu/${m.json.ma}/giao`, { ...giaoMau(['pk']), ai: 'CEO' });
  assert.equal(g.status, 201, g.text);
  const mt = (await s.goi(`/api/muc-tieu/${m.json.ma}`)).json;
  assert.equal(mt.phan_hoi[0].tu_dong, true);
  assert.equal(mt.don_vi_chi_tiet[0].phan_hoi_cuoi.tu_dong, true);
  for (const trang of ['/dieu-hanh.html', '/phong.html']) {
    const h = (await s.goi(trang)).text;
    assert.ok(h.includes('tu_dong'), trang + ' chưa đọc cờ tu_dong');
    assert.ok(h.includes('tự động'), trang + ' chưa có nhãn tự động');
  }
});

// ---------- Sửa sau soát cuối ----------
async function mayCoKhoa(t) {
  const g = await claudeGia(); t.after(() => g.dong());
  const s = await khoiDong({ coCau: 'vien-gut', env: ENV(g) }); t.after(() => s.dung());
  return { g, s };
}
const ghiAiJson = (s, noiDung) => require('fs').writeFileSync(require('path').join(s.tmp, 'config', 'co-cau', 'vien-gut', 'ai.json'), noiDung);

test('ngung nhanh sai bo phan roi chuyen phong: phong moi co phan hoi nhan', async (t) => {
  const s = await khoiDong({ coCau: 'vien-gut' }); t.after(() => s.dung());
  const r = await s.goi('/api/giao-viec', giaoMau(['p-kt']));
  const { tp } = chuoi(s, r);
  const n = await s.goi(`/api/phieu/${tp.ma}/ngung`, { ai: 'CEO', ly_do: 'Sai bộ phận', phong: ['pk'] });
  assert.equal(n.status, 200, n.text);
  assert.ok(n.json.dinh_tuyen_lai, n.text);
  const moi = n.json.dinh_tuyen_lai.phieu.map((ma) => s.docPhieu(ma)).find((p) => p.nguoi_giao === 'TL-DP');
  assert.equal(moi.phong, 'pk');
  assert.equal(phanHoi(moi).filter((k) => k.tu_dong).length, 1);
});

test('ai.json loi: chuyen vien ghi kho khan', async (t) => {
  const { s, g } = await mayCoKhoa(t);
  ghiAiJson(s, '{ hỏng');
  const r = await s.goi('/api/giao-viec', giaoMau(['p-kt'], { ai_lam_ngay: true }));
  const { la } = chuoi(s, r);
  const kk = phanHoi(s.docPhieu(la.ma)).filter((k) => k.loai === 'Khó khăn');
  assert.equal(kk.length, 1);
  assert.match(kk[0].ghi_chu, /ai.json/);
  assert.equal(g.yeuCau.length, 0);
});

test('khong doc duoc so chi phi: chuyen vien ghi kho khan', async (t) => {
  const { s, g } = await mayCoKhoa(t);
  const fs = require('fs'), path = require('path');
  fs.mkdirSync(path.join(s.tmp, 'data'), { recursive: true });
  fs.writeFileSync(path.join(s.tmp, 'data', 'chi-phi'), 'không phải thư mục');
  const r = await s.goi('/api/giao-viec', giaoMau(['p-kt'], { ai_lam_ngay: true }));
  const { la } = chuoi(s, r);
  const kk = phanHoi(s.docPhieu(la.ma)).filter((k) => k.loai === 'Khó khăn');
  assert.equal(kk.length, 1);
  assert.match(kk[0].ghi_chu, /sổ chi phí/);
  assert.equal(g.yeuCau.length, 0);
});

test('cham tran: bam giao Claude nhieu lan khong ghi lap kho khan', async (t) => {
  const { s } = await mayCoKhoa(t);
  const fs = require('fs'), path = require('path');
  const f = path.join(s.tmp, 'config', 'co-cau', 'vien-gut', 'ai.json');
  const c = JSON.parse(fs.readFileSync(f, 'utf8')); c.tran = { ngay_vnd: 0, phieu_vnd: 50000 }; fs.writeFileSync(f, JSON.stringify(c));
  const r = await s.goi('/api/giao-viec', giaoMau(['p-kt']));
  const { la } = chuoi(s, r);
  for (let i = 0; i < 3; i++) assert.equal((await s.goi(`/api/phieu/${la.ma}/ai-lam`, { ai: 'CEO' })).status, 402);
  assert.equal(phanHoi(s.docPhieu(la.ma)).filter((k) => k.loai === 'Khó khăn').length, 1);
});

test('phieu Do giao chuyen vien AI, khong lam ngay: van ghi kho khan', async (t) => {
  const s = await khoiDong({ coCau: 'vien-gut' }); t.after(() => s.dung());
  const r = await s.goi('/api/giao-viec', giaoMau(['p-kt'], { muc_du_lieu: 'Đỏ' }));
  const { la } = chuoi(s, r);
  const kk = phanHoi(s.docPhieu(la.ma)).filter((k) => k.loai === 'Khó khăn');
  assert.equal(kk.length, 1);
  assert.match(kk[0].ghi_chu, /Dữ liệu Đỏ/);
});
