'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ai = require('../ai-cau-hinh');

const MAU = () => ({
  muc: {
    nhanh: { ten: 'Nhanh', model: 'claude-haiku-5-5', effort: 'low' },
    chuan: { ten: 'Chuẩn', model: 'claude-sonnet-5-5', effort: 'medium' },
    sau: { ten: 'Sâu', model: 'claude-opus-5-5', effort: 'high' },
  },
  thu_tu: ['nhanh', 'chuan', 'sau'],
  mac_dinh: 'chuan',
  goi_y_giao_viec: 'nhanh',
  theo_phong: { ttnc: 'sau' },
  theo_vi_tri: { 'TTNC-NC-01': 'nhanh' },
  ty_gia_vnd: 26000,
  tran: { ngay_vnd: 500000, phieu_vnd: 50000 },
});

function ghiMau(noidung) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-cfg-'));
  if (noidung !== undefined) {
    fs.writeFileSync(path.join(dir, 'ai.json'), typeof noidung === 'string' ? noidung : JSON.stringify(noidung), 'utf8');
  }
  return dir;
}

test('docCauHinhAi khong co tep tra null khong loi', () => {
  assert.deepEqual(ai.docCauHinhAi(ghiMau()), { cauHinh: null, loi: null });
});

test('docCauHinhAi doc duoc cau hinh hop le', () => {
  const r = ai.docCauHinhAi(ghiMau(MAU()));
  assert.equal(r.loi, null);
  assert.equal(r.cauHinh.mac_dinh, 'chuan');
});

test('docCauHinhAi json hong bao loi', () => {
  const r = ai.docCauHinhAi(ghiMau('{'));
  assert.equal(r.cauHinh, null);
  assert.match(r.loi, /ai\.json/);
});

test('docCauHinhAi mac_dinh khong thuoc muc bao loi', () => {
  const c = MAU(); c.mac_dinh = 'khong-co';
  const r = ai.docCauHinhAi(ghiMau(c));
  assert.equal(r.cauHinh, null);
  assert.match(r.loi, /mac_dinh/);
});

test('docCauHinhAi bao loi cac truong khac', () => {
  const sua = (f) => { const c = MAU(); f(c); return ai.docCauHinhAi(ghiMau(c)); };
  assert.match(sua((c) => { delete c.muc.sau.effort; }).loi, /effort/);
  assert.match(sua((c) => { c.thu_tu = []; }).loi, /thu_tu/);
  assert.match(sua((c) => { c.thu_tu = ['x']; }).loi, /thu_tu/);
  assert.match(sua((c) => { c.ty_gia_vnd = 0; }).loi, /ty_gia_vnd/);
  assert.match(sua((c) => { c.tran.ngay_vnd = -1; }).loi, /tran/);
  assert.match(sua((c) => { c.theo_phong.ttnc = 'x'; }).loi, /theo_phong/);
  assert.match(sua((c) => { c.theo_vi_tri['A'] = 'x'; }).loi, /theo_vi_tri/);
  assert.match(sua((c) => { c.goi_y_giao_viec = 'x'; }).loi, /goi_y_giao_viec/);
});

test('chonMuc thu tu uu tien', () => {
  const c = MAU();
  assert.equal(ai.chonMuc(c, {}).muc, 'chuan');
  assert.equal(ai.chonMuc(c, { phong: 'ttnc' }).muc, 'sau');
  assert.equal(ai.chonMuc(c, { phong: 'ttnc', maNhan: 'TTNC-NC-01' }).muc, 'nhanh');
  assert.equal(ai.chonMuc(c, { mucPhieu: 'chuan', phong: 'ttnc' }).muc, 'chuan');
  assert.equal(ai.chonMuc(c, { mucPhieu: 'xyz' }).muc, 'chuan');
});

test('chonMuc len bac khi tra lai', () => {
  const c = MAU();
  assert.deepEqual(ai.chonMuc(c, { soLanTraLai: 1 }), { muc: 'sau', model: 'claude-opus-5-5', effort: 'high' });
  assert.equal(ai.chonMuc(c, { phong: 'ttnc', soLanTraLai: 2 }).muc, 'sau');
});

test('mucGoiY va danhSachMuc', () => {
  const c = MAU();
  assert.deepEqual(ai.mucGoiY(c), { muc: 'nhanh', model: 'claude-haiku-5-5', effort: 'low' });
  assert.deepEqual(ai.danhSachMuc(c).map((m) => m.ma), ['nhanh', 'chuan', 'sau']);
  assert.equal(ai.danhSachMuc(c)[1].ten, 'Chuẩn');
});

test('coDuPhong', () => {
  assert.equal(ai.coDuPhong('claude-haiku-5-5'), false);
  assert.equal(ai.coDuPhong('claude-sonnet-5-5'), true);
  assert.equal(ai.coDuPhong('claude-opus-5-5'), true);
});

test('tinhUsd co bo dem', () => {
  const u = { input_tokens: 1e6, output_tokens: 1e6, cache_creation_input_tokens: 1e6, cache_read_input_tokens: 1e6 };
  assert.equal(ai.tinhUsd('claude-sonnet-5-5', u), 2 + 10 + 2.5 + 0.1);
  assert.equal(ai.tinhUsd('model-la', u), 0);
  assert.equal(ai.tinhUsd('claude-sonnet-5-5', {}), 0);
});

test('docCauHinhAi ai.json la thu muc bao loi doc', () => {
  const dir = ghiMau();
  fs.mkdirSync(path.join(dir, 'ai.json'));
  const r = ai.docCauHinhAi(dir);
  assert.equal(r.cauHinh, null);
  assert.match(r.loi, /ai\.json/);
});

test('co tran ma model chua co gia bi tu choi', () => {
  const c = MAU(); c.muc.nhanh.model = 'claude-moi-9';
  const r = ai.docCauHinhAi(ghiMau(c));
  assert.equal(r.cauHinh, null);
  assert.match(r.loi, /claude-moi-9/);
  assert.match(r.loi, /nhanh/);
});

test('khong co tran thi model chua co gia van duoc', () => {
  const c = MAU(); c.muc.nhanh.model = 'claude-moi-9'; delete c.tran;
  const r = ai.docCauHinhAi(ghiMau(c));
  assert.equal(r.loi, null);
});

test('chonMuc canh bao khi muc phieu khong phai bac', () => {
  const c = MAU();
  const w = []; const goc = console.warn; console.warn = (...a) => w.push(a.join(' '));
  try { assert.equal(ai.chonMuc(c, { mucPhieu: 'xyz' }).muc, 'chuan'); } finally { console.warn = goc; }
  assert.equal(w.length, 1);
  assert.ok(w[0].includes('xyz'));
});
