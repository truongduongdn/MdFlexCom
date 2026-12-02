# AI đợt 1 — Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chọn model + mức suy luận theo việc, sổ chi phí với trần ngày/phiếu do CEO nâng, và nạp quy định 3 tầng vào agent, cho cơ cấu Viện Gút, không đổi hành vi MdFlex.

**Architecture:** Ba mô-đun thuần mới (`ai-cau-hinh.js`, `so-chi-phi.js`, `quy-dinh.js`) không phụ thuộc server, test trực tiếp. `server.js` gọi chúng ở `goiClaude`, `chayAI`, `aiLamPhieu`, `batDauAI`, `goiYGiaoViec`, `heThongChuyenVien`, `taoPhieuTuDuLieu`. Kiểm thử tích hợp dùng máy chủ Claude giả cục bộ (`ANTHROPIC_BASE_URL`).

**Tech Stack:** Node.js thuần (≥ 18, máy hiện chạy v24), `node:test`, `node:assert/strict`, HTML/JS thuần.

**Spec:** `apps/mo-hinh-3d/thiet-ke/ai-dot-1-mo-hinh-chi-phi-quy-dinh.md` (đã duyệt 02/12/2026, giữ nguyên các con số).

## Global Constraints

- Node thuần, không thêm phụ thuộc npm; máy chủ chỉ nghe `127.0.0.1`.
- Giao diện, thông báo lỗi tiếng Việt có dấu; màu theo `config/thuong-hieu.json`.
- `data/` không commit; không ghi khoá API ra tệp.
- Mọi đường dẫn cấu hình qua `CO_CAU_DIR`; không sửa `config/phong.json` hay `config/co-cau/vien-gut/phong.json`.
- MdFlex (không `CO_CAU`, không `config/ai.json`, không `config/quy-dinh/`): thân yêu cầu gửi Claude, lời dặn hệ thống, model (`ANTHROPIC_MODEL` || `claude-opus-5-5`), effort (`ANTHROPIC_EFFORT` || `high`) giống hệt trước; không tạo `data/chi-phi/`.
- Phiếu Đỏ không gửi Claude, không ghi sổ. AI không tự nghiệm thu, không vượt cổng CEO.
- Số mặc định Viện Gút: mức `nhanh` = `claude-haiku-5-5`/`low`, `chuan` = `claude-sonnet-5-5`/`medium`, `sau` = `claude-opus-5-5`/`high`; `mac_dinh: "chuan"`, `goi_y_giao_viec: "nhanh"`, `theo_phong: { "ttnc": "sau" }`, `ty_gia_vnd: 26000`, `tran: { ngay_vnd: 500000, phieu_vnd: 50000 }`.
- Giá USD / 1 triệu token [vào, ra, đọc bộ đệm]: opus-5-5 [4, 20, 0.20]; sonnet-5-5 [2, 10, 0.10]; haiku-5-5 [0.1, 0.5, 0.01]; fable-5-2 [8, 40, 0.20]. Ghi bộ đệm = 1,25 × giá vào.
- Haiku: không gửi `fallbacks` và header `anthropic-beta: server-side-fallback-2026-07-01`. Model khác giữ cả hai như hiện nay.
- Ngày của sổ chi phí tính theo UTC+7.
- Sau mỗi task: `node --test "test/**/*.test.js"` trong `apps/mo-hinh-3d` phải đạt toàn bộ (gốc: 60 bài).

## Review Focus

1. **Tệp quy định sửa bằng Notepad trên Windows** (có BOM UTF-8, xuống dòng CRLF): phải đọc được như tệp LF không BOM. → test trong Task 3.
2. **`ai.json` lỗi cú pháp hoặc thiếu trường**: máy chủ vẫn chạy; mọi lần gọi Claude của cơ cấu đó bị từ chối với thông báo nêu lỗi `ai.json` (không âm thầm bỏ trần); `GET /api/ai` trả `loi_cau_hinh`. → test trong Task 1 và Task 4.
3. **Giao việc tự chạy AI cho nhiều phòng khi đã chạm trần ngày**: mọi phiếu lá đều bị gắn `ai_cham_tran`, máy chủ Claude giả không nhận yêu cầu nào. → test trong Task 5.
4. **CEO nhập số tiền sai** (âm, 0, chữ, thiếu lý do) khi nâng trần: 400, không ghi gì. Vai khác CEO: 403. → test trong Task 5.
5. **Lần gọi lúc 23:30 UTC** thuộc ngày hôm sau theo giờ Việt Nam. → test trong Task 2.

---

### Task 1: Mô-đun cấu hình AI và chọn mức

**Files:**
- Create: `apps/mo-hinh-3d/ai-cau-hinh.js`
- Create: `apps/mo-hinh-3d/test/ai-cau-hinh.test.js`

