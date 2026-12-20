# VietNova · Power BI Desktop

**15 trang · 60 KPI có biểu đồ nhỏ · 159 measure DAX**  
[Kiểm thử Desktop](bi-engine/desktop-validation.csv) · [Bản đồ measure](bi-engine/measure-map.csv) · [Truy vấn kiểm thử](bi-engine/queries.dax)

## Mở báo cáo

Giải nén toàn bộ gói vào một đường dẫn ngắn, ví dụ D:/VietNova. Giữ Finance.pbip, Finance.Report và Finance.SemanticModel cạnh nhau trong PowerBI. Mở **PowerBI/Finance.pbip** bằng Power BI Desktop và chọn **Home → Refresh** để nạp các bảng nhúng. Không cần kết nối đám mây, gateway hay đường dẫn tới máy của tác giả.

Chọn một **Scenario** trên từng trang. Mặc định là BASE khi không lọc. CUSTOM ban đầu giống BASE. Lựa chọn áp dụng trong phạm vi trang. Trên các trang theo tháng, chọn **Fiscal** bằng 2027 để so với cột D của Excel. Nếu bỏ lọc năm, số liệu bao gồm 24 tháng. Các biểu đồ nhỏ bên cạnh KPI dùng cùng measure với thẻ số. Trên trang 13, cột nhỏ so sánh các kịch bản và thẻ số thể hiện kịch bản đang chọn.

**Bài thử nhanh** · Chọn FY2027, BASE. Sales xấp xỉ 95.278,5 triệu đồng, EBITDA 3.935,7 và tiền cuối kỳ 1.200. Chuyển sang DOWNSIDE ở trang 09. Peak gap lên tới 11.758,9 triệu đồng. Đối chiếu trang 15 để phân biệt thiếu tiền với lỗi mô hình.

## Các trang tương ứng Excel

| Trang | Sheet | Cách đọc |
|---|---|---|
|01 Executive dashboard|Board|Doanh thu, EBITDA, CFO và tiền cuối kỳ.|
|02 Assumptions|Drivers|27 giả định cố định và dự báo. Tỷ lệ trong bảng là số thập phân. KPI tỷ lệ lấy trung bình tháng đang lọc.|
|03 Revenue forecast|Revenue|Năm kênh bán, biến động giá, sản lượng và cơ cấu.|
|04 Production cost|Cost|Giá vốn, cơ cấu chi phí và giá đơn vị bằng đồng.|
|05 Operating expenses|Opex|Phí thương mại, nhân sự, lương và SG&A.|
|06 Profit and loss|Income|Lợi nhuận, biên lợi nhuận và thuế.|
|07 Working capital|Capital|Công nợ, tồn kho và chu kỳ tiền.|
|08 Fixed assets|Assets|Đầu tư, khấu hao, thanh lý và giá trị còn lại.|
|09 Debt and liquidity|Funding|Dư nợ, lãi vay, hạn mức và thiếu hụt lớn nhất.|
|10 Balance sheet|Balance|Số dư cuối kỳ và nguồn vốn.|
|11 Cash flow|CashFlow|CFO trực tiếp và gián tiếp, CFI, CFF, tiền tự do.|
|12 13-week liquidity|Treasury|13 tuần tháng 7–9/2026 và ngày 30/09 để khớp quý. KPI tính cả ngày lẻ.|
|13 Scenario analysis|Risk|So sánh FY27 giữa 4 phương án, độ nhạy EBITDA theo giá bán và nguyên liệu.|
|14 Performance review|Review|So với ngân sách và dự báo trước đã cố định.|
|15 Model checks|Checks|13 kiểm tra theo tháng, số tháng lỗi và số tháng thiếu tiền.|

Đơn vị tiền là triệu đồng trừ giá đơn vị. Nguồn là mô phỏng. Kỳ tháng gồm H1 2026 thực hiện giả lập cố định và 18 tháng dự báo. FY25 là kỳ neo ở Excel. Power BI dùng chuỗi 2026–2027 và số so sánh cùng kỳ ở Revenue. Dòng phát sinh cộng theo kỳ, số dư lấy tháng đầu hoặc cuối, biên lợi nhuận tính từ tổng theo kỳ, sai lệch kiểm tra lấy trị tuyệt đối lớn nhất. Bảng Selection lọc qua measure, các bảng chi tiết theo tháng, tuần, giả định và cú sốc không nối trực tiếp để tránh nhân đôi quan sát.

## Cập nhật sau khi sửa Excel

Dữ liệu là ảnh chụp từ Excel đã tính lại. Refresh trong Power BI đọc bảng nhúng. Để chuyển thay đổi mới từ Excel, cần Windows, Excel Desktop, Python và pywin32. Giữ cấu trúc sheet và địa chỉ ô của VietNova.xlsx. Lưu và đóng workbook cùng báo cáo, rồi chạy từ thư mục giải nén.

```powershell
python -m pip install pywin32
python bi-engine/sync_plan.py
```

Mở lại Finance.pbip và Refresh. Dùng `python bi-engine/sync_plan.py --verify-only` để kiểm tra dữ liệu có thay đổi mà không ghi đè. Có thể truyền đường dẫn workbook khác sau tên script. Tệp đồng bộ đọc workbook ở chế độ chỉ đọc, kiểm tra Checks!D25 và cập nhật các bảng TMDL thay đổi. Không chỉnh trang báo cáo. Nếu sửa cấu trúc Excel hay định nghĩa measure, hãy rà soát lại sơ đồ ánh xạ trước khi chạy.

## Bằng chứng kiểm thử bản phát hành

- Mở bản sao PBIP trong Power BI Desktop trên desktop ẩn, nạp lại toàn bộ mô hình và truy vấn trực tiếp máy chủ Analysis Services của tiến trình này. Excel và Power BI khớp 16.300 phép so sánh trong 39 truy vấn, sai số tuyệt đối lớn nhất dưới 0,000001. Bao gồm tháng, nửa năm, năm, cả 24 tháng, tuần, ngày lẻ, giả định và ma trận 7 × 7.
- Kiểm tra schema 426 tệp cấu hình, 405 thành phần trên 15 trang, liên kết trường, khung hình, tọa độ và số biểu đồ nhỏ. Không dùng Computer Use, không đánh giá bằng mắt từng trang render.
- Chạy thử trên bản sao Excel với DSO ở CUSTOM từ 46 lên 61 ngày, xác nhận chỉ Inputs, Plan, Weekly và Outlook thay đổi. Các tệp báo cáo giữ nguyên.
- SHA-256 của Excel đã kiểm thử là `f0dc2b3a1cda554890008f426aa4295ad9e4f3e4399d4b1fe506efe2cfbfc596`. Kết quả QA đi kèm áp dụng cho phiên bản này.

