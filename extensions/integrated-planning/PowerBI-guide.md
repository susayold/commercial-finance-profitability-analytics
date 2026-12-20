# VietNova · Power BI Desktop

**15 trang · 60 KPI có biểu đồ nhỏ · 159 measure DAX**  
[Kiểm thử Desktop](bi-engine/desktop-validation.csv) · [Bản đồ measure](bi-engine/measure-map.csv) · [Truy vấn kiểm thử](bi-engine/queries.dax)

## Mở báo cáo

1. Giải nén trọn gói vào thư mục Windows có quyền ghi, chẳng hạn D:/VietNova. Dùng Excel Desktop, Power BI Desktop và Windows PowerShell 5.1. Đóng phiên VietNova cũ trước khi mở bản mới.
2. Nhấp đúp **Start-VietNova.cmd** mỗi lần dùng. Trình mở khởi động Power BI Desktop và một cửa sổ PowerShell thu nhỏ. Giữ cửa sổ này chạy trong phiên làm việc. Không cần Python, tài khoản đám mây hay tác vụ khởi động cùng máy.
3. Mở **VietNova.xlsx** trong cùng thư mục. Sửa giả định trên Drivers rồi nhấn **Ctrl+S**. Để dùng giả định cá nhân, chọn CUSTOM tại B4 và nhập trong cột E. Chờ dòng **SYNC OK** trong VietNova-sync.log. Khi bộ lọc Scenario trên trang trống, KPI theo kịch bản đã lưu tại B4. Lựa chọn cụ thể trên Power BI ưu tiên hơn B4. Nếu hình trên trang chưa vẽ lại, đổi trang rồi quay lại hoặc thay đổi bộ lọc.
4. Chọn Fiscal = 2027 để đối chiếu với cột D của Excel. Nếu bỏ lọc năm, số liệu bao gồm 24 tháng. Biểu đồ nhỏ dùng cùng measure với thẻ số. Trên trang 13, cột nhỏ so sánh bốn kịch bản và thẻ số thể hiện kịch bản đang chọn.

**Kiểm tra nhanh** · Trong CUSTOM, đổi DSO ở Drivers!E19 từ 46 lên 52 và lưu. FY2027, Receivables xấp xỉ 17.758,31 triệu đồng, CFO đạt 1.188,63 và Revolver đạt 7.598,16. Chọn BASE trong Power BI để so với CFO 1.468,68 triệu đồng.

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

## Cơ chế đồng bộ và giới hạn

- Trình mở theo dõi nội dung bản đã lưu mỗi hai giây, tính lại bốn kịch bản bằng Excel ẩn trên bản sao tạm, kiểm tra Checks!D25 và Drivers!B35 rồi cập nhật mô hình đang chạy qua Tabular Object Model của Power BI Desktop. Thay đổi chưa lưu không được đọc. Workbook gốc không bị ghi đè. Khi Excel đang lưu nhiều lần liên tiếp, trình theo dõi ưu tiên bản mới nhất.
- Nếu kiểm tra thất bại, mô hình giữ dữ liệu hợp lệ gần nhất. Xem VietNova-sync.log, sửa lỗi và lưu lại. Cần giữ nguyên tên tệp, cấu trúc các sheet và thư mục bi-engine. Đóng Power BI để dừng đồng bộ. Trình mở không cài dịch vụ hay thay đổi chính sách bảo mật.
- Báo cáo sử dụng Import với các bảng nhúng. Mở riêng Finance.pbip không bật theo dõi Excel. Mỗi lần mở bằng Start-VietNova.cmd sẽ đọc lại Excel. Thay đổi mô hình trong phiên có thể khiến Desktop hỏi lưu dự án khi đóng. Không cần lưu dự án chỉ để cập nhật số từ Excel. Nếu tự lưu PBIP, các bảng nhúng có thể chứa số liệu vừa nhập, cần kiểm tra trước khi chia sẻ.
- Đã thử trên Windows, Excel Desktop và Power BI Desktop Store 2.161.851.0. Cách này phụ thuộc vào thư viện TOM đi kèm Desktop, không triển khai lên Power BI Service. Môi trường chặn tệp CMD hoặc PowerShell tải xuống có thể cần quản trị viên phê duyệt. Không tắt chính sách bảo mật.
- Tham khảo [Microsoft về giới hạn Import](https://learn.microsoft.com/en-us/power-bi/create-reports/desktop-automatic-page-refresh) và [kết nối công cụ ngoài](https://learn.microsoft.com/en-us/power-bi/transform-model/desktop-external-tools).

## Kiểm thử

- Khởi chạy bản sao bằng Start-VietNova.cmd trên desktop Windows ẩn. Dùng truy vấn DAX trên Analysis Services của tiến trình Desktop. 39 truy vấn đối chiếu 16.300 giá trị tháng, nửa năm, năm, 24 tháng, tuần, ngày lẻ, giả định và ma trận 7 × 7 với Excel. Không điều khiển giao diện hoặc kiểm tra trực quan từng trang.
- Đã thử lưu CUSTOM khi workbook vẫn mở, kiểm tra riêng BASE, thử DSO vượt giới hạn và xác nhận phục hồi. Xem [kết quả đồng bộ](bi-engine/auto-validation.csv).
- SHA-256 của workbook gốc là `f0dc2b3a1cda554890008f426aa4295ad9e4f3e4399d4b1fe506efe2cfbfc596`. Kết quả QA áp dụng cho phiên bản phát hành.

