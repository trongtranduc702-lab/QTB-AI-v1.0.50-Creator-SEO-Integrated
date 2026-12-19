const armLengths = [62,64];
const legLengths = [55,56];
const leftShoulder = {x:146,y:222};
const rightShoulder = {x:222,y:224};
const leftHip = {x:154,y:317};
const rightHip = {x:207,y:317};
const leftHand = {x:120,y:294,extension:0};
export const idleRightHand = {x:276,y:209,extension:0};

function step(point, angle, length) {
  return {x:point.x+Math.cos(angle)*length,y:point.y+Math.sin(angle)*length};
}

function turn(from, to, amount) {
  const difference = to-from;
  return from+Math.atan2(Math.sin(difference),Math.cos(difference))*amount;
}

function articulated(root, target, lengths, bend, flying, flightAngles) {
  const [upper,lower] = lengths;
  const dx = target.x-root.x;
  const dy = target.y-root.y;
  const distance = Math.min(upper+lower-0.001,Math.max(Math.abs(upper-lower)+0.001,Math.hypot(dx,dy)));
  const axis = Math.atan2(dy,dx);
  const angle = axis + bend*Math.acos((upper**2+distance**2-lower**2)/(2*upper*distance));
  const baseJoint = step(root,angle,upper);
  const baseEnd = step(root,axis,distance);
  const lowerAngle = Math.atan2(baseEnd.y-baseJoint.y,baseEnd.x-baseJoint.x);
  const joint = step(root,turn(angle,flightAngles[0],flying),upper);
  // Use the authored bend direction, even when the shorter rotation changes during release.
  const endAngle = lowerAngle+(flightAngles[1]-lowerAngle)*flying;
  return {root,joint,end:step(joint,endAngle,lower),endAngle};
}

function arm(root, target, bend, flying, angles) {
  const direction = Math.atan2(target.y-root.y,target.x-root.x);
  const reach = 7+15*target.extension;
  const wrist = step(target,direction,-reach);
  const pose = articulated(root,wrist,armLengths,bend,flying,angles);
  const handAngle = direction+(pose.endAngle-direction)*flying;
  const extension = target.extension*(1-flying);
  return {...pose,hand:{...step(pose.end,handAngle,7+15*extension),angle:handAngle,extension}};
}

export function kimLimbPose({hand=idleRightHand, flying=0, kick=0}) {
  const wave = Math.max(-1,Math.min(1,kick));
  return {
    leftArm:arm(leftShoulder,leftHand,1,flying,[2.34+wave*0.13,-1.18-wave*0.16]),
    rightArm:arm(rightShoulder,hand,-1,flying,[0.82-wave*0.14,2*Math.PI-1.96+wave*0.15]),
    leftLeg:articulated(leftHip,{x:130,y:418},legLengths,1,flying,[2.30+wave*0.14,0.62-wave*0.20]),
    rightLeg:articulated(rightHip,{x:182,y:418},legLengths,1,flying,[0.76+wave*0.13,2.39-wave*0.20]),
  };
}
