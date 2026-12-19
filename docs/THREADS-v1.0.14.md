# Theards City 1.0.14

1. Chọn clip nền. Clip nền được tắt tiếng, lặp cho đủ thời gian.
2. Chọn ảnh trong từng ô Cảnh 1, Cảnh 2, Cảnh 3… hoặc dùng nút chọn nhiều ảnh. Thêm cảnh đến tối đa 10; xóa cảnh trống nếu không dùng.
3. Nhận chữ từ ảnh và kiểm tra lời đọc từng cảnh. Hệ thống chỉ lấy nội dung bài/bình luận; không đọc số tương tác hoặc thanh giao diện. Chữ mờ/bị cắt có thể không đọc đúng, cần kiểm tra và sửa.
4. Chọn giọng rồi tạo giọng AI. Nghe thử từng cảnh. Thời lượng ảnh dùng độ dài âm thanh thật cộng khoảng nghỉ; không cần đặt số giây thủ công.
5. Xuất MP4. Đổi ảnh, số cảnh, lời đọc hoặc giọng sẽ làm giọng cũ hết hiệu lực. Đổi vị trí/kích thước ảnh hoặc clip nền vẫn dùng được giọng đã tạo.

## Cấu hình

OPENAI_API_KEY, OPENAI_TEXT_MODEL (model có khả năng đọc ảnh), OPENAI_TTS_MODEL; FFmpeg và FFprobe có trên PATH hoặc FFMPEG_PATH / FFPROBE_PATH. Giọng mặc định dùng các preset có sẵn trong dịch vụ TTS của web. Nhận ảnh dùng Responses API với chi tiết cao. Mỗi ảnh tối đa 20 MB; clip tối đa 50 MB; lời đọc tối đa 4.000 ký tự/cảnh và 20.000 ký tự/tổng. Video tối đa 10 phút, một cảnh tối đa 180 giây. Giọng tạo xong dùng để xuất trong 1 giờ.

Nguồn tích hợp: [OpenAI Images and vision](https://developers.openai.com/api/docs/guides/images-vision), [OpenAI Text to speech](https://developers.openai.com/api/docs/guides/text-to-speech).

## Kiểm tra bản sửa

- Cú pháp JS và 20 khối JS trong HTML.
- Kiểm tra chọn nhiều ảnh, gán ảnh riêng cho cảnh 4, xóa cảnh, giữ đúng thứ tự và không tràn ngang ở 390 px.
- Intro có khung video 390×844 trên điện thoại và 1280×800 trên máy tính, object-fit cover. Click giữa intro đóng ngay và trả lại cuộn trang.
- Xuất MP4 thật bằng FFmpeg với ba ảnh màu và ba đoạn âm thanh mẫu. Kiểm tra kích thước 720×1280, tổng 6,75 giây, màu ảnh và tần số tiếng ở từng mốc chuyển cảnh, khoảng nghỉ âm thanh.
- Thử dịch vụ bằng bộ giả lập phản hồi OpenAI: thứ tự nhận chữ, thời lượng từng giọng, từ chối giọng cũ sau khi sửa/thay thứ tự lời đọc, dọn tệp khi lỗi.
- Chưa gọi API OpenAI thật trong lần kiểm tra này; không xác nhận độ chính xác OCR hoặc phát âm của provider bằng bộ giả lập.

Chạy kiểm tra hàm đồng bộ: `node --test scripts/test-threads-narration-v114.js`.
