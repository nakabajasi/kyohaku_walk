// Coordinates are world metres, +Y up. Each grid entry includes the user's radius.
// Step the body in short increments so even thin sheets of glass stop a sprint.
const R=.205, STEP=.232, TOE=.104, HEAD=.155, CELL=1.5;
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
  const grid=new Map(),opaque=[];
  const offsets=Array.from({length:cars.length*12+1},()=>({x:0,y:0}));
  const lifts=cars.map(([x,z,sign],i)=>({x,z,sign,base:1+i*12,boxes:[],phase:0,y:0,held:false}));
  const boxes=data.boxes.concat(eastSills);
  for(let i=0;i<boxes.length;i++){
    const [x,y,z,X,Y,Z,walk,id]=boxes[i];
    const b={x:x/1000,y:y/1000,z:z/1000,X:X/1000,Y:Y/1000,Z:Z/1000,walk:walk&1,id,index:i};
    if(walk&2)opaque.push(b);
    if(id){
      b.orig={x:b.x,y:b.y,X:b.X,Y:b.Y};
      lifts[(id-1)/12|0].boxes.push(b);
      continue;
    }
    for(let a=Math.floor((b.x-R)/CELL);a<=Math.floor((b.X+R)/CELL);a++)
      for(let c=Math.floor((b.z-R)/CELL);c<=Math.floor((b.Z+R)/CELL);c++){
        const k=key(a,c);if(!grid.has(k))grid.set(k,[]);
        grid.get(k).push(b);
      }
  }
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

  let pos,foot=0,eye=1.6,visual=0,ride=null;
  function support(x,z,base,up,down){
    let high=-Infinity;
    const scan=boxes=>{
      for(const b of boxes)if(b.walk&&b.Y>high&&b.Y<=base+up&&b.Y>=base-down&&near(b,x,z,TOE))high=b.Y;
    };
    scan(local(x,z));const l=inReach(x,z);if(l)scan(l.boxes);
    return high;
  }
  function obstacle(x,z,f,h){
    const low=f+STEP,high=h+HEAD;
    const scan=boxes=>{
      for(const b of boxes)if(b.Y>low&&b.y<high&&near(b,x,z,R))return b;
    };
    const wall=scan(local(x,z));if(wall)return wall;
    const l=inReach(x,z);if(l)return scan(l.boxes);
  }
  function rider(){
    const l=inReach(pos.x,pos.z);
    if(!l)return null;
    const d=depth(l,pos.z);
    return d>.145&&d<3.25&&Math.abs(l.x-pos.x)<1.24&&Math.abs(foot-l.y)<.025?l:null;
  }
  function reset(position){
    pos=position;ride=null;
    foot=support(pos.x,pos.z,pos.y,-.58,2.55);
    if(!Number.isFinite(foot))throw Error('歩行面を確認できません');
    visual=foot;eye=pos.y-foot;
    ride=rider();
  }
  function tryStep(x,z){
    const f=support(x,z,foot,STEP,.28);
    if(!Number.isFinite(f)||obstacle(x,z,f,Math.max(visual,f)+eye))return false;
    pos.x=x;pos.z=z;foot=f;ride=rider();
    return true;
  }
  function move(dx,dy,dz){
    const n=Math.max(1,Math.ceil(Math.hypot(dx,dy,dz)/.035));
    for(let i=0;i<n;i++){
      if(dy){
        const h=clamp(eye+dy/n,.55,2.1);
        if(dy<0||!obstacle(pos.x,pos.z,foot,Math.max(foot,visual)+h))eye=h;
      }
      if(dx||dz){
        const x=pos.x+dx/n,z=pos.z+dz/n;
        if(!tryStep(x,z)){
          // Slide tangentially along a wall, including at narrow door jambs.
          if(dx&&Math.abs(dx)>=Math.abs(dz)&&tryStep(x,pos.z))continue;
          if(dz&&tryStep(pos.x,z))continue;
          if(dx&&Math.abs(dx)<Math.abs(dz))tryStep(x,pos.z);
        }
      }
    }
    pos.y=visual+eye;
  }
  function advance(dt){
    let changed=false;
    for(const l of lifts){
      const f=(l.phase+dt*fps)%frames;
      const closing=sample(1,f)<sample(1,l.phase)-1e-8;
      const d=depth(l,pos.z);
      // A light curtain holds only this car. Do not trap a visitor between doors.
      const occupied=Math.abs(pos.x-l.x)<.74&&d>-.124&&d<.409&&Math.abs(foot-l.y)<.035;
      l.held=closing&&occupied;
      if(l.held)continue;
      const old=l.y;pose(l,f);
      if(ride===l){
        foot=l.y;visual+=l.y-old;changed=changed||old!==l.y;
      }
    }
    if(visual!==foot){
      visual+=(foot-visual)*(1-Math.exp(-dt*17));
      if(Math.abs(visual-foot)<.0005)visual=foot;
      changed=true;
    }
    pos.y=visual+eye;
    return changed;
  }
  // A car is in a closed shaft. While the camera is still, do not redraw
  // the museum for a lift behind opaque floors or walls. Only reject a
  // landing if a solid section covers its entire doorway AND display.
  let px,py,pz;
  function visibility(){
    const {x,y,z}=pos;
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
  function info(){
    const l=ride||lifts.find(l=>Math.abs(pos.x-l.x)<1.53&&depth(l,pos.z)>-3.3&&depth(l,pos.z)<.25);
    if(!l)return null;
    const f=l.phase/fps,k=f<5?0:f<10?1:2,s=f-5*k;
    const level=s<3?(k+1)+'F':(k===2?'↓ 1F':'↑ '+(k+2)+'F');
    const state=l.held?'出入口で待機中':s<1?'開扉中':s<2?'開放中':s<3?'閉扉中':k===2?'下降中':'上昇中';
    return {car:lifts.indexOf(l),level,state,inside:ride===l,board:!ride&&Math.abs(foot-l.y)<.025&&s<2};
  }
  return {offsets,reset,move,advance,info,lifts,visibility,
     get riding(){return ride},get floor(){return foot},get height(){return eye},
     get blocked(){return obstacle(pos.x,pos.z,foot,pos.y)?.index}};
}
