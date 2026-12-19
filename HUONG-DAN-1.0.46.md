# QTB.AI 1.0.46 — thử Claude trong Creator

Mở Creator Studio > Motion, tại AI và phong cách chọn Claude · tham khảo Xilo, nhập bài viết, tạo storyboard, kiểm tra và xuất video. Claude chỉ tạo nội dung cảnh, các bố cục dựng sẵn dùng FFmpeg. Lời đọc dùng hệ thống OpenAI hiện có, cần OPENAI_API_KEY. Các phần OpenAI cũ được giữ nguyên.

Cấu hình ANTHROPIC_API_KEY trong .env trên máy chủ, ANTHROPIC_MODEL=claude-sonnet-4-6 (có thể thay bằng model tài khoản cho phép). Không gửi key vào chat. Claude là dịch vụ trả phí. Chưa kiểm thử với key thật.

Đây là bản thử ứng dụng một số nguyên tắc Xilo, không cài hoặc chạy skill gốc, không tạo hoạt họa như mẫu gốc. Bảy skill còn lại chưa tích hợp. Danh sách gốc ở server/config/external-video-templates.json, tất cả disabled. Không chạy mã AI trên máy chủ web.

Cài npm install và npm --prefix template-engine install; giữ dữ liệu và .env khi nâng cấp.
