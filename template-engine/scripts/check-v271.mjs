import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createRequire} from 'node:module';

const root=resolve(new URL('..',import.meta.url).pathname);
const out=mkdtempSync(join(tmpdir(),'qtb-v271-'));
try{
  const files=[
    'types.ts','presets.ts','quality-planner.ts','quality.ts','scene-composer.ts','media-intelligence.ts','storyboard-qa.ts','audio-director.ts','visual-consistency.ts','smart-rerender.ts','studio.ts','production-plan.ts','timeline-editor.ts','preview-player.ts','export-presets.ts','render-validation.ts'
  ].map((name)=>join(root,'src/templates/creative/ai-video',name));
  execFileSync('tsc',[...files,'--outDir',out,'--module','commonjs','--target','es2022','--moduleResolution','node','--esModuleInterop','--skipLibCheck','--strict','--lib','es2022,dom'],{stdio:'inherit'});
  const require=createRequire(import.meta.url);
  const production=require(join(out,'production-plan.js'));
  const timelineApi=require(join(out,'timeline-editor.js'));
  const validation=require(join(out,'render-validation.js'));
  const plan=production.buildAiVideoProductionPlan([
    'Ba giây đầu cần một hook rõ và dễ đọc.',
    'Scene tiếp theo giải thích bằng visual khác thay vì lặp card.',
    'Kết thúc bằng một điểm chính ngắn gọn.'
  ]);
  const timeline=timelineApi.createTimelineState(plan.scenes.map((scene)=>({sceneIndex:scene.index,durationFrames:90})),30);
  const social=validation.validateCreatorRender({plan,timeline,exportPreset:'tiktok'});
  const master=validation.validateCreatorRender({plan,timeline,exportPreset:'master'});
  console.log('\nQTB Creator v2.71 Render Validation');
  console.table([
    {preset:'TikTok',score:social.score,passed:social.passed,duration:social.metadata.durationSec,targetFrames:social.metadata.targetFrames,errors:social.findings.filter((x)=>x.severity==='error').length,warnings:social.findings.filter((x)=>x.severity==='warning').length},
    {preset:'Master 60fps',score:master.score,passed:master.passed,duration:master.metadata.durationSec,targetFrames:master.metadata.targetFrames,errors:master.findings.filter((x)=>x.severity==='error').length,warnings:master.findings.filter((x)=>x.severity==='warning').length},
  ]);
  const errors=[...social.findings,...master.findings].filter((x)=>x.severity==='error');
  if(errors.length){for(const error of errors)console.error(`ERROR ${error.id}: ${error.message}`);process.exitCode=1;} else console.log('Hard render-contract failures: 0');
  console.log('Note: v2.71 validates render timing/metadata contract locally. A full Remotion encode still requires installed project dependencies.');
}finally{rmSync(out,{recursive:true,force:true});}
