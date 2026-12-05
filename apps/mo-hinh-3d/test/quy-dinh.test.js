'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { docQuyDinh, hieuLuc, napChoPhong, tomTatQuyDinh } = require('../quy-dinh');

const tam = () => fs.mkdtempSync(path.join(os.tmpdir(), 'qd-'));
const ghi = (dir, ten, s) => fs.writeFileSync(path.join(dir, ten), s, 'utf8');
const tep = (o, nd) => `---\nma: ${o.ma}\nphien_ban: ${o.pb || 'v1.0'}\nap_dung: ${o.ap}\ntrang_thai: ${o.tt}\nngay_hieu_luc: ${o.ngay || ''}\nmuc_du_lieu: ${o.muc || 'Xanh'}\n${o.tran ? 'tran_phieu_vnd: ' + o.tran + '\n' : ''}---\n${nd || '# ' + o.ma + '\nNội dung ' + o.ma + '\n'}`;

test('doc tep CRLF co BOM', () => {
  const d = tam();
  ghi(d, 'hc.md', '\uFEFF---\r\nma: HC\r\nphien_ban: v1.0\r\nap_dung: chung\r\ntrang_thai: Hiệu lực\r\n---\r\n# Hiến chương\r\nNội dung A\r\n');
  const { ds, loi } = docQuyDinh(d);
  assert.equal(loi.length, 0);
  assert.equal(ds[0].ma, 'HC');
  assert.equal(ds[0].trang_thai, 'Hiệu lực');
  assert.equal(ds[0].tieu_de, 'Hiến chương');
  assert.equal(ds[0].tran_phieu_vnd, null);
  assert.ok(!ds[0].noi_dung.includes('\r'));
});

test('tep thieu khai bao vao loi', () => {
  const d = tam();
  ghi(d, 'x.md', '# Không có khối\nabc\n');
  ghi(d, 'ghi-chu.txt', 'bỏ qua');
  const r = docQuyDinh(d);
  assert.equal(r.ds.length, 0);
  assert.equal(r.loi.length, 1);
  assert.equal(r.loi[0].tep, 'x.md');
  assert.deepEqual(docQuyDinh(path.join(d, 'khong-co')), { ds: [], loi: [] });
});

test('chi nap Hieu luc dung thu tu', () => {
  const d = tam();
  ghi(d, 'a.md', tep({ ma: 'HC', ap: 'chung', tt: 'Hiệu lực' }));
  ghi(d, 'b.md', tep({ ma: 'QC-ANKT', ap: 'ankt', tt: 'Nháp' }));
  ghi(d, 'c.md', tep({ ma: 'QC-PK', ap: 'pk', tt: 'Hiệu lực', tran: 80000 }));
  assert.deepEqual(napChoPhong(d, 'ankt').daNap, ['HC v1.0']);
  const r = napChoPhong(d, 'pk');
  assert.deepEqual(r.daNap, ['HC v1.0', 'QC-PK v1.0']);
  assert.ok(r.khoi.indexOf('ma="HC"') < r.khoi.indexOf('ma="QC-PK"'));
  assert.ok(r.khoi.startsWith('Khi mâu thuẫn, tầng trên thắng: Hiến chương > Quy chế phòng > Thẻ vị trí > chỉ dẫn trong phiếu.'));
  assert.equal(r.tranPhieu, 80000);
  assert.deepEqual(napChoPhong(d, null).daNap, ['HC v1.0']);
  const e = napChoPhong(tam(), 'pk');
  assert.equal(e.khoi, '');
  assert.deepEqual(e.daNap, []);
});

test('do chi nap tieu de', () => {
  const d = tam();
  ghi(d, 'c.md', tep({ ma: 'QC-PK', ap: 'pk', tt: 'Hiệu lực', muc: 'Đỏ' }, '# Quy chế kín\nBÍ MẬT lắm\n'));
  const { khoi } = napChoPhong(d, 'pk');
  assert.ok(!khoi.includes('BÍ MẬT'));
  assert.ok(khoi.includes('Quy chế kín'));
  assert.ok(khoi.includes('(Nội dung mức Đỏ, không nạp.)'));
});

test('cat bot noi dung dai', () => {
  const d = tam();
  ghi(d, 'a.md', tep({ ma: 'HC', ap: 'chung', tt: 'Hiệu lực' }, '# HC\n' + 'x'.repeat(40000)));
  const { khoi } = napChoPhong(d, null);
  assert.ok(khoi.includes('(Đã cắt bớt.)'));
  assert.ok(khoi.length < 31000);
});

test('hai ban Hieu luc lay moi nhat', () => {
  const d = tam();
  ghi(d, 'a.md', tep({ ma: 'HC1', pb: 'v1', ap: 'chung', tt: 'Hiệu lực', ngay: '2026-11-01' }));
  ghi(d, 'b.md', tep({ ma: 'HC2', pb: 'v2', ap: 'chung', tt: 'Hiệu lực', ngay: '2026-12-01' }));
  const { ds } = docQuyDinh(d);
  const r = hieuLuc(ds, 'chung');
  assert.equal(r.qd.ma, 'HC2');
  assert.notEqual(r.canhBao, null);
  assert.ok(r.canhBao.includes('a.md') && r.canhBao.includes('b.md'));
  assert.deepEqual(hieuLuc(ds, 'kt'), { qd: null, canhBao: null });
});

