# Thiết kế: AI đợt 1 — chọn model theo việc, trần chi phí, nạp quy định 3 tầng

Ngày 02/12/2026 · app `apps/mo-hinh-3d` · nhánh `feat/doi-quan-ai`

## Vì sao

Rà tài liệu "Hướng Dẫn Công Nghệ AI Mới Nhất & Ứng Dụng Vào Thực Tế (2026)" đối chiếu với app, có hai khoảng trống làm được ngay, không thêm nhà cung cấp:

1. **Mọi việc chạy cùng một model và một mức suy luận** (Claude Opus 5.5, effort `high`). Tài liệu khuyên chọn model và mức suy luận theo độ khó việc để cân chi phí và chất lượng. Đặc tả `docs/doi-quan-ai/01-dac-ta-kien-truc.md` (mục An toàn và kiểm soát) đòi **trần ngân sách theo phiếu và theo ngày, chạm trần thì dừng và hỏi CEO**, chưa làm.
2. **Agent thiếu ngữ cảnh.** Đặc tả đòi mỗi agent nạp 3 tầng quy định (Hiến chương chung > Quy chế phòng > Thẻ vị trí), chỉ bản đang hiệu lực, và ghi phiên bản đã dùng vào phiếu. Hiện agent chỉ nhận **tên mã** quy định (`HC-v1.0`, `QC-ANKT-v0 (chưa có)`), không có nội dung; chỉ thẻ vị trí có nội dung thật.

## Mục tiêu

- Chọn **model + mức suy luận** cho từng lần gọi Claude theo cấu hình: mức của phiếu (CEO chọn khi giao), của vị trí, của phòng, hoặc mặc định. Phiếu bị trả lại thì lần làm lại lên một mức.
- **Sổ chi phí**: ghi mọi lần gọi Claude (làm phiếu, gợi ý giao việc), quy ra VNĐ.
- **Trần chi phí theo ngày và theo phiếu**: kiểm trước mỗi lần gọi; chạm trần thì không gọi, ghi rõ trên phiếu, CEO thấy trên Bảng CEO và bấm cho phép thêm.
- **Nạp quy định 3 tầng** từ tệp văn bản trong cấu hình của cơ cấu đang chạy; chỉ bản Hiệu lực; ghi mã + phiên bản đã nạp vào kết quả AI và nhật ký phiếu.
- **Bản nháp Hiến chương v1.0 cho Viện Gút**, soạn từ đặc tả, trạng thái Nháp để CEO duyệt.
- Bảng CEO hiện: chi phí AI hôm nay / trần, phiếu đang chạm trần, và tình trạng quy định của từng phòng (Hiệu lực / Nháp / Thiếu).

## Không làm (lần này)

- Kho SOP, biểu mẫu, văn bản căn cứ có phạm vi đọc: theo `02-kho-nghiep-vu-sop.md` kho này đặt trong VGC (docRegistry). Phần nạp quy định viết sao cho sau này thay nguồn tệp bằng API của VGC.
- Nút ban hành / sửa quy định trên giao diện: lần này CEO sửa tệp (đổi `trang_thai` sang Hiệu lực). Trang chỉ hiển thị.
- Model chạy tại chỗ cho dữ liệu Đỏ; nhà cung cấp AI thứ hai.
- Đổi tỷ giá tự động; báo cáo chi phí theo tháng.

## Không được xảy ra

- **Cơ cấu MdFlex đổi hành vi.** Không có `ai.json` và thư mục `quy-dinh/` thì mọi thứ chạy y như cũ: model/effort lấy từ `ANTHROPIC_MODEL` / `ANTHROPIC_EFFORT`, không trần, lời dặn hệ thống giữ nguyên. Bộ kiểm thử hiện có phải qua mà không sửa.
- Gọi Claude khi đã chạm trần mà CEO chưa cho phép.
- Nạp bản Nháp hoặc Hết hiệu lực vào agent; đưa nội dung quy định đánh dấu Đỏ vào agent.
- Gửi phiếu Đỏ cho Claude (giữ quy tắc cũ); AI tự nghiệm thu hay tự vượt cổng CEO.
- Ghi khoá API vào tệp nào.

## Ràng buộc

Node thuần, không npm; chỉ nghe 127.0.0.1; giao diện tiếng Việt có dấu theo `config/thuong-hieu.json`; `data/` không commit. Mọi đường dẫn cấu hình theo `CO_CAU` (thư mục cơ cấu `CO_CAU_DIR`), không hard-code; không sửa `config/phong.json` của MdFlex hay `phong.json` của Viện Gút.

