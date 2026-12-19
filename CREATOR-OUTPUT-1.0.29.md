# QTB.AI 1.0.29 — cải thiện đầu ra Creator

Chuyển cảnh hòa/trượt được dựng ở cuối cảnh trước: cảnh trước tiếp tục chạy trong khi khung đầu của cảnh sau dần xuất hiện. Khung đầu cảnh sau được giữ ngắn trong vùng chuyển; sau điểm nối, video cảnh sau phát từ đầu. Không cắt bớt tổng thời lượng; timestamp âm thanh và phụ đề không bị dịch theo chuyển cảnh. Nếu chọn Cut thì vẫn cắt thẳng.

Các lựa chọn camera, Qubi, thanh toán QR và lưu dự án được kế thừa từ 1.0.28. Khi dựng, bộ lọc thêm tối đa khung cuối cần thiết trước khi tính ranh giới để xử lý sai khác làm tròn số khung hình; không nội suy chuyển động mới.

Nên bấm dựng thử và kiểm tra video thật trước khi xuất dài. Bản này không tạo lại các frame vốn bị giật trong video nguồn, không tự thành 60 fps và không biến ảnh phẳng thành cảnh quay 3D. Hòa/trượt đã đỡ giữ đứng cảnh cũ, nhưng không phải hai đoạn video chuyển động đồng thời thực sự; khung đầu cảnh sau được giữ ngắn để giữ thời gian và tránh nhảy ngược.

Nguồn 24/25/60 fps, B-roll trong một phần cảnh, nguồn âm thanh ngắn, giọng/nhạc và phụ đề đã được kiểm thử cục bộ theo kết quả trong BUILD-VALIDATION-1.0.29.txt. Dịch vụ AI trong bài thử được mô phỏng, không gọi API trả phí. Bản mẫu đính kèm dùng hình minh họa tổng hợp, không khẳng định chất lượng của mọi video thật.

Giới hạn: template Remotion chưa được nghiệm thu MP4 ở môi trường này vì binary Remotion cần macOS 15 trong khi máy kiểm thử cũ hơn. Cần kiểm tra trực tiếp trên VPS Linux hoặc máy macOS được hỗ trợ. Chưa kiểm thử tải lớn, iPhone/Safari thật hoặc API trả phí; chưa triển khai web lên VPS.

Trước khi cập nhật giữ .env và toàn bộ DATA_DIR; nâng cả core và executor lên cùng phiên bản. Không thêm/đổi dependency sản xuất. QR và Qubi mới ở 1.0.28 vẫn nằm trong bản này; API SePay không được cấu hình thêm.
