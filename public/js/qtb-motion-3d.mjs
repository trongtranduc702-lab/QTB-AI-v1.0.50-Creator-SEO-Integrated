const $ = id => document.getElementById(id);
const canvas = $('pm3Canvas');
const fps = 30;
let stage, modelReady = false, busy = false, playing = 0, angle = 0, outputUrl;
let codecReady = false;
const status = text => {$('pm3Status').textContent = text;};

function syncControls() {
  for (const id of ['pm3File', 'pm3Sample', 'pm3Ratio', 'pm3Theme', 'pm3Duration']) $(id).disabled = busy;
  $('pm3Angle').disabled = $('pm3Play').disabled = busy || !modelReady;
  $('pm3Export').disabled = busy || !modelReady || !codecReady;
}

function clearResult() {
  $('pm3Result').hidden = true;
  $('pm3Video').removeAttribute('src');
  $('pm3Video').load();
  $('pm3Download').removeAttribute('href');
  if (outputUrl) URL.revokeObjectURL(outputUrl);
  outputUrl = undefined;
}

function stopPreview() {
  if (playing) cancelAnimationFrame(playing);
  playing = 0;
  $('pm3Play').textContent = 'Chạy thử';
}

function setAngle(value) {
  angle = value;
  $('pm3Angle').value = Math.round(angle * 360);
  stage.draw(angle);
}

function renderSettings() {
  const ratio = $('pm3Ratio').value;
  $('pm3Preview').classList.toggle('pm3-wide', ratio === '16:9');
  stage?.configure(ratio, $('pm3Theme').value);
}

async function loadModel(file) {
  if (busy) return;
  stopPreview();
  busy = true;
  syncControls();
  status('Đang mở mô hình 3D…');
  let model;
  let dispose;
  try {
    const {createTurntable, makeSample, parseModel, disposeModel, MODEL_MAX_BYTES} = await import('./qtb-motion-3d-view.mjs');
    dispose = disposeModel;
    if (file && (!file.name.toLowerCase().endsWith('.glb') || file.size > MODEL_MAX_BYTES)) {
      throw Error('Chọn tệp .glb tối đa 25 MB.');
    }
    model = file ? await parseModel(await file.arrayBuffer()) : makeSample();
    if (!stage) stage = createTurntable(canvas);
    stage.setModel(model);
    model = undefined;
    renderSettings();
    setAngle(0);
    clearResult();
    modelReady = true;
    $('pm3Empty').hidden = true;
    canvas.hidden = false;
    const {canEncodeVideo} = await import('./vendor/qtb-motion-3d-deps.mjs');
    codecReady = await canEncodeVideo('avc', {width:canvas.width,height:canvas.height,bitrate:4_000_000});
    status(codecReady ? (file ? 'Đã mở ' + file.name + '.' : 'Đã mở mô hình mẫu.') : 'Xem thử được. Để xuất MP4, mở trang bằng trình duyệt có WebCodecs H.264.');
  } catch (error) {
    if (model) dispose?.(model);
    status(error.message || 'Không mở được mô hình.');
  } finally {
    busy = false;
    syncControls();
  }
}

function showMode(mode) {
  const is3d = mode === '3d';
  $('pm2Mode').setAttribute('aria-pressed', String(!is3d));
  $('pm3Mode').setAttribute('aria-pressed', String(is3d));
  $('pm2Workspace').hidden = is3d;
  $('pm3Workspace').hidden = !is3d;
  if (!is3d) stopPreview();
}

$('pm2Mode').onclick = () => showMode('2d');
$('pm3Mode').onclick = () => showMode('3d');
$('pm3File').onchange = event => {
  const file = event.currentTarget.files[0];
  event.currentTarget.value = '';
  if (file) void loadModel(file);
};
$('pm3Sample').onclick = () => loadModel();
for (const id of ['pm3Ratio','pm3Theme','pm3Duration']) {
  $(id).onchange = () => {
    stopPreview();
    renderSettings();
    clearResult();
  };
}
$('pm3Angle').oninput = event => {
  stopPreview();
  setAngle(Number(event.currentTarget.value) / 360);
};
$('pm3Play').onclick = () => {
  if (playing) {stopPreview();return;}
  const milliseconds = Number($('pm3Duration').value) * 1000;
  const start = performance.now() - (angle % 1) * milliseconds;
  $('pm3Play').textContent = 'Tạm dừng';
  function tick(now) {
    setAngle(((now - start) % milliseconds) / milliseconds);
    playing = requestAnimationFrame(tick);
  }
  playing = requestAnimationFrame(tick);
};

$('pm3Export').onclick = async () => {
  if (busy || !modelReady || !codecReady) return;
  stopPreview();
  clearResult();
  const duration = Number($('pm3Duration').value);
  const frames = duration * fps;
  const progress = $('pm3Progress');
  let output;
  busy = true;
  syncControls();
  progress.hidden = false;
  progress.value = 0;
  status('Đang dựng video 3D… Hãy giữ tab này mở.');
  try {
    const {BufferTarget, CanvasSource, Mp4OutputFormat, Output} = await import('./vendor/qtb-motion-3d-deps.mjs');
    const target = new BufferTarget();
    output = new Output({format:new Mp4OutputFormat(),target});
    const video = new CanvasSource(canvas, {codec:'avc',bitrate:4_000_000});
    output.addVideoTrack(video, {frameRate:fps});
    await output.start();
    for (let frame = 0; frame < frames; frame++) {
      stage.draw(frame / frames);
      await video.add(frame / fps, 1 / fps);
      if (frame % 6 === 0) {
        progress.value = Math.floor(98 * (frame + 1) / frames);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    await output.finalize();
    if (!target.buffer?.byteLength) throw Error('Không tạo được tệp MP4.');
    outputUrl = URL.createObjectURL(new Blob([target.buffer], {type:'video/mp4'}));
    $('pm3Video').src = outputUrl;
    $('pm3Download').href = outputUrl;
    $('pm3Result').hidden = false;
    status('MP4 đã sẵn sàng.');
  } catch (error) {
    if (output && ['started','pending'].includes(output.state)) await output.cancel().catch(() => {});
    status(error.message || 'Xuất MP4 thất bại.');
  } finally {
    busy = false;
    syncControls();
    progress.hidden = true;
    setAngle(0);
  }
};
syncControls();
