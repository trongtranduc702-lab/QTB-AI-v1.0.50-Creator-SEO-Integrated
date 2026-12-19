#!/usr/bin/env node
'use strict';
const dr=require('../server/services/disaster-recovery');
const cmd=String(process.argv[2]||'list');
try{if(cmd==='create')console.log(JSON.stringify(dr.create({reason:'deploy'}),null,2));else if(cmd==='verify')console.log(JSON.stringify(dr.verify(process.argv[3]),null,2));else console.log(JSON.stringify(dr.list(),null,2));}catch(e){console.error(e.message||e);process.exit(1)}
