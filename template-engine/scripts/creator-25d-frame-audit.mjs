import {spawn} from 'node:child_process';
import {once} from 'node:events';

const side = 64;
const size = side * side;

// Read small luminance frames from the encoded video. Exclude the caption band from motion checks.
export async function auditCreatorFrames(file, expectedFrames, cuts) {
  const decoder = spawn(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-v', 'error', '-xerror', '-i', file, '-map', '0:v:0', '-an',
    '-vf', 'scale=64:80:flags=area,crop=64:64:0:0', '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1',
  ], {stdio:['ignore','pipe','inherit'], windowsHide:true});
  const completed = once(decoder, 'close');
  const pixelFrames = [Buffer.allocUnsafe(size), Buffer.allocUnsafe(size)];
  const metrics = [];
  let bytes = 0;
  for await (const chunk of decoder.stdout) {
    for (let offset = 0; offset < chunk.length;) {
      const current = pixelFrames[metrics.length % 2];
      const take = Math.min(size - bytes, chunk.length - offset);
      chunk.copy(current, bytes, offset, offset + take);
      bytes += take;
      offset += take;
      if (bytes !== size) continue;
      const previous = pixelFrames[(metrics.length + 1) % 2];
      let sum = 0;
      let difference = 0;
      let high = 0;
      for (let i = 0; i < size; i++) {
        sum += current[i];
        high += Number(current[i] > 55);
        if (metrics.length) difference += Math.abs(current[i] - previous[i]);
      }
      metrics.push({mean:sum / size, difference:difference / size, highlighted:high / size});
      bytes = 0;
    }
  }
  const [code] = await completed;
  if (code !== 0 || bytes || metrics.length !== expectedFrames) throw Error('Video 2.5D xuất thiếu hoặc lỗi khung hình.');

  const dark = [];
  const bright = [];
  const flashes = [];
  const motionSpikes = [];
  let nearDuplicates = 0;
  let longestHold = 1;
  let largestJump = {frame:0, difference:0};
  let hold = 1;
  for (const [i, {mean, difference, highlighted}] of metrics.entries()) {
    if (mean < 11 && highlighted < 0.002) dark.push(i);
    if (mean > 245) bright.push(i);
    if (i === 0) continue;
    if (!cuts.has(i) && difference > largestJump.difference) largestJump = {frame:i, difference};
    if (difference < 0.14 && !cuts.has(i)) {
      nearDuplicates++;
      hold++;
      longestHold = Math.max(longestHold, hold);
    } else hold = 1;

    const next = metrics[i + 1];
    if (!next || cuts.has(i) || cuts.has(i + 1)) continue;
    const adjacentMotion = Math.max(metrics[i - 1].difference, next.difference);
    if (difference > Math.max(9, adjacentMotion * 2.4)) motionSpikes.push(i);
    const change = mean - metrics[i - 1].mean;
    const recovery = next.mean - mean;
    if (Math.abs(change) >= 16 && Math.abs(recovery) >= 16 && Math.abs(change + recovery) < 10) flashes.push(i);
  }
  return {frames:metrics.length, nearDuplicates, longestHold, largestJump, dark, bright, flashes, motionSpikes};
}
