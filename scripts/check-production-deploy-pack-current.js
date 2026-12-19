#!/usr/bin/env node
'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),pkg=require('../package.json');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
assert(/^1\.0\.\d+$/.test(pkg.version));
for(const f of ['deploy/production/core.env.example','deploy/production/worker.env.example','deploy/production/nginx-core.conf.template','deploy/production/nginx-worker.conf.template','deploy/systemd/qtb-core.service','deploy/systemd/qtb-worker.service'])assert(fs.existsSync(path.join(root,f)),f);
const compose=read('docker-compose.yml');assert(compose.includes(`qtb-ai:${pkg.version}`));assert(!compose.includes('qtb-ai:3.20.0'));
const core=read('deploy/systemd/qtb-core.service'),worker=read('deploy/systemd/qtb-worker.service');assert(core.includes('[Unit]')&&core.includes('ExecStart='));assert(worker.includes('[Unit]')&&worker.includes('ExecStart='));
console.log(`Production deploy pack ${pkg.version}: PASS`);
