(()=>{'use strict';
const routePath=location.pathname;
const FAVORITES_KEY='qtb.video60.templateFavorites.v2';
const RECENTS_KEY='qtb.video60.templateRecents.v2';
const SELECTED_KEY='qtb.video60.templateId';
const MY_TEMPLATES_KEY='qtb.video60.myTemplates.v1';
const TEMPLATE_LEARNING_KEY='qtb.video60.templatePreference.v1';
const readJson=(key,fallback)=>{try{const value=JSON.parse(localStorage.getItem(key)||'null');return value??fallback}catch{return fallback}};
const writeJson=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value))}catch{}};
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const slug=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');

function enhanceAccount(){
  const box=document.querySelector('.qtb-account');
  if(!box||box.querySelector('.qtb-account-avatar'))return;
  const img=document.createElement('img');img.className='qtb-account-avatar';img.alt='';img.src='/images/qtb-logo.svg?v=2.24.3';box.prepend(img);
  box.setAttribute('title','Tài khoản và trạng thái xử lý');
  fetch('/auth/me').then(r=>r.json()).then(d=>{if(d?.loggedIn&&d.user?.avatar)img.src=d.user.avatar;if(d?.loggedIn&&d.balance!=null)box.title=`Tài khoản · ${Number(d.balance).toLocaleString('vi-VN')} Coin`}).catch(()=>{});
}

