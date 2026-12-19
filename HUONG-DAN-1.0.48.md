# QTB.AI 1.0.48 — Creator và Edit Pro

1. Cài Node.js và chạy npm install; cấu hình .env theo .env.example, giữ lại .env và DATA_DIR khi nâng cấp. Chạy npm start.
2. Mở Creator Studio, nhập nội dung, chọn mẫu xem thử, tiếp tục đến Storyboard và bấm Mở trong Edit Pro.
3. Sửa cảnh, dùng Hoàn tác/Làm lại, bấm Lưu checkpoint hoặc Lưu & quay lại Creator. Dự án lưu trên máy chủ, dùng tài khoản đăng nhập khi chạy production. Checkpoint lưu 10 bản gần nhất; giao diện khôi phục checkpoint chưa có.
4. Bước xuất có nút thử tiến trình: job giả lập, không tạo video và không trừ Coin; nút Tạo video thật vẫn khóa vì skill chưa có bộ dựng.
5. Menu Công cụ dẫn đến từng nhóm của trình dựng cũ trong trang riêng; dự án ở trang cũ chưa đồng bộ với Edit Pro. Không phải mọi công cụ đã chuyển sang Edit Pro.

API dự án ghi JSON riêng dưới DATA_DIR/creator-wizard, giữ nguyên db.json và logic Coin cũ. Giữ nguyên DATA_DIR khi nâng cấp. Không chứa API key trong gói.
