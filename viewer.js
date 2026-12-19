import {build,waitPaint} from './render.js';
import * as T from './three.module.min.js';

const $=id=>document.getElementById(id);
const icons={left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',up:'M5 15l7-7 7 7',close:'M5 5l14 14M19 5L5 19',
  full:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  sliders:'M3 6h4m4 0h10M3 12h11m4 0h3M3 18h3m4 0h11M7 4h4v4H7zM14 10h4v4h-4zM6 16h4v4H6z',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.4 2.7C12 12.4 12 13 12 14m0 3v.3',
  reset:'M4 10a8.4 8.4 0 1 1 1.1 7M4 4v6h6',
  eye:'M1 12Q12-4 23 12Q12 28 1 12ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0'};
for(const el of document.querySelectorAll('[data-icon]'))el.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" aria-hidden="true"><path d="'+icons[el.dataset.icon]+'"/></svg>';
const defaults={ao:1.13,radius:.53,exposure:1.08,grain:1,sizing:1,scale:1};
const cfg={...defaults};
const canvas=$('museum'),keys=new Set();
const START_VIEW=2; // 1F entrance hall, numbered independently of the initial view.
let views,engine,index=START_VIEW-1,drag=null,dirty=true,lastTime=0,zoom=1;
const progress=(msg,p)=>{document.querySelector('#loading output').textContent=msg;document.querySelector('#track i').style.width=p+'%'};
function error(e){
  console.error(e);$('loading').hidden=false;$('ui').hidden=true;$('reload').hidden=false;$('reload').onclick=()=>location.reload();
  progress('表示を開始できませんでした。Chrome または Edge で WebGL 2 を有効にし、Start.bat から開いてください。 '+e.message,0);
}
function floor(i){
  const z=views[i].p[2];return z<0?'B1F':z>8?'3F':z>4?'2F':'1F';
}
function jump(i){
  index=(i+views.length)%views.length;
  const v=views[index],cam=engine.camera;
  cam.position.set(v.p[0],v.p[2],-v.p[1]);cam.lookAt(cam.position.clone().add(new T.Vector3(v.d[0],v.d[2],-v.d[1])));
  engine.walk.reset(cam.position);
  engine.syncMotion();lastTime=0;keys.clear();
  zoom=1;projection();dirty=true;
  $('number').textContent=String(index+1);
  $('select').setAttribute('aria-label','視点を選ぶ　現在の視点 '+(index+1)+' '+v.label);
  for(const [j,btn] of Array.from($('list').children).entries()){
    btn.classList.toggle('active',j===index);
    btn.setAttribute('aria-current',String(j===index));
  }
  showLift();
  panels();canvas.focus({preventScroll:true});history.replaceState(null,'','#'+(index+1));
}
function projection(){
  const cam=engine.camera,v=views[index],aspect=cam.aspect;
  const fov=2*Math.atan(18/(v.lens*Math.max(1.08,aspect)*zoom));
  cam.fov=fov*180/Math.PI;
  const shift=v.shift*Math.min(1.9,aspect)*zoom;
  cam.setViewOffset(innerWidth,innerHeight,0,-innerHeight*shift,innerWidth,innerHeight);
  cam.updateProjectionMatrix();dirty=true;
}
function resize(){engine.resize(cfg.scale);projection()}
function panels(which){
  for(const [id,btn] of [['options','settings'],['places','select'],['instructions','help']]){
    const open=id===which&&$(id).hidden;$(id).hidden=!open;
    $(btn).classList.toggle('on',open);$(btn).setAttribute('aria-expanded',String(open));
    if(open&&id==='places')$('list').querySelector('.active')?.scrollIntoView({block:'nearest'});
  }
}
function createList(){
  views.forEach((view,i)=>{
    const btn=document.createElement('button');
    const n=document.createElement('span'),level=document.createElement('span');
    n.className='number';n.textContent=String(i+1);
    level.className='level';level.textContent=floor(i);
    btn.append(n,view.label,level);
    btn.onclick=()=>jump(i);
    $('list').append(btn);
  });
}
function viewFromHash(){
  const n=Number(location.hash.slice(1));
  return Number.isInteger(n)&&n>=1&&n<=views.length?n-1:START_VIEW-1;
}
function toggle(){panels();$('ui').hidden=!$('ui').hidden;$('show').hidden=!$('ui').hidden}
function controls(){
  const options=[['ao','AO の強さ',0,2.4,.01],['radius','AO の半径',.08,1.6,.01],['grain','木目の濃さ',0,2,.01],['sizing','木目の密度',.35,2.5,.01],['exposure','明るさ',.35,2.5,.01]];
  for(const [k,label,min,max,step] of options){
    const group=document.createElement('div');
    group.innerHTML='<div class="row"><label for="'+k+'">'+label+'</label><output id="'+k+'Txt"></output></div><input type="range" id="'+k+'" min="'+min+'" max="'+max+'" step="'+step+'">';
    $('sliders').append(group);
    $(k).oninput=()=>{cfg[k]=Number($(k).value);$(k+'Txt').textContent=cfg[k]===0?'オフ':cfg[k].toFixed(2)+(k==='radius'?' m':'');dirty=true};
    $(k).value=cfg[k];$(k).oninput();
  }
  $('res').onchange=()=>{cfg.scale=Number($('res').value);resize()};
  $('defaults').onclick=()=>{for(const [k] of options){$(k).value=defaults[k];$(k).oninput()}$('res').value='1';$('res').onchange()};
  createList();
  window.addEventListener('hashchange',()=>jump(viewFromHash()));
  $('settings').onclick=()=>panels('options');$('help').onclick=()=>panels('instructions');$('select').onclick=()=>panels('places');
  document.querySelectorAll('.close').forEach(el=>el.onclick=()=>panels());
  $('full').onclick=async()=>{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()};
  $('hide').onclick=$('show').onclick=toggle;
  $('reset').onclick=()=>jump(index);$('next').onclick=()=>jump(index+1);$('prev').onclick=()=>jump(index-1);
  canvas.onpointerdown=e=>{canvas.focus();panels();canvas.setPointerCapture(e.pointerId);drag=e};
  canvas.onpointermove=e=>{
    if(!drag||drag.pointerId!==e.pointerId)return;
    const mult=engine.camera.fov*.0174533/innerHeight;
    turn((drag.clientX-e.clientX)*mult,(drag.clientY-e.clientY)*mult);drag=e;
  };
  canvas.onlostpointercapture=()=>drag=null;
  canvas.onwheel=e=>{e.preventDefault();zoom=T.MathUtils.clamp(zoom*Math.exp(-e.deltaY*.001),.74,3.5);projection()};
  window.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey)return;
    if(e.code==='Escape'){if($('ui').hidden)toggle();else panels();canvas.focus();return}
    if(e.target.matches('input,select')&&e.code.startsWith('Arrow'))return;
    if(['ArrowLeft','ArrowUp','ArrowRight','ArrowDown'].includes(e.code))e.preventDefault();
    if(/^(?:Arrow(?:Left|Right|Up|Down)|Key[WASDQE]|Shift(?:Left|Right))$/.test(e.code))keys.add(e.code);
    if(e.repeat)return;
    const digit=/^(?:Digit|Numpad)([1-4])$/.exec(e.code);
    if(digit){jump(Number(digit[1])-1);return}
    if(e.code==='KeyR')jump(index);
    if(e.code==='BracketLeft')jump(index-1);if(e.code==='BracketRight')jump(index+1);
    if(e.code==='KeyH')toggle();
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',()=>{keys.clear();drag=null});
  window.addEventListener('resize',resize);
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();error(new Error('GPU の接続が切れました。'))});
}
function turn(h,v){
  const rot=engine.camera.rotation;
  rot.y+=h;rot.x=T.MathUtils.clamp(rot.x+v,-1.53,1.53);dirty=true;
}
const liftNames=['東 A','東 B','西'];
function showLift(){
  const info=engine.walk.info(),box=$('liftState');
  const h=engine.walk.floor;
  const current=h< -2.25?'B1F':h<2.25?'1F':h<6.75?'2F':'3F';
  const level=info?.inside?info.level:current;
  if($('floor').textContent!==level)$('floor').textContent=level;
  const title=info?.inside?liftNames[info.car]+'・乗車中':views[index].label;
  if($('place').textContent!==title)$('place').textContent=title;
  if(!info){if(!box.hidden)box.hidden=true;return}
  const l=engine.walk.lifts[info.car],cam=engine.camera;
  const facing=-Math.cos(cam.rotation.y)*l.sign;
  if(!info.inside&&facing<.22&&info.state!=='出入口で待機中'){
    if(!box.hidden)box.hidden=true;return
  }
  const hint=info.state==='出入口で待機中'?'扉から離れてください':
    (info.board?(facing>.91&&Math.abs(cam.position.x-l.x)<.42?'W で乗車':'乗車できます'):info.inside&&info.state==='開放中'?'降りられます':info.state);
  const message=info.level+' · '+hint;
  if(box.textContent!==message)box.textContent=message;
  if(box.hidden)box.hidden=false;
}
document.addEventListener('visibilitychange',()=>{lastTime=0;keys.clear()});
function update(time){
  const elapsed=lastTime?Math.min(.5,Math.max(0,(time-lastTime)/1000)):0;lastTime=time;
  const dt=Math.min(.16,elapsed);
  const walk=engine.walk;
  let dx=0,dy=0,dz=0;
  if(keys.size){
    const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
    const x=axis('KeyD','KeyA'),z=axis('KeyS','KeyW'),y=axis('KeyE','KeyQ');
    const ry=axis('ArrowLeft','ArrowRight'),rx=axis('ArrowUp','ArrowDown');
    if(ry||rx)turn(ry*dt*1.28,rx*dt*1.28);
    if(x||y||z){
      const cam=engine.camera,dist=(keys.has('ShiftLeft')||keys.has('ShiftRight')?5:1.65)*dt/Math.hypot(x,y,z);
      const c=Math.cos(cam.rotation.y),s=Math.sin(cam.rotation.y);
      dx=(x*c+z*s)*dist;dz=(z*c-x*s)*dist;dy=y*dist;
      dirty=true;
    }
  }
  // Run the door sensor and the rider in small time steps even at low FPS.
  const steps=Math.max(1,Math.ceil(elapsed*60));
  for(let i=0;i<steps;i++){
    if(dx||dy||dz)walk.move(dx/steps,dy/steps,dz/steps);
    if(walk.advance(elapsed/steps))dirty=true;
  }
  if(engine.syncMotion())dirty=true;
  showLift();
  if(dirty){try{engine.draw(cfg)}catch(e){error(e);return}dirty=false}
  requestAnimationFrame(update);
}
async function start(){
  progress('館内の形状を読み込み中',18);
  [views,engine]=await Promise.all([fetch('./views.json').then(r=>r.json()),build(canvas,progress)]);
  if(views.length!==4||views.some(v=>!v.label))throw Error('視点データを確認してください');
  controls();engine.resize(cfg.scale);
  jump(viewFromHash());
  progress('最初の視点を描画中',92);await waitPaint();
  engine.draw(cfg);dirty=false;await waitPaint();$('loading').hidden=true;$('ui').hidden=false;
  requestAnimationFrame(update);
}
start().catch(error);
