// One physical walker. The saved-view eye is never used as a chase camera.
import * as T from './three.module.min.js';
import {createRobot} from './robot.js';
const TAU=Math.PI*2,clamp=T.MathUtils.clamp,smooth=T.MathUtils.smoothstep;
const damp=(a,b,rate,dt)=>a+(b-a)*(1-Math.exp(-rate*dt));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const RANGE=2.83, PITCH=-.265;
const mix=T.MathUtils.lerp;
const WALK_STRIDE=1.12,RUN_STRIDE=2.80,PUSH=.23;
// One running stride, in local metres. At u=0 the foot touches down.
// Columns: cycle, ankle Z, sole clearance, pitch in radians, and the
// three derivatives per cycle for a continuous cubic return path.
const toeZ=angle=>.1515*(1-Math.cos(angle))+.0835*Math.sin(angle);
const recovery=[
  [PUSH,-.236+PUSH*RUN_STRIDE-toeZ(.82),0,-.82,1.90,.32,-5.80],
  [.305, .411,.089,-1.16, .71,1.75,-3.35],
  [.375, .403,.222,-1.32,-.78,1.65,-.90],
  [.459, .302,.303,-1.32,-1.58,0,1.18],
  [.543, .168,.255,-1.16,-1.78,-1.06,2.80],
  [.635,-.006,.152,-.87,-1.88,-.76,3.46],
  [.740,-.195,.112,-.45,-1.59,-.13,4.30],
  [.809,-.279,.107,-.15,-1.13,-.02,4.21],
  [.883,-.340,.103, .115,-.44,-.28,2.02],
  [.922,-.347,.078, .155, .14,-.96,-.24],
  [.968,-.312,.031, .075,1.80,-1.18,-2.60],
  [1,-.236,0,0,RUN_STRIDE,-.58,0]
];
function swingLeg(leg,u){
  if(u<=PUSH){
    // Roll about a planted toe. The stance foot moves back by exactly
    // the distance covered by the body until the heel starts to rise.
    const t=clamp((u-.137)/(PUSH-.137),0,1),a=.82*t*t*(2.34-1.34*t);
    leg.runZ=-.236+RUN_STRIDE*u-toeZ(a);
    leg.runLift=0;leg.runRoll=-a;
    return;
  }
  let i=1;
  while(u>recovery[i][0])i++;
  const a=recovery[i-1],b=recovery[i],h=b[0]-a[0],t=(u-a[0])/h;
  const k=t*t*(3-2*t),m=t*(1-t)*(1-t)*h,n=t*t*(t-1)*h;
  leg.runZ=mix(a[1],b[1],k)+m*a[4]+n*b[4];
  leg.runLift=mix(a[2],b[2],k)+m*a[5]+n*b[5];
  leg.runRoll=mix(a[3],b[3],k)+m*a[6]+n*b[6];
}
// Support of the rounded sole, with the pivot at the ankle.
function soleDepth(a){
  return .019+.0835*Math.cos(a)+(a<0?-.1515:.0775)*Math.sin(a);
}

