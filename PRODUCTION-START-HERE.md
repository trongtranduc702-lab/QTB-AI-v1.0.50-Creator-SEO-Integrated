# QTB.AI Production Start Here

Recommended first launch: **one Singapore VPS + Docker Compose + Nginx + HTTPS**.

Read `HUONG-DAN-DUA-QTB-AI-LEN-INTERNET.md` for the current single-VPS procedure.

Production defaults in this release:
- Web port 3000 is bound to `127.0.0.1` on the VPS.
- Persistent user/app state lives in Docker volume `qtb-data` through `DATA_DIR=/app/data`.
- Default datastore is JSON on the persistent volume.
- Default cache is in-memory.
- PostgreSQL/Redis remain optional scale-up paths.
- Real secrets belong only in `.env` on the VPS and are excluded from Docker build/source control.

## Smart Output V4 test note

The production package includes the V4 pre-render quality tuner and Quality Gate 6.50. Before public launch, run real 9:16 and 16:9 jobs with user media on the target VPS and visually verify B-roll relevance, crop safety, subtitle placement, motion comfort and voice/source balance. Automated checks reduce common defects but do not replace final visual review of real content.

## Pricing / Credits (2026-09-25)

Production uses `server/services/service-pricing.js` as the single source of truth. Keep the following values in `.env` unless you intentionally reprice the service:

```env
USD_VND_RATE=26000
Q_COIN_VND=100
QTB_SERVICE_COST_MULTIPLIER=1.50
QTB_AI_COST_MULTIPLIER=1.50
OPENAI_TTS_USD_PER_1000_CHARS=0.015
VIETSUB_STT_USD_PER_MINUTE=0.006
VIETSUB_TRANSLATION_USD_PER_MINUTE=0.004
VIETSUB_BASE_COINS=2
```

Do not hard-code a second Coin price in frontend pages. `/api/ai/pricing` exposes the public pricing catalog and job routes remain authoritative at charge time. Creator scene images default to Medium; the server quote is requested with ratio before confirmation.

## Predeploy gate (2026-09-25)

Before exposing the VPS publicly, run:

```bash
npm ci
npm --prefix template-engine ci
npm run check
npm run check:predeploy
npm run check:creator
npm run check:templates
npm run test:smoke
npm run production:preflight
npm run production:validate -- --suite
```

The source release has passed the static/UI/render/security checks. Live OpenAI/Google/SePay/remote-worker checks only become meaningful after their real production credentials and URLs are configured on the VPS. Do not treat a missing provider key as a source-code failure.

## Gmail quản trị

Production mặc định không dùng trang đăng nhập admin bằng username/password. Hãy khai báo ít nhất một Gmail quản trị trong `.env`:

```env
ADMIN_GOOGLE_EMAILS=gmail1@gmail.com,gmail2@gmail.com,gmail3@gmail.com
ADMIN_PASSWORD_LOGIN_ENABLED=0
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
CALLBACK_URL=https://YOUR_DOMAIN/auth/google/callback
```

Quy tắc:
- Chỉ tài khoản đăng nhập qua Google OAuth và có email nằm trong `ADMIN_GOOGLE_EMAILS` mới thấy mục **Quản trị hệ thống** trên Home.
- Tài khoản khác không thấy mục Admin; truy cập trực tiếp `/admin` sẽ quay về Home.
- Tài khoản local dùng cùng địa chỉ email cũng không được coi là Admin.
- Production cần ít nhất một địa chỉ `@gmail.com` hợp lệ trong `ADMIN_GOOGLE_EMAILS`.
- Không hard-code Gmail admin vào HTML/JS public.


## UI CLEAN 1.1.0 — Brand + Home navigation + less cards
- QTB.AI dùng một bộ monogram + wordmark duy nhất ở toàn bộ 29 trang ứng dụng gốc.
- Mọi trang ngoài Home có đường về Trang chủ: chèn vào menu sẵn có, hoặc nút nhỏ nếu trang không có menu.
- Loại bỏ brand chip/tagline lặp và ẩn nhãn QTB.AI lặp trong hero.
- Giảm khung/card trang trí ở content, ops, analytics/account/admin; giữ nguyên preview/editor và mọi DOM/API contract.
- Brand/navigation layer: `/css/qtb-brand-nav-clean-v110.css` + `/js/qtb-brand-nav-clean-v110.js`.
- Kiểm tra: brand 29 trang, UI 31 HTML, 747 asset refs, 287 JS, predeploy, security, Creator 101 modules, 34/34 template đều PASS.

- Brand behavior: QTB.AI là thương hiệu chính; khi người dùng ẩn Qubi, UI chuyển sang monogram QTB và bấm monogram để hiện Qubi lại.
## Creator source upload and reframing

The main Creator source now uses resumable chunk upload and an owner-scoped `sourceRef`; re-planning/re-rendering the same source does not require resending the whole source file while the completed upload session is retained. Before public launch, test one large source upload on the target network by interrupting/reloading once, then confirm it resumes and that a second plan request reuses the uploaded source. Also verify per-scene source Fit/Fill, zoom and drag-to-reframe in 9:16 and 16:9, then compare the final render against the editor preview.

Creator v1.0.6 also creates a private editing proxy in `/previews/` after the source upload completes. Test a 4K/large source and confirm the source badge changes to `preview nhẹ ✓`, seeking stays responsive, and the final render still uses original-quality media. Reload Creator during an active render and confirm the UI reattaches to the same job. Open the same project in two tabs and confirm a stale tab receives a revision-conflict warning instead of silently overwriting newer server state.


## Creator 2.5D và chế độ xem thử

- Trang chủ có nút **Xem thử miễn phí**. Khách xem video mẫu và thử kịch bản ngay trong trình duyệt. Lưu dự án, gọi AI, tạo giọng và xuất video yêu cầu phiên Google.
- Với 2.5D, Kim là mặc định. Ở bước dựng cảnh, người dùng có thể đổi màu áo Kim hoặc tải PNG nhân vật riêng. PNG riêng di chuyển cùng cảnh và camera. Khớp miệng theo câu bắt đầu bằng `Kim:` và khớp tay chân thuộc bộ dựng Kim.
- Hạn mức web mặc định cho tài khoản là 180 yêu cầu API/phút và tối đa 6 yêu cầu tác vụ nặng/phút và 60 yêu cầu tác vụ nặng/24 giờ, cộng với hạn mức IP và hạn mức Coin hiện có. Đặt `QTB_ACCOUNT_API_PER_MINUTE`, `QTB_ACCOUNT_HEAVY_PER_MINUTE`, `QTB_ACCOUNT_HEAVY_PER_DAY` để chỉnh. Bộ đếm theo từng tiến trình sẽ đặt lại khi khởi động lại.
- Trước khi mở cho người dùng, chạy `npm run test:creator-readiness` để kiểm tra luồng khách và tài khoản trong Chromium, rồi thử đăng nhập Google, xuất video có giọng ElevenLabs và gọi từng nhà cung cấp trên môi trường chạy thật.
