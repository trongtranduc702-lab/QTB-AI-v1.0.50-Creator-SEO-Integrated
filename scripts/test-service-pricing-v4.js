#!/usr/bin/env node
'use strict';
const assert=require('assert');
const pricing=require('../server/services/service-pricing');
const {getPackage}=require('../server/services/topup-packages');

assert.equal(pricing.COIN_VND(),100,'1 Credit must stay anchored to 100 VND');
assert.equal(pricing.MULTIPLIER(),3.5,'service multiplier must preserve at least 70% API gross margin');

const low=pricing.openAiImageQuote({quality:'low',ratio:'9:16'});
const med=pricing.openAiImageQuote({quality:'medium',ratio:'9:16'});
const square=pricing.openAiImageQuote({quality:'medium',ratio:'1:1'});
const high=pricing.openAiImageQuote({quality:'high',ratio:'9:16'});
assert.deepEqual([low.coins,med.coins,square.coins,high.coins],[5,38,49,151],'GPT Image 2 prices changed unexpectedly');
assert.equal(med.size,'1024x1536');
assert.equal(square.size,'1024x1024');

assert.equal(pricing.openAiTtsQuote(1000).coins,14,'TTS 1k chars should apply the current service margin');
assert.equal(pricing.openAiTtsQuote(2000).coins,28,'TTS scales by characters and service margin');
assert.equal(pricing.elevenTtsQuote(1000).coins,182,'ElevenLabs TTS should use the conservative Starter cost basis');
assert.equal(pricing.vietsubQuote(60).coins,12,'Vietsub 1 minute should apply the service margin');
assert.equal(pricing.vietsubQuote(600).coins,93,'Vietsub 10 minute quote drifted');

assert.equal(pricing.downloadQuote({quality:'1080',count:1}).coins,4);
assert.equal(pricing.downloadQuote({quality:'2160',count:1}).coins,8);
assert.equal(pricing.downloadQuote({quality:'1080',count:1,aspect:'9:16',resize:true}).coins,8);

assert.equal(getPackage('p500').coins,500);
assert.equal(getPackage('p1000').coins,1000);
assert.equal(getPackage('p3000').coins,3000);
assert.equal(getPackage('p5000').coins,5000);
assert.equal(getPackage('p10000').coins,10000);
assert.equal(getPackage('m_basic').coins,900);
assert.equal(getPackage('m_creator').coins,1800);
assert.equal(getPackage('m_pro').coins,2700);

const catalog=pricing.publicCatalog();
assert.equal(catalog.services.image.defaultQuality,'medium');
assert.equal(catalog.services.aiVideo.multiplier,3.5);
assert.equal(pricing.localRenderQuote(60).coins,40,'render fee includes one minute of server processing');
console.log('✅ Service pricing V4 PASS');