**Interfaces:**
- Produces:
  - `docCauHinhAi(dir: string) → { cauHinh: object|null, loi: string|null }`: đọc `dir/ai.json`. Không có tệp → `{ cauHinh: null, loi: null }`. JSON hỏng hoặc thiếu/sai trường → `{ cauHinh: null, loi: '<câu tiếng Việt nêu trường lỗi>' }`. Kiểm: mỗi `muc[k]` có `model`, `effort`; `thu_tu` khác rỗng, mọi phần tử thuộc `muc`; `mac_dinh`, `goi_y_giao_viec` thuộc `muc`; `ty_gia_vnd > 0`; `tran` nếu có thì `ngay_vnd`, `phieu_vnd` là số ≥ 0; giá trị của `theo_phong`/`theo_vi_tri` thuộc `muc`.
  - `chonMuc(cauHinh, { mucPhieu?, maNhan?, phong?, soLanTraLai? }) → { muc, model, effort }`: ưu tiên `mucPhieu` > `theo_vi_tri[maNhan]` > `theo_phong[phong]` > `mac_dinh`; `soLanTraLai > 0` lên một bậc theo `thu_tu`, bậc cao nhất giữ nguyên. `mucPhieu` không có trong `muc` thì bỏ qua.
  - `mucGoiY(cauHinh) → { muc, model, effort }`
  - `danhSachMuc(cauHinh) → [{ ma, ten, model, effort }]` theo `thu_tu`.
  - `coDuPhong(model: string) → boolean`: `false` khi `model` bắt đầu bằng `claude-haiku-`.
  - `GIA: { [model]: [vao, ra, docDem] }` (USD / 1 triệu token, theo Global Constraints).
  - `tinhUsd(model: string, usage: object) → number`: `usage` là object `usage` của API (`input_tokens`, `output_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens`, thiếu = 0); model lạ → 0. Làm tròn 6 chữ số thập phân.

- [ ] **Step 1: Viết test thất bại** (`test/ai-cau-hinh.test.js`, ghi `ai.json` mẫu vào thư mục `fs.mkdtempSync`):
  - `docCauHinhAi khong co tep tra null khong loi` → `{ cauHinh: null, loi: null }`.
  - `docCauHinhAi json hong bao loi` (nội dung `{`) → `cauHinh === null`, `loi` khớp `/ai\.json/`.
  - `docCauHinhAi mac_dinh khong thuoc muc bao loi` → `loi` khớp `/mac_dinh/`.
  - `chonMuc thu tu uu tien`: với cấu hình mẫu Global Constraints + `theo_vi_tri: { 'TTNC-NC-01': 'nhanh' }`: `{}` → `chuan`; `{ phong: 'ttnc' }` → `sau`; `{ phong: 'ttnc', maNhan: 'TTNC-NC-01' }` → `nhanh`; `{ mucPhieu: 'chuan', phong: 'ttnc' }` → `chuan`; `{ mucPhieu: 'xyz' }` → `chuan`.
  - `chonMuc len bac khi tra lai`: `{ soLanTraLai: 1 }` → `sau` (model `claude-opus-5-5`, effort `high`); `{ phong: 'ttnc', soLanTraLai: 2 }` → `sau`.
  - `coDuPhong`: `claude-haiku-5-5` → false; `claude-sonnet-5-5`, `claude-opus-5-5` → true.
  - `tinhUsd co bo dem`: `tinhUsd('claude-sonnet-5-5', { input_tokens: 1e6, output_tokens: 1e6, cache_creation_input_tokens: 1e6, cache_read_input_tokens: 1e6 })` === `2 + 10 + 2.5 + 0.1` (=14.6); `tinhUsd('model-la', {...})` === 0.
- [ ] **Step 2: Chạy** `node --test test/ai-cau-hinh.test.js` → FAIL (`Cannot find module '../ai-cau-hinh'`).
- [ ] **Step 3: Viết `ai-cau-hinh.js`** với các hàm trên, `module.exports = { docCauHinhAi, chonMuc, mucGoiY, danhSachMuc, coDuPhong, GIA, tinhUsd }`.
- [ ] **Step 4: Chạy** test mới → PASS; chạy cả bộ → đạt toàn bộ.
- [ ] **Step 5: Commit** `git add apps/mo-hinh-3d/ai-cau-hinh.js apps/mo-hinh-3d/test/ai-cau-hinh.test.js && git commit -m "AI đợt 1: mô-đun cấu hình và chọn mức AI"`

### Task 2: Mô-đun sổ chi phí và kiểm trần

**Files:**
- Create: `apps/mo-hinh-3d/so-chi-phi.js`
- Create: `apps/mo-hinh-3d/test/so-chi-phi.test.js`

