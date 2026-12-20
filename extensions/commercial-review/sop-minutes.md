# Biên bản S&OP giả lập • 52 tuần đầu 2026

**Phạm vi quyết định.** Ba họ sản phẩm × năm kênh, 15 tuyến cung ứng giả định. Họ sản phẩm cộng theo đơn vị, chưa quy đổi tương đương thể tích. Bài kiểm tra bổ sung này tách khỏi ngân sách hợp nhất và mô hình bán lẻ Anh. Dùng để quyết định lô thí điểm trước khi đưa lead time vào mô hình tổng.

**Số liệu có thể kiểm tra.** 36 tháng lịch sử. 12 dòng thiếu hàng CH02 tháng 4/2025 làm nhu cầu thật không quan sát được cho 3 họ. Loại 3 ô này khỏi chấm điểm, thay mốc cùng kỳ bị che khuất bằng trung bình ba quan sát hợp lệ gần nhất. Trong 177 dự báo một bước FY2025, WAPE mùa vụ là 11,24%, Sales giả định tăng 8% đạt 5,82%, phương án điều chỉnh đạt 4,90%. Chỉ dùng dữ liệu trước tháng dự báo. Điều chỉnh tăng trưởng bằng 4% cộng nửa tăng trưởng hai cửa sổ 12 tháng, chặn tăng trưởng quan sát trong khoảng 0–12%. Khi chưa đủ lịch sử dùng tăng trưởng trung tính. Đây là phép thử trên dữ liệu mô phỏng, không là bằng chứng Sales đã dự báo như vậy.

**Quy ước.** Dự báo theo ngày trong từng tháng được cộng về tuần 7 ngày, mô phỏng 364 ngày, phần còn lại chỉ dùng làm tín hiệu bổ sung. Đơn mới làm tròn lên theo bội 250, giới hạn công suất 112% nhu cầu bình quân tuần làm tròn theo lô. Tồn an toàn là 1,645 lần độ lệch chuẩn biến động tháng quy đổi theo tuần nhân căn bậc hai của 2 tuần chờ. Hàng nhập ghi AP, trả sau 4 tuần. Đơn đang đi đường không ghi AP. Hết hàng thì ghi nhận nhu cầu mất, không bán vượt. Hàng chậm dùng tiêu chí vượt 4 tuần dự báo, chưa quan sát trường hợp vượt trong các kịch bản. Chi phí và lợi nhuận theo mức bình quân từng tuyến FY2025. Giá trị triệu VND.

| Kịch bản | Đáp ứng | Lãi đóng góp | Đỉnh vốn tồn | Tiền trả NCC | AP cuối |
|---|---:|---:|---:|---:|---:|
| Plan | 99,14% | 19.643 | 1.182 | 50.788 | 5.171 |
| Cầu giảm 25% | 100,00% | 14.840 | 1.430 | 38.481 | 4.245 |
| Giao trễ 2 tuần, giữ quy tắc đặt cũ | 54,66% | 10.827 | 1.182 | 26.846 | 3.026 |
| Giảm tín hiệu đặt 15% | 98,70% | 19.557 | 1.182 | 50.521 | 5.171 |

**Quyết định.** Chưa duyệt áp dụng đại trà vì Plan thấp hơn ngưỡng 99,5%. Procurement xác nhận ETA trước mỗi lần đặt và cập nhật lead time nếu nhà cung cấp trễ. Sales kiểm tra đơn bị mất. Finance không coi khoản chi giảm do thiếu hàng là tiết kiệm. Rà lại vào tuần thứ tư sau thử nghiệm. Kiểm tra [sổ tuần](weekly-inventory.csv), [lịch PO](po-schedule.csv) và [phương án](sop-review.csv).

**Ngưỡng của kế hoạch tích hợp.** Giữ các biến khác ở BASE, yêu cầu PAT ≥ 1.000 triệu, phục vụ ≥ 99,5%, không có ngày dưới sàn. Theo [lưới thử](operating-boundaries.csv) bước 1 điểm phần trăm hoặc 1 ngày, tăng trưởng sản lượng từ 6% đến 10% đạt cả ba. Từ 11% thiếu công suất. Tăng giá vốn 2% làm PAT dưới ngưỡng, từ 8% thiếu tiền. Thu chậm 10 ngày là bước đầu tiên vi phạm thanh khoản. Đây là ngưỡng trên lưới, không phải điểm tối ưu liên tục.