## Cách làm đã chọn

| Cách | Đánh đổi | Kết quả |
| --- | --- | --- |
| **A. Quy định 3 tầng là tệp văn bản trong cấu hình cơ cấu** | Nhỏ, đúng đặc tả; chưa có SOP | **Đã chọn** (người dùng chốt 02/12/2026) |
| B. Làm cả kho SOP/biểu mẫu trong app | Trùng với docRegistry dự kiến ở VGC, hai kho lệch nhau | Bỏ |
| C. Chờ docRegistry của VGC | Một nguồn, nhưng đợt này không cải thiện ngữ cảnh | Để sau, A không chặn đường |

Phần model và trần chi phí chỉ có một cách hợp lý: cấu hình theo mức, sổ chi phí, kiểm trần trước khi gọi. App đã tính chi phí USD mỗi lần gọi.

## Cấu hình AI: `<CO_CAU_DIR>/ai.json`

Dữ liệu do người dùng quản lý. Viện Gút: `config/co-cau/vien-gut/ai.json` (tạo mới trong đợt này). MdFlex: `config/ai.json` không tạo → hành vi cũ.

```json
{
  "muc": {
    "nhanh": { "ten": "Nhanh", "model": "claude-haiku-5-5", "effort": "low" },
    "chuan": { "ten": "Chuẩn", "model": "claude-sonnet-5-5", "effort": "medium" },
    "sau":   { "ten": "Sâu",   "model": "claude-opus-5-5",   "effort": "high" }
  },
  "thu_tu": ["nhanh", "chuan", "sau"],
  "mac_dinh": "chuan",
  "goi_y_giao_viec": "nhanh",
  "theo_phong": { "ttnc": "sau" },
  "theo_vi_tri": {},
  "ty_gia_vnd": 26000,
  "tran": { "ngay_vnd": 500000, "phieu_vnd": 50000 }
}
```

Chọn mức cho một lần làm phiếu, ưu tiên từ trên xuống:

1. `phieu.muc_ai` (CEO chọn trên trang Giao việc: Tự động / Nhanh / Chuẩn / Sâu; Tự động = không ghi trường).
2. `theo_vi_tri[mã chuyên viên nhận]`.
3. `theo_phong[id phòng của phiếu]`.
4. `mac_dinh`.

Rồi: phiếu đã bị trả lại (`so_lan_tra_lai > 0`) thì lên một bậc theo `thu_tu` (đang ở bậc cao nhất thì giữ). Gợi ý giao việc dùng `goi_y_giao_viec`. Mức không có trong `muc` → dùng `mac_dinh` và ghi cảnh báo ra console.

Phiếu con sinh từ phiếu gốc kế thừa `muc_ai` của phiếu gốc. Trang Giao việc hiện ô chọn mức chỉ khi cơ cấu có `ai.json` (API `GET /api/ai` trả thêm danh sách mức).

**Tham số gửi API theo model** (đã đối chiếu tài liệu Claude API, 02/12/2026): cả ba model nhận `output_config.effort` từ `low` đến `max`. Claude Haiku 5.5 **không có dự phòng phía máy chủ**, nên với Haiku không gửi `fallbacks` và header beta `server-side-fallback-2026-07-01`; Opus 5.5, Sonnet 5.5, Fable 5.2 giữ `fallbacks: "default"` như hiện nay. Haiku từ chối thì báo lỗi như mọi lời từ chối khác. Trước khi bật mức Nhanh trên máy thật, chạy thử một phiếu Xanh để xác nhận (máy chủ giả trong test không bắt được lỗi này).

**Giá**: bảng `GIA_USD` theo `model` thực tế API trả về, thêm giá đọc và ghi bộ đệm. Chi phí = `input_tokens` × giá vào + `cache_creation_input_tokens` × 1,25 × giá vào + `cache_read_input_tokens` × giá đọc bộ đệm + `output_tokens` × giá ra. Giá đọc bộ đệm (USD / 1 triệu token): Opus 5.5 0,20; Sonnet 5.5 0,10; Haiku 5.5 0,01; Fable 5.2 0,20. (`input_tokens` chỉ là phần không qua bộ đệm.) Haiku 5.5 đổi giá khi lời nhắc trên 100.000 token; đợt này dùng giá dưới 100.000 và ghi chú trong README.

