# AGENTS.md — Quy tắc sửa lỗi QTB.AI

Đọc trước khi sửa bất kỳ lỗi nào. Mục tiêu là xử lý đúng lỗi được giao và giữ các luồng đang chạy hoạt động đầy đủ từ đầu đến cuối.

## Phân tích trước khi sửa

1. Ghi lại lỗi, các bước gây lỗi, kết quả mong đợi và phiên bản đang chạy. Tái hiện trên bản hiện tại và dùng log hoặc bài kiểm tra để khoanh vùng nguyên nhân.
2. Xác định tệp cần sửa, nơi gọi nó và các trang hoặc API dùng chung. Ghi lại những luồng đang chạy để có mốc đối chiếu. Nếu lỗi chỉ xảy ra trên VPS, kiểm tra phiên bản triển khai, cấu hình và worker trước khi sửa code.
3. Giải thích ngắn gọn nguyên nhân dựa trên bằng chứng. Nếu chưa chắc, kiểm chứng giả thuyết trước khi đổi code.

## Giới hạn thay đổi

- Sửa đúng tệp và đúng đoạn cần thiết. Giữ nguyên hành vi, giao diện, API và dữ liệu của các phần ngoài phạm vi. Giữ lại mọi thay đổi sẵn có của chủ web.
- Nếu sửa một phần dùng chung, kiểm tra các nơi đang gọi phần đó. Xin duyệt trước nếu phải thay đổi hành vi của luồng khác hoặc mở rộng phạm vi đã giao.
- Tự xử lý mọi lỗi phát sinh do bản sửa. Ghi riêng lỗi có sẵn để chủ web quyết định. Bảo vệ khóa API, token và dữ liệu người dùng trong log và gói bàn giao.

## Kiểm tra cả luồng

- Làm lại đúng các bước gây lỗi và đi tiếp đến kết quả cuối cùng. Ví dụ, sửa nút xuất của Creator thì phải thử chọn mẫu, lưu storyboard, xuất xong, mở và tải MP4. Nếu bật giọng đọc, kiểm tra cả âm thanh trong video.
- Đối chiếu với bản trước khi sửa. Chạy lại các luồng sử dụng phần vừa thay đổi và kiểm tra các chức năng đang có như đăng nhập, quyền khách, Creator, Threads City, HTML → MP4, Vietsub và admin theo tính năng của phiên bản đó.
- Dùng các bài kiểm tra có sẵn trong `package.json`. Trên bản Creator Kim, có thể chạy `npm run ci`, `npm run test:smoke` và các bài kiểm tra riêng của luồng đã sửa. Với Creator 2.5D, chạy thêm `npm run test:creator-readiness` và `npm run test:creator-motion`.
- Ghi rõ bước nào đã chạy thực tế, bước nào dùng API mô phỏng và bước nào còn cần xác minh trên VPS. Sửa các lỗi phát sinh, kể cả lỗi nhỏ, rồi kiểm tra lại trước khi bàn giao.

## Bàn giao để thay tệp trực tiếp

1. Gửi **toàn bộ nội dung cuối cùng của đúng các tệp đã thay đổi**, kèm đường dẫn tính từ gốc dự án. Nếu đã sửa trực tiếp trong dự án, chỉ rõ các tệp hoàn chỉnh để chủ web lấy.
2. Ví dụ, nếu bản vá sửa `public/video60.html` và `public/js/creator-wizard.js`, bàn giao đủ hai tệp hoàn chỉnh và ghi rõ vị trí thay. Nội dung khác trong từng tệp vẫn được giữ như bản gốc.
3. Nếu các tệp phải cập nhật cùng lúc, gom chúng thành một bộ theo đúng cấu trúc thư mục. Chủ web thực hiện một lần thay tệp, thay vì tự ghép đoạn code hay làm thêm nhiều bản vá nhỏ.
4. Kèm tóm tắt nguyên nhân, danh sách tệp cần thay, kết quả kiểm tra trước và sau, cùng phần còn cần xác minh. Nếu có thao tác riêng trên VPS như đổi biến môi trường hoặc khởi động lại dịch vụ, ghi rõ thao tác và lý do.