export function makePilot(engine){
  const {camera,walk,scene,uniforms}=engine;
  const me=new T.Vector3(),anchor=new T.Vector3(),boom=new T.Vector3(),right=new T.Vector3(),test=new T.Vector3();
  const robot=createRobot(uniforms);
  const {root,hips,chest,head,limbs}=robot;
  scene.add(root);
  let fallTilt=0,third=true,yaw=0,eyePitch=0,pitch=PITCH,range=RANGE,actual=RANGE,face=0;
  let phase=0,gait=0,run=0,clock=0,stopped=0,turn=0,idleTick=-1,renderedPhase=-1;
  function reset(view){
    me.set(view.p[0],view.p[2],-view.p[1]);
    walk.reset(me);walk.setBodyHeight(third?1.54:0);
    yaw=face=Math.atan2(-view.d[0],view.d[1]);
    eyePitch=Math.atan2(view.d[2],Math.hypot(view.d[0],view.d[1]));
    pitch=PITCH;range=actual=RANGE;fallTilt=0;
    clock=gait=phase=run=stopped=turn=0;idleTick=renderedPhase=-1;
    updateCamera(0,true);pose(0);
  }
  function mode(value){
    if(value===third)return;
    third=value;
    walk.setBodyHeight(third?1.54:0);
    face=yaw;gait=phase=run=turn=stopped=0;
    updateCamera(0,true);pose(0);
  }
  function orbit(h,v){
    yaw=wrap(yaw+h);
    if(third)pitch=clamp(pitch+v,-1.19,.80);
    else eyePitch=clamp(eyePitch+v,-1.53,1.53);
  }
  function wheel(delta){
    range=clamp(range*Math.exp(delta*.0012),1.22,5.4);
  }
  function front(){
    // An inspection shortcut. The next movement still follows the view.
    if(!third)return;
    yaw=wrap(face+(Math.cos(yaw-face)>0?Math.PI:0));
    pitch=PITCH;range=RANGE;
  }
  function updateCamera(dt,snap=false){
    if(!third){
      camera.position.copy(me);camera.rotation.set(eyePitch,yaw,0,'YXZ');
      root.visible=false;
      uniforms.bodyAO.value.w=uniforms.footA.value.w=uniforms.footB.value.w=0;
      return false;
    }
    // The vertical damper from walk handles treads and follows the car
    // exactly. Move the pivot up slightly when the back wall is close.
    const before=actual;
    const oldTilt=fallTilt;
    const near=camera.near,half=near*Math.tan(camera.fov*Math.PI/360);
    const pad=clamp(Math.hypot(near,half,half*camera.aspect)+.024,.115,.196);
    // Strafing over a guard may leave very little horizontal clearance.
    // Look down from above the robot without turning the steering axes.
    const height=walk.feetY-walk.guideFloor;
    let tilt=walk.overRail ? .32 : 0,clearance=range;
    if(walk.descendingPastRail){
      test.set(me.x,walk.guideFloor+.65,me.z);
      right.set(Math.sin(yaw),0,Math.cos(yaw));
      clearance=walk.cameraLimit(test,right,range,pad);
      const angleNeeded=Math.acos(clamp(clearance/Math.min(range,2.1),.24,1));
      const blend=(1-smooth(height,.46,1.48))*smooth(height,-3.8,-1.65);
      tilt+=clamp(pitch+angleNeeded-tilt,0,.84)*blend;
    }
    fallTilt=snap?tilt:damp(fallTilt,tilt,walk.descendingPastRail&&tilt>fallTilt?15:9,dt);
    if(Math.abs(fallTilt-tilt)<.0002)fallTilt=tilt;
    const angle=Math.max(-1.33,pitch-fallTilt);
    const cosP=Math.cos(angle);
    boom.set(Math.sin(yaw)*cosP,-Math.sin(angle),Math.cos(yaw)*cosP);
    // Follow only part of the arc so the jump reads against the floor.
    const base=me.y-walk.height-.62*walk.cameraRise;
    anchor.set(me.x,base+.979,me.z);
    let limit=walk.cameraLimit(anchor,boom,range,pad);
    if(walk.descendingPastRail&&height> -1.6){
      const clear=clearance/cosP;
      limit=Math.min(limit,clear+(range-clear)*smooth(height,-.52,1.16));
    }
    const t=(1-smooth(Math.min(limit,snap?limit:actual),.66,1.86))*(walk.overRail?1-smooth(-angle,.68,1.23):1);
    if(t>0){
      anchor.y+=t*.481;
      limit=Math.min(limit,walk.cameraLimit(anchor,boom,range,pad));
    }
    // Close instantly at an obstruction. Release slowly in open space.
    if(limit<range)limit=Math.max(0,limit-.003);
    actual=(snap||limit<actual)?limit:damp(actual,limit,6.7,dt);
    if(Math.abs(actual-limit)<.002)actual=limit;
    camera.position.copy(anchor).addScaledVector(boom,actual);
    // At a wall, frame the robot over one shoulder rather than filling
    // the centre with its head. Check both the shift and diagonal sightline.
    let shift=.388*t*Math.min(1,camera.aspect/1.24);
    if(shift>.002){
      right.set(Math.cos(yaw),0,-Math.sin(yaw));
      shift=walk.cameraLimit(camera.position,right,shift,pad);
      let lo=0,hi=shift;
      for(let j=0;j<6;j++){
        const x=j===0?hi:(lo+hi)/2;
        test.copy(boom).multiplyScalar(actual).addScaledVector(right,x);
        const len=test.length();
        if(walk.cameraLimit(anchor,test.normalize(),len,pad)+.00001<len)hi=x;
        else{lo=x;if(j===0)break}
      }
      camera.position.addScaledVector(right,lo);
    }
    camera.rotation.set(angle,yaw,0,'YXZ');
    const clear=smooth(actual,.32,.71);
    robot.coverage.value=clear;root.visible=clear>.008;
    return Math.abs(actual-before)>1e-6||oldTilt!==fallTilt;
  }
  function simulate(dt,dx,dy,dz,sprint=false){
    const x=me.x,z=me.z;
    if(dx||dz||dy)walk.move(dx,third?0:dy,dz);
    const movingFloor=walk.advance(dt);
    if(!third)return movingFloor;
    const vx=me.x-x,vz=me.z-z,dist=Math.hypot(vx,vz),speed=dist/dt;
    // Ignore tiny tangential slips when pressing almost squarely into
    // a railing. Keep the takeoff facing stable, including on a joystick.
    const moving=dist>Math.max(1e-6,.06*Math.hypot(dx,dz));
    let delta=0;
    if(moving){
      delta=wrap(Math.atan2(-vx,-vz)-face);
      face=wrap(face+clamp(delta,-dt*12,dt*12));
      stopped=0;
    }else stopped+=dt;
    turn=damp(turn,clamp(delta,-1,1),11,dt);
    gait=damp(gait,moving?Math.min(1,speed/.68):0,moving?19:16,dt);
    // Blend two separate cycles over a few ticks. A common foot-strike
    // phase survives accelerations, stops and jump takeoffs.
    const target=moving&&(sprint||speed>=3.15)?smooth(speed,.50,1.84):0;
    run=damp(run,target,15,dt);
    if(Math.abs(target-run)<.002)run=target;
    if(moving){
      const cadence=mix(Math.min(1.86,speed/WALK_STRIDE),clamp(speed/RUN_STRIDE,1.50,2.18),run);
      phase=(phase+dt*cadence)%1;
    }
    if(gait<.003)gait=0;
    clock+=dt;
    return movingFloor||moving||stopped<.54;
  }
  function pose(dt){
    if(!third)return false;
    const time=clock%6.9;
    const tick=(time>4.15&&time<6.65)?Math.floor(time*12):-1;
    const animated=tick!==idleTick||renderedPhase!==phase;
    idleTick=tick;renderedPhase=phase;
    const jump=smooth(walk.jumpHeight,0,.32),land=walk.landing;
    const move=gait*(1-jump),jog=run*move;
    const relax=tick<0?0:Math.sin(Math.PI*clamp((time-4.15)/2.5,0,1))**2*(1-gait)*(1-jump);
    root.position.set(me.x,walk.feetY,me.z);root.rotation.y=face;
    const fl=phase*TAU,sway=Math.sin(fl)*move;
    const c=Math.cos(face),s=Math.sin(face),fade=robot.coverage.value;
    hips.position.x=-sway*mix(.018,.011,run);
    // Running loads the supporting leg, then rises into flight twice
    // per stride. Only the visible skeleton moves, never the floor probe.
    const walkY=.651-.027*Math.cos(2*fl);
    const runY=.647-.043*Math.cos(2*(fl-TAU*PUSH*.5));
    let hipY=mix(.672,mix(walkY,runY,run),move)+relax*.004-.036*jump-.085*land;
    for(const leg of limbs){
      const u=(phase+(leg.s>0?.5:0))%1;
      const t=clamp(2*u-1,0,1);
      const walkZ=.28*(u<.5?4*u-1:Math.cos(Math.PI*t));
      swingLeg(leg,u);
      const z=move*mix(walkZ,leg.runZ,run)+jump*(.045+leg.s*(.053+.072*gait));
      const roll=move*mix(-.27*Math.sin(TAU*t),leg.runRoll,run)-.20*jump;
      const lift=move*mix(.107*Math.sin(t*Math.PI),leg.runLift,run)+jump*(.088-.024*leg.s);
      const x=leg.s*.089+hips.position.x;
      const center=z-.037*Math.cos(roll)-.0835*Math.sin(roll);
      const wx=me.x+c*x+s*center,wz=me.z-s*x+c*center;
      const h=(walk.soleFloor(wx,wz)-walk.floor)*(1-jump);
      leg.z=z;leg.roll=roll;leg.sole=soleDepth(roll);
      leg.target=leg.sole+lift+h;
      leg.walkSwing=-Math.cos(TAU*u);leg.drive=Math.cos(TAU*(u-.295));
      // Settle on a step before solving the two equal length links.
      hipY=Math.min(hipY,Math.max(.506,leg.target+Math.sqrt(Math.max(0,.599**2-z*z))));
    }
    hips.position.y=hipY;
    for(const leg of limbs){
      const {s:side,arm,forearm,thigh,shin,boot,z,target,roll,drive,walkSwing}=leg;
      const down=clamp(hipY-target,.072,.599);
      const reach=Math.min(.599,Math.hypot(down,z));
      const angle=Math.atan2(-z,down),flex=Math.acos(reach/.60);
      thigh.rotation.x=angle+flex;shin.rotation.x=-2*flex;boot.rotation.x=flex-angle+roll;
      // Elbows stay bent throughout the run. The forward arm is on the
      // opposite side from the driving knee, including the flight phase.
      arm.rotation.x=-.07+move*mix(.38*walkSwing,-.31+.90*drive,run)
        +jump*(.37+side*.37*gait)-.20*land;
      arm.rotation.z=side*(.097+.039*move+.69*jump+.14*land);
      forearm.rotation.x=.18+move*mix(.13+.095*walkSwing,1.23+.205*drive,run)+.55*jump;
      const xf=side*.089+hips.position.x;
      const zf=-Math.sin(angle)*reach-.037*Math.cos(roll)-.0835*Math.sin(roll);
      const height=hipY-Math.cos(angle)*reach-leg.sole;
      const contact=(side<0?uniforms.footA:uniforms.footB).value;
      contact.set(me.x+c*xf+s*zf,walk.feetY+height,me.z-s*xf+c*zf,fade*(1-jump));
    }
    const twist=mix(.115*Math.cos(fl),-.195*Math.cos(fl-TAU*.295),run);
    chest.rotation.set(-.068*move-.227*jog-.12*jump-.15*land,twist*move,.045*sway-turn*(.09+.14*jump));
    head.rotation.set(.022+.05*move+.174*jog+relax*.08,-chest.rotation.y*.80+turn*.27+relax*.32,-.025*sway-relax*.075);
    uniforms.bodyAO.value.set(me.x,walk.floor,me.z,fade*(1-.32*jump)*(1-smooth(walk.jumpHeight,1.65,4.5)));
    return animated&&root.visible;
  }
  return {position:me,reset,mode,orbit,front,wheel,simulate,updateCamera,pose,setColor:robot.setColor,
    get third(){return third},get yaw(){return yaw},get distance(){return actual},get facing(){return face}};
}
