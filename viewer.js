import {locate,levelName} from './guide.js';
import {createFloorMap} from './floor-map.js?v=3.9.10';
import {makePilot} from './pilot.js';
import {shellPalette} from './robot.js';
import {build,waitPaint} from './render.js';
import * as T from './three.module.min.js';

const $=id=>document.getElementById(id);
const icons={
  jump:'M12 18V4m-6 6 6-6 6 6M5 21h14',
  robot:'M12 3v3m-1-3h2M5 6.5h14a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8.5a2 2 0 0 1 2-2ZM8 11v2m8-2v2m-6 3h4M1 11v4m22-4v4',
  person:'M2 9V5h4M18 5h4v4M2 15v4h4m12 0h4v-4M5 12q7-9 14 0-7 9-14 0ZM10 12a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
  left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',up:'M5 15l7-7 7 7',close:'M5 5l14 14M19 5L5 19',
  full:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  sliders:'M3 6h4m4 0h10M3 12h11m4 0h3M3 18h3m4 0h11M7 4h4v4H7zM14 10h4v4h-4zM6 16h4v4H6z',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.4 2.7C12 12.4 12 13 12 14m0 3v.3',
  reset:'M4 10a8.4 8.4 0 1 1 1.1 7M4 4v6h6',
  eye:'M1 12Q12-4 23 12Q12 28 1 12ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0'};
