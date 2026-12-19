# QTB.AI 1.0.21 — Lưu dự án và tác vụ nền cho Threads City

Bản mã nguồn ngày 12/11/2026, phát triển tiếp từ 1.0.20. Chưa triển khai lên hosting của bạn.

## Cách dùng

Mở `/threads.html`. Thanh **Dự án của bạn** nằm phía trên ba bước dựng video.

- Chọn ảnh, clip nền, nhập lời đọc và đặt tên dự án. Trang tự lưu bản nháp trên thiết bị, sau đó đồng bộ lên máy chủ. Dòng **Đã lưu lên máy chủ** xác nhận ảnh, lời đọc, clip nền, giọng chọn và vị trí ảnh đã được lưu. Có nút **Lưu lại** khi muốn đồng bộ ngay.
- Chọn dự án trong danh sách để sửa tiếp; có thể mở bằng liên kết `threads.html?project=...`. Tải lại trang vẫn khôi phục ảnh/clip và lời đọc. Để mở trên thiết bị khác, cần đăng nhập cùng tài khoản và đồng bộ máy chủ thành công trước.
- **Nhận chữ phần còn thiếu** chỉ nhận chữ cho cảnh chưa có lời đọc. Nội dung đã nhập hoặc nhận thành công được giữ. Muốn đọc lại một ảnh, xóa lời đọc của cảnh đó trước. Ảnh và lời đọc không bị xem là chỉ dẫn hệ thống cho AI.
- Bấm **Tạo giọng đọc** hoặc **Xuất video MP4**. Sau khi máy chủ xác nhận tác vụ đang chờ/chạy, bạn có thể chuyển trang. Các trang dùng dashboard hiển thị một liên kết theo dõi Threads; quay lại dự án để xem tiến độ/kết quả đầy đủ.
- Khi provider tạo giọng lỗi, **Thử lại phần chưa xong** dùng các giọng đã hoàn tất nếu lời đọc, model và preset giọng còn khớp. Chỉ cảnh thiếu/đổi nội dung cần tạo mới. Nhận chữ cũng giữ các cảnh đã có nội dung.
- Khi xuất video lỗi, **Xuất lại, dùng giọng đã có** dựng lại bước video; không gọi lại TTS đã lưu hợp lệ. Không có cache render video theo từng cảnh trong bản này.
- Có nút **Hủy tác vụ**, **Theo dõi lại**, **Dự án mới** và **Xóa dự án**. Xóa dự án xóa cả media/giọng/video của dự án; không thể xóa khi tác vụ đang chạy.

## Lưu bản nháp và chống ghi đè

Ảnh và File được lưu trong IndexedDB theo không gian tài khoản và tab, không lưu token hay secret trong bản nháp. Trang xác định tài khoản từ máy chủ trước khi mở bản nháp. Bản nháp chỉ nằm trên trình duyệt/thiết bị đó; xóa dữ liệu web hoặc hết quota trình duyệt có thể làm mất nó. Lưu khi đóng tab là best effort: chờ thông báo lưu thành công để bảo đảm thay đổi gần nhất đã được xác nhận.

Nếu đồng bộ máy chủ thất bại nhưng bản nháp đã lưu được trên máy, có thể tải lại trang khi kết nối kho dự án trở lại để phục hồi rồi bấm Lưu lại. Nếu cả lưu cục bộ lẫn máy chủ thất bại, giao diện yêu cầu giữ trang mở và thử lại. Không hứa hỗ trợ mở toàn bộ ứng dụng khi hoàn toàn offline.

Máy chủ dùng số phiên bản dự án. Tab/thiết bị có phiên bản cũ sẽ nhận xung đột thay vì âm thầm ghi đè. Bạn có thể:

- **Lưu thành bản sao**: giữ nội dung ở tab này trong dự án mới. Media được sao chép từ các File đã khôi phục; cần tạo giọng cho bản sao, cache audio không chia sẻ giữa dự án.
- **Tải bản máy chủ**: xác nhận bỏ thay đổi chưa đồng bộ ở tab này và mở phiên bản mới nhất.

Khi dự án đang có tác vụ nền, máy chủ khóa sửa dự án đó cho tới khi hoàn tất hoặc hủy. Bạn vẫn có thể mở một dự án khác; mỗi tài khoản chỉ có một tác vụ Threads đang chờ/chạy.

## Dữ liệu, quyền truy cập và giới hạn

