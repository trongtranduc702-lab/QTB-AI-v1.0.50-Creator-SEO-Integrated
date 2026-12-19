/* Qubi guided tours v10.39 — clean tap menu + every-page free-roaming guide.
 * Qubi moves beside real controls, points at them, and never auto-confirms paid/destructive actions.
 */
(()=>{'use strict';
const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s));
const path=location.pathname,page=(path.split('/').pop()||'index.html').toLowerCase(),home=path==='/'||page==='index.html';
const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)');
const later=typeof setTimeout==='function'?setTimeout:(fn=>{fn();return 0});
const sleep=ms=>new Promise(r=>later(r,ms));
const styleOf=typeof getComputedStyle==='function'?getComputedStyle:(()=>({display:'block',visibility:'visible',opacity:'1'}));
const esc=s=>window.CSS?.escape?window.CSS.escape(s):String(s).replace(/[^a-zA-Z0-9_-]/g,'\\$&');
const guideMap={
 'index.html':[
  ['#dbSearch','Tìm nhanh công cụ','Gõ tên công cụ hoặc tính năng để tìm nhanh trên QTB.AI.'],
  ['a[href="/vietsub.html"]','Vietsub video','Mở Vietsub khi bạn muốn tạo phụ đề, dịch hoặc xử lý lời thoại.'],
  ['a[href="/video60.html"]','Creator Studio','Mở Creator Studio để dựng video theo template, scene và asset.']
 ],
 'vietsub.html':[
  ['#pickVideoBtnTop','Chọn video','Bấm Chọn video, rồi chọn một video trong máy.'],
  ['#vietsubCostShell','Thiết lập và chi phí','Chọn phụ đề và khung hình bạn muốn. Xem chi phí hiển thị trước khi làm tiếp.'],
  ['#go','Bắt đầu xử lý','Xem lại lựa chọn và chi phí. Nếu đồng ý, bấm Xử lý video.'],
  ['#qlist','Theo dõi kết quả','Chờ video xử lý xong, rồi bấm xem hoặc tải kết quả.']
 ],
 'video60.html':[
  ['#sourceDrop, #sourceInput','Thêm video nguồn','Bấm vào vùng được đánh dấu để chọn video trong máy.'],
  ['#builtInStyles','Chọn phong cách','Chọn một mẫu có phong cách bạn thích.'],
  ['#planBtn','Tạo storyboard','Bấm Tạo storyboard để chia video thành các cảnh. Sau đó xem lại từng cảnh.'],
  ['#renderBtn','Tạo video hoàn chỉnh','Xem lại các cảnh và chi phí. Nếu đồng ý, bấm Tạo video hoàn chỉnh.'],
  ['#qtbVideoLibrary','Mở kết quả','Video đã tạo nằm ở đây. Chọn video để xem và tải về.']
 ],
 'download.html':[
  ['#url','Dán liên kết video','Dán URL video cần tải vào đây.'],
  ['#quality','Chọn chất lượng','Chọn độ phân giải phù hợp trước khi tải.'],
  ['#aspect','Chọn khung hình','Giữ nguyên hoặc đổi tỉ lệ cho TikTok, Shorts hay nền tảng khác.'],
  ['#go','Tải video','Kiểm tra thiết lập rồi tự bấm Tải video.']
 ],
 'tts.html':[
  ['#textInput','Nhập nội dung','Nhập đoạn văn cần tạo giọng đọc.'],
  ['#voiceSearch','Chọn giọng','Tìm hoặc lọc giọng phù hợp.'],
  ['#speedRange','Chỉnh tốc độ','Điều chỉnh tốc độ đọc trước khi tạo file.'],
  ['#genBtn','Tạo giọng đọc','Tự bấm tạo file khi bạn đã kiểm tra nội dung và giọng.'],
  ['#dlBtn','Tải kết quả','Sau khi xử lý xong, tải file âm thanh tại đây.']
 ],
 'music.html':[
  ['#videoFile, #currentChoice','Chọn video','Dùng video hiện tại hoặc chọn video khác từ máy.'],
  ['#musicDrop, #musicFile','Thêm nhạc','Kéo thả hoặc chọn file nhạc cần ghép.'],
  ['#trimStartRange','Chọn đoạn nhạc','Chỉnh đoạn nhạc sẽ dùng trong video.'],
  ['#mixBtn','Ghép nhạc','Kiểm tra âm lượng rồi tự bấm Ghép nhạc vào video.'],
  ['#resultActions','Lấy kết quả','Tải video hoặc chuyển sang bước xử lý tiếp theo.']
 ],
 'background.html':[
  ['#sourceFile','Chọn video','Thêm video cần đổi hoặc làm mờ nền.'],
  ['#backgroundImage','Chọn nền','Tải ảnh nền riêng nếu bạn muốn thay nền mặc định.'],
  ['#blurLevel','Độ mờ nền','Điều chỉnh mức blur và xem preview.'],
  ['#applyAll','Áp dụng','Áp dụng thiết lập cho video.'],
  ['#exportVideo','Xuất video','Xuất file sau khi đã xem lại khung hình.']
 ],
 'history.html':[
  ['#jobSearch','Tìm công việc','Nhập tên video để tìm công việc.'],
  ['#jobStatus','Lọc trạng thái','Chọn Đang chạy, Hoàn tất hoặc Thất bại để lọc danh sách.'],
  ['#refreshJobs','Làm mới','Tải lại trạng thái công việc mới nhất.'],
  ['#resultCenter','Xem và tải kết quả','Chọn công việc đã hoàn tất để xem video và tải đúng tệp kết quả tại đây.']
 ],
 'settings.html':[
  ['#displayName','Hồ sơ','Chỉnh tên hiển thị và thông tin cá nhân.'],
  ['#notifyDone','Thông báo','Chọn loại thông báo bạn muốn nhận khi job thay đổi.'],
  ['#theme','Giao diện','Chọn giao diện tối hoặc theo hệ thống.'],
  ['#saveSettings','Lưu cài đặt','Lưu các thay đổi sau khi kiểm tra.']
 ],
 'workspace.html':[
  ['#newCreatorProject','Tạo project','Tạo project Creator mới từ workspace hiện tại.'],
  ['#workspaceSelect','Đổi workspace','Chuyển giữa các workspace của bạn.'],
  ['#projectSearch','Tìm project','Tìm nhanh project theo tên.'],
  ['#projectStatusFilter','Lọc project','Lọc theo trạng thái draft, render hoặc hoàn tất.']
 ],
 'account.html':[
  ['#signedOut, #signedIn','Tài khoản','Đây là khu vực đăng nhập và quản lý tài khoản.'],
  ['#accountCredits','Credits và gói','Xem Credits, gói hiện tại và chi phí gần đây.'],
  ['#changePassword','Bảo mật mật khẩu','Cập nhật mật khẩu khi cần.']
 ],
 'coin-topup.html':[
  ['#packages','Chọn gói','Chọn gói Credits hoặc gói tháng phù hợp.'],
  ['#couponCode','Mã ưu đãi','Nhập mã ưu đãi nếu bạn có.'],
  ['#checkout','Thanh toán','Kiểm tra thông tin thanh toán trước khi thực hiện.'],
  ['#submitProofBtn','Gửi xác nhận','Sau khi thanh toán, tự gửi bằng chứng để duyệt.']
 ],
 'publish.html':[
  ['#job','Chọn video','Chọn job/video cần chuẩn bị để publish.'],
  ['#preset','Chọn preset','Chọn nền tảng hoặc preset publish.'],
  ['#validate','Kiểm tra publish','Chạy kiểm tra trước khi tạo package.'],
  ['#generate','Tạo metadata','Tạo tiêu đề, mô tả và metadata gợi ý.'],
  ['#package','Tạo package','Tạo gói publish khi mọi thông tin đã sẵn sàng.']
 ],
 'analytics.html':[
  ['#aWorkspace','Chọn workspace','Chọn workspace cần xem số liệu.'],
  ['#aDays','Khoảng thời gian','Chọn khoảng thời gian phân tích.'],
  ['#aRefresh','Làm mới','Tải lại số liệu mới nhất.'],
  ['#aImport','Import dữ liệu','Nhập số liệu nền tảng khi cần bổ sung báo cáo.']
 ],
 'content-automation.html':[
  ['#workspace','Chọn workspace','Chọn workspace dùng cho nội dung tự động.'],
  ['#brandName','Brand Kit','Nhập thông tin thương hiệu để giữ nội dung đồng nhất.'],
  ['#saveBrand','Lưu Brand Kit','Lưu bộ nhận diện trước khi tạo chiến dịch.'],
  ['#sourceText','Nội dung nguồn','Nhập nội dung hoặc ý tưởng cần tự động hóa.']
 ],
 'collaboration.html':[
  ['#workspace','Workspace','Chọn workspace đang cộng tác.'],
  ['#projectId','Project','Chọn hoặc nhập project cần làm việc chung.'],
  ['#connect','Kết nối','Kết nối vào project để đồng bộ cộng tác.'],
  ['#reviewNote','Review','Ghi chú và gửi phản hồi cho project.']
 ],
 'marketplace.html':[
  ['#search','Tìm marketplace','Tìm template hoặc tài nguyên trong marketplace.'],
  ['#sort','Sắp xếp','Sắp xếp theo phổ biến hoặc mới nhất.'],
  ['#loadUpdates','Kiểm tra cập nhật','Kiểm tra update cho tài nguyên đã cài.']
 ],
 'onboarding.html':[
  ['#refreshHealth','Kiểm tra hệ thống','Kiểm tra lại trạng thái dịch vụ và cấu hình.'],
  ['#repair','Tự sửa an toàn','Chạy sửa lỗi an toàn cho các mục được hỗ trợ.'],
  ['#saveConfig','Lưu cấu hình','Lưu API key và cấu hình sau khi kiểm tra.'],
  ['#creatorCheck','Creator Preflight','Chạy kiểm tra Creator trước khi dùng.']
 ],
 'public-release.html':[
  ['#saveTelemetry','Telemetry','Lưu tùy chọn telemetry.'],
  ['#runGate','Release audit','Chạy kiểm tra release.'],
  ['#benchmark','Benchmark','Chạy benchmark khi cần kiểm tra hiệu năng.']
 ],
 'release-manager.html':[
  ['#channel','Kênh cập nhật','Chọn Stable hoặc Beta.'],
  ['#checkUpdate','Kiểm tra cập nhật','Kiểm tra release mới.'],
  ['#showPlan','Kế hoạch cập nhật','Xem kế hoạch apply trước khi thực hiện.'],
  ['#runSecurity','Kiểm tra bảo mật','Chạy lại security gate.']
 ],
 'enterprise.html':[
  ['#ws','Workspace','Chọn workspace enterprise.'],
  ['#orgName','Organization','Tạo hoặc quản lý organization.'],
  ['#savePolicy','Policy','Lưu policy sau khi kiểm tra thiết lập bảo mật.']
 ],
 'admin.html':[
  ['#sectionSelect','Khu vực quản trị','Chọn khu vực quản trị cần xem.'],
  ['#userSearchInput','Tìm người dùng','Tìm tài khoản cần quản lý.'],
  ['#refreshUsersBtn','Làm mới','Tải lại danh sách người dùng.']
 ],
 'reset-password.html':[
  ['#forgotEmail','Khôi phục tài khoản','Nhập email để nhận liên kết đặt lại mật khẩu.'],
  ['#forgotBtn','Gửi liên kết','Tự gửi yêu cầu khi email đã đúng.'],
  ['#resetPassword','Mật khẩu mới','Nhập mật khẩu mới khi bạn đã có token hợp lệ.']
 ]
};
function visible(el){if(!el||el.closest?.('[hidden],[inert],[aria-hidden="true"],[data-qubi],.qubi-guide,.qubi-quick-menu,.qubi-job-toast'))return false;const s=styleOf(el);if(s.display==='none'||s.visibility==='hidden'||Number(s.opacity)===0)return false;const r=el.getBoundingClientRect();return !!((r.width||0)||(r.height||0)||((r.bottom??0)-(r.top??0)>0)||el.tagName==='H1'||el.tagName==='MAIN')}
function labelOf(el){if(!el)return 'Khu vực này';const id=el.id;const explicit=el.getAttribute('aria-label')||el.getAttribute('title')||el.getAttribute('placeholder');if(explicit)return explicit.trim().slice(0,72);if(id){const lab=document.querySelector(`label[for="${esc(id)}"]`);if(lab?.textContent?.trim())return lab.textContent.trim().slice(0,72)}const text=(el.textContent||'').replace(/\s+/g,' ').trim();return text.slice(0,72)||({INPUT:'Ô nhập liệu',SELECT:'Tùy chọn',TEXTAREA:'Nội dung',BUTTON:'Thao tác',A:'Liên kết'})[el.tagName]||'Khu vực này'}
function autoCopy(el){const t=el.tagName,type=String(el.getAttribute('type')||'').toLowerCase();if(t==='INPUT'&&type==='file')return 'Chọn tệp hoặc media phù hợp tại đây.';if(t==='INPUT'||t==='TEXTAREA')return 'Nhập thông tin cần thiết tại đây rồi kiểm tra trước khi tiếp tục.';if(t==='SELECT')return 'Chọn thiết lập phù hợp với nhu cầu của bạn.';if(t==='BUTTON')return 'Đây là một thao tác chính trên trang. Qubi chỉ vị trí, bạn vẫn tự quyết định khi nào bấm.';if(t==='A')return 'Liên kết này mở khu vực liên quan để bạn tiếp tục.';return 'Đây là khu vực chính trên trang hiện tại.'}
function autoSteps(){const root=$('main')||document.body;let candidates=Array.from(root.querySelectorAll('button[id]:not([disabled]),input[id]:not([type="hidden"]),select[id],textarea[id],a[id][href],section[id],h1')).filter(visible);const seen=new Set();candidates=candidates.filter(el=>{const key=el.id||el.textContent?.trim();if(!key||seen.has(key))return false;seen.add(key);return true});const scored=candidates.map((el,i)=>{let score=0;if(el.matches('button'))score+=8;if(el.matches('input[type="file"]'))score+=9;if(el.matches('textarea,select'))score+=6;if(el.matches('section'))score+=2;if(el.matches('h1'))score+=1;if(/save|create|start|go|upload|search|generate|render|download|apply|submit/i.test(el.id||''))score+=5;return {el,i,score}}).sort((a,b)=>b.score-a.score||a.i-b.i).slice(0,4);if(!scored.length){const h=$('h1')||$('main')||document.body;return h?[{el:h,title:document.title.split('—')[0].trim()||'Trang này',copy:'Qubi sẽ ở đây nếu bạn cần mở lại hướng dẫn.'}]:[]}return scored.map(({el})=>({el,title:labelOf(el),copy:autoCopy(el)}))}
function firstVisibleSelector(selector){for(const part of String(selector||'').split(',')){const el=$(part.trim());if(el&&visible(el))return el}return null}
function resolveSpecific(){const raw=guideMap[page]||[];const out=[];for(const s of raw){const el=firstVisibleSelector(s[0]);if(el)out.push({el,title:s[1],copy:s[2]})}return out.length?out:autoSteps()}
let steps=[],step=-1,target=null,opener=null,observer=null,renderToken=0;
let guideMode='full',workflowActive=false,workflowMuted=false,workflowState={kind:page==='video60.html'?'creator':'vietsub',stage:'source'};
try{const m=localStorage.getItem('qtb:qubi-mode:v1');if(['full','needed','off'].includes(m))guideMode=m}catch{}
let continuity=null,continuedJob=null,showingContinued=false;try{continuity=window.QTBQubiContinuity?.create(sessionStorage)}catch{}
const workflowSupported=['video60.html','vietsub.html'].includes(page);
const progressKey='qtb:qubi-progress:v3:'+page;
function progress(){try{return JSON.parse(localStorage.getItem(progressKey)||'null')}catch{return null}}
function remember(done=false){try{localStorage.setItem(progressKey,JSON.stringify({index:step,targetId:target?.id||null,done}))}catch{}}
function resumeTour(){steps=resolveSpecific();const old=progress();const idx=old?.targetId?steps.findIndex(s=>s.el.id===old.targetId):-1;step=idx>=0?idx:Math.max(0,Math.min(steps.length-1,Number(old?.index)||0));window.QTBQubi?.setGuideActive?.(true);renderStep()}