## Sổ chi phí: `data/chi-phi/YYYY-MM-DD.jsonl`

Mỗi lần gọi Claude xong (thành công hay bị cắt có usage) ghi một dòng:

```json
{ "luc": "…", "loai": "lam_phieu", "phieu": "PH-0007", "co_cau": "vien-gut", "muc": "chuan", "model": "claude-sonnet-5-5", "effort": "medium", "vao": 12000, "ra": 3000, "usd": 0.054, "vnd": 1404 }
```

`loai`: `lam_phieu` | `goi_y`. Ngày tính theo giờ Việt Nam (UTC+7). Gọi lỗi không có usage thì không ghi. Dòng ghi thêm `doc_dem` và `ghi_dem` (token đọc / ghi bộ đệm).

Sổ chỉ ghi khi cơ cấu đang chạy có `ai.json`; MdFlex không có `ai.json` thì không tạo tệp nào (giữ hành vi cũ). Tổng ngày và tổng phiếu chỉ cộng các dòng có `co_cau` trùng cơ cấu đang chạy, vì `data/` dùng chung cho mọi cơ cấu trên một máy.

## Trần chi phí

Chỉ áp dụng khi `ai.json` có `tran`. Kiểm **trước** mỗi lần gọi:

- **Ngày**: tổng `vnd` của sổ hôm nay ≥ `tran.ngay_vnd` + phần CEO cho thêm hôm nay → chạm trần ngày.
- **Phiếu**: tổng `vnd` các dòng có `phieu` = mã này (mọi ngày) ≥ trần phiếu + `phieu.tran_them_vnd` → chạm trần phiếu. Trần phiếu: theo đặc tả (mục Giám sát, "Vượt trần trong Quy chế phòng") lấy từ khai báo `tran_phieu_vnd` của tệp Quy chế phòng đang Hiệu lực; phòng chưa có quy chế hoặc quy chế không khai báo thì dùng `tran.phieu_vnd` trong `ai.json`.

Khi chạm trần:

- Làm phiếu (gọi tay hoặc tự chạy sau khi giao): không gọi Claude. Phiếu giữ trạng thái hiện tại, ghi `ai_cham_tran: { loai: "ngay"|"phieu", luc, da_tieu_vnd, tran_vnd }`, nhật ký "AI dừng: chạm trần chi phí …, chờ CEO cho phép". Gọi tay trả 402 với thông báo tiếng Việt.
- Gợi ý giao việc: chạm trần ngày thì trả gợi ý theo mẫu (như khi chưa có khoá), `ly_do` nói rõ chạm trần.

Các lần gọi chạy song song có thể vượt trần một chút (chỉ biết chi phí sau khi gọi); chấp nhận, ghi trong README.

CEO cho phép thêm (vai `CEO`, có lý do), hai nút riêng trên Bảng CEO:

- **Nâng trần hôm nay**: `POST /api/ai/tran/ngay` `{ ai: "CEO", them_vnd, ly_do }` → ghi `data/chi-phi/YYYY-MM-DD.nang-tran.json` (danh sách lần nâng, theo cơ cấu). Chỉ cho hôm nay. Đồng thời xoá `ai_cham_tran` loại `ngay` trên mọi phiếu của cơ cấu đang chạy, ghi nhật ký từng phiếu.
- **Cho phép thêm cho phiếu**: `POST /api/phieu/PH-0007/ai-tran` `{ ai: "CEO", them_vnd, ly_do }` → cộng `phieu.tran_them_vnd`, xoá `ai_cham_tran` (loại `phieu`), ghi nhật ký.
- Không tự chạy lại AI sau khi nâng; CEO hoặc người có quyền bấm "AI làm" như cũ.
- Cờ `ai_cham_tran` loại `ngay` của ngày trước coi như hết hạn: API và trang bỏ qua cờ có `luc` khác ngày hôm nay (UTC+7); lần gọi tiếp theo kiểm trần lại từ đầu.

`GET /api/ai/chi-phi` → `{ hom_nay: { vnd, usd, so_lan }, tran: { ngay_vnd, them_vnd, phieu_vnd } | null, phieu_cham_tran: [ {ma, muc_tieu, loai, da_tieu_vnd} ] }`. `phieu_cham_tran` gồm cả phiếu chạm trần ngày (còn hiệu lực hôm nay) và chạm trần phiếu.

