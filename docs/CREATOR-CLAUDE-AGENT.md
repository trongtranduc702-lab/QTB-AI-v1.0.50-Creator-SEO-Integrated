# Dựng video bằng skill Claude

Ở bước **Xuất video**, **Dựng bằng skill Claude** dùng Claude Agent SDK để nạp skill theo mẫu và tạo MP4. Nút xuất MP4 thông thường dùng Remotion. TraMai dùng OpenAI ở bước lập storyboard và Remotion ở bước xuất. Bốn mẫu Nghệ thuật thị giác QTB dùng renderer có sẵn trong Creator.

Agent đọc storyboard cùng ảnh của từng cảnh. Creator giữ quyền tạo lời đọc ElevenLabs và tính mốc cảnh trước khi gửi sang worker. Kết quả được chuẩn hóa sang MP4 Full HD, 30 FPS theo khổ đã chọn. Chế độ tắt lời đọc xuất video im lặng.

## Model Claude trong Creator

- **Viết lại cảnh này** dùng Claude Haiku 5.5. Nếu cần đổi, đặt `QTB_CREATOR_CLAUDE_REWRITE_MODEL` trong môi trường web.
- **Lập cảnh bằng Claude** dùng Claude Sonnet 5.5. Nếu cần đổi, đặt `QTB_CREATOR_CLAUDE_PLAN_MODEL` trong môi trường web.
- **Dựng bằng skill Claude** dùng `CLAUDE_MODEL_MID` của worker, mặc định Claude Sonnet 5.5.

Hai biến dành cho storyboard có giá trị mặc định trong code. `ANTHROPIC_MODEL` vẫn là cấu hình model chung của các luồng Claude khác trên web.

## Trên VPS Linux

1. Chạy worker dưới tài khoản hệ thống riêng có Node.js 22 trở lên và Docker rootless. Tài khoản worker sở hữu một thư mục tác vụ quyền `0700`. Chừa dung lượng trên phân vùng riêng cho các tệp tạm trong lúc render.
2. Trên bản code chạy worker, cài dependency của web để worker dùng Express, sau đó cài SDK và build image.

   ```sh
   npm ci
   npm ci --prefix server/claude-video-worker
   docker build -t qtb-claude-render:1 server/claude-video-worker
   ```

3. Tám thư mục skill được đóng gói sẵn dưới `server/claude-video-worker/skills`. Không cần tải repo hoặc cấu hình thêm `QTB_CLAUDE_VIDEO_SKILLS_DIR`. Khi worker khởi động, xem log phải báo `8/8 nhóm sẵn sàng`. Hai nguồn Lemo Opuscar và Huashu dùng adapter hướng dẫn nội bộ kèm tài liệu và style reference của chúng.

4. Tạo tệp cấu hình worker từ `deploy/production/claude-video-worker.env.example`. Đặt khóa Anthropic của worker ở `QTB_CLAUDE_VIDEO_API_KEY`. Sinh một token riêng ít nhất 32 ký tự và điền cùng token vào web và worker. Khởi động worker bằng lệnh sau.

   ```sh
   node --env-file=/duong-dan/claude-video-worker.env server/claude-video-worker/index.mjs
   ```

5. Trong cấu hình web, đặt `QTB_CLAUDE_VIDEO_WORKER_URL=http://127.0.0.1:3087` nếu web và worker cùng máy và cùng network namespace. Nếu đặt worker ở máy khác, dùng HTTPS qua mạng riêng và chuyển tiếp các phương thức GET, POST và DELETE. Đặt `QTB_CLAUDE_VIDEO_WORKER_TOKEN` cùng giá trị ở bước trên. Khởi động lại web và mở bước Xuất video của một mẫu thuộc 8 bộ skill.

Worker kiểm tra Docker rootless và image từ lúc khởi động. Creator kiểm tra skill nào đang có trên worker. Model dựng mặc định là Claude Sonnet 5.5, có thể đổi qua `CLAUDE_MODEL_MID`. `QTB_CLAUDE_VIDEO_MAX_USD` đặt ngưỡng chi phí ước tính cho mỗi tác vụ, và `CREATOR_MAX_TURNS` giới hạn số lượt gọi tới agent trong một tác vụ. Khi hủy, server gửi lệnh hủy tới worker.

Agent dùng công cụ render riêng để chạy lệnh trong container offline. Container nhận thư mục render riêng của tác vụ, ảnh/storyboard và tài nguyên skill ở chế độ chỉ đọc. Worker giữ khóa Claude ngoài container.