for(const el of document.querySelectorAll('[data-icon]'))el.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" aria-hidden="true"><path d="'+icons[el.dataset.icon]+'"/></svg>';
const BASE_SPEED=1.65;
const defaults={ao:1.13,radius:.53,exposure:.35,speed:BASE_SPEED,eyeWidth:110,grain:1,sizing:1,scale:1};
const cfg={...defaults};
const canvas=$('museum'),keys=new Set();
const colorKey='heisei.k01.shell';
let airX=0,airZ=0,jumpX=0,jumpZ=0;
const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
// Keep a direction tapped and released entirely between two simulation
// frames. A held direction or a live touch stick always takes priority.
function captureDirection(){
  jumpX=axis('KeyD','KeyA');jumpZ=axis('KeyS','KeyW');
}
function releaseKeys(){
  keys.clear();jumpX=jumpZ=airX=airZ=0;
  engine?.walk?.cancelIntent();
}
const stick={id:null,x:0,z:0,running:false};
function releaseStick(){
  stick.id=null;stick.x=stick.z=0;
  stick.running=false;
  $('stick').classList.remove('running');
  $('knob').style.transform='';
}
const floorMap=createFloorMap($('mapToggle'));
const mapKey='heisei.floorMap.visible';
const MAP_HIDDEN=0,MAP_TOP=1,MAP_MAX=2;
let mapState=MAP_HIDDEN;
try{if(localStorage.getItem(mapKey)==='on')mapState=MAP_TOP}catch{}
const START_VIEW=2; // 1F entrance hall, numbered independently of the initial view.
let views,engine,pilot,index=START_VIEW-1,drag=null,dirty=true,lastTime=null,zoom=1;
const progress=(msg,p)=>{document.querySelector('#loading output').textContent=msg;document.querySelector('#track i').style.width=p+'%'};
function error(e){
  console.error(e);$('loading').hidden=false;$('ui').hidden=true;$('reload').hidden=false;$('reload').onclick=()=>location.reload();
  progress('表示を開始できませんでした。Chrome または Edge で WebGL 2 を有効にし、Start.bat から開いてください。 '+e.message,0);
}
function floor(i){
  return levelName(views[i].p[2]-1.6);
}
function goToView(i){
  index=(i+views.length)%views.length;
  releaseKeys();releaseStick();drag=null;
  zoom=1;projection();pilot.reset(views[index]);engine.syncMotion();dirty=true;
  $('number').textContent=String(index+1);
  for(const [j,btn] of Array.from($('list').children).entries()){
    btn.classList.toggle('active',j===index);
    btn.setAttribute('aria-current',String(j===index));
  }
  updateGuide(true);
  panels();canvas.focus({preventScroll:true});history.replaceState(null,'','#'+(index+1));
}
function projection(){
  const cam=engine.camera,v=views[index],aspect=cam.aspect;
  if(pilot.third){
    cam.clearViewOffset();
    cam.fov=Math.min(72,Math.max(57,innerHeight<530?63:57,68-aspect*12));
    cam.updateProjectionMatrix();dirty=true;return;
  }
  // Scale the projected width at a fixed distance. Scale the lens shift
  // with it so changing the field of view keeps the same centre ray.
  const magnification=zoom*100/cfg.eyeWidth;
  const fov=2*Math.atan(18/(v.lens*Math.max(1.08,aspect)*magnification));
  cam.fov=fov*180/Math.PI;
  const shift=v.shift*Math.min(1.9,aspect)*magnification;
  cam.setViewOffset(innerWidth,innerHeight,0,-innerHeight*shift,innerWidth,innerHeight);
  cam.updateProjectionMatrix();dirty=true;
}
function resize(){engine.resize(cfg.scale);projection()}
const sidePanels=[['options','settings'],['places','select'],['instructions','help'],['colors','paint']];
const panelOpen=()=>sidePanels.some(([id])=>!$(id).hidden);
function panels(which){
  if(mapState===MAP_MAX)setMapState(MAP_TOP);
  for(const [id,btn] of sidePanels){
    const open=id===which&&$(id).hidden;$(id).hidden=!open;
    $(btn).classList.toggle('on',open);$(btn).setAttribute('aria-expanded',String(open));
    if(open&&id==='places')$('list').querySelector('.active')?.scrollIntoView({block:'nearest'});
  }
}
function colorPicker(){
  const tray=$('swatches'),paint=$('paint');
  const css=hex=>'#'+hex.toString(16).padStart(6,'0');
  function apply(i,save){
    const [name,hex]=shellPalette[i];
    pilot.setColor(i);
    $('swatch').style.backgroundColor=css(hex);
    $('colorName').textContent=name;
    paint.title='ロボットの色（C）　'+name;
    paint.setAttribute('aria-label',paint.title);
    for(let j=0;j<tray.children.length;j++)
      tray.children[j].setAttribute('aria-pressed',String(i===j));
    dirty=true;
    if(save){
      try{localStorage.setItem(colorKey,css(hex))}catch{}
    }
  }
  shellPalette.forEach(([name,hex],i)=>{
    const b=document.createElement('button');
    b.type='button';b.title=name;b.setAttribute('aria-label',name);
    b.style.backgroundColor=css(hex);
    const c=new T.Color(hex);
    b.style.color=.2126*c.r+.7152*c.g+.0722*c.b>.23?'#1d1d1e':'#fff';
    b.onclick=()=>{apply(i,true);if(!b.matches(':focus-visible'))canvas.focus({preventScroll:true})};
    tray.append(b);
  });
  let stored=null;
  try{stored=localStorage.getItem(colorKey)}catch{}
  apply(Math.max(0,shellPalette.findIndex(([,hex])=>css(hex)===stored)),false);
  paint.onclick=()=>panels('colors');
}
function createList(){
  views.forEach((view,i)=>{
    const btn=document.createElement('button');
    const n=document.createElement('span'),level=document.createElement('span');
    n.className='number';n.textContent=String(i+1);
    level.className='level';level.textContent=floor(i);
    btn.append(n,view.label,level);
    btn.onclick=()=>goToView(i);
    $('list').append(btn);
  });
}
function viewFromHash(){
  const n=Number(location.hash.slice(1));
  return Number.isInteger(n)&&n>=1&&n<=views.length?n-1:START_VIEW-1;
}
function toggle(){
  if(mapState===MAP_MAX){setMapState(MAP_TOP);return}
  releaseStick();panels();$('ui').hidden=!$('ui').hidden;$('show').hidden=!$('ui').hidden;
}
function setMode(third){
  releaseKeys();releaseStick();drag=null;
  pilot.mode(third);projection();pilot.updateCamera(0,true);pilot.pose(0);
  $('robotMode').setAttribute('aria-pressed',String(third));
  $('eyeMode').setAttribute('aria-pressed',String(!third));
  $('paint').hidden=!third;
  panels();canvas.focus({preventScroll:true});dirty=true;
}
function requestJump(){
  if(engine.walk.jump()){captureDirection();airX=airZ=0;dirty=true}
}
function syncMapControls(){
  const shown=mapState!==MAP_HIDDEN,large=mapState===MAP_MAX;
  const panel=$('mapPanel'),button=$('mapVisibility'),close=$('mapClose'),map=$('mapToggle');
  const back=large?'上端に戻す':'地図を隠す';
  panel.hidden=!shown;
  panel.classList.toggle('expanded',large);
  $('mapShade').hidden=!large;
  map.setAttribute('aria-expanded',String(large));
  map.title=large?'地図を上端に戻す（M / Esc）':'地図を最大化（M）';
  close.title=large?'地図を上端に戻す':'地図を隠す';
  close.setAttribute('aria-label',close.title);
  button.setAttribute('aria-expanded',String(shown));
  button.textContent=shown?back:'MAP';
  button.title=shown?close.title:'MAP（地図を上端に表示）';
  button.setAttribute('aria-label',button.title);
}
function setMapState(next){
  // All inputs must pass through the top map in both directions.
  if(Math.abs(next-mapState)!==1)return;
  if(next===MAP_MAX){releaseStick();drag=null}
  if(next===MAP_HIDDEN||mapState===MAP_HIDDEN){
    try{localStorage.setItem(mapKey,next===MAP_HIDDEN?'off':'on')}catch{}
  }
  mapState=next;
  syncMapControls();
  updateGuide();
  canvas.focus({preventScroll:true});
}
function mapBack(){
  setMapState(mapState===MAP_MAX?MAP_TOP:MAP_HIDDEN);
}
function toggleMapSize(){
  if(mapState===MAP_MAX){mapBack();return}
  const showTop=mapState===MAP_HIDDEN||$('ui').hidden||panelOpen();
  if($('ui').hidden)toggle();else panels();
  setMapState(showTop?MAP_TOP:MAP_MAX);
}
function controls(){
  syncMapControls();
  $('mapVisibility').onclick=()=>mapState===MAP_HIDDEN?toggleMapSize():mapBack();
  $('mapClose').onclick=mapBack;
  $('mapToggle').onclick=toggleMapSize;
  $('mapShade').onclick=()=>{if(mapState===MAP_MAX)mapBack()};
  if(innerHeight<=510){
    $('description').hidden=true;
    $('summary').setAttribute('aria-expanded','false');
  }
  colorPicker();
  $('jump').onclick=()=>{requestJump();canvas.focus({preventScroll:true})};
  $('eyeMode').onclick=()=>setMode(false);$('robotMode').onclick=()=>setMode(true);
  const pad=$('stick');
  function steer(e){
    if(stick.id!==e.pointerId)return;
    const rect=pad.getBoundingClientRect(),r=rect.width*.32;
    const x=e.clientX-rect.left-rect.width/2,z=e.clientY-rect.top-rect.height/2;
    // Beyond the rim, keep the run active until the thumb moves
    // back inside. The original full walking range stays available.
    const length=Math.hypot(x,z),k=Math.max(r,length);
    stick.running=length>rect.width*(stick.running ? .40 : .50);
    pad.classList.toggle('running',stick.running);
    stick.x=x/k;stick.z=z/k;
    $('knob').style.transform='translate('+stick.x*r+'px,'+stick.z*r+'px)';
  }
  pad.onpointerdown=e=>{
    if(stick.id!==null)return;
    e.preventDefault();panels();pad.setPointerCapture(e.pointerId);
    stick.id=e.pointerId;steer(e);
  };
  pad.onpointermove=steer;
  pad.onlostpointercapture=pad.onpointercancel=pad.onpointerup=e=>{
    if(stick.id===e.pointerId)releaseStick();
  };

  const options=[['eyeWidth','一人称の視野幅',90,125,1],['ao','AO の強さ',0,2.4,.01],['radius','AO の半径',.08,1.6,.01],['grain','木目の濃さ',0,2,.01],['sizing','木目の密度',.35,2.5,.01],['exposure','明るさ',.05,1.08,.01],['speed','移動速度',BASE_SPEED,4.95,.05]];
  for(const [k,label,min,max,step] of options){
    const group=document.createElement('div');
    group.innerHTML='<div class="row"><label for="'+k+'">'+label+'</label><output id="'+k+'Txt"></output></div><input type="range" id="'+k+'" min="'+min+'" max="'+max+'" step="'+step+'">';
    $('sliders').append(group);
    $(k).oninput=()=>{
      cfg[k]=Number($(k).value);
      if(k==='eyeWidth'){
        $(k+'Txt').textContent=cfg[k]+'%';
        if(!pilot.third)projection();
      }else{
        $(k+'Txt').textContent=cfg[k]===0?'オフ':cfg[k].toFixed(2)+(k==='radius'?' m':k==='speed'?' m/s':'');
      }
      dirty=true;
    };
    $(k).value=cfg[k];$(k).oninput();
  }
  $('res').onchange=()=>{cfg.scale=Number($('res').value);resize()};
  $('defaults').onclick=()=>{for(const [k] of options){$(k).value=defaults[k];$(k).oninput()}$('res').value='1';$('res').onchange()};
  createList();
  $('summary').onclick=()=>{
    $('description').hidden=!$('description').hidden;
    $('summary').setAttribute('aria-expanded',String(!$('description').hidden));
    canvas.focus({preventScroll:true});
  };
  window.addEventListener('hashchange',()=>goToView(viewFromHash()));
  $('settings').onclick=()=>panels('options');$('help').onclick=()=>panels('instructions');$('select').onclick=()=>panels('places');
  document.querySelectorAll('.close').forEach(el=>el.onclick=()=>panels());
  $('full').onclick=async()=>{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()};
  $('hide').onclick=$('show').onclick=toggle;
  $('reset').onclick=()=>goToView(index);$('next').onclick=()=>goToView(index+1);$('prev').onclick=()=>goToView(index-1);
  canvas.onpointerdown=e=>{canvas.focus();panels();canvas.setPointerCapture(e.pointerId);drag=e};
  canvas.onpointermove=e=>{
    if(!drag||drag.pointerId!==e.pointerId)return;
    const mult=engine.camera.fov*.0174533/innerHeight;
    turn((drag.clientX-e.clientX)*mult,(drag.clientY-e.clientY)*mult);drag=e;
  };
  canvas.onlostpointercapture=()=>drag=null;
  canvas.onwheel=e=>{e.preventDefault();
    if(pilot.third){pilot.wheel(e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1));dirty=true;return}
    zoom=T.MathUtils.clamp(zoom*Math.exp(-e.deltaY*.001),.74,3.5);projection()};
  window.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey)return;
    if(e.code==='Space'||e.key===' '){
      if(e.isComposing||e.target.matches('input,select,button,textarea,[contenteditable]'))return;
      e.preventDefault();
      if(!e.repeat)requestJump();
      return;
    }
    if(e.code==='Escape'){
      if(e.repeat)return;
      if($('ui').hidden)toggle();else if(panelOpen())panels();else mapBack();
      canvas.focus();return;
    }
    if(e.target.matches('input,select')&&e.code.startsWith('Arrow'))return;
    if(['ArrowLeft','ArrowUp','ArrowRight','ArrowDown'].includes(e.code))e.preventDefault();
    if(/^(?:Arrow(?:Left|Right|Up|Down)|Key[WASDQE]|Shift(?:Left|Right))$/.test(e.code))keys.add(e.code);
    if(e.repeat)return;
    if(engine.walk.airborne&&/^Key[WASD]$/.test(e.code))captureDirection();
    const digit=/^(?:Digit|Numpad)([1-4])$/.exec(e.code);
    if(digit){goToView(Number(digit[1])-1);return}
    if(e.code==='KeyM')toggleMapSize();
    if(e.code==='KeyV')setMode(!pilot.third);
    if(e.code==='KeyC'&&pilot.third)panels('colors');
    if(e.code==='KeyF'&&pilot.third){pilot.front();dirty=true}
    if(e.code==='KeyR')goToView(index);
    if(e.code==='BracketLeft')goToView(index-1);if(e.code==='BracketRight')goToView(index+1);
    if(e.code==='KeyH')toggle();
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',()=>{releaseKeys();drag=null;releaseStick()});
  window.addEventListener('resize',resize);
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();error(new Error('GPU の接続が切れました。'))});
}
function turn(h,v){
  pilot.orbit(h,v);dirty=true;
}
let currentArea=null,currentLevel='',candidate=null,firstSeen=0;
function updateGuide(immediate=false){
  const walk=engine.walk,p=pilot.position;
  const area=locate(p.x,p.z,walk.guideFloor,walk.riding!==null);
  const level=area.code||levelName(walk.guideFloor);
  if(area!==candidate){candidate=area;firstSeen=lastTime}
  // Position and heading update even between room changes, before the
  // debounced guide returns. Use the walker, not the orbiting camera.
  const stable=immediate||walk.riding||lastTime-firstSeen>=90;
  const shown=stable||!currentArea||level!==currentLevel?area:currentArea;
  if(mapState!==MAP_HIDDEN)floorMap.update(p,pilot.yaw,walk.guideFloor,shown.name,mapState===MAP_MAX);
  if(!immediate&&area===currentArea&&level===currentLevel)return;
  // Ignore rapid boundary crossings when running, but always settle after a stop.
  if(!stable)return;
  currentArea=area;currentLevel=level;
  $('place').textContent=area.name;
  $('floor').textContent=level;
  const original=area.name===views[index].label&&levelName(walk.guideFloor)===floor(index);
  $('number').hidden=!original;
  $('locPin').hidden=original;
  $('select').setAttribute('aria-label','現在地 '+level+' '+area.name+'　視点を選ぶ');
  $('roomGuide').hidden=!area.text;
  $('roomGuide').scrollTop=0;
  $('roomName').textContent='展示解説';
  $('summary').setAttribute('aria-label',area.name+'の展示解説');
  $('roomCode').textContent=area.code;
  $('description').textContent=area.text;
  $('sectionLabel').textContent=area.group;
  $('sectionLabel').hidden=!area.group;
}
document.addEventListener('visibilitychange',()=>{lastTime=null;releaseKeys();releaseStick();drag=null});
function update(time){
  const walk=engine.walk;
  // Fixed scene clock, independent of display refresh. Carry fractional
  // time to the next callback and process every animation frame in order.
  const frameMs=1000/walk.fps;
  if(lastTime===null)lastTime=time;
  const due=Math.floor((time-lastTime+1e-5)/frameMs);
  if(due<1){requestAnimationFrame(update);return}
  lastTime+=due*frameMs;
  const steps=Math.min(due,Math.ceil(walk.fps/2));
  const dt=Math.min(.16,steps/walk.fps);
  let dx=0,dy=0,dz=0;
  let sprint=keys.has('ShiftLeft')||keys.has('ShiftRight');
  let tapped=false;
  if(keys.size||stick.id!==null||jumpX||jumpZ){
    let x=axis('KeyD','KeyA'),z=axis('KeyS','KeyW'),y=axis('KeyE','KeyQ'),amount=1;
    if(walk.airborne&&(jumpX||jumpZ)&&stick.id===null&&
        !keys.has('KeyA')&&!keys.has('KeyD')&&!keys.has('KeyW')&&!keys.has('KeyS')){
      x=jumpX;z=jumpZ;tapped=true;
    }
    jumpX=jumpZ=0;
    if(stick.id!==null&&!x&&!z){
      x=stick.x;z=stick.z;
      sprint=sprint||stick.running;
      amount=T.MathUtils.clamp((Math.hypot(x,z)-.11)/.89,0,1);
    }
    const ry=axis('ArrowLeft','ArrowRight'),rx=axis('ArrowUp','ArrowDown');
    if(ry||rx)turn(ry*dt*1.28,rx*dt*1.28);
    if(pilot.third&&y){turn(0,-y*dt*.77);y=0}
    if(x||y||z){
      const dist=(sprint?5/BASE_SPEED:1)*cfg.speed*dt*amount/Math.hypot(x,y,z);
      const c=Math.cos(pilot.yaw),s=Math.sin(pilot.yaw);
      dx=(x*c+z*s)*dist;dz=(z*c-x*s)*dist;dy=y*dist;dirty=true;
    }
  }
  // Sample camera-relative controls on every physics tick, through the
  // apex and the entire descent. Ease changes of heading, but do not
  // coast on key release or carry a correction into the next landing.
  const xStep=dx/steps,zStep=dz/steps;
  for(let i=0;i<steps;i++){
    let mx=tapped&&i>0?0:xStep,mz=tapped&&i>0?0:zStep;
    if(walk.airborne&&(mx||mz)){
      if(airX||airZ){
        const keep=Math.exp(-42/walk.fps);
        mx+=(airX-mx)*keep;mz+=(airZ-mz)*keep;
      }
      airX=mx;airZ=mz;
    }else airX=airZ=0;
    if(pilot.simulate(1/walk.fps,mx,dy/steps,mz,sprint))dirty=true;
  }
  if(pilot.updateCamera(dt))dirty=true;
  if(pilot.pose(dt))dirty=true;
  if(engine.syncMotion())dirty=true;
  updateGuide();
  if(dirty){try{engine.draw(cfg)}catch(e){error(e);return}dirty=false}
  requestAnimationFrame(update);
}
async function start(){
  progress('館内の形状を読み込み中',18);
  [views,engine]=await Promise.all([fetch('./views.json').then(r=>r.json()),build(canvas,progress)]);
  if(views.length!==4||views.some(v=>!v.label))throw Error('視点データを確認してください');
  pilot=makePilot(engine);controls();engine.resize(cfg.scale);
  goToView(viewFromHash());setMode(true);
  progress('最初の視点を描画中',92);await waitPaint();
  engine.draw(cfg);dirty=false;await waitPaint();$('loading').hidden=true;$('ui').hidden=false;
  requestAnimationFrame(update);
}
start().catch(error);