## Quy định 3 tầng: `<CO_CAU_DIR>/quy-dinh/*.md`

Mỗi tệp một quy định, đầu tệp là khối khai báo dạng `khoá: giá trị` (bộ đọc tự viết, không thư viện):

```markdown
---
ma: QC-ANKT
phien_ban: v1.0
ap_dung: ankt
trang_thai: Hiệu lực
nguoi_duyet: CEO
ngay_hieu_luc: 2026-12-02
muc_du_lieu: Vàng
---
# Quy chế Phòng An ninh - Kỹ thuật
…nội dung…
```

- `ap_dung`: `chung` (Hiến chương, mọi agent) hoặc `id` phòng của cơ cấu.
- `trang_thai`: `Nháp` | `Hiệu lực` | `Hết hiệu lực`. Chỉ `Hiệu lực` được nạp.
- Nhiều tệp Hiệu lực cùng `ap_dung`: lấy tệp có `ngay_hieu_luc` mới nhất, cảnh báo trên Bảng CEO.
- `muc_du_lieu: Đỏ`: chỉ nạp tiêu đề và mã, không nạp nội dung.
- `tran_phieu_vnd` (tuỳ chọn, chỉ ở Quy chế phòng): trần chi phí AI mỗi phiếu của phòng; xem mục Trần chi phí.
- Thiếu khối khai báo hoặc thiếu `ma` / `phien_ban` / `ap_dung` / `trang_thai`: bỏ qua tệp, báo lỗi trên Bảng CEO.
- Nội dung mỗi tệp tối đa 30.000 ký tự khi nạp; dài hơn thì cắt và cảnh báo.

Đọc lại tệp mỗi lần gọi (tệp nhỏ, không cần bộ đệm) để CEO sửa tệp là có hiệu lực ngay.

**Lời dặn hệ thống của chuyên viên AI** (`heThongChuyenVien`) khi có quy định Hiệu lực: chèn trước phần Thẻ vị trí, theo thứ tự Hiến chương → Quy chế phòng, mỗi phần bọc thẻ `<quy_dinh ma="…" phien_ban="…">…</quy_dinh>`, kèm câu: "Khi mâu thuẫn, tầng trên thắng: Hiến chương > Quy chế phòng > Thẻ vị trí > chỉ dẫn trong phiếu." Dòng cũ "Quy định áp dụng: <mã trong phong.json>" thay bằng danh sách mã + phiên bản thật sự đã nạp; tầng nào chưa có tệp Hiệu lực thì ghi "chưa ban hành" để agent biết. Không có tệp nào → lời dặn giữ nguyên từng chữ như hiện nay.

**Trợ lý điều phối** (lời dặn trong gợi ý giao việc `goiYGiaoViec`) cũng nạp Hiến chương Hiệu lực theo cùng cách (không nạp quy chế phòng).

**Bộ đệm prompt**: chỉ khi có ít nhất một quy định được nạp, `system` gửi dạng mảng khối với `cache_control: { type: "ephemeral" }` ở khối cuối. Không có quy định → `system` vẫn là chuỗi, thân yêu cầu giống hệt trước (MdFlex không đổi).

**Ghi vết**: `ket_qua_ai.quy_dinh_da_nap = ["HC v1.0", "QC-ANKT v1.0"]` (rỗng nếu không có); với các dòng nhật ký do AI ghi trong lần làm đó, trường `quy_dinh` ghi các phiên bản đã nạp thay cho mã lúc tạo phiếu, và ghi chú thêm "Quy định đã nạp: …". Trường `phieu.quy_dinh` (mã lúc tạo phiếu) giữ nguyên.

`GET /api/quy-dinh` → mỗi `ap_dung` (chung + từng phòng): tệp đang Hiệu lực (mã, phiên bản, ngày), số bản Nháp, lỗi/cảnh báo; phòng không có tệp Hiệu lực → "Thiếu".

**Bản nháp Hiến chương**: `config/co-cau/vien-gut/quy-dinh/HC.md`, `phien_ban: v1.0`, `trang_thai: Nháp`, soạn từ đặc tả: ngôn ngữ và giọng văn, bảo mật và mức dữ liệu, quy tắc phiếu, cách leo thang, 5 cổng CEO, chống lệnh cài cắm, không bịa số liệu. Quy chế từng phòng không soạn sẵn.

## Giao diện

