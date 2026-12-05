// Tra cứu pháp lý qua NotebookLM (thiet-ke/tra-cuu-phap-ly-notebooklm.md).
// Gọi CLI `notebooklm` (notebooklm-py) bằng execFile, không qua shell; câu hỏi đi qua stdin.
// Mô-đun thuần: hàm chạy lệnh tiêm được để kiểm thử, không phụ thuộc server.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile, spawn } = require('child_process');

// ---------- Chặn dữ liệu cá nhân trước khi gửi ra ngoài ----------
// Số hiệu văn bản (13/2025/TT-BYT, Điều 12) phải lọt; chỉ bắt dãy số/định danh của người.
const MAU_NHAY_CAM = [
  { ly_do: 'Có dãy số giống CCCD/CMND', re: /(?<![\d/.-])(\d{12}|\d{9})(?![\d/.-])/ },
  { ly_do: 'Có số điện thoại', re: /(?<![\d/])(?:\+?84|0)(?:[\s.-]?\d){9}(?!\d)/ },
  { ly_do: 'Có địa chỉ email', re: /[\w.+-]+@[\w-]+\.[\w.-]+/ },
  { ly_do: 'Có mã bệnh án / mã bệnh nhân', re: /(?:mã\s*(?:bệnh\s*án|bệnh\s*nhân|BN|BA|hồ\s*sơ)|\bBA\d|\bBN\s*:?\s*\d)\s*[:#]?\s*[A-Za-z]*\d/iu },
  { ly_do: 'Có mã thẻ BHYT', re: /\b[A-Z]{2}\d{13}\b/ },
];
function kiemNhayCam(text) {
  const s = String(text || '').normalize('NFC');
  return MAU_NHAY_CAM.filter((m) => m.re.test(s)).map((m) => m.ly_do);
}

// ---------- Cấu hình: <cơ cấu>/phap-ly.json ----------
function docCauHinhPhapLy(dir) {
  const tep = path.join(dir, 'phap-ly.json');
  let raw;
  try { raw = fs.readFileSync(tep, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { cauHinh: null, loi: null }; return { cauHinh: null, loi: 'Không đọc được phap-ly.json: ' + e.message }; }
  let j; try { j = JSON.parse(raw); } catch (e) { return { cauHinh: null, loi: 'phap-ly.json không phải JSON hợp lệ: ' + e.message }; }
  const chu = (v) => (typeof v === 'string' ? v.trim() : '');
  const c = { ten_so: chu(j.ten_so), notebook_id: chu(j.notebook_id), profile: chu(j.profile) };
  if (!c.ten_so || !c.notebook_id) return { cauHinh: null, loi: 'phap-ly.json thiếu "ten_so" hoặc "notebook_id".' };
  if (!/^[A-Za-z0-9-]+$/.test(c.notebook_id)) return { cauHinh: null, loi: 'notebook_id không hợp lệ.' };
  if (!/^[a-z0-9-]+$/.test(c.profile) || c.profile === 'default') return { cauHinh: null, loi: 'phap-ly.json phải có "profile" riêng cho tài khoản thư viện (chữ thường, không phải "default").' };
  return { cauHinh: c, loi: null };
}

// ---------- Chạy CLI ----------
// NOTEBOOKLM_CMD: đường dẫn lệnh (mặc định "notebooklm"); tệp .js thì chạy bằng node (kiểm thử).
function taoChay(cmd, { thoiGian = 180000 } = {}) {
  const laJs = /\.js$/i.test(cmd);
  return (args, stdin) => new Promise((ok, no) => {
    const file = laJs ? process.execPath : cmd;
    const a = laJs ? [cmd, ...args] : args;
    const env = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', NO_COLOR: '1' };
    const p = execFile(file, a, { env, timeout: thoiGian, maxBuffer: 32 * 1024 * 1024, windowsHide: true, encoding: 'utf8' }, (err, stdout, stderr) => {
      if (err && (err.code === 'ENOENT' || err.killed)) return no(err);
      ok({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout: stdout || '', stderr: stderr || '' });
    });
    if (stdin != null) p.stdin.end(stdin, 'utf8'); else p.stdin.end();
  });
}

const loi = (status, message) => Object.assign(new Error(message), { status });
const docJson = (s) => { try { return JSON.parse(String(s).trim()); } catch { const i = String(s).lastIndexOf('\n{'); try { return i >= 0 ? JSON.parse(String(s).slice(i + 1)) : null; } catch { return null; } } };
const laLoiPhien = (t) => /auth|authenticat|sign.?in|cookie|đăng nhập|re-authenticate/i.test(String(t || ''));
const CAU_DANG_NHAP = 'Phiên đăng nhập Google của thư viện đã hết. Vào Hồ sơ của tôi → Thư viện pháp lý → Đăng nhập lại.';

function taoTroLyPhapLy({ cauHinh, chay, cmd = 'notebooklm' }) {
  const run = chay || taoChay(cmd);
  const goc = ['-p', cauHinh.profile];
  let demTT = null; // { luc, kq }
  let demNguon = null; // { luc, map }
  let hang = Promise.resolve();

  async function trangThai({ moi } = {}) {
    if (!moi && demTT && Date.now() - demTT.luc < 30000) return demTT.kq;
    let kq;
    try {
      const r = await run([...goc, 'auth', 'check', '--test', '--json']);
      const j = docJson(r.stdout) || {};
      if (r.code === 0 && j.status === 'ok') kq = { ket_noi: 'ok', tai_khoan: (j.account && j.account.email) || 'Không có', loi: null };
      else {
        const t = (j.details && j.details.error) || j.message || r.stderr || r.stdout;
        kq = { ket_noi: laLoiPhien(t) || j.status === 'error' ? 'het_phien' : 'loi', tai_khoan: 'Không có', loi: String(t || 'Không rõ').slice(0, 300) };
      }
    } catch (e) {
      kq = e.code === 'ENOENT' ? { ket_noi: 'chua_cai', tai_khoan: 'Không có', loi: 'Máy này chưa cài notebooklm-py (lệnh notebooklm).' } : { ket_noi: 'loi', tai_khoan: 'Không có', loi: e.message };
    }
    demTT = { luc: Date.now(), kq };
    return kq;
  }

  async function tenNguon() {
    if (demNguon && Date.now() - demNguon.luc < 600000) return demNguon.map;
    const map = {};
    try {
      const r = await run([...goc, 'source', 'list', '-n', cauHinh.notebook_id, '--json']);
      const j = docJson(r.stdout);
      const ds = Array.isArray(j) ? j : (j && j.sources) || [];
      for (const s of ds) if (s && s.id) map[s.id] = String(s.title || '').trim() || 'Không có';
      if (r.code === 0) demNguon = { luc: Date.now(), map };
    } catch { /* thiếu tên nguồn không làm hỏng câu trả lời */ }
    return map;
  }

  function loiCli(r, j) {
    const t = (j && j.message) || r.stderr || r.stdout;
    if (laLoiPhien((j && j.code) || '') || laLoiPhien(t)) { demTT = null; return loi(503, CAU_DANG_NHAP); }
    return loi(502, 'NotebookLM báo lỗi: ' + String(t || 'không rõ').slice(0, 300));
  }

  async function hoiNgay(cauHoi) {
    let r;
    try { r = await run([...goc, 'ask', '-n', cauHinh.notebook_id, '--new', '--json', '--prompt-file', '-'], cauHoi); }
    catch (e) { throw e.code === 'ENOENT' ? loi(503, 'Máy này chưa cài notebooklm-py (lệnh notebooklm).') : loi(504, 'NotebookLM không trả lời kịp (quá 3 phút).'); }
    const j = docJson(r.stdout);
    if (r.code !== 0 || !j || j.error) throw loiCli(r, j);
    const ten = await tenNguon();
    const trich_dan = (Array.isArray(j.references) ? j.references : []).map((x, i) => ({
      so: Number.isInteger(x.citation_number) ? x.citation_number : i + 1,
      source_id: String(x.source_id || ''),
      ten_nguon: ten[x.source_id] || 'Không có',
      nguyen_van: typeof x.cited_text === 'string' && x.cited_text.trim() ? x.cited_text.trim() : 'Không có',
    }));
    return { tra_loi: String(j.answer || '').trim() || 'Không có', trich_dan };
  }

  function hoi(cauHoiTho) {
    const cauHoi = String(cauHoiTho || '').normalize('NFC').trim();
    if (!cauHoi) return Promise.reject(loi(400, 'Chưa nhập câu hỏi.'));
    if (cauHoi.length > 4000) return Promise.reject(loi(400, 'Câu hỏi quá dài (tối đa 4.000 ký tự).'));
    const nc = kiemNhayCam(cauHoi);
    if (nc.length) return Promise.reject(loi(422, 'Không gửi câu hỏi này lên NotebookLM: ' + nc.join('; ') + '. Bỏ thông tin của người bệnh rồi hỏi lại.'));
    const viec = hang.then(() => hoiNgay(cauHoi));
    hang = viec.catch(() => {});
    return viec;
  }

  async function docNguon(id) {
    if (!/^[A-Za-z0-9-]{1,80}$/.test(String(id || ''))) throw loi(400, 'Mã nguồn không hợp lệ.');
    let r;
    try { r = await run([...goc, 'source', 'fulltext', id, '-n', cauHinh.notebook_id, '--json']); }
    catch (e) { throw e.code === 'ENOENT' ? loi(503, 'Máy này chưa cài notebooklm-py (lệnh notebooklm).') : loi(504, 'NotebookLM không trả lời kịp.'); }
    const j = docJson(r.stdout);
    if (r.code !== 0 || !j || j.error) throw loiCli(r, j);
    return { source_id: String(j.source_id || id), ten: String(j.title || '').trim() || 'Không có', noi_dung: String(j.content || '').slice(0, 200000) || 'Không có' };
  }

  // Mở cửa sổ đăng nhập master token cho tài khoản thư viện; người dùng tự đăng nhập. Không chờ.
  function dangNhapLai(email) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ''))) throw loi(400, 'Email tài khoản thư viện không hợp lệ.');
    if (chay) { run([...goc, 'login', '--master-token', '--account', email]); demTT = null; return; }
    const laJs = /\.js$/i.test(cmd);
    const p = spawn(laJs ? process.execPath : cmd, [...(laJs ? [cmd] : []), ...goc, 'login', '--master-token', '--account', email, '--browser', 'msedge'],
      { env: { ...process.env, PYTHONUTF8: '1' }, cwd: os.homedir(), detached: true, stdio: 'ignore', windowsHide: false });
    p.on('error', () => {});
    p.unref();
    demTT = null;
  }

  return { trangThai, hoi, docNguon, dangNhapLai };
}

module.exports = { kiemNhayCam, docCauHinhPhapLy, taoChay, taoTroLyPhapLy };
