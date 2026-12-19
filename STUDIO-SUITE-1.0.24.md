# QTB.AI 1.0.24 — hoàn thiện 10 nhóm nâng cấp

Bản này gộp các nâng cấp vào ứng dụng hiện có, kế thừa 1.0.19–1.0.23. Mã nguồn đã được kiểm tra cục bộ; chưa đưa lên VPS của bạn và chưa gọi dịch vụ AI trả phí để thử chất lượng.

## Phạm vi 1 đến 10

| Mục | Kết quả trong bản này |
| --- | --- |
| 1. Lưu/khôi phục Creator | Giữ luồng lưu đầy đủ của 1.0.23; lưu thêm phụ đề thủ công và nhạc đã gắn vào dự án. Bản khôi phục toàn bộ dữ liệu mở lại được nguồn và cài đặt. |
| 2. Trung tâm tác vụ | Trang **Trung tâm** gom Creator, AI, TTS, media, tải video, Vietsub, video mẫu và Threads; lọc trạng thái, mở công cụ/kết quả, hủy hoặc thử lại những loại hỗ trợ. |
| 3. Kiểm tra trước khi xuất | Kiểm tra video thực có luồng hình, mốc cảnh, B-roll, độ dài chữ/lời đọc và phụ đề. Server kiểm tra lại cấu trúc trước khi dựng. Có nút quét đoạn tối trong 8 giây đầu nguồn. |
| 4. Phụ đề | Tự chỉnh chữ và mốc bắt đầu/kết thúc, nhập/xuất SRT, font/vị trí, xem chữ trên nguồn. Chế độ thủ công được đưa vào MP4/SRT thực. |
| 5. Coin | Hạn mức ngày theo giờ Việt Nam, lịch sử trừ/hoàn, báo giá/xác nhận ở công cụ TTS, sổ chống lặp độc lập với lịch sử hiển thị. Các công cụ đang trừ qua sổ Coin cùng tuân theo hạn mức. |
| 6. Media cá nhân | Lưu ảnh sản phẩm/logo/video/nhạc, tên và nhãn; tìm lại và đưa bản riêng vào thư viện dự án hoặc chọn làm nhạc nền. |
| 7. Vận hành | Quản trị viên xem dung lượng, tác vụ lỗi/chờ hoàn, số bản ghi tài chính, ước tính phí đã ghi nhận và trạng thái backup/diễn tập. |
| 8. Sao lưu/khôi phục | Snapshot DB JSON và tệp trong DATA_DIR, checksum từng tệp, xác minh, diễn tập vào thư mục trống, đổi các đường dẫn cục bộ sang nơi khôi phục. |
| 9. Hai VPS | Có executor Creator riêng, token, kiểm tra phiên bản và shared storage, thực thi có mã lượt để tránh chạy lại, cấu hình systemd/Nginx/env. Đã thử bằng hai tiến trình localhost; chưa kiểm chứng trên hai VPS thật. |
| 10. Điện thoại | Thanh Nguồn → Sửa → Xem → Xuất, phần tham khảo có thể thu gọn, hàng phụ đề và trang Trung tâm thích ứng màn hình nhỏ. |

## Dùng hằng ngày

Mở **Công việc · Coin · Media** từ Creator hoặc menu có liên kết Trung tâm. Trang trực tiếp: `/studio-hub.html`.

- **Công việc:** hiển thị tối đa 200 lượt gần đây. Một số loại chỉ có nút mở công cụ để xử lý; không tự tạo lượt AI trả phí mới khi tải lại danh sách. AI đã xếp hàng sẽ được cập nhật qua cơ chế theo dõi hiện có, dùng một lượt gửi cho mỗi công việc. Lượt demo được ghi rõ Demo. Không tự tăng phần trăm chỉ vì đã chờ lâu.
- **Coin:** bật/tắt không giới hạn, hoặc nhập số nguyên 0–10.000.000 Coin/ngày. Ngày đổi lúc 00:00 giờ Việt Nam. Hạn mức tính tổng khoản trừ, không tự giảm số đã dùng khi có hoàn tiền; đặt 0 để dừng khoản trừ mới. Gửi lại cùng giao dịch đã ghi nhận không trừ lại, kể cả sau khi lịch sử hiển thị được rút gọn.
- **Media:** tối đa 100 tệp, 2 GB/tài khoản và 500 MB/tệp; mặc định kho cá nhân toàn máy chủ giới hạn 50 GB. Nhận ảnh/video hợp lệ, MP3/WAV/OGG/FLAC. Không nhận SVG/HTML. Các tệp giống nội dung trong cùng kho được dùng lại. Có thể đổi tên, nhãn và xóa.
- Chọn dự án nhận media. Ảnh/video được thêm vào **Asset Library** của dự án để gán cho cảnh; âm thanh được sao chép riêng vào dự án và chọn làm nhạc. Xóa khỏi kho cá nhân không xóa các bản đã đưa vào dự án.
- Trong Creator, chỉnh âm lượng nhạc ở **Kiểm tra và phụ đề**. Không cần gọi AI để thêm nhạc hoặc phụ đề thủ công.