**Interfaces:**
- Produces:
  - `ngayVN(d: Date) → 'YYYY-MM-DD'` (UTC+7).
  - `taoSoChiPhi({ dir: string, coCau: string }) → so` với:
    - `so.ghi(dong)`: thêm `coCau` vào `dong.co_cau`, nối một dòng JSON vào `dir/<ngayVN(dong.luc)>.jsonl` (tạo thư mục khi cần).
    - `so.tongNgay(ngay) → { vnd, usd, so_lan }`: chỉ cộng dòng có `co_cau === coCau`.
    - `so.tongPhieu(ma) → vnd`: mọi tệp `*.jsonl` trong `dir`, cùng `co_cau`.
    - `so.nangTranNgay({ ngay, them_vnd, ly_do, ai, luc })`: thêm vào mảng trong `dir/<ngay>.nang-tran.json`, mỗi phần tử có `co_cau`.
    - `so.themNgay(ngay) → vnd`: tổng `them_vnd` của cùng `co_cau`.
  - `kiemTran({ so, tran, tranPhieu, maPhieu, themPhieu, ngay }) → null | { loai: 'ngay'|'phieu', da_tieu_vnd, tran_vnd }`: `tran` null → null. Ngày: `tongNgay(ngay).vnd >= tran.ngay_vnd + so.themNgay(ngay)`. Phiếu (khi có `maPhieu`): `tongPhieu(maPhieu) >= tranPhieu + (themPhieu || 0)`. Kiểm ngày trước.
- Consumes: không.

- [ ] **Step 1: Viết test thất bại**:
  - `ngayVN qua nua dem`: `ngayVN(new Date('2026-12-02T16:59:00Z'))` === `'2026-12-02'`; `ngayVN(new Date('2026-12-02T23:30:00Z'))` === `'2026-12-03'`.
  - `so ghi va cong theo co cau`: ghi 2 dòng `vien-gut` (vnd 1000, 2000, phiếu `PH-0001`) và 1 dòng do sổ `mdflex` cùng thư mục ghi (vnd 5000) → sổ `vien-gut`: `tongNgay(ngay).vnd === 3000`, `so_lan === 2`; `tongPhieu('PH-0001') === 3000`.
  - `kiemTran ngay va phieu`: `tran { ngay_vnd: 3000, phieu_vnd: 10000 }` sau khi tiêu 3000 → `{ loai: 'ngay', da_tieu_vnd: 3000, tran_vnd: 3000 }`; sau `nangTranNgay({ them_vnd: 1000 })` → null; `tranPhieu: 2000, maPhieu: 'PH-0001'` → `{ loai: 'phieu', da_tieu_vnd: 3000, tran_vnd: 2000 }`; thêm `themPhieu: 1500` → null; `tran: null` → null.
- [ ] **Step 2: Chạy** → FAIL (module không có).
- [ ] **Step 3: Viết `so-chi-phi.js`**, `module.exports = { ngayVN, taoSoChiPhi, kiemTran }`. Đọc tệp hỏng dòng nào bỏ dòng đó.
- [ ] **Step 4: Chạy** → PASS; cả bộ đạt.
- [ ] **Step 5: Commit** `"AI đợt 1: sổ chi phí và kiểm trần"`.

### Task 3: Mô-đun quy định 3 tầng

**Files:**
- Create: `apps/mo-hinh-3d/quy-dinh.js`
- Create: `apps/mo-hinh-3d/test/quy-dinh.test.js`

**Interfaces:**
- Produces:
  - `docQuyDinh(dir: string) → { ds: QD[], loi: [{ tep, loi }] }`. `QD = { tep, ma, phien_ban, ap_dung, trang_thai, nguoi_duyet, ngay_hieu_luc, muc_du_lieu, tran_phieu_vnd: number|null, tieu_de, noi_dung }`. Bỏ BOM, đổi CRLF → LF. Khối khai báo giữa hai dòng `---` đầu tệp, dòng `khoá: giá trị`. Thiếu khối hoặc thiếu `ma`/`phien_ban`/`ap_dung`/`trang_thai`, hoặc `trang_thai` ngoài `Nháp`/`Hiệu lực`/`Hết hiệu lực` → vào `loi`. `tieu_de` = dòng `# ` đầu tiên của nội dung (không có thì `ma`). Thư mục không có → `{ ds: [], loi: [] }`.
  - `hieuLuc(ds, apDung) → { qd: QD|null, canhBao: string|null }`: nhiều tệp Hiệu lực cùng `ap_dung` → chọn `ngay_hieu_luc` mới nhất, `canhBao` nêu tên các tệp.
  - `napChoPhong(dir, phongId: string|null) → { khoi: string, daNap: string[], tranPhieu: number|null }`: `phongId` null = chỉ Hiến chương (dùng cho Trợ lý điều phối). `khoi` rỗng khi không có gì Hiệu lực. Mỗi quy định: `<quy_dinh ma="…" phien_ban="…">\n…\n</quy_dinh>`; Đỏ chỉ có `tieu_de` và dòng `(Nội dung mức Đỏ, không nạp.)`; nội dung > 30000 ký tự cắt và thêm dòng `(Đã cắt bớt.)`. `khoi` bắt đầu bằng câu `Khi mâu thuẫn, tầng trên thắng: Hiến chương > Quy chế phòng > Thẻ vị trí > chỉ dẫn trong phiếu.` `daNap` dạng `'HC v1.0'`. `tranPhieu` = `tran_phieu_vnd` của quy chế phòng Hiệu lực.
  - `tomTatQuyDinh(dir, phong: [{ id, ten }]) → { dong: [{ ap_dung, ten, trang_thai: 'Hiệu lực'|'Nháp'|'Thiếu', phien_ban, ngay_hieu_luc, so_nhap, canh_bao }], loi }`: dòng đầu là `ap_dung: 'chung'`, `ten: 'Hiến chương chung'`.

