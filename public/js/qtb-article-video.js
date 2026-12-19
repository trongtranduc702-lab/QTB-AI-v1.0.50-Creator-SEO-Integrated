(()=> {
  'use strict';
  const $ = id => document.getElementById(id);
  const status = (text, type = '') => {
    const el = $('articleStatus');
    el.textContent = text;
    el.className = type;
  };
  const safe = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);

  let plan = null;
  let media = [];
  const article = $('articleSource');
  const custom = $('customNarration');
  const mode = $('narrationMode');
  const voice = $('articleVoice');

  function invalidatePlan() {
    if (!plan) return;
    plan = null;
    $('makeVideo').disabled = true;
    $('articleScenes').hidden = true;
    $('articleOutput').hidden = true;
    status('Thiết lập hoặc nội dung đã đổi. Hãy tạo lại storyboard.');
  }

  article.addEventListener('input', () => {
    $('articleCount').textContent = article.value.length.toLocaleString('vi-VN') + ' / 15.000';
    invalidatePlan();
  });
  ['articleSceneCount', 'articleDuration'].forEach(id => $(id).addEventListener('change', invalidatePlan));

  function updateNarrationFields() {
    const showCustom = mode.value === 'custom' || mode.value === 'combined';
    custom.hidden = !showCustom;
    $('customNarration').previousElementSibling.hidden = !showCustom;
  }
  mode.addEventListener('change', updateNarrationFields);
  updateNarrationFields();

  function clearMedia() {
    for (const item of media) URL.revokeObjectURL(item.url);
    media = [];
  }

  $('articleMedia').addEventListener('change', event => {
    clearMedia();
    $('articleMediaList').innerHTML = '';
    const files = [...event.target.files];
    if (files.length > 10) {
      event.target.value = '';
      status('Chọn tối đa 10 ảnh hoặc video.', 'err');
      return;
    }
    const total = files.reduce((sum, file) => sum + file.size, 0);
    if (total > 500 * 1024 * 1024 || files.some(file => file.size > 50 * 1024 * 1024)) {
      event.target.value = '';
      status('Mỗi tệp tối đa 50 MB, tổng cộng tối đa 500 MB.', 'err');
      return;
    }
    media = files.map(file => ({ file, url: URL.createObjectURL(file) }));
    $('articleMediaList').innerHTML = media.map(({ file, url }) =>
      '<div class="article-media-item">' +
      (file.type.startsWith('image/')
        ? '<img src="' + url + '" alt="">'
        : '<video src="' + url + '" muted playsinline preload="metadata"></video>') +
      '<span>' + safe(file.name) + ' · ' + (file.size / 1024 / 1024).toFixed(1) + ' MB</span></div>'
    ).join('');
    status(files.length ? files.length + ' tệp đã sẵn sàng.' : '');
  });

  function drawPlan() {
    const box = $('articleScenes');
    box.hidden = false;
    box.innerHTML = plan.scenes.map((scene, index) =>
      '<article class="article-scene"><i>' + (index + 1) + '</i><div>' +
      '<input aria-label="Tiêu đề cảnh ' + (index + 1) + '" data-head="' + index + '" maxlength="140" value="' + safe(scene.headline) + '">' +
      '<textarea aria-label="Chữ cảnh ' + (index + 1) + '" data-text="' + index + '" maxlength="800">' + safe(scene.text) + '</textarea>' +
      '<small>' + safe(scene.layout) + ' · ' + Number(scene.seconds).toFixed(1) + ' giây</small></div></article>'
    ).join('');
    box.querySelectorAll('[data-head]').forEach(input => {
      input.addEventListener('input', () => { plan.scenes[Number(input.dataset.head)].headline = input.value; });
    });
    box.querySelectorAll('[data-text]').forEach(input => {
      input.addEventListener('input', () => {
        plan.scenes[Number(input.dataset.text)].text = input.value;
        plan.narration = plan.scenes.map(scene => scene.text).join(' ');
      });
    });
    $('makeVideo').disabled = false;
  }

  $('makeStoryboard').addEventListener('click', async () => {
    const source = article.value.trim();
    if (source.length < 30) {
      status('Dán bài viết tối thiểu 30 ký tự trước nhé.', 'err');
      article.focus();
      return;
    }
    if (source.length > 15000) {
      status('Bài viết tối đa 15.000 ký tự.', 'err');
      return;
    }

    $('makeStoryboard').disabled = true;
    $('makeVideo').disabled = true;
    plan = null;
    $('articleScenes').hidden = true;
    $('articleOutput').hidden = true;
    status('AI đang chia bài thành các cảnh…');

    try {
      const response = await fetch('/api/motion/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          article: source,
          scenes: $('articleSceneCount').value,
          duration: $('articleDuration').value,
          source: 'bài viết do người dùng tự dán'
        })
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw Error(data.error || 'Không tạo được storyboard.');
      plan = data.plan;
      drawPlan();
      status('Đã chia thành ' + plan.scenes.length + ' cảnh. Xem lại nội dung trước khi xuất.', 'good');
    } catch (error) {
      status(error.message, 'err');
    } finally {
      $('makeStoryboard').disabled = false;
    }
  });

  function narrationText(source) {
    const storyboard = String(plan.narration || plan.scenes.map(scene => scene.text).join(' ')).trim();
    const customText = custom.value.trim();
    if (mode.value === 'combined') return [source, customText, storyboard].filter(Boolean).join('\n\n');
    if (mode.value === 'article') return source;
    if (mode.value === 'custom') return customText;
    return storyboard;
  }

  $('makeVideo').addEventListener('click', async () => {
    if (!plan) return;
    const source = article.value.trim();
    const voiceMode = mode.value;
    const readText = narrationText(source);
    if (!readText) {
      status('Hãy nhập nội dung lời đọc trước.', 'err');
      custom.focus();
      return;
    }
    if (readText.length > 5000) {
      status('Tổng lời đọc tối đa 5.000 ký tự. Hãy rút gọn bài viết hoặc phần bổ sung.', 'err');
      return;
    }

    $('makeVideo').disabled = true;
    status('Đang tạo giọng AI, phụ đề và video…');
    try {
      const form = new FormData();
      form.append('plan', JSON.stringify(plan));
      form.append('ratio', '9:16');
      form.append('voice', voice.value);
      form.append('voiceMode', voiceMode === 'combined' ? 'custom' : voiceMode);
      form.append('article', source);
      form.append('voiceText', readText);
      media.forEach(({ file }) => form.append('media', file, file.name));

      const response = await fetch('/api/motion/render', { method: 'POST', body: form });
      const data = await response.json();
      if (!response.ok || !data.success) throw Error(data.error || 'Không xuất được video.');
      $('articlePreview').src = data.url;
      $('articleDownload').href = data.url;
      $('articleDownload').download = 'theards-city.mp4';
      $('articleOutput').hidden = false;
      status('Video đã xuất · ' + data.scenes + ' cảnh · ' + Number(data.duration).toFixed(1) + ' giây.', 'good');

      const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      $('articleOutput').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
    } catch (error) {
      status(error.message, 'err');
    } finally {
      $('makeVideo').disabled = false;
    }
  });

  window.addEventListener('pagehide', clearMedia);
})();
