'use strict';

// Central render profile for Creator Studio.
// Preview stays fast enough for editing; final exports use full social-ready 1080p.
const VERSION = 'camera-presets-v5';

function ratioSize(ratio, preview = false) {
  if (preview) {
    if (ratio === '16:9') return [1280, 720];
    if (ratio === '1:1') return [1080, 1080];
    if (ratio === '4:5') return [864, 1080];
    return [720, 1280];
  }
  if (ratio === '16:9') return [1920, 1080];
  if (ratio === '1:1') return [1080, 1080];
  if (ratio === '4:5') return [1080, 1350];
  return [1080, 1920];
}

function x264Args({preview = false} = {}) {
  return [
    '-c:v', 'libx264',
    '-preset', preview ? 'veryfast' : 'medium',
    '-crf', preview ? '22' : '18',
    '-r', '30',
    '-pix_fmt', 'yuv420p',
    '-profile:v', 'high',
    '-level:v', '4.1',
  ];
}

function audioArgs({preview = false} = {}) {
  return ['-c:a', 'aac', '-b:a', preview ? '160k' : '192k', '-ar', '48000', '-ac', '2'];
}

const SOCIAL_LOUDNESS_FILTER = 'loudnorm=I=-16:TP=-1.5:LRA=11';

module.exports = {VERSION, ratioSize, x264Args, audioArgs, SOCIAL_LOUDNESS_FILTER};
