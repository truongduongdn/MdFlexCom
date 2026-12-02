// Sổ chi phí AI (JSONL theo ngày VN) và kiểm trần ngày/phiếu. Mô-đun thuần, không phụ thuộc server.
// Chạy song song có thể vượt trần một chút (chấp nhận theo đặc tả), nên không khoá tệp.
'use strict';
const fs = require('fs');
const path = require('path');

// Ngày theo giờ Việt Nam (UTC+7), không phụ thuộc múi giờ máy.
const ngayVN = (d) => new Date(d.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);

function docDong(tep) {
  let txt;
  try { txt = fs.readFileSync(tep, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } // lỗi khác (EBUSY, EPERM...) ném ra: không coi là 0 đồng
  const kq = [];
  for (const d of txt.split('\n')) {
    if (!d.trim()) continue;
    try { const o = JSON.parse(d); if (o && typeof o === 'object') kq.push(o); } catch { /* bỏ dòng hỏng */ }
  }
  return kq;
}

const so0 = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);

function taoSoChiPhi({ dir, coCau }) {
  const tepNang = (ngay) => path.join(dir, `${ngay}.nang-tran.json`);
  const docNang = (ngay) => {
    let txt;
    try { txt = fs.readFileSync(tepNang(ngay), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
    try {
      const a = JSON.parse(txt.replace(/^﻿/, ''));
      return Array.isArray(a) ? a : [];
    } catch { return []; }
  };
  return {
    ghi(dong) {
      const d = { ...dong, co_cau: coCau };
      fs.mkdirSync(dir, { recursive: true });
      fs.appendFileSync(path.join(dir, `${ngayVN(new Date(d.luc))}.jsonl`), JSON.stringify(d) + '\n');
    },
    tongNgay(ngay) {
      const t = { vnd: 0, usd: 0, so_lan: 0 };
      for (const d of docDong(path.join(dir, `${ngay}.jsonl`))) {
        if (d.co_cau !== coCau) continue;
        t.vnd += so0(d.vnd); t.usd += so0(d.usd); t.so_lan += 1;
      }
      return t;
    },
    tongPhieu(ma) {
      let tong = 0;
      let ds;
      try { ds = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')); } catch (e) { if (e.code === 'ENOENT') return 0; throw e; }
      for (const f of ds) {
        for (const d of docDong(path.join(dir, f))) {
          if (d.co_cau === coCau && d.phieu === ma) tong += so0(d.vnd);
        }
      }
      return tong;
    },
    nangTranNgay({ ngay, them_vnd, ly_do, ai, luc }) {
      const a = docNang(ngay);
      a.push({ them_vnd, ly_do, ai, luc, co_cau: coCau });
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(tepNang(ngay), JSON.stringify(a, null, 2));
    },
    themNgay(ngay) {
      return docNang(ngay).reduce((s, p) => (p && p.co_cau === coCau ? s + so0(p.them_vnd) : s), 0);
    },
  };
}

function kiemTran({ so, tran, tranPhieu, maPhieu, themPhieu, ngay }) {
  if (!tran) return null;
  const tranNgay = tran.ngay_vnd + so.themNgay(ngay);
  const daNgay = so.tongNgay(ngay).vnd;
  if (daNgay >= tranNgay) return { loai: 'ngay', da_tieu_vnd: daNgay, tran_vnd: tranNgay };
  if (maPhieu) {
    const tranP = tranPhieu + (themPhieu || 0);
    const daP = so.tongPhieu(maPhieu);
    if (daP >= tranP) return { loai: 'phieu', da_tieu_vnd: daP, tran_vnd: tranP };
  }
  return null;
}

module.exports = { ngayVN, taoSoChiPhi, kiemTran };
