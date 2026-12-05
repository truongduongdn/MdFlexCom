# Tra cứu pháp lý qua NotebookLM — thiết kế ngắn

Ngày: 2026-12-05 · Trạng thái: đã duyệt (người dùng: "Đồng ý, làm theo thiết kế này"; chọn cách đăng nhập A)

## Vì sao

Người dùng giữ thư viện văn bản pháp lý y tế trên NotebookLM (sổ "Văn Bản Pháp lý Y Tế", ~246 nguồn) và tự cập nhật. Hệ thống vận hành cần hỏi được thư viện đó như một trợ lý pháp lý, nhận câu trả lời có trích dẫn nguyên văn để kiểm chứng nguồn. Đây là nền cho bộ công cụ kiểm tra bệnh án điện tử (làm sau, chờ nội dung mục g05).

## Mục tiêu / không làm / không được để xảy ra

- Mục tiêu: trang `/phap-ly.html` để người thật hỏi; trả lời kèm trích dẫn (tên văn bản + nguyên văn đoạn trích), mở được toàn văn nguồn; thẻ trạng thái kết nối trên `/ho-so.html`; ghi sổ câu hỏi vào `data/phap-ly/`.
- Không làm đợt này: chuyên viên AI tự hỏi; thêm/xoá nguồn trong sổ từ app; MdFlex (không có cấu hình thì ẩn).
- Không được: gửi dữ liệu mức Đỏ hay dữ liệu bệnh nhân lên Google; lưu phiên Google trong repo/config; chạy trên tài khoản Google cá nhân của người dùng; nghe ngoài 127.0.0.1.

## Ràng buộc

- Node thuần, không thêm npm. Gọi CLI `notebooklm` (notebooklm-py 0.8.6, cài bằng `uv tool`) qua `child_process.execFile`, không qua shell; câu hỏi gửi qua stdin (`--prompt-file -`) để tránh lỗi mã hoá tham số trên Windows; đặt `PYTHONUTF8=1`.
- Phiên Google nằm ở `~/.notebooklm/profiles/<profile>/`, ngoài repo. Đăng nhập bằng master token trên **tài khoản Google riêng cho thư viện** (sổ được chia sẻ quyền Người xem), hồ sơ `thu-vien`.
- Hỏi NotebookLM = gửi ra ngoài → chỉ chấp nhận yêu cầu từ trang trên máy này (`cungMay`) và dạng JSON, như các nút nâng trần.

## Các cách đã cân nhắc

1. API chính thức của Google — không có hỏi đáp (chỉ tạo sổ/thêm nguồn). Loại.
2. Thư mục gốc chung + Claude tự trả lời — không phải NotebookLM trả lời; người dùng muốn chính NotebookLM. Để dành cho đợt agent.
3. **notebooklm-py qua CLI (chọn)** — có hỏi đáp và trích dẫn nguyên văn; rủi ro: không chính thức, có thể hỏng khi Google đổi; phiên dễ mất nếu đăng nhập kiểu trình duyệt tự động → dùng master token trên tài khoản riêng.

## Thiết kế

- Cấu hình `config/co-cau/<cơ cấu>/phap-ly.json`: `{ "ten_so", "notebook_id", "profile" }`. Không có tệp → chức năng tắt (API trả `cau_hinh: false`). `profile` bắt buộc, không được là `default` (tránh chạy trên tài khoản cá nhân).
- Mô-đun `phap-ly.js` (thuần, tiêm được hàm chạy lệnh để kiểm thử):
  - `kiemNhayCam(text)` → danh sách lý do: CCCD/CMND (dãy 9 hoặc 12 số), số điện thoại VN, email, mã bệnh án/bệnh nhân/BHYT. Có lý do → từ chối 422, không gửi đi.
  - `trangThai()` → `auth check --test --json`: `ok` + email | `het_phien` | `chua_cai` | `loi`. Lưu đệm 30 giây.
  - `hoi(cauHoi)` → `ask -n <id> --new --json --prompt-file -` (mỗi câu hỏi một cuộc trò chuyện mới, chỉ xoá lịch sử của tài khoản thư viện); xếp hàng từng câu một; hết giờ 180 giây. Trả `{ tra_loi, trich_dan: [{ so, source_id, ten_nguon, nguyen_van }] }`; tên nguồn lấy từ `source list --json` (đệm 10 phút).
  - `docNguon(sourceId)` → `source fulltext <id> -n <nb> --json`: `{ ten, noi_dung }` (cắt 200.000 ký tự).
  - `dangNhapLai(email)` → mở `login --master-token --account <email>` tách tiến trình; người dùng tự đăng nhập trong cửa sổ mở ra.
- Máy chủ: `GET /api/phap-ly`, `POST /api/phap-ly/hoi`, `GET /api/phap-ly/nguon/:id`, `POST /api/phap-ly/dang-nhap` (ba cái sau chỉ từ máy này; POST phải JSON). Sổ ghi `data/phap-ly/YYYY-MM-DD.jsonl` (ngày giờ VN): `{ luc, cau_hoi, ok, so_trich_dan, loi }` — không ghi câu trả lời (tra lại trong NotebookLM).
- Giao diện: `/phap-ly.html` (ô hỏi, cảnh báo không dán dữ liệu bệnh nhân, câu trả lời với số trích dẫn bấm được, khung nguyên văn, nút xem toàn văn); thẻ "Thư viện pháp lý" trên `/ho-so.html` (trạng thái, tài khoản, sổ, nút Đăng nhập lại); liên kết từ đầu trang Hồ sơ và Giao việc.
- Kiểm thử: CLI giả (`NOTEBOOKLM_CMD` trỏ tới tệp `.js` chạy bằng node) trả JSON mẫu; không gọi Google.

## Để người xây quyết

Bố cục chi tiết trang, câu chữ thông báo, mẫu regex cụ thể (miễn bắt được các loại trên và không chặn số hiệu văn bản như "13/2025/TT-BYT", "Điều 12").