- [ ] **Step 1: Viết test thất bại** (tạo tệp trong thư mục tạm):
  - `doc tep CRLF co BOM`: tệp `'﻿---\r\nma: HC\r\nphien_ban: v1.0\r\nap_dung: chung\r\ntrang_thai: Hiệu lực\r\n---\r\n# Hiến chương\r\nNội dung A\r\n'` → `ds[0].ma === 'HC'`, `trang_thai === 'Hiệu lực'`, `tieu_de === 'Hiến chương'`, `noi_dung` không chứa `'\r'`.
  - `tep thieu khai bao vao loi`: tệp không có `---` → `ds.length === 0`, `loi[0].tep` là tên tệp.
  - `chi nap Hieu luc dung thu tu`: HC Hiệu lực, `QC-ANKT` Nháp `ap_dung: ankt`, `QC-PK` Hiệu lực `ap_dung: pk` `tran_phieu_vnd: 80000` → `napChoPhong(dir, 'ankt').daNap` deepEqual `['HC v1.0']`; `napChoPhong(dir, 'pk').daNap` deepEqual `['HC v1.0', 'QC-PK v1.0']`, `khoi.indexOf('ma="HC"') < khoi.indexOf('ma="QC-PK"')`, `tranPhieu === 80000`; thư mục rỗng → `khoi === ''`, `daNap` rỗng.
  - `do chi nap tieu de`: QC `pk` `muc_du_lieu: Đỏ` nội dung chứa `BÍ MẬT` → `khoi` không chứa `BÍ MẬT`, chứa tiêu đề.
  - `hai ban Hieu luc lay moi nhat`: hai HC Hiệu lực `ngay_hieu_luc` 2026-11-01 / 2026-12-01 → chọn bản 2026-12-01, `canhBao` khác null.
  - `tomTat`: `tomTatQuyDinh(dir, [{ id: 'ankt', ten: 'An ninh' }, { id: 'kt', ten: 'Kế toán' }])` → dòng `chung` Hiệu lực; `ankt` `Nháp` (`so_nhap: 1`); `kt` `Thiếu`.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Viết `quy-dinh.js`**, `module.exports = { docQuyDinh, hieuLuc, napChoPhong, tomTatQuyDinh }`.
- [ ] **Step 4: Chạy** → PASS; cả bộ đạt.
- [ ] **Step 5: Commit** `"AI đợt 1: đọc và nạp quy định 3 tầng"`.

### Task 4: Server chọn mức AI, tham số theo model, máy chủ Claude giả

**Files:**
- Modify: `apps/mo-hinh-3d/server.js` — `GIA_USD`/`goiClaude` (khoảng dòng 513–654), `chayAI`/`aiLamPhieu`/`batDauAI` (~663–1000), `goiYGiaoViec` (~909), `taoPhieuTuDuLieu` (~250–300), `ttKhoa` / `GET /api/ai`, dòng log khởi động.
- Modify: `apps/mo-hinh-3d/test/tro-giup.js` — thêm `claudeGia`.
- Create: `apps/mo-hinh-3d/config/co-cau/vien-gut/ai.json` (đúng số Global Constraints, kèm `"theo_vi_tri": {}` và `"ten"` mỗi mức: Nhanh / Chuẩn / Sâu).
- Create: `apps/mo-hinh-3d/test/ai-muc.test.js`

**Interfaces:**
- Consumes: Task 1 (`docCauHinhAi`, `chonMuc`, `mucGoiY`, `danhSachMuc`, `coDuPhong`, `tinhUsd`).
- Produces:
  - Test helper `claudeGia({ kq?, usage? }) → Promise<{ url, yeuCau: object[], dong() }>` trong `tro-giup.js`: HTTP trên `127.0.0.1` cổng trống; mỗi `POST /v1/messages` đẩy `{ headers, body }` vào `yeuCau` và trả 200 `{ model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(kq) }], usage }`. `kq` mặc định hợp `SCHEMA_KQ` (`tom_tat`, `ket_qua`, `tieu_chi` gồm 2 mục — đúng 2 tiêu chí của `giaoMau` — với `dat: true` và `bang_chung`, `viec_can_nguoi: []`, `cau_hoi: []`, `vuong: ''`). Export thêm hằng `KQ_CHUA_DAT` (cùng dạng, `dat: false`) để phiếu ở lại `Đang làm` và gọi AI lại được mà không cần trả lại; `usage` mặc định `{ input_tokens: 1000, output_tokens: 500 }`. Gợi ý giao việc: trả object hợp `SCHEMA_GOI_Y` (xem `server.js`) khi `body.output_config.format.schema` là schema gợi ý. Export cùng `khoiDong`, `giaoMau`.
  - `goiClaude(system: string|object[], content, tuyChon)`: `tuyChon` nhận thêm `model`, `effort`. Không có `model` → `CLAUDE_MODEL`, không có `effort` → `CLAUDE_EFFORT` (MdFlex giữ y nguyên). `coDuPhong(model)` false → bỏ `fallbacks` và header beta. Trả thêm `usage.doc_dem`, `usage.ghi_dem`, `chi_phi_usd` theo `tinhUsd`.
  - `AI_CFG()` → `docCauHinhAi(CO_CAU_DIR)` (đọc mỗi lần gọi).
  - Phiếu có trường tuỳ chọn `muc_ai` (khoá trong `muc`): `taoPhieuTuDuLieu` chép `b.muc_ai` khi hợp lệ với `AI_CFG().cauHinh`; giá trị không hợp lệ → 400 `Mức AI không hợp lệ.`; phiếu con kế thừa qua `...b` sẵn có.
  - `GET /api/ai` thêm `muc: danhSachMuc(...)|null`, `mac_dinh`, `loi_cau_hinh: string|null`.
  - `ket_qua_ai` thêm `muc`, `effort`.
  - `ai.json` lỗi → `aiLamPhieu` 503 `Cấu hình AI (ai.json) lỗi: …`; `batDauAI` không chạy phiếu nào, ghi nhật ký cùng câu; gợi ý giao việc trả gợi ý mẫu với `ly_do` cùng câu.

