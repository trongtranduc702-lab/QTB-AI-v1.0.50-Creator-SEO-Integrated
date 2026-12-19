# QTB.AI 1.0.42 — Giọng ElevenLabs

- Threads City: thêm ảnh, mở từng cảnh, nhập lời đọc và chọn **Giọng đọc cảnh**. Có thể chọn giọng mặc định, OpenAI hoặc một trong 45 Voice ID đã lưu. Bấm **Tạo giọng đọc**, nghe lại từng cảnh rồi xuất MP4. Đổi lời/giọng cảnh nào sẽ cần tạo lại cảnh đó; các cảnh còn khớp có thể được dùng lại.
- Giọng đọc AI: chọn nhóm **ElevenLabs**. Creator Studio: chọn giọng ElevenLabs trong Voice + Subtitle Studio; lựa chọn này áp dụng cho toàn bộ lời thuyết minh của Creator. Threads City là nơi đã hỗ trợ giọng khác nhau theo từng ảnh.
- Muốn tạo giọng ElevenLabs thật, cấu hình `ELEVENLABS_API_KEY` trong `.env` của máy chủ chạy web; tuyệt đối không gửi key trong chat hoặc đưa vào ZIP. Có thể cấu hình `ELEVENLABS_TTS_MODEL`, mặc định `eleven_multilingual_v2`. Nhận chữ tự động từ ảnh vẫn cần `OPENAI_API_KEY`; bạn cũng có thể tự nhập lời đọc.
- Việc tạo/nghe thử giọng có thể trừ hạn mức ElevenLabs của chủ key. Các tác vụ Threads City và Creator hiện không trừ Coin riêng cho phí API. Kiểm tra gói, quota, voice ID, quyền truy cập, giá riêng và quyền thương mại trước khi triển khai.
- Trang Giọng đọc AI tính giá cơ sở $0.10/1.000 ký tự (cấu hình `ELEVENLABS_TTS_USD_PER_1000_CHARS`), chưa đảm bảo bao gồm mức giá riêng của từng giọng; điều chỉnh theo hợp đồng thực tế trước khi bán. Kiểm tra kỹ bảng giá và quy tắc Coin trước khi đưa lên mạng.
- Các giọng mặc định Brian, Liam, Jessica, Matilda và Sarah có lịch ngừng hoạt động cuối 2026 theo ElevenLabs; giọng thay thế đã có trong danh sách. Adam và giọng thư viện cần thử quyền sử dụng bằng tài khoản của bạn.

Sao lưu DATA_DIR và .env trước khi cập nhật, không ghi đè dữ liệu. API ElevenLabs thật chưa được thử vì chưa có key; test hiện tại dùng dữ liệu giả lập và không tốn phí.