async function creatorTemplates(){
  if(routePath!=='/video60.html')return;
  const anchor=document.querySelector('.motion-box')||document.querySelector('.v60-progress-strip');
  if(!anchor)return;

  const legacy=[
    ['Editorial Cream','Trang báo kem · chữ serif','/videos/templates/editorial-cream.mp4','/images/posters/upscale-v2.jpg','education','clean','medium'],
    ['Luxury Infographic','Nền đen · vàng lime · số liệu','/videos/templates/luxury-infographic.mp4','/images/posters/action-transfer-v4.jpg','finance','cinematic','medium'],
    ['Tin tức Headline','Tiêu đề lớn · dữ kiện nhanh','/videos/templates/news-headline.mp4','/images/posters/ai-talking-product.jpg','news','news','fast'],
    ['Review sản phẩm','B-roll · lợi ích · CTA','/videos/templates/product-review.mp4','/images/posters/review-product-v2.jpg','auto','ads','fast'],
    ['Drama kể chuyện','Hook · cao trào · cảm xúc','/videos/templates/drama-story.mp4','/images/posters/ai-lipsign-v2.jpg','drama','cinematic','medium'],
    ['Tài chính Data','Biểu đồ · KPI · con số','/videos/templates/finance-data.mp4','/images/posters/action-transfer-v4.jpg','finance','minimal','medium'],
    ['Bất động sản','Ảnh dự án · giá · tiện ích','/videos/templates/real-estate.mp4','/images/posters/upscale-v2.jpg','finance','cinematic','medium'],
    ['Giáo dục Slides','Giải thích từng bước','/videos/templates/education-slides.mp4','/images/posters/ai-sts.jpg','education','clean','medium'],
    ['Viral TikTok','Caption lớn · cắt nhanh','/videos/templates/viral-tiktok.mp4','/images/posters/lipsign-sale.jpg','auto','viral','fast'],
    ['Kinetic Type','Chữ chuyển động theo nhịp','/videos/templates/kinetic-type.mp4','/images/posters/aidance-v5.jpg','auto','viral','fast'],
    ['Top 10 Ranking','Đếm hạng · ảnh nổi bật','/videos/templates/top-ranking.mp4','/images/posters/review-product-v2.jpg','news','news','fast'],
    ['Timeline History','Mốc thời gian · tư liệu','/videos/templates/timeline-history.mp4','/images/posters/ai-sts.jpg','education','minimal','medium'],
    ['Podcast Audiogram','Waveform · phụ đề sạch','/videos/templates/podcast-audiogram.mp4','/images/posters/ai-talking-product.jpg','auto','clean','medium'],
    ['Travel Map','Bản đồ · địa điểm · hành trình','/videos/templates/travel-map.mp4','/images/posters/upscale-v2.jpg','auto','cinematic','medium'],
    ['Tech Launch','Sản phẩm · thông số · glow','/videos/templates/tech-launch.mp4','/images/posters/action-transfer-v4.jpg','auto','minimal','fast'],
    ['Quote Cinematic','Câu nói · cảnh chậm · cảm xúc','/videos/templates/quote-cinematic.mp4','/images/posters/aidance-v5.jpg','auto','cinematic','slow']
  ];
  let templates=legacy.map((t,i)=>({name:t[0],description:t[1],file:t[2],poster:t[3],topic:t[4],style:t[5],pace:t[6],id:`legacy/${slug(t[0])||i+1}`,sfxId:'',renderable:false,variant:'dark',category:'reference'}));

  const normalizeEntry=(entry,renderable)=>{
    const id=String(entry.id||'');
    let topic=entry.topic||'news';
    if(!entry.topic){if(id.includes('business'))topic='finance';else if(id.includes('tech'))topic='tech';else if(id.includes('travel'))topic='travel';else if(id.includes('education'))topic='education';else if(id.startsWith('creative/'))topic='auto'}
    const style=entry.style||(id.includes('dark')?'cinematic':id.includes('pixel')?'viral':id.startsWith('news/')?'news':'minimal');
    const pace=entry.pace||(id.includes('sfx')||id.includes('sports')?'fast':'medium');
    return {name:entry.name||id,description:entry.description||'',file:entry.file||'',poster:entry.poster||'',topic,style,pace,id,sfxId:'',renderable:renderable!==false,variant:entry.variant||'dark',category:entry.category||'other',hasSfx:Boolean(entry.hasSfx)};
  };

  try{
    const sources=[['/videos/tramai-templates/catalog.json',true],['/videos/reference-templates/catalog.json',false]];
    const responses=await Promise.all(sources.map(([url])=>fetch(url,{cache:'no-store'})));
    const catalogs=await Promise.all(responses.map((response,i)=>response.ok?response.json().then(rows=>(Array.isArray(rows)?rows:[]).map(row=>normalizeEntry(row,sources[i][1]))):[]));
    const catalog=catalogs.flat().filter(Boolean);
    if(catalog.length){
      const isSfx=e=>e.hasSfx||String(e.id||'').endsWith('-sfx');
      const sfxByBase=new Map(catalog.filter(isSfx).map(e=>[String(e.id).replace(/-sfx$/,''),e]));
      const currentTemplates=catalog.filter(e=>!isSfx(e)).map(e=>({...e,sfxId:sfxByBase.get(e.id)?.id||''}));
      const existingFiles=new Set(templates.map(e=>String(e.file||'').split('?')[0]));
      templates=[...templates,...currentTemplates.filter(e=>!existingFiles.has(String(e.file||'').split('?')[0]))];
    }
  }catch{}

  window.QTBCreatorTemplateCatalog={all:()=>templates.map(t=>({...t})),ready:()=>templates.filter(t=>t.renderable).length};
  window.dispatchEvent(new CustomEvent('qtb:template-catalog-ready',{detail:{count:templates.length,renderable:templates.filter(t=>t.renderable).length}}));
  const topicLabels={auto:'Đa dụng',news:'Tin tức',finance:'Tài chính',tech:'Công nghệ',travel:'Du lịch',education:'Giáo dục',drama:'Kể chuyện'};
  const styleLabels={clean:'Sạch',cinematic:'Điện ảnh',news:'News',viral:'Viral',minimal:'Tối giản',ads:'Quảng cáo'};
  const paceLabels={slow:'Chậm',medium:'Vừa',fast:'Nhanh',very_fast:'Rất nhanh'};
  const categoryOf=t=>String(t.id||'').startsWith('creative/')?'creative':String(t.id||'').startsWith('news/')?'news':'reference';
  const purposeLabel=t=>topicLabels[t.topic]||'Đa dụng';
  const readyCount=templates.filter(t=>t.renderable).length;
  const catalogUnavailable=readyCount===0;
  const favorites=new Set((readJson(FAVORITES_KEY,[])||[]).map(String));
  let recents=(readJson(RECENTS_KEY,[])||[]).map(String).filter(Boolean).slice(0,12);
  let selectedTemplate=null;
  let recommendedIds=new Set();
  let activeFilter='all';
  const searchText=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase().trim();
  let myTemplates=(readJson(MY_TEMPLATES_KEY,[])||[]).filter(x=>x&&x.id&&x.baseId).slice(0,20);
  let templateLearning=readJson(TEMPLATE_LEARNING_KEY,{templates:{},families:{},topics:{}})||{templates:{},families:{},topics:{}};
  let smartPicks=[];
  let smartRefreshTimer=0;

  const section=document.createElement('section');
  section.className='premium-template-section premium-template-center';
  section.innerHTML=`
    <div class="premium-section-head">
      <div><b>Template Center</b><span>Chọn mẫu nhanh, xem trước khi dùng. Video preview chỉ tải khi bạn yêu cầu để Creator nhẹ hơn trên mobile.</span></div>
      <div class="premium-template-actions"><span>${readyCount} TẠO ĐƯỢC · ${templates.length-readyCount} THAM KHẢO</span><label class="premium-sfx-toggle" title="Dùng phiên bản có hiệu ứng âm thanh"><input id="templateSfxToggle" type="checkbox"> Bật SFX</label></div>
    </div>
    <div class="premium-template-toolbar">
      <label class="premium-template-search"><span>⌕</span><input id="templateSearch" type="search" aria-label="Tìm template" placeholder="Tìm mẫu, có hoặc không dấu…" autocomplete="off"></label>
      <div class="premium-template-filters" aria-label="Lọc template">
        <button class="active" type="button" data-template-filter="all">Tất cả</button>
        <button type="button" data-template-filter="recommended">✨ Gợi ý</button>
        <button type="button" data-template-filter="ready">Dựng được</button>
        <button type="button" data-template-filter="creative">Sáng tạo</button>
        <button type="button" data-template-filter="news">Tin tức</button>
        <button type="button" data-template-filter="saved">★ Đã lưu</button>
        <button type="button" data-template-filter="recent">Gần đây</button>
      </div>
    </div>
    <div class="premium-template-smartbar">
      <button id="templateRecommendBtn" type="button">✨ Phân tích & gợi ý</button>
      <label>Chủ đề<select id="templateTopic"><option value="all">Tất cả chủ đề</option>${Object.entries(topicLabels).map(([id,label])=>`<option value="${id}">${esc(label)}</option>`).join('')}</select></label>
      <label>Tông<select id="templateTone"><option value="all">Tất cả</option><option value="dark">Tối</option><option value="light">Sáng</option></select></label>
      <label>Sắp xếp<select id="templateSort"><option value="default">Mặc định</option><option value="recommended">Phù hợp nhất</option><option value="recent">Dùng gần đây</option><option value="name">Tên A–Z</option></select></label>
    </div>
    <div class="premium-smart-pick" id="templateSmartPick">
      <div class="premium-smart-pick-head"><div><b>Smart Auto-Pick</b><span id="templateSmartSummary">Dán nội dung hoặc chọn chủ đề để Creator đề xuất 3 mẫu phù hợp nhất.</span></div><button id="templateApplyBest" type="button" disabled>⚡ Áp dụng mẫu tốt nhất</button></div>
      <div class="premium-smart-pick-results" id="templateSmartResults"></div>
    </div>
    <div class="premium-template-selection">
      <span class="premium-selection-dot"></span>
      <div class="premium-template-selection-copy"><b id="templateSelectionName">Chưa chọn template</b><small id="templateSelectionHint">Chọn một mẫu bên dưới để khóa bố cục cho video đầu ra.</small><em id="templateSelectionMeta"></em></div>
      <div class="premium-template-selection-actions"><button id="templateFavoriteSelected" type="button" disabled>☆ Lưu</button><button id="templateCustomizeSelected" type="button" disabled>✦ Tùy chỉnh</button><button id="templatePreviewSelected" type="button" disabled>▶ Xem mẫu</button></div>
    </div>
    <div class="premium-template-notice" aria-live="polite"></div>
    <div class="premium-template-grid">${templates.map((t,i)=>`
      <div class="premium-template-item"><button class="premium-template${t.renderable?'':' reference-only'}" data-template="${i}" data-template-id="${esc(t.id)}" data-template-category="${categoryOf(t)}" data-template-ready="${t.renderable?'true':'false'}" data-template-topic="${esc(t.topic)}" data-template-style="${esc(t.style)}" data-template-pace="${esc(t.pace)}" data-template-tone="${esc(t.variant)}" data-template-search="${esc(`${t.name} ${t.description} ${t.id} ${purposeLabel(t)} ${styleLabels[t.style]||t.style}`.toLocaleLowerCase('vi'))}" type="button" aria-disabled="${t.renderable?'false':'true'}" aria-pressed="false" title="${esc(`${t.name} · ${purposeLabel(t)} · ${t.variant==='light'?'Sáng':'Tối'}`)}">
        <video muted loop playsinline preload="none"${t.poster?` poster="${esc(t.poster)}"`:''}><source data-src="${esc(t.file)}" type="video/mp4"></video>
        <span class="premium-preview-chip">▶ XEM</span>
        <span class="premium-ready-chip ${t.renderable?'ready':'reference'}">${t.renderable?'TẠO ĐƯỢC':'THAM KHẢO'}</span>
        ${t.sfxId?'<span class="premium-sfx-chip">+ SFX</span>':''}
        <span class="premium-template-purpose">${esc(purposeLabel(t))}</span>
        <strong>${esc(t.name)}</strong><small>${esc(t.description)}</small>
      </button><button class="premium-template-browse" type="button" data-template-preview="${i}" aria-label="Xem thử ${esc(t.name)}">Xem thử mẫu</button></div>`).join('')}</div>
    <p id="templateResultCount" role="status" aria-live="polite"></p><div class="premium-template-empty">Chưa có mẫu phù hợp. Thử từ khóa khác hoặc <button id="templateClearFilters" type="button">Xóa bộ lọc</button>.</div>
    <dialog class="premium-template-preview-dialog" id="templatePreviewDialog">
      <div class="premium-template-preview-head"><div><b id="templatePreviewName">Xem template</b><span id="templatePreviewMeta"></span></div><button id="templatePreviewClose" type="button" aria-label="Đóng">✕</button></div>
      <video id="templatePreviewVideo" muted loop playsinline controls preload="none"></video>
      <p id="templatePreviewDescription"></p>
      <div class="premium-template-preview-actions"><button id="templatePreviewUse" type="button">Dùng template này</button><button id="templatePreviewClose2" type="button">Đóng</button></div>
    </dialog>
    <dialog class="premium-template-customizer-dialog" id="templateCustomizeDialog">
      <div class="premium-template-customizer-head"><div><b id="templateCustomizerName">Quick Customize</b><span id="templateCustomizerMeta">Chỉ hiện các tùy chọn mà renderer hỗ trợ thật.</span></div><button id="templateCustomizerClose" type="button" aria-label="Đóng">✕</button></div>
      <div class="premium-template-customizer-scroll">
        <section class="premium-customizer-block"><div class="premium-customizer-title"><b>Nội dung</b><span>Thay đổi live, không render full.</span></div><div class="premium-customizer-fields" id="templateCustomizerFields"></div></section>
        <section class="premium-customizer-block"><div class="premium-customizer-title"><b>Biến thể dựng thật</b><span>Chỉ dùng sibling template có renderer.</span></div><div class="premium-customizer-variants" id="templateCustomizerVariants"></div><label class="premium-customizer-switch"><input id="templateCustomizerSfx" type="checkbox"> Dùng phiên bản SFX nếu có</label></section>
        <section class="premium-customizer-block"><div class="premium-customizer-title"><b>Kích thước xuất</b><span id="templateCustomizerRatioNote"></span></div><div class="premium-customizer-ratios"><button type="button" data-custom-ratio="9:16" data-channel="TikTok">TikTok · 9:16</button><button type="button" data-custom-ratio="9:16" data-channel="Shorts">Shorts · 9:16</button><button type="button" data-custom-ratio="9:16" data-channel="Reels">Reels · 9:16</button><button type="button" data-custom-ratio="16:9" data-channel="YouTube">YouTube · 16:9</button></div></section>
        <section class="premium-customizer-block"><div class="premium-customizer-title"><b>Khóa của template</b><span>Không cho chỉnh nếu final renderer không hỗ trợ.</span></div><div class="premium-customizer-locks" id="templateCustomizerLocks"></div></section>
        <section class="premium-customizer-block"><div class="premium-customizer-title"><b>My Templates</b><span>Lưu bản tùy chỉnh trên thiết bị này, không sửa template gốc.</span></div><div class="premium-customizer-save"><input id="templateCustomName" maxlength="80" placeholder="Tên mẫu của tôi"><button id="templateCustomSave" type="button">＋ Lưu My Template</button><button id="templateCustomDuplicate" type="button">⧉ Nhân bản</button></div><div class="premium-customizer-my-list" id="templateCustomizerMyList"></div></section>
      </div>
      <div class="premium-template-customizer-actions"><button id="templateCustomizerMedia" type="button">🖼 Đổi media</button><button id="templateCustomizerPreview" type="button">▶ Bản test nhanh</button><button id="templateCustomizerApply" type="button">Áp dụng</button></div>
    </dialog>`;
  anchor.parentNode.insertBefore(section,anchor.nextSibling);

  const notice=section.querySelector('.premium-template-notice');
  if(catalogUnavailable){notice.textContent='Không tải được catalog template dựng thật. Các video bên dưới chỉ để tham khảo và đã bị khóa để tránh xuất sai mẫu.';notice.classList.add('show')}
  const sfxToggle=section.querySelector('#templateSfxToggle');
  const grid=section.querySelector('.premium-template-grid');
  const previewDialog=section.querySelector('#templatePreviewDialog');
  const previewVideo=section.querySelector('#templatePreviewVideo');
  const customizeDialog=section.querySelector('#templateCustomizeDialog');
  const selectedId=t=>sfxToggle?.checked&&t.sfxId?t.sfxId:t.id||'';

  const markRecent=id=>{recents=[id,...recents.filter(x=>x!==id)].slice(0,12);writeJson(RECENTS_KEY,recents)};
  const updateFavoriteButton=()=>{const btn=section.querySelector('#templateFavoriteSelected');if(!btn)return;const saved=selectedTemplate&&favorites.has(selectedTemplate.id);btn.disabled=!selectedTemplate;btn.classList.toggle('active',!!saved);btn.textContent=saved?'★ Đã lưu':'☆ Lưu';const customize=section.querySelector('#templateCustomizeSelected');if(customize)customize.disabled=!selectedTemplate||!selectedTemplate.renderable};
  const updateSelection=t=>{
    selectedTemplate=t||null;
    const box=section.querySelector('.premium-template-selection');
    const name=section.querySelector('#templateSelectionName');const hint=section.querySelector('#templateSelectionHint');const meta=section.querySelector('#templateSelectionMeta');const previewBtn=section.querySelector('#templatePreviewSelected');
    if(!t){box?.classList.remove('selected');name.textContent='Chưa chọn template';hint.textContent='Chọn một mẫu bên dưới để khóa bố cục cho video đầu ra.';meta.textContent='';previewBtn.disabled=true;updateFavoriteButton();return}
    box?.classList.add('selected');name.textContent=t.name;hint.textContent=`Đã khóa mẫu · ${t.description}${sfxToggle?.checked&&t.sfxId?' · có SFX':''}`;meta.textContent=`${purposeLabel(t)} · ${styleLabels[t.style]||t.style} · ${paceLabels[t.pace]||t.pace} · ${t.variant==='light'?'Tông sáng':'Tông tối'}`;previewBtn.disabled=false;updateFavoriteButton();
  };
  const saveSelected=t=>{
    const id=selectedId(t);document.body.dataset.selectedTemplateId=id;updateSelection(t);markRecent(t.id);
    try{localStorage.setItem(SELECTED_KEY,id)}catch{}
    window.dispatchEvent(new CustomEvent('qtb:template-selected',{detail:{id,name:t.name,previewFile:t.file,hasSfx:Boolean(sfxToggle?.checked&&t.sfxId)}}));
    return id;
  };

  const core=()=>window.QTBCreatorCore||null;
  const templateDataKey=id=>`qtb.video60.templateData.${id}`;
  const familyKey=id=>String(id||'').replace(/-sfx$/,'').replace(/-(light|dark)$/,'');
  const waitForContract=async(id,timeout=1800)=>{const started=Date.now();while(Date.now()-started<timeout){const c=core(),contract=c?.state?.templateContract;if(contract&&contract.id===id)return contract;await new Promise(resolve=>setTimeout(resolve,60))}return core()?.state?.templateContract||null};
  const readCustomizerData=()=>Object.fromEntries([...section.querySelectorAll('[data-custom-template-field]')].map(input=>[input.dataset.customTemplateField,input.value]));
  const persistCustomizerData=(contract,data)=>{try{localStorage.setItem(templateDataKey(contract.id),JSON.stringify(data))}catch{}const c=core();if(!c)return;c.state.templateData={...data};c.state.templateDataDirty=Object.fromEntries(Object.keys(data).map(key=>[key,true]));c.renderTemplateContract?.();c.updateTemplatePreview?.()};
  const applyCustomizerData=(announce=false)=>{const c=core(),contract=c?.state?.templateContract;if(!c||!contract)return false;const data={...(c.state.templateData||{}),...readCustomizerData()};persistCustomizerData(contract,data);if(announce){window.QTBCreatorUnified?.commit?.('template-quick-customize');notice.textContent='Đã áp dụng tùy chỉnh vào template. Preview được cập nhật mà không render full.';notice.classList.add('show')}return true};
  const renderMyTemplates=()=>{const box=section.querySelector('#templateCustomizerMyList');if(!box)return;box.innerHTML=myTemplates.length?myTemplates.map(item=>`<div class="premium-customizer-my-item"><div><b>${esc(item.name)}</b><span>${esc(item.baseId)} · ${item.useSfx?'SFX · ':''}${new Date(item.savedAt||Date.now()).toLocaleDateString('vi-VN')}</span></div><div><button type="button" data-my-use="${esc(item.id)}">Dùng</button><button type="button" data-my-delete="${esc(item.id)}">Xóa</button></div></div>`).join(''):'<div class="premium-customizer-empty">Chưa có My Template.</div>';box.querySelectorAll('[data-my-delete]').forEach(btn=>btn.onclick=()=>{myTemplates=myTemplates.filter(x=>x.id!==btn.dataset.myDelete);writeJson(MY_TEMPLATES_KEY,myTemplates);renderMyTemplates()});box.querySelectorAll('[data-my-use]').forEach(btn=>btn.onclick=()=>useMyTemplate(btn.dataset.myUse))};
  const updateCustomizerRatio=contract=>{const actual=String(contract?.aspectRatio||'9:16');const note=section.querySelector('#templateCustomizerRatioNote');if(note)note.textContent=`Renderer của mẫu: ${actual}`;section.querySelectorAll('[data-custom-ratio]').forEach(btn=>{const supported=btn.dataset.customRatio===actual;btn.disabled=!supported;btn.classList.toggle('active',supported);btn.title=supported?'Tỉ lệ được renderer hỗ trợ':`Mẫu này khóa ${actual}; ${btn.dataset.customRatio} chưa được renderer hỗ trợ`})};
  const renderCustomizer=()=>{const c=core(),contract=c?.state?.templateContract;if(!selectedTemplate||!contract){section.querySelector('#templateCustomizerFields').innerHTML='<div class="premium-customizer-empty">Đang tải contract của template…</div>';return}section.querySelector('#templateCustomizerName').textContent=`Tùy chỉnh · ${selectedTemplate.name}`;section.querySelector('#templateCustomizerMeta').textContent=`${contract.id} · V${contract.version} · ${contract.aspectRatio}`;const data=c.state.templateData||{};const fields=contract.globalFields||[];section.querySelector('#templateCustomizerFields').innerHTML=fields.length?fields.map(field=>`<label><span>${esc(field.label)} <em>${Number(field.maxLength)||120} ký tự</em></span><input data-custom-template-field="${esc(field.key)}" maxlength="${Number(field.maxLength)||120}" value="${esc(data[field.key]??field.defaultValue??'')}"></label>`).join(''):'<div class="premium-customizer-empty">Template này không có field nội dung editable.</div>';section.querySelectorAll('[data-custom-template-field]').forEach(input=>input.addEventListener('input',()=>applyCustomizerData(false)));const variants=templates.filter(t=>t.renderable&&familyKey(t.id)===familyKey(selectedTemplate.id));section.querySelector('#templateCustomizerVariants').innerHTML=variants.length>1?variants.map(t=>`<button type="button" data-custom-variant="${esc(t.id)}" class="${t.id===selectedTemplate.id?'active':''}">${esc(t.name)}</button>`).join(''):'<div class="premium-customizer-empty">Mẫu này chưa có sibling sáng/tối khác. Giữ nguyên phong cách gốc.</div>';section.querySelectorAll('[data-custom-variant]').forEach(btn=>btn.onclick=()=>switchCustomizerVariant(btn.dataset.customVariant));const sfx=section.querySelector('#templateCustomizerSfx');sfx.disabled=!selectedTemplate.sfxId;sfx.checked=Boolean(sfxToggle?.checked&&selectedTemplate.sfxId);sfx.parentElement.classList.toggle('disabled',sfx.disabled);sfx.onchange=async()=>{applyCustomizerData(false);const carry=readCustomizerData();if(sfxToggle){sfxToggle.checked=sfx.checked;sfxToggle.dispatchEvent(new Event('change',{bubbles:true}))}const contractId=selectedId(selectedTemplate);const next=await waitForContract(contractId);if(next){const allowed=new Set((next.globalFields||[]).map(f=>f.key));const merged={...(core()?.state?.templateData||{})};Object.entries(carry).forEach(([k,v])=>{if(allowed.has(k))merged[k]=v});persistCustomizerData(next,merged)}renderCustomizer()};section.querySelector('#templateCustomizerLocks').innerHTML=(contract.lockedFeatures||[]).map(item=>`<span>🔒 ${esc(item)}</span>`).join('')||'<span>Không có khóa bổ sung.</span>';updateCustomizerRatio(contract);const name=section.querySelector('#templateCustomName');if(name&&!name.value)name.value=`${selectedTemplate.name} · My`;renderMyTemplates()};
  const switchCustomizerVariant=async id=>{const target=templates.find(t=>t.id===id&&t.renderable);if(!target||target===selectedTemplate)return;applyCustomizerData(false);const carry=readCustomizerData();if(sfxToggle)sfxToggle.checked=false;cardFor(target)?.click();const next=await waitForContract(target.id);if(next){const allowed=new Set((next.globalFields||[]).map(f=>f.key));const merged={...(core()?.state?.templateData||{})};Object.entries(carry).forEach(([k,v])=>{if(allowed.has(k))merged[k]=v});persistCustomizerData(next,merged)}renderCustomizer()};
  const saveMyTemplate=duplicate=>{const c=core(),contract=c?.state?.templateContract;if(!selectedTemplate||!c||!contract)return;applyCustomizerData(false);const input=section.querySelector('#templateCustomName');const fallback=duplicate?`Bản sao ${selectedTemplate.name}`:`${selectedTemplate.name} · My`;const name=String(input?.value||fallback).trim().slice(0,80)||fallback;const item={id:`my-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,name:duplicate?`Bản sao ${name}`:name,baseId:selectedTemplate.id,useSfx:Boolean(sfxToggle?.checked&&selectedTemplate.sfxId),templateData:{...(c.state.templateData||{})},ratio:contract.aspectRatio||'9:16',savedAt:Date.now()};myTemplates=[item,...myTemplates].slice(0,20);writeJson(MY_TEMPLATES_KEY,myTemplates);renderMyTemplates();notice.textContent=`Đã lưu “${item.name}” vào My Templates trên thiết bị này.`;notice.classList.add('show')};
  const useMyTemplate=async myId=>{const item=myTemplates.find(x=>x.id===myId);if(!item)return;const target=templates.find(t=>t.id===item.baseId&&t.renderable);if(!target){notice.textContent='Template gốc của My Template không còn khả dụng.';notice.classList.add('show');return}if(sfxToggle)sfxToggle.checked=Boolean(item.useSfx&&target.sfxId);cardFor(target)?.click();const next=await waitForContract(item.useSfx&&target.sfxId?target.sfxId:target.id);if(next){const allowed=new Set((next.globalFields||[]).map(f=>f.key));const merged={...(core()?.state?.templateData||{})};Object.entries(item.templateData||{}).forEach(([k,v])=>{if(allowed.has(k))merged[k]=v});persistCustomizerData(next,merged)}renderCustomizer();notice.textContent=`Đang dùng My Template “${item.name}”.`;notice.classList.add('show')};
  const openCustomizer=async()=>{if(!selectedTemplate||!selectedTemplate.renderable)return;const contractId=selectedId(selectedTemplate);await waitForContract(contractId);renderCustomizer();if(typeof customizeDialog?.showModal==='function')customizeDialog.showModal();else customizeDialog?.setAttribute('open','')};
  const closeCustomizer=()=>{if(customizeDialog?.open)customizeDialog.close();else customizeDialog?.removeAttribute('open')};
  const currentPrefs=()=>({text:document.getElementById('article')?.value||'',topic:document.getElementById('topic')?.value||'auto',style:document.getElementById('visualStyle')?.value||'',pace:document.getElementById('pace')?.value||''});
  const smartEngine=()=>window.QTBTemplateSmartEngine||null;
  const fallbackScore=(t,prefs=currentPrefs())=>{let score=t.renderable?2:-20;if(prefs.topic&&prefs.topic!=='auto'&&t.topic===prefs.topic)score+=7;if(prefs.style&&t.style===prefs.style)score+=4;if(prefs.pace&&t.pace===prefs.pace)score+=3;if(favorites.has(t.id))score+=1.5;if(recents.includes(t.id))score+=Math.max(0,1-recents.indexOf(t.id)*.08);return score};
  const scoreTemplate=(t,prefs=currentPrefs())=>smartEngine()?.scoreTemplate?.(t,{profile:smartEngine().inferProfile(prefs)},templateLearning,favorites,recents,section.querySelector('#templateTone')?.value||'all')?.score??fallbackScore(t,prefs);
  const renderSmartPicks=()=>{
    const box=section.querySelector('#templateSmartResults'),summary=section.querySelector('#templateSmartSummary'),apply=section.querySelector('#templateApplyBest');if(!box)return;
    if(!smartPicks.length){box.innerHTML='<div class="premium-smart-empty">Chưa đủ tín hiệu để xếp hạng. Creator vẫn dùng Chủ đề + Visual Style + Nhịp dựng hiện tại.</div>';if(apply)apply.disabled=true;return}
    const profile=smartEngine()?.inferProfile?.(currentPrefs());const domain=profile?.topDomain;const domainLabel=smartEngine()?.reasonLabel?.[domain]||'';
    if(summary)summary.textContent=domainLabel?`Đã nhận ra trọng tâm: ${domainLabel}. Xếp hạng chạy local, không gọi API.`:'Xếp hạng từ nội dung + phong cách + nhịp + thói quen chọn mẫu. Chạy local, không gọi API.';
    box.innerHTML=smartPicks.map(row=>`<button type="button" class="premium-smart-result ${row.rank===1?'best':''}" data-smart-template="${esc(row.template.id)}"><span class="premium-smart-rank">#${row.rank}</span><span class="premium-smart-copy"><b>${esc(row.template.name)}</b><small>${esc((row.reasons||[]).join(' · ')||'Phù hợp với thiết lập hiện tại')}</small></span><em>${Number(row.confidence)||0}%</em></button>`).join('');
    box.querySelectorAll('[data-smart-template]').forEach(btn=>btn.onclick=()=>{const target=templates.find(t=>t.id===btn.dataset.smartTemplate&&t.renderable);if(target)cardFor(target)?.click()});
    if(apply)apply.disabled=!smartPicks[0]?.template;
  };
  const recomputeRecommendations=()=>{
    const engine=smartEngine(),tone=section.querySelector('#templateTone')?.value||'all';
    smartPicks=engine?.rankTemplates?.(templates,currentPrefs(),{learning:templateLearning,favorites,recents,tone})||[];
    const broad=templates.filter(t=>t.renderable).sort((a,b)=>scoreTemplate(b)-scoreTemplate(a)).slice(0,8).map(t=>t.id);
    recommendedIds=new Set([...smartPicks.map(x=>x.template.id),...broad].slice(0,8));
    section.querySelectorAll('.premium-template').forEach(card=>card.classList.toggle('recommended',recommendedIds.has(card.dataset.templateId)));renderSmartPicks();
  };
  const learnSelection=t=>{const engine=smartEngine();if(!engine?.learn||!t)return;templateLearning=engine.learn(templateLearning,t,1);writeJson(TEMPLATE_LEARNING_KEY,templateLearning)};
  const queueSmartRefresh=()=>{clearTimeout(smartRefreshTimer);smartRefreshTimer=setTimeout(()=>{recomputeRecommendations();if((section.querySelector('#templateSort')?.value||'')==='recommended')applyTemplateFilter()},420)};
  recomputeRecommendations();

  const cardFor=t=>section.querySelector(`[data-template-id="${CSS.escape(t.id)}"]`);
  const sortCards=()=>{
    const sort=section.querySelector('#templateSort')?.value||'default';
    const rows=[...section.querySelectorAll('.premium-template')];
    rows.sort((a,b)=>{const ta=templates[+a.dataset.template],tb=templates[+b.dataset.template];if(sort==='name')return ta.name.localeCompare(tb.name,'vi');if(sort==='recent')return (recents.indexOf(ta.id)<0?99:recents.indexOf(ta.id))-(recents.indexOf(tb.id)<0?99:recents.indexOf(tb.id));if(sort==='recommended')return scoreTemplate(tb)-scoreTemplate(ta);return Number(a.dataset.template)-Number(b.dataset.template)}).forEach(card=>grid.appendChild(card.closest('.premium-template-item')||card));
  };
  const applyTemplateFilter=()=>{
    const query=searchText(section.querySelector('#templateSearch')?.value);
    const topic=section.querySelector('#templateTopic')?.value||'all';
    const tone=section.querySelector('#templateTone')?.value||'all';let visible=0;
    section.querySelectorAll('.premium-template').forEach(card=>{
      const id=card.dataset.templateId;const category=card.dataset.templateCategory;
      const filterMatch=activeFilter==='all'||activeFilter==='ready'&&card.dataset.templateReady==='true'||activeFilter==='recommended'&&recommendedIds.has(id)||activeFilter==='saved'&&favorites.has(id)||activeFilter==='recent'&&recents.includes(id)||category===activeFilter;
      const searchMatch=!query||query.split(/\s+/).every(term=>searchText(card.dataset.templateSearch).includes(term));const toneMatch=tone==='all'||card.dataset.templateTone===tone;const show=filterMatch&&searchMatch&&toneMatch&&(topic==='all'||card.dataset.templateTopic===topic);
      card.classList.toggle('filtered-out',!show);const item=card.closest('.premium-template-item');if(item)item.hidden=!show;if(show)visible++;
    });
    section.querySelector('.premium-template-empty')?.classList.toggle('show',visible===0);section.querySelector('#templateResultCount').textContent=`${visible} / ${templates.length} mẫu`;section.querySelectorAll('[data-template-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.templateFilter===activeFilter)));sortCards();
  };
  section.querySelector('#templateSearch')?.addEventListener('input',applyTemplateFilter);
  section.querySelector('#templateTopic')?.addEventListener('change',applyTemplateFilter);
  section.querySelector('#templateClearFilters')?.addEventListener('click',()=>{activeFilter='all';section.querySelector('#templateSearch').value='';section.querySelector('#templateTopic').value='all';section.querySelector('#templateTone').value='all';section.querySelectorAll('[data-template-filter]').forEach(x=>x.classList.toggle('active',x.dataset.templateFilter==='all'));applyTemplateFilter();section.querySelector('#templateSearch').focus()});
  section.querySelector('#templateTone')?.addEventListener('change',applyTemplateFilter);
  section.querySelector('#templateSort')?.addEventListener('change',applyTemplateFilter);
  section.querySelectorAll('[data-template-filter]').forEach(button=>button.addEventListener('click',()=>{activeFilter=button.dataset.templateFilter;section.querySelectorAll('[data-template-filter]').forEach(x=>x.classList.toggle('active',x===button));applyTemplateFilter()}));
  section.querySelector('#templateRecommendBtn')?.addEventListener('click',()=>{recomputeRecommendations();activeFilter='recommended';section.querySelectorAll('[data-template-filter]').forEach(x=>x.classList.toggle('active',x.dataset.templateFilter==='recommended'));section.querySelector('#templateSort').value='recommended';applyTemplateFilter();const best=smartPicks[0]?.template?.name;notice.textContent=best?`Smart Auto-Pick đã phân tích nội dung. Mẫu phù hợp nhất hiện tại: ${best}.`:'Đã cập nhật gợi ý từ Chủ đề + Visual Style + Nhịp dựng.';notice.classList.add('show')});
  section.querySelector('#templateApplyBest')?.addEventListener('click',()=>{const target=smartPicks[0]?.template;if(!target)return;cardFor(target)?.click();notice.textContent=`Đã áp dụng mẫu đề xuất #1: ${target.name}.`;notice.classList.add('show')});
  ['article','topic','visualStyle','pace'].forEach(id=>{const el=document.getElementById(id);if(!el)return;el.addEventListener(id==='article'?'input':'change',queueSmartRefresh)});

  const loadVideoSource=video=>{const source=video?.querySelector('source[data-src]');if(!video||!source)return;if(!source.src){source.src=source.dataset.src;video.load()}};
  const hoverCapable=matchMedia('(hover:hover) and (pointer:fine)').matches;
  section.querySelectorAll('.premium-template').forEach(btn=>{
    const video=btn.querySelector('video');let playToken=0;
    const playPreview=()=>{if(!hoverCapable)return;const token=++playToken;section.querySelectorAll('.premium-template video').forEach(other=>{if(other!==video)other.pause()});loadVideoSource(video);const start=()=>{if(token!==playToken)return;video.play().catch(()=>{})};if(video.readyState>=3)start();else video.addEventListener('canplay',start,{once:true})};
    const stopPreview=()=>{playToken++;video.pause();try{video.currentTime=0}catch{}};
    if(hoverCapable){btn.addEventListener('mouseenter',playPreview);btn.addEventListener('mouseleave',stopPreview);btn.addEventListener('focus',playPreview);btn.addEventListener('blur',stopPreview)}
    btn.addEventListener('click',()=>{
      const t=templates[+btn.dataset.template];
      if(!t.renderable){notice.textContent='Mẫu này hiện chỉ có video tham khảo, chưa có mã dựng nên chưa thể chọn. Bạn hãy chọn mẫu có nhãn TẠO ĐƯỢC.';notice.classList.add('show');return}
      notice.classList.remove('show');section.querySelectorAll('.premium-template').forEach(x=>{const on=x===btn;x.classList.toggle('selected',on);x.setAttribute('aria-pressed',on?'true':'false')});saveSelected(t);learnSelection(t);
      const set=(id,val)=>{const el=document.getElementById(id);if(el){el.value=val;el.dispatchEvent(new Event('change',{bubbles:true}))}};
      set('topic',t.topic);set('visualStyle',t.style);set('pace',sfxToggle?.checked&&t.sfxId?'fast':t.pace);set('captionStyle',(sfxToggle?.checked&&t.sfxId?'fast':t.pace)==='fast'?'tiktok':'clean');set('ratio','9:16');
      recomputeRecommendations();applyTemplateFilter();
    });
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)section.querySelectorAll('.premium-template video').forEach(v=>v.pause())});

  section.querySelector('#templateFavoriteSelected')?.addEventListener('click',()=>{if(!selectedTemplate)return;if(favorites.has(selectedTemplate.id))favorites.delete(selectedTemplate.id);else favorites.add(selectedTemplate.id);writeJson(FAVORITES_KEY,[...favorites]);updateFavoriteButton();applyTemplateFilter()});
  section.querySelector('#templateCustomizeSelected')?.addEventListener('click',openCustomizer);section.querySelector('#templateCustomizerClose')?.addEventListener('click',closeCustomizer);customizeDialog?.addEventListener('cancel',e=>{e.preventDefault();closeCustomizer()});section.querySelector('#templateCustomizerApply')?.addEventListener('click',()=>{if(applyCustomizerData(true))closeCustomizer()});section.querySelector('#templateCustomSave')?.addEventListener('click',()=>saveMyTemplate(false));section.querySelector('#templateCustomDuplicate')?.addEventListener('click',()=>saveMyTemplate(true));section.querySelector('#templateCustomizerMedia')?.addEventListener('click',()=>document.getElementById('mediaInput')?.click());section.querySelector('#templateCustomizerPreview')?.addEventListener('click',()=>{applyCustomizerData(false);closeCustomizer();document.getElementById('quickTemplateBtn')?.click()});section.querySelectorAll('[data-custom-ratio]').forEach(btn=>btn.addEventListener('click',()=>{if(btn.disabled)return;const ratio=document.getElementById('ratio');if(ratio){ratio.value=btn.dataset.customRatio;ratio.dispatchEvent(new Event('change',{bubbles:true}))}}));
  let previewTemplate=null;
  const openPreview=(candidate=selectedTemplate)=>{if(!candidate)return;previewTemplate=candidate;section.querySelector('#templatePreviewName').textContent=candidate.name;section.querySelector('#templatePreviewMeta').textContent=`${purposeLabel(candidate)} · ${candidate.variant==='light'?'Sáng':'Tối'} · Video mẫu minh họa`;section.querySelector('#templatePreviewDescription').textContent=candidate.description;const use=section.querySelector('#templatePreviewUse');use.disabled=!candidate.renderable;use.textContent=candidate.renderable?'Dùng template này':'Mẫu tham khảo — chưa hỗ trợ dựng';previewVideo.poster=candidate.poster||'';previewVideo.src=candidate.file;if(!previewDialog.open)previewDialog.showModal();previewVideo.play().catch(()=>{})};
  section.querySelectorAll('[data-template-preview]').forEach(btn=>btn.addEventListener('click',()=>openPreview(templates[+btn.dataset.templatePreview])));
  previewVideo.addEventListener('error',()=>{section.querySelector('#templatePreviewDescription').textContent='Chưa tải được video mẫu. Đóng và mở lại để thử; mẫu đã chọn vẫn được giữ nguyên.'});
  const closePreview=()=>{previewVideo.pause();previewVideo.removeAttribute('src');previewVideo.load();if(previewDialog.open)previewDialog.close()};
  section.querySelector('#templatePreviewSelected')?.addEventListener('click',()=>openPreview());section.querySelector('#templatePreviewClose')?.addEventListener('click',closePreview);section.querySelector('#templatePreviewClose2')?.addEventListener('click',closePreview);previewDialog?.addEventListener('cancel',e=>{e.preventDefault();closePreview()});section.querySelector('#templatePreviewUse')?.addEventListener('click',()=>{if(previewTemplate?.renderable){cardFor(previewTemplate)?.click();closePreview()}});
  sfxToggle?.addEventListener('change',()=>{if(selectedTemplate)saveSelected(selectedTemplate)});

  // v10.40: public bridge for Creator One-Click Auto Build. This reuses the
  // exact Template Center ranking/selection path instead of duplicating template logic.
  window.QTBCreatorTemplateCenter={
    restoreSelection(id){const t=templates.find(t=>t.id===id||t.sfxId===id)||null;if(sfxToggle)sfxToggle.checked=!!(t&&t.sfxId===id);updateSelection(t);section.querySelectorAll('.premium-template').forEach(card=>{const on=!!t&&templates[Number(card.dataset.template)]===t;card.classList.toggle('selected',on);card.setAttribute('aria-pressed',String(on))});},
    clearSelection(){
      updateSelection(null);delete document.body.dataset.selectedTemplateId;
      try{localStorage.removeItem(SELECTED_KEY)}catch(_){}
      section.querySelectorAll('.premium-template.selected').forEach(card=>{card.classList.remove('selected');card.setAttribute('aria-pressed','false')});
      section.querySelector('#templateCustomizer')?.classList.remove('show');
      window.dispatchEvent(new CustomEvent('qtb:template-selected',{detail:{id:''}}));
    },
    recommend(){recomputeRecommendations();return smartPicks.map(row=>({id:row.template?.id||'',name:row.template?.name||'',confidence:Number(row.confidence)||0,reasons:[...(row.reasons||[])]}))},
    applyBest(){recomputeRecommendations();const target=smartPicks[0]?.template;if(!target)return null;cardFor(target)?.click();return {id:selectedId(target),baseId:target.id,name:target.name,confidence:Number(smartPicks[0]?.confidence)||0}},
    selected(){return selectedTemplate?{id:selectedId(selectedTemplate),baseId:selectedTemplate.id,name:selectedTemplate.name,renderable:!!selectedTemplate.renderable}:null},
    ready(){return templates.filter(t=>t.renderable).length}
  };
  window.dispatchEvent(new CustomEvent('qtb:template-center-ready',{detail:{renderable:templates.filter(t=>t.renderable).length}}));

  let savedId='';try{savedId=localStorage.getItem(SELECTED_KEY)||''}catch{}
  if(savedId){const savedIndex=templates.findIndex(t=>t.id===savedId||t.sfxId===savedId);if(savedIndex>=0&&templates[savedIndex].renderable){if(templates[savedIndex].sfxId===savedId&&sfxToggle)sfxToggle.checked=true;const savedButton=section.querySelector(`[data-template="${savedIndex}"]`);savedButton?.classList.add('selected');savedButton?.setAttribute('aria-pressed','true');saveSelected(templates[savedIndex])}}
  applyTemplateFilter();

  const pipe=document.createElement('div');pipe.className='premium-pipeline';pipe.innerHTML=['Kịch bản','Storyboard','Giọng đọc','Dựng cảnh','Xuất MP4'].map((x,i)=>`<div class="premium-pipe${i===0?' active':''}" data-pipe="${i}"><b>0${i+1}</b>${x}</div>`).join('');section.insertAdjacentElement('afterend',pipe);
  const step=n=>pipe.querySelectorAll('.premium-pipe').forEach((x,i)=>{x.classList.toggle('done',i<n);x.classList.toggle('active',i===n)});document.getElementById('planBtn')?.addEventListener('click',()=>step(1));document.getElementById('motionPlanBtn')?.addEventListener('click',()=>step(1));document.getElementById('renderBtn')?.addEventListener('click',()=>step(3));document.getElementById('motionRenderBtn')?.addEventListener('click',()=>step(3));
  const scenes=document.getElementById('sceneList');if(scenes)new MutationObserver(()=>scenes.querySelectorAll('.v60-scene').forEach((card,i)=>{if(card.querySelector('.premium-scene-thumb'))return;const thumb=document.createElement('div');thumb.className='premium-scene-thumb';const media=document.querySelectorAll('#mediaGrid img,#mediaGrid video')[i];if(media&&media.tagName==='IMG')thumb.innerHTML=`<img src="${esc(media.src)}" alt="Cảnh ${i+1}">`;else thumb.textContent=`Xem trước cảnh ${i+1}`;card.prepend(thumb);const tools=document.createElement('div');tools.className='premium-scene-tools';tools.innerHTML='<button type="button">Đổi ảnh</button><button type="button">Tạo lại cảnh</button>';tools.children[0].onclick=()=>document.getElementById('mediaInput')?.click();tools.children[1].onclick=()=>document.getElementById('planBtn')?.click();card.append(tools)})).observe(scenes,{childList:true,subtree:true});
}

document.addEventListener('DOMContentLoaded',()=>{enhanceAccount();creatorTemplates()});
})();
