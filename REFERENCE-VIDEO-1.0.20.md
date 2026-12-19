# QTB.AI 1.0.20 — Phân cảnh video mẫu trong Creator

Bản bàn giao ngày 11/11/2026, phát triển tiếp từ mã nguồn 1.0.19 đã vá bảo mật. Đây là bản mã nguồn để cài/cập nhật; chưa triển khai lên hosting của bạn.

## Bạn dùng được gì

Mở Creator Studio (`/video60.html`), chọn video ở phần video tham khảo, rồi dùng mục **Tách cảnh video mẫu** bên dưới phần học phong cách.

1. Bấm **Tách cảnh video đã chọn**. Chức năng này chạy FFmpeg cục bộ trên máy chủ, không gọi API AI và không tự trừ Coin. Chi phí CPU/lưu trữ VPS vẫn có.
2. Xem ảnh đại diện, mốc bắt đầu/kết thúc, thời lượng và nhịp cắt của từng cảnh; có thể tải báo cáo JSON.
3. Chọn lại báo cáo trong danh sách của tài khoản. Đóng trang không hủy công việc; tải lại trang có thể theo dõi tiếp.
4. Tạo storyboard từ **video nguồn của bạn** bằng luồng Creator hiện có, sau đó bấm **Áp dụng nhịp cắt vào storyboard**. Chức năng tạo storyboard cũ vẫn cần cấu hình/API theo cơ chế hiện có; bước tách cảnh mới không thay thế bước đó.
5. Xác nhận thay nhịp. Thời điểm cắt được co giãn vào khoảng nguồn đã chọn, tối đa 60 giây. Chữ, media và thiết lập lấy từ dự án của bạn; không lấy hình hoặc lời từ video mẫu. Nếu mẫu có quá nhiều cảnh so với đoạn nguồn ngắn, một số cảnh được gộp để tránh clip dưới 0,8 giây (giới hạn tối thiểu của renderer). Kiểm tra lại nội dung, âm thanh và bản xem trước trước khi xuất.
6. Với template đang khóa, nút áp dụng sẽ từ chối. Dùng **Chuyển sang dựng tự do** nếu muốn: có xác nhận bỏ lựa chọn template/storyboard hiện tại, giữ video nguồn, media và nội dung nhập để tạo storyboard mới. Template Center cũng được cập nhật để không còn hiện lựa chọn cũ.

Thao tác áp dụng có thể hoàn tác bằng lịch sử Creator trong phiên làm việc hiện tại. Không đổi storyboard khi một render của trang đang chờ/chạy. Kết quả xuất và liên kết SRT cũ được ẩn sau khi thay nhịp, tránh nhầm với bản mới.

## Giới hạn và độ chính xác

- MP4, MOV hoặc WEBM, từ 0,5 đến 60 giây, tối đa 80 MB; hình tối đa 4096 px mỗi chiều, 9 triệu điểm ảnh và 120 fps.
- Tối đa 18 cảnh. Ngưỡng thay đổi hình ảnh cố định; chuyển cảnh mềm, flash, pan hoặc nội dung ít thay đổi có thể bị bỏ sót/gộp/đánh dấu khác mong đợi. Kết quả là ước lượng để người dùng xem lại.
- Chưa nhận diện quay thật/AI, đọc chữ, phân tích nhạc, tạo prompt hay tự sinh video mới. Đây là bước đầu của hướng phân tích video tham khảo đã trao đổi; chưa cài hoặc tích hợp nguyên bộ rea-video.
- Không nhận URL video từ Internet trong chức năng mới; chỉ nhận tệp upload. Không gửi video sang nhà cung cấp AI.
- Báo cáo và ảnh riêng theo tài khoản, hết hạn sau 24 giờ. Video mẫu được xóa ngay khi xử lý kết thúc hoặc bị hủy. Báo cáo JSON đã tải về vẫn ở máy người dùng, nhưng các liên kết ảnh trong đó sẽ hết hạn theo báo cáo trên web.

## Chạy trên VPS hiện tại

Chưa cần mua VPS thứ hai để thử chức năng này. Cần FFmpeg và FFprobe có thể chạy được, đặt `FFMPEG_PATH` và `FFPROBE_PATH` khi không có trong PATH. Cần quyền ghi vào DATA_DIR và dung lượng trống.

