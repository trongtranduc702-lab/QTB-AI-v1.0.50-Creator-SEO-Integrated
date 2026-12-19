# QTB.AI 1.0.22 — AI phân tích mẫu và viết storyboard

Bản này bổ sung vào Creator hiện có, kế thừa các bản sửa bảo mật, tách cảnh video và dự án Threads của 1.0.19–1.0.21. Không cần mua thêm VPS chỉ để bật tính năng này; API AI chạy qua dịch vụ đã cấu hình. Chưa triển khai lên hosting của bạn.

## Cách dùng

1. Mở Creator, chọn video mẫu và bấm **Tách cảnh**. Video mẫu tối đa 60 giây, 80 MB; tối đa 18 ảnh đại diện.
2. Trong phần AI video mẫu, nhập 30–4.000 ký tự về sản phẩm/chủ đề của bạn. Chọn bản nháp 30/45/60 giây và tỷ lệ hình.
3. Bấm **Lấy báo giá**. Bước này chưa gọi AI và chưa trừ Coin. Mặc định giá dịch vụ là **8 + 2 × số ảnh đại diện Coin**: 3 ảnh = 14 Coin, 18 ảnh = 44 Coin.
4. Đọc giá, thông tin dữ liệu gửi đi rồi bấm **Đồng ý dùng … Coin và chạy AI**. Báo giá giữ giá/model trong 15 phút hoặc đến khi báo cáo mẫu hết hạn, tùy mốc nào đến trước.
5. Xem mô tả, bằng chứng và độ tin cậy của từng cảnh; xem storyboard mới. Bấm **Nhập vào Scene Director**, sửa tiêu đề/lời đọc từng cảnh.
6. Chọn **Video của bạn**, rồi bấm **Áp dụng vào video nguồn** trong phần AI. Nếu template đang khóa, dùng nút chuyển sang dựng tự do trước. Việc đổi chế độ cần xác nhận thay storyboard hiện tại.
7. Xem lại cảnh, phụ đề và âm thanh trước khi xuất. Áp dụng kịch bản không tạo giọng và không gọi AI thêm. TTS/render sử dụng cơ chế và chi phí riêng của Creator.

AI chỉ xem ảnh đại diện, không nghe âm thanh hay xem toàn bộ chuyển động. Vai trò mở đầu/sản phẩm/CTA là suy luận biên tập cần kiểm tra lại. Không có chức năng chứng minh video là thật hay AI, tải video từ liên kết TikTok, hoặc tự tạo đầy đủ video mới từ mẫu. Storyboard cần hình/video nguồn của bạn.

Thời lượng 30/45/60 giây là mục tiêu của bản nháp. Khi áp dụng, server gắn cảnh vào đoạn video nguồn đã chọn; nguồn ngắn hơn sẽ làm bản dựng ngắn hơn và được ghi trong tóm tắt. Mỗi cảnh cần ít nhất 0,8 giây trên nguồn, nếu không bước áp dụng bị từ chối. Script TTS riêng đang nhập sẽ được xóa sau xác nhận áp dụng để dùng lời đọc mới; chế độ âm thanh vẫn theo lựa chọn hiện tại.

## Coin, lỗi và dữ liệu

