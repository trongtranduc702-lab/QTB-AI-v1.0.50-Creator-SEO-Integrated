#!/usr/bin/env node
'use strict';
const pv=require('../server/services/production-validation');
const full=process.argv.includes('--suite')||process.argv.includes('--full');const r=full?pv.suite():pv.quick();console.log(JSON.stringify(r,null,2));if(r.verdict==='FAIL')process.exit(1);if(process.platform!=='win32')console.log('ℹ️ Windows-native steps are intentionally not marked PASS on this platform. Run desktop/windows/PRODUCTION-VALIDATION-WINDOWS.ps1 on Windows for final validation.');
