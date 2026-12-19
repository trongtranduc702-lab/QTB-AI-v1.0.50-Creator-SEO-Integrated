# Đưa QTB.AI 1.0.50 lên internet

Hướng dẫn cho lần triển khai đầu tiên trên một VPS Ubuntu 24.04 LTS dùng Docker Compose, Nginx và HTTPS. Ví dụ dùng tên miền `video.example.com`, tài khoản SSH `deploy` và địa chỉ `VPS_IP`. Thay ba giá trị đó bằng thông tin của bạn.

Bản đính kèm đã qua CI, smoke test 13 trang, kiểm thử Creator trên Chromium, kiểm thử quyền khách và xuất MP4 trên máy thử. Tài khoản Google thật, hóa đơn API thật, Docker build và HTTPS trên VPS đích cần được xác nhận trong lúc triển khai.

## 1. Chuẩn bị VPS và DNS

- Lấy IPv4 công khai và thông tin SSH từ nhà cung cấp VPS. Cho phép cổng SSH của VPS và TCP 80, 443 ở firewall.
- Trong DNS của tên miền, tạo bản ghi `A` cho `video` trỏ về IPv4 đó. Nếu dùng tên miền chính, dùng bản ghi `A` của tên miền chính. Chỉ thêm `AAAA` khi VPS đã có IPv6 chạy được.
- Web trong Docker dùng cổng 3000 trên loopback. Nginx nhận kết nối công khai qua cổng 80, 443.

## 2. Cài phần mềm trên VPS

