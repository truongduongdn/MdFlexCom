# Agent tự phản hồi khi nhận phiếu và khi làm xong

Ngày: 05/12/2026 · Trạng thái: CEO đã duyệt, đã cài đặt

## Vì sao

CEO nhìn Buồng điều hành để biết từng phòng **đã nhận việc chưa, làm đến đâu, có vướng gì không**. Hiện các Agent tự nhận phiếu và Claude có thể làm ra bản nháp, nhưng không ai ghi "Phản hồi". Vì vậy Buồng điều hành báo "im lặng" kể cả khi việc đã có kết quả.

## Mục tiêu

- Khi phòng nhận phiếu: Trưởng phòng AI tự ghi phản hồi "Đã nhận, đang xử lý".
- Khi chuyên viên AI làm xong hoặc không làm được: tự ghi phản hồi nói rõ kết quả hoặc lý do.
- Phản hồi tự động hiện trên Buồng điều hành như phản hồi thường và được tính khi xét "im lặng".

## Không làm

- Không có báo cáo định kỳ hằng ngày, vì phản hồi khi không có việc mới làm nhãn im lặng mất ý nghĩa.
- Không gọi thêm Claude, không phát sinh chi phí mới.
- Không đổi quy tắc im lặng (48 giờ).

## Cách đã chọn: A, phản hồi theo sự kiện

Nội dung phản hồi lấy từ việc đã xảy ra. Ngoài cách A còn hai cách đã cân nhắc và bỏ:

- **B. Báo cáo hằng ngày:** báo cáo "chưa có gì mới" vẫn làm nhãn im lặng xanh, nên bỏ.
- **C. Claude viết câu xác nhận:** tốn thêm phí mỗi phiếu, nên để sau.

Câu xác nhận ghi lúc nhận chỉ che 48 giờ đầu, khi phiếu chưa đủ tuổi để bị báo im lặng. Sau đó phòng vẫn phải có báo cáo thật, nên nhãn im lặng vẫn có tác dụng.

## Các sự kiện và phản hồi

Mọi phản hồi ghi vào `nhat_ky` dạng `{ hanh_dong: "Phản hồi", loai, ghi_chu, ai, luc, tu_dong: true }`. Không đổi trạng thái phiếu.

| Sự kiện | Ai ghi, trên phiếu nào | Loại | Nội dung |
|---|---|---|---|
| Trợ lý điều phối giao phiếu cho phòng (`phanPhoi`) | Trưởng phòng AI, trên phiếu Trợ lý → Trưởng phòng | Báo cáo tiến độ | "Đã nhận phiếu, đang xử lý. Người làm: <mã> (chuyên viên AI / người thật). Hạn: <dd/mm/yyyy>. Claude làm ngay: có / không." |
| Claude nộp bản nháp đạt đủ tiêu chí | Chuyên viên, trên phiếu của mình | Báo cáo tiến độ | "Đã nộp bản nháp, đạt X/Y tiêu chí, chờ Trưởng phòng nghiệm thu. Tóm tắt: …" |
| Claude nộp bản nháp chưa đạt đủ | như trên | Báo cáo tiến độ | "Bản nháp đạt X/Y tiêu chí. Còn thiếu: <tiêu chí chưa đạt>. Tóm tắt: …" |
| Bản nháp có câu hỏi cần trả lời | như trên, thêm một dòng | Hỏi lại | danh sách câu hỏi |
| Claude báo vướng | như trên | Khó khăn | lý do vướng + mã phiếu Đề xuất đã sinh |
| Claude gọi lỗi, chạm trần chi phí, `ai.json` lỗi, không đọc được sổ chi phí | như trên | Khó khăn | lý do, kèm việc cần làm tiếp (ví dụ "chờ CEO nâng trần") |
| Phiếu Mức dữ liệu Đỏ (AI không được làm) | như trên, lúc phân phối | Khó khăn | "Dữ liệu Đỏ: không gửi Claude, cần người thật làm." |

Tóm tắt dài thì cắt còn khoảng 600 ký tự. Giới hạn 2000 ký tự của phản hồi vẫn áp dụng.

## Thay đổi khác

- Quy tắc 2 trong `buong-dieu-hanh-ceo.md` đổi thành: phản hồi tự động (`tu_dong: true`) do Agent của phòng ghi **được tính**. Nhận và bắt đầu tự động vẫn không tính.
- Buồng điều hành và Phòng làm việc gắn nhãn nhỏ "tự động" cạnh phản hồi tự động, để CEO phân biệt với phản hồi người thật viết.

## Để người làm tự quyết

- Câu chữ cụ thể của từng phản hồi, miễn giữ đủ các ý trong bảng.
- Đặt hàm ghi phản hồi chung ở đâu (gợi ý: `ghiPhanHoiTuDong(p, ai, loai, noiDung)` trong `server.js`).
- Kiểm thử: mỗi dòng trong bảng có một kiểm thử, dùng Claude giả như các kiểm thử AI hiện có.
