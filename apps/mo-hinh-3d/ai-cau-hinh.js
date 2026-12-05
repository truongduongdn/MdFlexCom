// Cấu hình AI theo mức (config/ai.json): đọc, kiểm, chọn mức, tính chi phí. Mô-đun thuần, không phụ thuộc server.
'use strict';
const fs = require('fs');
const path = require('path');

// USD / 1 triệu token: [vào, ra, đọc đệm]. Ghi đệm = 1,25 × giá vào.
const GIA = {
  'claude-opus-5-5': [4, 20, 0.20],
  'claude-sonnet-5-5': [2, 10, 0.10],
  'claude-haiku-5-5': [0.1, 0.5, 0.01],
  'claude-fable-5-2': [8, 40, 0.20],
};

const laObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const laSo0 = (v) => typeof v === 'number' && isFinite(v) && v >= 0;

function kiem(c) {
  if (!laObj(c)) return 'ai.json phải là một đối tượng JSON.';
  if (!laObj(c.muc) || !Object.keys(c.muc).length) return 'ai.json: thiếu hoặc rỗng trường "muc".';
  for (const [k, m] of Object.entries(c.muc)) {
    if (!laObj(m)) return `ai.json: muc.${k} phải là đối tượng.`;
    if (typeof m.model !== 'string' || !m.model) return `ai.json: muc.${k} thiếu "model".`;
    if (typeof m.effort !== 'string' || !m.effort) return `ai.json: muc.${k} thiếu "effort".`;
  }
  if (!Array.isArray(c.thu_tu) || !c.thu_tu.length) return 'ai.json: "thu_tu" phải là mảng không rỗng.';
  if (c.thu_tu.some((k) => !Object.prototype.hasOwnProperty.call(c.muc, k))) return 'ai.json: "thu_tu" có phần tử không thuộc "muc".';
  for (const t of ['mac_dinh', 'goi_y_giao_viec']) {
    if (typeof c[t] !== 'string' || !Object.prototype.hasOwnProperty.call(c.muc, c[t])) return `ai.json: "${t}" phải thuộc "muc".`;
  }
  if (typeof c.ty_gia_vnd !== 'number' || !(c.ty_gia_vnd > 0)) return 'ai.json: "ty_gia_vnd" phải là số lớn hơn 0.';
  if (c.tran !== undefined) {
    if (!laObj(c.tran) || !laSo0(c.tran.ngay_vnd) || !laSo0(c.tran.phieu_vnd)) return 'ai.json: "tran" cần "ngay_vnd" và "phieu_vnd" là số không âm.';
    // Có trần mà model không có giá thì chi phí tính 0 và trần không bao giờ chạm: từ chối cả cấu hình.
    for (const [k, m] of Object.entries(c.muc)) {
      if (!Object.prototype.hasOwnProperty.call(GIA, m.model)) return `ai.json: mức ${k} dùng model ${m.model} chưa có trong bảng giá, không tính được chi phí để áp trần.`;
    }
  }
  for (const t of ['theo_phong', 'theo_vi_tri']) {
    if (c[t] === undefined) continue;
    if (!laObj(c[t])) return `ai.json: "${t}" phải là đối tượng.`;
    for (const [k, v] of Object.entries(c[t])) {
      if (typeof v !== 'string' || !Object.prototype.hasOwnProperty.call(c.muc, v)) return `ai.json: ${t}.${k} trỏ tới mức không có trong "muc".`;
    }
  }
  return null;
}

function docCauHinhAi(dir) {
  let txt;
  try { txt = fs.readFileSync(path.join(dir, 'ai.json'), 'utf8'); } catch (e) {
    if (e && e.code === 'ENOENT') return { cauHinh: null, loi: null };
    return { cauHinh: null, loi: 'Không đọc được ai.json: ' + (e && e.message ? e.message : e) };
  }
  let c;
  try { c = JSON.parse(txt.replace(/^\uFEFF/, '')); } catch (e) { return { cauHinh: null, loi: 'ai.json không phải JSON hợp lệ: ' + e.message }; }
  const loi = kiem(c);
  return loi ? { cauHinh: null, loi } : { cauHinh: c, loi: null };
}

const co = (o, k) => laObj(o) && typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const ketQua = (c, ma) => ({ muc: ma, model: c.muc[ma].model, effort: c.muc[ma].effort });

function chonMuc(c, { mucPhieu, maNhan, phong, soLanTraLai } = {}) {
  if (mucPhieu !== undefined && mucPhieu !== null && mucPhieu !== '' && !co(c.muc, mucPhieu)) {
    console.warn(`Claude: mức "${mucPhieu}" của phiếu không có trong ai.json (muc), dùng mức theo vị trí/phòng/mặc định.`);
  }
  let ma = co(c.muc, mucPhieu) ? mucPhieu
    : co(c.theo_vi_tri, maNhan) ? c.theo_vi_tri[maNhan]
    : co(c.theo_phong, phong) ? c.theo_phong[phong]
    : c.mac_dinh;
  if (soLanTraLai > 0) {
    const i = c.thu_tu.indexOf(ma);
    if (i >= 0 && i < c.thu_tu.length - 1) ma = c.thu_tu[i + 1];
  }
  return ketQua(c, ma);
}

const mucGoiY = (c) => ketQua(c, c.goi_y_giao_viec);
const danhSachMuc = (c) => c.thu_tu.map((ma) => ({ ma, ten: c.muc[ma].ten || ma, model: c.muc[ma].model, effort: c.muc[ma].effort }));
const coDuPhong = (model) => !String(model || '').startsWith('claude-haiku-');

function tinhUsd(model, usage) {
  const g = GIA[model];
  if (!g) return 0;
  const u = usage || {};
  const n = (k) => (typeof u[k] === 'number' ? u[k] : 0);
  const usd = (n('input_tokens') * g[0] + n('output_tokens') * g[1]
    + n('cache_creation_input_tokens') * g[0] * 1.25 + n('cache_read_input_tokens') * g[2]) / 1e6;
  return Math.round(usd * 1e6) / 1e6;
}

module.exports = { docCauHinhAi, chonMuc, mucGoiY, danhSachMuc, coDuPhong, GIA, tinhUsd };
