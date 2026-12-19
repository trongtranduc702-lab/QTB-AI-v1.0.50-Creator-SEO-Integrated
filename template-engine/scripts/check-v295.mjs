import fs from 'node:fs';import path from 'node:path';import {spawnSync} from 'node:child_process';
const root=process.cwd();const required=['Dockerfile','docker-compose.yml','.dockerignore','.env.docker.example','scripts/docker-api.mjs','scripts/docker-healthcheck.mjs'];
for(const f of required)if(!fs.existsSync(path.join(root,f)))throw new Error(`Missing ${f}`);
const pkg=JSON.parse(fs.readFileSync('package.json','utf8'));if(pkg.version!=='2.95.0')throw new Error(`package version ${pkg.version}`);if(!pkg.scripts['docker:check'])throw new Error('Missing docker:check script');
for(const f of ['scripts/docker-api.mjs','scripts/docker-healthcheck.mjs']){const r=spawnSync(process.execPath,['--check',f],{stdio:'inherit'});if(r.status!==0)process.exit(r.status??1)}
const compose=fs.readFileSync('docker-compose.yml','utf8');for(const s of ['api:','worker:','qtb-media:','qtb-videos:','healthcheck:'])if(!compose.includes(s))throw new Error(`Compose missing ${s}`);
const dockerfile=fs.readFileSync('Dockerfile','utf8');for(const s of ['node:22-bookworm-slim','ffmpeg','chromium','USER node','tini'])if(!dockerfile.includes(s))throw new Error(`Dockerfile missing ${s}`);
console.log('v2.95 Docker deploy checks passed');
