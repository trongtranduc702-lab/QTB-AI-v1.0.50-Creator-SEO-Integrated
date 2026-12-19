(() => {
  'use strict';
  if (!document.getElementById('backgroundModes') || window.QTBBackgroundEditor) return;

const $ = (id) => document.getElementById(id);
const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || 0));
const ASPECTS = {
  '9:16': { width: 1080, height: 1920, label: 'Khung 9:16' },
  '1:1': { width: 1080, height: 1080, label: 'Khung 1:1' },
  '4:5': { width: 1080, height: 1350, label: 'Khung 4:5' },
  '16:9': { width: 1920, height: 1080, label: 'Khung 16:9' }
};

let mode = 'blur';
let aspect = '9:16';
let layoutMode = 'fit';
let objectUrl = '';
let backgroundImageUrl = '';
let backgroundImageFile = null;
let exportTimer = null;
let dragState = null;
let thumbnailToken = 0;
let sourceState = { file: null, url: '', name: '', meta: '', parts: 1 };
const position = { x: 50, y: 50 };

function currentVideo() {
  try { return JSON.parse(localStorage.getItem('qtb_current_video_v1') || 'null'); }
  catch (_) { return null; }
}
function formatTime(seconds) {
  const value = Math.max(0, Number(seconds) || 0);
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const secs = Math.floor(value % 60);
  return hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
function setStatus(state, text) {
  $('stateBadge').dataset.state = state;
  $('stateBadge').textContent = text;
}
function setProgress(value) {
  $('exportProgressBar').style.width = `${clamp(value, 0, 100)}%`;
}
function syncSource(src) {
  ['stageBg', 'stageFg'].forEach((id) => {
    const video = $(id);
    video.pause();
    if (!src) {
      video.removeAttribute('src');
      video.load();
      return;
    }
    video.src = src;
    video.load();
  });
}
function sourceDurationText() {
  const duration = $('stageFg').duration;
  return Number.isFinite(duration) ? formatTime(duration) : '00:00';
}
function setSource(src, name, meta, details = {}) {
  sourceState = {
    file: details.file || null,
    url: details.url || '',
    name: name || 'Video nguồn',
    meta: meta || '',
    parts: clamp(details.parts || 1, 1, 300)
  };
  if (src) {
    position.x = 50;
    position.y = 50;
    setLayoutZoom(true);
  }
  syncSource(src);
  $('sourceName').textContent = sourceState.name;
  $('sourceMeta').textContent = sourceState.meta || 'Sẵn sàng chỉnh sửa';
  $('sourceThumb').classList.toggle('ready', !!src);
  $('sourceThumb').innerHTML = src ? '<span>▶</span>' : '<span>VIDEO</span>';
  $('outputStage').classList.toggle('empty', !src);
  $('stageEmpty').hidden = !!src;
  $('subjectGuide').hidden = !src;
  ['removeSource', 'deleteEditor', 'exportVideo', 'applyAll'].forEach((id) => { $(id).disabled = !src; });
  $('downloadResult').hidden = true;
  $('saveStatus').textContent = '';
  setProgress(0);
  setStatus(src ? 'ready' : 'idle', src ? 'Sẵn sàng chỉnh sửa' : 'Đang chờ video');
  renderFrameStrip([]);
  if (src) {
    const foreground = $('stageFg');
    foreground.onloadedmetadata = onLoadedMetadata;
    if (foreground.readyState >= 1) onLoadedMetadata();
  } else {
    $('stageFg').onloadedmetadata = null;
    $('durationText').textContent = '00:00';
    $('currentTime').textContent = '00:00';
    $('timeline').value = '0';
  }
  requestAnimationFrame(updatePreview);
}
function clearSource() {
  thumbnailToken += 1;
  if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = ''; }
  $('sourceFile').value = '';
  sourceState = { file: null, url: '', name: '', meta: '', parts: 1 };
  setSource('', 'Chưa chọn video', 'Chọn video từ máy tính/điện thoại hoặc dùng video vừa tải.');
}
function onLoadedMetadata() {
  const video = $('stageFg');
  $('durationText').textContent = sourceDurationText();
  const resolution = video.videoWidth && video.videoHeight ? `${video.videoWidth}×${video.videoHeight}` : '';
  $('sourceMeta').textContent = [formatTime(video.duration), resolution, sourceState.file ? 'Video trên thiết bị' : 'Video vừa tải'].filter(Boolean).join(' · ');
  video.currentTime = 0;
  $('stageBg').currentTime = 0;
  setAspect(aspect, { keepFrame: true });
  updatePreview();
  buildFrameStrip(video.src, video.duration);
}

