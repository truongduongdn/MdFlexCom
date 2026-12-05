'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { kiemNhayCam, docCauHinhPhapLy, taoTroLyPhapLy } = require('../phap-ly');

test('kiemNhayCam: bat du lieu ca nhan, khong chan so hieu van ban', () => {
  assert.deepEqual(kiemNhayCam('Thông tư 13/2025/TT-BYT Điều 12 khoản 3 quy định gì về ký số?'), []);
  assert.deepEqual(kiemNhayCam('Nghị định 96/2023/NĐ-CP và QĐ 4041/QĐ-BYT năm 2017'), []);
  assert.ok(kiemNhayCam('Bệnh nhân CCCD 079123456789 cần gì?').length);
  assert.ok(kiemNhayCam('gọi 0912 345 678 hỏi kết quả').length);
  assert.ok(kiemNhayCam('liên hệ +84912345678').length);
  assert.ok(kiemNhayCam('gửi về a.b@gmail.com').length);
  assert.ok(kiemNhayCam('Mã bệnh án: BA2026-00123 thiếu chữ ký').length);
  assert.ok(kiemNhayCam('mã BN 12345').length);
  assert.ok(kiemNhayCam('thẻ BHYT DN4797912345678').length);
});

test('docCauHinhPhapLy', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-'));
  assert.deepEqual(docCauHinhPhapLy(d), { cauHinh: null, loi: null });
  fs.writeFileSync(path.join(d, 'phap-ly.json'), JSON.stringify({ ten_so: 'Sổ', notebook_id: 'nb1', profile: 'default' }));
  assert.match(docCauHinhPhapLy(d).loi, /profile/);
  fs.writeFileSync(path.join(d, 'phap-ly.json'), JSON.stringify({ ten_so: 'Sổ', notebook_id: 'nb1', profile: 'thu-vien' }));
  assert.deepEqual(docCauHinhPhapLy(d).cauHinh, { ten_so: 'Sổ', notebook_id: 'nb1', profile: 'thu-vien' });
  fs.writeFileSync(path.join(d, 'phap-ly.json'), '{hỏng');
  assert.ok(docCauHinhPhapLy(d).loi);
});

const CH = { ten_so: 'Sổ', notebook_id: 'nb1', profile: 'thu-vien' };
function chayGia(bang) {
  const goi = [];
  const chay = async (args, stdin) => {
    goi.push({ args, stdin });
    const k = args.find((a) => ['auth', 'ask', 'source'].includes(a));
    const r = bang[k === 'source' ? 'source ' + args[args.indexOf('source') + 1] : k];
    if (typeof r === 'function') return r(args, stdin);
    return r || { code: 1, stdout: JSON.stringify({ error: true, code: 'X', message: 'không có' }) };
  };
  return { chay, goi };
}

test('trangThai: ok, het phien, chua cai', async () => {
  let g = chayGia({ auth: { code: 0, stdout: JSON.stringify({ status: 'ok', account: { email: 'tv@gmail.com' } }) } });
  let tl = taoTroLyPhapLy({ cauHinh: CH, chay: g.chay });
  assert.deepEqual(await tl.trangThai(), { ket_noi: 'ok', tai_khoan: 'tv@gmail.com', loi: null });
  assert.deepEqual(g.goi[0].args.slice(0, 2), ['-p', 'thu-vien']);
  await tl.trangThai(); assert.equal(g.goi.length, 1, 'đệm 30 giây');

  g = chayGia({ auth: { code: 1, stdout: JSON.stringify({ status: 'error', details: { error: 'Authentication expired' } }) } });
  tl = taoTroLyPhapLy({ cauHinh: CH, chay: g.chay });
  assert.equal((await tl.trangThai()).ket_noi, 'het_phien');

  tl = taoTroLyPhapLy({ cauHinh: CH, chay: async () => { const e = new Error('spawn notebooklm ENOENT'); e.code = 'ENOENT'; throw e; } });
  assert.equal((await tl.trangThai()).ket_noi, 'chua_cai');
});