Hạn mức Coin là giới hạn khoản trừ Coin của ứng dụng, **không phải hạn mức hóa đơn API** của chủ web. Creator hiện không thu Coin render riêng; giọng/nhận dạng trong Creator có thể dùng API của chủ web và có bước thông báo/xác nhận trong luồng dựng. Các thao tác không thu Coin riêng không tiêu thụ hạn mức Coin. Nếu cần giới hạn hóa đơn hãng, quản trị viên phải đặt hạn mức/khóa dịch vụ ở cấu hình nhà cung cấp và các quota hiện có.

Báo giá TTS dùng cùng biểu giá server; nếu giá đã đổi trước khi tạo giọng, yêu cầu xác nhận giá cũ bị từ chối. Các luồng AI video mẫu của 1.0.22 vẫn có báo giá 15 phút, xác nhận riêng, cache và hoàn Coin theo thiết kế cũ. Thử lại một lượt dựng có thể tiếp tục dùng dịch vụ giọng/nhận dạng theo cấu hình gốc; không có cam kết nhà cung cấp chỉ tính phí đúng một lần trong mọi sự cố.

## Chỉnh phụ đề và kiểm tra hình

Trong **Kiểm tra và phụ đề**, mở **Chỉnh từng dòng phụ đề / nhập SRT**. Có thể lấy caption của cảnh làm điểm bắt đầu hoặc nhập SRT UTF-8, rồi sửa từng mốc và nội dung.

Mốc tính trên video đầu ra, từ 0 giây, không phải timestamp tuyệt đối trên nguồn. Tối đa 200 dòng, 500 ký tự/dòng, SRT 200 KB. Mỗi dòng ít nhất 0,05 giây, không chồng nhau và không vượt thời lượng dự kiến. Nếu mốc/chữ chưa hợp lệ, phần sửa đó chưa được lưu thành phụ đề hợp lệ; sửa theo thông báo rồi bấm Lưu phụ đề.

Phụ đề thủ công chuyển chế độ sang **manual** nên không gọi nhận dạng để thay chữ bạn nhập. Muốn quay về nhận dạng âm thanh hoặc theo từng cảnh, chọn lại chế độ trong Voice + Subtitle Studio. Font hiển thị thực phụ thuộc font đã cài trên node dựng; nên có font hỗ trợ tiếng Việt.

Nút Xem đưa nguồn tới vị trí tương ứng và hiển thị chữ xem trước. Bản test mới cho kết quả crop, màu, font, nhạc và âm thanh sau khi dựng. Quét đoạn tối chỉ xem 8 giây đầu nguồn, không đảm bảo toàn bộ đầu ra không có khung đen; một đoạn tối cũng có thể là chủ ý dựng. Lời đọc quá dài được cảnh báo theo độ dài chữ, chưa phải đo giọng nói trước khi tổng hợp.

## Quản trị và dữ liệu mới

Tab **Vận hành** và `/api/studio-hub/operations` chỉ dành cho quản trị viên; người dùng thường không được đọc số liệu tổng hoặc lỗi tài khoản khác. Quyền đăng nhập Google/admin giữ như cấu hình đang chạy. Ước tính phí là các khoản ứng dụng đã ghi nhận, không thay thế hóa đơn của hãng và không bao phủ mọi khoản phí bên ngoài.

Những nơi phải giữ khi sao lưu/chuyển máy:

- Toàn bộ DATA_DIR và DB hiện có.
- `personal-media/`: kho cá nhân, chia riêng theo tài khoản.
- `creator-project-media/`, `creator-assets/`, `creator-projects/`: nguồn, B-roll, nhạc và snapshot dự án.
- `coinIdempotency` và `coinSpendDays` trong DB; không tự xóa sổ tài chính để giảm dung lượng. Lịch sử hiển thị rút gọn không phải bản sao của toàn bộ sổ chống lặp.
- Cấu hình `.env`, OAuth/session/API/worker secrets lưu riêng. Chúng không nằm trong ZIP mã nguồn và file `.env` không được đưa vào snapshot DATA_DIR mới.

Theo dõi dung lượng và kích thước DB/journal. Quota kho dự án của 1.0.23 và quota kho cá nhân tính riêng; upload tạm, bản xuất và cache cũng chiếm ổ đĩa. Bản này không chuyển toàn bộ ứng dụng sang PostgreSQL hay một hàng đợi phân tán đa web node.

