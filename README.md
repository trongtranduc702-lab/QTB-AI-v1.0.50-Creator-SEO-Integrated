# QTB.AI 1.0.29

Sửa đầu ra Creator và chuyển cảnh: [CREATOR-OUTPUT-1.0.29.md](CREATOR-OUTPUT-1.0.29.md).

# QTB.AI 1.0.28

Qubi mới và QR Agribank trong trang nạp: xem [QUBI-QR-1.0.28.md](QUBI-QR-1.0.28.md).

# QTB.AI 1.0.27

Các lựa chọn camera trong Creator và xem thử chuyển động: [CREATOR-CAMERA-1.0.27.md](CREATOR-CAMERA-1.0.27.md).

# QTB.AI 1.0.26

Đường camera nhiều điểm trong từng cảnh: xem [CREATOR-CAMERA-1.0.26.md](CREATOR-CAMERA-1.0.26.md).

# QTB.AI 1.0.25

Bản sửa Creator: cadence nguồn, camera mượt, transition giữa cảnh và phát timeline tự nhiên. Xem [CREATOR-SMOOTH-1.0.25.md](CREATOR-SMOOTH-1.0.25.md).

# QTB.AI 1.0.24 — hoàn thiện 10 nhóm nâng cấp Studio

Trung tâm công việc, kiểm tra trước khi xuất, phụ đề SRT, hạn mức Coin, kho media cá nhân, vận hành, snapshot đầy đủ và executor Creator riêng. Xem [hướng dẫn 1.0.24](STUDIO-SUITE-1.0.24.md). Giữ `.env` riêng và toàn bộ `DATA_DIR`; chưa tự triển khai lên VPS.

# QTB.AI 1.0.23 — lưu đầy đủ dự án Creator

Giữ nguồn video/B-roll, kịch bản, template và cài đặt; khôi phục sau tải lại hoặc gián đoạn đồng bộ, xử lý xung đột bằng bản sao. Xem [hướng dẫn 1.0.23](CREATOR-RECOVERY-1.0.23.md). Giữ `.env` riêng và toàn bộ `DATA_DIR`.

# QTB.AI 1.0.22 — AI phân tích video mẫu và viết storyboard

Báo giá Coin trước khi chạy; giải thích ảnh từng cảnh, tạo bản nháp theo sản phẩm của bạn, sửa trong Director rồi áp dụng vào video nguồn. Xem [hướng dẫn 1.0.22](REFERENCE-AI-1.0.22.md). Giữ `.env` riêng và toàn bộ `DATA_DIR` khi cập nhật.

# QTB.AI 1.0.21 — Threads City lưu dự án và chạy nền

Tự lưu ảnh/clip/lời đọc, mở lại dự án, tạo giọng và xuất video khi chuyển trang, thử lại phần còn thiếu. Xem [hướng dẫn 1.0.21](THREADS-PROJECTS-1.0.21.md) trước khi cập nhật; giữ toàn bộ DATA_DIR và cấu hình riêng. Kế thừa tính năng video mẫu và bản vá bảo mật trước.

# QTB.AI 1.0.20 — Phân cảnh video mẫu

Creator có thêm tách cảnh bằng FFmpeg, ảnh đại diện và áp dụng nhịp cắt lên storyboard riêng. Không gọi AI ở bước tách cảnh. Xem [hướng dẫn bản 1.0.20](REFERENCE-VIDEO-1.0.20.md) về giới hạn, cách dùng và cập nhật VPS. Kế thừa bản vá bảo mật trước.

> **Security patch 1:** Đã gia cố OAuth/CSRF, quyền truy cập Threads và cập nhật thư viện. Xem [SECURITY-UPGRADE.md](SECURITY-UPGRADE.md) trước khi cập nhật; file Threads cũ thiếu metadata sẽ cần tạo lại ở production.

# QTB.AI 1.0.19 — Threads City gọn hơn, Qubi báo tiến độ

Threads City (`/threads.html`) có 3 bước: chọn ảnh và clip nền → kiểm tra lời đọc, tạo giọng → xem trước và xuất MP4. Chọn nhiều ảnh theo thứ tự; mỗi cảnh thu gọn thành ảnh nhỏ và một dòng nội dung, chỉ mở cảnh cần sửa. Căn vị trí ảnh nằm trong phần tùy chọn. Trên điện thoại, xem trước mặc định đóng để thao tác chính hiện trước, không có vùng cuộn lồng nhau. Giữ 9:16 và xuất theo thời lượng giọng từng ảnh.

