# VietNova · Kiểm định dự báo doanh thu và dòng tiền 13 tuần

**Phạm vi**. Số tiền là triệu đồng. Mô hình doanh thu dùng 36 tháng giả lập FY2023–2025. Lịch dòng tiền dùng khoản thu, chi và số dư từ mô hình 2026. Không chuyển trực tiếp doanh thu tháng thành tiền mặt. Dữ liệu gốc được giữ trong tệp, không gọi API và không dùng macro.

## Quy trình áp dụng

1. Mở rolling-forecast.xlsx bằng Excel Desktop. Tại Review, nhập ngày chốt vào C9. Ngày 0 tương ứng 31/12/2025, ngày 90 là 31/03/2026. Khoảng thời gian 91 ngày sau chốt được xếp thành 13 tuần liên tiếp. Đây là bản phát lại theo dữ liệu có sẵn của quý I. Muốn đi xa hơn cần bổ sung giao dịch đã khóa và kế hoạch đủ 91 ngày.
2. So sánh dự báo LATE14 với COMBINED giả lập trong History. Các tuần tương lai để trống. Nếu giữa tuần, cột L ghi số ngày quan sát và sai số được chấm đến ngày chốt. Ví dụ tại ngày 90, kỳ cuối chỉ có 6 ngày. Khi chưa có quan sát, bỏ qua các chỉ số sai số.
3. Ở ngày 0–89, dự báo mới bắt đầu từ tiền và dư vay đã biết tại mốc, tiếp tục lịch thu chi của LATE14. Từ ngày 90 dùng bản cập nhật Q2 với hạn mức 4.500. Ngày 0 dùng hạn mức 2.500. Thử giảm tỷ lệ thu ở F9 còn 85% và tăng hệ số trả ở I9 lên 110%. Khi khôi phục, đặt cả hai về 100%.
4. Đọc Daily để tìm đáy ngày. Tỷ lệ thu thấp hơn chỉ giảm dòng vào trong cửa sổ, không dự báo ngày bù hoặc xóa nợ. Thuế, lãi, phí và lịch trả gốc theo bản khóa. Muốn tính lại lãi vay và tác động lên báo cáo tài chính, dùng mô hình VietNova tích hợp. Không ghi khoản tài trợ giả định thành tiền đã cam kết.
5. Xem Sales và Horizon để chọn phương pháp doanh thu theo thời hạn. Tại Series, thay I45:I56 để ghi điều chỉnh quản trị ±50% trên từng tháng 2026. Cột J là dự báo sau điều chỉnh. Đổi ô nhập không sửa dự báo ETS trước điều chỉnh. Nếu cần lưu quyết định, ghi ngày, lý do, người duyệt, lưu bản chốt chỉ đọc trước kỳ và chấm lại bằng actual đã xác nhận.
6. Xem Audit. 13 kiểm tra cần đạt. Chỉ số PASS là kiểm tra kỹ thuật. Nó không chứng minh dữ liệu là thực, hay đủ nguồn vốn cho hoạt động.

## Đối chiếu tài liệu và thiết kế

