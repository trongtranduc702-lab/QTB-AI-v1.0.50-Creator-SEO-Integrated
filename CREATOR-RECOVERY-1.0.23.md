# QTB.AI 1.0.23 — lưu và khôi phục dự án Creator

Bản này nâng phần lưu dự án đang có, kế thừa AI video mẫu và các bản sửa trước. Không gọi AI khi lưu, mở lại hay nhân bản dự án. Chưa triển khai lên VPS của bạn.

## Những gì được lưu

- Video nguồn đã chọn, video tham khảo, ảnh/video test template và B-roll theo đúng thứ tự.
- Nguồn dựng đã dùng để lập storyboard, kể cả nguồn đã cắt; nguồn này được giữ riêng với video gốc để các mốc cảnh không bị lệch khi mở lại.
- Kịch bản, thứ tự và thông số cảnh, caption/lời đọc, style, vùng cắt, thời lượng, tỷ lệ, lựa chọn template và dữ liệu nhập vào template.
- Bản nháp Scene Director/cấu trúc cảnh, cài đặt giọng đọc và phụ đề hiện có trong Creator Suite.
- Tên dự án và ghi chú review. Bản xuất/tác vụ render vẫn theo Video Library hiện có.

Video mẫu đã tách cảnh và kết quả AI vẫn có thời hạn riêng của tính năng đó. Lưu tệp video tham khảo trong Creator không kéo dài thời hạn báo cáo AI. Âm thanh đã tạo bởi dịch vụ khác không được hứa sẽ nằm trong một gói dự án độc lập.

Bản lưu hiện tại được khôi phục; toàn bộ lịch sử Hoàn tác/Làm lại của tab không được đồng bộ qua phiên.

## Cách dùng và trạng thái

1. Chọn nguồn, thêm B-roll, sửa kịch bản như trước. Creator tự lưu thay đổi. Có thể bấm **Lưu ngay**, **Lưu lại** hoặc **Lưu bản nháp** để thử đồng bộ ngay.
2. **Đã lưu trên máy** nghĩa là bản nháp và tệp đã nằm trong IndexedDB của trình duyệt hiện tại; chưa đảm bảo đã lên máy chủ.
3. **Đã lưu đầy đủ lên máy chủ** nghĩa là snapshot và những tệp cần cho dự án đã được lưu riêng trong DATA_DIR. Khi thấy trạng thái này, có thể mở lại đường dẫn dự án trên trình duyệt/thiết bị khác với tài khoản có quyền.
4. **Chưa đồng bộ máy chủ**: giữ bản nháp trên trình duyệt đó; có mạng thì bấm **Lưu lại**. Không cần sửa thêm một ký tự để kích hoạt thử lại. Lưu thành công nhưng mất phản hồi sẽ được phát lại đúng mã lượt lưu trước khi gửi thay đổi mới.
5. Nếu tải thiếu tệp, phần kịch bản vẫn mở cùng cảnh báo. Bấm **Mở lại tệp** khi có mạng. Hệ thống chặn lưu máy chủ khi tệp đang thiếu, tránh ghi đè bằng bản mất media. Nếu tệp trên máy chủ đã hỏng/xóa thì cần khôi phục bản sao lưu.
6. Hai tab/thiết bị sửa khác nhau sẽ báo xung đột. Chọn **Lưu bản sao** để giữ thay đổi của tab này trong dự án mới, hoặc **Tải bản máy chủ** để bỏ thay đổi chưa đồng bộ ở tab này sau xác nhận.
7. Trong Projects, mở/đổi dự án sẽ cập nhật đường dẫn `?project=...` đúng dự án. Nhân bản giữ cả tệp riêng và thư viện asset của dự án. Xóa dự án sẽ xóa các tệp này; thao tác bị chặn nếu dự án đang có render chờ/chạy. Bản xuất cũ vẫn ở Video Library.

Nếu chỉ xuất JSON, đó là thông tin dự án, không phải gói chứa video/ảnh. Nhập JSON sang dự án mới cần chọn lại nguồn/media; các tham chiếu asset của dự án cũ không được tự gán sang dự án mới.

## Mất mạng, đóng trang và quyền truy cập