Qubi hiển thị một thanh gọn trên trang: nhận chữ ảnh nào, số giọng đã tạo, tải tệp và số giây máy chủ đã ghép. Chạm chữ Qubi hoặc linh vật để mở chi tiết. Nhận chữ, tạo giọng hoặc xuất lỗi đều giữ ảnh và lời đọc để kiểm tra lại; chỉ báo xong khi máy chủ trả video hợp lệ. Các tác vụ này cần giữ trang mở; chưa có phục hồi tác vụ Threads sau khi tải lại trang.

API tạo giọng và render hỗ trợ thêm `?stream=1` để trả tiến độ NDJSON trên chính kết nối yêu cầu. Các client cũ tiếp tục nhận JSON như trước. Không thêm endpoint công khai để tra dữ liệu tác vụ; không dùng phần trăm giả theo thời gian. Proxy cần cho phép truyền phản hồi theo luồng (`X-Accel-Buffering: no`). Máy chủ vẫn cần cấu hình OpenAI và FFmpeg như bản trước.

Tên hiển thị được sửa thành **Threads City** trên trang và menu. URL tệp đầu ra cũ giữ tương thích; tên tải về là `threads-city.mp4`. Thay đổi nội dung hoặc giọng sẽ yêu cầu tạo giọng lại trước khi xuất, tránh dùng âm thanh cũ.

## Các chức năng Admin giữ từ bản 1.0.18

Trang `/admin.html` dùng bố cục riêng: menu theo nhóm, tổng quan có số liệu thật, việc cần xử lý, hàng đợi, chi phí, biểu đồ yêu cầu thanh toán 7 ngày theo giờ Việt Nam và giao dịch gần nhất. Bỏ biểu đồ/hoạt động mẫu và các nút trang trí chưa có chức năng; giảm icon, dùng nhãn chữ. Menu tìm được cả từ khóa không dấu. Mỗi mục có tiêu đề, mô tả và nút làm mới; tự cập nhật khi trang hiển thị, tạm dừng làm mới khi đang nhập liệu.

Danh sách nạp Coin có tìm kiếm, bộ lọc riêng, thẻ yêu cầu gọn và thông tin chuyển khoản/biên lai mở rộng. Giữ các chức năng người dùng, rút tiền, cộng tác viên, mã ưu đãi, tác vụ, lịch sử tải, API, giám sát/sao lưu và đối soát Coin. Lưu trữ/reset thống kê chuyển vào mục Giám sát & sao lưu, trong phần mở rộng, vẫn yêu cầu xác nhận. Mobile dùng menu trượt và bảng cuộn ngang bên trong, không ép toàn trang tràn ngang. Giảm chuyển động theo thiết lập thiết bị.

Sửa truy cập admin Google cho danh sách tác vụ, lịch sử tải và ảnh biên lai: dùng phiên Google đã được cấp quyền thay cho việc chỉ nhận Bearer token. Tài khoản ngoài danh sách vẫn bị chặn; quyền hỗ trợ giữ giới hạn đọc và không được mở tài chính/tổng quan admin. API mới `/api/admin/dashboard` được bảo vệ bởi quyền admin hiện có, không chứa secret.

Kiểm tra: JS, inline JS, tài nguyên, liên kết/ID giao diện, 15 kiểm tra bảo mật, 12 kiểm tra admin Google, 3 kiểm tra dữ liệu biểu đồ/giờ Việt Nam và kiểm tra quyền qua API thật bằng dữ liệu cách ly. Kiểm tra trình duyệt các mục chính, bộ lọc, tìm kiếm, menu mobile và bố cục 320/390 px/desktop. Ảnh minh họa dùng tài khoản và giao dịch kiểm thử. Các chức năng render video/AI khác giữ nguyên từ bản trước; cấu hình Google riêng trong `.env` được giữ trên máy, không đóng gói trong ZIP.

# QTB.AI 1.0.17 — Google admin với một Gmail