- [ ] **Step 1: Viết test thất bại** (`test/ai-muc.test.js`; mỗi test `khoiDong({ coCau, env: { ANTHROPIC_API_KEY: 'sk-ant-thu-nghiem', ANTHROPIC_BASE_URL: g.url } })`, chờ phiếu hết `ai_dang_lam` bằng vòng lặp `docPhieu` ≤ 5 s):
  - `vien gut mac dinh dung Sonnet medium`: giao `giaoMau(['kt'], { ai_lam_ngay: true })` → `g.yeuCau[0].body.model === 'claude-sonnet-5-5'`, `output_config.effort === 'medium'`, `body.fallbacks === 'default'`.
  - `muc phieu Nhanh dung Haiku khong du phong`: `giaoMau(['kt'], { ai_lam_ngay: true, muc_ai: 'nhanh' })` → model `claude-haiku-5-5`, effort `low`, `'fallbacks' in body === false`, `headers['anthropic-beta'] === undefined`; phiếu lá có `muc_ai === 'nhanh'`.
  - `theo phong ttnc dung Opus high`: giao `['ttnc']` → model `claude-opus-5-5`, effort `high`.
  - `muc_ai sai bi tu choi`: `muc_ai: 'xyz'` → status 400.
  - `goi y giao viec dung muc Nhanh`: `POST /api/giao-viec/goi-y` `{ muc_tieu: 'Báo cáo PCCC' }` → `yeuCau[0].body.model === 'claude-haiku-5-5'`.
  - `ai.json hong`: ghi `{` vào `tmp/config/co-cau/vien-gut/ai.json` (dùng `khoiDong` rồi ghi đè trước khi gọi) → `GET /api/ai` có `loi_cau_hinh` khớp `/ai\.json/`; `POST /api/phieu/<lá>/ai-lam` → 503; `g.yeuCau.length === 0`.
  - `MdFlex giu nguyen`: `khoiDong({ env: {...} })` không `coCau`, giao `['kt']` có `ai_lam_ngay` → `body.model === 'claude-opus-5-5'`, effort `'high'`, `typeof body.system === 'string'`, `fallbacks === 'default'`; `GET /api/ai` có `muc === null`; thư mục `tmp/data/chi-phi` không tồn tại.
- [ ] **Step 2: Chạy** `node --test test/ai-muc.test.js` → FAIL (`claudeGia is not a function`).
- [ ] **Step 3: Thêm `claudeGia` vào `tro-giup.js`.**
- [ ] **Step 4: Sửa `server.js`** theo Interfaces; xoá `GIA_USD` cũ, dùng `tinhUsd`. Câu nhật ký "Claude (… ) bắt đầu làm" ghi model và mức đã chọn. Log khởi động ghi mức mặc định khi có `ai.json`.
- [ ] **Step 5: Tạo `config/co-cau/vien-gut/ai.json`.**
- [ ] **Step 6: Chạy** test mới → PASS; cả bộ → đạt toàn bộ (60 bài cũ không sửa).
- [ ] **Step 7: Commit** `"AI đợt 1: chọn model và mức suy luận theo việc"`.

### Task 5: Server sổ chi phí, trần, CEO nâng trần

**Files:**
- Modify: `apps/mo-hinh-3d/server.js` — `goiClaude` callers (`chayAI`, `goiYGiaoViec`), `aiLamPhieu`, `batDauAI`, router.
- Create: `apps/mo-hinh-3d/test/ai-chi-phi.test.js`

