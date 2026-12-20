# VietNova Consumer JSC · Integrated FP&A

**[Download VietNova Auto Sync ZIP](VietNova-PowerBI.zip)** | [15 pages and 60 KPI trends](PowerBI-guide.md) | [Desktop tests](bi-engine/desktop-validation.csv)

[Excel model](VietNova.xlsx) · [PDF report](VietNova.pdf) · [Validation results](validation.csv) · [Source ledger](../../data/finance_model/final_v1)

**Windows** · Giải nén đầy đủ, nhấp đúp `Start-VietNova.cmd`, sửa `VietNova.xlsx` rồi lưu. Trình đồng bộ cập nhật mô hình Power BI trong phiên làm việc. Không cần Python. [Hướng dẫn](PowerBI-guide.md)

VietNova là doanh nghiệp FMCG giả lập. Đơn vị tiền tệ là **triệu đồng**, riêng giá bán và giá vốn đơn vị dùng đồng. Mô hình phục vụ luyện tập lập kế hoạch tài chính, không phải báo cáo kiểm toán.

![Executive review](Board.png)

## Bắt đầu trong Excel Desktop

1. Mở **Board**, bấm **Open assumptions**. Đổi **Drivers!B4** giữa BASE, UPSIDE, DOWNSIDE và CUSTOM. Với CUSTOM, nhập ở **E7:E33** trong giới hạn H và I. Các ô vàng chữ xanh cho phép sửa. Sheet Drivers được bảo vệ không mật khẩu để tránh sửa nhầm. Các sheet còn lại mở để kiểm tra công thức.
2. Đọc **Income → Balance → CashFlow**. Cột B là FY25 chuẩn hóa, C là FY26 ước tính, D là FY27 dự báo, E–H là bốn nửa năm. I–N là kỳ thực hiện giả lập cố định, O–AF là 18 tháng dự báo. Tỷ lệ được tính lại theo kỳ. Số dư lấy tại thời điểm cuối kỳ.
3. Để thử, đặt CUSTOM, tăng DSO tại E19 từ 46 lên 61 ngày và xem biến động khoản phải thu, dòng tiền hoạt động và dư nợ. Chọn BASE để trở lại giả định gốc. Chọn DOWNSIDE để quan sát giới hạn tín dụng.
4. **Checks!D25** kiểm tra tính nhất quán. **Board!H4** cảnh báo GAP khi thiếu tiền ở bất kỳ lần thanh toán nào trong hai năm. Hãy xử lý FAIL trước khi đọc kết quả. Nếu RCF chạm trần, tiền âm biểu thị nhu cầu vốn chưa được tài trợ. Số liệu không tự cân bằng bằng khoản vay giả định ngoài hạn mức.

## Những quyết định cần xem xét

Trong Base, EBITDA FY27 đạt 3.935,7 triệu đồng nhưng CFO chỉ đạt 1.468,7 triệu đồng. H2 FY27 có CFO âm khoảng 1.859 triệu đồng. Tiền cuối năm chạm mức sàn 1.200 triệu đồng, nợ quay vòng còn 5.411,8 triệu đồng. Nên thử rút ngắn thời gian thu tiền trước khi tăng chi đầu tư. Trong Downside, mức thiếu hụt cao nhất FY27 so với sàn là 11.758,9 triệu đồng sau khi sử dụng hết hạn mức 12.000 triệu đồng. Đây là kết quả mô phỏng.

## 15 module

| # | Sheet | Câu hỏi quản trị |
|---|---|---|
|01|Board|Doanh thu, EBITDA, CFO và tiền cuối kỳ biến động thế nào theo từng tháng FY27?|
|02|Drivers|27 giả định thay đổi kết quả ra sao khi giữ nguyên H1 2026?|
|03|Revenue|Tăng trưởng đến từ sản lượng, giá hay dịch chuyển cơ cấu giữa 5 kênh?|
|04|Cost|Biến động chi phí nguyên liệu, lao động và sản xuất chung ảnh hưởng giá vốn thế nào?|
|05|Opex|Phí kênh, thương mại, giao hàng, biên chế và thu nhập bình quân tiêu tốn bao nhiêu?|
|06|Income|Từ doanh thu đến lãi gộp, EBITDA, EBIT, EBT và lợi nhuận sau thuế còn lại bao nhiêu?|
|07|Capital|Công nợ và tồn kho chiếm dụng bao nhiêu vốn? CCC bằng DSO + DIO − DPO.|
|08|Assets|Đầu tư, khấu hao và thanh lý thay đổi giá trị tài sản thế nào?|
|09|Funding|Khi nào phải rút hoặc hoàn trả khoản vay quay vòng?|
|10|Balance|Tài sản được tài trợ bằng vốn nào? Xem bảng cạnh dòng tiền ở hàng 27.|
|11|CashFlow|CFO gián tiếp có khớp thu chi trực tiếp? Dòng tiền đầu tư và tài trợ đóng góp bao nhiêu?|
|12|Treasury|Trong 13 tuần từ 01/07 đến 29/09/2026, tuần nào thiếu vốn? Ngày 30/09 được tách để đối chiếu quý.|
|13|Risk|So ba kịch bản gốc với lựa chọn hiện tại. Ma trận 7 × 7 đo EBITDA theo cú sốc giá bán và nguyên liệu, giữ sản lượng và tỷ lệ phí kênh.|
|14|Review|Thực hiện và dự báo mới lệch bao nhiêu so với ngân sách và dự báo trước đã cố định?|
|15|Checks|Kiểm tra 13 sai lệch mỗi tháng và đối chiếu tiền cuối quý. Ngưỡng tổng sai lệch dưới 0,0001 triệu đồng.|

