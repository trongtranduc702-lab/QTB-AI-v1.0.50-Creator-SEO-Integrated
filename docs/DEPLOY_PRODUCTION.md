# QTB.AI 1.0.9 — Triển khai và kiểm thử

## 1. Chuẩn bị

Dùng bản nguồn này trên cả Core và Worker. Cài dependency theo lockfile bằng `npm ci`; với Creator, cài dependency trong `template-engine` theo hướng dẫn riêng. Worker cần FFmpeg/ffprobe. Cấu hình secret trực tiếp trên máy chủ; không đưa token vào chat, báo cáo hay ZIP.

Đọc `.env.production.example` và giữ các thiết lập đăng nhập, session, provider, giới hạn chi phí đang dùng. Trên Core đặt `QTB_NODE_ROLE=core`; trên Worker đặt `QTB_NODE_ROLE=worker`. Hai máy dùng cùng token worker và kho dữ liệu chia sẻ. Vì payload có đường dẫn tuyệt đối, mount dữ liệu phải khớp trên hai máy.

Chạy kiểm tra nguồn theo README trước khi triển khai. Đây là kiểm tra nguồn, không phải kết quả triển khai thật.

## 2. Readiness và kho tệp dùng chung

Chạy từ thư mục ứng dụng trên **Core đã triển khai**, sau khi `.env`/môi trường có:

```text
PRODUCTION_URL=https://<core-host>
QTB_MEDIA_WORKER_URL=https://<worker-host>
QTB_MEDIA_WORKER_TOKEN=<configured-secret>
QTB_NODE_ROLE=core
DATA_DIR=<shared-mount-path>
PRODUCTION_CHECK_SHARED_STORAGE=1
```

```bash
node scripts/production-remote-check.js
```

Các địa chỉ phải là origin, không có path/query/password. Kiểm tra yêu cầu JSON đúng trạng thái, đúng phiên bản đang triển khai, Core/Worker đúng vai trò và không chuyển hướng. Không tắt xác minh TLS. Worker HTTP chỉ dùng cho mạng riêng/tunnel đã cấu hình với `QTB_ALLOW_INSECURE_WORKER_HTTP=1`.

Probe tạo một tệp nhỏ trong `DATA_DIR/.qtb-probes`, yêu cầu Worker đọc và đối chiếu SHA-256/kích thước, rồi xóa tệp probe trong `finally`. Không quét/xóa kết quả người dùng. Kiểm tra này xác nhận Core ghi → Worker đọc; E2E tiếp theo xác nhận Worker tạo kết quả → Core đọc.

Mã thoát: 0 PASS trong phạm vi readiness; 1 FAIL; 2 BLOCKED. Báo cáo không chứa token hay nội dung phản hồi thô. Nếu BLOCKED/FAIL, sửa nguyên nhân trước khi tăng tải.

## 3. Media E2E trên hai VPS

Sau readiness PASS, cấu hình `QTB_E2E_CORE_URL` trỏ đúng Core, `QTB_E2E_ALLOW_REMOTE=1`; bỏ `QTB_E2E_SKIP_MEDIA` nếu có. Chạy trên Core:

```bash
node scripts/test-vietsub-2vps-e2e-v10250.js
```

Script tạo video mẫu và công việc Coin=0, dispatch sang Worker, kiểm tra output bằng ffprobe. Chỉ chạy một lần lúc ít tải. Nếu timeout, kiểm tra trạng thái Worker trước khi chạy lại; script cũ có thể để lại job lỗi để chẩn đoán. Đây là kiểm tra đường xử lý/cắt video, chưa chứng minh các provider AI hay thao tác tải trên trình duyệt.

Tiếp theo đăng nhập tài khoản thử, tạo một video ngắn qua giao diện, mở đúng job trong Lịch sử, xem và tải file; phát file tải được để xác nhận có hình/âm thanh. Thử cả Creator nếu dùng renderer đó.

## 4. iPhone thật

Ghi rõ mẫu máy, phiên bản iOS, trình duyệt, thời gian và mã job cho từng ca:

| Ca | Kết quả cần đạt |
|---|---|
| Nhập nội dung, mở/đóng bàn phím | Nút chính còn nhìn thấy, không cuộn giật hoặc zoom ngoài ý muốn |
| Upload rồi mất mạng/kết nối lại | Báo trạng thái rõ; có thể tiếp tục và không sinh job trùng |
| Chuyển ứng dụng khi job chạy | Quay lại thấy trạng thái mới nhất, không trừ Coin lần hai |
| Kết quả hoàn tất | Xem inline, tải vào Files và phát lại được |
| Lỗi/thử lại/hủy | Đúng job bị tác động, trạng thái/Coin phù hợp |

`test-mobile-safari-v10300.js` chỉ mô phỏng visualViewport, không thay thế bảng thử thiết bị thật.

## 5. Benchmark thật

Sau khi hoàn tất E2E, trong phiên ít tải đặt `BENCHMARK_URL` bằng Core origin, `BENCHMARK_ALLOW_REMOTE=1`, `BENCHMARK_AUTOSTART=0`, `BENCHMARK_TIERS=20,50,100` rồi chạy:

```bash
node scripts/benchmark-suite.js
```

Giữ cơ chế dừng khi tỷ lệ lỗi cao. Báo cáo trong `benchmark-reports/latest.json`. Mặc định chỉ đo HTTP `/healthz`; 100 request đồng thời không có nghĩa dựng được 100 video đồng thời. RAM/CPU trong báo cáo thuộc máy chạy script; theo dõi Worker riêng khi thử media.

## 6. Sao lưu và phục hồi

`node scripts/test-restore-rehearsal.js` thử dữ liệu mẫu trong thư mục tạm riêng, xác nhận phục hồi đúng byte, tạo safety snapshot và từ chối backup hỏng.

Để diễn tập bản sao production: tạo/kiểm tra snapshot bằng `node scripts/dr-backup.js create` và `node scripts/dr-backup.js verify <snapshot-name>`, sao chép snapshot sang máy thử cô lập, đặt DATA_DIR riêng trước khi nạp module rồi dùng `disaster-recovery.restore(name,{confirmation:'RESTORE-DR'})`. Chỉ khởi chạy web trên dữ liệu đã phục hồi ở môi trường thử, không nối Worker/provider thật. Đối chiếu tài khoản thử, lịch sử và số dư trước/sau. Không phục hồi lên database đang phục vụ.

Snapshot DR này chứa JSON database; không bao gồm media, secret hoặc bản sao PostgreSQL. Nếu chạy PostgreSQL cần quy trình backup/restore riêng cho PostgreSQL. Ghi thời gian phục hồi, phạm vi dữ liệu và kết quả đối chiếu.

## 1.0.9 public access hardening
- `/admin`, `/admin/`, `/admin.html` are no longer public static pages. Admins first sign in with an allowlisted Google account, then enter the server-configured `ADMIN_GOOGLE_PASSWORD` (minimum 12 characters) at `/admin-login.html`. Set it in the hosting environment; do not place the password in public files or source control.
- `/downloads/*` and `/previews/*` require the signed-in owner in production; staff sessions may inspect them for support/operations.
- Do not configure Nginx to serve DATA_DIR `/downloads` or `/previews` directly; proxy these paths through the Node app so ownership checks run.