**Interfaces:**
- Consumes: Task 2 (`taoSoChiPhi`, `kiemTran`, `ngayVN`), Task 4 (`AI_CFG`, `goiClaude` trả `chi_phi_usd`, `usage`, `model`), Task 3 `napChoPhong(...).tranPhieu` (Task 6 nối vào; trong task này trần phiếu = `cauHinh.tran.phieu_vnd`, viết qua hàm `tranPhieuCua(phieu) → number` để Task 6 chỉ sửa một chỗ).
- Produces:
  - Sổ ở `data/chi-phi/`, chỉ khi `AI_CFG().cauHinh` có. Dòng: `{ luc, loai: 'lam_phieu'|'goi_y', phieu?, co_cau, muc, model, effort, vao, ra, doc_dem, ghi_dem, usd, vnd }`, `vnd = Math.round(usd × ty_gia_vnd)`.
  - Trước mỗi lần gọi: `kiemTran(...)`. Chạm trần khi làm phiếu → không gọi; `phieu.ai_cham_tran = { loai, luc, da_tieu_vnd, tran_vnd }`; nhật ký `hanh_dong: 'AI dừng: chạm trần chi phí'`, `ghi_chu` nêu `trần ngày`/`trần phiếu`, số đã tiêu / trần (định dạng `vi-VN` + ` đ`) và `chờ CEO cho phép`. `aiLamPhieu` trả 402 `{ error }` cùng câu. Gợi ý: chạm trần ngày → gợi ý mẫu, `ly_do` khớp `/trần/`.
  - Cờ `ai_cham_tran` loại `ngay` có `ngayVN(luc) !== hôm nay` coi như không có (khi kiểm, khi liệt kê).
  - `POST /api/ai/tran/ngay` `{ ai, them_vnd, ly_do }`: `ai !== 'CEO'` → 403; `them_vnd` không phải số nguyên > 0 hoặc `ly_do` rỗng → 400; không có `tran` → 400. Thành công: `so.nangTranNgay`, xoá cờ loại `ngay` trên mọi phiếu của cơ cấu (`phieuKhacCoCau` false), ghi nhật ký `CEO nâng trần chi phí ngày`, trả `GET /api/ai/chi-phi`.
  - `POST /api/phieu/PH-####/ai-tran` cùng kiểm tra; cộng `tran_them_vnd`, xoá cờ, nhật ký `CEO cho phép thêm chi phí AI`. Trả phiếu (`kemChiSo`).
  - `GET /api/ai/chi-phi` → như spec; `tran` null khi không có cấu hình.

- [ ] **Step 1: Viết test thất bại** (`claudeGia` với `usage { input_tokens: 1e6, output_tokens: 0 }` = 2 USD Sonnet = 52.000 đ; sửa `tmp/config/co-cau/vien-gut/ai.json` trong test để đặt trần nhỏ):
  - `ghi so sau khi AI lam`: giao 1 phòng có `ai_lam_ngay` → `GET /api/ai/chi-phi`.`hom_nay.vnd === 52000`, `so_lan === 1`; tệp `data/chi-phi/<ngayVN>.jsonl` có dòng `loai: 'lam_phieu'`, `co_cau: 'vien-gut'`.
  - `cham tran ngay chan moi phieu la`: `tran.ngay_vnd: 0`, giao `['kt', 'pk']` có `ai_lam_ngay` → `g.yeuCau.length === 0`; mọi phiếu lá `ai_cham_tran.loai === 'ngay'`; `phieu_cham_tran.length === 2`.
  - `CEO nang tran ngay roi AI lam duoc`: tiếp test trên → `POST /api/ai/tran/ngay { ai: 'TL-DP', them_vnd: 100000, ly_do: 'x' }` 403; `{ ai: 'CEO', them_vnd: -5, ly_do: 'x' }` 400; `{ ai: 'CEO', them_vnd: 100000 }` 400 (thiếu lý do); `{ ai: 'CEO', them_vnd: 100000, ly_do: 'Cần gấp' }` 200 và cờ bị xoá; `POST /api/phieu/<lá>/ai-lam { ai: 'CEO' }` → 202, `g.yeuCau.length === 1`.
  - `cham tran phieu`: `claudeGia({ kq: KQ_CHUA_DAT, usage: { input_tokens: 1e6, output_tokens: 0 } })`, `tran.phieu_vnd: 50000`, làm phiếu một lần (tiêu 52.000, phiếu ở lại `Đang làm`) → gọi `ai-lam` lần 2 → 402, `ai_cham_tran.loai === 'phieu'`; `POST /api/phieu/<lá>/ai-tran { ai: 'CEO', them_vnd: 60000, ly_do: 'Bổ sung' }` → 200, `tran_them_vnd === 60000`.
  - `co ngay cu het han`: ghi tay `ai_cham_tran { loai: 'ngay', luc: '2026-01-01T00:00:00Z' }` vào phiếu lá (trần đủ) → `phieu_cham_tran` không chứa phiếu đó; `ai-lam` → 202.
  - `goi y cham tran ngay tra mau`: `tran.ngay_vnd: 0` → `POST /api/giao-viec/goi-y` → `nguon === 'mau'`, `ly_do` khớp `/trần/`, `g.yeuCau.length === 0`.
  - `phieu Do khong ghi so`: giao `muc_du_lieu: 'Đỏ'`, `ai_lam_ngay: true` → không yêu cầu, không tệp sổ.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Sửa `server.js`** theo Interfaces.
