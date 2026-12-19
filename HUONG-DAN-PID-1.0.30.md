# Xử lý khóa PID khi khởi động QTB.AI

Thông báo DATA_DIR có khóa nghĩa là ứng dụng bảo vệ dữ liệu khỏi hai tiến trình ghi cùng lúc. Không xóa khóa khi ứng dụng hoặc máy khác vẫn đang ghi.

1. Mở Terminal tại thư mục web, chạy `npm run lock:status`. Lệnh đọc DATA_DIR theo cấu hình `.env` hiện tại.
2. Nếu `running`, mở web đang chạy hoặc dừng phiên đó bằng Ctrl+C trong terminal của nó, rồi thử `npm start`. Không kill PID theo số cũ vì PID có thể đã được hệ điều hành cấp cho chương trình khác.
3. Nếu `stopped`, xác nhận tất cả máy và tiến trình dùng chung DATA_DIR đã dừng. Sau đó chạy chính xác lệnh `npm run lock:release ...` được in bởi `lock:status`, rồi chạy `npm start`. Nếu dùng dữ liệu trên ổ chia sẻ, phải kiểm tra các máy khác trước.
4. Nếu `remote` hoặc `unknown`, kiểm tra máy giữ khóa và quyền truy cập; không tự xóa khóa.

Bản sửa giữ cơ chế một tiến trình ghi; không tự gỡ khóa do việc kiểm tra PID không đủ chứng minh máy khác đã ngừng ghi. Thay mới bản code không tự xóa khóa của dữ liệu cũ.

Video có hiển thị Google OAuth client secret; hãy thu hồi secret cũ, tạo secret mới trong Google Cloud và cập nhật cấu hình riêng, không đưa secret vào ZIP hay ảnh/video.
