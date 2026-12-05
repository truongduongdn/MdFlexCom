# Kế hoạch: Agent tự phản hồi

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agent tự ghi "Phản hồi" khi phòng nhận phiếu và khi chuyên viên AI làm xong hoặc không làm được.

**Architecture:** Thêm hàm `ghiPhanHoiTuDong` trong `server.js` và gọi nó tại các điểm sự kiện đã có: `phanPhoi`/các nơi gọi `batDauAI`, và `chayAI`. `muc-tieu.js` mang cờ `tu_dong` ra API. Trang Buồng điều hành và Phòng làm việc hiện nhãn "tự động". Không thêm phụ thuộc, không gọi thêm Claude.

**Tech Stack:** Node thuần, `node:test`, máy chủ Claude giả `claudeGia` trong `test/tro-giup.js`.

**Spec:** `apps/mo-hinh-3d/thiet-ke/agent-tu-phan-hoi.md`

## Global Constraints

- Mọi dòng phản hồi tự động: `{ luc, ai, hanh_dong: "Phản hồi", loai, ghi_chu, tu_dong: true, quy_dinh }`. Không đổi trạng thái phiếu.
- `loai` chỉ dùng: "Báo cáo tiến độ", "Hỏi lại", "Khó khăn".
- `ghi_chu` tối đa 2000 ký tự; phần tóm tắt cắt còn 600 ký tự (thêm "…").
- Tiếng Việt có dấu. Ngày hiển thị dạng dd/mm/yyyy. Hạn trống thì ghi "Không có".
- Không gọi Claude thêm lần nào. Không gửi nội dung phiếu Đỏ đi đâu.
- Lệnh kiểm thử: `cd apps/mo-hinh-3d && node --test test/*.test.js` phải xanh toàn bộ.

## Review Focus

- Phiếu Đỏ giao kèm "Claude làm ngay": phải có phản hồi Khó khăn, không gọi Claude.
- "Claude làm ngay" nhưng chưa có khoá: phản hồi nhận phiếu ghi rõ "không — chưa gắn khoá Claude".
- Định tuyến lại và giao thẳng (không chỉ `/api/giao-viec`) cũng sinh phản hồi nhận phiếu.
- Phản hồi tự động của Trưởng phòng làm đơn vị hết "im lặng" (`imLangPhong`) — đúng quy tắc mới.
- Kiểm thử cũ dựa vào "dòng nhật ký cuối" không được vỡ vì có thêm dòng phản hồi; sửa kiểm thử cho tìm theo `hanh_dong`.

---

### Task 1: Phản hồi khi nhận phiếu

**Files:**
- Modify: `apps/mo-hinh-3d/server.js` (`phanPhoi`, `taoChuoiGiaoViec`, nhánh giao thẳng quanh dòng 1221, `dinhTuyenLaiGoc`)
- Test: `apps/mo-hinh-3d/test/tu-phan-hoi.test.js` (mới)

**Interfaces:**
- Produces: `ghiPhanHoiTuDong(p, ai, loai, noiDung)` — đẩy dòng vào `p.nhat_ky`, cắt `noiDung` ≤ 2000, không ghi tệp (người gọi `ghiPhieu`). Task 2 dùng lại.

- [ ] **Step 1: Viết kiểm thử thất bại** trong `test/tu-phan-hoi.test.js` (cơ cấu `vien-gut`):
  - `nhan phieu: truong phong ghi bao cao tien do` — `POST /api/giao-viec` `giaoMau(['p-kt'])`; phiếu có `nguoi_giao === 'TL-DP'` có đúng 1 dòng `hanh_dong 'Phản hồi'`, `loai 'Báo cáo tiến độ'`, `tu_dong true`, `ai === nguoi_nhan`, `ghi_chu` chứa "Đã nhận", mã chuyên viên, "Claude làm ngay: không".
  - `nhan phieu khi lam ngay ma chua co khoa` — `ai_lam_ngay: true`, không có khoá → `ghi_chu` chứa "chưa gắn khoá Claude".
  - `phieu Do: chuyen vien ghi kho khan` — `muc_du_lieu: 'Đỏ', ai_lam_ngay: true`, có khoá giả + `claudeGia` → phiếu lá có phản hồi `loai 'Khó khăn'` chứa "Dữ liệu Đỏ"; `g.yeuCau.length === 0`.
  - `phan hoi tu dong lam het im lang` — sau giao, sửa `tao_luc` mọi phiếu của phòng lùi 3 ngày và `luc` của dòng phản hồi lùi 1 giờ; `GET /api/truong-phong` → phòng `p-kt` có `im_lang false`. Đổi `luc` phản hồi lùi 3 ngày → `im_lang true`.
  - `dinh tuyen lai cung ghi phan hoi nhan` — dùng luồng định tuyến lại như `test/giao-viec.test.js`; phiếu Trưởng phòng mới có phản hồi tự động.