- [ ] **Step 4: Chạy** test mới → PASS; cả bộ đạt.
- [ ] **Step 5: Commit** `"AI đợt 1: sổ chi phí, trần ngày và phiếu, CEO nâng trần"`.

### Task 6: Server nạp quy định 3 tầng, bản nháp Hiến chương

**Files:**
- Modify: `apps/mo-hinh-3d/server.js` — `heThongChuyenVien` (~574), `chayAI`, `goiYGiaoViec`, `goiClaude` (system mảng + `cache_control`), `tranPhieuCua`, router.
- Create: `apps/mo-hinh-3d/config/co-cau/vien-gut/quy-dinh/HC.md`
- Create: `apps/mo-hinh-3d/test/ai-quy-dinh.test.js`

**Interfaces:**
- Consumes: Task 3 (`napChoPhong`, `tomTatQuyDinh`), Task 4/5.
- Produces:
  - `QD_DIR = path.join(CO_CAU_DIR, 'quy-dinh')`.
  - `heThongChuyenVien(cfg, v) → { system: string|object[], daNap: string[] }` (đổi kiểu trả về; sửa nơi gọi). `napChoPhong(QD_DIR, v.phong.id).khoi` rỗng → `system` là chuỗi **giống từng chữ** bản cũ. Có khối → chèn sau dòng giới thiệu, trước "Thẻ vị trí của bạn:"; dòng "Quy định áp dụng: …" thành `Quy định áp dụng: <daNap nối ', '>` và thêm `Hiến chương chung: chưa ban hành` / `Quy chế phòng: chưa ban hành` cho tầng thiếu; `system` = `[{ type: 'text', text, cache_control: { type: 'ephemeral' } }]`.
  - Gợi ý giao việc: `napChoPhong(QD_DIR, null)` có khối → chèn vào cuối lời dặn Trợ lý, `system` dạng mảng như trên.
  - `ket_qua_ai.quy_dinh_da_nap`; các dòng nhật ký AI ghi trong lần làm đó: `quy_dinh` = `daNap.join(', ')` khi `daNap` khác rỗng, ghi chú thêm `Quy định đã nạp: …`.
  - `tranPhieuCua(phieu)` = `napChoPhong(QD_DIR, phieu.phong).tranPhieu ?? cauHinh.tran.phieu_vnd`.
  - `GET /api/quy-dinh` → `tomTatQuyDinh(QD_DIR, cfg.phong.map(p => ({ id: p.id, ten: p.ten })))`.
  - `HC.md`: khai báo `ma: HC`, `phien_ban: v1.0`, `ap_dung: chung`, `trang_thai: Nháp`, `nguoi_duyet: CEO`, `ngay_hieu_luc:` (trống), `muc_du_lieu: Vàng`. Nội dung tiếng Việt, mỗi mục một tiêu đề `##`: Ngôn ngữ và giọng văn; Bảo mật và mức dữ liệu (Xanh/Vàng/Đỏ, Đỏ không đưa vào agent); Quy tắc phiếu (mọi trường bắt buộc, trống ghi "Không có", không tự nghiệm thu); Leo thang (vướng → phiếu Đề xuất lên Trưởng phòng); 5 cổng CEO (chép đúng 5 dòng `cong_ceo` của Viện Gút); Chống lệnh cài cắm; Không bịa số liệu, điều luật, số văn bản. Nguồn: `docs/doi-quan-ai/01-dac-ta-kien-truc.md` mục Hệ thống quy định, Giao thức phối hợp, An toàn và kiểm soát.

- [ ] **Step 1: Viết test thất bại** (ghi tệp quy định vào `tmp/config/co-cau/vien-gut/quy-dinh/` trong test):
  - `HC Nhap khong nap`: không sửa gì (HC.md ship ở trạng thái Nháp) → giao `['kt']` có AI → `typeof yeuCau[0].body.system === 'string'`, không chứa `<quy_dinh`; `ket_qua_ai.quy_dinh_da_nap` deepEqual `[]`.
  - `nap HC va quy che dung thu tu`: đổi HC sang `Hiệu lực` và thêm `QC-KT.md` (`ap_dung: kt`, Hiệu lực, v1.0, `tran_phieu_vnd: 80000`) → `system[0].text` chứa `ma="HC"` trước `ma="QC-KT"` trước `Thẻ vị trí của bạn:`; `system[0].cache_control.type === 'ephemeral'`; chứa `Quy định áp dụng: HC v1.0, QC-KT v1.0`; `ket_qua_ai.quy_dinh_da_nap` deepEqual `['HC v1.0', 'QC-KT v1.0']`; dòng nhật ký AI cuối có `quy_dinh === 'HC v1.0, QC-KT v1.0'`.
  - `tran phieu theo quy che`: với QC-KT ở trên, `claudeGia({ kq: KQ_CHUA_DAT, usage: { input_tokens: 2e6, output_tokens: 0 } })` (Sonnet = 104.000 đ) → lần `ai-lam` thứ hai trả 402 và `ai_cham_tran.tran_vnd === 80000` (không phải 50.000 của `ai.json`).
  - `goi y nap Hien chuong`: HC Hiệu lực → `POST /api/giao-viec/goi-y` → `body.system` là mảng, text chứa `ma="HC"`.
  - `api quy dinh`: `GET /api/quy-dinh` → dòng `chung` `trang_thai === 'Nháp'` khi chưa sửa; mọi phòng của Viện Gút có dòng, phòng không tệp là `Thiếu`.
  - `MdFlex loi dan giu nguyen`: `khoiDong` không `coCau`, giao `['kt']` có AI → `typeof body.system === 'string'`, không chứa `<quy_dinh`, chứa `Quy định áp dụng: HC-v1.0, QC-KT-v1.0 (nháp)` và `Thẻ vị trí của bạn:`; `'cache_control'` không xuất hiện trong `JSON.stringify(body)`.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Sửa `server.js`** theo Interfaces; tạo `HC.md`.
