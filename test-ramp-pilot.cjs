// Test-only player input, not part of the game: position down the face,
// identify a real approaching reflected shoulder, carve up, and buffer
// a single release. A terminal bank is approached along the line.
function rampPilot(section='wedge'){
 let stage=section==='closeout'?'closeout':'out',armed=false;
 return (r,c={})=>{
  if(r.air||r.crash||r.phase&&r.phase!=='ride'||armed&&r.launchDiagnostics)return c;
  const l=r.sea.lip(r.z),off=r.x-l.x;
  if(stage==='closeout'){
   if(r.rampType==='closeout'&&r.ramp>=0&&!armed){c.lip=true;armed=true;}
   return c;
  }
  if(stage==='out'){
   if(off<7.25){c.steer=.50;return c;}
   stage='wait';
  }
  if(stage==='wait'){
   const z=r.z+4.2,ahead=r.sea.launchRamp(r.sea.ridge(z)+6.35,z),here=r.sea.launchRamp(l.x+6.35,r.z);
   if(ahead.side>.52||here.side>.45){stage='carve';armed=true;c.lip=true;}
  }
  if(stage==='carve'){
   c.steer=-1;if(r.lip<.15)c.lip=true;
  }
  return c;
 };
}
module.exports={rampPilot};
