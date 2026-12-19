'use strict';

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const provider = require('./threads-voice-provider');
const {probeDuration} = require('./openai-core');

const run = promisify(execFile);

function check(scenes) {
  const voices = scenes.filter(scene => scene.voice).map(scene => scene.voice);
  if (voices.some(voice => !provider.isEleven(voice) || !provider.valid(voice))) {
    throw Error('Giọng ElevenLabs không hợp lệ.');
  }
  provider.requireProviders(voices);
}

async function prepareTrack(scene, file, signal) {
  const text = String(scene.narration || '').trim() || String(scene.copy || '').trim() || String(scene.title || '').trim();
  const withTiming = Boolean(scene.speakers);
  const track = await provider.synthesize({voice:scene.voice, text, signal, withTiming});
  await fs.writeFile(file, withTiming ? track.audio : track, {mode:0o600});
  const seconds = probeDuration(file);
  if (!(seconds > 0) || !Number.isFinite(seconds)) throw Error('Không đọc được thời lượng giọng ElevenLabs.');
  return {file, seconds, ...(withTiming ? {alignment:track.alignment} : {})};
}

async function mux(video, scenes, {signal} = {}) {
  check(scenes);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'qtb-eleven-'));
  const result = path.join(path.dirname(video), '.narrated-' + path.basename(dir) + '.mp4');
  try {
    const inputs = ['-y', '-i', video];
    const filters = [];
    const tracks = [];
    let start = 0;
    for (const scene of scenes) {
      const text = String(scene.narration || '').trim() || String(scene.copy || '').trim() || String(scene.title || '').trim();
      if (scene.voice && text) {
        const index = tracks.length + 1;
        const {file:mp3, seconds} = scene.track || await prepareTrack(scene,path.join(dir,'voice-'+index+'.mp3'),signal);
        const timing = [];
        if (!scene.track) {
          const pace = Math.max(1, seconds / scene.duration);
          timing.push(...Array.from({length:Math.floor(Math.log2(pace))}, () => 'atempo=2'));
          timing.push('atempo=' + (pace / 2 ** timing.length).toFixed(6));
          timing.push('atrim=duration=' + scene.duration);
        }
        timing.push('adelay=' + Math.round(start * 1000) + ':all=1');
        const track = 'voice' + index;
        inputs.push('-i', mp3);
        filters.push(`[${index}:a]${timing.join(',')}[${track}]`);
        tracks.push(`[${track}]`);
      }
      start += scene.duration;
    }
    if (!tracks.length) return;
    filters.push(`${tracks.join('')}amix=inputs=${tracks.length}:normalize=0,apad[audio]`);
    await run(process.env.FFMPEG_PATH || 'ffmpeg', [
      ...inputs, '-filter_complex', filters.join(';'), '-map', '0:v:0', '-map', '[audio]',
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', result,
    ], {signal, timeout:120000, windowsHide:true});
    await fs.rename(result, video);
  } finally {
    await fs.rm(result, {force:true}).catch(() => {});
    await fs.rm(dir, {recursive:true, force:true}).catch(() => {});
  }
}

module.exports = {check, mux, prepareTrack};
