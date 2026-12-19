# Kiểm tra trước deploy — chưa đủ điều kiện mở công khai

## Đã sửa
- Kết quả worker Creator `/outputs/video60_job_<id>/output.mp4` và `captions.srt` yêu cầu phiên đăng nhập đúng chủ sở hữu. Tài khoản khác và job thiếu chủ sở hữu bị chặn. Không cho tải file trung gian của job. Phản hồi đặt `Cache-Control: private, no-store`.
- Kiểm tra chạy trước các tuyến tệp tĩnh, gồm đường dẫn có ký tự mã hóa. Cần máy chủ/proxy không phục vụ thư mục này trực tiếp và không dùng cache công khai.
- Dự án không có thông tin chia sẻ/quyền truy cập không còn cho phép mọi người đã đăng nhập truy cập. Dự án cũ thiếu quyền cần quản trị viên kiểm tra và gán chủ hợp lệ; không tự nhận chủ từ người đang mở dự án.
- Khi giọng đọc dài hơn video hoàn chỉnh, giữ khung hình cuối và kéo dài âm thanh nền để lời cuối không bị cắt. Giới hạn giọng đọc 30 phút. Bản xem trước vẫn giới hạn thời lượng như đã chọn. Đây là giữ khung cuối, chưa tự phân bố lại chuyển động từng cảnh.

## Kết quả kiểm tra
| Hạng mục | Kết quả và giới hạn |
|---|---|
| Dựng MP4 + SRT | FFmpeg thật, nguồn tổng hợp, mốc nhận dạng mô phỏng; kiểm tra hai nhánh tiếng gốc/giọng đọc thêm và độ dài file khi lời đọc dài hơn cảnh |
| Logic đồng bộ | 6 bài kiểm tra mốc từ, khoảng nghỉ, mốc câu và giới hạn video |
| Template | 4 bài kiểm tra tìm kiếm, xem thử, áp dụng và phản hồi đến muộn |
| Điện thoại | 10 bài kiểm tra hình học/tiếp tục của Qubi; chưa chạy toàn bộ trang trong trình duyệt hoặc iPhone thật |
| Phân quyền | 5 bài kiểm tra middleware tải MP4/SRT, đường dẫn mã hóa và quyền dự án; chưa kiểm tra phiên đăng nhập qua HTTP đầy đủ |
| Cấu trúc | Kiểm tra HTML và JavaScript nội tuyến đạt |

Tổng nhóm kiểm thử tự động đã chạy: 25/25. Không đồng nghĩa đạt kiểm thử đầu-cuối trên production.

## Còn chặn mở công khai
1. Môi trường hiện thiếu dependency Express để khởi động toàn ứng dụng; chưa có trình duyệt chạy thử hoặc iPhone. Cần thử hai tài khoản thật trên bản staging: đăng nhập, tạo dự án, dựng, tải MP4/SRT, xem trước bằng Range request, đăng xuất và thử mở liên kết bằng tài khoản khác.
2. Chưa thử dịch vụ nhận dạng tiếng Việt thật: đoạn nói nhanh, có khoảng nghỉ và giọng đọc dài. Kiểm tra phụ đề đầu–giữa–cuối; không chấp nhận mất lời cuối hoặc lệch tăng dần.
3. Các thư mục `/downloads`, `/previews` và những dạng output ngoài `video60_job_*` còn được phục vụ tĩnh. Cần rà và gắn chủ sở hữu cho từng loại tài nguyên trước khi sử dụng dữ liệu riêng tư thật. Sửa lần này chưa bảo vệ toàn bộ sản phẩm.
4. Job cũ hoặc job tạo qua luồng API không ghi `ownerId` sẽ bị chặn tải. Cần bổ sung thông tin sở hữu có xác minh cho những luồng này; không được bỏ kiểm tra quyền để khắc phục.
5. Kiểm tra reverse proxy/CDN không bỏ qua ứng dụng khi phục vụ kết quả; xóa cache công khai cũ nếu đã có.

Chưa deploy, chưa thay đổi dữ liệu tài khoản thực hoặc gọi dịch vụ AI có tính phí.
