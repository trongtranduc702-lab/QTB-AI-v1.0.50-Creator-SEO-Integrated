(() => {
  const $=id=>document.getElementById(id);
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const bytes=n=>{n=Number(n||0);if(n<1024)return n+' B';if(n<1048576)return(n/1024).toFixed(1)+' KB';return(n/1048576).toFixed(1)+' MB'};
  const token=()=>sessionStorage.getItem('qtb_admin_token')||'';
  async function api(url,opt={}){const r=await fetch(url,{...opt,headers:{Authorization:'Bearer '+token(),'Content-Type':'application/json',...(opt.headers||{})}});const d=await r.json();if(!r.ok)throw new Error(d.error||'Request failed');return d}
  let currentMaintenance=false;
  async function loadRecovery(){
    if(!$('opsRecoverySummary')) return;
    try{
      const d=await api('/api/admin/ops/recovery'); currentMaintenance=!!d.maintenance?.enabled;
      $('toggleMaintenanceBtn').textContent=currentMaintenance?' Tắt bảo trì':' Bật bảo trì';
      $('opsIntegrityBadge').textContent=d.integrity?.ok?'DB OK':'DB lỗi';
      $('opsIntegrityBadge').style.color=d.integrity?.ok?'#6ee7b7':'#fda4af';
      const alerts=(window.__QTB_LAST_HEALTH_ALERTS||[]);
      $('opsRecoverySummary').innerHTML=`<div class="ops-row ${d.integrity?.ok?'ok':'high'}"><div><strong>${d.integrity?.ok?' Database integrity OK':'● Database cần kiểm tra'}</strong><p>${d.integrity?.ok?`${bytes(d.integrity.bytes)} · SHA256 ${esc(String(d.integrity.sha256||'').slice(0,12))}…`:esc((d.integrity?.issues||[]).join('; '))}</p></div><div class="meta">${currentMaintenance?'Bảo trì đang bật':'Đang phục vụ'}</div></div>`;
      const rows=d.backups||[];
      $('opsBackupList').innerHTML=rows.length?rows.slice(0,8).map((b,i)=>`<div class="ops-row"><div><strong>${esc(b.reason||'backup')}</strong><p>${esc(new Date(b.createdAt).toLocaleString('vi-VN'))} · ${bytes(b.bytes)}</p></div><div class="meta">${i<5?`<button class="ops-resolve" data-restore-backup="${esc(b.name)}">Restore</button>`:''}</div></div>`).join(''):'<div class="empty-msg">Chưa có backup.</div>';
    }catch(e){$('opsRecoverySummary').innerHTML='<div class="empty-msg"> '+esc(e.message)+'</div>'}
  }
  document.addEventListener('click',async e=>{
    if(e.target.closest('#createBackupBtn')){const b=e.target.closest('#createBackupBtn');b.disabled=true;try{await api('/api/admin/ops/backups',{method:'POST',body:JSON.stringify({reason:'admin-manual'})});if(window.showToast)showToast(' Đã tạo backup');await loadRecovery()}catch(err){if(window.showToast)showToast(' '+err.message,true)}finally{b.disabled=false}}
    if(e.target.closest('#toggleMaintenanceBtn')){const next=!currentMaintenance;const msg=next?prompt('Thông báo bảo trì cho người dùng:','Hệ thống đang được cập nhật. Vui lòng quay lại sau ít phút.'):'';if(next&&msg===null)return;try{await api('/api/admin/ops/maintenance',{method:'POST',body:JSON.stringify({enabled:next,message:msg})});currentMaintenance=next;await loadRecovery()}catch(err){if(window.showToast)showToast(' '+err.message,true)}}
    const r=e.target.closest('[data-restore-backup]');if(r){const name=r.dataset.restoreBackup;if(!confirm(`Restore database từ ${name}?\n\nHệ thống sẽ tự tạo một safety backup trước khi ghi đè.`))return;const typed=prompt('Nhập RESTORE để xác nhận:');if(typed!=='RESTORE')return;try{await api('/api/admin/ops/backups/'+encodeURIComponent(name)+'/restore',{method:'POST',body:JSON.stringify({confirmation:'RESTORE'})});alert('Đã restore database. Nên restart server ngay.');await loadRecovery()}catch(err){alert('Restore thất bại: '+err.message)}}
  });
  document.addEventListener('DOMContentLoaded',()=>{$('refreshOpsBtn')?.addEventListener('click',loadRecovery)});
  window.QTBRecovery={loadRecovery};
})();
