import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import ts from '/opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript/lib/typescript.js';
const root=process.cwd();
const must=['src/templates/creative/ai-video/creator-studio-ui.ts','src/templates/creative/ai-video/CreatorStudioWorkspace.tsx','CREATOR-UI-3.00.md','Dockerfile','docker-compose.yml','.env.docker.example'];
for(const file of must){if(!fs.existsSync(path.join(root,file)))throw new Error(`missing ${file}`)}
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
const lock=JSON.parse(fs.readFileSync(path.join(root,'package-lock.json'),'utf8'));
if(pkg.version!=='3.0.0'||lock.version!=='3.0.0'||lock.packages?.['']?.version!=='3.0.0') throw new Error('package/lock version mismatch');
if(!pkg.scripts['check:v300']) throw new Error('missing check:v300');
const studioFile=path.join(root,'src/templates/creative/ai-video/CreatorStudioWorkspace.tsx');
const source=fs.readFileSync(studioFile,'utf8');
for(const token of ['Tạo video từ ý tưởng','Template','CreatorEditorWorkspace','qv3-rail','@media(max-width:760px)','onGenerateVideo']) if(!source.includes(token)) throw new Error(`UI contract missing ${token}`);
const transpiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},reportDiagnostics:true,fileName:studioFile});
const syntaxErrors=(transpiled.diagnostics??[]).filter((d)=>d.category===ts.DiagnosticCategory.Error);
if(syntaxErrors.length){for(const d of syntaxErrors) console.error(ts.flattenDiagnosticMessageText(d.messageText,'\n')); throw new Error('TSX syntax check failed');}
const modelFiles=['src/templates/creative/ai-video/creator-studio-ui.ts','src/templates/creative/ai-video/types.ts','src/templates/creative/ai-video/creator-workflow.ts'];
const tsc=spawnSync('tsc',['--noEmit','--target','ES2022','--module','ES2022','--moduleResolution','bundler',...modelFiles,'--skipLibCheck','--pretty','false'],{stdio:'inherit'});if(tsc.status!==0)process.exit(tsc.status??1);
const aiRoot=path.join(root,'src/templates/creative/ai-video');let checked=0;const missing=[];
for(const name of fs.readdirSync(aiRoot).filter((n)=>/\.(ts|tsx)$/.test(n))){const text=fs.readFileSync(path.join(aiRoot,name),'utf8');for(const m of text.matchAll(/from\s+['"](\.\/.+?)['"]/g)){checked++;const base=path.resolve(aiRoot,m[1]);if(!['.ts','.tsx','/index.ts','/index.tsx'].some((s)=>fs.existsSync(base+s)))missing.push(`${name}: ${m[1]}`)}}
if(missing.length)throw new Error(`missing relative imports:\n${missing.join('\n')}`);
const compose=fs.readFileSync(path.join(root,'docker-compose.yml'),'utf8');for(const token of ['api:','worker:','healthcheck:'])if(!compose.includes(token))throw new Error(`Docker compose regression: ${token}`);
const dockerfile=fs.readFileSync(path.join(root,'Dockerfile'),'utf8');for(const token of ['node:22-bookworm-slim','ffmpeg','chromium','USER node'])if(!dockerfile.includes(token))throw new Error(`Dockerfile regression: ${token}`);
console.log(`v3.00 Creator Studio checks passed; ${checked} relative imports checked`);