- [ ] **Step 4: Chạy** test mới → PASS; cả bộ đạt.
- [ ] **Step 5: Commit** `"AI đợt 1: nạp quy định 3 tầng, bản nháp Hiến chương Viện Gút"`.

### Task 7: Giao diện và tài liệu

**Files:**
- Modify: `apps/mo-hinh-3d/public/giao-viec.html` — ô "Mức AI" cạnh "Chuyên viên AI"; thẻ Khoá Claude hiện mức mặc định.
- Modify: `apps/mo-hinh-3d/public/ceo.html` — thẻ "AI hôm nay", thẻ "Quy định nạp cho agent".
- Modify: `apps/mo-hinh-3d/public/phong.html` — cảnh báo `ai_cham_tran`; khối "Bản nháp của AI" hiện mức, model, chi phí VNĐ, quy định đã nạp.
- Modify: `apps/mo-hinh-3d/README.md` — mục "Mức AI, chi phí và quy định".
- Modify: `apps/mo-hinh-3d/test/trang.test.js` — thêm test trang.

**Interfaces:**
- Consumes: `GET /api/ai` (`muc`, `mac_dinh`, `loi_cau_hinh`), `GET /api/ai/chi-phi`, `POST /api/ai/tran/ngay`, `POST /api/phieu/:ma/ai-tran`, `GET /api/quy-dinh`; trường phiếu `muc_ai`, `ai_cham_tran`, `ket_qua_ai.{muc, model, effort, chi_phi_usd, quy_dinh_da_nap}`. Gửi `muc_ai` trong thân `POST /api/giao-viec` (bỏ trường khi chọn "Tự động").
- Produces: không.

- [ ] **Step 1: Viết test thất bại** trong `trang.test.js` (kiểu `kichBan` + `AsyncFunction` sẵn có, `khoiDong({ coCau: 'vien-gut' })`):
  - `giao-viec co o Muc AI`: HTML chứa `id="muc_ai"`; script hợp lệ; chứa `muc_ai`.
  - `ceo co the chi phi va quy dinh`: HTML chứa `/api/ai/chi-phi`, `/api/ai/tran/ngay`, `/ai-tran`, `/api/quy-dinh`; script hợp lệ.
  - `phong hien cham tran`: HTML chứa `ai_cham_tran` và `quy_dinh_da_nap`; script hợp lệ.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Sửa ba trang** theo bản phác trong spec (mục Giao diện). Ô Mức AI và hai thẻ CEO chỉ hiện khi `muc`/`tran` khác null. Thanh tiến độ: màu `--ok` < 80%, `--warn` ≥ 80%, `--err` khi chạm. Hai nút CEO mở ô nhập số tiền + lý do ngay trong thẻ (không `alert`/`prompt`). Vai đang thao tác lấy như các nút CEO hiện có của trang.
- [ ] **Step 4: Viết mục README**: cấu hình `ai.json` (bảng trường), cách ban hành quy định (đổi `trang_thai` thành `Hiệu lực`, điền `ngay_hieu_luc`), sổ chi phí ở `data/chi-phi/`, trần có thể vượt nhẹ khi nhiều lần gọi chạy cùng lúc, giá Haiku dưới 100.000 token, chạy thử một phiếu Xanh mức Nhanh với khoá thật trước khi dùng.
- [ ] **Step 5: Chạy** cả bộ → đạt; khởi động `CO_CAU=vien-gut node server.js`, `curl` `/api/ai`, `/api/ai/chi-phi`, `/api/quy-dinh`, `/giao-viec.html`, `/ceo.html` → 200; dừng máy chủ.
- [ ] **Step 6: Commit** `"AI đợt 1: giao diện mức AI, chi phí, quy định; README"`.

### Task 8: Kiểm tra cuối và đẩy lên

- [ ] **Step 1:** `node van-hanh/kiem-tra.js` (thư mục gốc repo) → không báo lỗi.
- [ ] **Step 2:** `git status` sạch, không có `data/` hay `config/tai-khoan.json` trong commit.
- [ ] **Step 3:** `git pull` (theo quy ước máy phụ) rồi `git push github feat/doi-quan-ai` — chỉ khi người dùng đồng ý đẩy.