`ADMIN_GOOGLE_EMAILS` nhận từ một Gmail quản trị trở lên. Gmail trong danh sách chỉ là bước xác nhận thứ nhất; admin phải nhập thêm `ADMIN_GOOGLE_PASSWORD` (tối thiểu 12 ký tự) trước khi được vào trang quản trị. Mật khẩu bổ sung được lưu trong biến môi trường server, không lưu trong mã nguồn hay trình duyệt. Phiên xác thực thứ hai hết hạn theo `ADMIN_GOOGLE_PASSWORD_SESSION_HOURS` (mặc định 12 giờ). Mặc định vẫn tắt đường đăng nhập admin dự phòng bằng username/password.

Điền `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_GOOGLE_EMAILS` và `ADMIN_GOOGLE_PASSWORD` trong `.env` cùng thư mục `package.json`. Đặt `CALLBACK_URL` đúng địa chỉ web; mặc định local là `http://localhost:3000/auth/google/callback`, phải trùng Authorized redirect URI trong Google Cloud Console. Lưu cấu hình rồi khởi động lại server. Client ID/Secret và mật khẩu không được đóng gói trong ZIP; cấu hình riêng trên mỗi máy/hosting. Mở `/auth/status` để kiểm tra server đã đọc OAuth, đăng nhập bằng Gmail admin, rồi nhập mật khẩu bổ sung ở trang xác minh. Việc server nhận đủ cấu hình chưa xác nhận Google chấp nhận secret và redirect URI.

Đã kiểm tra khởi động production với một admin, redirect đăng nhập Google, callback local, bảo vệ trang admin chưa đăng nhập; 12 kiểm tra quyền admin và các kiểm tra cú pháp/bảo mật đều qua. Giữ HTML Studio và chức năng 1.0.16.

# QTB.AI 1.0.16 — HTML → MP4 Studio

Trang `/html-video.html` có studio nhiều cảnh: thêm/nhân đôi/xóa/đổi thứ tự, ảnh riêng từng cảnh, chữ, bảng màu (kể cả nhập DESIGN.md), bố cục, hiệu ứng và thời lượng. Phát/dừng/tua xem trước, lưu/mở dự án JSON, tải HTML độc lập hoặc xuất MP4 trực tiếp. Video tối đa 10 cảnh/60 giây, mỗi cảnh 2–20 giây, 30 fps; khung dọc 720×1280, ngang 1280×720 hoặc vuông 720×720. Chưa có âm thanh trên trang studio HTML; giọng AI Threads vẫn giữ nguyên.

Xuất MP4 chạy trên máy chủ bằng Chromium/Playwright + FFmpeg, không gọi dịch vụ AI và không cần HyperFrames. Cài phụ thuộc cả thư mục gốc lẫn `template-engine`; cài Chromium qua `npx playwright install chromium` trong template-engine hoặc đặt `REMOTION_BROWSER_EXECUTABLE`. Đặt `FFMPEG_PATH` nếu FFmpeg không nằm trong PATH. Dockerfile hiện có đã bao gồm Chromium và FFmpeg. Khởi động lại máy chủ sau nâng cấp; mở HTML bằng máy chủ tĩnh chỉ dùng được phần chỉnh sửa/xem trước/tải HTML, không xuất MP4.

Mỗi tiến trình máy chủ xuất một video tại một thời điểm; trạng thái giữ trong RAM tối đa 1 giờ, không khôi phục tiến độ sau khi khởi động lại. Nhiều tiến trình cần hàng đợi chung nếu triển khai ở quy mô lớn. Ảnh được thu nhỏ trên thiết bị trước khi gửi trong dự án xuất MP4; lưu JSON để giữ bản chỉnh sửa trước khi tải lại trang. Chỉ nhận nội dung có cấu trúc và ảnh raster nhúng, không chạy mã HTML tùy ý. Hiệu ứng mặc định tắt khi thiết bị yêu cầu giảm chuyển động.

Kiểm tra: `npm run test:html-studio`, các kiểm tra JS/inline/assets và kiểm tra thực tế xuất MP4 qua API, đúng thứ tự cảnh, kích thước và thời lượng; xem giao diện ở 320/390 px và desktop. Giữ intro dọc và chức năng Threads từ 1.0.15.

# QTB.AI 1.0.15 — Intro dọc cho điện thoại

Intro dùng bản dọc 720×1560 riêng khi màn hình dọc, giữ logo và toàn bộ câu chữ trong vùng an toàn; bản ngang 1280×720 dùng khi màn hình ngang. Không phóng video ngang để lấp màn hình dọc. Tự đổi nguồn khi xoay thiết bị, chạm bất kỳ đâu đóng ngay. Giữ các chức năng chọn nhiều ảnh/cảnh và giọng AI của 1.0.14.