- Một tác vụ phân tích hoạt động trong mỗi tiến trình Node; toàn bộ hàng đợi tối đa 8 tác vụ, mỗi tài khoản tối đa 1 tác vụ đang chờ/chạy. Tối đa 2 upload của chức năng này đồng thời; mỗi tài khoản chỉ 1 upload; giới hạn gửi mới 6 lần/phút/IP.
- Tối đa 500 báo cáo chưa hết hạn trong kho. Nếu đầy, yêu cầu mới bị từ chối thay vì tăng bộ nhớ không giới hạn.
- FFmpeg dùng một luồng decode/filter/encode cho bước phân tích. Mỗi lệnh có timeout và toàn tác vụ tối đa 5 phút. Hủy tác vụ sẽ kết thúc tiến trình con và dọn input/ảnh dở dang.
- Trong cùng tiến trình Node, phân tích chờ render Creator và media queue đang chạy; các queue đó cũng không khởi chạy việc mới khi đang phân tích. Sau khi phân tích xong, queue Creator được đánh thức lại. Đây không phải khóa tài nguyên toàn máy: download, HTML Studio và các tiến trình khác vẫn có thể sử dụng CPU.
- Bản này dành cho **một tiến trình web Node**. Chưa có worker phân tích từ xa hoặc điều phối giữa nhiều VPS/PM2 cluster. Không chạy nhiều replica chung kho reference-analysis cho tới khi có điều phối chung.
- Lưu `DATA_DIR/reference-analysis` trên ổ bền vững. Báo cáo đã xong tồn tại sau restart; tác vụ bị gián đoạn được đánh dấu lỗi và yêu cầu phân tích lại, không âm thầm chạy lại. Khi dừng server bằng SIGTERM/SIGINT, tiến trình phân tích được dừng cùng.

## Bảo mật được giữ và bổ sung

Kế thừa bản vá OAuth state, Origin/CSRF, quyền file Threads và thư viện của security patch trước. API báo cáo/ảnh mới bắt đăng nhập ở production, kiểm tra owner trên từng yêu cầu và trả `private, no-store`. Giới hạn upload/định dạng, kiểm tra magic bytes rồi probe video thật. FFmpeg được chạy bằng mảng tham số, không dùng shell; chỉ cho phép giao thức file/pipe và demuxer MOV/Matroska/WebM. Chọn cùng stream video đầu tiên đã được probe để tránh xử lý nhầm stream khác.

Đọc báo cáo/ảnh không tiêu tốn hạn mức khởi tạo tác vụ nặng; vẫn chịu giới hạn API chung và kiểm tra quyền.

Endpoint học phong cách AI cũ `/api/video60/analyze-style` cũng được thêm kiểm tra đăng nhập trước upload ở production. Lỗi lưu trữ của chức năng mới không trả đường dẫn hệ thống cho người dùng.

Ngoài ra, sửa lỗi dữ liệu lịch sử trình duyệt rỗng/null hoặc sai kiểu làm Creator báo lỗi ở lần mở đầu tiên. Lỗi localStorage bị chặn/đầy không còn làm dừng module lịch sử đó.

## Cập nhật

1. Sao lưu mã nguồn, `.env`, database và toàn bộ DATA_DIR. Giải nén bản mới ở thư mục riêng; giữ cấu hình và dữ liệu hiện có khi chuyển bản.
2. Dùng Node/npm theo `package.json`, chạy `npm ci` ở thư mục gốc và trong template-engine. Không có thư viện production mới so với security patch trước. ZIP không chứa node_modules, trình duyệt kiểm thử hoặc FFmpeg dành cho máy kiểm thử.
3. Web công khai phải dùng `NODE_ENV=production`; giữ APP_BASE_URL/CALLBACK_URL đúng domain, các secret và danh sách Gmail admin hiện có. DATA_DIR phải được giữ qua lần khởi động lại.
4. Kiểm tra FFmpeg/FFprobe, khởi động lại một tiến trình web. Làm mới trang để service worker nhận cache 1.0.20.
5. Trên staging, thử video 5–30 giây; xem cảnh, thử tải lại trang, hủy và áp dụng trên dự án của bạn. Dùng tài khoản B để xác minh không mở được ảnh/báo cáo của tài khoản A.

## Kiểm chứng của bản bàn giao

- Kiểm thử mới `npm run test:reference`: 11 bài, gồm pipeline FFmpeg trên video ba màu có điểm cắt biết trước, video lỗi/quá 60 giây, quyền HTTP, hàng đợi, hủy, timeout, giữ báo cáo, restart và co giãn nhịp trên nội dung riêng.
- Trình duyệt Chromium với server thật và dữ liệu kiểm thử: upload/tách cảnh/đọc ảnh, khôi phục sau reload, áp dụng lên storyboard riêng được chuẩn bị sẵn, chặn template khóa, chuyển về dựng tự do; không có page error. Kiểm tra panel ở 320/390/844/1440 px, không tràn ngang trong panel.
- Giữ các kiểm tra bảo mật/admin và kiểm tra mã nguồn, asset, UI, predeploy, Creator/release. FFprobe đã kiểm tra 34/34 preview template có sẵn hợp lệ.
- Đã xuất MP4 thật từ storyboard vừa áp dụng qua renderer của web, kiểm tra đầu ra vuông 1080×1080 và thời lượng khoảng 3 giây bằng FFprobe. Chưa gọi AI trả phí, thử Google production thật hoặc đo tải trên VPS của bạn. Các lỗi TypeScript của bộ AI-video đã ghi trong tài liệu security patch trước vẫn ngoài phạm vi đợt này; không tuyên bố toàn bộ CI/typecheck đã đạt.

Xem `BUILD-VALIDATION-1.0.20.txt` cho danh sách lệnh đã thực hiện. Mã nguồn mới không được coi là bản đã triển khai lên hệ thống đang phục vụ người dùng.