$('sourceFile').addEventListener('change', (event) => {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = URL.createObjectURL(file);
  setSource(objectUrl, file.name, `${(file.size / 1048576).toFixed(1)} MB · Video trên thiết bị`, { file });
});
$('useCurrent').addEventListener('click', () => {
  const current = currentVideo();
  if (!current?.url) {
    setStatus('error', 'Chưa có video vừa tải');
    $('saveStatus').textContent = 'Hãy tải video ở trang Tải video hoặc chọn file từ thiết bị.';
    return;
  }
  setSource(current.url, current.name || 'Video vừa tải', current.source || 'QTB.AI', {
    url: current.url,
    parts: Number(current.splitParts || current.parts || 1)
  });
});
function confirmRemove() {
  if (!sourceState.file && !sourceState.url) return;
  if (!confirm('Xóa video này khỏi trình chỉnh sửa? File gốc trên máy hoặc trong lịch sử tải sẽ không bị xóa.')) return;
  clearSource();
}
$('removeSource').addEventListener('click', confirmRemove);
$('deleteEditor').addEventListener('click', confirmRemove);

function selectedAspect() { return ASPECTS[aspect] || ASPECTS['9:16']; }
function applyStageGeometry() {
  const stage = $('outputStage');
  const shell = stage.parentElement;
  const config = selectedAspect();
  const ratio = config.width / config.height;
  const shellWidth = Math.max(240, (shell?.clientWidth || 760) - 36);
  const viewportLimit = Math.max(360, Math.min(window.innerHeight * .62, 620));
  let stageWidth = shellWidth;
  let stageHeight = stageWidth / ratio;
  if (stageHeight > viewportLimit) {
    stageHeight = viewportLimit;
    stageWidth = stageHeight * ratio;
  }
  stage.style.width = `${Math.max(180, Math.round(stageWidth))}px`;
  stage.style.height = `${Math.max(180, Math.round(stageHeight))}px`;
  stage.style.aspectRatio = `${config.width} / ${config.height}`;
}
function setAspect(nextAspect, options = {}) {
  if (!ASPECTS[nextAspect]) return;
  aspect = nextAspect;
  const config = selectedAspect();
  const stage = $('outputStage');
  stage.style.setProperty('--stage-ratio', `${config.width}/${config.height}`);
  stage.classList.toggle('ratio-portrait', config.height >= config.width);
  stage.classList.toggle('ratio-landscape', config.width > config.height);
  $('aspectBadge').textContent = config.label;
  document.querySelectorAll('#aspectGrid [data-aspect]').forEach((button) => {
    const active = button.dataset.aspect === aspect;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  applyStageGeometry();
  // Đổi tỉ lệ khung chỉ được đổi canvas/nền. Giữ nguyên zoom và vị trí
  // video chính để bấm 9:16 / 1:1 / 4:5 / 16:9 không tự phóng video.
  setLayoutZoom(false);
  requestAnimationFrame(() => {
    applyStageGeometry();
    updatePreview();
  });
}
function setLayoutZoom(reset = false) {
  const input = $('zoom');
  // Dùng CÙNG một thang Zoom cho mọi kiểu hiển thị. Nhờ vậy bấm đổi kiểu
  // sẽ không bị clamp sang giá trị khác và không tạo cảm giác tự phóng.
  const min = 40;
  const max = 180;
  input.min = String(min);
  input.max = String(max);
  const current = Number.isFinite(Number(input.value)) ? Number(input.value) : 100;
  input.value = String(reset ? 100 : clamp(current, min, max));
}
function axisPosition(containerSize, itemSize, percent) {
  const p = clamp(percent, 0, 100) / 100;
  if (itemSize <= containerSize) return (containerSize - itemSize) * p;
  return -(itemSize - containerSize) * p;
}
function foregroundRect() {
  const stage = $('outputStage');
  const video = $('stageFg');
  if (!window.QTBFrameGeometry) return null;
  return window.QTBFrameGeometry.compute({
    stageWidth: stage.clientWidth,
    stageHeight: stage.clientHeight,
    videoWidth: video.videoWidth,
    videoHeight: video.videoHeight,
    layoutMode,
    zoomPct: $('zoom').value,
    xPct: position.x,
    yPct: position.y
  });
}

function updatePreview() {
  const bg = $('stageBg');
  const fg = $('stageFg');
  const guide = $('subjectGuide');
  const stage = $('outputStage');
  const blur = clamp($('blurLevel').value, 2, 40);
  const bgZoom = clamp($('bgZoom').value, 100, 150) / 100;
  const rect = foregroundRect();

  stage.dataset.layout = layoutMode;
  fg.dataset.layout = layoutMode;
  $('blurValue').textContent = `${blur}px`;
  $('bgZoomValue').textContent = `${Math.round(bgZoom * 100)}%`;
  $('zoomValue').textContent = `${Math.round(clamp($('zoom').value, 40, 180))}%`;
  $('positionX').value = String(Math.round(position.x));
  $('positionY').value = String(Math.round(position.y));
  if ($('subjectXSlider')) $('subjectXSlider').value = String(Math.round(position.x));
  if ($('subjectXValue')) {
    const x = Math.round(position.x);
    const label = x < 40 ? 'Trái' : x > 60 ? 'Phải' : 'Giữa';
    $('subjectXValue').textContent = `${label} · ${x}%`;
  }

  bg.style.objectPosition = '50% 50%';
  bg.style.transform = `scale(${bgZoom})`;
  bg.hidden = mode === 'gradient' || mode === 'image' || mode === 'studio';
  $('stageGradient').hidden = mode !== 'gradient' && mode !== 'studio';
  $('stageImage').hidden = mode !== 'image' || !backgroundImageUrl;
  $('stageGradient').classList.toggle('studio', mode === 'studio');

  if (mode === 'blur') bg.style.filter = `blur(${blur}px) brightness(.88) saturate(.96)`;
  else if (mode === 'dark') bg.style.filter = `blur(${Math.max(10, blur * .7)}px) brightness(.28) saturate(.72)`;
  else bg.style.filter = '';

  if (rect) {
    Object.assign(fg.style, {
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      objectFit: rect.objectFit || 'cover',
      objectPosition: rect.objectPosition || `${position.x}% ${position.y}%`,
      transform: `scale(${rect.scale || 1})`,
      transformOrigin: `${position.x}% ${position.y}%`
    });
    const inset = Number(rect.guideInset || 0);
    Object.assign(guide.style, {
      width: `${Math.max(0, rect.width - inset * 2)}px`,
      height: `${Math.max(0, rect.height - inset * 2)}px`,
      left: `${rect.left + inset}px`,
      top: `${rect.top + inset}px`
    });
  }
  stage.style.background = mode === 'dark' ? '#030407' : '#0a0c12';
  $('blurSettings').hidden = mode !== 'blur' && mode !== 'dark';
  $('imagePicker').hidden = mode !== 'image';
  autoSavePreset();
}

$('backgroundModes').addEventListener('click', (event) => {
  const button = event.target.closest('[data-mode]');
  if (!button) return;
  mode = button.dataset.mode;
  document.querySelectorAll('#backgroundModes [data-mode]').forEach((item) => item.classList.toggle('active', item === button));
  updatePreview();
});
document.querySelectorAll('#aspectGrid [data-aspect]').forEach((button) => {
  button.addEventListener('click', (event) => {
    event.preventDefault();
    setAspect(button.dataset.aspect);
    $('saveStatus').textContent = `Đã chọn ${button.dataset.aspect}. Chỉ đổi khung nền; kích thước và vị trí video chính được giữ nguyên.`;
  });
});
['blurLevel', 'bgZoom', 'zoom'].forEach((id) => $(id).addEventListener('input', () => {
  if (id === 'blurLevel') {
    const value = Number($('blurLevel').value);
    document.querySelectorAll('#blurPresets [data-blur]').forEach((button) => button.classList.toggle('active', Number(button.dataset.blur) === value));
  }
  updatePreview();
}));
$('blurPresets').addEventListener('click', (event) => {
  const button = event.target.closest('[data-blur]');
  if (!button) return;
  $('blurLevel').value = button.dataset.blur;
  document.querySelectorAll('#blurPresets [data-blur]').forEach((item) => item.classList.toggle('active', item === button));
  updatePreview();
});
document.querySelectorAll('#layoutModes [data-layout]').forEach((button) => {
  button.addEventListener('click', (event) => {
    event.preventDefault();
    layoutMode = button.dataset.layout === 'fill' ? 'fill' : 'fit';
    document.querySelectorAll('#layoutModes [data-layout]').forEach((item) => {
      const active = item === button;
      item.classList.toggle('active', active);
      item.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    // Không reset zoom hoặc vị trí khi đổi kiểu hiển thị.
    // Người dùng chỉ thay đổi kích thước khi tự kéo thanh “Phóng video”.
    setLayoutZoom(false);
    updatePreview();
    $('saveStatus').textContent = layoutMode === 'fit'
      ? 'Đã chọn Video ngang ở giữa. Giữ nguyên Zoom và vị trí hiện tại.'
      : 'Đã chọn Giữ nguyên video. Kích thước ngoài giữ nguyên; chỉ bỏ crop, không tự phóng.';
  });
});
$('backgroundImage').addEventListener('change', (event) => {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  if (backgroundImageUrl) URL.revokeObjectURL(backgroundImageUrl);
  backgroundImageFile = file;
  backgroundImageUrl = URL.createObjectURL(file);
  $('stageImage').src = backgroundImageUrl;
  mode = 'image';
  document.querySelectorAll('#backgroundModes [data-mode]').forEach((button) => button.classList.toggle('active', button.dataset.mode === 'image'));
  updatePreview();
});

function setPosition(x, y) {
  position.x = clamp(x, 0, 100);
  position.y = clamp(y, 0, 100);
  updatePreview();
}
$('positionX').addEventListener('change', () => setPosition($('positionX').value, position.y));
$('positionY').addEventListener('change', () => setPosition(position.x, $('positionY').value));
$('subjectXSlider')?.addEventListener('input', () => setPosition($('subjectXSlider').value, position.y));
document.querySelector('.qtb-position-pad')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-move]');
  if (!button) return;
  const step = 5;
  if (button.dataset.move === 'left') setPosition(position.x - step, position.y);
  if (button.dataset.move === 'right') setPosition(position.x + step, position.y);
  if (button.dataset.move === 'up') setPosition(position.x, position.y - step);
  if (button.dataset.move === 'down') setPosition(position.x, position.y + step);
  if (button.dataset.move === 'center') setPosition(50, 50);
});
$('resetFrame').addEventListener('click', () => {
  setLayoutZoom(true);
  setPosition(50, 50);
});

function startDrag(event) {
  if ($('subjectGuide').hidden || (event.pointerType === 'mouse' && event.button !== 0)) return;
  dragState = {
    pointerId: event.pointerId,
    startClientX: event.clientX,
    startClientY: event.clientY,
    x: position.x,
    y: position.y,
    raf: 0,
    nextX: position.x,
    nextY: position.y
  };
  $('subjectGuide').setPointerCapture(event.pointerId);
  $('subjectGuide').classList.add('dragging');
  event.preventDefault();
}
function moveDrag(event) {
  if (!dragState || dragState.pointerId !== event.pointerId) return;
  const rect = foregroundRect();
  if (!rect || !window.QTBFrameGeometry) return;
  const dx = event.clientX - dragState.startClientX;
  const dy = event.clientY - dragState.startClientY;

  // 1 px tay kéo = xấp xỉ 1 px video/crop dịch chuyển. Trước đây dùng
  // kích thước toàn canvas để quy đổi nên chế độ “Giữ nguyên video” có
  // khoảng trống nhỏ sẽ kéo cực khó và dễ có cảm giác đứng/nhảy.
  const deltaX = window.QTBFrameGeometry.percentDeltaFromPixels(dx, rect.dragPxPerPercentX);
  const deltaY = window.QTBFrameGeometry.percentDeltaFromPixels(dy, rect.dragPxPerPercentY);
  dragState.nextX = clamp(dragState.x + deltaX, 0, 100);
  dragState.nextY = clamp(dragState.y + deltaY, 0, 100);

  if (!dragState.raf) {
    dragState.raf = requestAnimationFrame(() => {
      if (!dragState) return;
      const x = dragState.nextX, y = dragState.nextY;
      dragState.raf = 0;
      setPosition(x, y);
    });
  }
  event.preventDefault();
}
function stopDrag(event) {
  if (!dragState || (event && dragState.pointerId !== event.pointerId)) return;
  if (dragState.raf) cancelAnimationFrame(dragState.raf);
  try { $('subjectGuide').releasePointerCapture(dragState.pointerId); } catch (_) {}
  dragState = null;
  $('subjectGuide').classList.remove('dragging');
}
$('subjectGuide').addEventListener('pointerdown', startDrag);
$('subjectGuide').addEventListener('pointermove', moveDrag);
$('subjectGuide').addEventListener('pointerup', stopDrag);
$('subjectGuide').addEventListener('pointercancel', stopDrag);
$('subjectGuide').addEventListener('lostpointercapture', stopDrag);
$('subjectGuide').addEventListener('keydown', (event) => {
  const step = event.shiftKey ? 5 : 1;
  if (event.key === 'ArrowLeft') setPosition(position.x - step, position.y);
  else if (event.key === 'ArrowRight') setPosition(position.x + step, position.y);
  else if (event.key === 'ArrowUp') setPosition(position.x, position.y - step);
  else if (event.key === 'ArrowDown') setPosition(position.x, position.y + step);
  else return;
  event.preventDefault();
});

function syncVideoTimes(source, target, force = false) {
  if (!Number.isFinite(source.currentTime) || !target.src) return;
  const drift = (target.currentTime || 0) - source.currentTime;
  if (force || Math.abs(drift) > .38) {
    try { target.currentTime = source.currentTime; } catch (_) {}
  } else if (!target.paused) {
    target.playbackRate = clamp(1 - drift * .12, .96, 1.04);
  }
}
function playBackgroundWithForeground() {
  const foreground = $('stageFg');
  const background = $('stageBg');
  syncVideoTimes(foreground, background, true);
  background.playbackRate = foreground.playbackRate || 1;
  const start = () => background.play().catch(() => {});
  if (background.readyState >= 2) start();
  else background.addEventListener('canplay', start, { once: true });
}
$('stageFg').addEventListener('timeupdate', () => {
  const video = $('stageFg');
  syncVideoTimes(video, $('stageBg'));
  $('currentTime').textContent = formatTime(video.currentTime);
  if (Number.isFinite(video.duration) && video.duration > 0) $('timeline').value = String(Math.round(video.currentTime / video.duration * 1000));
});
$('stageFg').addEventListener('play', () => { playBackgroundWithForeground(); $('playToggle').textContent = '❚❚'; });
$('stageFg').addEventListener('pause', () => { $('stageBg').pause(); $('playToggle').textContent = '▶'; });
$('stageFg').addEventListener('ratechange', () => { $('stageBg').playbackRate = $('stageFg').playbackRate || 1; });
$('stageFg').addEventListener('seeking', () => syncVideoTimes($('stageFg'), $('stageBg'), true));
$('stageFg').addEventListener('seeked', () => syncVideoTimes($('stageFg'), $('stageBg'), true));
$('stageFg').addEventListener('ended', () => { $('stageBg').pause(); });
$('playToggle').addEventListener('click', () => {
  const video = $('stageFg');
  if (!video.src) return;
  if (video.paused) video.play().catch(() => {}); else video.pause();
});
$('muteToggle').addEventListener('click', () => {
  const video = $('stageFg');
  video.muted = !video.muted;
  $('muteToggle').textContent = video.muted ? '🔇' : '🔊';
});
$('timeline').addEventListener('input', () => {
  const video = $('stageFg');
  if (!Number.isFinite(video.duration) || video.duration <= 0) return;
  video.currentTime = Number($('timeline').value) / 1000 * video.duration;
  syncVideoTimes(video, $('stageBg'), true);
});

function renderFrameStrip(images) {
  const strip = $('frameStrip');
  const items = images.length ? images : Array.from({ length: 7 }, () => '');
  strip.innerHTML = items.map((src, index) => `<button type="button" data-frame="${index}" class="${index === 0 ? 'active' : ''}"${src ? ` style="background-image:url('${src}')"` : ''}><span>${index + 1}</span></button>`).join('');
}
async function buildFrameStrip(src, duration) {
  const token = ++thumbnailToken;
  if (!src || !Number.isFinite(duration) || duration <= 0) return renderFrameStrip([]);
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  video.src = src;
  const loaded = new Promise((resolve, reject) => {
    video.addEventListener('loadedmetadata', resolve, { once: true });
    video.addEventListener('error', reject, { once: true });
  });
  try {
    await loaded;
    const canvas = document.createElement('canvas');
    canvas.width = 180;
    canvas.height = 102;
    const context = canvas.getContext('2d');
    const images = [];
    for (let index = 0; index < 7; index += 1) {
      if (token !== thumbnailToken) return;
      const target = duration * (index + .5) / 7;
      await new Promise((resolve) => {
        const done = () => resolve();
        video.addEventListener('seeked', done, { once: true });
        video.currentTime = Math.min(Math.max(0, target), Math.max(0, duration - .05));
      });
      context.fillStyle = '#090b10';
      context.fillRect(0, 0, canvas.width, canvas.height);
      const scale = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
      const width = video.videoWidth * scale;
      const height = video.videoHeight * scale;
      context.drawImage(video, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
      images.push(canvas.toDataURL('image/jpeg', .72));
    }
    if (token === thumbnailToken) renderFrameStrip(images);
  } catch (_) { renderFrameStrip([]); }
}
$('frameStrip').addEventListener('click', (event) => {
  const button = event.target.closest('[data-frame]');
  if (!button) return;
  document.querySelectorAll('#frameStrip button').forEach((item) => item.classList.toggle('active', item === button));
  const video = $('stageFg');
  if (Number.isFinite(video.duration)) {
    video.currentTime = video.duration * (Number(button.dataset.frame) + .5) / 7;
    $('stageBg').currentTime = video.currentTime;
  }
});

function presetPayload() {
  return {
    editorVersion: '2.15.4',
    mode,
    aspect,
    layoutMode,
    blurLevel: clamp($('blurLevel').value, 2, 40),
    blurZoom: true,
    blurZoomPercent: clamp($('bgZoom').value, 100, 150),
    zoom: clamp($('zoom').value, 40, 180),
    subjectX: Math.round(position.x),
    subjectY: Math.round(position.y),
    verticalOn: aspect !== '16:9',
    applyAll: true,
    savedAt: Date.now()
  };
}
let saveDebounce = null;
function persistPresetNow() {
  clearTimeout(saveDebounce);
  const payload = presetPayload();
  try {
    localStorage.setItem('qtb_background_preset', JSON.stringify(payload));
    if(window.parent!==window) window.parent.postMessage({type:'qtb-background-preset-changed'}, location.origin);
    window.dispatchEvent(new CustomEvent('qtb:background-preset-changed', { detail: { ...payload, backgroundImageUrl: backgroundImageUrl || '' } }));
  } catch (_) {}
}
function autoSavePreset() {
  clearTimeout(saveDebounce);
  saveDebounce = setTimeout(persistPresetNow, 120);
}
$('applyAll').addEventListener('click', () => {
  persistPresetNow();
  $('saveStatus').textContent = sourceState.parts > 1
    ? `Đã áp dụng cấu hình cho ${sourceState.parts} phần video.`
    : 'Đã lưu cấu hình cho video này.';
});

function appendExportData(form, sourceRef = '') {
  Object.entries(presetPayload()).forEach(([key, value]) => form.append(key, String(value)));
  if (sourceRef) form.append('sourceRef', sourceRef);
  else if (sourceState.file) form.append('video', sourceState.file, sourceState.file.name);
  else if (sourceState.url) form.append('sourceUrl', sourceState.url);
  if (mode === 'image' && backgroundImageFile) form.append('backgroundImage', backgroundImageFile, backgroundImageFile.name);
}
async function pollExport(jobId) {
  try {
    const response = await fetch(`/api/background/jobs/${encodeURIComponent(jobId)}`);
    const data = await response.json();
    if (!data.success) throw new Error(data.error || 'Không đọc được trạng thái xuất video.');
    setProgress(data.progress || 0);
    if (data.status === 'queued') setStatus('running', 'Đang xếp hàng');
    else if (data.status === 'running') setStatus('running', `Đang xuất ${Math.round(data.progress || 0)}%`);
    else if (data.status === 'done') {
      clearInterval(exportTimer); exportTimer = null;
      setProgress(100);
      setStatus('done', 'Xuất hoàn tất');
      $('downloadResult').href = data.outputUrl;
      $('downloadResult').hidden = false;
      $('exportVideo').disabled = false;
      $('exportVideo').textContent = 'Xuất lại video';
      $('saveStatus').textContent = 'Video đã sẵn sàng để tải về.';
      try { localStorage.setItem('qtb_current_video_v1', JSON.stringify({ url: data.outputUrl, name: `qtb-background-${jobId}.mp4`, source: 'Khung nền', savedAt: Date.now() })); } catch (_) {}
    } else if (data.status === 'failed') {
      clearInterval(exportTimer); exportTimer = null;
      setStatus('error', 'Xuất thất bại');
      $('saveStatus').textContent = data.error || 'Hãy kiểm tra FFmpeg và thử lại.';
      $('exportVideo').disabled = false;
      $('exportVideo').textContent = 'Thử xuất lại';
    }
  } catch (error) {
    clearInterval(exportTimer); exportTimer = null;
    setStatus('error', 'Mất kết nối');
    $('saveStatus').textContent = error.message || 'Không đọc được trạng thái tác vụ.';
    $('exportVideo').disabled = false;
  }
}
$('exportVideo').addEventListener('click', async () => {
  if (!sourceState.file && !sourceState.url) return;
  if (mode === 'image' && !backgroundImageFile) {
    $('saveStatus').textContent = 'Hãy chọn một ảnh nền trước khi xuất.';
    return;
  }
  $('exportVideo').disabled = true;
  $('downloadResult').hidden = true;
  $('exportVideo').textContent = 'Đang chuẩn bị…';
  setStatus('running', 'Đang gửi video');
  setProgress(0);
  try {
    let sourceRef = '';
    if (sourceState.file && window.QTBResumableUpload) {
      $('exportVideo').textContent = 'Đang tải video…';
      const uploaded = await window.QTBResumableUpload.upload(sourceState.file, { onProgress:p => { setProgress(Math.min(24, Math.round((p.percent||0)*.24))); $('saveStatus').textContent=`Đang tải video nguồn ${Math.round(p.percent||0)}% · có thể tiếp tục nếu mạng chập chờn.`; } });
      sourceRef = uploaded.ref || '';
    }
    const form = new FormData();
    appendExportData(form, sourceRef);
    const response = await fetch('/api/background/export', { method: 'POST', body: form });
    const data = await response.json();
    if (!data.success) throw new Error(data.error || 'Không tạo được tác vụ xuất video.');
    $('exportVideo').textContent = 'Đang xuất…';
    await pollExport(data.jobId);
    exportTimer = setInterval(() => pollExport(data.jobId), 1400);
  } catch (error) {
    setStatus('error', 'Không thể xuất');
    $('saveStatus').textContent = error.message || 'Hãy thử lại.';
    $('exportVideo').disabled = false;
    $('exportVideo').textContent = 'Xuất video';
  }
});

window.addEventListener('message',(event)=>{
  if(event.origin!==location.origin) return;
  if(event.data?.type==='qtb-background-use-file' && event.data.file instanceof File){
    const file=event.data.file;
    if(objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl=URL.createObjectURL(file);
    setSource(objectUrl,file.name,`${(file.size/1048576).toFixed(1)} MB · Video từ Vietsub`,{file});
  }
});
function notifyEmbedHeight(){
  if(window.parent===window) return;
  const h=Math.max(document.body.scrollHeight,document.documentElement.scrollHeight);
  window.parent.postMessage({type:'qtb-background-resize',height:h},location.origin);
}
if(window.parent!==window){
  window.parent.postMessage({type:'qtb-background-ready'},location.origin);
  window.addEventListener('load',()=>setTimeout(notifyEmbedHeight,60));
  if(window.ResizeObserver){ new ResizeObserver(()=>notifyEmbedHeight()).observe(document.querySelector('.qtb-bg-pro')); }
  window.addEventListener('resize',notifyEmbedHeight);
}

let preset = null;
try { preset = JSON.parse(localStorage.getItem('qtb_background_preset') || 'null'); } catch (_) {}
if (preset) {
  mode = ['blur', 'dark', 'gradient', 'image', 'studio'].includes(preset.mode) ? preset.mode : 'blur';
  aspect = ASPECTS[preset.aspect] ? preset.aspect : '9:16';
  layoutMode = preset.layoutMode === 'fill' ? 'fill' : 'fit';
  $('blurLevel').value = String(clamp(preset.blurLevel || 22, 2, 40));
  $('bgZoom').value = String(clamp(preset.blurZoomPercent || (preset.blurZoom === false ? 100 : 115), 100, 150));
  const savedZoom = clamp(preset.zoom || 100, 40, 180);
  $('zoom').value = String(savedZoom);
  setLayoutZoom(false);
  position.x = clamp(preset.subjectX ?? 50, 0, 100);
  position.y = clamp(preset.subjectY ?? 50, 0, 100);
  document.querySelectorAll('#backgroundModes [data-mode]').forEach((button) => button.classList.toggle('active', button.dataset.mode === mode));
  document.querySelectorAll('#layoutModes [data-layout]').forEach((button) => button.classList.toggle('active', button.dataset.layout === layoutMode));
  document.querySelectorAll('#blurPresets [data-blur]').forEach((button) => button.classList.toggle('active', Number(button.dataset.blur) === Number($('blurLevel').value)));
}
setAspect(aspect);
clearSource();
const savedCurrent = currentVideo();
if (savedCurrent?.url) $('useCurrent').click();
else if(savedCurrent?.localFile && window.QTBVideoState){
  window.QTBVideoState.resolveCurrent().then(resolved=>{if(resolved?.file){if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=resolved.url;setSource(resolved.url,resolved.file.name,`${(resolved.file.size/1048576).toFixed(1)} MB · Video đã khôi phục`,{file:resolved.file});}}).catch(()=>{});
}
new ResizeObserver(() => { applyStageGeometry(); updatePreview(); }).observe(document.querySelector('.qtb-output-shell'));
window.addEventListener('resize', () => { applyStageGeometry(); updatePreview(); });
window.QTBBackgroundEditor = Object.freeze({
  useFile(file) {
    if (!(file instanceof File)) return false;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    setSource(objectUrl, file.name, `${(file.size/1048576).toFixed(1)} MB · Video từ Vietsub`, { file });
    return true;
  },
  useUrl(url, name = 'Video vừa tải', parts = 1) {
    if (!url) return false;
    setSource(url, name, 'Video từ trang Tải', { url, parts });
    return true;
  },
  clearSource() { clearSource(); },
  setPosition(x, y) { setPosition(x, y); persistPresetNow(); },
  getPreset() { return presetPayload(); },
  getVisualState() { return { ...presetPayload(), backgroundImageUrl: backgroundImageUrl || '' }; },
  getBackgroundImageFile() { return backgroundImageFile || null; },
  refresh() { updatePreview(); persistPresetNow(); }
});

document.addEventListener('click', (event) => {
  const link = event.target.closest('a[href]');
  if (link) persistPresetNow();
}, true);
window.addEventListener('beforeunload', () => {
  persistPresetNow();
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  if (backgroundImageUrl) URL.revokeObjectURL(backgroundImageUrl);
});

})();
