'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ngayVN, taoSoChiPhi, kiemTran } = require('../so-chi-phi');

const dirTam = () => fs.mkdtempSync(path.join(os.tmpdir(), 'so-chi-phi-'));
const LUC = '2026-12-02T03:00:00.000Z';
const NGAY = '2026-12-02';

test('ngayVN qua nua dem', () => {
  assert.equal(ngayVN(new Date('2026-12-02T16:59:00Z')), '2026-12-02');
  assert.equal(ngayVN(new Date('2026-12-02T23:30:00Z')), '2026-12-03');
});

test('so ghi va cong theo co cau', () => {
  const dir = path.join(dirTam(), 'con');
  const vg = taoSoChiPhi({ dir, coCau: 'vien-gut' });
  const md = taoSoChiPhi({ dir, coCau: 'mdflex' });
  vg.ghi({ luc: LUC, phieu: 'PH-0001', vnd: 1000, usd: 0.04 });
  vg.ghi({ luc: LUC, phieu: 'PH-0001', vnd: 2000, usd: 0.08 });
  md.ghi({ luc: LUC, phieu: 'PH-0001', vnd: 5000, usd: 0.2 });
  fs.appendFileSync(path.join(dir, NGAY + '.jsonl'), 'dong hong\n');
  const t = vg.tongNgay(NGAY);
  assert.equal(t.vnd, 3000);
  assert.equal(t.so_lan, 2);
  assert.equal(vg.tongPhieu('PH-0001'), 3000);
  assert.equal(md.tongPhieu('PH-0001'), 5000);
  assert.deepEqual(vg.tongNgay('2026-01-01'), { vnd: 0, usd: 0, so_lan: 0 });
});

test('kiemTran ngay va phieu', () => {
  const dir = dirTam();
  const so = taoSoChiPhi({ dir, coCau: 'vien-gut' });
  const tran = { ngay_vnd: 3000, phieu_vnd: 10000 };
  assert.equal(kiemTran({ so, tran, tranPhieu: 10000, maPhieu: 'PH-0001', ngay: NGAY }), null);
  so.ghi({ luc: LUC, phieu: 'PH-0001', vnd: 3000, usd: 0.1 });
  assert.deepEqual(kiemTran({ so, tran, ngay: NGAY }), { loai: 'ngay', da_tieu_vnd: 3000, tran_vnd: 3000 });
  so.nangTranNgay({ ngay: NGAY, them_vnd: 1000, ly_do: 'can them', ai: 'sep', luc: LUC });
  assert.equal(so.themNgay(NGAY), 1000);
  assert.equal(kiemTran({ so, tran, ngay: NGAY }), null);
  assert.deepEqual(kiemTran({ so, tran, tranPhieu: 2000, maPhieu: 'PH-0001', ngay: NGAY }),
    { loai: 'phieu', da_tieu_vnd: 3000, tran_vnd: 2000 });
  assert.equal(kiemTran({ so, tran, tranPhieu: 2000, themPhieu: 1500, maPhieu: 'PH-0001', ngay: NGAY }), null);
  assert.equal(kiemTran({ so, tran: null, ngay: NGAY }), null);
});

test('loi doc so khac ENOENT thi nem ra (khong coi la 0 dong)', () => {
  const dir = dirTam();
  const so = taoSoChiPhi({ dir, coCau: 'vien-gut' });
  assert.deepEqual(so.tongNgay(NGAY), { vnd: 0, usd: 0, so_lan: 0 });
  assert.equal(so.themNgay(NGAY), 0);
  fs.mkdirSync(path.join(dir, NGAY + '.jsonl'));
  assert.throws(() => so.tongNgay(NGAY));
  fs.mkdirSync(path.join(dir, NGAY + '.nang-tran.json'));
  assert.throws(() => so.themNgay(NGAY));
  assert.throws(() => so.nangTranNgay({ ngay: NGAY, them_vnd: 1000, ly_do: 'x', ai: 'CEO', luc: LUC }));
  assert.ok(fs.statSync(path.join(dir, NGAY + '.nang-tran.json')).isDirectory());
});

test('tongPhieu nem khi tep so khong doc duoc', () => {
  const dir = dirTam();
  const so = taoSoChiPhi({ dir, coCau: 'vien-gut' });
  fs.mkdirSync(path.join(dir, NGAY + '.jsonl'));
  assert.throws(() => so.tongPhieu('PH-0001'));
});