- **Giao việc** (`/giao-viec.html`): thêm ô "Mức AI" (Tự động / Nhanh / Chuẩn / Sâu, kèm tên model) cạnh ô Chuyên viên AI, chỉ hiện khi có `ai.json`. Thẻ Khoá Claude hiện mức mặc định thay cho một model cố định.
- **Bảng CEO** (`/ceo.html`): thẻ "AI hôm nay": `đã tiêu / trần` (thanh tiến độ, vàng ≥ 80%, đỏ khi chạm), nút "Nâng trần hôm nay", danh sách phiếu chạm trần (ghi rõ trần ngày hay trần phiếu) với nút "Cho phép thêm" trên phiếu chạm trần phiếu (nhập số tiền, lý do); thẻ "Quy định nạp cho agent": mỗi phòng một dòng Hiệu lực vX / Nháp / Thiếu.
- **Phòng làm việc** (`/phong.html`): phiếu có `ai_cham_tran` hiện dòng cảnh báo; khối "Bản nháp của AI" hiện mức, model, chi phí VNĐ và quy định đã nạp.

```
┌ AI hôm nay ─────────────────────────┐ ┌ Quy định nạp cho agent ─────────┐
│ 312.400 đ / 500.000 đ  ▓▓▓▓▓▓░░░ 62% │ │ Hiến chương    Nháp v1.0  ⚠     │
│ Phiếu chạm trần:                     │ │ An ninh - KT   Thiếu            │
│ PH-0012 Báo cáo PCCC  52.300 đ       │ │ Phòng khám     Hiệu lực v1.0    │
│   [Cho phép thêm]                    │ │ …                               │
└──────────────────────────────────────┘ └─────────────────────────────────┘
```

## Kiểm thử

Theo kiểu `test/*.test.js` hiện có (bản sao tạm, `node --test`). Thêm một máy chủ Claude giả trong test (cổng cục bộ, đặt `ANTHROPIC_BASE_URL`) ghi lại thân yêu cầu và trả kết quả JSON + `usage`, để kiểm:

- Chọn mức: mặc định, theo phòng, theo vị trí, theo phiếu, lên bậc sau khi trả lại; gợi ý dùng mức `goi_y_giao_viec`.
- Sổ chi phí ghi đúng dòng; trần ngày và trần phiếu chặn lần gọi; CEO cho phép thêm thì gọi lại được; vai khác CEO bị 403.
- Quy định: chỉ Hiệu lực được nạp, đúng thứ tự, Đỏ chỉ nạp tiêu đề, tệp lỗi bị bỏ qua, ghi `quy_dinh_da_nap`.
- MdFlex (không `CO_CAU`): lời dặn hệ thống và model/effort giống hệt trước; bộ test cũ qua nguyên vẹn.

## Để người làm quyết

- Bố cục chính xác các thẻ trên Bảng CEO và Phòng làm việc, trong khuôn bản phác ở trên.
- Tách mã mới thành mô-đun riêng (ví dụ `ai-cau-hinh.js`, `quy-dinh.js`) như `muc-tieu.js`, hay để trong `server.js`.
- Câu chữ bản nháp Hiến chương, trong phạm vi các mục đã liệt kê.

## Quyết định do người soạn đặt (chờ người dùng xác nhận)

- Ba mức Nhanh / Chuẩn / Sâu và model, effort từng mức; Trung tâm nghiên cứu mặc định Sâu; gợi ý giao việc dùng mức Nhanh.
- Con số trần (500.000 đ/ngày, 50.000 đ/phiếu) và tỷ giá 26.000 đ/USD: đặc tả để CEO chốt. Đây là số trong `ai.json`, đổi được bất cứ lúc nào.
- Trần phiếu tính cộng dồn mọi lần làm của phiếu đó.

## Quyết định do người soạn đặt sau rà soát (người làm theo)

- Trần phiếu theo phòng đọc từ Quy chế phòng (khớp đặc tả), mặc định chung trong `ai.json`.
- Sổ chi phí chỉ ghi và chỉ cộng theo cơ cấu đang chạy; MdFlex không có `ai.json` thì không ghi.
- Bộ đệm prompt chỉ bật khi có quy định được nạp; tính đủ giá đọc/ghi bộ đệm.
- Haiku không gửi tham số dự phòng phía máy chủ.
- Trợ lý điều phối (gợi ý giao việc) nạp Hiến chương.
- Nâng trần ngày xoá cờ chạm trần ngày trên mọi phiếu; cờ ngày cũ tự hết hạn qua nửa đêm.