Dự án đang mở vẫn giữ thay đổi trên trình duyệt khi mất kết nối lưu. Khi đóng trang quá nhanh, hệ điều hành tắt ứng dụng, hết dung lượng hoặc trình duyệt từ chối IndexedDB, lần ghi cuối có thể chưa hoàn tất. Chờ thông báo lưu trước khi đóng; nếu chưa lưu được ở cả máy lẫn máy chủ thì giữ trang mở và thử lại.

Khi tải lại trang, cần kết nối để xác minh tài khoản trước khi tự mở bản nháp. Bản này không cam kết mở lại hoàn toàn khi thiết bị đang ngoại tuyến. Nếu xác minh thất bại, dữ liệu nháp vẫn được giữ; kết nối lại và tải lại trang. Dự án/tệp trên máy chủ vẫn theo quyền Workspace, không công khai qua URL tệp.

Bản nháp mới được phân vùng theo tài khoản, dự án và tab. Các bản nháp tự động cũ trong localStorage không có dấu tài khoản sẽ không được tự nhập để tránh lẫn dữ liệu khi đổi tài khoản. Trước khi cập nhật, nên lưu các dự án đang mở bằng bản cũ và giữ tệp gốc. Những tệp bản cũ chưa từng lưu lên server không thể tự khôi phục từ snapshot chỉ có chữ.

Tệp trình duyệt được lưu riêng với metadata: sửa chữ không ghi lại một blob video lớn. Xóa dữ liệu trang, chế độ riêng tư hoặc đổi trình duyệt có thể mất bản nháp chưa đồng bộ. Chưa có chức năng tự dọn các blob cũ trong trình duyệt; theo dõi dung lượng, chỉ xóa dữ liệu trang sau khi đã đồng bộ các dự án cần giữ.

## Cập nhật máy chủ

Sao lưu DB và **toàn bộ DATA_DIR**, giữ nguyên `.env` riêng trước khi thay mã nguồn. Cài dependencies theo quy trình đang dùng (`npm ci` ở thư mục chính và phần template-engine nếu cần), rồi khởi động lại ứng dụng. Bản này không thêm hay đổi phiên bản thư viện.

Thư mục mới: `DATA_DIR/creator-project-media/`. Các tệp đã lưu ở đây không theo vòng dọn upload tạm 48 giờ. Phải giữ cùng `creator-projects/`, `creator-assets/`, DB/Workspace và các thư mục dữ liệu khác khi chuyển VPS. Không chỉ sao chép các file JSON.

Giới hạn mặc định trong mã dịch vụ: 4 GB/tệp, 20 B-roll trong dự án đang sửa, 120 tệp nội dung khác nhau được giữ theo một dự án, 12 GB/dự án và 100 GB tổng kho `creator-project-media`. Tệp giống nội dung trong cùng dự án được dùng lại. Các nguồn cũ chưa tự dọn để tránh mất bản nháp/khôi phục; hạn mức tính cả chúng. Bản sao có dữ liệu riêng và được tính hạn mức; hard link có thể giảm dung lượng vật lý trên cùng ổ đĩa. Asset Library hiện có giữ hạn mức riêng.

Đóng hoặc tải lại các tab bản cũ sau cập nhật. Server yêu cầu revision cho thao tác ghi dự án đã tồn tại; một tab dùng mã cũ có thể bị từ chối thay vì âm thầm ghi đè. Service worker đã đổi cache sang 1.0.23.

Vẫn dùng một tiến trình Node quản lý DB JSON và dữ liệu này. Chưa phải bản đồng bộ giao dịch/hàng đợi để chạy hai VPS cùng ghi DATA_DIR. Không cần thêm VPS chỉ để dùng chức năng lưu mới.

## Kiểm chứng

Xem `BUILD-VALIDATION-1.0.23.txt` và `VALIDATION-1.0.23/` trong ZIP. Đã thử trình duyệt Chromium với video thật, tải lại, trình duyệt sạch, khởi động lại máy chủ, dọn upload tạm, mất kết nối lưu, mất phản hồi, tải thiếu tệp, xung đột hai tab và đổi tài khoản thử. Đã xuất MP4 thực 1080×1080, khoảng 2,97 giây từ fixture 3 giây; không gọi AI trả phí.

Chưa thử tệp nhiều GB, tải cao trên VPS, Safari/iPhone thật hoặc đăng nhập Google production. Những lỗi TypeScript có sẵn ngoài phạm vi bản vá vẫn chưa xử lý; không tuyên bố toàn bộ CI đạt.
