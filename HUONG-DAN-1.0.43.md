# QTB.AI 1.0.43

Bản đầy đủ kế thừa 1.0.42. Trang Giọng đọc AI có menu Tiếng Việt, English, Chinese và giọng chung chưa phân loại. Vietsub hỗ trợ lồng giọng từ phụ đề AI hoặc SRT trên video tải lên; chọn giọng và cách giữ âm thanh gốc. Threads City đặt clip nền trước ảnh.

ElevenLabs cần cấu hình ELEVENLABS_API_KEY trên máy chủ và tài khoản phải có quyền sử dụng từng giọng. Tạo phụ đề AI cần cấu hình OpenAI. Phí lồng giọng được báo trước; máy chủ kiểm tra lại theo thời lượng thực tế. Không đặt API key vào mã nguồn hoặc trình duyệt.

Cài dependencies bằng npm install, cấu hình .env theo .env.example, chạy npm start. Khi nâng cấp giữ lại thư mục dữ liệu và cấu hình hiện có. Không ghi đè dữ liệu người dùng bằng bản mẫu.