- [ ] **Step 2:** `node --test test/tu-phan-hoi.test.js` → FAIL.
- [ ] **Step 3:** Cài đặt. Nội dung: `Đã nhận phiếu <ma>, đang xử lý. Người làm: <ma CV> (chuyên viên AI | người thật). Hạn: <dd/mm/yyyy | Không có>. Claude làm ngay: có | không[ — chưa gắn khoá Claude | — dữ liệu Đỏ].` Ghi sau khi `batDauAI` chạy để biết AI có chạy không. Phiếu Đỏ có chuyên viên AI và yêu cầu làm ngay: thêm phản hồi "Khó khăn" trên phiếu lá: `Dữ liệu Đỏ: không gửi Claude, cần người thật làm.`
- [ ] **Step 4:** `node --test test/*.test.js` → PASS toàn bộ (sửa kiểm thử cũ nếu đọc "dòng cuối").
- [ ] **Step 5:** Commit `feat(mo-hinh-3d): Trưởng phòng AI tự phản hồi khi nhận phiếu`.

### Task 2: Phản hồi khi AI làm xong hoặc không làm được

**Files:**
- Modify: `apps/mo-hinh-3d/server.js` (`chayAI`, `batDauAI`, `aiLamPhieu`, `danhDauChamTran`)
- Test: `apps/mo-hinh-3d/test/tu-phan-hoi.test.js`

**Interfaces:**
- Consumes: `ghiPhanHoiTuDong` (Task 1).

- [ ] **Step 1: Viết kiểm thử thất bại** (khoá giả + `claudeGia`, `ai_lam_ngay: true`, chờ `ai_dang_lam` hết như `doiXong` trong `ai-chi-phi.test.js`):
  - `dat du tieu chi` — `KQ` mặc định → phiếu lá có phản hồi `Báo cáo tiến độ` chứa "2/2 tiêu chí", "chờ Trưởng phòng nghiệm thu", "Đã làm xong bản nháp."
  - `chua dat` — `KQ_CHUA_DAT` → chứa "0/2 tiêu chí", "Còn thiếu: Đủ; Đúng hạn".
  - `co cau hoi` — `kq.cau_hoi: ['Dùng cho ai?']` → thêm dòng `Hỏi lại` chứa "Dùng cho ai?".
  - `vuong` — `kq.vuong: 'Thiếu số liệu'` → `Khó khăn` chứa "Thiếu số liệu" và mã phiếu Đề xuất.
  - `goi Claude loi` — `ANTHROPIC_BASE_URL` trỏ cổng đóng → `Khó khăn` chứa lý do lỗi.
  - `cham tran` — `tran.ngay_vnd: 0` (như `ai-chi-phi.test.js`) → `Khó khăn` chứa "Chạm trần" và "chờ CEO".
  - `tom tat dai bi cat` — `tom_tat` 1000 ký tự → `ghi_chu.length ≤ 2000` và chứa "…".
- [ ] **Step 2:** chạy → FAIL.
- [ ] **Step 3:** Cài đặt tại các nhánh đã có trong `chayAI` (lỗi, xong-nhưng-đổi-trạng-thái bỏ qua, vướng, nộp đủ, nộp thiếu), `danhDauChamTran`, và hai nhánh "AI không chạy" trong `batDauAI`. Người ghi: `p.nguoi_nhan`. Phản hồi ghi trước `ghiXong()` thì nhận cùng chú thích "Quy định đã nạp" — chấp nhận.
- [ ] **Step 4:** `node --test test/*.test.js` → PASS.
- [ ] **Step 5:** Commit `feat(mo-hinh-3d): chuyên viên AI tự báo kết quả và khó khăn`.

### Task 3: Nhãn "tự động", cập nhật đặc tả

**Files:**
- Modify: `apps/mo-hinh-3d/muc-tieu.js:185-188` (thêm `tu_dong: !!k.tu_dong` vào đối tượng phản hồi)
- Modify: `apps/mo-hinh-3d/public/dieu-hanh.html` (dòng ~304 và ~310), `apps/mo-hinh-3d/public/phong.html` (nhật ký phiếu, dòng có `class="ph-log"`)
- Modify: `apps/mo-hinh-3d/thiet-ke/buong-dieu-hanh-ceo.md` quy tắc 2
- Test: `apps/mo-hinh-3d/test/tu-phan-hoi.test.js`, `test/trang.test.js`

- [ ] **Step 1: Kiểm thử thất bại:** `GET /api/muc-tieu/<ma>` sau khi giao mục tiêu → `phan_hoi[0].tu_dong === true`; `trang.test.js`: `dieu-hanh.html` và `phong.html` chứa `tu_dong` và chữ "tự động", script vẫn hợp lệ.
- [ ] **Step 2:** chạy → FAIL.
- [ ] **Step 3:** Cài đặt nhãn `<span class="tag">tự động</span>` cạnh loại phản hồi. Quy tắc 2 sửa thành: "Phản hồi tự động (`tu_dong: true`) do Agent của phòng ghi được tính. Nhận/bắt đầu tự động không tính."
- [ ] **Step 4:** `node --test test/*.test.js` → PASS; `node van-hanh/kiem-tra.js` (ở gốc repo, nếu có) không thêm lỗi.
- [ ] **Step 5:** Commit `feat(mo-hinh-3d): nhãn phản hồi tự động; cập nhật quy tắc im lặng`. Push `feat/doi-quan-ai`.
