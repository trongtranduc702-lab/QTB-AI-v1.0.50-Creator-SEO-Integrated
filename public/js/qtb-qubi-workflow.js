/* Pure workflow decisions: only application-confirmed events advance work. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.QTBQubiWorkflow=factory()})(typeof window==='undefined'?globalThis:window,()=>{
'use strict';
const modes=['full','needed','off'];
function normalize(s){return ({completed:'done',processing:'running',pending:'queued',error:'failed'})[s]||s}
function reduce(old,event){
 const next={...old};
 if(event.type==='source'){next.stage=event.ready?'settings':'source';next.jobId=null;next.error='';}
 else if(event.type==='plan'&&event.ready&&['source','settings','plan','review'].includes(old.stage))next.stage='review';
 else if(event.type==='settings'&&old.stage==='settings')next.stage=old.kind==='creator'?'plan':'review';
 else if(event.type==='job'){
  const s=normalize(event.status);if(!['uploading','queued','running','done','failed','cancelled','offline','reconnecting','unavailable'].includes(s))return old;
  if(s==='uploading'){next.jobId=null;next.jobKind=old.kind;}next.stage=s;next.error=String(event.error||'').slice(0,1000);next.jobId=event.jobId?String(event.jobId).slice(0,180):next.jobId;
  if(['creator','vietsub','download'].includes(event.kind))next.jobKind=event.kind;
 }else return old;
 return next;
}
function help(error){
 const e=String(error||'').toLowerCase();
 if(/401|unauthori|đăng nhập|session.*expir/.test(e))return 'Phiên đăng nhập có thể đã hết hạn. Mở Tài khoản để đăng nhập lại, sau đó kiểm tra Công việc trước khi gửi lại.';
 if(/403|forbidden|permission|quyền truy cập/.test(e))return 'Tài khoản hiện tại chưa có quyền thao tác. Kiểm tra đúng tài khoản và quyền dự án trong Workspace.';
 if(/429|rate.limit|too many/.test(e))return 'Đang có quá nhiều yêu cầu. Chờ một lúc rồi kiểm tra trạng thái công việc; đừng bấm gửi liên tục.';
 if(/quotaexceeded|localstorage|bộ nhớ trình duyệt/.test(e))return 'Trình duyệt chưa lưu được bản nháp. Giữ trang đang mở, sao chép nội dung cần giữ trước khi dọn bộ nhớ thiết bị.';
 if(/srt|subtitle|phụ đề|timestamp/.test(e))return 'Kiểm tra tệp SRT và thời gian bắt đầu/kết thúc của từng câu. Mốc phụ đề cần nằm trong thời lượng âm thanh.';
 if(/coin|credit|số dư|402/.test(e))return 'Kiểm tra số dư và chi phí dự kiến trước khi gửi lại. Qubi không tự nạp hoặc trừ Coin.';
 if(/413|dung lượng|quá lớn|size/.test(e))return 'Chọn video nhỏ hơn hoặc cắt đoạn ngắn hơn rồi kiểm tra lại.';
 if(/định dạng|file|tệp|codec/.test(e))return 'Kiểm tra video nguồn có mở được không; chọn lại tệp nếu cần.';
 if(/preflight|blocker|cấu hình|api.key|ffmpeg/.test(e))return 'Mở mục kiểm tra trước khi dựng, xem yêu cầu còn thiếu. Quản trị viên cần xử lý phần cấu hình máy chủ.';
 if(/timeout|network|fetch|kết nối|mạng/.test(e))return 'Kiểm tra Công việc trước khi gửi lại để tránh tạo hai job. Khi có mạng, đọc lại trạng thái hiện tại.';
 return 'Mở Công việc để xem lỗi của đúng job. Kiểm tra đầu vào rồi dùng Thử lại nếu công việc có hỗ trợ.';
}
function view(s){
 const c=s.kind==='creator';const targets=c?{source:'#sourceDrop',settings:'#builtInStyles',plan:'#planBtn',review:'#renderBtn',done:'#outputBox',failed:'#renderMsg'}:{source:'#pickVideoBtnTop',settings:'#vietsubCostShell',review:'#go',done:'#preview',failed:'#status'};
 const texts={source:['Chọn video đầu tiên','Bấm Chỉ chỗ cần bấm, rồi chọn một video trong máy.'],settings:['Video đã được chọn','Chọn mẫu hoặc phụ đề bạn muốn. Xem chi phí, rồi bấm Tôi đã chọn xong.'],plan:['Chia video thành các cảnh','Bấm Tạo storyboard. Khi có các cảnh, Qubi sẽ hướng dẫn bước tiếp theo.'],review:['Xem lại trước khi xử lý','Xem lại video và chi phí. Nếu đồng ý, bấm nút xử lý được đánh dấu trên trang.'],uploading:['Đang gửi video','Chờ trang xác nhận máy chủ đã nhận công việc. Không gửi lại lúc này.'],queued:['Đang chờ xử lý','Video đang chờ tới lượt. Bạn có thể rời trang và xem lại ở Công việc.'],running:['Đang xử lý','Công việc đang chạy. Bạn có thể chuyển trang và xem kết quả trong Công việc.'],done:['Công việc đã hoàn tất','Mở kết quả, xem lại rồi tải video.'],failed:['Cần kiểm tra lỗi',help(s.error)],cancelled:['Công việc đã hủy','Kiểm tra lại thiết lập trước khi tạo hoặc thử lại công việc.'],offline:['Đang mất mạng','Trạng thái chưa được xác nhận. Kết nối lại rồi kiểm tra Công việc trước khi gửi lại.'],reconnecting:['Đang kết nối lại','Chưa có trạng thái mới nhất. Bấm Xem công việc trước khi gửi video lần nữa.'],unavailable:['Chưa đọc được công việc','Kiểm tra đăng nhập và mở Công việc để đọc lại trạng thái.']};
 const [title,copy]=texts[s.stage]||texts.source;
 const href='/history.html'+(s.jobId?'?job='+encodeURIComponent(s.jobId)+'&kind='+encodeURIComponent(s.jobKind||s.kind):'');
 const fix=s.stage==='failed'&&/srt|subtitle|phụ đề|timestamp/i.test(s.error||'')?(c?'#captionStyle':'#status'):s.stage==='failed'&&/preflight|blocker|ffmpeg|cấu hình/i.test(s.error||'')&&c?'#preflightBtn':s.stage==='failed'&&/file|tệp|định dạng|413|quá lớn/i.test(s.error||'')?targets.source:null;
 const steps=c?{source:1,settings:2,plan:3,review:4,uploading:5,queued:5,running:5,done:6}:{source:1,settings:2,review:3,uploading:4,queued:4,running:4,done:5};
 return {title,copy,stepLabel:steps[s.stage]?`BƯỚC ${steps[s.stage]} / ${c?6:5}`:'QUBI · CẦN KIỂM TRA',target:fix||targets[s.stage]||null,href:s.stage==='failed'&&/401|unauthori|đăng nhập/i.test(s.error||'')?'/account.html':s.stage==='failed'&&/403|forbidden|quyền truy cập/i.test(s.error||'')?'/workspace.html':href,attention:['failed','offline','reconnecting','unavailable'].includes(s.stage)};
}
return {modes,reduce,view,help};
});