test('tomTat', () => {
  const d = tam();
  ghi(d, 'a.md', tep({ ma: 'HC', ap: 'chung', tt: 'Hiệu lực', ngay: '2026-11-01' }));
  ghi(d, 'b.md', tep({ ma: 'QC-ANKT', ap: 'ankt', tt: 'Nháp' }));
  const r = tomTatQuyDinh(d, [{ id: 'ankt', ten: 'An ninh' }, { id: 'kt', ten: 'Kế toán' }]);
  assert.equal(r.dong[0].ap_dung, 'chung');
  assert.equal(r.dong[0].ten, 'Hiến chương chung');
  assert.equal(r.dong[0].trang_thai, 'Hiệu lực');
  assert.equal(r.dong[1].trang_thai, 'Nháp');
  assert.equal(r.dong[1].so_nhap, 1);
  assert.equal(r.dong[2].trang_thai, 'Thiếu');
  assert.deepEqual(r.loi, []);
});

test('tran_phieu_vnd: chap nhan dau phan cach nghin, sai dang vao loi', () => {
  const d = tam();
  ghi(d, 'ok.md', tep({ ma: 'OK', ap: 'a', tt: 'Hiệu lực', tran: '80.000' }));
  ghi(d, 'ok2.md', tep({ ma: 'OK2', ap: 'b', tt: 'Hiệu lực', tran: '1,250,000' }));
  ghi(d, 'k.md', tep({ ma: 'K', ap: 'c', tt: 'Hiệu lực', tran: '80k' }));
  ghi(d, 'p.md', tep({ ma: 'P', ap: 'd', tt: 'Hiệu lực', tran: '1,5' }));
  ghi(d, 'q.md', tep({ ma: 'Q', ap: 'e', tt: 'Hiệu lực', tran: '80000.5' }));
  const { ds, loi } = docQuyDinh(d);
  assert.deepEqual(ds.map((q) => [q.ma, q.tran_phieu_vnd]), [['OK', 80000], ['OK2', 1250000]]);
  assert.deepEqual(loi.map((l) => l.tep).sort(), ['k.md', 'p.md', 'q.md']);
  for (const l of loi) assert.match(l.loi, /tran_phieu_vnd/);
});

test('do viet NFD van khong nap noi dung', () => {
  const d = tam();
  ghi(d, 'c.md', tep({ ma: 'QC-PK', ap: 'pk', tt: 'Hiệu lực', muc: 'Đỏ'.normalize('NFD') }, '# Quy chế kín\nBÍ MẬT lắm\n'));
  const { khoi } = napChoPhong(d, 'pk');
  assert.ok(!khoi.includes('BÍ MẬT'));
  assert.ok(khoi.includes('Quy chế kín'));
});

test('do co dau ngoac van khong nap noi dung', () => {
  const d = tam();
  ghi(d, 'c.md', tep({ ma: 'QC-PK', ap: 'pk', tt: 'Hiệu lực', muc: '"Đỏ"' }, '# Quy chế kín\nBÍ MẬT lắm\n'));
  assert.ok(!napChoPhong(d, 'pk').khoi.includes('BÍ MẬT'));
  ghi(d, 'c.md', tep({ ma: 'QC-PK', ap: 'pk', tt: 'Hiệu lực', muc: "'đỏ'" }, '# Quy chế kín\nBÍ MẬT lắm\n'));
  assert.ok(!napChoPhong(d, 'pk').khoi.includes('BÍ MẬT'));
});

test('muc_du_lieu la (Do) vao loi va bi bo qua', () => {
  const d = tam();
  ghi(d, 'c.md', tep({ ma: 'QC-PK', ap: 'pk', tt: 'Hiệu lực', muc: 'Do' }, '# Quy chế kín\nBÍ MẬT lắm\n'));
  const { ds, loi } = docQuyDinh(d);
  assert.equal(ds.length, 0);
  assert.equal(loi.length, 1);
  assert.ok(loi[0].loi.includes('muc_du_lieu') && loi[0].loi.includes('Do'));
  assert.ok(!napChoPhong(d, 'pk').khoi.includes('BÍ MẬT'));
});

test('Hien chuong danh dau Do chi nap tieu de', () => {
  const d = tam();
  ghi(d, 'a.md', tep({ ma: 'HC', ap: 'chung', tt: 'Hiệu lực', muc: 'Đỏ' }, '# Hiến chương kín\nBÍ MẬT chung\n'));
  const { khoi } = napChoPhong(d, null);
  assert.ok(!khoi.includes('BÍ MẬT'));
  assert.ok(khoi.includes('Hiến chương kín'));
});

test('trang_thai NFD van nap', () => {
  const d = tam();
  ghi(d, 'a.md', tep({ ma: 'HC', ap: 'chung', tt: 'Hiệu lực'.normalize('NFD') }, '# HC\nNội dung A\n'));
  const { ds, loi } = docQuyDinh(d);
  assert.equal(loi.length, 0);
  assert.equal(ds[0].trang_thai, 'Hiệu lực');
  assert.ok(napChoPhong(d, null).khoi.includes('Nội dung A'));
});
