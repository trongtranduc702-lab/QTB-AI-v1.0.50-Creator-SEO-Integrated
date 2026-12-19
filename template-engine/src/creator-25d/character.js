import {kimLimbPose} from './limbs.js';

const ink = '#211d22';
const sourceWidth = 373;
const sourceHeight = 650;
const headPath = 'M40 10 H343 V290 H284 Q258 308 234 314 Q171 339 115 308 Q46 272 40 208Z';
const bodyPath = 'M125 308 L235 306 Q245 331 248 365 Q255 401 241 452 Q240 473 217 485 Q173 498 119 478 Q90 466 81 441 Q82 414 91 385 Q104 345 125 308Z';

function layer(image, clip) {
  const canvas = document.createElement('canvas');
  canvas.width = sourceWidth;
  canvas.height = sourceHeight;
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  ctx.clip(new Path2D(clip));
  ctx.drawImage(image,0,0,sourceWidth,sourceHeight);
  return ctx;
}

function resetFace(ctx) {
  const original = ctx.getImageData(0,0,sourceWidth,sourceHeight);
  const {data} = original;
  // The cream face is shaded horizontally. Sample the two edges of each patch
  // to retain its shading while removing the ink underneath the moving features.
  for (const [left,top,right,bottom] of [[119,147,248,164],[117,180,250,218],[164,235,201,255]]) {
    for (let y=top;y<=bottom;y++) {
      const row=y*sourceWidth;
      for (let x=left+1;x<right;x++) {
        const weight=(x-left)/(right-left);
        for (let channel=0;channel<3;channel++) {
          data[(row+x)*4+channel]=data[(row+left)*4+channel]*(1-weight)+data[(row+right)*4+channel]*weight;
        }
      }
    }
  }
  ctx.putImageData(original,0,0);
}

function tintCoat(ctx, color) {
  const target=color.match(/[\da-f]{2}/gi).map(value=>Number.parseInt(value,16));
  const pixels=ctx.getImageData(0,0,sourceWidth,sourceHeight);
  for (let i=0;i<pixels.data.length;i+=4) {
    const [r,g,b,a]=pixels.data.subarray(i,i+4);
    if (!a || g-r<18 || b-r<12 || g<55) continue;
    const light=(r+g+b)/3-123;
    for (let channel=0;channel<3;channel++) pixels.data[i+channel]=target[channel]+light;
  }
  ctx.putImageData(pixels,0,0);
}

export function createCharacterArt(kim, settings, uploaded) {
  if (uploaded) return {uploaded};
  const head=layer(kim,headPath);
  const body=layer(kim,bodyPath);
  resetFace(head);
  if (settings?.coat) tintCoat(body,settings.coat);
  return {head:head.canvas,body:body.canvas};
}

function line(ctx, points, width) {
  ctx.beginPath();
  ctx.moveTo(points[0].x,points[0].y);
  for (const {x,y} of points.slice(1)) ctx.lineTo(x,y);
  ctx.lineWidth=width;
  ctx.stroke();
}

function limb(ctx,points){
  ctx.strokeStyle='#62606d';
  line(ctx,points,8.6);
  ctx.strokeStyle=ink;
  line(ctx,points,6.3);
}

function oval(ctx,x,y,rx,ry) {
  ctx.beginPath();
  ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);
  ctx.fill();
}

function face(ctx,{emotion,blink,look,speechMouth}) {
  const path=(data,width)=>{
    ctx.lineWidth=width;
    ctx.stroke(new Path2D(data));
  };
  ctx.strokeStyle=ctx.fillStyle=ink;
  const raised=emotion==='surprise'?7:0;
  const focused=emotion==='focus'?5:0;
  path(`M133 ${156-raised-focused} Q148 ${148-raised} 165 ${157-raised+focused} M201 ${157-raised+focused} Q219 ${148-raised} 234 ${156-raised-focused}`,5.5);
  for (const x of [147,217]) {
    if (blink) {
      path(`M${x-17} 190 Q${x} 200 ${x+17} 190`,5);
    } else {
      path(`M${x-22} 188 Q${x} 182 ${x+22} 188`,7);
      oval(ctx,x+4*look,194,10,emotion==='surprise'?14:10);
    }
  }
  if (speechMouth && speechMouth.open>=0.08) {
    oval(ctx,182,244,Math.max(6,speechMouth.width*1.35),3+speechMouth.open*13);
  } else if (emotion==='smile') {
    path('M166 244 Q185 260 202 240',6);
  } else {
    oval(ctx,182,244,14,emotion==='surprise'&&!speechMouth?12:4.5);
  }
}

export function drawCharacter(ctx,art,options) {
  const {tilt=0,hand,flying=0,kick=0}=options;
  ctx.save();
  if (art.uploaded) {
    const image=art.uploaded;
    const scale=Math.min(238/image.naturalWidth,404/image.naturalHeight);
    ctx.translate(190,422);
    ctx.rotate(tilt);
    ctx.drawImage(image,-image.naturalWidth*scale/2,-image.naturalHeight*scale,
      image.naturalWidth*scale,image.naturalHeight*scale);
    ctx.restore();
    return;
  }

  ctx.lineCap=ctx.lineJoin='round';
  ctx.strokeStyle=ctx.fillStyle=ink;
  const pose=kimLimbPose({hand,flying,kick});
  for (const [leg,angle] of [[pose.leftLeg,2.95],[pose.rightLeg,2.95]]) {
    const footAngle=angle+flying*(leg.endAngle-1.5);
    const toe={x:leg.end.x+Math.cos(footAngle)*12,y:leg.end.y+Math.sin(footAngle)*12};
    limb(ctx,[leg.root,leg.joint,leg.end,toe]);
  }
  for (const arm of [pose.leftArm,pose.rightArm]) {
    limb(ctx,[arm.root,arm.joint,arm.end,arm.hand]);
    ctx.fillStyle='#62606d';
    oval(ctx,arm.hand.x,arm.hand.y,8.7,8.7);
    ctx.fillStyle=ink;
    oval(ctx,arm.hand.x,arm.hand.y,7.6,7.6);
  }
  ctx.transform(.66,0,0,.66,69,5);
  ctx.drawImage(art.body,0,0);
  ctx.translate(193,299);
  ctx.rotate(tilt);
  ctx.translate(-193,-299);
  ctx.drawImage(art.head,0,0);
  face(ctx,options);
  ctx.restore();
}
