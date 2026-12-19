#!/usr/bin/env node
"use strict";
const fs=require("fs"), path=require("path"), crypto=require("crypto");
const root=path.join(__dirname,".."); const pkg=require("../package.json");
const required=["server/index.js","server/data/db.js","server/migrations/index.js","public/index.html","public/sw.js","public/release-manager.html","public/publish.html","server/services/release-manager.js","server/services/publish-center.js","server/services/lts-platform.js","desktop/windows/APPLY-UPDATE.ps1",".env.example",".env.production.example"];
const missing=required.filter(f=>!fs.existsSync(path.join(root,f)));
if(missing.length){console.error("❌ Thiếu file release:",missing.join(", "));process.exit(1);}
if(!/^\d+\.\d+\.\d+$/.test(pkg.version)){console.error("❌ package version không phải semver:",pkg.version);process.exit(1);}
const lock=JSON.parse(fs.readFileSync(path.join(root,"package-lock.json"),"utf8"));
if(lock.packages && lock.packages[""] && lock.packages[""].version!==pkg.version){console.error("❌ package-lock version lệch package.json");process.exit(1);}
const digest=crypto.createHash("sha256").update(fs.readFileSync(path.join(root,"package-lock.json"))).digest("hex").slice(0,16);
console.log(`✅ Release ${pkg.version} hợp lệ. lock=${digest}`);
