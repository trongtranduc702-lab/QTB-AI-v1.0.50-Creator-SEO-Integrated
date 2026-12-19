window.QTBElevenVoices = [{"voice_id":"KJmTHSk3TjHp87WObL98","name":"BA LUC","language":"vi","hot":false},{"voice_id":"UsgbMVmY3U59ijwK5mdh","name":"TRIEUDUONG","language":"vi","hot":false},{"voice_id":"Hq7udsaTAvCBrAg8DSP2","name":"MAI ANH","language":"vi","hot":false},{"voice_id":"47rM9DW5VmjOw23BVHWi","name":"TUAN ANH","language":"vi","hot":false},{"voice_id":"VnlraNGkeLNUIQm7PPQ7","name":"TU TUAN","language":"vi","hot":false},{"voice_id":"hfQXFFMygx7xoaljt9aE","name":"THIEUTHATTHA","language":"vi","hot":false},{"voice_id":"iSV1G4KvpGE3D8qzAzwG","name":"HA VI","language":"vi","hot":false},{"voice_id":"d5HVupAWCwe4e6GvMCAL","name":"MAI","language":"vi","hot":false},{"voice_id":"K7ewtjKRNtwwt3lKQ6M0","name":"TONY HOANG","language":"vi","hot":false},{"voice_id":"558B1EcdabtcSdleer40","name":"THAO","language":"vi","hot":false},{"voice_id":"8vnoQ76hEPzk19VcdqZ7","name":"HOANG ANH POSD CAT","language":"vi","hot":false},{"voice_id":"6adFm46eyy74snVn6YrT","name":"NHAT PHONG","language":"vi","hot":false},{"voice_id":"f966mdF5njWREvreUG07","name":"LOILE","language":"vi","hot":false},{"voice_id":"QqID1ZB0DTItNxAKGBNW","name":"VIET LINH","language":"vi","hot":false},{"voice_id":"ZsjEJaLQy3sgvwxicmDx","name":"QUANG TOAN","language":"vi","hot":false},{"voice_id":"3VnrjnYrskPMDsapTr8X","name":"TUNG DANG","language":"vi","hot":false},{"voice_id":"a3AkyqGG4v8Pg7SWQ0Y3","name":"NGAN CUTE","language":"vi","hot":false},{"voice_id":"CxJbDdwqY48MY3gPVYwe","name":"DO TRINH","language":"vi","hot":false},{"voice_id":"1rqNHUqUbBGpY3OyzPMI","name":"DUYEN","language":"vi","hot":false},{"voice_id":"rXOGzMiqbmjugMpzKMEx","name":"HOA THANH","language":"vi","hot":false},{"voice_id":"ueSxRO0nLF1bj93J2hVt","name":"THANH CONG","language":"vi","hot":false},{"voice_id":"jqcCZkN6Knx8BJ5TBdYR","name":"ZARA","language":null,"hot":false},{"voice_id":"vChnJZ1Cu89g2XXumPfT","name":"LAURA","language":null,"hot":false},{"voice_id":"hfqsl1OMbiWsgPpht3el","name":"KAI","language":null,"hot":false},{"voice_id":"kPzsL2i3teMYv0FxEYQ6","name":"BRITTENY","language":null,"hot":false},{"voice_id":"ByhETIclHirOlWnWKhHc","name":"SHAN SHAN","language":"zh","hot":false},{"voice_id":"ggacvEjbmpoSuEinfFWs","name":"ZHAI ZHAI","language":"zh","hot":false},{"voice_id":"AAYMKjNBrET5q9uPiIQS","name":"NIHAO","language":"zh","hot":false},{"voice_id":"pU9NaAwkoR3v0Mrg3uKz","name":"FCHINA","language":"zh","hot":false},{"voice_id":"5yEPTrA0uAhZsBEhHjfi","name":"CHI","language":"vi","hot":false},{"voice_id":"xhfhhoIVxzqWcDxnFU2J","name":"NGOC CUONG","language":"vi","hot":false},{"voice_id":"Vr1jwoqy1MDvyAPwDY9C","name":"XUAN LUONG","language":"vi","hot":false},{"voice_id":"0ggMuQ1r9f9jqBu50nJn","name":"THẮM","language":"vi","hot":false},{"voice_id":"RCmOaM1iiIH5xX3QXjIF","name":"KHANH LAM","language":null,"hot":false},{"voice_id":"pNInz6obpgDQGcFmaJgB","name":"ADAM","availability_note":"example_id_verify_access","language":"en","hot":true},{"voice_id":"nPczCjzI2devNBz1zQrb","name":"BRIAN","availability_note":"default_retires_2026-12-31","language":"en","hot":true},{"voice_id":"TX3LPaxmHKxFdv7VOQHJ","name":"LIAM","availability_note":"default_retires_2026-12-31","language":"en","hot":true},{"voice_id":"cgSgspJ2msm6clMCkdW9","name":"JESSICA","availability_note":"default_retires_2026-12-31","language":"en","hot":true},{"voice_id":"XrExE9yKIg1WjnnlVkGX","name":"MATILDA","availability_note":"default_retires_2026-12-31","language":"en","hot":true},{"voice_id":"EXAVITQu4vr4xnSDxMaL","name":"SARAH","availability_note":"default_retires_2026-12-31","language":"en","hot":true},{"voice_id":"8dEUmyPMdDdK91vboYih","name":"SAWYER - thay thế BRIAN","availability_note":"suggested_replacement","language":"en","hot":false},{"voice_id":"ktkP7Nsj67dw2zcplQYt","name":"LAWRENCE - thay thế LIAM","availability_note":"suggested_replacement","language":"en","hot":false},{"voice_id":"g7LVvkPWALzPxOQbF6OE","name":"JADE - thay thế JESSICA","availability_note":"suggested_replacement","language":"en","hot":false},{"voice_id":"QtY3JBOUKEB5xzrRfOKc","name":"MAISIE - thay thế MATILDA","availability_note":"suggested_replacement","language":"en","hot":false},{"voice_id":"OZ0L6eISlOejga3XjDFt","name":"TALIA - thay thế SARAH","availability_note":"suggested_replacement","language":"en","hot":false}];