# QTB.AI 1.0.14 — Ảnh từng cảnh + giọng AI

Chọn ảnh 1/2/3… theo từng cảnh hoặc chọn nhiều ảnh cùng lúc (tối đa 10). Nhận chữ từ ảnh, xem lại lời đọc, tạo giọng AI riêng từng cảnh, nghe thử rồi xuất MP4. Mỗi ảnh giữ đủ thời lượng giọng đọc cộng khoảng nghỉ 0,35 giây. Đổi ảnh hoặc lời đọc sẽ yêu cầu tạo giọng lại. Không nhập bài viết/storyboard. Intro tự phủ kín màn hình điện thoại/máy tính, chạm bất kỳ đâu để đóng ngay. Ẩn thanh cuộn nhìn thấy; vẫn vuốt trang bình thường.

Máy chủ cần OPENAI_API_KEY, model ảnh cấu hình OPENAI_TEXT_MODEL, model giọng cấu hình OPENAI_TTS_MODEL, FFmpeg và FFprobe (FFMPEG_PATH, FFPROBE_PATH). Giọng tạo xong dùng trong 1 giờ; hết hạn hãy tạo lại. Lời đọc tối đa 4.000 ký tự/cảnh và 20.000 ký tự/tổng, video tối đa 10 phút. Nhận dạng ảnh có thể sai: xem lại chữ trước khi tạo giọng.

## Công cụ khác

AI Motion Graphics: `/motion-graphics.html` · API: `/api/motion/prompt-plan` và `/api/motion/prompt-render`.

## Qubi hướng dẫn theo thao tác

Vietsub/Creator tự chuyển bước theo sự kiện thật và giải thích lỗi. Menu Qubi có ba chế độ: Đầy đủ, Chỉ khi cần, Tắt tự động. Người dùng luôn tự xác nhận thiết lập và bấm nút xử lý.

## Qubi hướng dẫn theo trang

Qubi nhớ vị trí kéo thả, giới thiệu trang đích khi chuyển trong web, đi tới từng mục khi bấm Bắt đầu, nhớ bước để Tiếp tục hướng dẫn và có nút Sang công cụ khác. Bấm Để sau để đóng hoặc Ẩn Qubi trong menu. Không cần API AI. Xem [ghi chú Qubi](docs/QUBI-PAGE-COMPANION.md).

Qubi tự né nội dung khi rảnh; menu **Công việc đang theo dõi** khôi phục job qua các trang trong cùng tab sau khi xác nhận với máy chủ.

## Bắt đầu

- Hướng dẫn triển khai và kiểm thử: [DEPLOY_PRODUCTION.md](docs/DEPLOY_PRODUCTION.md).
- Phạm vi bản 1.0: [PRODUCTION-1.0.md](docs/PRODUCTION-1.0.md).
- Kết quả kiểm tra lần này: [VALIDATION-READINESS-UPDATE.md](docs/VALIDATION-READINESS-UPDATE.md).
- Ghi chú các phiên bản trước: [RELEASE-HISTORY-LEGACY.md](docs/RELEASE-HISTORY-LEGACY.md).

## Kiểm tra nguồn

```bash
node scripts/production-certify-v100.js
node --test scripts/test-production-remote-check.js
node scripts/test-mobile-safari-v10300.js
node scripts/test-restore-rehearsal.js
```

## Kiểm tra Core/Worker thật

Sau khi cấu hình trên Core, chạy `node scripts/production-remote-check.js`.
Báo cáo mặc định là `production-check-report.json`; mã thoát 0 = đạt phạm vi readiness, 1 = lỗi, 2 = thiếu cấu hình/kiểm tra.
Thiếu Worker hoặc chưa chạy kiểm tra shared storage không được coi là PASS.
Readiness PASS không thay thế chạy media thật, đo tải, phục hồi bản sao production hoặc thử iPhone thật.

## 1.0.1 — Qubi Stability
Qubi now avoids nearby controls with local-first placement, resists visualViewport jitter on mobile Safari, no longer creates the hidden drag-handle button, and stays visible in a smaller shelved state when the viewport is fully obstructed. Cross-page job continuity and guided tours remain unchanged.

## Smart Output V3 — voice-aware edit polish