## Sao lưu đầy đủ và diễn tập

Quy trình mới dành cho **DB JSON + DATA_DIR**. DB-only backup/DR cũ vẫn có ích cho DB nhưng không chứa video/ảnh. Nếu dùng PostgreSQL hoặc object storage bên ngoài, cần sao lưu các hệ thống đó bằng quy trình riêng; lệnh tạo snapshot mới từ chối chế độ PostgreSQL được khai báo.

Dừng nhận việc, đợi các job và Quality Gate kết thúc, rồi dừng web và executor/worker còn ghi dữ liệu. Công cụ từ chối snapshot khi còn khóa writer hoặc tác vụ chưa kết thúc. Không sửa trạng thái job bằng tay để vượt kiểm tra; nếu đang xử lý sự cố, dùng bản sao lưu đã xác minh gần nhất.

Ví dụ trên Linux, chạy bằng tài khoản dịch vụ có quyền đọc/ghi DATA_DIR và thư mục backup riêng ngoài public/DATA_DIR:

```sh
sudo systemctl stop qtb-core
# Trên node executor, sau khi các việc đã xong:
sudo systemctl stop qtb-creator-executor

cd /opt/qtb-ai
sudo -u qtb env DATA_BACKEND=json node scripts/full-data-backup.js create \
  --source /var/lib/qtb-ai \
  --destination /srv/qtb-backups/snapshot-1.0.24 \
  --confirm ALL-WRITERS-STOPPED

sudo -u qtb node scripts/full-data-backup.js verify \
  --snapshot /srv/qtb-backups/snapshot-1.0.24
```

Tạo `/srv/qtb-backups` trước, thuộc tài khoản qtb và giới hạn quyền truy cập; dùng tên thư mục snapshot mới mỗi lần. Snapshot chứa dữ liệu riêng/DB, nên lưu ở nơi quản trị được phép truy cập, không dưới thư mục web public. Symlink bị từ chối để không vô tình lấy dữ liệu bên ngoài nguồn.

Diễn tập vào thư mục mới/trống đã cấp quyền cho qtb:

```sh
sudo -u qtb node scripts/full-data-backup.js rehearse \
  --source /var/lib/qtb-ai \
  --snapshot /srv/qtb-backups/snapshot-1.0.24 \
  --destination /var/lib/qtb-ai-drill \
  --confirm RESTORE-INTO-EMPTY
```

Lệnh kiểm tra hash trước khi phục hồi, sao chép tệp, kiểm tra DB, đổi đường dẫn cục bộ theo đích mới và ghi báo cáo. Không ghi đè nguồn, không tự đổi cấu hình dịch vụ hay tự khởi động web. Nếu chỉ định source trùng bản snapshot mới nhất, báo cáo diễn tập của nguồn được cập nhật. Không dùng thư mục drill như một web thứ hai cùng ghi DATA_DIR cũ.

Khi cần phục hồi thật: dùng một thư mục đích trống, xác minh trước, giữ cấu hình bí mật riêng, rồi cập nhật DATA_DIR của dịch vụ sang đích đã phục hồi. Nếu có executor, cả hai node phải nhìn thấy thư mục đã phục hồi ở **cùng đường dẫn tuyệt đối**. Kiểm tra version/shared-storage trước khi mở lại việc. Giữ bản nguồn cũ cho tới khi đã kiểm tra dữ liệu và video trên bản phục hồi.

Sau khi tắt đột ngột có thể còn `.qtb-core-writer.json`. Chỉ sau khi xác nhận mọi tiến trình ghi cũ đã dừng mới dùng:

```sh
sudo -u qtb node scripts/full-data-backup.js release-lock \
  --source /var/lib/qtb-ai --confirm ALL-WRITERS-STOPPED
```

Công cụ không xóa khóa của PID còn chạy trên cùng máy. Không bỏ qua khóa để mở thêm một web writer.

## Chuẩn bị hai VPS

Mô hình hỗ trợ trong bản này:

- **Core:** một `server/index.js`, giữ web công khai, DB JSON/Coin, dự án, TTS/Threads/Vietsub/video tham khảo và điều phối.
- **Executor:** một `server/creator-executor.js`, chỉ nhận tác vụ dựng Creator qua endpoint riêng, đọc spec/tệp chia sẻ và ghi kết quả/trạng thái. Không chạy public web, Coin writer hay timer backup DB.