- Lưu tại `DATA_DIR/threads-projects`, tách khỏi thư mục public. Phải giữ thư mục này khi cập nhật hoặc đổi VPS.
- API dự án, ảnh/clip, audio, video và trạng thái đều kiểm tra tài khoản ở production; không mở được bằng tài khoản khác dù biết ID. Phản hồi dùng `private, no-store`.
- Mỗi tài khoản tối đa **10 dự án**, quota lưu trữ **512 MB**. Ảnh tối đa 20 MB/tệp, nền tối đa 50 MB; tối đa 10 cảnh, 4.000 ký tự/cảnh và 20.000 ký tự/dự án. Lời OCR vượt giới hạn không bị cắt âm thầm: cảnh đó báo lỗi để bạn tách ảnh/nhập lời ngắn hơn.
- Quota tính cả media, cache giọng và output. Xóa dự án không dùng để giải phóng chỗ. Mỗi dự án giữ bản xuất hoàn tất mới nhất; bản xuất trước được dọn khi bản mới đã thành công. Ảnh/nền không còn dùng được dọn sau khi lưu.
- Giọng và dự án không còn phụ thuộc phiên giọng 1 giờ của API Threads cũ; tồn tại cho tới khi xóa dự án hoặc mất ổ dữ liệu. Cache được tách theo nội dung, model và preset giọng.
- Tối đa 8 tác vụ Threads đang chờ/chạy trong một tiến trình Node. Giới hạn 2 upload lưu dự án đồng thời, một upload/tài khoản; endpoint tạo tác vụ giới hạn 8 lần/phút/IP, ngoài giới hạn API chung.
- Mỗi tác vụ tối đa khoảng 12 phút. Các tiến trình FFmpeg có timeout và được kết thúc khi hủy. FFmpeg decode/filter/encode dùng một luồng trong bước xuất Threads mới.
- Tác vụ Threads phối hợp với queue Creator, media và phân tích video mẫu trong **cùng tiến trình Node** để không khởi chạy đồng thời giữa các queue đó. Các endpoint đồng bộ/tiến trình khác vẫn có thể dùng CPU. Chưa có worker Threads từ xa hoặc điều phối đa VPS/PM2 cluster: dùng một tiến trình web khi thử bản này.
- Khi server khởi động lại, tác vụ gián đoạn chuyển sang lỗi có thể thử lại. Các cảnh đã ghi thành công vẫn giữ; hệ thống không tự gọi lại API có thể tính phí. Nếu provider đã tính phí nhưng tiến trình dừng trước khi ghi được tệp, không thể bảo đảm tránh phí cho cảnh đang xử lý đó khi bạn thử lại.
- Bản này không thêm bảng giá/Coin mới cho Threads. Các lời gọi OCR/TTS vẫn dùng API key/provider hiện có và có chi phí theo dịch vụ; không quảng cáo là miễn phí.

## Cập nhật từ 1.0.20

1. Sao lưu mã nguồn, `.env`, database và toàn bộ DATA_DIR. Giải nén bản mới ở thư mục riêng; chuyển cấu hình và dữ liệu bền vững hiện có sang bản mới theo quy trình của bạn.
2. Chạy `npm ci` ở gốc và trong template-engine. Không có phụ thuộc production mới so với 1.0.20. ZIP không kèm node_modules, trình duyệt QA hay các binary kiểm thử cài trên máy tác giả.
3. Giữ `NODE_ENV=production`, APP_BASE_URL/CALLBACK_URL, SESSION_SECRET và danh sách Gmail admin đúng như cấu hình đã chạy. Cần FFmpeg, FFprobe, OpenAI/provider đã cấu hình và DATA_DIR có quyền ghi/dung lượng trống.
4. Khởi động lại một tiến trình web. Làm mới trang để nhận cache 1.0.21. Kiểm tra từ tài khoản thật trên staging trước khi đưa vào sử dụng.
5. Dự án mới hỗ trợ cơ chế lưu mới. Nội dung đang nằm trong một tab Threads cũ chưa có bản lưu sẽ không tự xuất hiện trên máy chủ: hoàn tất/tải kết quả hoặc chuẩn bị lại các tệp trước khi tải lại trang cũ để cập nhật.

Các API Threads kiểu request/stream của bản trước được giữ tương thích. Giao diện Threads mới dùng API dự án/tác vụ để không phụ thuộc kết nối đang mở.

## Kiểm chứng

- 8 kiểm thử mới: lưu tệp/quyền sở hữu, phiên bản xung đột, bảo toàn dữ liệu khi lưu lỗi, cache giọng sau lỗi/thử lại, OCR từng cảnh, restart, quota, hủy, HTTP và MP4 thật.
- Provider OCR/TTS trong QA được mô phỏng, không thực hiện cuộc gọi AI trả phí hay đăng nhập Google production thật. FFmpeg/FFprobe dùng audio/ảnh/video tạo tại chỗ để kiểm tra render thật.
- Chromium với server đầy đủ: lưu và reload ảnh/clip/lời đọc; chuyển trang khi tạo giọng/render; lỗi TTS ở cảnh thứ hai rồi thử lại chỉ cần tổng 3 cuộc gọi cho 2 cảnh; xuất MP4 720×1280 khoảng 4 giây; khôi phục bản nháp khi POST lưu thất bại; hai tab xung đột và lưu thành bản sao; không có page error.
- Panel dự án kiểm tra ở 320/390/844/1440 px; các kiểm tra mã nguồn, asset, predeploy và hồi quy bảo mật/mobile/Qubi được chạy. Xem BUILD-VALIDATION-1.0.21.txt và VALIDATION-1.0.21 trong ZIP.
- Chưa đo tải trên VPS của bạn, chưa thử Safari/iPhone thật hoặc cụm nhiều tiến trình. Các lỗi TypeScript AI-video đã ghi ở bản trước không nằm trong phạm vi sửa lần này; không tuyên bố toàn bộ CI/typecheck đã đạt.
