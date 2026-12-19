import {DURATION, beats} from './timing.js';

export const actionSeconds = {inspect:6.5, touch:7.5, portal:DURATION};

export function planShots(action, durationFrames, fps, cues) {
  const voiceFrame = second => Math.round(second * fps);
  const timedStation = shot => {
    if (!cues || action==='inspect') return shot;
    const margin = Math.max(4,Math.round((shot.to-shot.from)*0.13));
    const keys = [{frame:shot.from,time:shot.start}];
    const events = [['touch',beats.touch],['light',beats.flare]];
    if (action==='portal') events.push(['portal',beats.portalOpen]);
    for (const [cue,time] of events) {
      const frame = voiceFrame(cues[cue]);
      if (frame >= Math.max(shot.from+margin,keys.at(-1).frame+4) && frame <= shot.to-margin) keys.push({frame,time,cue});
    }
    if (keys.length===1) return shot;
    keys.push({frame:shot.to,time:shot.end});
    const rates = keys.slice(1).map((key,i)=>(key.time-keys[i].time)/(key.frame-keys[i].frame));
    for (const [index,key] of keys.entries()) {
      const left = rates[index-1] ?? rates[0];
      const right = rates[index] ?? rates.at(-1);
      key.slope = 2*left*right/(left+right);
    }
    shot.keys = keys;
    shot.portalCue = keys.some(key=>key.cue==='portal' || key.cue==='light');
    return shot;
  };
  if (action !== 'portal') {
    return [timedStation({name:'station', from:0, to:durationFrames, start:0, end:actionSeconds[action]})];
  }
  const base = Math.min(DURATION, durationFrames / fps);
  const extra = Math.min(durationFrames / fps - base, 12);
  const proposedOrbit = voiceFrame(cues?.orbit);
  const orbitStart = proposedOrbit >= durationFrames*0.36 && proposedOrbit <= durationFrames*0.83
    ? proposedOrbit : Math.round((beats.space / DURATION * base + 0.62 * extra) * fps);
  return [
    timedStation({name:'station', from:0, to:orbitStart, start:0, end:beats.space}),
    {name:'orbit', from:orbitStart, to:durationFrames, start:beats.space, end:DURATION},
  ];
}

export function sampleShot(shots, frame, fps) {
  const {name,from,to,start,end,keys,portalCue} = shots.find(shot => frame < shot.to);
  const elapsed = (frame - from) / fps;
  if (!keys) return {shot:name,time:start + (end - start) * (frame - from) / (to - from),elapsed};

  // The shared slope at each cue keeps the camera velocity continuous as gestures are retimed.
  const next = keys.findIndex(key=>frame<key.frame);
  const left = keys[next-1];
  const right = keys[next];
  const length = right.frame-left.frame;
  const u = (frame-left.frame)/length;
  const time = left.time+(right.time-left.time)*(3-2*u)*u*u +
    length*u*(1-u)*(left.slope*(1-u)-right.slope*u);
  return {shot:name,time,elapsed,portalCue};
}

export function captionPages(text) {
  const lines = [];
  for (const word of String(text || '').trim().split(/\s+/u).filter(Boolean)) {
    const line = lines.at(-1);
    if (line && line.length + 1 + word.length <= 29) lines[lines.length - 1] = line + ' ' + word;
    else lines.push(word);
  }
  const pages = [];
  for (let offset = 0; offset < lines.length;) {
    // Keep a short overflow with its preceding line instead of giving it a screen of its own.
    const count = lines.length - offset === 3 && lines.at(-1).length < 14 ? 1 : 2;
    const page = lines.slice(offset, offset + count);
    if (page.length === 2 && page[1].length < 14) {
      const words = page.join(' ').split(' ');
      for (let i = 1; i < words.length; i++) {
        const left = words.slice(0,i).join(' ');
        const right = words.slice(i).join(' ');
        if (left.length <= 29 && right.length <= 29 && Math.abs(left.length - right.length) < Math.abs(page[0].length - page[1].length)) {
          page[0] = left;
          page[1] = right;
        }
      }
    }
    pages.push(page);
    offset += count;
  }
  return pages;
}
