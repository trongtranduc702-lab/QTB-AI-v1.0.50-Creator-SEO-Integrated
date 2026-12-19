'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {buildCaptions,karaokeText}=require('../server/services/caption-audio-sync');
test('real delays and unequal word durations retained, long silence splits cues',()=>{
 const r=buildCaptions({words:[{word:'Xin',start:.3,end:.55},{word:'chào',start:.75,end:1.4},{word:'bạn.',start:2.1,end:2.8}]},3);
 a.equal(r.precision,'word');a.equal(r.cues.length,2);a.equal(r.cues[0].start,.3);a.equal(r.cues[0].end,1.4);
 a.equal(karaokeText(r.cues[0],x=>x),'{\\k25}Xin {\\k20}\\h{\\k65}chào');
});
test('preview boundary clips last word and discards words beyond output',()=>{
 const r=buildCaptions({words:[{word:'A',start:.1,end:1},{word:'B',start:1.2,end:3},{word:'C',start:4,end:5}]},2);
 a.equal(r.cues.at(-1).end,2);a.ok(!r.cues.map(c=>c.text).join(' ').includes('C'));
});
test('segment-only recognition never fabricates per-word karaoke',()=>{
 const r=buildCaptions({segments:[{start:.5,end:2,text:'Xin chào'}]},3);a.equal(r.precision,'segment');a.equal(karaokeText(r.cues[0],x=>x),'Xin chào');
});
test('invalid intervals removed and overlapping timestamps normalized',()=>{
 const r=buildCaptions({words:[{word:'B',start:.8,end:2},{word:'A',start:0,end:1},{word:'X',start:NaN,end:8},{word:'Z',start:3,end:2}]},3);
 a.equal(r.cues[0].words[1].start,1);a.equal(r.cues[0].text,'A B');
});
test('no speech and empty input do not produce invented captions',()=>{
 a.equal(buildCaptions({segments:[{start:0,end:1,text:'noise',no_speech_prob:.99}]},2).cues.length,0);
 a.equal(buildCaptions({},2).cues.length,0);a.throws(()=>buildCaptions({},NaN));
});
test('caption chunking limits long sentences and preserves Vietnamese',()=>{
 const r=buildCaptions({words:Array.from({length:17},(_,i)=>({word:'tiếng',start:i*.2,end:i*.2+.1}))},5);
 a.deepEqual(r.cues.map(c=>c.words.length),[8,8,1]);a.match(r.cues[0].text,/tiếng/);
});
