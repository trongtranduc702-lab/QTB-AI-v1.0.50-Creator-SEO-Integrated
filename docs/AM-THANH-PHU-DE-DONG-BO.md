# Đồng bộ âm thanh và phụ đề — 1.0.4

## Dùng trong Creator Studio
Trong Voice + Subtitle Studio, bật phụ đề và chọn **Căn thời gian → Theo âm thanh thực tế**. Chọn Standard để hiển thị câu hoặc Karaoke để chạy theo từ khi dịch vụ trả mốc từng từ. Dựng video như bình thường, rồi tải **SRT đồng bộ** tại phần kết quả.

Chế độ này dùng dịch vụ nhận dạng giọng nói đã tích hợp phía máy chủ và có thể phát sinh phí. Âm thanh được gửi cho dịch vụ khi bạn yêu cầu dựng video; không có yêu cầu nhận dạng thật nào được thực hiện trong quá trình sửa mã và kiểm thử này. Nếu thiếu cấu hình, công việc báo lỗi rõ ràng. Có thể chọn **Theo cảnh (thủ công)** để giữ phụ đề bạn nhập và không dùng bước nhận dạng mới.

## Cơ chế
- Tiếng gốc: lấy âm thanh từ video đã cắt/ghép cảnh, tránh dùng nhầm mốc của video nguồn ban đầu.
- Giọng đọc thêm, kể cả chế độ trộn tiếng: lấy giọng đọc thêm làm chuẩn, giới hạn theo thời lượng video đầu ra. Không nhận dạng hai luồng tiếng cùng lúc.
- Nhận mốc từng từ, gom thành câu ngắn; giữ khoảng nghỉ và độ dài khác nhau của các từ. Nếu chỉ có mốc câu, hiển thị cả câu; không chia đều để giả lập karaoke.
- Cả phụ đề gắn vào video và file SRT dùng cùng dữ liệu thời gian. SRT không lưu hiệu ứng karaoke; hiệu ứng nằm trong ASS/video.
- Nội dung phụ đề đồng bộ là lời được nhận dạng từ âm thanh, có thể khác caption đã nhập. Nhận dạng có thể sai chính tả hoặc mốc thời gian; cần xem bản thử.
- Nút SRT nháp theo cảnh trong trình biên tập vẫn là bản nháp, không phải SRT đo từ âm thanh sau dựng.
- Không có âm thanh/lời nói hợp lệ hoặc dịch vụ lỗi: báo lỗi, không tự lùi về chia đều thời gian.
- Tệp âm thanh trung gian cho nhận dạng được xóa sau bước xử lý.

## Phạm vi
Thay đổi áp dụng cho worker dựng Creator Studio và những luồng dùng worker này. Bản test template không AI riêng vẫn giữ nguyên. Chuyển động ảnh và chiều dài cảnh vẫn theo storyboard; bản sửa này chưa tự chia lại cảnh theo lời nói, nay giữ khung hình cuối khi giọng đọc dài hơn video hoàn chỉnh. Khi tạo bản xem trước, phụ đề chỉ bao phủ đoạn âm thanh có trong bản đó.

Chưa triển khai lên máy chủ. Cần cập nhật cả server và public, rồi khởi động lại ứng dụng/worker.

## Kiểm thử
- 6 kiểm thử xử lý mốc: khoảng nghỉ, từ dài ngắn khác nhau, giới hạn bản xem trước, dữ liệu chồng/sai, mốc câu và gom câu.
- Dựng MP4 thật bằng FFmpeg với nguồn hình/âm thanh tổng hợp và mốc nhận dạng mô phỏng: kiểm tra SRT, ASS, metadata tải SRT và hai nhánh tiếng gốc/giọng đọc thêm.
- Kiểm thử worker cũ với chế độ theo cảnh.
- Kiểm tra HTML, JavaScript nội tuyến và đường dẫn tài nguyên.

Chưa xác minh nhận dạng tiếng Việt với dịch vụ thật hoặc giao diện trên iPhone. Không khẳng định độ chính xác tuyệt đối.
