const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');
const { _test } = require('../server/services/vietsub-processor');

const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qtb-tts-sync-'));

function run(args) {
  const r = spawnSync(ffmpeg, args, { encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(r.stderr || 'ffmpeg failed');
}

try {
  const srt = [
    '1',
    '00:00:01,000 --> 00:00:03,000',
    'Xin chào.',
    '',
    '2',
    '00:00:05,000 --> 00:00:07,500',
    'Đây là câu thứ hai.'
  ].join('\n');
  const cues = _test.parseSubtitleCues(srt);
  if (cues.length !== 2) throw new Error(`Expected 2 cues, got ${cues.length}`);
  if (Math.abs(cues[0].start - 1) > 0.001 || Math.abs(cues[1].end - 7.5) > 0.001) throw new Error('Timestamp parse mismatch');

  const a1 = path.join(tmp, 'a1.mp3');
  const a2 = path.join(tmp, 'a2.mp3');
  run(['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.8', '-c:a', 'libmp3lame', a1]);
  run(['-y', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=1.4', '-c:a', 'libmp3lame', a2]);

  const out = _test.assembleTimedNarration([
    { ...cues[0], audioPath: a1 },
    { ...cues[1], audioPath: a2 }
  ], tmp, 9.0);
  const duration = _test.probeMediaDurationSec(out);
  if (Math.abs(duration - 9.0) > 0.12) throw new Error(`Narration duration ${duration} != 9.0`);

  console.log(`TTS sync test OK: ${cues.length} cues, output ${duration.toFixed(3)}s`);
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
}
