'use strict';
// Tải tài liệu từ đường dẫn CEO dán để Claude soạn Đầu vào (thiet-ke/dau-vao-tu-duong-dan.md).
// Node thuần. Chặn địa chỉ nội bộ, đổi link Google sang dạng tải về, bóc chữ HTML, PDF giữ nguyên (base64).
const dns = require('dns');
const net = require('net');

const TOI_DA_BYTE = 15 * 1024 * 1024;
const TOI_DA_CHU = 150000;
const TOI_DA_CHUYEN = 5;
const CHO_MS = 30000;
const DUONG_LUI = 'Hãy tải tệp về máy rồi đính kèm ở trang Giao việc, hoặc dán nội dung cần dùng vào ô Đầu vào.';

const loi = (ma, message) => Object.assign(new Error(message), { ma });

// ---------- Địa chỉ nội bộ ----------
function v4NoiBo(ip) {
  const o = ip.split('.').map(Number);
  if (o.length !== 4 || o.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return true; // không đọc được: coi như nội bộ
  const [a, b] = o;
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}
function laDiaChiNoiBo(ip) {
  ip = String(ip || '').replace(/^\[|\]$/g, '').toLowerCase();
  if (net.isIPv4(ip)) return v4NoiBo(ip);
  if (!net.isIPv6(ip)) return true;
  if (ip === '::1' || ip === '::') return true;
  const m4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (m4) return v4NoiBo(m4[1]);
  const mh = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ip);
  if (mh) { const h = parseInt(mh[1], 16), l = parseInt(mh[2], 16); return v4NoiBo([h >> 8, h & 255, l >> 8, l & 255].join('.')); }
  // Dạng bọc IPv4 cũ (::a.b.c.d, ::ffff:0:…), NAT64 64:ff9b::/96, 6to4 2002::/16, site-local fec0::/10: chặn hẳn
  if (ip.startsWith('::') || /^::ffff:0:/.test(ip) || ip.startsWith('64:ff9b:') || ip.startsWith('2002:')) return true;
  return /^f[cd]/.test(ip) || /^fe[89a-f]/.test(ip);
}
async function kiemMayChu(u, choPhepNoiBo) {
  if (choPhepNoiBo) return;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  let ds;
  if (net.isIP(host)) ds = [host];
  else {
    try { ds = (await dns.promises.lookup(host, { all: true })).map((x) => x.address); }
    catch { throw loi('tai_loi', `Không tìm thấy máy chủ "${host}". Kiểm tra lại đường dẫn.`); }
  }
  if (!ds.length || ds.some(laDiaChiNoiBo)) throw loi('noi_bo', 'Đường dẫn trỏ vào máy hoặc mạng nội bộ, hệ thống không đọc. Chỉ dùng đường dẫn công khai trên Internet.');
}

// ---------- Google ----------
function doiLinkGoogle(url) {
  let m = /^https:\/\/docs\.google\.com\/document\/d\/([\w-]+)/.exec(url);
  if (m) return `https://docs.google.com/document/d/${m[1]}/export?format=txt`;
  m = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/.exec(url);
  if (m) return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv`;
  m = /^https:\/\/docs\.google\.com\/presentation\/d\/([\w-]+)/.exec(url);
  if (m) return `https://docs.google.com/presentation/d/${m[1]}/export?format=txt`;
  m = /^https:\/\/drive\.google\.com\/file\/d\/([\w-]+)/.exec(url) || /^https:\/\/drive\.google\.com\/open\?id=([\w-]+)/.exec(url);
  if (m) return `https://drive.google.com/uc?export=download&id=${m[1]}`;
  return url;
}
const laLinkGoogle = (url) => /^https:\/\/(docs|drive)\.google\.com\//.test(url);
const laTrangDangNhapGoogle = (html) => /accounts\.google\.com|ServiceLogin|signin\/identifier/i.test(String(html).slice(0, 200000));
const CHUA_CHIA_SE = 'Tệp Google chưa chia sẻ ở chế độ "ai có link đều xem được". Mở tệp trên Google, bấm Chia sẻ → Bất kỳ ai có đường liên kết → Người xem, rồi thử lại.';

