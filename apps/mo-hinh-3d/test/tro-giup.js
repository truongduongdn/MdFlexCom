// Trợ giúp kiểm thử: chạy máy chủ mo-hinh-3d trên bản sao tạm (không có data/ thật, không có khoá API).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const http = require('http');
const { spawn } = require('child_process');

const APP = path.resolve(__dirname, '..');

const congTrong = () => new Promise((ok, no) => {
  const s = net.createServer();
  s.once('error', no);
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); });
});

// khoiDong({ coCau, tmp }) — tmp: chạy lại trên bản sao đã có (giữ data/)
// env: biến môi trường thêm (ví dụ khoá giả + ANTHROPIC_BASE_URL trỏ cổng đóng, để thử nhánh có khoá mà không gọi ra ngoài)
async function khoiDong({ coCau, tmp, env: envThem } = {}) {
  if (!tmp) {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mo-hinh-3d-test-'));
    fs.cpSync(APP, tmp, { recursive: true, filter: (s) => !['data', 'test'].includes(path.relative(APP, s).split(path.sep)[0]) });
  }
  const port = await congTrong();
  const env = { ...process.env, PORT: String(port) };
  for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL', 'PERPLEXITY_API_KEY', 'PERPLEXITY_API_URL', 'CO_CAU', 'NLM_GIA', 'NLM_GIA_LOG']) delete env[k];
  env.NOTEBOOKLM_CMD = path.join(__dirname, 'notebooklm-gia.js'); // không bao giờ gọi NotebookLM thật trong kiểm thử
  if (coCau) env.CO_CAU = coCau;
  Object.assign(env, envThem || {});
  const proc = spawn(process.execPath, ['server.js'], { cwd: tmp, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  proc.stdout.on('data', (d) => { log += d; });
  proc.stderr.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    if (proc.exitCode != null) throw new Error('Máy chủ không khởi động được:\n' + log);
    try { if ((await fetch(base + '/api/co-cau')).ok) break; } catch { /* chưa lên */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  async function goi(p, body, method) {
    const opt = body === undefined && !method ? {} : { method: method || 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) };
    const r = await fetch(base + p, opt);
    const t = await r.text();
    let json = null; try { json = JSON.parse(t); } catch { /* HTML */ }
    return { status: r.status, json, text: t };
  }
  const docPhieu = (ma) => JSON.parse(fs.readFileSync(path.join(tmp, 'data', 'phieu', ma + '.json'), 'utf8'));
  const ghiPhieu = (p) => fs.writeFileSync(path.join(tmp, 'data', 'phieu', p.ma + '.json'), JSON.stringify(p, null, 2));
  // dung({ giuTmp }) — giữ bản sao để khởi động lại với cơ cấu khác
  const dung = ({ giuTmp } = {}) => new Promise((ok) => {
    if (proc.exitCode != null) return ok();
    proc.once('exit', ok); proc.kill();
  }).then(() => { if (!giuTmp) fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
  return { base, tmp, goi, docPhieu, ghiPhieu, dung, log: () => log };
}

// Một lệnh giao việc mẫu
const giaoMau = (phong, them = {}) => ({
  muc_tieu: 'Phiếu kiểm thử', dau_vao: 'Không có', dau_ra: 'Báo cáo', tieu_chi: ['Đủ', 'Đúng hạn'],
  uu_tien: 'P2', cong: 'Không có', phong, tep: [], ...them
});

const KQ_MAC_DINH = {
  tom_tat: 'Đã làm xong bản nháp.', ket_qua: 'Kết quả thử nghiệm.',
  tieu_chi: [{ noi_dung: 'Đủ', dat: true, bang_chung: 'Có trong kết quả' }, { noi_dung: 'Đúng hạn', dat: true, bang_chung: 'Nộp trước hạn' }],
  viec_can_nguoi: [], cau_hoi: [], vuong: '',
};
// Cùng dạng nhưng chưa đạt: phiếu ở lại "Đang làm" để gọi AI lại được
const KQ_CHUA_DAT = { ...KQ_MAC_DINH, tieu_chi: KQ_MAC_DINH.tieu_chi.map((t) => ({ ...t, dat: false })) };
const GOI_Y_MAC_DINH = {
  mo_ta: 'Bối cảnh: thử nghiệm', dau_ra: 'Bản nháp báo cáo', ket_qua_can_co: ['Bản nháp'], tieu_chi: ['Đủ ý', 'Đúng hạn', 'Có số liệu'],
  uu_tien: 'P2', ly_do_uu_tien: 'Mặc định', cong: 'Không có', cau_hoi: ['Dùng cho ai?'],
};

// Máy chủ Claude giả trên 127.0.0.1: ghi lại mọi POST /v1/messages vào yeuCau, trả kết quả cố định.
async function claudeGia({ kq, usage } = {}) {
  const yeuCau = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (req.method !== 'POST' || req.url !== '/v1/messages') { res.writeHead(404); return res.end('{}'); }
      let body = {}; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* bỏ */ }
      yeuCau.push({ headers: req.headers, body });
      const schema = body.output_config && body.output_config.format && body.output_config.format.schema;
      const laGoiY = schema && Array.isArray(schema.required) && schema.required.includes('mo_ta');
      const noiDung = laGoiY ? GOI_Y_MAC_DINH : (kq || KQ_MAC_DINH);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(noiDung) }], usage: usage || { input_tokens: 1000, output_tokens: 500 } }));
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}`;
  const dong = () => new Promise((ok) => { server.close(() => ok()); server.closeAllConnections(); });
  return { url, yeuCau, dong };
}

module.exports = { khoiDong, giaoMau, claudeGia, KQ_CHUA_DAT };
