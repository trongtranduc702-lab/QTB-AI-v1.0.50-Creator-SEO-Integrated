# Báo lỗi và sửa lỗi dễ hơn — v1.0.4-support1

## Khi gặp lỗi
1. Giữ trang đang lỗi. Cuộn xuống cuối trang, mở **Báo lỗi / Trợ giúp**.
2. Đọc hướng xử lý. Bấm **Sao chép báo lỗi**. Nếu trình duyệt chặn sao chép, chạm giữ phần thông tin được chọn để sao chép thủ công.
3. Gửi báo cáo kèm: vừa bấm nút nào, mong muốn kết quả gì, thực tế thấy gì. Không gửi mật khẩu hoặc API key.
4. Có thể bấm **Xóa báo lỗi**. Báo cáo chỉ giữ tối đa 20 lỗi trong bộ nhớ trang; tải lại hoặc rời trang sẽ mất báo cáo.

## Người sửa tra mã như thế nào?
Lấy `requestId` từ báo cáo, chạy tại thư mục dự án trên máy chủ đã nhận yêu cầu:

```sh
node scripts/find-support-trace.js MA_YEU_CAU
```

Thay `MA_YEU_CAU` bằng mã thực tế. Lệnh chỉ đọc sự kiện `support_http_failure` trong nhật ký `logs/qtb-runtime.log` và các bản xoay vòng dưới thư mục dữ liệu. Kết quả cho biết thời gian, phương thức, mẫu tuyến xử lý, mã HTTP và thời gian chạy. Không in các dòng nhật ký khác.

- 401: kiểm tra phiên đăng nhập.
- 403: kiểm tra quyền truy cập và xác thực yêu cầu.
- 413: kiểm tra giới hạn tải tệp của ứng dụng và reverse proxy.
- 429: kiểm tra giới hạn tần suất; không tự gửi lại liên tục.
- 5xx: đối chiếu mẫu tuyến và thời điểm với nhật ký vận hành hiện có, kiểm tra dịch vụ phụ thuộc.
- NETWORK: kiểm tra mạng/proxy; có thể yêu cầu chưa tới ứng dụng nên không có mã.
- JAVASCRIPT: đối chiếu file, dòng và cột nếu trình duyệt cung cấp.

Sau khi sửa: tái hiện đúng thao tác, kiểm tra kết quả rồi chạy kiểm thử có liên quan. Không gửi lại yêu cầu tạo video tự động vì có thể tạo trùng công việc.

## Phạm vi bản nâng cấp
- Theo dõi `fetch` cùng nguồn tới `/api/` trả HTTP >=400 hoặc mất kết nối; giữ nguyên phản hồi và lỗi cho mã ứng dụng hiện có.
- Theo dõi lỗi JavaScript chưa được xử lý, Promise bị từ chối và các sự kiện công việc lỗi mà ứng dụng phát ra.
- Ghi bước công việc gần nhất từ các sự kiện có sẵn; không suy đoán toàn bộ thao tác của người dùng.
- Bổ sung nhật ký tối thiểu phía máy chủ cho phản hồi >=400, kể cả phản hồi lỗi được tuyến trả trực tiếp.
- Báo cáo mới không lấy nội dung nhập, body, headers, chuỗi truy vấn, thông báo lỗi thô hay stack. Chỉ giữ tên trang/file đã biết và nhóm API.
- Không tự gửi báo cáo ra ngoài, không tự sửa dữ liệu, không tự thử lại công việc.
- Bộ thu mới độc lập với hệ thống telemetry/nhật ký đã có; không thay đổi chính sách của các hệ thống đó.

## Giới hạn và kiểm thử
Không bao phủ XMLHttpRequest, lỗi nghiệp vụ trả HTTP 200 mà không phát sự kiện công việc, hoặc lỗi xảy ra trước khi tập lệnh được tải. Không có requestId khi reverse proxy chặn trước ứng dụng. Đây là công cụ hỗ trợ chẩn đoán, không bảo đảm tự tìm nguyên nhân mọi lỗi.

42/42 kiểm thử tự động đạt, gồm 6 kiểm thử báo lỗi mới và 36 kiểm thử Qubi. Chưa thử trên iPhone thật hoặc máy chủ production. Cần triển khai cả `server` và `public`, khởi động lại ứng dụng để bật nhật ký mới; đây là gói mã nguồn đã sửa, chưa triển khai trực tuyến.
