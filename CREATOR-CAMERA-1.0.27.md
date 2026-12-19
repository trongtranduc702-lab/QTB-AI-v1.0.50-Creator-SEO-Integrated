# QTB.AI 1.0.27 — chọn camera trong Creator

Trong Creator Editor Pro, chọn cảnh, mở Camera và chọn kiểu. Bấm Xem cảnh để xem chuyển động nhanh; bấm Dựng xem thử cảnh để đánh giá video thực, gồm template/phụ đề/âm thanh theo cấu hình.

Có 13 lựa chọn: đứng yên, tiến gần, lùi xa, pan trái/phải, tilt lên/xuống, bám giả lập, chiều sâu giả lập, rung tay nhẹ, whip trái/phải và crash zoom. Camera được áp dụng cho video nguồn và B-roll. Nếu chọn camera, đường camera nhiều điểm/custom cũ của cảnh được bỏ để lựa chọn mới có hiệu lực; chọn Đứng yên được giữ khi bộ tinh chỉnh xuất chạy.

Bám giả lập là một chuyển động định sẵn, không nhận dạng và theo dõi chủ thể. Chiều sâu giả lập di chuyển/zoom hình phẳng, không tạo parallax nhiều lớp hay góc nhìn 3D mới. Whip và crash là chuyển động 2D tăng/giảm tốc, không mô phỏng motion blur 3D. Không thể biến một ảnh 2D thành góc quay thực qua vai/từ trên xuống. Chọn ảnh hoặc video phù hợp để có cỡ cảnh/góc nhìn mong muốn.

Chọn cường độ phù hợp; camera hoạt động trên phần hình đã đóng khung, zoom/pan có thể cắt mép nội dung. Xem thử bản MP4 trước khi xuất toàn bộ. Không phải mọi template hiển thị cùng cách vì mỗi mẫu có bố cục riêng. Bộ camera đã gắn vào cảnh trước khi đưa vào template để tránh áp lặp.

Đã kiểm tra MP4 thường qua FFmpeg trên máy cục bộ. Xuất template Remotion chưa xác minh trên máy này: binary Remotion hiện tại yêu cầu macOS 15, cần thử trên Linux VPS hoặc macOS mới hơn. Bản này chưa triển khai web thật. Giữ .env và DATA_DIR khi nâng cấp; core và executor cùng phiên bản.
