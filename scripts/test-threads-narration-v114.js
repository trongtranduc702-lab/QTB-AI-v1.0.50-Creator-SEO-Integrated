'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {cleanTexts,hashes,sceneSeconds,narrationGraph,checkSession}=require('../server/services/threads-narration');
const {composition}=require('../server/services/threads-composition');
test('each scene uses measured voice length, with a readable minimum and a short pause',()=>{
  assert.deepEqual([1.3,2.4,1.1].map(sceneSeconds),[2,2.75,2]);assert.throws(()=>sceneSeconds(0));assert.throws(()=>sceneSeconds(Infinity));assert.throws(()=>sceneSeconds(180));
});
test('voice session rejects reordered, edited, expired and malformed narration',()=>{
  const texts=['Ảnh một','Ảnh hai'],meta={created:1000,hashes:hashes(texts),seconds:[2,2.75]};assert.deepEqual(checkSession(meta,texts,1100),[2,2.75]);
  assert.throws(()=>checkSession(meta,texts.slice().reverse(),1100));assert.throws(()=>checkSession(meta,['Sửa chữ',texts[1]],1100));assert.throws(()=>checkSession(meta,texts,3601001));assert.throws(()=>checkSession({...meta,seconds:[NaN,2]},texts,1100));
});
test('empty, oversized and missing scene text cannot silently produce an unspoken image',()=>{
  assert.throws(()=>cleanTexts(['']));assert.throws(()=>cleanTexts(['a'.repeat(4001)]));assert.throws(()=>cleanTexts(Array(11).fill('ảnh')));assert.throws(()=>cleanTexts(Array(6).fill('a'.repeat(4000))));assert.deepEqual(cleanTexts(['  chữ ảnh  ']),['chữ ảnh']);
});
test('continuous image intervals and padded audio intervals share the same durations',()=>{
  const seconds=[2,2.75,2],plan=composition({durations:seconds,top:12,width:92},3);assert.equal(plan.duration,6.75);assert.match(plan.graph,/gte\(t,0\)\*lt\(t,2\)/);assert.match(plan.graph,/gte\(t,2\)\*lt\(t,4.75\)/);assert.match(plan.graph,/gte\(t,4.75\)\*lt\(t,6.75\)/);
  const audio=narrationGraph(seconds);assert.match(audio,/atrim=duration=2.75/);assert.match(audio,/concat=n=3:v=0:a=1/);assert.throws(()=>composition({durations:Array(10).fill(180)},10));
});
