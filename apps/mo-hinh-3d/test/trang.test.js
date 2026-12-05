'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { khoiDong } = require('./tro-giup');

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const kichBan = (html) => [...html.split('\r').join('').matchAll(/<script>\n([\s\S]*?)<\/script>/g)].map((m) => m[1]);

test('trang Buong dieu hanh', async (t) => {
  const s = await khoiDong({ coCau: 'vien-gut' });
  t.after(() => s.dung());

  await t.test('dieu-hanh.html nap co cau va script hop le', async () => {
    const r = await s.goi('/dieu-hanh.html');
    assert.equal(r.status, 200);
    assert.match(r.text, /<script src="\/co-cau\.js"><\/script>/);
    const ds = kichBan(r.text);
    assert.ok(ds.length >= 1);
    for (const k of ds) assert.doesNotThrow(() => new AsyncFunction(k));
    for (const api of ['/api/muc-tieu', '/api/truong-phong', '/phan-hoi', '/danh-gia', '/giao', '/gan-phieu', '/tien-do']) assert.ok(r.text.includes(api), 'thiếu ' + api);
  });

  await t.test('Bang CEO va trang chu co lien ket', async () => {
    assert.match((await s.goi('/ceo.html')).text, /href="\/dieu-hanh\.html"/);
    assert.match((await s.goi('/')).text, /href="\/dieu-hanh\.html"/);
    const ph = (await s.goi('/phong.html')).text;
    assert.match(ph, /href="\/dieu-hanh\.html"/);
    assert.match(ph, /href="\/ceo\.html"/);
    const dh = (await s.goi('/dieu-hanh.html')).text;
    assert.match(dh, /href="\/ceo\.html"/);
    assert.match(dh, /href="\/phong\.html"/);
  });
});

test('trang AI dot 1: muc AI, chi phi, quy dinh', async (t) => {
  const s = await khoiDong({ coCau: 'vien-gut' });
  t.after(() => s.dung());
  const hopLe = (html) => { const ds = kichBan(html); assert.ok(ds.length >= 1); for (const k of ds) assert.doesNotThrow(() => new AsyncFunction(k)); };

  await t.test('giao-viec co o Muc AI', async () => {
    const r = await s.goi('/giao-viec.html');
    assert.equal(r.status, 200);
    assert.ok(r.text.includes('id="muc_ai"'));
    assert.ok(r.text.includes('muc_ai'));
    hopLe(r.text);
  });

  await t.test('khoa Claude nam o Ho so cua toi, khong con o Giao viec', async () => {
    const hs = await s.goi('/ho-so.html');
    assert.equal(hs.status, 200);
    for (const x of ['id="khoa"', 'id="kInput"', '/api/ai/khoa', '/api/tai-khoan', '/api/ai']) assert.ok(hs.text.includes(x), 'thiếu ' + x);
    hopLe(hs.text);
    const gv = (await s.goi('/giao-viec.html')).text;
    assert.ok(!gv.includes('id="kInput"') && !gv.includes('/api/ai/khoa'), 'Giao việc còn ô gắn khoá');
    assert.ok(gv.includes('href="/ho-so.html'));
    assert.ok((await s.goi('/ceo.html')).text.includes('href="/ho-so.html"'));
  });

  await t.test('trang tra cuu phap ly va the thu vien tren Ho so', async () => {
    const pl = await s.goi('/phap-ly.html');
    assert.equal(pl.status, 200);
    for (const x of ['/api/phap-ly/hoi', '/api/phap-ly/nguon/', 'Không dán dữ liệu người bệnh']) assert.ok(pl.text.includes(x), 'thiếu ' + x);
    hopLe(pl.text);
    const hs = (await s.goi('/ho-so.html')).text;
    for (const x of ['id="phap-ly"', '/api/phap-ly/dang-nhap', 'href="/phap-ly.html"']) assert.ok(hs.includes(x), 'thiếu ' + x);
    hopLe(hs);
    assert.ok((await s.goi('/giao-viec.html')).text.includes('href="/phap-ly.html"'));
  });

  await t.test('Soan Dau vao tu duong dan o Giao viec va Giao mot dot', async () => {
    const js = await s.goi('/dau-vao-duong-dan.js');
    assert.equal(js.status, 200);
    for (const x of ['/api/dau-vao/tu-duong-dan', 'Đọc và soạn', 'Thêm vào Đầu vào', 'textContent']) assert.ok(js.text.includes(x), 'script thiếu ' + x);
    assert.ok(!/innerHTML\s*=/.test(js.text), 'không chèn HTML từ máy chủ');
    assert.doesNotThrow(() => new Function(js.text));
    for (const [trang, o] of [['/giao-viec.html', '#dau_vao'], ['/dieu-hanh.html', '#gVao']]) {
      const h = (await s.goi(trang)).text;
      assert.ok(h.includes('<script src="/dau-vao-duong-dan.js"></script>'), trang + ' chưa nạp script');
      assert.ok(h.includes('Soạn từ đường dẫn'), trang + ' thiếu nút');
      assert.ok(h.includes(`data-soan-dv="${o}"`), trang + ' nút chưa gắn ô ' + o);
      hopLe(h);
    }
  });

  await t.test('ceo co the chi phi va quy dinh', async () => {
    const r = await s.goi('/ceo.html');
    for (const api of ['/api/ai/chi-phi', '/api/ai/tran/ngay', '/ai-tran', '/api/quy-dinh']) assert.ok(r.text.includes(api), 'thiếu ' + api);
    hopLe(r.text);
  });

  await t.test('ceo: nut mo/dong/gui luon ve lai (taiAI buocVe), chi lan tu lam moi tranh o dang go', async () => {
    const h = (await s.goi('/ceo.html')).text;
    assert.match(h, /async function taiAI\(\{buocVe\}/);
    assert.match(h, /if\(!buocVe&&document\.activeElement/);
    assert.match(h, /if\(mo\)\{[^}]*await taiAI\(\{buocVe:true\}\)/);
    assert.match(h, /if\(dg\)\{[^}]*await taiAI\(\{buocVe:true\}\)/);
    assert.match(h, /blur\(\); await taiAI\(\{buocVe:true\}\)/);
    assert.ok(!/await taiAI\(\);/.test(h), 'còn lệnh taiAI() không buộc vẽ lại trong handler');
    assert.ok(h.includes('step="1"') && !h.includes('step="1000"'));
    assert.ok(h.includes('loi_cau_hinh'));
    assert.equal((h.match(/"content-type":"application\/json"/g) || []).length >= 1, true);
  });

  await t.test('phong hien cham tran', async () => {
    const r = await s.goi('/phong.html');
    assert.ok(r.text.includes('ai_cham_tran'));
    assert.ok(r.text.includes('quy_dinh_da_nap'));
    hopLe(r.text);
  });
});

test('quy dinh chi hien khi co cau da cau hinh AI', async (t) => {
  const md = await khoiDong();
  t.after(() => md.dung());
  const vg = await khoiDong({ coCau: 'vien-gut' });
  t.after(() => vg.dung());
  assert.equal((await md.goi('/api/quy-dinh')).json.dong, null);
  assert.ok(Array.isArray((await vg.goi('/api/quy-dinh')).json.dong));
});