Creator final planning now snaps nearby cuts to transcript boundaries, reduces repeated/aggressive camera motion, prefers sharper crop-safe B-roll when semantic relevance is comparable, and lets Quality Gate flag weak editing patterns before publish. Existing user-locked media/scenes remain authoritative.

Creator source upload/editor v1.0.5 now uploads the main source through the resumable storage-transfer path instead of resending the whole video with every plan request. Uploads use adaptive 8–24 MB chunks with up to 4 parallel workers on normal networks, retry/resume after interruption, and reuse a completed owner-scoped `sourceRef` for the same file during its retention window. Creator Editor Pro also supports per-scene Fit/Fill, zoom and drag-to-reframe on the main source video; the same `sourceTransform` is consumed by both preview and final FFmpeg rendering.

Creator reliability/performance v1.0.6 adds an owner-private H.264 proxy preview after resumable upload so heavy/4K source files can switch to a <=960px editing proxy while final rendering continues to use the original source. Project recovery now keeps an emergency snapshot on pagehide/visibility changes, restores the newest state across server/local/emergency copies, and uses optimistic server revisions to avoid silent multi-tab overwrite. Render request keys and active job IDs survive reloads, allowing Creator to reattach to an existing render instead of accidentally creating a duplicate job.


## Smart Output V4 — pre-render quality tuner

Before final render, Creator now runs a conservative quality tuner that repairs common automatic-editing weaknesses without overriding user-locked choices. It can replace long static auto scenes with gentle motion, reject weak/duplicate/very-low-resolution auto B-roll, switch severe aspect-ratio mismatches to fit-safe framing, resolve subtitle `Auto` placement from scene subject-anchor hints, and enable voice-aware audio ducking for mix mode. Quality Gate 6.50 also checks crop risk, low-resolution B-roll, subtitle overlap risk, integrated loudness, true peak and excessive dynamic range.

V4 deliberately uses metadata and existing subject-anchor hints rather than claiming visual face detection. Final judgement still requires real-media testing.

## Pricing economics — 2026-09-25

QTB Credits now use one server-side pricing source (`server/services/service-pricing.js`). The nominal anchor is **1 Credit = 100 VND**. Paid AI actions convert estimated provider cost at `USD_VND_RATE` and apply a default **1.50× service multiplier** for FX/tax drift, retries, storage/CPU and gross margin.

Current launch defaults: GPT Image 2 Medium is **16 Credits** for portrait/landscape 1K output and **21 Credits** for square; OpenAI TTS is conservatively budgeted at about **6 Credits per 1,000 characters**; Vietsub is **2 Credits base + about 4 Credits/minute**; local download processing uses fixed quality/transform Credits; generative video uses the provider dry-run price converted through the same economics. User-facing quotes are authoritative at job creation time.

Coin packs now use small bonuses (4% / 7% / 10%) rather than large discounts. Monthly packages include a Credit grant plus feature quotas; AI generation is not advertised as unlimited or free.

### Production admin access
Admin dashboard requires two steps: an allowlisted Google account and the server-only `ADMIN_GOOGLE_PASSWORD` (minimum 12 characters). Keep `ADMIN_PASSWORD_LOGIN_ENABLED=0` for production. A verified admin session expires after `ADMIN_GOOGLE_PASSWORD_SESSION_HOURS` (12 hours by default). The Home admin entry remains hidden unless `/auth/me` confirms the Google account is allowlisted.


## UI CLEAN 1.1.0 — Brand + Home navigation + less cards
- QTB.AI dùng một bộ monogram + wordmark duy nhất ở toàn bộ 29 trang ứng dụng gốc.
- Mọi trang ngoài Home có đường về Trang chủ: chèn vào menu sẵn có, hoặc nút nhỏ nếu trang không có menu.
- Loại bỏ brand chip/tagline lặp và ẩn nhãn QTB.AI lặp trong hero.
- Giảm khung/card trang trí ở content, ops, analytics/account/admin; giữ nguyên preview/editor và mọi DOM/API contract.
- Brand/navigation layer: `/css/qtb-brand-nav-clean-v110.css` + `/js/qtb-brand-nav-clean-v110.js`.
- Kiểm tra: brand 29 trang, UI 31 HTML, 747 asset refs, 287 JS, predeploy, security, Creator 101 modules, 34/34 template đều PASS.

- Brand behavior: QTB.AI là thương hiệu chính; khi người dùng ẩn Qubi, UI chuyển sang monogram QTB và bấm monogram để hiện Qubi lại.