window.QTBVoiceCatalog = (() => {
  const voices = window.QTBElevenVoices;
  const groups = [['vi','Tiếng Việt'],['en','English'],['zh','中文'],[null,'Chung · chưa phân loại']];
  const defaultVoice = 'eleven:' + voices[0].voice_id;
  const has = value => voices.some(voice => 'eleven:' + voice.voice_id === value);
  function fill(select, {value = select.value, emptyLabel, language = ''} = {}) {
    select.replaceChildren();
    if (emptyLabel !== undefined) select.add(new Option(emptyLabel, ''));
    for (const [code, label] of groups) {
      if (language && language !== (code || 'common')) continue;
      const group = document.createElement('optgroup');
      group.label = label;
      for (const voice of voices.filter(voice => (voice.language || null) === code)) {
        group.append(new Option(voice.name, 'eleven:' + voice.voice_id));
      }
      if (group.children.length) select.append(group);
    }
    if ([...select.options].some(option => option.value === value)) select.value = value;
    else if (emptyLabel === undefined && !language) select.value = defaultVoice;
    return select.value;
  }
  function preview(button, audio, status, getSelection, {reuse=false,onState=()=>{}} = {}) {
    let request, url, selection;
    function clear() {
      request?.abort();
      request = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.hidden = true;
      if (url) URL.revokeObjectURL(url);
      url = null;
      selection = null;
      status.textContent = '';
      button.disabled = false;
      onState('idle');
    }
    function play(controller) {
      audio.play().catch(error => {
        if (reuse && request === controller && error.name !== 'AbortError') {
          status.textContent = 'Bấm Phát mẫu để nghe lại.';
        }
      });
    }
    button.addEventListener('click', async () => {
      const {voice, text} = getSelection();
      const sampleText = (String(text || '').trim() || 'Xin chào, đây là mẫu giọng ElevenLabs.').slice(0,160);
      const key = JSON.stringify([voice,sampleText]);
      if (reuse && url && selection === key) {
        status.textContent = '';
        if (!audio.paused) audio.pause();
        else {
          if (audio.ended) audio.currentTime = 0;
          play(request);
        }
        return;
      }
      clear();
      if (!has(voice)) { status.textContent = 'Chọn một giọng ElevenLabs để nghe thử.'; return; }
      const controller = new AbortController();
      request = controller;
      button.disabled = true;
      status.textContent = 'Đang tạo mẫu giọng…';
      onState('loading');
      try {
        const response = await fetch('/api/tts/preview', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({voice, text:sampleText}),
          signal:controller.signal,
        });
        if (!response.ok) throw Error((await response.json().catch(() => null))?.error || 'Chưa nghe được giọng. Thử lại.');
        const blob = await response.blob();
        if (request !== controller) return;
        url = URL.createObjectURL(blob);
        selection = key;
        audio.src = url;
        audio.hidden = false;
        status.textContent = reuse ? '' : 'Mẫu giọng đã sẵn sàng.';
        onState('ready');
        play(controller);
      } catch (error) {
        if (request === controller) {
          status.textContent = error.message;
          onState('error');
        }
      } finally {
        if (request === controller) button.disabled = false;
      }
    });
    return clear;
  }
  return {fill, has, defaultVoice, preview};
})();
