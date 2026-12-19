#!/usr/bin/env node
'use strict';
const assert=require('assert');
const {editable,mount}=require('../public/js/qtb-mobile-focus');
function setup(){
 const doc=new EventTarget(),win=new EventTarget(),media=new EventTarget(),vv=new EventTarget(),classes=new Set(),styles=new Map(),frames=new Map();let seq=0,scrollCalls=0;
 media.matches=true;vv.height=844;vv.offsetTop=0;win.visualViewport=vv;win.innerWidth=390;win.innerHeight=844;win.matchMedia=()=>media;win.requestAnimationFrame=f=>{frames.set(++seq,f);return seq};win.cancelAnimationFrame=id=>frames.delete(id);win.scrollTo=win.scrollBy=()=>{scrollCalls++};
 doc.activeElement=null;doc.body={classList:{toggle:(k,on)=>on?classes.add(k):classes.delete(k)}};doc.documentElement={style:{setProperty:(k,v)=>styles.set(k,v)}};
 const api=mount({win,doc});
 const flush=()=>{const fs=[...frames.values()];frames.clear();fs.forEach(f=>f())};
 return{doc,win,vv,classes,styles,api,flush,get scrollCalls(){return scrollCalls}};
}
const x=setup();
assert.equal(x.api.getState().keyboardOpen,false);
x.doc.activeElement={tagName:'TEXTAREA'};x.doc.dispatchEvent(new Event('focusin'));x.flush();
assert.ok(x.classes.has('qubi-input-active'),'Qubi input mode should engage on mobile editable focus');
assert.ok(!x.classes.has('qtb-mobile-keyboard-open'),'focus alone is not enough to claim keyboard open');
x.vv.height=760;x.vv.dispatchEvent(new Event('resize'));x.flush();assert.ok(!x.classes.has('qtb-mobile-keyboard-open'),'small Safari chrome resize must not look like keyboard');
x.vv.height=500;x.vv.dispatchEvent(new Event('resize'));x.flush();
assert.ok(x.classes.has('qtb-mobile-keyboard-open'),'large visual viewport loss while editing should detect keyboard');
assert.equal(x.styles.get('--qtb-visual-height'),'500px');assert.equal(x.styles.get('--qtb-keyboard-height'),'344px');
assert.equal(x.scrollCalls,0,'mobile focus helper must never force scroll');
x.doc.activeElement={tagName:'BUTTON'};x.doc.dispatchEvent(new Event('focusout'));x.flush();
assert.ok(!x.classes.has('qubi-input-active'));assert.ok(!x.classes.has('qtb-mobile-keyboard-open'));
assert.ok(editable({tagName:'DIV',isContentEditable:true}));assert.ok(!editable({tagName:'INPUT',type:'file'}));
console.log('✅ v10.30 visualViewport keyboard detection + no-scroll PASS');
