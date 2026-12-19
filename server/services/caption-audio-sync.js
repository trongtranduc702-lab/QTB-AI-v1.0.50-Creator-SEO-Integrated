'use strict';
// Build captions only from measured recognition timestamps; never invent word timing.
function timedRows(rows, duration, wordMode) {
  let end=0;
  return (Array.isArray(rows)?rows:[]).filter(x=>x&&Number.isFinite(x.start)&&Number.isFinite(x.end)&&x.end>x.start)
    .slice().sort((a,b)=>a.start-b.start).flatMap(x=>{
      const start=Math.max(0,end,x.start),stop=Math.min(duration,x.end);
      const text=String((wordMode?x.word:x.text)||'').replace(/[\r\n]+/g,' ').trim();
      if(!text||stop<=start||(!wordMode&&Number(x.no_speech_prob)>.8))return [];
      end=stop;return [{start,end:stop,text}];
    });
}
function buildCaptions(transcript,duration){
  if(!Number.isFinite(duration)||duration<=0)throw Error('Thời lượng video không hợp lệ.');
  const words=timedRows(transcript?.words,duration,true);
  if(!words.length)return {precision:'segment',cues:timedRows(transcript?.segments,duration,false)};
  const cues=[];let group=[];
  function flush(){if(!group.length)return;cues.push({start:group[0].start,end:group.at(-1).end,text:group.map(w=>w.text).join(' '),words:group});group=[];}
  for(const word of words){
    if(group.length&&(group.length>=8||word.start-group.at(-1).end>.5||word.end-group[0].start>4))flush();
    group.push(word);if(/[.!?…]$/.test(word.text))flush();
  }
  flush();return {precision:'word',cues};
}
function karaokeText(item,escape){
  if(!Array.isArray(item.words)||!item.words.length)return escape(item.text);
  let cursor=0;
  return item.words.map(w=>{
    const start=Math.max(cursor,Math.round((w.start-item.start)*100));
    const end=Math.max(start+1,Math.round((w.end-item.start)*100));
    const gap=start-cursor;cursor=end;
    return (gap>0?`{\\k${gap}}\\h`:'')+`{\\k${end-start}}${escape(w.text)}`;
  }).join(' ');
}
module.exports={buildCaptions,karaokeText};
