'use strict';
require('../server/services/env-loader').loadEnv();
const storage = require('../server/storage');
const info = require('../server/services/single-writer-lock').status(storage.DATA_ROOT);
console.log(JSON.stringify(info, null, 2));
if (info.state === 'running') console.log('Web đang chạy: mở web hiện có hoặc dừng đúng phiên đó.');
else if (info.state === 'stopped') console.log('PID trên máy này đã dừng. Chỉ sau khi chắc chắn mọi máy ghi đã dừng, chạy npm run lock:release -- --source "' + info.root + '" --confirm ALL-WRITERS-STOPPED');
else if (info.state === 'remote' || info.state === 'unknown') console.log('Chưa thể xác minh khóa. Kiểm tra máy giữ khóa và hướng dẫn PID; không xóa tự động.');
else console.log('Không có khóa; có thể thử npm start.');
