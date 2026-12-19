# QTB.AI Desktop v7.00 LTS

Windows shell nhỏ (WinForms) khởi động Node server ẩn và mở Edge App mode.

## v7.00
- Creator / Workspace / Control Center / Publish Center / Release Manager trong tray.
- Windows notification cho render + Quality Gate.
- Apply staged update: đóng local server, gọi `APPLY-UPDATE.ps1`, verify SHA-256, backup code + database, npm ci, migration check/apply, rollback nếu lỗi.
- Start with Windows và uninstall helper.

## Build
Chạy `CAI-DAT-DESKTOP-WINDOWS.bat` hoặc `CAI-DAT-WINDOWS.bat`.
