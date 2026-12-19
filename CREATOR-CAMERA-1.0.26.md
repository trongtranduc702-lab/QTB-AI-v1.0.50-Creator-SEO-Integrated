# QTB.AI 1.0.26 — đường camera nhiều điểm

Trong Creator, mở mục **Xem thử và chuyển động cảnh**; chọn cảnh, rồi dùng **Đường camera nhiều điểm**. Mặc định có ba điểm. Nhập thời gian từ 0 đến 1 theo tỷ lệ thời lượng cảnh; điểm đầu là 0 và điểm cuối là 1. X/Y từ 0 đến 1, zoom từ 1 đến 1,6. Tối đa 8 điểm, thời gian phải tăng dần. Nhấn **Lưu đường camera**, lưu dự án rồi **Dựng xem thử cảnh** để xem kết quả thực. Nút Bỏ đường camera quay lại thiết lập camera trước đó. Áp dụng chuyển động hai điểm cũ thay thế đường camera đang có.

Camera đi qua các điểm cùng chiều với vận tốc liên tục và giảm tốc khi kết thúc hoặc đổi hướng. Preview và FFmpeg dùng cùng đường tính; xuất 30 fps, không tự biến nội dung thành 60 fps. Zoom > 1 cần thiết để có vùng dịch chuyển. Khung đầu vào vẫn được cắt theo tỉ lệ video; hệ thống không tạo thêm hình bên ngoài khung và chưa nối một đường camera duy nhất xuyên qua nhiều cảnh. Muốn cảnh quan rộng và các nhân vật độc lập giống video tham khảo cần thêm canvas rộng và lớp hình, không chỉ camera.

Có thể dùng thumbnail hoặc video mẫu tổng hợp đi kèm để xem chuyển động. Cần kiểm tra khuôn hình, chữ và cảnh thực vì pan/zoom có thể cắt mất chi tiết. Tăng độ dài cảnh hoặc giảm biên độ di chuyển nếu thấy nhanh.

MP4 thông thường và khôi phục dự án được thử cục bộ. Nhánh template Remotion chưa được thử dựng MP4 thành công: binary hiện tại cần macOS 15 trong khi máy kiểm thử cũ hơn; cần thử trên Linux VPS hoặc macOS 15+. Chưa triển khai web thật. Giữ .env và toàn bộ DATA_DIR khi cập nhật; core và executor phải chạy cùng phiên bản.
