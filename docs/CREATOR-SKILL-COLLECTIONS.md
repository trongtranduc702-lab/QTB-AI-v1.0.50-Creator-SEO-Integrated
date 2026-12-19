# Bộ mẫu video Creator Studio

Creator Studio cung cấp các mẫu TraMai, Giấy cắt và các mẫu chuyển thể từ tám bộ thiết kế video. Cột `images` trong `public/data/creator-skill-templates.json` xác định mẫu cần ảnh, nhận ảnh tùy chọn hoặc dựng chữ. Mẫu mới xuất dọc hoặc ngang ở 30 FPS. Ảnh của từng cảnh theo ID cảnh khi đổi thứ tự. Lời đọc ElevenLabs, chuyển cảnh và thời lượng MP4 dùng cùng số khung hình đã tính.

Các mẫu chuyển thể chạy trong một composition Remotion. Thiết lập phong cách, màu sắc và bố cục được định nghĩa trong danh mục theo mẫu gốc được tham khảo. Phiên bản này không chạy các tác vụ shell, agent hoặc trình cài đặt của repo nguồn. Các hình xem trước được dựng từ chính composition với chữ và hình học minh họa mới.

Mục `sources` trong danh mục liệt kê URL, commit đã kiểm tra và giấy phép công bố. Không phân phối video mẫu, lời đọc, font, nhãn hiệu hoặc tài sản trực quan do bên thứ ba sở hữu. Quyền sử dụng các tài liệu nguồn hạn chế được chủ dự án xác nhận trong cuộc trao đổi. Thư mục `licenses/creator-skill-sources` giữ thông báo nguồn.

Các dự án cũ có thể mở trực tiếp qua `/video60.html?project=ID`. Đường dẫn Edit Pro cũ chuyển tiếp vào Creator và giữ mã dự án hợp lệ. Storyboard lưu lời đọc, thứ tự và thời lượng cảnh. Ảnh vẫn thuộc phiên làm việc hiện tại.

## Lập storyboard bằng AI

Chọn **TraMai · OpenAI** để lọc 40 mẫu TraMai hoặc **8 bộ skill · Claude** để lọc 67 mẫu chuyển thể. Trong bước Storyboard, nút **Lập cảnh bằng OpenAI** hoặc **Lập cảnh bằng Claude** gửi nội dung và tên mẫu sang nhà cung cấp của mẫu đang chọn. **Viết lại cảnh này** dùng cùng nhà cung cấp. Có thể tự sửa cảnh và xuất video từ storyboard đã nhập cho mọi mẫu. Bốn mẫu Nghệ thuật thị giác QTB và mẫu Giấy cắt dùng storyboard thủ công.

Trên máy chủ, đặt `OPENAI_API_KEY` và `OPENAI_TEXT_MODEL` cho TraMai, `ANTHROPIC_API_KEY` và `ANTHROPIC_MODEL` cho tám bộ skill. Claude lập nội dung và nhịp cảnh theo mẫu đã chọn. Remotion dựng hiệu ứng của mẫu và FFmpeg xuất MP4. Khi thêm lời đọc, Creator dùng ElevenLabs để tính lại mốc chuyển cảnh.

Creator cũng có chế độ dựng trực tiếp bằng skill trên worker Claude. [Cấu hình worker Claude Agent SDK](CREATOR-CLAUDE-AGENT.md)

## Các mẫu dựng 3D

Trường `scene3d` bật hình học, vật liệu, ánh sáng và camera WebGL trong composition Creator. Mẫu có ảnh đặt ảnh trong bố cục 3D. Mẫu có sẵn hình khối dùng hình học được dựng bằng code. Chọn **Mẫu dựng 3D** tại bộ lọc mẫu để xem nhóm này.

Mốc cảnh vẫn dựa trên lời đọc ElevenLabs khi bật giọng. Phần chuyển động camera hoàn tất trong đầu cảnh và giữ bố cục cho đến khi chuyển cảnh. Để xoay mô hình GLB của riêng bạn 360°, dùng **AI Motion Graphics → Dựng 3D**.

## Nghệ thuật thị giác QTB

Bốn mẫu trong nhóm **Nghệ thuật thị giác QTB** tham khảo chuyển động từ [demo công khai của TraMai](https://tramai.net/templates/nghe-thuat-thi-giac) và xuất Full HD 30 FPS. **Giấy xé kể chuyện** đưa từng lớp giấy vào cảnh, làm mép giấy rung nhẹ và tiếp tục dịch chuyển các lớp trong cảnh. **Hành trình biến hình** đặt ảnh và hình khối ở các lớp chạy với tốc độ khác nhau. **Dòng biến hình** đổi hình khối theo nội dung tiêu đề, nối các hình qua điểm giao cảnh và dịch chuyển các dải nền toàn khung. **Sa bàn giấy** dựng ánh sáng và bóng bằng WebGL, với camera, thuyền giấy và mây chuyển động đến hết cảnh.

Dùng ảnh của bạn hoặc đồ họa có sẵn của mẫu. Creator chuyển động ảnh tải lên như một lớp, và PNG giữ được nền trong suốt trong giới hạn ảnh sau khi nén. Mốc đổi cảnh dùng thời lượng lời đọc đã đo khi bật ElevenLabs. Các dòng chữ minh họa trong một cảnh được phân bố theo thời lượng của cảnh.