const kind=page==='vietsub.html'?'vietsub':page==='video60.html'?'creator':home?'home':page.replace(/\.html$/,'');
const key='qtb:qubi-guide:v2:'+path,legacyKey='qtb:qubi-guide:v1:'+kind;const read=()=>{try{return localStorage.getItem(key)||localStorage.getItem(legacyKey)}catch{return null}};const save=v=>{try{localStorage.setItem(key,v);localStorage.setItem(legacyKey,v)}catch{}};
const host=$('[data-qubi]')||$('main')||document.body;
/* Legacy launcher stays in DOM for compatibility/accessibility hooks but is visually hidden in v10.39. */
const launch=document.createElement('button');launch.type='button';launch.className='qubi-guide-launch';launch.textContent='Hướng dẫn';launch.title='Qubi · Hướng dẫn trang này';launch.tabIndex=-1;launch.setAttribute('aria-hidden','true');host.appendChild(launch);
const quick=document.createElement('div');quick.className='qubi-quick-menu';quick.hidden=true;quick.style=quick.style||{};quick.setAttribute('role','menu');quick.setAttribute('aria-label','Menu Qubi');quick.innerHTML='<button type="button" data-qubi-quick="guide" role="menuitem">Hướng dẫn</button><button type="button" data-qubi-quick="continue" role="menuitem">Công việc đang theo dõi</button><button type="button" data-qubi-quick="mode" role="menuitem">Chế độ hướng dẫn</button><button type="button" data-qubi-quick="hide" role="menuitem">Ẩn Qubi</button>';document.body.appendChild(quick);
const panel=document.createElement('section');panel.className='qubi-guide';panel.hidden=true;panel.setAttribute('role','region');panel.setAttribute('aria-live','polite');panel.setAttribute('aria-label','Hướng dẫn của Qubi');panel.innerHTML='<small data-count>QUBI · HƯỚNG DẪN</small><h2></h2><p></p><div class="qubi-guide-actions"></div>';document.body.appendChild(panel);
function clear(){target?.classList.remove('qubi-guide-target');target=null;window.QTBQubi?.lookAt?.(null)}
function setActions(){panel.lastElementChild.replaceChildren()}
function buttonAction(label,fn,cls=''){const b=document.createElement('button');b.type='button';b.textContent=label;if(cls)b.className=cls;b.onclick=fn;panel.lastElementChild.appendChild(b);return b}
function linkAction(label,href){const a=document.createElement('a');a.textContent=label;a.href=href;panel.lastElementChild.appendChild(a);return a}
function anchorQuick(){if(quick.hidden)return;const q=$('[data-qubi]')?.getBoundingClientRect?.();if(!q)return;const v=window.visualViewport,vw=v?.width||innerWidth||390,vh=v?.height||innerHeight||844,ox=v?.offsetLeft||0,oy=v?.offsetTop||0;quick.style.visibility='hidden';quick.style.left='0';quick.style.top='0';const b=quick.getBoundingClientRect(),w=b.width||154,h=b.height||92,gap=10,qx=q.left+q.width/2-ox,qy=q.top+q.height/2-oy;let left=qx+q.width/2+gap,side='right';if(left+w>vw-10){left=qx-q.width/2-gap-w;side='left'}left=Math.max(10,Math.min(vw-w-10,left));let top=Math.max(10,Math.min(vh-h-10,qy-h/2));top=avoidUtilityRail(left,top,w,h,vh,ox,oy);quick.dataset.side=side;quick.style.left=(ox+left)+'px';quick.style.top=(oy+top)+'px';quick.style.visibility='visible'}
function closeQuick(){quick.hidden=true;quick.style.visibility='hidden'}
function openQuick(){if(!panel.hidden)return;quick.hidden=false;anchorQuick();quick.querySelector?.('[data-qubi-quick="guide"]')?.focus?.({preventScroll:true})}
function rectOverlap(a,b){return !(a.right<b.left||a.left>b.right||a.bottom<b.top||a.top>b.bottom)}
function avoidUtilityRail(left,top,width,height,viewportHeight,ox,oy){
  const rect=$('.qtb-utility-rail')?.getBoundingClientRect?.();
  if(!rect?.width||!rect.height)return top;
  const rail={left:rect.left-ox,right:rect.right-ox,top:rect.top-oy,bottom:rect.bottom-oy};
  if(!rectOverlap({left,right:left+width,top,bottom:top+height},rail))return top;
  const above=rail.top-height-10;
  if(above>=12)return above;
  const below=rail.bottom+10;
  return below+height<=viewportHeight-12?below:top;
}
function anchor(){if(panel.hidden||!panel.style)return;const q=$('[data-qubi]')?.getBoundingClientRect?.();if(!q)return;const v=window.visualViewport,vw=v?.width||innerWidth||390,vh=v?.height||innerHeight||844,ox=v?.offsetLeft||0,oy=v?.offsetTop||0;panel.style.visibility='hidden';panel.style.left='0';panel.style.top='0';panel.style.right='auto';panel.style.bottom='auto';const b=panel.getBoundingClientRect(),w=Math.min(b.width||340,vw-24),h=Math.min(b.height||260,vh-24),gap=16,qx=q.left+q.width/2-ox,qy=q.top+q.height/2-oy;const tr=target?.getBoundingClientRect?.();const t=tr?{left:tr.left-ox,right:tr.right-ox,top:tr.top-oy,bottom:tr.bottom-oy}:null;const candidates=[
 {side:'left',left:qx-q.width/2-gap-w,top:qy-h*.55},
 {side:'right',left:qx+q.width/2+gap,top:qy-h*.55},
 {side:'top',left:qx-w/2,top:qy-q.height/2-gap-h},
 {side:'bottom',left:qx-w/2,top:qy+q.height/2+gap}
 ];
 let best=null,bestScore=-1e9;for(const c of candidates){const left=Math.max(12,Math.min(vw-w-12,c.left)),top=avoidUtilityRail(left,Math.max(12,Math.min(vh-h-12,c.top)),w,h,vh,ox,oy),r={left,right:left+w,top,bottom:top+h};let score=0;score-=Math.abs(left-c.left)+Math.abs(top-c.top);if(t&&rectOverlap(r,t))score-=600;if(c.side==='left'&&qx>vw*.52)score+=90;if(c.side==='right'&&qx<vw*.48)score+=90;if(c.side==='top'&&qy>vh*.55)score+=55;if(c.side==='bottom'&&qy<vh*.45)score+=55;if(score>bestScore){bestScore=score;best={...c,left,top}}}
 panel.dataset.side=best?.side||'left';panel.style.width=w+'px';panel.style.left=(ox+(best?.left||12))+'px';panel.style.top=(oy+(best?.top||12))+'px';panel.style.visibility='visible'}
