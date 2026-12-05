'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { khoiDong } = require('./tro-giup');

const docLog = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

test('tra cuu phap ly: Vien Gut co cau hinh', async (t) => {
  const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nlm-')), 'goi.jsonl');
  const s = await khoiDong({ coCau: 'vien-gut', env: { NLM_GIA_LOG: log } });
  t.after(() => s.dung());

  await t.test('trang thai ket noi', async () => {
    const r = await s.goi('/api/phap-ly');
    assert.equal(r.status, 200);
    assert.equal(r.json.cau_hinh, true);
    assert.equal(r.json.ket_noi, 'ok');
    assert.equal(r.json.tai_khoan, 'thuvien@example.com');
    assert.equal(r.json.ten_so, 'Văn Bản Pháp lý Y Tế');
    assert.ok(docLog(log).some((g) => g.args.join(' ').startsWith('-p thu-vien auth check')));
  });

  await t.test('hoi: tra loi kem trich dan, ghi so khong ghi cau tra loi', async () => {
    const r = await s.goi('/api/phap-ly/hoi', { cau_hoi: 'Thông tư 13/2025/TT-BYT có bắt buộc ký số không?' });
    assert.equal(r.status, 200, r.text);
    assert.match(r.json.tra_loi, /ký số/);
    assert.deepEqual(r.json.trich_dan[0], { so: 1, source_id: 'src-13', ten_nguon: '13_2025_TT-BYT_Ho_so_benh_an_dien_tu.pdf', nguyen_van: 'Hồ sơ bệnh án điện tử được ký số theo quy định.' });
    const ask = docLog(log).find((g) => g.args.includes('ask'));
    assert.equal(ask.stdin, 'Thông tư 13/2025/TT-BYT có bắt buộc ký số không?');
    const dir = path.join(s.tmp, 'data', 'phap-ly');
    const dong = fs.readdirSync(dir).flatMap((f) => docLog(path.join(dir, f)));
    assert.equal(dong.length, 1);
    assert.equal(dong[0].ok, true);
    assert.equal(dong[0].so_trich_dan, 1);
    assert.equal(dong[0].co_cau, 'vien-gut');
    assert.ok(!('tra_loi' in dong[0]));
  });

  await t.test('hoi: chan du lieu ca nhan, khong goi CLI, khong ghi nguyen van', async () => {
    const truoc = docLog(log).filter((g) => g.args.includes('ask')).length;
    const r = await s.goi('/api/phap-ly/hoi', { cau_hoi: 'Bệnh nhân CCCD 079123456789 thiếu chữ ký' });
    assert.equal(r.status, 422);
    assert.match(r.json.error, /CCCD/);
    assert.equal(docLog(log).filter((g) => g.args.includes('ask')).length, truoc);
    const dir = path.join(s.tmp, 'data', 'phap-ly');
    const txt = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('');
    assert.ok(!txt.includes('079123456789'));
  });

  await t.test('chi tu may nay va phai JSON', async () => {
    let r = await fetch(s.base + '/api/phap-ly/hoi', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: JSON.stringify({ cau_hoi: 'Điều 1?' }) });
    assert.equal(r.status, 403);
    r = await fetch(s.base + '/api/phap-ly/hoi', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ cau_hoi: 'Điều 1?' }) });
    assert.equal(r.status, 415);
    r = await fetch(s.base + '/api/phap-ly/nguon/src-13', { headers: { origin: 'https://evil.example' } });
    assert.equal(r.status, 403);
    r = await fetch(s.base + '/api/phap-ly/dang-nhap', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: '{"email":"a@b.co"}' });
    assert.equal(r.status, 403);
  });

  await t.test('xem toan van nguon', async () => {
    const r = await s.goi('/api/phap-ly/nguon/src-13');
    assert.equal(r.status, 200);
    assert.equal(r.json.noi_dung, 'Điều 1. Phạm vi điều chỉnh');
  });

  await t.test('dang nhap lai: kiem email', async () => {
    assert.equal((await s.goi('/api/phap-ly/dang-nhap', { email: 'khong-phai-email' })).status, 400);
    const r = await s.goi('/api/phap-ly/dang-nhap', { email: 'thuvien@example.com' });
    assert.equal(r.status, 202);
  });
});

test('tra cuu phap ly: het phien bao dang nhap lai', async (t) => {
  const s = await khoiDong({ coCau: 'vien-gut', env: { NLM_GIA: 'het-phien' } });
  t.after(() => s.dung());
  assert.equal((await s.goi('/api/phap-ly')).json.ket_noi, 'het_phien');
  const r = await s.goi('/api/phap-ly/hoi', { cau_hoi: 'Điều 12 nói gì?' });
  assert.equal(r.status, 503);
  assert.match(r.json.error, /Đăng nhập lại/);
});

test('tra cuu phap ly: MdFlex khong cau hinh thi tat', async (t) => {
  const s = await khoiDong();
  t.after(() => s.dung());
  assert.deepEqual((await s.goi('/api/phap-ly')).json, { cau_hinh: false, loi: null });
  assert.equal((await s.goi('/api/phap-ly/hoi', { cau_hoi: 'Điều 1?' })).status, 404);
});