![Balance and cash flow](Balance.png)

## Nguồn và giả định

- **Basis** lấy 720 dòng bán hàng FY25 từ fact_sales, dùng UnitsCorrected, NetRevenueVND và CorrectedCOGSVND. Tổng hợp theo tháng và ChannelKey, kết hợp chi phí kênh, fact_opex_headcount, fact_capex và fact_debt_liquidity. Tồn kho, phải thu và phải trả dùng đầu tháng 1 và cuối tháng 12 từ các bảng snapshot. Dòng tiền FY25 được dựng lại từ thay đổi ròng vì các snapshot và dư nợ trong nguồn không tạo chuỗi chuyển số dư liên tục.
- Tiền và PP&E cuối FY25 lần lượt được giả định 2.050 và 9.700. Vốn chủ đầu kỳ được xác định một lần theo tài sản trừ nợ, tiền đầu FY25 suy ngược. Từ tháng 1/2026, lợi nhuận sau thuế trừ cổ tức tích lũy vào vốn chủ và tiền cuối kỳ của CashFlow đi thẳng vào Balance. Không sử dụng nguồn financial_statements khác trong repo.
- H1 2026 mô phỏng với bộ tham số riêng tại G7:G33. Ngân sách và dự báo trước là hai phiên bản mô phỏng độc lập tính trước kỳ đóng sổ. Ngân sách giả định sản lượng +8%, giá +4%, nguyên liệu +3%. Dự báo trước dùng sản lượng +5%, giá +3%. Các tham số khác theo Base. Không dùng ngân sách cũ của repo.
- Sản lượng và đơn giá theo cùng tháng năm trước. Chuyển tỷ trọng từ Wholesale sang Marketplace. Cơ cấu giá vốn giả định 65/20/15. Khấu hao theo tỷ lệ hàng năm trên giá trị còn lại đầu tháng sau thanh lý. Capex mới bắt đầu khấu hao tháng sau. Thuế tính trên EBT dương từng tháng, không bù lỗ. Lãi vay tính trên số dư đầu tháng để tránh vòng lặp. Quy đổi vốn lưu động dùng tháng 30 ngày. Kỳ tổng hợp của DSO, DIO và DPO dùng số dư cuối kỳ chia doanh số, giá vốn hoặc giá trị mua trong kỳ nhân số ngày quy ước.
- **Events** có 168 lần thu chi mô phỏng. Chi nhà cung cấp ngày 2 và 16, thu khách hàng ngày 7 và 21, đầu tư ngày 10, chi hoạt động ngày 25, chi trả lãi, thuế và thay đổi tài trợ cuối tháng. Sau mỗi lần, rút vốn trong hạn mức hoặc dùng phần tiền vượt sàn để trả RCF. Treasury tính cả thiếu hụt đầu tuần. Không có dữ liệu hóa đơn thực tế hay lịch nghỉ ngân hàng.
- Phương pháp tham khảo [MCC](https://www.meetmcc.co/templates/three-statement-driver-model), [CFI](https://corporatefinanceinstitute.com/resources/financial-modeling/financial-projection-template/) và [ORM](https://orm-tech.com/blog/three-statement-model/). Đây là bản triển khai độc lập, không có chứng nhận của các tổ chức trên.

## Kiểm thử và tái tạo

Bảy lượt tính trong Excel Desktop, gồm ba kịch bản gốc, tùy chỉnh, thu tiền chậm, phục hồi và trở về Base. Mỗi lượt đối chiếu 11 chỉ tiêu × 24 tháng với thuật toán Python độc lập dùng cùng tham số, kiểm tra 13 tuần và ngày lẻ, công thức lỗi, tham chiếu vòng, dự báo cố định và ô trung tâm ma trận. Hai thử nghiệm âm thay giá trị ngoài giới hạn và cố ý làm lệch số dư tiền trên bản mở chỉ đọc. Excel phải báo FAIL trong cả hai trường hợp.

Dùng Windows với Excel Desktop, máy in hỗ trợ A3, Node 24 với @oai/artifact-tool 2.8.194 có sẵn và Python với pandas, openpyxl, pywin32, PyMuPDF. Sao chép bốn tệp trong engine vào thư mục làm việc riêng, chạy lần lượt các lệnh sau. Thay đường dẫn đầu tiên bằng thư mục gốc của repo. Script viết các tệp kết quả trong thư mục làm việc hiện tại.

```powershell
python nova.py D:/path/to/commercial-finance-profitability-analytics
node layout.mjs
python finish.py raw
python finish.py
python verify.py D:/path/to/commercial-finance-profitability-analytics
```

Excel dựng và tính lại workbook. openpyxl chỉ đọc cache để kiểm tra. Tránh lưu lại qua thư viện không hỗ trợ sparkline. PDF và ảnh xem trước là bản chụp kịch bản Base.

