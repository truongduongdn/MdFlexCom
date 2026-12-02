// Quy định 3 tầng (config/quy-dinh/*.md): đọc, chọn bản hiệu lực, nạp khối cho AI, tóm tắt cho bảng CEO. Mô-đun thuần, không phụ thuộc server.
'use strict';
const fs = require('fs');
const path = require('path');

const TRANG_THAI = ['Nháp', 'Hiệu lực', 'Hết hiệu lực'];
const MUC_DL = ['xanh', 'vàng', 'đỏ'];
const TOI_DA = 30000;
const CAU_DAU = 'Khi mâu thuẫn, tầng trên thắng: Hiến chương > Quy chế phòng > Thẻ vị trí > chỉ dẫn trong phiếu.';

function phanTich(raw) {
  const s = String(raw).normalize('NFC').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const dong = s.split('\n');
  if (dong[0].trim() !== '---') return null;
  let het = -1;
  for (let i = 1; i < dong.length; i++) if (dong[i].trim() === '---') { het = i; break; }
  if (het < 0) return null;
  const kv = {};
  for (let i = 1; i < het; i++) {
    const m = /^\s*([^:#\s][^:]*?)\s*:\s*(.*?)\s*$/.exec(dong[i]);
    if (m) kv[m[1]] = m[2].replace(/^(['"])(.*)$/, '$2').trim();
  }
  return { kv, noi_dung: dong.slice(het + 1).join('\n').trim() };
}

function docQuyDinh(dir) {
  const ds = [];
  const loi = [];
  let tens;
  try { tens = fs.readdirSync(dir).filter((t) => t.toLowerCase().endsWith('.md')).sort(); } catch { return { ds, loi }; }
  for (const tep of tens) {
    let raw;
    try { raw = fs.readFileSync(path.join(dir, tep), 'utf8'); } catch (e) { loi.push({ tep, loi: 'Không đọc được tệp: ' + e.message }); continue; }
    const p = phanTich(raw);
    if (!p) { loi.push({ tep, loi: 'Thiếu khối khai báo giữa hai dòng "---" ở đầu tệp.' }); continue; }
    const { kv } = p;
    const thieu = ['ma', 'phien_ban', 'ap_dung', 'trang_thai'].filter((k) => !kv[k]);
    if (thieu.length) { loi.push({ tep, loi: 'Thiếu trường: ' + thieu.join(', ') + '.' }); continue; }
    if (!TRANG_THAI.includes(kv.trang_thai)) { loi.push({ tep, loi: `trang_thai "${kv.trang_thai}" không hợp lệ (Nháp, Hiệu lực hoặc Hết hiệu lực).` }); continue; }
    if (kv.muc_du_lieu && !MUC_DL.includes(kv.muc_du_lieu.toLowerCase())) {
      loi.push({ tep, loi: `muc_du_lieu "${kv.muc_du_lieu}" không hợp lệ (để trống, Xanh, Vàng hoặc Đỏ). Bỏ qua tệp để không lộ nội dung.` });
      continue;
    }
    let tran = null;
    const tv = kv.tran_phieu_vnd;
    if (tv) {
      if (!/^(\d+|\d{1,3}([.,\s]\d{3})+)$/.test(tv)) {
        loi.push({ tep, loi: `tran_phieu_vnd "${tv}" sai dạng: chỉ nhận số nguyên không âm, có thể ngăn nghìn bằng dấu chấm, phẩy hoặc cách (ví dụ 80000 hoặc 80.000).` });
        continue;
      }
      tran = Number(tv.replace(/\D/g, ''));
    }
    const h1 = /^# +(.+?)\s*$/m.exec(p.noi_dung);
    ds.push({
      tep, ma: kv.ma, phien_ban: kv.phien_ban, ap_dung: kv.ap_dung, trang_thai: kv.trang_thai,
      nguoi_duyet: kv.nguoi_duyet || '', ngay_hieu_luc: kv.ngay_hieu_luc || '', muc_du_lieu: kv.muc_du_lieu || '',
      tran_phieu_vnd: tran,
      tieu_de: h1 ? h1[1] : kv.ma, noi_dung: p.noi_dung,
    });
  }
  return { ds, loi };
}

function hieuLuc(ds, apDung) {
  const cac = ds.filter((q) => q.ap_dung === apDung && q.trang_thai === 'Hiệu lực');
  if (!cac.length) return { qd: null, canhBao: null };
  const xep = cac.slice().sort((a, b) => String(b.ngay_hieu_luc).localeCompare(String(a.ngay_hieu_luc)));
  const canhBao = cac.length > 1
    ? `Có ${cac.length} tệp cùng Hiệu lực cho "${apDung}": ${cac.map((q) => q.tep).join(', ')}. Đang dùng bản ngày hiệu lực mới nhất (${xep[0].tep}).`
    : null;
  return { qd: xep[0], canhBao };
}

function khoiMot(q) {
  let nd;
  if (/^đỏ$/i.test(q.muc_du_lieu)) nd = `# ${q.tieu_de}\n(Nội dung mức Đỏ, không nạp.)`;
  else if (q.noi_dung.length > TOI_DA) nd = q.noi_dung.slice(0, TOI_DA) + '\n(Đã cắt bớt.)';
  else nd = q.noi_dung;
  return `<quy_dinh ma="${q.ma}" phien_ban="${q.phien_ban}">\n${nd}\n</quy_dinh>`;
}

function napChoPhong(dir, phongId) {
  const { ds } = docQuyDinh(dir);
  const chon = [hieuLuc(ds, 'chung').qd];
  if (phongId) chon.push(hieuLuc(ds, phongId).qd);
  const co = chon.filter(Boolean);
  if (!co.length) return { khoi: '', daNap: [], tranPhieu: null };
  const qc = phongId ? chon[1] : null;
  return {
    khoi: CAU_DAU + '\n\n' + co.map(khoiMot).join('\n\n'),
    daNap: co.map((q) => `${q.ma} ${q.phien_ban}`),
    tranPhieu: qc ? qc.tran_phieu_vnd : null,
  };
}

function tomTatQuyDinh(dir, phong) {
  const { ds, loi } = docQuyDinh(dir);
  const mucTieu = [{ id: 'chung', ten: 'Hiến chương chung' }, ...(phong || []).map((p) => ({ id: p.id, ten: p.ten }))];
  const dong = mucTieu.map(({ id, ten }) => {
    const { qd, canhBao } = hieuLuc(ds, id);
    const so_nhap = ds.filter((q) => q.ap_dung === id && q.trang_thai === 'Nháp').length;
    const trang_thai = qd ? 'Hiệu lực' : so_nhap ? 'Nháp' : 'Thiếu';
    return {
      ap_dung: id, ten, trang_thai,
      phien_ban: qd ? qd.phien_ban : '', ngay_hieu_luc: qd ? qd.ngay_hieu_luc : '',
      so_nhap, canh_bao: canhBao,
    };
  });
  return { dong, loi };
}

module.exports = { docQuyDinh, hieuLuc, napChoPhong, tomTatQuyDinh };
