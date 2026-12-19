'use strict';
const {readDB,writeDB}=require('../data/db');
function recover(){const db=readDB();db.mediaJobs=Array.isArray(db.mediaJobs)?db.mediaJobs:[];let changed=0;const now=new Date().toISOString();for(const j of db.mediaJobs){if(!j||!['queued','running','processing'].includes(String(j.status)))continue;j.status='failed';j.error='Server/Worker đã khởi động lại trước khi tác vụ media hoàn tất. Hãy dùng Thử lại; file kết quả cũ (nếu có) không được ghi đè.';j.completedAt=now;j.updatedAt=now;j.queuePosition=null;j.timeoutAt=null;j.nextAttemptAt=null;j.recoveredAfterRestart=true;changed++;}if(changed)writeDB(db);return{changed};}
module.exports={recover};