- Giá trên là biểu giá Coin dịch vụ QTB, không phải báo giá USD/token từ nhà cung cấp. Model và giá được chốt khi lấy báo giá.
- Gửi lại xác nhận cùng một báo giá không trừ lại và không tạo lời gọi AI mới. Mở lại đúng kết quả với cùng báo cáo, thông tin, thời lượng, tỷ lệ và model sẽ dùng kết quả đã lưu miễn phí trong hạn lưu trữ.
- Nếu báo quá nhiều yêu cầu (429), chờ khoảng một phút rồi làm mới trạng thái trước khi xác nhận lại. Không cần tạo thêm lượt chỉ vì trang phản hồi chậm.
- Mỗi lượt có một yêu cầu AI, giới hạn đầu ra 8.000 token và thời gian 4 phút. Phản hồi lỗi, thiếu JSON hợp lệ, bị hủy hoặc gián đoạn sẽ hoàn toàn bộ Coin của lượt dịch vụ này. Không tự gọi API lại.
- Nếu ghi sổ Coin/lưu trữ gặp lỗi, trạng thái **chờ hoàn Coin** được giữ để thử đối soát lại. Nếu bằng chứng giao dịch bị mất, quản trị viên cần kiểm tra bản sao DB và nhật ký thanh toán; hệ thống không tự cộng Coin khi không xác minh được khoản trừ.
- Hủy/lỗi vẫn có thể phát sinh phí API cho chủ web ở nhà cung cấp. Không cam kết nhà cung cấp chỉ tính phí đúng một lần trong mọi sự cố mạng.
- Khi xác nhận, ảnh đại diện của video mẫu và thông tin bạn nhập được gửi tới OpenAI. Tính năng này không gửi nguyên video hoặc audio lên OpenAI. Gọi Responses API với `store:false`; đây không phải cam kết mọi hình thức lưu giữ dữ liệu của nhà cung cấp đều bị tắt.
- Báo cáo/kết quả riêng theo tài khoản, có thời hạn theo báo cáo mẫu (tối đa 24 giờ từ lúc tạo báo cáo). Kết quả được dọn theo hoạt động/timer dịch vụ. Bản đã nhập vào dự án Creator theo cơ chế lưu dự án hiện có; hết hạn báo cáo thì không áp dụng lại từ báo cáo được nữa.
- Sổ chống trừ/hoàn trùng nằm trong `db.referenceAiPayments` của DB và được giữ riêng với lịch sử giao dịch hiển thị. Không tự xóa sổ này; theo dõi kích thước và sao lưu cùng DB.

## Cấu hình và nâng cấp

Giữ nguyên `.env` riêng và toàn bộ `DATA_DIR` đang chạy. Sao lưu DB + DATA_DIR trước khi thay mã nguồn. ZIP không chứa dữ liệu người dùng, khóa API hay thư viện `node_modules`.

Cấu hình bổ sung tùy chọn trong `.env`:

```dotenv
# Model phải hỗ trợ ảnh và JSON schema có cấu trúc.
# Để trống sẽ dùng OPENAI_TEXT_MODEL hoặc mặc định đang có của ứng dụng.
QTB_REFERENCE_AI_MODEL=
QTB_REFERENCE_AI_BASE_COINS=8
QTB_REFERENCE_AI_SCENE_COINS=2
```

`OPENAI_API_KEY`, FFmpeg và FFprobe phải sẵn sàng. Giá cơ sở chỉ nhận 1–1.000, giá mỗi ảnh 1–100; cấu hình ngoài giới hạn được chặn về giới hạn hợp lệ. Thay giá/model không đổi báo giá đã tạo còn hiệu lực. Quản trị viên cần thử model đã chọn trên staging trước khi mở cho khách.

Sau khi thay mã nguồn, dùng Node theo `package.json`, chạy `npm ci`, cài thư viện `template-engine` theo quy trình hiện có và khởi động lại ứng dụng. Service worker đã đổi phiên bản cache để lấy JS/CSS mới. Không đổi danh sách/phiên bản thư viện trong bản này.

Dịch vụ dùng một hàng đợi AI với tối đa 8 lượt chờ/chạy, mỗi tài khoản một lượt đang xử lý hoặc chờ hoàn. Một tiến trình Node duy nhất quản lý DB JSON và hàng đợi; không chạy hai bản ứng dụng cùng ghi một DATA_DIR. Nếu có 2 VPS, cần thiết kế kho giao dịch/hàng đợi chung trước khi nhân bản dịch vụ. Khởi động lại server sẽ đánh dấu lượt gián đoạn và đối soát hoàn Coin, không chạy lại AI tự động.

## Kiểm chứng và giới hạn

Xem `BUILD-VALIDATION-1.0.22.txt` và thư mục `VALIDATION-1.0.22` trong gói mã nguồn. Kiểm thử provider dùng dữ liệu giả lập, không gọi AI trả phí và chưa đánh giá chất lượng trên video quảng cáo thực tế. Không kiểm thử VPS tải cao, Safari/iPhone thật hoặc triển khai production. Những lỗi TypeScript có sẵn ngoài phạm vi bản vá vẫn chưa xử lý; không tuyên bố toàn bộ CI đều đạt.

Tài liệu API chính thức đã đối chiếu cho giới hạn đầu ra, chế độ lưu response và đầu vào ảnh: [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create), [Images and vision](https://developers.openai.com/api/docs/guides/images-vision).