SSH vào VPS. Cài Docker Engine và Compose plugin theo hướng dẫn chính thức cho Ubuntu. Sau đó chạy các lệnh sau trên VPS. [Docker Engine trên Ubuntu](https://docs.docker.com/engine/install/ubuntu/)

```bash
sudo docker compose version
sudo apt update
sudo apt install -y nginx unzip curl snapd
sudo systemctl enable --now nginx
sudo snap install --classic certbot
```

Nếu VPS đã có Certbot, dùng bản hiện tại và kiểm tra `certbot --version`. Các lệnh ở bước 6 dùng bản Snap.

## 3. Tải và giải nén code

Trên máy Mac, tải `QTB-AI-v1.0.50-Creator-Kim-Security-Deploy-FULL.zip` vào Downloads rồi chạy lệnh sau. Nếu bạn dùng tên tài khoản hoặc cổng SSH riêng, dùng thông tin đó.

```bash
scp ~/Downloads/QTB-AI-v1.0.50-Creator-Kim-Security-Deploy-FULL.zip deploy@VPS_IP:~/
ssh deploy@VPS_IP
```

Từ đây, chạy lệnh trên VPS.

```bash
cd ~
unzip QTB-AI-v1.0.50-Creator-Kim-Security-Deploy-FULL.zip
cd QTB-AI-v1.0.50-Creator-Kim-Security
```

Thư mục này chứa `package.json`, `Dockerfile`, `docker-compose.yml` và `AGENTS.md`.

## 4. Tạo Google OAuth và điền cấu hình

Trong Google Cloud Console, mở **Google Auth Platform**. Cấu hình **Branding** và **Audience**, chọn **External** cho người dùng bên ngoài, rồi tạo OAuth client loại **Web application** trong **Clients**. Nhập **Authorized redirect URI** đúng với tên miền bạn sẽ dùng, ví dụ `https://video.example.com/auth/google/callback`. Google đối chiếu nguyên URL, kể cả dấu gạch chéo ở cuối. Hoàn thành các mục xác minh Google yêu cầu cho dự án và chuyển sang **In production** khi sẵn sàng cho người dùng thật. [Cấu hình Google Auth Platform](https://support.google.com/cloud/answer/15544987?hl=en) · [Quy tắc redirect URI](https://developers.google.com/identity/protocols/oauth2/web-server) · [Chế độ công khai](https://support.google.com/cloud/answer/15549945?hl=en)

Tạo file cấu hình cho lần triển khai đầu tiên.

```bash
cp -n deploy/production/single-vps.env.example .env
chmod 600 .env
openssl rand -base64 48
nano .env
```

Điền các dòng bên dưới vào vị trí tương ứng và giữ các thiết lập một VPS trong file mẫu. Dùng chuỗi vừa sinh làm `SESSION_SECRET`. Bản này cần ít nhất một Gmail quản trị. Nếu có nhiều tài khoản quản trị, phân cách bằng dấu phẩy.

```dotenv
APP_BASE_URL=https://video.example.com
CALLBACK_URL=https://video.example.com/auth/google/callback
SESSION_SECRET=THAY_BANG_CHUOI_VUA_SINH
ADMIN_GOOGLE_EMAILS=gmail-quan-tri-cua-ban@gmail.com
ADMIN_PASSWORD_LOGIN_ENABLED=0
GOOGLE_CLIENT_ID=THAY_BANG_CLIENT_ID
GOOGLE_CLIENT_SECRET=THAY_BANG_CLIENT_SECRET
```

Để bật các chức năng bạn sẽ mở, điền `OPENAI_API_KEY` cho luồng OpenAI, `ELEVENLABS_API_KEY` cho giọng đọc và `ANTHROPIC_API_KEY` cho storyboard Claude. Chọn model có quyền dùng trong từng tài khoản API. Ba khóa này và `SESSION_SECRET` để trong `.env` trên VPS.

Nút **Dựng bằng skill Claude** cần Claude Agent worker và các skill cài trên worker. Xem `docs/CREATOR-CLAUDE-AGENT.md`. Nếu web chạy trong Docker thì URL worker phải truy cập được từ chính container web. `127.0.0.1` bên trong container trỏ về container đó. Nếu bật nạp Coin tự động, cấu hình SePay và thử webhook `/api/sepay/webhook` trước khi công bố tính năng nạp.

## 5. Build và chạy thử trên VPS

Trong thư mục chứa `docker-compose.yml`, chạy từng lệnh. Nếu bước preflight báo `FAIL`, xử lý mục đó trước khi chạy tiếp.

```bash
sudo docker compose config --quiet
sudo docker compose build
sudo docker compose run --rm web node scripts/production-preflight-v108.js
sudo docker compose up -d
sudo docker compose ps
sudo docker compose logs --tail=80 web
curl -fsS http://127.0.0.1:3000/api/health
```

Kết quả cuối cần trả JSON có `"ok":true`. Chờ web khởi động xong rồi thử lại nếu lần đầu chưa kết nối được.

## 6. Đưa tên miền qua Nginx và bật HTTPS

Tạo tệp Nginx cho website mới. Kiểm tra máy chưa có site khác đang dùng cùng tên miền.

```bash
sudo nano /etc/nginx/sites-available/qtb-ai
```

Dán cấu hình này và thay `video.example.com` bằng tên miền thật.

```nginx
server {
    listen 80;
    server_name video.example.com;

    client_max_body_size 2g;
    proxy_read_timeout 180s;
    proxy_send_timeout 180s;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Bật site lần đầu. Xác nhận HTTP chạy được qua tên miền trước khi gọi Certbot. Certbot sẽ thêm cấu hình SSL và chuyển hướng HTTP sang HTTPS. [Certbot cho Nginx](https://certbot.eff.org/instructions?ws=nginx&os=snap)

```bash
sudo ln -s /etc/nginx/sites-available/qtb-ai /etc/nginx/sites-enabled/qtb-ai
sudo nginx -t
sudo systemctl reload nginx
curl -fsS http://video.example.com/api/health
sudo snap run certbot --nginx --redirect -d video.example.com
curl -fsS https://video.example.com/api/health
sudo snap run certbot renew --dry-run
```

Nếu Certbot báo lỗi khi xác minh, kiểm tra bản ghi DNS, tên miền trong `server_name` và kết nối cổng 80 từ Internet. Template Nginx có sẵn khối `ssl_certificate` dành cho máy đã có chứng chỉ. Các lệnh ở trên dùng cấu hình HTTP để bắt đầu.

## 7. Thử bằng tài khoản thật rồi gửi link

- Mở trang bằng cửa sổ ẩn danh. Bấm **Xem thử miễn phí**, phát video mẫu rồi xác nhận phần tạo video yêu cầu đăng nhập.
- Đăng nhập bằng Gmail thường. Thử mở Creator, lưu và mở lại dự án, xuất một MP4 ngắn có giọng ElevenLabs, rồi mở và tải tệp. Kiểm tra tài khoản thường bị chặn khi vào Admin.
- Đăng nhập bằng Gmail quản trị. Kiểm tra Admin, cấu hình API và hạn mức. Với phần nào sẽ đưa cho người dùng, chạy thật ít nhất một luồng trọn vẹn, gồm TraMai/OpenAI, Claude, Threads City, HTML → MP4, Vietsub hoặc nạp Coin tùy cấu hình đã bật.
- Khởi động lại container rồi kiểm tra tài khoản, dự án và Coin còn nguyên. Kiểm tra logs trước khi chia sẻ tên miền chính thức.

```bash
sudo docker compose restart
sudo docker compose ps
sudo docker compose logs --tail=80 web
```

## 8. Giữ dữ liệu khi phát hành bản tiếp theo

Giữ volume Docker `qtb-ai_qtb-data` và các volume media cần lưu khi cập nhật. Sao lưu các volume cần thiết và file cấu hình ở nơi riêng tư trước mỗi lần nâng phiên bản. Lệnh `docker compose down -v` sẽ xóa các volume của stack. Giữ lại gói phát hành trước để quay về khi dữ liệu còn tương thích.

Khi có lỗi, gửi cho người sửa tên phiên bản, URL hoặc thao tác lỗi và đoạn log đã che thông tin bí mật. Bản code đã kèm `AGENTS.md` ở thư mục gốc để giới hạn phạm vi sửa và kiểm tra các luồng liên quan trước khi bàn giao.
