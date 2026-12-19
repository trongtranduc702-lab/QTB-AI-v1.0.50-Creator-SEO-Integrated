# QTB.AI — Database / Storage Guide

## Database của bản này là gì?

Bản v78 dùng **database JSON** trong file `db.json`. Đây là cách nhẹ, dễ chạy và đủ cho giai đoạn đầu khi web mới có ít user.

Database lưu các dữ liệu quan trọng:

- user đăng nhập Google,
- số dư Coin,
- lịch sử nạp/trừ/hoàn coin,
- job AI,
- lịch sử tải video,
- Vietsub/TTS,
- yêu cầu nạp coin,
- SePay transaction,
- affiliate/rút tiền,
- admin config local.

## File database nằm đâu?

### Local

Nếu không đặt `DATA_DIR`, app dùng:

```txt
server/data/db.json
```

### Deploy thật

Khi đặt:

```env
DATA_DIR=/var/data
```

app dùng:

```txt
/var/data/db.json
```

và các thư mục output:

```txt
/var/data/outputs/
/var/data/downloads/
/var/data/previews/
/var/data/proofs/
/var/data/backups/
```

URL public vẫn giữ nguyên:

```txt
/outputs/...
/downloads/...
/previews/...
/proofs/...
```

## Vì sao deploy thật bắt buộc cần DATA_DIR?

Nhiều hosting như Render/Railway có ổ đĩa tạm. Nếu không mount Persistent Disk/Volume, mỗi lần redeploy có thể mất:

- Coin user,
- lịch sử nạp/trừ coin,
- output video,
- ảnh bill chuyển khoản,
- job đang xử lý.

Vì vậy production phải có `DATA_DIR` trỏ vào thư mục bền.

## Kiểm tra database/storage

Chạy:

```bash
npm run check:env
```

Hoặc vào Admin → **Trạng thái API** để xem:

- database đang ở local hay persistent,
- `DATA_DIR` có ghi được không,
- `db.json` có tồn tại không,
- thiếu `SESSION_SECRET`, Google OAuth, admin password hay không.

## Backup database

Chạy:

```bash
npm run backup:data
```

File backup nằm ở:

```txt
DATA_DIR/backups/db-<thoi-gian>.json
```

Nên backup trước khi:

- deploy bản mới,
- sửa nhiều user/coin,
- chuyển hosting,
- chỉnh tính năng nạp coin hoặc ledger.

## Khi nào cần nâng lên PostgreSQL?

Dùng `db.json` ổn cho giai đoạn đầu. Nên chuyển PostgreSQL khi có một trong các dấu hiệu:

- nhiều user dùng cùng lúc,
- nhiều giao dịch coin mỗi ngày,
- cần báo cáo doanh thu/ledger nâng cao,
- cần backup tự động chuyên nghiệp,
- cần chạy nhiều server song song,
- file `db.json` lớn và ghi chậm.

Lộ trình hợp lý:

```txt
Giai đoạn đầu: db.json + DATA_DIR + backup thường xuyên
Có user thật: db.json + backup mỗi ngày
Web bắt đầu đông: chuyển PostgreSQL/Supabase/Railway Postgres
```

## Cách tránh mất coin

- Không xoá `db.json`.
- Không đổi `DATA_DIR` lung tung sau khi đã có user thật.
- Trước deploy lớn chạy `npm run backup:data`.
- Nếu chuyển hosting, copy toàn bộ `DATA_DIR`, đặc biệt là `db.json`.
- Kiểm tra `/api/health` sau deploy thấy storage là `persistent`.


## Session đăng nhập Google

Khi `NODE_ENV=production`, phiên đăng nhập được lưu tại:

```txt
DATA_DIR/sessions.json
```

File này tự xóa session hết hạn và nên nằm trên Persistent Disk/Volume. Cách lưu này phù hợp một tiến trình Node. Khi scale nhiều instance, chuyển sang Redis hoặc session store dùng chung.


## Trạng thái worker Vietsub

Job nền được lưu trong `DATA_DIR/vietsub-jobs/<jobId>/`. Thư mục này chứa payload và trạng thái riêng tư, không được serve trực tiếp ra web. Video nguồn/kết quả vẫn nằm trong `DATA_DIR/downloads/<jobId>/`. Vì vậy Volume phải lưu toàn bộ `DATA_DIR`, không chỉ `db.json`.