// ---------- HTML ra chữ ----------
const TEN = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', bull: '•', middot: '·', deg: '°', copy: '©', reg: '®' };
for (const [k, v] of Object.entries({ a: 'àáâãäå', e: 'èéêë', i: 'ìíîï', o: 'òóôõö', u: 'ùúûü', y: 'ýÿ' })) {
  const ten = k === 'y' ? ['acute', 'uml'] : k === 'a' ? ['grave', 'acute', 'circ', 'tilde', 'uml', 'ring'] : k === 'o' ? ['grave', 'acute', 'circ', 'tilde', 'uml'] : ['grave', 'acute', 'circ', 'uml'];
  ten.forEach((t, i) => { TEN[k + t] = v[i]; TEN[k.toUpperCase() + t] = v[i].toUpperCase(); });
}
const giaiMa = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(n); } catch { return m; } }
  return Object.prototype.hasOwnProperty.call(TEN, e) ? TEN[e] : m;
});
function htmlRaChu(html) {
  let s = String(html || '');
  const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(s);
  const tieuDe = t ? giaiMa(t[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim() : '';
  s = s.replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|head|template)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(p|div|li|tr|h[1-6]|table|ul|ol|section|article|blockquote|pre)\b[^>]*>/gi, '\n')
    .replace(/<\/t[dh]\s*>/gi, ' \t ')
    .replace(/<[^>]+>/g, '');
  s = giaiMa(s).replace(/ /g, ' ').replace(/[ \t\f\v\r]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { tieu_de: tieuDe, chu: s };
}

// ---------- Tải ----------
function giaiMaChu(buf, contentType) {
  let cs = (/charset=([\w-]+)/i.exec(contentType || '') || [])[1];
  if (!cs) cs = (/<meta[^>]+charset=["']?([\w-]+)/i.exec(buf.subarray(0, 4096).toString('latin1')) || [])[1];
  try { return new TextDecoder(cs || 'utf-8').decode(buf); } catch { return new TextDecoder('utf-8').decode(buf); }
}
async function docThan(r) {
  const len = Number(r.headers.get('content-length'));
  if (len > TOI_DA_BYTE) throw loi('qua_lon', `Tài liệu lớn hơn 15 MB, hệ thống không đọc. ${DUONG_LUI}`);
  const reader = r.body.getReader(); const phan = []; let tong = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    tong += value.length;
    if (tong > TOI_DA_BYTE) { try { await reader.cancel(); } catch { /* bỏ */ } throw loi('qua_lon', `Tài liệu lớn hơn 15 MB, hệ thống không đọc. ${DUONG_LUI}`); }
    phan.push(value);
  }
  return Buffer.concat(phan.map((x) => Buffer.from(x)));
}
const tenTuUrl = (u) => { try { const p = decodeURIComponent(new URL(u).pathname.split('/').filter(Boolean).pop() || ''); return p || new URL(u).hostname; } catch { return u; } };

// taiDuongDan(url, { choPhepNoiBo }) → { url, url_tai, loai: 'pdf'|'van_ban', tieu_de, noi_dung?, du_lieu_b64?, bi_cat }
async function taiDuongDan(url, { choPhepNoiBo = false } = {}) {
  const goc = String(url || '').trim();
  let u;
  try { u = new URL(goc); } catch { throw loi('url', 'Đường dẫn không hợp lệ. Dán đầy đủ, bắt đầu bằng http:// hoặc https://'); }
  if (!['http:', 'https:'].includes(u.protocol)) throw loi('url', 'Chỉ đọc được đường dẫn http:// hoặc https://');
  const google = laLinkGoogle(u.href);
  let hienTai = new URL(doiLinkGoogle(u.href));
  let r;
  for (let lan = 0; ; lan++) {
    await kiemMayChu(hienTai, choPhepNoiBo);
    try {
      r = await fetch(hienTai, { redirect: 'manual', signal: AbortSignal.timeout(CHO_MS), headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36', 'accept-language': 'vi,en;q=0.8', accept: 'text/html,application/pdf,text/plain,*/*;q=0.5' } });
    } catch (e) {
      throw loi('tai_loi', (e.name === 'TimeoutError' ? 'Trang không trả lời trong 30 giây. ' : 'Không tải được trang (' + (e.cause && e.cause.code || e.message) + '). ') + DUONG_LUI);
    }
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      if (lan >= TOI_DA_CHUYEN) throw loi('tai_loi', 'Trang chuyển hướng quá nhiều lần. ' + DUONG_LUI);
      const tiep = new URL(r.headers.get('location'), hienTai);
      if (!['http:', 'https:'].includes(tiep.protocol)) throw loi('url', 'Trang chuyển sang đường dẫn không phải http/https.');
      if (google && tiep.hostname === 'accounts.google.com') throw loi('chua_chia_se', CHUA_CHIA_SE);
      hienTai = tiep; continue;
    }
    break;
  }
  if (r.status === 401 || r.status === 403 || r.status === 429 || r.status === 451) {
    if (google) throw loi('chua_chia_se', CHUA_CHIA_SE);
    throw loi('chan', `Trang từ chối cho máy đọc tự động (mã ${r.status}). ${DUONG_LUI}`);
  }
  if (!r.ok) throw loi('tai_loi', `Trang trả lỗi ${r.status}. Kiểm tra lại đường dẫn. ${DUONG_LUI}`);
  const ct = (r.headers.get('content-type') || '').toLowerCase();
  const buf = await docThan(r);
  const laPdf = ct.includes('application/pdf') || buf.subarray(0, 5).toString('latin1') === '%PDF-';
  const coBan = { url: goc, url_tai: hienTai.href };
  if (laPdf) {
    const cd = r.headers.get('content-disposition') || '';
    const ten = (/filename\*?=(?:UTF-8'')?"?([^";]+)/i.exec(cd) || [])[1];
    return { ...coBan, loai: 'pdf', tieu_de: ten ? decodeURIComponent(ten) : tenTuUrl(goc), du_lieu_b64: buf.toString('base64'), bi_cat: false };
  }
  let tieuDe = '', chu;
  if (ct.includes('html') || ct.includes('xml') || (!ct && /^\s*</.test(buf.subarray(0, 200).toString('latin1')))) {
    const html = giaiMaChu(buf, ct);
    if (google && laTrangDangNhapGoogle(html)) throw loi('chua_chia_se', CHUA_CHIA_SE);
    ({ tieu_de: tieuDe, chu } = htmlRaChu(html));
  } else if (ct.startsWith('text/') || ct.includes('csv') || ct.includes('json')) {
    chu = giaiMaChu(buf, ct).trim();
  } else {
    throw loi('khong_ho_tro', `Loại tài liệu "${ct || 'không rõ'}" chưa đọc được. Hệ thống đọc trang web, PDF, văn bản và Google Docs/Sheets. ${DUONG_LUI}`);
  }
  if (!chu) throw loi('tai_loi', 'Trang không có chữ để đọc (có thể nội dung tạo bằng JavaScript). ' + DUONG_LUI);
  const biCat = chu.length > TOI_DA_CHU;
  return { ...coBan, loai: 'van_ban', tieu_de: tieuDe || tenTuUrl(goc), noi_dung: biCat ? chu.slice(0, TOI_DA_CHU) : chu, bi_cat: biCat };
}

module.exports = { taiDuongDan, doiLinkGoogle, htmlRaChu, laDiaChiNoiBo, laTrangDangNhapGoogle, TOI_DA_CHU };
