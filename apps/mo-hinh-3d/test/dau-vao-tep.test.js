'use strict';
// Soạn Đầu vào từ tệp tải lên (đường lui khi trang luật chặn máy đọc) — thiet-ke/dau-vao-tu-duong-dan.md
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const { khoiDong, claudeGia } = require('./tro-giup');

const KQ = { tieu_de: 'Thông tư thử', dau_vao: '- Hồ sơ gồm A (Điều 5)', cau_hoi: [] };
// Tệp .docx tối giản: zip một mục word/document.xml (nén deflate)
function taoDocx(chu) {
  const ten = Buffer.from('word/document.xml');
  const goc = Buffer.from(`<w:document><w:body><w:p><w:r><w:t>${chu}</w:t></w:r></w:p></w:body></w:document>`);
  const nen = zlib.deflateRawSync(goc);
  const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(nen.length, 18); lh.writeUInt32LE(goc.length, 22); lh.writeUInt16LE(ten.length, 26);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10); cd.writeUInt32LE(nen.length, 20); cd.writeUInt32LE(goc.length, 24); cd.writeUInt16LE(ten.length, 28); cd.writeUInt32LE(0, 42);
  const cdOff = lh.length + ten.length + nen.length;
  const eo = Buffer.alloc(22); eo.writeUInt32LE(0x06054b50, 0); eo.writeUInt16LE(1, 8); eo.writeUInt16LE(1, 10); eo.writeUInt32LE(cd.length + ten.length, 12); eo.writeUInt32LE(cdOff, 16);
  return Buffer.concat([lh, ten, nen, cd, ten, eo]);
}
async function dung(t) {
  const g = await claudeGia({ kq: KQ }); t.after(() => g.dong());
  const s = await khoiDong({ coCau: 'vien-gut', env: { ANTHROPIC_API_KEY: 'sk-ant-thu-nghiem', ANTHROPIC_BASE_URL: g.url } }); t.after(() => s.dung());
  const goi = (ten, buf, them) => s.goi('/api/dau-vao/tu-duong-dan', { tep: { ten, du_lieu: buf.toString('base64') }, muc_tieu: 'Mở chi nhánh', dau_ra: 'Hồ sơ', tieu_chi: [], muc_du_lieu: 'Vàng', ...them });
  return { g, s, goi };
}

test('tep PDF: gui khoi document, nguon la ten tep', async (t) => {
  const { g, goi } = await dung(t);
  const r = await goi('Thong tu 13.pdf', Buffer.from('%PDF-1.4 thử %%EOF'));
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.nguon.loai, 'pdf');
  assert.equal(r.json.nguon.tep, 'Thong tu 13.pdf');
  assert.equal(r.json.nguon.url, '');
  const khoi = g.yeuCau[0].body.messages[0].content.find((c) => c.type === 'document');
  assert.equal(khoi.source.media_type, 'application/pdf');
});

test('tep Word: boc chu roi boc trong tai_lieu', async (t) => {
  const { g, goi } = await dung(t);
  const r = await goi('cong-van.docx', taoDocx('Điều 7. Nhân sự tối thiểu'));
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.nguon.loai, 'van_ban');
  const text = g.yeuCau[0].body.messages[0].content.find((c) => c.type === 'text').text;
  assert.match(text, /<tai_lieu[^>]*>[\s\S]*Điều 7\. Nhân sự tối thiểu[\s\S]*<\/tai_lieu>/);
});

test('tep van ban .txt', async (t) => {
  const { goi } = await dung(t);
  const r = await goi('ghi-chu.txt', Buffer.from('Yêu cầu: có giấy phép'));
  assert.equal(r.status, 200, r.text);
});

test('loai tep khong ho tro va tep rong', async (t) => {
  const { g, goi } = await dung(t);
  const r = await goi('anh.png', Buffer.from('png'));
  assert.equal(r.status, 422);
  assert.match(r.json.error, /PDF, Word/);
  const w = await goi('rong.docx', Buffer.from('không phải zip'));
  assert.equal(w.status, 422);
  assert.equal(g.yeuCau.length, 0);
});

test('tep qua 10 MB', async (t) => {
  const { g, goi } = await dung(t);
  const r = await goi('lon.pdf', Buffer.alloc(10 * 1024 * 1024 + 1, 37));
  assert.equal(r.status, 422);
  assert.match(r.json.error, /10 MB/);
  assert.equal(g.yeuCau.length, 0);
});

test('tep du lieu Do: khong goi Claude', async (t) => {
  const { g, goi } = await dung(t);
  const r = await goi('a.pdf', Buffer.from('%PDF-1.4'), { muc_du_lieu: 'Đỏ' });
  assert.equal(r.status, 403);
  assert.equal(g.yeuCau.length, 0);
});

test('trang co nut Tai tep len', async (t) => {
  const { s } = await dung(t);
  const js = (await s.goi('/dau-vao-duong-dan.js')).text;
  for (const x of ['Tải tệp lên', "type: 'file'", '.pdf,.docx,.txt,.md,.csv', 'tep:']) assert.ok(js.includes(x), 'script thiếu ' + x);
});
