# QTB.AI 1.0.50 — template TraMai trong Creator

Vào Creator Studio, nhập nội dung, chọn mẫu TraMai ở bước 2, chỉnh storyboard rồi qua bước Xuất. Bản dựng thử cần ảnh hoặc video nguồn; chọn khung dọc 9:16 và bấm Dựng thử mẫu. Bản thử chỉ tạo một cảnh tối đa 15 giây; tiêu đề lấy từ cảnh đầu và nội dung lấy từ storyboard. Không tự tạo giọng AI; nếu nguồn là video có âm thanh thì giữ âm thanh nguồn. Không trừ Coin cho bản thử.

Các mẫu TraMai còn lại đã hiện nhưng chưa được kiểm thử render từng mẫu. Nút xuất video hoàn chỉnh từ toàn bộ storyboard vẫn chưa hoạt động; 8 skill GitHub riêng vẫn chưa cài.

Trên macOS trước 15, bộ dựng chuyển sang ghép khung hình để tương thích và có thể rất chậm. Cần Node.js, dependencies template-engine, FFmpeg, FFprobe và trình duyệt. Giữ nguyên .env và DATA_DIR khi nâng cấp.
