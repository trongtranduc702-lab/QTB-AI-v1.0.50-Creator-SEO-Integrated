# QTB.AI 1.0.25 — sửa Creator khựng và chuyển động đầu ra

Bản này tập trung vào preview và video xuất, giữ dữ liệu và các tính năng của 1.0.24. Chưa triển khai lên VPS/web thật của bạn.

## Những gì thay đổi

- Timeline phát video bằng bộ giải mã của trình duyệt. Không còn gán currentTime mỗi requestAnimationFrame; chỉ tua khi đổi cảnh, kéo timeline hoặc lệch hơn 0,22 giây. Tạm dừng timeline cũng dừng các video preview. Khi video chưa tải đủ, đồng hồ timeline đợi.
- Video nguồn được chuẩn hóa về 30 fps trước khi áp camera. Cách cũ dùng một frame đầu vào cho một frame đầu ra, khiến nguồn 24/25/60 fps có thể bị đổi tốc độ hoặc thiếu hình ở cuối cảnh.
- Camera dùng đường cong tăng/giảm tốc nhẹ, tính theo thời lượng từng cảnh. Xử lý zoom/pan ở độ phân giải trung gian gấp đôi và chroma 4:4:4 để giảm bước crop nguyên pixel. Custom motion giữ khoảng bắt đầu/kết thúc và fade người dùng chủ động đặt.
- Bộ dựng bất đồng bộ và endpoint dựng cũ dùng chung phần dựng cảnh, B-roll timing và audio mix. Custom motion nguồn dùng đúng khung nguồn, không lấy nhầm crop B-roll.
- Chuyển cảnh đặt ở đầu cảnh kế tiếp: hòa cảnh hoặc trượt hình trước vào hình sau, không mặc định fade từng cảnh về đen. Không rút ngắn timeline, nên mốc chữ, giọng và marker giữ nguyên. Khung cuối cảnh trước được giữ và hòa/trượt ra trong 0,1–0,3 giây mở đầu cảnh sau; không tạo thêm nội dung nguồn ngoài các đoạn đã chọn.
- Ghép cảnh dùng timeline 30 fps liên tục và duration rõ ràng thay cho nối nguyên packet MP4/AAC. Cache dựng đổi sang smooth-v3 để không lấy lại cảnh cũ.
- Clip camera đã dựng được đánh dấu khi đưa vào Remotion, tránh áp camera và fade toàn bố cục lần nữa. Media Showcase nhận clip này ở opacity 1, không tự nháy tối ở hai đầu mỗi cảnh. Clip này không cần lặp trong Remotion.

## Cách dùng

1. Mở Creator, tải lại trang sau khi cập nhật và mở dự án cũ.
2. Dùng Camera: Tiến gần, Lùi xa hoặc Pan cho chuyển động nhẹ. Chọn Đứng yên khi video nguồn đã chuyển động nhiều.
3. Transition thuộc đầu vào của cảnh được chọn: cảnh 2 chọn Hòa cảnh thì hòa từ cảnh 1 sang cảnh 2. Cut giữ cắt thẳng. Zoom dùng hòa cảnh kết hợp camera của cảnh; Whip dùng trượt vào, chưa phải mô phỏng motion blur quang học.
4. Phát timeline để chỉnh nhanh; đây là preview gần đúng của nguồn, không phải bản dựng template/chữ/âm thanh đầy đủ.
5. Dùng Test hoặc xem thử cảnh để đánh giá bản MP4 thực trước khi xuất toàn bộ.

Supersampling, ghép lại hình và dựng transition có thể tăng thời gian render và RAM. Chạy một lượt Creator mỗi lúc trên VPS nhỏ trước khi tăng concurrency. Video xuất vẫn 30 fps, không tự nội suy chuyển động mới thành 60 fps; nguồn vốn giật/thiếu frame không thể phục hồi toàn bộ bằng sửa bộ dựng.

## Cập nhật

Giữ `.env` và toàn bộ `DATA_DIR`. Sao lưu trước khi thay mã nguồn. Không thay phiên bản thư viện sản xuất. Khởi động lại core/executor cùng phiên bản 1.0.25; cache service worker đã đổi. Không xóa dự án hay DB khi cập nhật.

Xem BUILD-VALIDATION-1.0.25.txt và VALIDATION-1.0.25/ cho kiểm chứng thực tế và giới hạn. Không có cuộc gọi AI trả phí trong các bài thử. Các kết quả cục bộ không thay thế kiểm tra tải trên VPS thật.

## Giới hạn thử Remotion trên máy hiện tại

Unit/component test xác minh không áp camera/fade lần hai đã đạt. Tuy nhiên, bài dựng MP4 template thực chưa chạy hoàn tất trên máy này: binary compositor/FFprobe đi kèm Remotion hiện tại được xây cho macOS 15, còn hệ điều hành máy thử cũ hơn và báo thiếu symbol AVFoundation. Không thay dependency hoặc sửa binary để che lỗi này. Cần kiểm tra lại template trên Linux VPS hoặc macOS 15+ trước khi coi luồng đó đã được nghiệm thu. MP4 thường bằng FFmpeg và video mẫu đi kèm đã được dựng thực.

Remotion dùng tối đa 2 tab mặc định; có thể đặt QTB_REMOTION_CONCURRENCY từ 1 đến 4 theo RAM. Việc tải root/font có timeout 90 giây; thay đổi này không khắc phục binary không tương thích hệ điều hành.
