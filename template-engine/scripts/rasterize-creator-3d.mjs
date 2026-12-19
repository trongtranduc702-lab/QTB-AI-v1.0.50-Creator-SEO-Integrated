import {chromium} from 'playwright';
import {mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';

const stageOrigin='http://creator-stage.invalid';
const renderHoldFrame=54;
const frameName=(frame,extension)=>String(frame).padStart(3,'0')+'.'+extension;

export async function rasterizeCreator3d({inputProps,serveUrl,projectRoot,browserExecutable}) {
  const browser=await chromium.launch({
    ...(browserExecutable?{executablePath:browserExecutable}:{}),
    args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
  });
  try {
    const page=await browser.newPage();
    const publicDir=path.join(serveUrl,'public');
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==stageOrigin)return route.abort();
      if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><canvas></canvas>'});
      const files={
        '/src/CreatorSkillThree.mjs':path.join(projectRoot,'src','CreatorSkillThree.mjs'),
        '/public/js/vendor/qtb-motion-3d-deps.mjs':path.resolve(projectRoot,'../public/js/vendor/qtb-motion-3d-deps.mjs'),
      };
      if(files[url.pathname])return route.fulfill({path:files[url.pathname],contentType:'text/javascript'});
      if(/^\/creator-storyboard\/scene-\d+\.(jpg|png)$/.test(url.pathname)){
        return route.fulfill({path:path.join(publicDir,url.pathname.slice(1)),contentType:url.pathname.endsWith('.png')?'image/png':'image/jpeg'});
      }
      return route.abort();
    });
    await page.goto(stageOrigin);
    const {scene3d:mode,layout,colors}=inputProps.style;
    const wide=inputProps.orientation==='16:9';
    const product=layout==='product';
    const journal=layout==='journal';
    const paper=mode==='paper-diorama';
    const width=paper?(wide?1080:996):wide?(product?660:575):Math.round(720*(journal?.84:.89));
    const height=paper?(wide?705:975):wide?(product?470:500):Math.round(1280*(product?.49:journal?.39:.43));
    const extension=paper?'jpg':'png';
    const countFrames=scene=>paper?scene.durationFrames:Math.min(renderHoldFrame+1,scene.durationFrames);
    const totalFrames=inputProps.scenes.reduce((total,scene)=>total+countFrames(scene),0);
    let captured=0;
    let lastProgress=0;
    for(const [index,scene] of inputProps.scenes.entries()){
      const directory='creator-storyboard/three-'+index;
      await mkdir(path.join(publicDir,directory),{recursive:true});
      const lastFrame=countFrames(scene)-1;
      await page.evaluate(async ({mode,colors,width,height,imageUrl})=>{
        const {createSkillStage}=await import('/src/CreatorSkillThree.mjs');
        const canvas=document.createElement('canvas');
        canvas.width=width;
        canvas.height=height;
        window.qtbStage={canvas,scene:await createSkillStage({canvas,width,height,mode,colors,imageUrl})};
      },{mode,colors,width,height,imageUrl:scene.imageSrc?'/'+scene.imageSrc:null});
      try {
        for(let first=0;first<=lastFrame;first+=8){
          const end=Math.min(first+8,lastFrame+1);
          const rasters=await page.evaluate(({first,end,lastFrame,extension})=>{
            const {scene,canvas}=window.qtbStage;
            const frames=[];
            for(let frame=first;frame<end;frame++){
              const progress=frame/Math.max(1,lastFrame);
              scene.draw((1-Math.cos(Math.PI*progress))/2);
              frames.push(canvas.toDataURL(extension==='jpg'?'image/jpeg':'image/png',.95).split(',')[1]);
            }
            return frames;
          },{first,end,lastFrame,extension});
          await Promise.all(rasters.map((raster,i)=>writeFile(path.join(publicDir,directory,frameName(first+i,extension)),Buffer.from(raster,'base64'))));
          captured+=end-first;
          const progress=8+Math.floor(19*captured/totalFrames);
          if(progress>lastProgress){
            console.log(JSON.stringify({progress}));
            lastProgress=progress;
          }
        }
      } finally {
        await page.evaluate(()=>{window.qtbStage.scene.dispose();delete window.qtbStage;});
      }
      scene.frames3d={directory,lastFrame,extension};
    }
  } finally {
    await browser.close();
  }
}

export {renderHoldFrame};
