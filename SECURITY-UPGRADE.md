> Tài liệu lịch sử của security patch trên nền 1.0.19; các bản sửa được kế thừa trong 1.0.20. Kết quả và hướng dẫn của lần nâng cấp mới nằm trong REFERENCE-VIDEO-1.0.20.md và BUILD-VALIDATION-1.0.20.txt.

# QTB.AI 1.0.19 — Security patch 1

Ngày bàn giao: 10/11/2026. Bản vá mã nguồn dựa trên ZIP QTB-AI-v1.0.19 của bạn; chưa triển khai lên hosting. Giữ version ứng dụng 1.0.19 để tương thích các kiểm tra phiên bản hiện có; phân biệt bản này bằng hậu tố security.1 của file ZIP và tài liệu này.

## Đã sửa

- Bật OAuth `state` của Passport cho Google: ràng buộc callback với phiên bắt đầu đăng nhập, từ chối callback thiếu/sai state, khác phiên và phát lại.
- So sánh Origin đầy đủ, gồm giao thức, với APP_BASE_URL (hoặc CALLBACK_URL). Khi chưa cấu hình, dùng protocol và Host của request. Không tin trực tiếp X-Forwarded-Host. Chặn cả form POST cross-site dạng navigation tới /api và /auth.
- Yêu cầu có cookie không còn được bỏ qua CSRF chỉ vì thiếu cookie qtb.csrf. Token header phải đúng dạng hex trước khi so sánh để tránh lỗi khi nhận chuỗi đa byte.
- Chỉ miễn CSRF cho đúng /api/sepay/webhook (có thể có dấu / cuối); webhook vẫn kiểm tra API key của SePay. Đồng bộ logic phía trình duyệt.
- Bắt buộc tài khoản đăng nhập cho các thao tác thay đổi dữ liệu của Motion, Threads và HTML Studio ở production, trước khi nhận upload/gọi AI/render. Giữ hành vi thử nghiệm local ở development.
- Gắn ownerId vào giọng và video Threads mới. Chỉ chủ sở hữu đọc được file và dùng phiên giọng để render ở production. Chặn truy cập metadata và file trung gian qua đường dẫn Threads. Gắn cùng kiểm tra chủ sở hữu khi tham chiếu output qua lớp private-media-access.
- Đổi cache service worker và phiên bản script bảo mật để trình duyệt nhận bản sửa.
- Nâng Express 4.22.2 → 4.22.3, Multer 2.2.0 → 2.5.0; cập nhật các thư viện phụ thuộc bị cảnh báo trong lockfile.
- Nâng đồng bộ các package Remotion 4.0.451 → 4.0.542 và cập nhật các phụ thuộc bị cảnh báo, gồm PostCSS. Không chạy install scripts trong lúc cập nhật/kiểm tra tại đây.

## Kết quả kiểm tra

- `npm run check`: đạt toàn bộ chuỗi kiểm tra có sẵn.
- `npm run test:security-hardening`: 9/9 đạt, gồm kiểm tra OAuth qua máy chủ HTTP localhost với phản hồi provider mô phỏng; không gọi tài khoản Google thật.
- `npm run test:admin-google-gate`: 12/12 đạt.
- `npm run test:public-security`: 9/9 đạt.
- Kiểm tra narration và progress Threads: 9/9 đạt.
- `node --test scripts/test-html-studio.js`: 4/4 đạt.
- `npm run check:creator`: đạt, 101 module.
- `npm run release:check`: đạt.
- `npm test` trong template-engine: 33 file, 69/69 bài đạt sau cập nhật cuối.
- `npm audit --omit=dev` ở thư mục gốc: 0 cảnh báo.
- `npm audit --package-lock-only --omit=dev` ở template-engine: 0 cảnh báo. Hai kết quả chỉ phản ánh dữ liệu advisory npm tại lúc kiểm tra và phạm vi phụ thuộc production, không chứng minh ứng dụng không còn lỗ hổng.

## Giới hạn kiểm chứng

- `check:types` trong template-engine chưa đạt: AiVideoLayout truyền các thuộc tính phụ đề mà FreeStyleLayoutProps chưa khai báo; test asset-library suy luận mảng never[]; test final-quality-gate dùng hash thay vì fingerprint. Các file nguồn này giữ nguyên từ ZIP gốc, không thuộc các bản sửa bảo mật trên.
- `check:templates` không đạt kiểm tra preview vì môi trường không có ffprobe. Chưa chạy xuất MP4 thực tế sau nâng Remotion, chưa gọi OCR/TTS trả phí hoặc đăng nhập Google thật.
- Chưa rà soát toàn diện mọi luồng URL tải về/SSRF, mọi chỗ hiển thị HTML/XSS, cơ chế tính tiền hoặc cấu hình máy chủ. CSP hiện còn cho inline script; đây là đợt gia cố cụ thể, không phải chứng nhận pentest toàn bộ.

## Cập nhật trên máy đang chạy

1. Sao lưu mã nguồn, `.env` và toàn bộ dữ liệu bền vững trước khi cập nhật. Giải nén bản mới vào thư mục riêng; không ghi đè/xóa `.env`, DATA_DIR, database hay tệp người dùng hiện có.
2. Dùng `NODE_ENV=production` cho web công khai. Đặt `APP_BASE_URL=https://TEN-MIEN-CUA-BAN` đúng địa chỉ người dùng truy cập; đặt CALLBACK_URL đúng callback Google và khớp cấu hình Google Console. Nếu web dùng nhiều tên miền, chuyển hướng về một tên miền chính trước khi vào ứng dụng.
3. Giữ SESSION_SECRET đủ mạnh và ổn định, ADMIN_GOOGLE_EMAILS của bạn, ADMIN_PASSWORD_LOGIN_ENABLED=0 và các secret hiện có. Không đưa secret vào ZIP hoặc frontend.
4. Chạy `npm ci` ở thư mục gốc và `npm ci` trong template-engine theo quy trình cài đặt hiện tại của bạn. Giữ Chromium, FFmpeg và FFprobe được cài đầy đủ trên máy triển khai.
5. Reverse proxy phải ghi đè các header chuyển tiếp bằng giá trị đáng tin, đặt đúng TRUST_PROXY_HOPS cho số proxy thực tế; hạn chế truy cập trực tiếp cổng Node từ Internet. Khởi động lại ứng dụng.
6. Các giọng/video Threads cũ chưa có metadata chủ sở hữu sẽ bị từ chối truy cập ở production. Tạo lại giọng/video cần dùng; bản vá không tự gán chủ cho file cũ và không xóa chúng.
7. Trên staging, thử Google login, nhận chữ/tạo giọng/xuất và tải video bằng tài khoản A, rồi xác minh tài khoản B không mở được URL của A. Kiểm tra Coin/thanh toán theo quy trình đang dùng. Đăng nhập Google đang bắt đầu trước khi cập nhật có thể cần bắt đầu lại.

## Tài liệu tham chiếu

- Passport: https://www.passportjs.org/concepts/oauth2/authentication/
- Express và proxy: https://expressjs.com/en/guide/behind-proxies/

Chi tiết thay đổi và lockfile đi kèm trong ZIP. Báo cáo npm audit gốc và bộ dựng video được đặt trong thư mục SECURITY-REPORTS của gói bàn giao.