test('hoi: gui qua stdin, cuoc tro chuyen moi, gan ten nguon', async () => {
  const g = chayGia({
    ask: { code: 0, stdout: JSON.stringify({ answer: 'Có, phải ký số [1].', conversation_id: 'c1', references: [{ source_id: 's1', citation_number: 1, cited_text: 'Hồ sơ bệnh án điện tử phải được ký số.' }, { source_id: 's9', citation_number: 2, cited_text: null }] }) },
    'source list': { code: 0, stdout: JSON.stringify({ sources: [{ id: 's1', title: '13_2025_TT-BYT.pdf' }] }) },
  });
  const tl = taoTroLyPhapLy({ cauHinh: CH, chay: g.chay });
  const kq = await tl.hoi('Bệnh án điện tử có phải ký số không?');
  assert.equal(kq.tra_loi, 'Có, phải ký số [1].');
  assert.deepEqual(kq.trich_dan[0], { so: 1, source_id: 's1', ten_nguon: '13_2025_TT-BYT.pdf', nguyen_van: 'Hồ sơ bệnh án điện tử phải được ký số.' });
  assert.equal(kq.trich_dan[1].ten_nguon, 'Không có');
  assert.equal(kq.trich_dan[1].nguyen_van, 'Không có');
  const ask = g.goi.find((x) => x.args.includes('ask'));
  assert.equal(ask.stdin, 'Bệnh án điện tử có phải ký số không?');
  for (const a of ['--new', '--json', '--prompt-file', '-', '-n', 'nb1']) assert.ok(ask.args.includes(a), 'thiếu ' + a);
  assert.ok(!ask.args.some((a) => a.includes('ký số')), 'câu hỏi không được nằm trong tham số');
});

test('hoi: tu choi du lieu nhay cam truoc khi goi, bao loi CLI', async () => {
  const g = chayGia({});
  const tl = taoTroLyPhapLy({ cauHinh: CH, chay: g.chay });
  await assert.rejects(tl.hoi('BN CCCD 079123456789'), (e) => e.status === 422);
  await assert.rejects(tl.hoi('   '), (e) => e.status === 400);
  assert.equal(g.goi.length, 0);
  const g2 = chayGia({ ask: { code: 1, stdout: JSON.stringify({ error: true, code: 'AUTH_ERROR', message: 'Authentication expired' }) } });
  await assert.rejects(taoTroLyPhapLy({ cauHinh: CH, chay: g2.chay }).hoi('Điều 12 nói gì?'), (e) => e.status === 503 && /đăng nhập/i.test(e.message));
});

test('hoi: xep hang tung cau mot', async () => {
  let dang = 0, toiDa = 0;
  const chay = async (args) => {
    if (args.includes('list')) return { code: 0, stdout: JSON.stringify({ sources: [] }) };
    dang++; toiDa = Math.max(toiDa, dang);
    await new Promise((r) => setTimeout(r, 20));
    dang--;
    return { code: 0, stdout: JSON.stringify({ answer: 'ok', references: [] }) };
  };
  const tl = taoTroLyPhapLy({ cauHinh: CH, chay });
  await Promise.all([tl.hoi('Câu 1?'), tl.hoi('Câu 2?'), tl.hoi('Câu 3?')]);
  assert.equal(toiDa, 1);
});

test('docNguon', async () => {
  const g = chayGia({ 'source fulltext': { code: 0, stdout: JSON.stringify({ source_id: 's1', title: 'TT 13', content: 'Điều 1. Phạm vi' }) } });
  const tl = taoTroLyPhapLy({ cauHinh: CH, chay: g.chay });
  assert.deepEqual(await tl.docNguon('s1'), { source_id: 's1', ten: 'TT 13', noi_dung: 'Điều 1. Phạm vi' });
  await assert.rejects(tl.docNguon('../x; rm'), (e) => e.status === 400);
});