async function moveQubiTo(el,token){if(!el||token!==renderToken)return;const tab=el.closest?.('.qtb-creator-panel');if(tab?.id)document.querySelector?.('[data-target="'+tab.id+'"]')?.click?.();for(let p=el.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;el.classList.add('qubi-guide-target');el.scrollIntoView?.({block:'center',inline:'nearest',behavior:reduced?.matches?'instant':'smooth'});await sleep(reduced?.matches?20:240);if(token!==renderToken)return;await window.QTBQubi?.moveNear?.(el,{duration:reduced?.matches?0:520});if(token!==renderToken)return;window.QTBQubi?.lookAt?.(el)}
function pageTitle(){return (document.querySelector('h1')?.innerText||document.querySelector('h1')?.textContent||document.title||'Trang này').replace(/\s+/g,' ').trim().split(/[—–]/)[0].trim()}
function close(){showingContinued=false;workflowActive=false;workflowMuted=true;renderToken++;clear();closeQuick();panel.hidden=true;document.body.classList.remove('qubi-guide-open');save('seen');if(opener&&opener!==launch)opener.focus?.({preventScroll:true});window.QTBQubi?.restoreUserPosition?.()}
function showIntro(){showingContinued=false;renderToken++;clear();closeQuick();step=-1;window.QTBQubi?.setGuideActive?.(false);panel.hidden=false;document.body.classList.add('qubi-guide-open');panel.querySelector('[data-count]').textContent='QUBI · '+pageTitle();panel.querySelector('h2').textContent=home?'Bạn muốn làm gì?':`Cách dùng ${pageTitle()}`;panel.querySelector('p').textContent='Mỗi lần làm một bước. Qubi sẽ chỉ đúng chỗ cần bấm; bạn có thể dừng bất cứ lúc nào.';setActions();const old=progress();if(old&&!old.done)buttonAction('Tiếp tục hướng dẫn',resumeTour);else buttonAction('Bắt đầu',startTour);buttonAction('Thêm lựa chọn',showGuideOptions);buttonAction('Để sau',close,'qubi-guide-muted');anchor()}
function showGuideOptions(){renderToken++;clear();panel.hidden=false;panel.querySelector('[data-count]').textContent='QUBI · LỰA CHỌN';panel.querySelector('h2').textContent='Bạn cần giúp phần nào?';panel.querySelector('p').textContent='Xem lại hướng dẫn hoặc để Qubi theo dõi các bước bạn đang làm.';setActions();buttonAction('Xem lại từ đầu',startTour);buttonAction('Giúp xử lý lỗi',showTroubleshooting);if(workflowSupported&&window.QTBQubiWorkflow)buttonAction('Hướng dẫn khi tôi làm',()=>{workflowMuted=false;workflowActive=true;showWorkflow()});buttonAction('Sang công cụ khác',showDestinations);buttonAction('Chế độ hướng dẫn',showModes);buttonAction('Quay lại',showIntro);anchor()}
function showTroubleshooting(){renderToken++;clear();panel.hidden=false;panel.querySelector('[data-count]').textContent='QUBI · XỬ LÝ LỖI';panel.querySelector('h2').textContent='Kiểm tra trước khi thử lại';setActions();
 const v=window.QTBQubiWorkflow?.view?.(workflowState);
 panel.querySelector('p').textContent=v?.attention?v.copy:'Chọn công việc bị lỗi để xem nguyên nhân. Nếu vừa mất mạng, kiểm tra xem công việc đã được nhận chưa trước khi gửi lại.';
 if(v?.attention&&v.target&&firstVisibleSelector(v.target))buttonAction('Đến chỗ cần kiểm tra',()=>pointWorkflow(v.target));
 if(v?.attention&&v.href)linkAction('Mở trang cần kiểm tra',v.href);else linkAction('Xem công việc','/history.html');
 buttonAction('Quay lại',showGuideOptions);anchor();}
function showDestinations(){showingContinued=false;clear();step=-1;panel.hidden=false;panel.querySelector('[data-count]').textContent='QUBI · ĐI CÙNG BẠN';panel.querySelector('h2').textContent='Bạn muốn tới đâu?';panel.querySelector('p').textContent='Chọn trang, Qubi sẽ mở hướng dẫn phù hợp tại đó.';setActions();for(const [href,label]of [['/index.html','Trang chủ'],['/vietsub.html','Vietsub'],['/video60.html','Creator'],['/music.html','Nhạc & tăng nét'],['/history.html','Công việc']]){if(href!==path)linkAction(label,href+'?qubiGuide=1')}buttonAction('Quay lại',showIntro);buttonAction('Đóng',close,'qubi-guide-muted');anchor()}
function renderStep(){const token=++renderToken;clear();if(step<0||step>=steps.length){close();return}target=steps[step].el;const missing=!target||(typeof document.contains==='function'&&!document.contains(target))||!visible(target);if(missing){steps=resolveSpecific();if(!steps.length){close();return}step=Math.min(step,steps.length-1);target=steps[step].el}const s=steps[step];remember();panel.querySelector('[data-count]').textContent=`BƯỚC ${step+1} / ${steps.length}`;panel.querySelector('h2').textContent=s.title;panel.querySelector('p').textContent=s.copy;setActions();buttonAction(step===steps.length-1?'Hoàn tất':'Tiếp',()=>{if(step===steps.length-1){remember(true);close()}else{step++;renderStep()}});if(step>0)buttonAction('Quay lại',()=>{step--;renderStep()});buttonAction('Để sau',close,'qubi-guide-muted');panel.hidden=true;document.body.classList.add('qubi-guide-open');moveQubiTo(target,token).then(()=>{if(token!==renderToken)return;panel.hidden=false;anchor();panel.querySelector('button')?.focus?.({preventScroll:true})})}
function startTour(){window.QTBQubi?.show?.();steps=resolveSpecific();step=0;if(!steps.length){close();return}window.QTBQubi?.setGuideActive?.(true);renderStep()}
launch.onclick=()=>{opener=$('[data-qubi] .qubi-character');showIntro()};
quick.querySelector?.('[data-qubi-quick="guide"]')?.addEventListener?.('click',()=>{opener=$('[data-qubi] .qubi-character')||launch;showIntro()});
quick.querySelector?.('[data-qubi-quick="continue"]')?.addEventListener?.('click',showContinuedJob);
quick.querySelector?.('[data-qubi-quick="mode"]')?.addEventListener?.('click',showModes);
quick.querySelector?.('[data-qubi-quick="hide"]')?.addEventListener?.('click',()=>{close();window.QTBQubi?.hide?.()});
window.addEventListener?.('qtb:qubi-tap',()=>{if(panel.hidden){quick.hidden?openQuick():closeQuick()}else close()});
document.addEventListener('pointerdown',e=>{if(quick.hidden)return;const q=$('[data-qubi]');if(!quick.contains?.(e.target)&&!q?.contains?.(e.target))closeQuick()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!quick.hidden)closeQuick();else if(!panel.hidden)close()}});
window.addEventListener?.('resize',()=>{anchor();anchorQuick()},{passive:true});window.visualViewport?.addEventListener?.('resize',()=>{anchor();anchorQuick()},{passive:true});window.visualViewport?.addEventListener?.('scroll',()=>{anchor();anchorQuick()},{passive:true});window.addEventListener?.('qtb:qubi-move',()=>{anchor();anchorQuick()});window.addEventListener?.('qtb:qubi-user-move',()=>{anchor();anchorQuick()});
function showContinuedJob(){showingContinued=true;renderToken++;clear();closeQuick();workflowActive=false;panel.hidden=false;document.body.classList.add('qubi-guide-open');panel.querySelector('[data-count]').textContent='QUBI · TIẾP TỤC';setActions();if(continuedJob){const v=window.QTBQubiWorkflow.view({kind:continuedJob.kind,jobKind:continuedJob.kind,stage:window.QTBJobNotices?.state(continuedJob.status)||continuedJob.status,jobId:continuedJob.jobId,error:continuedJob.error});panel.querySelector('h2').textContent=v.title;panel.querySelector('p').textContent='Trạng thái từ lần đọc máy chủ gần nhất. Mở Công việc để xem hoặc thao tác tiếp.';linkAction('Mở đúng công việc',v.href)}else{panel.querySelector('h2').textContent='Đang chờ xác nhận công việc';panel.querySelector('p').textContent='Qubi chỉ khôi phục sau khi đọc được công việc của tài khoản hiện tại. Nếu mất mạng hoặc chưa đăng nhập, mở Công việc để kiểm tra.';linkAction('Mở Công việc','/history.html')}buttonAction('Đóng',close,'qubi-guide-muted');anchor()}
window.addEventListener?.('qtb:qubi-account',e=>{continuedJob=null;if(showingContinued)close();continuity?.sync(e.detail?.userId,[])});
window.addEventListener?.('qtb:qubi-job-snapshot',e=>{const old=continuedJob;continuedJob=continuity?.sync(e.detail?.userId,e.detail?.rows||[])||null;if(showingContinued&&old?.status!==continuedJob?.status)showContinuedJob()});
window.addEventListener?.('offline',()=>{continuedJob=null;if(showingContinued)showContinuedJob()});
function showModes(){showingContinued=false;workflowActive=false;workflowMuted=true;renderToken++;clear();closeQuick();panel.hidden=false;document.body.classList.add('qubi-guide-open');panel.querySelector('[data-count]').textContent='QUBI · TÙY CHỌN';panel.querySelector('h2').textContent='Chế độ hướng dẫn';panel.querySelector('p').textContent='Đầy đủ: giới thiệu trang và theo quy trình. Khi cần: chỉ nhắc lỗi. Tắt: không tự hiện, vẫn mở thủ công được.';setActions();for(const [value,label]of [['full','Đầy đủ'],['needed','Chỉ khi cần'],['off','Tắt tự động']]){const b=buttonAction(label,()=>{guideMode=value;try{localStorage.setItem('qtb:qubi-mode:v1',value)}catch{}close();workflowMuted=false});b.setAttribute('aria-pressed',String(guideMode===value))}buttonAction('Đóng',close,'qubi-guide-muted');anchor()}
function pointWorkflow(selector){const el=selector?firstVisibleSelector(selector):null;if(!el)return;clear();target=el;const token=++renderToken;window.QTBQubi?.setGuideActive?.(true);moveQubiTo(el,token).then(()=>{if(token===renderToken)anchor()})}
function showWorkflow(){showingContinued=false;if(!window.QTBQubiWorkflow||!workflowSupported)return;renderToken++;clear();closeQuick();workflowActive=true;panel.hidden=false;document.body.classList.add('qubi-guide-open');const v=window.QTBQubiWorkflow.view(workflowState);panel.querySelector('[data-count]').textContent=v.stepLabel||'QUBI · THEO DÕI';panel.querySelector('h2').textContent=v.title;panel.querySelector('p').textContent=v.copy;setActions();if(v.target&&firstVisibleSelector(v.target))buttonAction('Chỉ chỗ cần bấm',()=>pointWorkflow(v.target));if(workflowState.stage==='settings')buttonAction('Tôi đã chọn xong',()=>receiveWorkflow({type:'settings'},true));if(workflowState.stage==='failed'&&workflowState.kind==='creator'&&firstVisibleSelector('#renderRetryBtn'))buttonAction('Chỉ nút Thử lại',()=>pointWorkflow('#renderRetryBtn'));if(!['source','settings','plan','review'].includes(workflowState.stage))linkAction(workflowState.stage==='done'?'Xem và tải video':'Xem công việc',v.href);buttonAction('Để sau',close,'qubi-guide-muted');anchor()}
function receiveWorkflow(event,manual=false){if(event.type==='job'&&event.jobId)continuity?.track(event.kind||workflowState.kind,event.jobId);if(!workflowSupported||!window.QTBQubiWorkflow)return;const old=workflowState;workflowState=window.QTBQubiWorkflow.reduce(old,event);if(workflowState===old)return;const changed=old.stage!==workflowState.stage||old.jobId!==workflowState.jobId||old.error!==workflowState.error;if(!changed&&!manual)return;if(event.type==='source'&&event.ready)workflowMuted=false;const v=window.QTBQubiWorkflow.view(workflowState);const input=document.activeElement?.matches?.('input,textarea,[contenteditable="true"]');if(manual||(!input&&!window.QTBQubi?.isHidden?.()&&!workflowMuted&&((workflowActive&&guideMode!=='off')||guideMode==='full'||(guideMode==='needed'&&v.attention))))showWorkflow()}
window.addEventListener?.('qtb:workflow',e=>receiveWorkflow(e.detail||{}));
window.addEventListener?.('qtb:job-state',e=>{if(page==='vietsub.html'&&e.detail?.source!=='notice')receiveWorkflow({type:'job',...(e.detail||{})})});
window.addEventListener?.('qtb:creator-render-update',e=>{if(page==='video60.html'){const j=e.detail?.job;if(j)receiveWorkflow({type:'job',kind:'creator',status:j.status,jobId:j.id,error:j.error})}});
window.addEventListener?.('storage',e=>{if(e.key==='qtb:qubi-mode:v1'&&['full','needed','off'].includes(e.newValue)){guideMode=e.newValue;close()}});
function invite(){if(guideMode!=='full')return;if(document.getElementById('introOverlay'))return;observer?.disconnect();const params=new URLSearchParams(location.search),forced=params.get('qubiGuide')==='1';if(!forced&&window.matchMedia?.('(max-width: 700px)').matches)return;if(forced&&window.history?.replaceState){params.delete('qubiGuide');window.history.replaceState(null,'',location.pathname+(params.size?'?'+params:'')+(location.hash||''))}if(window.QTBQubi?.isHidden?.()&&!forced)return;if(forced)window.QTBQubi?.show?.();const arrived=(()=>{try{const from=new URL(document.referrer);return from.origin===location.origin&&from.pathname!==path}catch{return false}})();if(!read()||forced||arrived){opener=$('[data-qubi] .qubi-character');showIntro()}}
window.addEventListener?.('qtb:qubi-visibility',e=>{if(e.detail?.hidden)close()});
// Keep the guide beside its target while the page scrolls. Coalesce scroll events.
let followFrame=0;
window.addEventListener?.('scroll',()=>{if(followFrame||panel.hidden||!target)return;const schedule=window.requestAnimationFrame||later;followFrame=schedule(()=>{followFrame=0;if(target&&!panel.hidden){window.QTBQubi?.moveNear?.(target,{duration:0});anchor()}})},{passive:true});
document.addEventListener('focusin',e=>{if(panel.hidden||panel.contains?.(e.target))return;const el=e.target;if(el?.matches?.('input,textarea,[contenteditable="true"]'))close()});

if(document.getElementById('introOverlay')){observer=new MutationObserver(invite);observer.observe(document.body,{childList:true,subtree:true})}else later(invite,0);
window.QTBQubiGuide={start:startTour,open:showIntro,close,openMenu:openQuick,closeMenu:closeQuick,destinations:showDestinations,modes:showModes,workflow:showWorkflow,receiveWorkflow,getMode:()=>guideMode,getWorkflow:()=>({...workflowState}),resume:resumeTour,steps:()=>resolveSpecific()};
})();
