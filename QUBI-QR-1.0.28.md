# QTB.AI 1.0.28 — Qubi và QR nạp tiền

Qubi dùng hình mèo robot trắng tím tạo lại theo hai ảnh mẫu, với 9 hướng nhìn và 9 biểu cảm. Giữ các thao tác kéo, hướng dẫn và trạng thái công việc hiện có. Sau khi cập nhật, tải lại trang để nhận JS/CSS mới.

Trang nạp Credits và hộp nạp ở trang chủ có hai lựa chọn: Agribank (mặc định, mã do chủ web cung cấp) và Techcombank (mã đã có). Chọn ngân hàng sẽ đổi đồng bộ ảnh, tên ngân hàng, tài khoản, chủ tài khoản và thông tin phương thức. Có nút mở ảnh QR kích thước lớn. Hai ảnh QR được giữ nguyên dữ liệu; ảnh Agribank sao chép nguyên vẹn từ ảnh do người dùng gửi.

QR Agribank là mã tĩnh, không có số tiền hay nội dung chuyển khoản cố định: người chuyển cần nhập số tiền gói và nội dung hiện trên trang. Người dùng gửi thông tin/biên lai; quản trị viên đối chiếu và duyệt theo luồng hiện có. Không tuyên bố tự cộng tiền ngay khi quét hoặc chuyển khoản.

Bản này không cấu hình hay kết nối thêm API SePay. Mã nguồn trước đó đã có route webhook SePay, mặc định từ chối nếu thiếu SEPAY_API_KEY. Nếu môi trường cũ đã có cấu hình SePay, kiểm tra cấu hình đó khi triển khai; bản này không tự thay đổi .env hoặc vô hiệu hóa tích hợp đang tồn tại.

Đã đối chiếu QR mới bằng bộ đọc QR cục bộ: mã ngân hàng và số tài khoản khớp ảnh; quét lại màn hình trang nạp di động và cửa sổ nạp tại trang chủ đều đọc đúng. Chưa thực hiện giao dịch chuyển khoản thật hoặc kiểm thử SePay. Kiểm tra thêm bằng app ngân hàng của bạn trước khi mở thanh toán cho khách.

Để nâng cấp: lưu và giữ .env, DATA_DIR và dữ liệu khách hàng; thay mã nguồn, cài các thư viện theo lockfile hiện có và khởi động lại. Bản này chưa đưa lên VPS/web thật. Không thêm thư viện sản xuất.
