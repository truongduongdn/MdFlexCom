// Nút "Soạn từ đường dẫn" cạnh ô Đầu vào (thiet-ke/dau-vao-tu-duong-dan.md).
// Trang khai báo: <button type="button" data-soan-dv="#oDauVao">Soạn từ đường dẫn</button>
// và window.LAY_DAU_VAO["#oDauVao"] = () => ({ muc_tieu, dau_ra, tieu_chi: [], muc_du_lieu }).
// Mọi chữ từ máy chủ đặt bằng textContent, không chèn HTML.
(function () {
  'use strict';
  window.LAY_DAU_VAO = window.LAY_DAU_VAO || {};
  const st = document.createElement('style');
  st.textContent = '.sdv{border:1px solid var(--line);border-left:3px solid var(--brand-accent,#f48c0c);border-radius:10px;padding:12px;margin:6px 0 12px;background:var(--surface,#f5f5f5);display:grid;gap:8px}'
    + '.sdv .hang{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.sdv input[type=url]{flex:1;min-width:240px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;font:inherit;background:var(--bg,#fff);color:var(--ink,#1a1a2e)}'
    + '.sdv .kq{white-space:pre-wrap;background:var(--bg,#fff);border:1px solid var(--line);border-radius:8px;padding:10px;max-height:320px;overflow:auto}'
    + '.sdv .chu{font-size:12px;color:var(--quiet,#444)}.sdv .loi{color:var(--err,#c0392b)}.sdv ul{margin:0;padding-left:18px}';
  document.head.appendChild(st);

  const tao = (the, thuocTinh, chu) => { const e = document.createElement(the); Object.assign(e, thuocTinh || {}); if (chu != null) e.textContent = chu; return e; };
  const vnd = (x) => Number(x || 0).toLocaleString('vi-VN') + ' đ';

  function moKhung(nut) {
    const sel = nut.dataset.soanDv; const o = document.querySelector(sel);
    if (!o) return;
    const cu = nut.parentElement.querySelector('.sdv[data-cho="' + sel + '"]');
    if (cu) { cu.remove(); return; }
    const khung = tao('div', { className: 'sdv' }); khung.dataset.cho = sel;
    const hang = tao('div', { className: 'hang' });
    const url = tao('input', { type: 'url', placeholder: 'Dán đường dẫn: trang luật, trang web, tệp PDF, Google Docs/Drive (chia sẻ ai có link đều xem được)' });
    url.setAttribute('aria-label', 'Đường dẫn tài liệu');
    const doc = tao('button', { type: 'button', className: 'btn primary' }, 'Đọc và soạn');
    const dong = tao('button', { type: 'button', className: 'btn' }, 'Đóng');
    // Đường lui khi trang luật chặn máy đọc: tải tệp PDF/Word về máy rồi đưa vào đây
    const chonTep = tao('input', { type: 'file', accept: '.pdf,.docx,.txt,.md,.csv', hidden: true });
    const taiLen = tao('button', { type: 'button', className: 'btn', title: 'Trang luật chặn máy đọc? Tải tệp PDF/Word về máy rồi chọn ở đây' }, 'Tải tệp lên');
    hang.append(url, doc, taiLen, dong, chonTep);
    const tt = tao('div', { className: 'chu' }, 'Dán đường dẫn hoặc tải tệp (PDF, Word .docx, .txt; tối đa 10 MB). Claude soạn Đầu vào bám mục tiêu và ghi nguồn từng ý. Bạn xem trước rồi mới thêm vào. Có tính phí Claude.');
    tt.setAttribute('aria-live', 'polite');
    const kq = tao('div'); kq.hidden = true;
    khung.append(hang, tt, kq);
    nut.insertAdjacentElement('afterend', khung);
    url.focus();
    dong.addEventListener('click', () => khung.remove());
    url.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doc.click(); } });

    // Gửi { url } hoặc { tep: { ten, du_lieu } } kèm ngữ cảnh phiếu
    async function soan(nguonGui) {
      const ngu = (window.LAY_DAU_VAO[sel] || (() => ({})))();
      if (ngu.muc_du_lieu === 'Đỏ') { tt.className = 'chu loi'; tt.textContent = 'Mức dữ liệu Đỏ: không gửi tài liệu cho Claude. Người thật đọc và viết Đầu vào.'; return; }
      doc.disabled = true; taiLen.disabled = true; kq.hidden = true; kq.replaceChildren(); tt.className = 'chu';
      const bd = Date.now();
      const dem = setInterval(() => { tt.textContent = `Đang đọc và soạn… ${Math.round((Date.now() - bd) / 1000)} giây (thường 20 giây – 2 phút)`; }, 1000);
      tt.textContent = 'Đang đọc và soạn…';
      try {
        const r = await fetch('/api/dau-vao/tu-duong-dan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...nguonGui, ...ngu }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || ('Lỗi ' + r.status));
        tt.textContent = '';
        veKetQua(kq, j, o, khung);
      } catch (e) {
        tt.className = 'chu loi'; tt.textContent = e.message;
      } finally { clearInterval(dem); doc.disabled = false; taiLen.disabled = false; }
    }
    doc.addEventListener('click', () => {
      const lien = url.value.trim();
      if (!lien) { tt.className = 'chu loi'; tt.textContent = 'Dán đường dẫn hoặc bấm Tải tệp lên.'; url.focus(); return; }
      soan({ url: lien });
    });
    taiLen.addEventListener('click', () => chonTep.click());
    chonTep.addEventListener('change', () => {
      const f = chonTep.files && chonTep.files[0]; chonTep.value = '';
      if (!f) return;
      if (f.size > 10 * 1024 * 1024) { tt.className = 'chu loi'; tt.textContent = 'Tệp lớn hơn 10 MB. Hãy tách phần cần dùng thành tệp nhỏ hơn.'; return; }
      const rd = new FileReader();
      rd.onerror = () => { tt.className = 'chu loi'; tt.textContent = 'Không đọc được tệp trên máy.'; };
      rd.onload = () => soan({ tep: { ten: f.name, du_lieu: String(rd.result).split(',')[1] || '' } });
      rd.readAsDataURL(f);
    });
  }

  function veKetQua(kq, j, o, khung) {
    const nguon = j.nguon || {};
    const dau = tao('div', { className: 'chu' }, `${nguon.tieu_de || 'Tài liệu'} · ${nguon.tep ? 'tệp ' + nguon.tep : nguon.loai === 'pdf' ? 'PDF' : 'trang/văn bản'} · ≈ ${vnd(j.chi_phi_vnd)}` + (j.bi_cat ? ' · tài liệu dài, mới đọc phần đầu' : ''));
    const noi = tao('div', { className: 'kq' }, j.dau_vao || 'Không có');
    kq.append(dau, noi);
    if (Array.isArray(j.cau_hoi) && j.cau_hoi.length) {
      kq.append(tao('div', { className: 'chu' }, 'Cần bạn bổ sung:'));
      const ul = tao('ul'); j.cau_hoi.forEach((c) => ul.append(tao('li', null, c))); kq.append(ul);
    }
    const hang = tao('div', { className: 'hang' });
    const them = tao('button', { type: 'button', className: 'btn primary' }, 'Thêm vào Đầu vào');
    const bo = tao('button', { type: 'button', className: 'btn' }, 'Bỏ');
    hang.append(them, bo); kq.append(hang);
    kq.hidden = false;
    them.addEventListener('click', () => {
      const cu = o.value.trim();
      const moi = `${j.dau_vao}\nNguồn: ${nguon.tieu_de || 'Tài liệu'} — ${nguon.url || ('tệp ' + (nguon.tep || ''))}`;
      o.value = (cu && cu !== 'Không có' ? cu + '\n\n' : '') + moi;
      o.dispatchEvent(new Event('input', { bubbles: true }));
      khung.remove(); o.focus();
    });
    bo.addEventListener('click', () => khung.remove());
  }

  document.addEventListener('click', (e) => {
    const nut = e.target.closest && e.target.closest('[data-soan-dv]');
    if (nut) { e.preventDefault(); moKhung(nut); }
  });
})();