Cả hai cần cùng bản mã nguồn và dependencies, FFmpeg/FFprobe, cùng DATA_DIR tuyệt đối trên storage chia sẻ hỗ trợ thao tác file/rename/exclusive-create đúng chuẩn. Cấp quyền UID/GID phù hợp; cùng chuỗi đường dẫn nhưng hai ổ riêng không phải shared storage. Template dựng cần cả template-engine, browser và font trên node executor. Node core vẫn cần công cụ cho phân tích, kiểm tra và Quality Gate.

Trước khi bật systemd, tạo tài khoản dịch vụ qtb nếu chưa có và cấp quyền các thư mục runtime (trên cả hai node):

```sh
sudo install -d -m 0750 -o qtb -g qtb /var/lib/qtb-ai
sudo install -d -m 0750 -o qtb -g qtb /opt/qtb-ai/template-engine/public/video60-jobs
```

Cài browser/font/dependencies cho đúng tài khoản dịch vụ theo quy trình đang dùng. Các ví dụ systemd giả định mã ở `/opt/qtb-ai` và env tại `/etc/qtb-ai`.

Dùng các file:

- `deploy/production/core.env.example` và `creator-core.env.example` để bổ sung vào cấu hình core đang có; giữ Google/admin/session/API keys thật.
- `deploy/production/creator-executor.env.example` cho executor.
- `deploy/systemd/qtb-core.service`, `qtb-creator-executor.service`.
- `deploy/production/nginx-creator-executor.conf.template`: HTTPS/private ingress, chỉ cho IP core.

`qtb-worker.service` được giữ như tên tương đương executor mới; **không bật cả hai unit executor**. Hướng dẫn full-web worker trước đây được thay bằng mô hình này, không chạy thêm `server/index.js` trên worker để cùng ghi DB.

Biến chính:

```dotenv
# Core: một web writer, có thể để URL trống để dựng cục bộ trên một VPS.
QTB_NODE_ROLE=all
QTB_CREATOR_WORKER_URL=https://creator-worker.internal.example
QTB_CREATOR_WORKER_TOKEN=<token ngẫu nhiên ít nhất 32 ký tự>
QTB_CREATOR_MAX_CONCURRENCY=1

# Executor: cùng DATA_DIR và token, chỉ chạy entrypoint executor.
QTB_CREATOR_EXECUTOR_CONCURRENCY=1
```

Kiểm tra bằng môi trường core đã nạp các biến thật:

```sh
npm run check:creator-two-vps
```

Kiểm tra này xác minh token, phiên bản và nonce/checksum trên storage chia sẻ; không thay thế kiểm tra TLS/firewall, quyền mount hoặc tải cao trên VPS thật. Khi URL executor đã đặt mà kết nối/config không hợp lệ, web từ chối lượt dựng mới, không âm thầm fallback sang local. Một execution ID đã nhận không được spawn lại khi gửi HTTP trùng. Lượt cũ không xác định đã dừng sẽ không được tự chạy lại dịch vụ; cần kiểm tra worker trước khi retry. Không gửi tín hiệu kill tới PID không xác minh được thuộc worker đó.

Chưa tách Vietsub/Threads/reference sang executor này và chưa hỗ trợ nhiều web writer. Không cần mua thêm VPS chỉ để bật trang Trung tâm, kho media, Coin hay phụ đề thủ công.

## Cập nhật bản này

Sao lưu và giữ `.env` riêng cùng toàn bộ DATA_DIR. Thay mã nguồn, cài dependency như quy trình hiện có, khởi động lại đúng dịch vụ. Không thêm/đổi phiên bản thư viện sản xuất trong bản 1.0.24. Đóng/tải lại các tab cũ; service worker đã đổi cache phiên bản.

Nếu chưa dùng executor, để `QTB_CREATOR_WORKER_URL` trống và giữ mô hình một web process. Không cần đổi tên DATA_DIR hay tạo lại tài khoản/DB khi nâng từ 1.0.23.

## Kiểm chứng và giới hạn

Xem `BUILD-VALIDATION-1.0.24.txt` và `VALIDATION-1.0.24/`. Đã thử MP4 thực có phụ đề riêng và nhạc qua hai tiến trình localhost, kiểm tra xác thực/phát lại/restart/no-fallback, mở lại từ snapshot đầy đủ, giới hạn Coin, cập nhật AI đồng thời, quyền kho media và các hồi quy liên quan.

AI/TTS trong bài kiểm thử provider dùng mô phỏng, không phát sinh API trả phí. Chưa thử hai VPS/NFS/TLS thực, tải cao, dữ liệu nhiều GB, Safari/iPhone thật hay OAuth production. Các lỗi TypeScript có sẵn ngoài phạm vi vẫn chưa xử lý; không tuyên bố toàn bộ CI đã đạt. Không coi snapshot checksum là chữ ký chống một người có quyền sửa cả dữ liệu lẫn manifest.
