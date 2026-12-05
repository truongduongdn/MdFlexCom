'use strict';
// Module tải tài liệu từ đường dẫn (thiet-ke/dau-vao-tu-duong-dan.md)
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { taiDuongDan, doiLinkGoogle, htmlRaChu, laDiaChiNoiBo, laTrangDangNhapGoogle } = require('../doc-duong-dan');

// Máy chủ tài liệu giả: tuyen[path] = (req, res) => ...
async function mayTaiLieu(tuyen) {
  const nhan = [];
  const server = http.createServer((req, res) => {
    nhan.push(req.url);
    const f = tuyen[req.url.split('?')[0]];
    if (!f) { res.writeHead(404); return res.end('không có'); }
    f(req, res);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const port = server.address().port;
  return { url: (p) => `http://127.0.0.1:${port}${p}`, port, nhan, dong: () => new Promise((ok) => { server.close(() => ok()); server.closeAllConnections(); }) };
}
const NB = { choPhepNoiBo: true };
const loiMa = async (p, ma) => { await assert.rejects(p, (e) => { assert.equal(e.ma, ma, e.message); return true; }); };

test('doiLinkGoogle', () => {
  assert.equal(doiLinkGoogle('https://docs.google.com/document/d/ABC/edit'), 'https://docs.google.com/document/d/ABC/export?format=txt');
  assert.equal(doiLinkGoogle('https://docs.google.com/spreadsheets/d/ABC/edit#gid=0'), 'https://docs.google.com/spreadsheets/d/ABC/export?format=csv');
  assert.equal(doiLinkGoogle('https://drive.google.com/file/d/ABC/view?usp=sharing'), 'https://drive.google.com/uc?export=download&id=ABC');
  assert.equal(doiLinkGoogle('https://vbpl.vn/a.aspx?x=1'), 'https://vbpl.vn/a.aspx?x=1');
});

test('laDiaChiNoiBo', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.1.1', '0.0.0.0', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1']) assert.equal(laDiaChiNoiBo(ip), true, ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '2001:4860::8888']) assert.equal(laDiaChiNoiBo(ip), false, ip);
});

test('htmlRaChu', () => {
  const r = htmlRaChu('<html><head><title>Thông tư 13</title><style>p{}</style><script>var x="<b>";</script></head><body><h1>Điều 1</h1><p>Phạm vi &amp; đối tượng&nbsp;áp d&#7909;ng</p><ul><li>a</li><li>b</li></ul></body></html>');
  assert.equal(r.tieu_de, 'Thông tư 13');
  assert.ok(!r.chu.includes('<') && !r.chu.includes('var x'));
  assert.match(r.chu, /Điều 1\n/);
  assert.match(r.chu, /Phạm vi & đối tượng áp dụng/);
  assert.match(r.chu, /a\n+b/);
});

test('laTrangDangNhapGoogle', () => {
  assert.equal(laTrangDangNhapGoogle('<html><a href="https://accounts.google.com/ServiceLogin?x">Đăng nhập</a></html>'), true);
  assert.equal(laTrangDangNhapGoogle('<html>Thông tư</html>'), false);
});

test('taiDuongDan', async (t) => {
  const PDF = Buffer.from('%PDF-1.4\nÿþ nhị phân\n%%EOF', 'latin1');
  const m = await mayTaiLieu({
    '/trang': (q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end('<title>Công văn</title><p>Nội dung <b>chính</b></p>'); },
    '/tep.pdf': (q, r) => { r.writeHead(200, { 'content-type': 'application/pdf' }); r.end(PDF); },
    '/dai': (q, r) => { r.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); r.end('x'.repeat(200000)); },
    '/chan': (q, r) => { r.writeHead(403); r.end('cấm'); },
    '/chuyen': (q, r) => { r.writeHead(302, { location: '/trang' }); r.end(); },
    '/vong': (q, r) => { r.writeHead(302, { location: '/vong' }); r.end(); },
    '/anh': (q, r) => { r.writeHead(200, { 'content-type': 'image/png' }); r.end('png'); },
    '/lon': (q, r) => { r.writeHead(200, { 'content-type': 'text/plain' }); const k = Buffer.alloc(1024 * 1024, 97); let i = 0; const ghi = () => { while (i < 16) { i++; if (!r.write(k)) return r.once('drain', ghi); } r.end(); }; ghi(); },
  });
  t.after(() => m.dong());

  await t.test('HTML thanh chu', async () => {
    const r = await taiDuongDan(m.url('/trang'), NB);
    assert.equal(r.loai, 'van_ban');
    assert.equal(r.tieu_de, 'Công văn');
    assert.match(r.noi_dung, /Nội dung chính/);
    assert.equal(r.bi_cat, false);
    assert.equal(r.url, m.url('/trang'));
  });
  await t.test('PDF giu nguyen byte', async () => {
    const r = await taiDuongDan(m.url('/tep.pdf'), NB);
    assert.equal(r.loai, 'pdf');
    assert.deepEqual(Buffer.from(r.du_lieu_b64, 'base64'), PDF);
    assert.ok(r.tieu_de);
  });
  await t.test('van ban dai bi cat', async () => {
    const r = await taiDuongDan(m.url('/dai'), NB);
    assert.equal(r.noi_dung.length, 150000);
    assert.equal(r.bi_cat, true);
  });
  await t.test('403 la bi chan, goi y dinh kem', async () => {
    await assert.rejects(taiDuongDan(m.url('/chan'), NB), (e) => e.ma === 'chan' && /đính kèm/.test(e.message));
  });
  await t.test('theo chuyen huong; vong lap thi loi', async () => {
    assert.equal((await taiDuongDan(m.url('/chuyen'), NB)).tieu_de, 'Công văn');
    await loiMa(taiDuongDan(m.url('/vong'), NB), 'tai_loi');
  });
  await t.test('khong ho tro anh', async () => { await loiMa(taiDuongDan(m.url('/anh'), NB), 'khong_ho_tro'); });
  await t.test('qua 15 MB', async () => { await loiMa(taiDuongDan(m.url('/lon'), NB), 'qua_lon'); });
  await t.test('url sai', async () => {
    await loiMa(taiDuongDan('ftp://x/y', NB), 'url');
    await loiMa(taiDuongDan('không phải link', NB), 'url');
  });
  await t.test('chan dia chi noi bo khi khong bat cong tac, khong gui request', async () => {
    const truoc = m.nhan.length;
    await loiMa(taiDuongDan(m.url('/trang')), 'noi_bo');
    await loiMa(taiDuongDan(`http://localhost:${m.port}/trang`), 'noi_bo');
    await loiMa(taiDuongDan(`http://[::1]:${m.port}/trang`), 'noi_bo');
    await loiMa(taiDuongDan('http://10.0.0.1/x'), 'noi_bo');
    assert.equal(m.nhan.length, truoc);
  });
});

test('laDiaChiNoiBo: dang IPv6 boc IPv4 va dai dac biet', () => {
  for (const ip of ['::7f00:1', '::ffff:0:7f00:1', '64:ff9b::7f00:1', '2002:7f00:1::1', 'fec0::1', '198.18.0.1']) assert.equal(laDiaChiNoiBo(ip), true, ip);
});
