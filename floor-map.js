import {plans} from './plan-geometry.js';
import {levelName} from './guide.js';

// Room tints and names follow guide.js. Geometry, view direction and the
// live position share one north-up coordinate system (north is -Z).
const gallery='#efd9c5',facility='#cce1dc',floor='#fffefa',ink='#514940';
const maps={
  BF:{
    bounds:[65.5,-31.3,94.2,-7.1],
    rooms:[[73,-29.9,94.2,-17.1]],
    labels:[[81,-23.5,'講堂'],[69.2,-13.2,'通路'],[91.15,-23.5,'舞台']],
  },
  '1F':{
    bounds:[-13.3,-30.5,90.1,11.91],
    rooms:[[0,-30.5,14.13,-17.2],[15.05,-30.5,60,-16.66],[0,-13,60,0],
      [68.65,-25.5,85.65,-16.8,facility],[75.9,-8.98,90.1,.26,facility],[60.28,-8.1,67.2,-.08,facility]],
    labels:[[7.1,-24,'特別展示','特別展示室'],[37.4,-23.8,'彫刻'],[9.3,-6.4,'書跡'],
      [26.1,-6.4,'染織'],[39.35,-6.4,'金工'],[52.55,-6.4,'漆工'],
      [82.9,-3.5,'ショップ'],[80.66,-21.15,'WC'],[72.1,-21.15,'','ロッカー'],
      [64,-4.6,'','受付'],[69.7,5.1,'','正面入口'],[-5,2.3,'','西側入口']],
  },
  '2F':{
    bounds:[-8,-30.6,90.1,6.91],
    rooms:[[0,-30.5,14.8,-17.35],[0,-13.17,60,0],[63.99,.28,74,6.91,facility],
      [68.65,-28,77.48,-16.76,facility],[77.48,-30.56,85.7,-22.91,facility],[77.48,-22.7,85.65,-16.8,facility]],
    labels:[[7.2,-24.1,'絵巻'],[6.6,-6.4,'仏画'],[21.6,-6.4,'中世絵画'],[38.35,-6.4,'近世絵画'],
      [53.35,-6.4,'中国絵画'],[81.55,-19.8,'WC'],[38.4,-24.1,'吹き抜け'],
      [69.02,3.6,'','ラウンジ'],[73.1,-22.9,'','レファレンス'],[73.1,-21.1,'','コーナー'],[81.55,-26.8,'','ラボ']],
  },
  '3F':{
    bounds:[-8,-35.4,90.1,-3.3],
    rooms:[[15.53,-30.5,37.55,-20.36],[37.55,-30.5,60,-20.36],[77.48,-22.72,85.65,-16.8,facility]],
    labels:[[26.5,-25.45,'考古'],[48.84,-25.45,'陶磁'],[81.55,-19.8,'WC'],[30,-12,'吹き抜け']],
  }
};
const num=x=>+x.toFixed(3);
const box=(a,b,c,d,fill,more='')=>`<rect x="${a}" y="${b}" width="${num(c-a)}" height="${num(d-b)}" fill="${fill}" ${more}/>`;
function stairs([a,b,c,d]){
  const vertical=d-b>c-a,n=Math.round(Math.max(c-a,d-b)/.64);
  let lines='';
  for(let i=1;i<n;i++){
    lines+=vertical?`M${a} ${num(b+(d-b)*i/n)}H${c}`:`M${num(a+(c-a)*i/n)} ${b}V${d}`;
  }
  return `<g stroke="#8d867c" stroke-width=".17">${box(a,b,c,d,'#ded9ce')}<path d="${lines}"/></g>`;
}
function fittings(key){
  let out='';
  if(key==='BF'){
    out+=box(88.58,-29.9,94.2,-17.1,'#dfc0a0');
    for(let i=0;i<12;i++)for(const z of [-28.9,-25.87,-20.91])
      out+=box(75.27+i*1.014,z,75.80+i*1.014,z+(z===-25.87?4.73:2.66),'#e1c3a9');
  }else{
    for(const x of [62.36,65.43,-6.68]){
      const z=x<0?-21.55:-13.37;
      out+=box(x,z,x+3,z+3.53,'#63847f','rx=".28"');
      out+=`<path fill="none" stroke="white" stroke-width=".32" d="M${x+.77} ${z+1.44}l.73 -.73 .73 .73m-1.46 .68 .73 .73 .73 -.73"/>`;
    }
    if(key==='1F'){
      for(const x of [76.84,80.42,84])for(const z of [-5.79,-2.46])out+=box(x,z,x+2.36,z+1.24,'#acd1c9');
      for(const x of [2.42,8.52,17.82,23.92,33.22,39.32,45.02])out+=box(x,1.16,x+3.33,1.76,'#bcb3a3');
    }
  }
  return out;
}
function frame(key,wide){
  const w=wide?800:320,h=wide?428:182;
  const [left,top,right,bottom]=maps[key].bounds;
  const s=Math.min((w-(wide?58:32))/(right-left),(wide?306:119)/(bottom-top));
  return {w,h,s,x:w/2-s*(left+right)/2,y:(wide?214:106)-s*(top+bottom)/2};
}
function label(x,y,title,size,color,weight=500){
  return `<text x="${num(x)}" y="${num(y+size*.34)}" text-anchor="middle" fill="${color}" font-size="${size}" font-weight="${weight}">${title}</text>`;
}
function legend(key){
  if(key==='BF')return `<g transform="translate(0 400)">
    <path stroke="#ded9cf" d="M22 -22H778"/>
    <circle cx="202" r="6" fill="#ce402b"/><path d="M211 0l-5 -4v8Z" fill="#ce402b"/>
    ${label(272,0,'現在地・視線',14,ink)}
    ${box(365,-7,383,7,gallery)}${label(414,0,'講堂',14,ink)}
    <g transform="translate(501 -6) scale(4)">${stairs([0,0,5,3])}</g>${label(571,0,'1階へ',14,ink)}
  </g>`;
  return `<g transform="translate(0 400)">
    <path stroke="#ded9cf" d="M22 -22H778"/>
    <circle cx="137" r="6" fill="#ce402b"/><path d="M146 0l-5 -4v8Z" fill="#ce402b"/>
    ${label(207,0,'現在地・視線',14,ink)}
    ${box(288,-7,306,7,gallery)}${label(341,0,'展示室',14,ink)}
    ${box(405,-7,423,7,facility)}${label(454,0,'施設',14,ink)}
    <g transform="translate(510 -6) scale(4)">${stairs([0,0,5,3])}</g>${label(561,0,'階段',14,ink)}
    ${box(612,-8,629,8,'#63847f','rx="2"')}<path stroke="white" stroke-width="1.6" fill="none" d="M617 -2l3.5 -3 3.5 3m-7 4 3.5 3 3.5 -3"/>${label(653,0,'EV',14,ink)}
  </g>`;
}
function artwork(key,wide,expanded,labelsAt){
  const {w,h,s,x,y}=frame(key,wide),p=plans[key],f=maps[key];
  const mid=wide?28:18,bw=wide?48:34,bh=wide?30:22,pad=wide?21:11;
  const sw=(wide?1.65:1.06)/s;
  const heading=expanded?'M-6 -6L6 6M-6 6L6 -6':'M-7 1V7H-1M7 -1V-7H1M-7 7L7 -7';
  let labels='';
  for(const [a,b,small,large] of f.labels){
    const name=wide&&large?large:small;
    if(!name)continue;
    const voidArea=name==='吹き抜け';
    const size=wide?(small?16:name==='レファレンス'?10.1:name==='ロッカー'?11:13):(name.length>=4?8.65:9.7);
    const id='mapText'+labelsAt.length;
    labelsAt.push({id,x:x+a*s,y:y+b*s,dx:size*name.length*.49+(wide?9:7),dy:size*.5+(wide?10:8)});
    labels+=`<g id="${id}">`;
    labels+=label(x+a*s,y+b*s,name,size,voidArea?'#827969':ink,voidArea?400:600)+'</g>';
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true" font-family="'Yu Gothic UI','Hiragino Sans','Noto Sans CJK JP',sans-serif">
    <rect width="${w}" height="${h}" rx="7" fill="#f8f6f0" fill-opacity=".975"/>
    ${box(pad,mid-bh/2,pad+bw,mid+bh/2,'#923c2a','rx="4"')}
    <g font-family="Georgia,serif">${label(pad+bw/2,mid,key,wide?20:14,'#fffaf2',700)}</g>
    <text id="mapName" x="${pad+bw+(wide?15:10)}" y="${mid+(wide?6:4.5)}" fill="#302b25" font-size="${wide?19:13}" font-weight="600"></text>
    <g transform="translate(${w-(wide?92:64)} ${mid})" fill="#544c40">
      ${label(-11,0,'N',wide?13:10,ink,700)}<path d="M1 -9L6 7 1 4 -4 7Z"/>
    </g>
    <path d="M${pad} ${2*mid}H${w-pad}" stroke="#d9d4ca" stroke-width="1"/>
    <path transform="translate(${w-(wide?32:21)} ${mid}) scale(${wide?1.42:1})" d="${heading}" stroke="#655e53" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <g transform="translate(${x} ${y}) scale(${s})">
      <path fill="${floor}" fill-rule="evenodd" d="${p.floor}"/>
      ${f.rooms.map(([a,b,c,d,col])=>box(a,b,c,d,col||gallery)).join('')}
      ${fittings(key)}${p.stairs.map(stairs).join('')}
      <path d="${p.walls}" fill="#817869" stroke="#817869" stroke-width="${.36/s}" fill-rule="evenodd"/>
      <path d="${p.floor}" stroke="#7e7669" fill="none" stroke-width="${sw}" stroke-linejoin="round"/>
    </g>
    ${labels}${wide?legend(key):''}
    <g id="mapMarker"><g transform="scale(${wide?1.36:1})">
      <circle r="10" fill="#d63b24" fill-opacity=".16"/>
      <path d="M0 0L-10 -15Q0 -21 10 -15Z" fill="#ce402b" fill-opacity=".2"/>
      <path d="M0 -14L5 -5 0 -6.4 -5 -5Z" stroke="#fff" stroke-width="1.3" stroke-linejoin="round" fill="#b02715"/>
      <circle r="5.6" stroke="white" stroke-width="2" fill="#d2381f"/>
    </g></g>
  </svg>`;
}

// Rebuild the paths only on a floor or layout change. Normal walking and
// looking around need a single transform, even inside the same room.
export function createFloorMap(button,shade){
  let wide=false,key='',place='',prev='',marker,name,layout,detailed;
  const labels=[];
  function update(p,yaw,height,area){
    const next=levelName(height);
    const detail=wide&&innerWidth>=560;
    if(next!==key||detail!==detailed){
      key=next;detailed=detail;layout=frame(key,detail);
      labels.length=0;
      button.innerHTML=artwork(key,detail,wide,labels);
      for(const item of labels)item.node=document.getElementById(item.id);
      marker=document.getElementById('mapMarker');
      name=document.getElementById('mapName');
      place=prev='';
    }
    if(place!==area){
      place=area;name.textContent=area;
      button.setAttribute('aria-label',`現在地 ${key} ${area}　フロアマップを${wide?'縮小':'拡大'}`);
    }
    const {x,y,s}=layout;
    const px=num(x+p.x*s),py=num(y+p.z*s);
    const t=`translate(${px} ${py}) rotate(${num(-yaw*180/Math.PI)})`;
    if(t===prev)return;
    marker.setAttribute('transform',t);prev=t;
    // Keep the marker legible without erasing any walls or stair treads.
    for(const item of labels){
      const covered=Math.abs(px-item.x)<item.dx&&Math.abs(py-item.y)<item.dy;
      if(covered!==item.covered){
        item.covered=covered;
        item.node.setAttribute('visibility',covered?'hidden':'visible');
      }
    }
  }
  function expand(value){
    if(value===wide)return;
    wide=value;key='';
    shade.hidden=!wide;
    button.setAttribute('aria-expanded',String(wide));
    button.title=wide?'地図を閉じる（M / Esc）':'フロアマップを拡大（M）';
  }
  return {update,expand,get wide(){return wide}};
}