| Nguồn đã đọc | Áp dụng | Điều chỉnh cho tình huống này |
|---|---|---|
| [Microsoft • Forecast Sheet](https://support.microsoft.com/en-au/excel/create-a-forecast-in-excel-for-windows) | Dùng lịch sử đều kỳ, tách dữ liệu sau thời điểm dự báo, mùa vụ năm 12 tháng | Tối thiểu 24 tháng học. Dùng chỉ số tháng tăng đều. So thêm ba mốc đơn giản |
| [Microsoft • FORECAST.ETS.CONFINT](https://support.microsoft.com/en-us/excel/functions/forecast-ets-confint-function) | Bán kính của dải 95% quanh giá trị dự báo | Cận dưới chặn tại 0, dải giữ nguyên theo ETS. Dùng Desktop vì hàm không hỗ trợ Excel web |
| [Hyndman và Athanasopoulos • Cross-validation](https://otexts.com/fpp3/tscv.html) | Dịch dần mốc dự báo, chấm các tầm riêng | Mỗi tầm dùng cùng tháng đích cho cả bốn phương pháp. Không chọn trước kết quả thắng |
| [ICAEW • Twenty principles](https://www.icaew.com/technical/technology/excel-community/20-principles-for-good-spreadsheet-practice-2024-edition) | Tách nguồn, giả định, phép tính, đầu ra và kiểm soát | Ghi nguồn cục bộ, có thể truy ô, thử đổi giả định và kiểm tra sai số số dư |
| [Wall Street Prep • 13-week model](https://www.wallstreetprep.com/knowledge/demystifying-the-13-week-cash-flow-model-in-excel/) | Thu và chi trực tiếp theo tuần | Mô phỏng theo ngày để phát hiện thiếu tiền giữa tuần |
| [Smartsheet • Cash flow forecast templates](https://www.smartsheet.com/content/cash-flow-forecast-templates) | Đọc cấu trúc và công thức của ba workbook bên dưới | Tạo thiết kế mới với kỳ đã khóa, dự báo tiếp nối, chênh lệch, vay và sàn theo ngày |

### Ba mẫu Excel tham khảo

- [Mẫu 12 tháng](https://www.smartsheet.com/sites/default/files/2020-06/IC-12-Month-Cash-Flow-Forecast-10846.xlsx). Quan sát cặp cột ước tính và thực tế ở hàng 5, cách nối số cuối ở hàng 38 với số đầu ở hàng 6.
- [Mẫu dòng tiền tháng](https://www.smartsheet.com/sites/default/files/2020-06/IC-Cash-Flow-Forecast-10846.xlsx). Đối chiếu số dư đầu H7 và cuối H40 theo từng tháng.
- [Mẫu dòng tiền ngày](https://www.smartsheet.com/sites/default/files/2020-06/IC-Daily-Cash-Flow-Forecast-10846.xlsx). Kiểm tra cách lấy số dư cuối hàng 78 sang đầu hàng 8 kỳ sau.

Các tệp mẫu chỉ dùng để tham khảo. Không nhúng hoặc phân phối lại trong repo.

## Cách đọc kết quả

WAPE là tổng sai số tuyệt đối chia tổng giá trị quan sát. MAE dùng triệu VND. Bias = dự báo − thực tế, dương là dự báo cao. Mô hình cùng kỳ lấy giá trị tháng đích năm trước. TB3 giữ mức trung bình 3 tháng cuối đã biết, Trend 12 ngoại suy đường thẳng từ 12 quan sát trước mốc, ETS dùng toàn bộ lịch sử trước mốc với mùa vụ 12.

Không so trực tiếp WAPE trong workbook này với bảng forecast-comparison.csv của bản gốc. Bản gốc chấp nhận mốc học từ 12 tháng. Bài so có ETS yêu cầu ít nhất 24 tháng, do đó dùng ít kỳ kiểm tra hơn. Khoảng dự báo 95% chưa được đo tỷ lệ bao phủ thực nghiệm. Chưa đủ dữ liệu để xác nhận độ chính xác cả 12 tháng kế tiếp.

| Dự báo trước | Kỳ chấm | Cùng kỳ | TB3 | Trend 12 | ETS 12 |
|---|---:|---:|---:|---:|---:|
| 1 tháng | 12 | 11,19% | 7,43% | 9,48% | 1,63% |
| 3 tháng | 10 | 10,96% | 9,58% | 12,23% | 1,89% |
| 6 tháng | 7 | 11,02% | 12,81% | 13,37% | 1,86% |

Đề xuất dùng ETS làm mốc đối chiếu cho bộ mô phỏng, sau đó so với dự báo Sales đã chốt. Không suy ra tầm 6 tháng tốt hơn tầm 3 tháng vì bộ tháng đích thay đổi. Chỉ dùng kết quả như bài thực hành. Gate A vẫn mở.

**Biên bản kiểm tra.** Excel Desktop tính lại, đóng và mở lại. Đối chiếu 8 ngày chốt × 2 giả định × 91 ngày × 3 biến gồm số dư, vay và thiếu hụt. Kiểm tra thay đổi doanh thu tháng cuối không đổi các dự báo trước đó. Thử ngày chốt 91 làm bảng Audit báo lỗi. Xem [16 lần chạy](rolling-tests.csv).

