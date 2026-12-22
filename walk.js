// Coordinates are world metres, +Y up. Each grid entry includes the user's radius.
// Step the body in short increments so even thin sheets of glass stop a sprint.
const R=.205, SHELL=.287, STEP=.232, TOE=.104, HEAD=.155, CELL=1.5;
const GRAVITY=9.81, JUMP_HEIGHT=1.60, RECOVERY=.18;
const key=(i,j)=>i*2048+j;
const near=(b,x,z,r)=>{
  const a=Math.max(b.x-x,0,x-b.X),c=Math.max(b.z-z,0,z-b.Z);
  return a*a+c*c<r*r;
};
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x));

// V3.8: bridge only the uncovered sill between the two slabs at each
// east passage. Same units/flags as the GLB (mm, walkable, static).
// The limits along Z are the inside faces of the two existing jambs.
const eastSills=[
  [60000, -290,-16593,60280,   0,-13607,1,0], // 1F
  [60003, 4210,-16593,60280,4500,-13607,1,0], // 2F
  [60000, 8710,-16593,60275,9000,-13607,1,0], // 3F
];

export function makeWalk(data){
  const {cars,tracks,frames,fps}=data;
  const grid=new Map(),opaque=[],rails=[];
  const benches=[],lowParts=[],surfaces=[],topLevels=new Map();
  let stageEdge=null,apron=null;
  const offsets=Array.from({length:cars.length*12+1},()=>({x:0,y:0}));
  const lifts=cars.map(([x,z,sign],i)=>({x,z,sign,base:1+i*12,boxes:[],phase:0,y:0,held:false}));
  const boxes=data.boxes.concat(eastSills);
  for(let i=0;i<boxes.length;i++){
    const [x,y,z,X,Y,Z,walk,id]=boxes[i];
    const b={x:x/1000,y:y/1000,z:z/1000,X:X/1000,Y:Y/1000,Z:Z/1000,walk:walk&1,id,index:i};
    // The glass caps on intermediate landings are higher than the
    // atrium caps and measured from the half-storey, including B1–1F.
    const deck=Math.round(Y/4500)*4500;
    const half=Math.floor(Y/4500)*4500+2250;
    const balcony=(deck===4500||deck===9000)&&Y-deck>=1070&&Y-deck<=1080;
    const landing=Y-half>=1139&&Y-half<=1141&&Math.min(X-x,Z-z)===26;
    if(!walk&&!id&&(balcony||landing)&&Y-y<=22&&Math.min(X-x,Z-z)<=36&&Math.max(X-x,Z-z)>=400){
      const acrossX=X-x<Z-z;
      rails.push({deck:(landing?half:deck)/1000,halfLanding:landing,top:b.Y,acrossX,mid:acrossX?(b.x+b.X)/2:(b.z+b.Z)/2,
        lo:acrossX?b.z:b.x,hi:acrossX?b.Z:b.X});
    }
    // Freestanding shop islands only. The 6 mm reveal below the stone
    // top must not catch a toe when entering or leaving the surface.
    if(!walk&&!id&&x>=76840&&X<=86360&&z>=-5790&&Z<=-1220&&y>=0&&Y<=840){
      if(y===803&&Y===840&&X-x===2348&&Z-z===1228){
        b.walk=1;b.mount=true;b.toe=true;
        surfaces.push({x:b.x,X:b.X,z:b.z,Z:b.Z,deck:0,top:b.Y,inset:.60});
        topLevels.set(b.Y,0);
      }else if((y===776&&Y===803&&X-x===2360&&Z-z===1240)||
               (y===94&&Y===776&&X-x===2300&&Z-z===1180)){
        b.toe=true;b.reveal=y===776?.006:0;
      }
    }
    // The auditorium apron is 345 mm below the boards. Treat the
    // matching hardwood nosing as the first strip of the stage floor.
    if(!id&&X===88610&&Y===-6096&&z===-29904&&Z===-17075&&b.walk)apron=b;
    if(!id&&x>=88582&&X<=94220&&z<=-29900&&Z>=-17080){
      if(Y===-5751&&(y===-5805||y===-5803)){
        b.toe=true;b.walk=1;b.mount=true;
        if(x===88582)stageEdge=b;
      }else if(Y===-5803&&y===-6326)b.toe=true;
    }
    // The V3.8 benches have a 570 mm frame with a row of leather
    // pads. Keep the original boxes for camera and wall collisions.
    if(!walk&&!id&&y>=deck&&Y-deck>232&&Y-deck<=467){
      lowParts.push(b);
      if(y-deck===285&&Y-deck===355&&Math.min(X-x,Z-z)===570)
        benches.push({x:b.x-.05,X:b.X+.05,z:b.z-.05,Z:b.Z+.05,deck:deck/1000,top:(deck+467)/1000});
    }
    if(walk&2)opaque.push(b);
    if(id){
      b.orig={x:b.x,y:b.y,X:b.X,Y:b.Y};
      lifts[(id-1)/12|0].boxes.push(b);
      continue;
    }
    for(let a=Math.floor((b.x-SHELL)/CELL);a<=Math.floor((b.X+SHELL)/CELL);a++)
      for(let c=Math.floor((b.z-SHELL)/CELL);c<=Math.floor((b.Z+SHELL)/CELL);c++){
        const k=key(a,c);if(!grid.has(k))grid.set(k,[]);
        grid.get(k).push(b);
      }
  }
  for(const seat of benches){
    const parts=lowParts.filter(b=>b.y>=seat.deck&&b.Y<=seat.top&&b.x>=seat.x&&b.X<=seat.X&&b.z>=seat.z&&b.Z<=seat.Z);
    const pads=parts.filter(b=>b.Y===seat.top&&Math.abs(b.y-seat.deck-.345)<.001);
    if(!pads.length)continue;
    topLevels.set(seat.top,seat.deck);
    // Toe probes bridge the small seams between cushions. Use the same
    // footprint for the supporting frame to avoid a snag on step-off.
    for(const b of parts)b.toe=true;
    for(const b of pads){b.walk=1;b.mount=true}
    seat.x=Math.min(...pads.map(b=>b.x));seat.X=Math.max(...pads.map(b=>b.X));
    seat.z=Math.min(...pads.map(b=>b.z));seat.Z=Math.max(...pads.map(b=>b.Z));
    seat.inset=.30;surfaces.push(seat);
  }
  const bodyNear=(b,x,z,r)=>near(b,x,z,b.toe?Math.min(TOE-(b.reveal||0),r):r);
  const empty=[],local=(x,z)=>grid.get(key(Math.floor(x/CELL),Math.floor(z/CELL)))||empty;
  const depth=(l,z)=>(z-l.z)*l.sign;
  const inReach=(x,z)=>lifts.find(l=>Math.abs(x-l.x)<1.62&&depth(l,z)>-.4&&depth(l,z)<3.94);
  const sample=(j,f)=>{
    const k=Math.floor(f),t=f-k,a=tracks[j];
    return (a[k]+(a[k+1]-a[k])*t)*.00001;
  };
  function pose(l,f){
    const off=(n,x,y=0)=>{const o=offsets[l.base+n];o.x=x*l.sign;o.y=y};
    const y=sample(0,f),door=sample(1,f),lamp=sample(2,f);
    off(0,0,y);off(1,-door,y);off(2,door,y);off(3,-lamp,y);off(4,lamp);
    for(let k=0;k<3;k++){
      const slide=sample(3+k,f);
      off(5+2*k,-slide);off(6+2*k,slide);
    }
    for(const b of l.boxes){
      const t=offsets[b.id],a=b.orig;
      b.x=a.x+t.x;b.X=a.X+t.x;b.y=a.y+t.y;b.Y=a.Y+t.y;
    }
    l.phase=f;l.y=y;
  }

  let pos,foot=0,eye=1.6,visual=0,ride=null,bodyHeight=0,radius=R;
  // Keep ground support separate from the jumping body. Navigation, the
  // guide and the lift sensor must still refer to the surface underneath.
  let airborne=false,airY=0,velocity=0,recovery=0,takeoff=0,crossing=null,dropping=false,lastRail=null;
  let intent=null,inputTick=false;
  const feetY=()=>airborne?airY:foot;
  const deckOf=h=>topLevels.get(h)??h;
  function ceiling(x=pos.x,z=pos.z,low=foot+STEP,r=radius,clearance=Math.max(eye+HEAD,bodyHeight,1.54)){
    let top=Infinity;
    const scan=list=>{
      for(const b of list)if(b.Y>low&&b.y<top&&bodyNear(b,x,z,r))top=b.y;
    };
    scan(local(x,z));
    const l=inReach(x,z);if(l)scan(l.boxes);
    return top-clearance-.005;
  }
  function jump(){
    if(!pos||airborne)return false;
    const rise=Math.min(JUMP_HEIGHT,ceiling()-foot);
    if(rise<=.015)return false;
    intent=null;airborne=true;airY=takeoff=foot;velocity=Math.sqrt(2*GRAVITY*rise);recovery=0;
    return true;
  }
  function support(x,z,base,up,down,radius=TOE,mountLimit=-Infinity){
    let high=-Infinity;
    const scan=boxes=>{
      for(const b of boxes)if(b.walk&&b.Y>high&&(b.Y<=base+up||b.mount&&b.Y<=mountLimit)&&b.Y>=base-down&&near(b,x,z,radius))high=b.Y;
    };
    scan(local(x,z));const l=inReach(x,z);if(l)scan(l.boxes);
    return high;
  }
  function obstacle(x,z,f,h,r=radius){
    const low=f+STEP,high=h+HEAD;
    const scan=boxes=>{
      for(const b of boxes)if(b.Y>low&&b.y<high&&bodyNear(b,x,z,r))return b;
    };
    const wall=scan(local(x,z));if(wall)return wall;
    const l=inReach(x,z);if(l)return scan(l.boxes);
  }
  // Allow a view change even when the smaller first-person capsule was
  // already against a wall. Expand again as soon as there is room.
  function fitShell(){
    radius=bodyHeight&&pos&&!obstacle(pos.x,pos.z,foot,Math.max(pos.y,foot+bodyHeight-HEAD),SHELL)?SHELL:R;
  }
  function rider(){
    const l=inReach(pos.x,pos.z);
    if(!l)return null;
    const d=depth(l,pos.z);
    return d>.145&&d<3.25&&Math.abs(l.x-pos.x)<1.24&&Math.abs(foot-l.y)<.025?l:null;
  }
  function reset(position){
    pos=position;ride=null;intent=null;inputTick=false;
    airborne=dropping=false;crossing=lastRail=null;velocity=recovery=0;
    foot=support(pos.x,pos.z,pos.y,-.58,2.55);
    if(!Number.isFinite(foot))throw Error('歩行面を確認できません');
    visual=foot;eye=pos.y-foot;
    ride=rider();fitShell();
  }
  // Validate a corridor from the current position to a walkable column.
  // Repeat for each small strafe and reversal, including at rail corners.
  // Commit the change only if both the overhead and landing path are clear.
  function selectLane(c,along,back){
    const {rail,axis,side,dir,cap}=c;
    if(along<rail.lo||along>rail.hi)return false;
    // A short landing may be occupied by the lower handrail, a counter,
    // or the edge of a stair. Find the nearest free column beyond it.
    // A full-height wall or a low roof still blocks the swept passage.
    // Use the robot envelope instead of the unused first-person eye
    // under fixtures. In first person keep the full eye clearance.
    const body=bodyHeight||Math.max(eye+HEAD,1.54);
    const start=(pos[axis]-rail.mid)*dir;
    const first=back?-(SHELL+.16):Math.max(SHELL+.22,start);
    let roof=Infinity;
    let last=start,choice=null;
    // A second, lower glass guard runs under the landing by the shop.
    // Leave room for the follow camera if the clear floor continues.
    // Keep the closest valid fallback on narrow or obstructed landings.
    const target=rail.halfLanding&&!back?1.60:0;
    sweep:for(let i=0;i<=(back?0:23);i++){
      const distance=first+.10*i;
      if(!back&&distance>2.81)break;
      const end=rail.mid+dir*distance;
      const x=axis==='x'?end:along,z=axis==='z'?end:along;
      const samples=Math.max(1,Math.ceil(Math.abs(distance-last)/.03));
      for(let j=i?1:0;j<=samples;j++){
        const a=rail.mid+dir*(last+(distance-last)*j/samples);
        roof=Math.min(roof,ceiling(axis==='x'?a:x,axis==='z'?a:z,cap,SHELL,body));
        if(roof<cap||roof<airY-.07)break sweep;
      }
      last=distance;
      const landing=support(x,z,rail.deck,STEP,back?STEP:10);
      if(choice&&landing!==choice.landing)break;
      if(!Number.isFinite(landing)||inReach(x,z)){
        if(choice)break;
        continue;
      }
      if(back&&Math.abs(landing-rail.deck)>.03)continue;
      const clear=Math.min(roof,ceiling(x,z,landing+STEP,SHELL,body));
      if(clear<cap||clear<airY-.07){
        if(choice)break;
        continue;
      }
      choice={end,landing,roof:clear,back};
      if(distance>=target||back)break;
    }
    if(!choice)return false;
    pos[side]=along;Object.assign(c,choice);
    return true;
  }
  function steerRail(dx,dz){
    const c=crossing;
    const push=c.dir*(c.axis==='x'?dx:dz),strafe=c.side==='x'?dx:dz;
    const back=push<0;
    // Do not change sides once the descending feet reach the cap.
    if(back!==c.back&&Math.abs(push)>.25*Math.hypot(dx,dz)&&(velocity>0||airY>c.cap+.001))
      selectLane(c,pos[c.side],back);
    const n=Math.ceil(Math.abs(strafe)/.035);
    for(let j=0;j<n;j++){
      if(!selectLane(c,pos[c.side]+strafe/n,c.back))break;
    }
    // Preserve enough momentum to clear the glass even on input release.
    const time=(velocity+Math.sqrt(velocity*velocity+2*GRAVITY*Math.max(0,airY-c.cap)))/GRAVITY;
    const toward=c.back?-push:push;
    c.speed=Math.min(6,Math.max(2.15,toward*fps,Math.abs(c.end-pos[c.axis])/Math.max(time,.16)));
  }
  function crossRail(dx,dz){
    if(!airborne||ride||airY-deckOf(takeoff)<1.065)return false;
    // A quick reversal just beyond the rail can still land back upstairs.
    if(dropping){
      const c=lastRail;
      if(!c||airY<c.cap+.001||(pos[c.axis]-c.rail.mid)*c.dir>SHELL+.26)return false;
      const push=c.dir*(c.axis==='x'?dx:dz);
      if(push>=-.25*Math.hypot(dx,dz)||!selectLane(c,pos[c.side],true))return false;
      crossing=c;dropping=false;lastRail=null;foot=visual=c.rail.deck;
      return true;
    }
    for(const rail of rails){
      if(Math.abs(rail.deck-deckOf(foot))>.03||airY<rail.top+.012)continue;
      const axis=rail.acrossX?'x':'z',side=rail.acrossX?'z':'x';
      const d=rail.mid-pos[axis],dir=Math.sign(d),push=dir*(rail.acrossX?dx:dz);
      if(Math.abs(d)>radius+.145||push<.28*Math.hypot(dx,dz)||push<=0)continue;
      const c={rail,axis,side,dir,cap:rail.top+.012};
      if(!selectLane(c,pos[side],false))continue;
      crossing=c;return true;
    }
    return false;
  }
  function tryStep(x,z){
    // The extra step height is exclusive to the auditorium apron.
    // In the air, support can be picked up only below the actual soles.
    const fromTop=!ride&&topLevels.has(foot);
    const atApron=apron&&stageEdge&&foot===apron.Y&&near(apron,x,z,SHELL);
    const atStage=stageEdge&&apron&&foot===stageEdge.Y&&near(stageEdge,x,z,SHELL);
    const limit=airborne?airY:(atApron?stageEdge.Y:foot);
    const down=fromTop?foot-deckOf(foot)+.03:atStage?stageEdge.Y-apron.Y+.001:.28;
    const f=support(x,z,foot,STEP,down,TOE,limit);
    // Outside a verified crossing, keep the normal floor and solid tests.
    const high=airborne?Math.max(airY,f)+Math.max(eye,1.54-HEAD,bodyHeight-HEAD)+.005:
      Math.max(visual,f)+Math.max(eye,bodyHeight-HEAD);
    if(!Number.isFinite(f)||obstacle(x,z,f,high))return false;
    if(!airborne&&fromTop&&foot-f>STEP){
      // Walk off a seat or shop counter without snapping down or needing a second jump.
      airborne=true;airY=takeoff=foot;velocity=recovery=0;intent=null;
    }
    pos.x=x;pos.z=z;foot=f;ride=rider();if(bodyHeight&&radius===R)fitShell();
    return true;
  }
  // Remember a short movement command made before the feet clear the
  // obstacle. Test the world-space motion, not the robot's facing angle.
  function aim(dx,dz){
    const length=Math.hypot(dx,dz);
    const deck=deckOf(foot);
    let best=null,range=Infinity;
    function consider(axis,edge,lo,hi,inset,sign,stage=false,reach=.72){
      const a=axis==='x'?dx:dz,b=axis==='x'?dz:dx;
      const across=sign*a/length,d=sign*(edge-pos[axis]);
      if(d<0||across<.28||d/across>Math.min(reach,range))return;
      const u=pos[axis==='x'?'z':'x']+b*d/(sign*a);
      if(u<lo||u>hi)return;
      range=d/across;
      best={axis,sign,inset,stage,goal:edge+sign*inset};
    }
    for(const r of rails){
      if(Math.abs(r.deck-deck)>.03||airY>=r.top+.012)continue;
      const axis=r.acrossX?'x':'z';
      // Allow a short side jump one step back from a landing rail.
      // Only carry a tap as far as the normal rise can bring the body.
      const reach=r.halfLanding?Math.max(.72,radius+1.65*velocity/GRAVITY):.72;
      consider(axis,r.mid,r.lo,r.hi,0,Math.sign(r.mid-pos[axis]),false,reach);
    }
    if(apron&&stageEdge&&foot===apron.Y&&airY<stageEdge.Y)
      consider('x',stageEdge.x,stageEdge.z,stageEdge.Z,.52,1,true);
    if(!topLevels.has(foot))for(const b of surfaces){
      if(b.deck!==deck||airY>=b.top)continue;
      if(pos.x<b.x)consider('x',b.x,b.z,b.Z,b.inset,1);
      if(pos.x>b.X)consider('x',b.X,b.z,b.Z,b.inset,-1);
      if(pos.z<b.z)consider('z',b.z,b.x,b.X,b.inset,1);
      if(pos.z>b.Z)consider('z',b.Z,b.x,b.X,b.inset,-1);
    }
    return best;
  }
  function move(dx,dy,dz){
    if(dx||dz){
      inputTick=true;
      if(intent){
        const along=intent.sign*(intent.axis==='x'?dx:dz);
        if(along<.28*Math.hypot(dx,dz)||intent.inset&&Math.hypot(dx,dz)*fps>2.6)intent=null;
      }
      if(!intent&&airborne&&velocity>0&&!crossing&&!dropping&&!ride){
        intent=aim(dx,dz);
        if(intent?.inset&&Math.hypot(dx,dz)*fps>2.6)intent=null;
      }
    }
    applyMove(dx,dy,dz);
  }
  function applyMove(dx,dy,dz){
    if(intent?.inset&&(!intent.stage||!inputTick)){
      // Settle a short jump on the seat or the counter. At the stage,
      // allow a held direction to carry the player farther onto the boards.
      // Keep tangent input free. A sprint or a turn overrides the assist.
      const {axis,sign,goal}=intent;
      const left=Math.max(0,sign*(goal-pos[axis]));
      if(axis==='x')dx=sign*Math.min(left,Math.abs(dx));
      else dz=sign*Math.min(left,Math.abs(dz));
    }
    if(crossing){steerRail(dx,dz);return}
    const n=Math.max(1,Math.ceil(Math.hypot(dx,dy,dz)/.035));
    for(let i=0;i<n;i++){
      if(dy){
        const h=clamp(eye+dy/n,.55,2.1);
        if(dy<0||!obstacle(pos.x,pos.z,foot,Math.max(feetY(),visual)+h))eye=h;
      }
      if(dx||dz){
        if(crossRail(dx,dz)){
          intent=null;steerRail(dx*(n-i)/n,dz*(n-i)/n);break;
        }
        const x=pos.x+dx/n,z=pos.z+dz/n;
        if(!tryStep(x,z)){
          // Slide tangentially along a wall, including at narrow door jambs.
          if(dx&&Math.abs(dx)>=Math.abs(dz)&&tryStep(x,pos.z))continue;
          if(dz&&tryStep(pos.x,z))continue;
          if(dx&&Math.abs(dx)<Math.abs(dz))tryStep(x,pos.z);
        }
      }
    }
    pos.y=(airborne?airY:visual)+eye;
  }
  function advance(dt){
    if(intent&&!inputTick&&airborne&&!crossing&&!dropping){
      const step=intent.sign*1.65*dt;
      if(intent.axis==='x')applyMove(step,0,0);
      else applyMove(0,0,step);
    }
    inputTick=false;
    let changed=false;
    for(const l of lifts){
      const f=(l.phase+dt*fps)%frames;
      const closing=sample(1,f)<sample(1,l.phase)-1e-8;
      const d=depth(l,pos.z);
      // A light curtain holds only this car. Do not trap a visitor between doors.
      const clearance=radius-R;
      const occupied=Math.abs(pos.x-l.x)<.74+clearance&&d>-.124-clearance&&d<.409+clearance&&Math.abs(foot-l.y)<.035;
      l.held=closing&&occupied;
      if(l.held)continue;
      const old=l.y;pose(l,f);
      if(ride===l){
        if(airborne){airY+=l.y-old;takeoff+=l.y-old}
        foot=l.y;visual+=l.y-old;changed=changed||old!==l.y;
      }
    }
    if(visual!==foot){
      visual+=(foot-visual)*(1-Math.exp(-dt*17));
      if(Math.abs(visual-foot)<.0005)visual=foot;
      changed=true;
    }
    if(airborne){
      // Constant acceleration in the current floor's frame. Ascent is
      // clipped against the nearest overhead surface, even at a low FPS.
      const cap=crossing?crossing.roof:ceiling();
      airY+=velocity*dt-.5*GRAVITY*dt*dt;
      velocity-=GRAVITY*dt;
      if(airY>=cap){airY=cap;velocity=Math.min(velocity,0)}
      if(crossing){
        const {axis,dir,end,speed,landing,cap:railTop}=crossing;
        airY=Math.max(airY,railTop);
        const left=Math.abs(end-pos[axis]);
        if(left>speed*dt)pos[axis]+=(crossing.back?-dir:dir)*speed*dt;
        else{
          pos[axis]=end;foot=visual=landing;dropping=!crossing.back&&landing<crossing.rail.deck-.30;
          lastRail=dropping?crossing:null;crossing=null;
        }
      }
      if(airY<=foot){
        airborne=dropping=false;intent=lastRail=null;airY=visual=foot;velocity=0;recovery=RECOVERY;
        pos.y=foot+eye;ride=rider();fitShell();
      }
      changed=true;
    }else if(recovery>0){
      recovery=Math.max(0,recovery-dt);changed=true;
    }
    pos.y=(airborne?airY:visual)+eye;
    return changed;
  }
  // A car is in a closed shaft. While the camera is still, do not redraw
  // the museum for a lift behind opaque floors or walls. Only reject a
  // landing if a solid section covers its entire doorway AND display.
  let px,py,pz;
  function visibility(view=pos){
    const {x,y,z}=view;
    if(x===px&&y===py&&z===pz)return;
    px=x;py=y;pz=z;
    for(const l of lifts){
      const distance=depth(l,z);
      l.visible=distance>0?Math.abs(x-l.x)<1.53&&distance<3.65:
        [0,4.5,9].some(f=>!opaque.some(b=>{
          const minY=f-.08,maxY=f+2.82;
          const dz=l.z-z,dx=l.x-x;
          let t=((b.z+b.Z)*.5-z)/dz;
          if(t>0&&t<1&&x+(dx-.85)*t>b.x&&x+(dx+.85)*t<b.X&&
            y+(minY-y)*t>b.y&&y+(maxY-y)*t<b.Y)return true;
          const minX=(b.x+b.X)*.5-x;
          const t0=minX/(dx-.85),t1=minX/(dx+.85);
          if(t0>0&&t0<1&&t1>0&&t1<1&&[t0,t1].every(a=>
            z+dz*a>b.z&&z+dz*a<b.Z&&y+(minY-y)*a>b.y&&y+(maxY-y)*a<b.Y))return true;
          const dh=(b.y+b.Y)*.5-y;
          const u=dh/(minY-y),v=dh/(maxY-y);
          return u>0&&u<1&&v>0&&v<1&&[u,v].every(a=>
            z+dz*a>b.z&&z+dz*a<b.Z&&x+(dx-.85)*a>b.x&&x+(dx+.85)*a<b.X);
        }));
    }
  }
  // Sweep a padded camera against the nearby cells, including glazing and
  // the live car/landing doors. A centre ray alone leaks through corners.
  function cameraLimit(p,d,length,pad){
    let stop=length;
    const x0=Math.floor((p.x+Math.min(0,d.x*length)-pad)/CELL);
    const x1=Math.floor((p.x+Math.max(0,d.x*length)+pad)/CELL);
    const z0=Math.floor((p.z+Math.min(0,d.z*length)-pad)/CELL);
    const z1=Math.floor((p.z+Math.max(0,d.z*length)+pad)/CELL);
    const ix=1/(Math.abs(d.x)<1e-10?1e-10:d.x);
    const iy=1/(Math.abs(d.y)<1e-10?1e-10:d.y);
    const iz=1/(Math.abs(d.z)<1e-10?1e-10:d.z);
    function sweep(list){
      for(const b of list){
        const ax=(b.x-pad-p.x)*ix,bx=(b.X+pad-p.x)*ix;
        const ay=(b.y-pad-p.y)*iy,by=(b.Y+pad-p.y)*iy;
        const az=(b.z-pad-p.z)*iz,bz=(b.Z+pad-p.z)*iz;
        const lo=Math.max(0,Math.min(ax,bx),Math.min(ay,by),Math.min(az,bz));
        const hi=Math.min(stop,Math.max(ax,bx),Math.max(ay,by),Math.max(az,bz));
        if(lo<=hi)stop=lo;
      }
    }
    for(let i=x0;i<=x1;i++)for(let j=z0;j<=z1;j++)sweep(grid.get(key(i,j))||empty);
    for(const l of lifts){
      if(Math.abs(l.x-p.x)<length+1.8&&Math.abs(l.z-p.z)<length+3.8)sweep(l.boxes);
    }
    return stop;
  }
  // A sole is smaller than the central step probe and can be on a different tread.
  function soleFloor(x,z){
    const h=support(x,z,foot,.35,.39,.031);
    return Number.isFinite(h)?h:foot;
  }
  return {fps,offsets,reset,move,advance,lifts,visibility,cameraLimit,soleFloor,jump,
     cancelIntent(){intent=null;inputTick=false},
     get airborne(){return airborne},get feetY(){return feetY()},
     get jumpHeight(){return Math.max(0,feetY()-(airborne&&velocity>0?Math.min(foot,takeoff):foot))},
     get cameraRise(){return airborne?clamp(airY-takeoff,0,.92):0},
     get overRail(){return !!crossing||dropping},
     get descendingPastRail(){return dropping},
     get guideFloor(){return ride?foot:deckOf(dropping?takeoff:foot)},
     get landing(){return Math.sin(Math.PI*recovery/RECOVERY)},
     setBodyHeight(h){bodyHeight=h;fitShell()},
     get riding(){return ride},get floor(){return foot},get height(){return eye},
     get blocked(){return obstacle(pos.x,pos.z,foot,pos.y)?.index}};
}
