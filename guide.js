// Kyoto National Museum, 平成知新館 展示案内, March 2026, floor guide p. 3.
// Model coordinates are in metres. The source plan's north is Three.js -Z.
// Labels are separate from the four saved camera positions.
const southBenches=[2.42,8.52,17.82,23.92,33.22,39.32,45.02];
const painting='絵巻、肖像画、仏画、水墨画、さらに桃山から江戸時代にかけての屏風や襖絵などを展示。また、日本にもたらされた中国の絵画も展示。';
const area=(name,code='',text='',group='')=>Object.freeze({name,code,text,group});
const a={
  museum:area('平成知新館'),gallery:area('名品ギャラリー'),
  front:area('正面入口'),west:area('西側入口'),desk:area('受付'),shop:area('ショップ'),
  lift:area('エレベーター'),rest:area('休憩用ベンチ'),wc:area('トイレ'),
  lockers:area('コインロッカー'),baby:area('授乳室'),
  lounge:area('ラウンジ'),lab:area('ミュージアムラボラトリー'),
  reference:area('レファレンスコーナー','2F','参考図書や文化財マップなどを設置。文化財に関する様々な情報に触れることができます。'),
  hall:area('講堂（シアター）','BF','当館の名品を4Kやハイビジョン映像で紹介。また、当館研究員などが展示作品、文化財について解説をする講演会を開催。'),
  sculpture:area('彫刻','1F-1','平安・鎌倉時代の日本の仏像や神像を中心にインド・ガンダーラ・中国・朝鮮半島の仏像なども展示。'),
  special:area('特別展示室','1F-2'),
  calligraphy:area('書跡','1F-3','視覚芸術としての日本・中国の書を中心に、経典などの典籍、古文書や古記録も展示。'),
  fabric:area('染織','1F-4','日本の古代から近世に及ぶ染織品を中心に、染織技術の発達、意匠の意味などを紹介。'),
  metal:area('金工','1F-5','仏教寺院の儀式・荘厳・供養などに用いられた仏具や、寺社奉納品としての銅鏡、金属や七宝による錺金具、茶湯釜、さらに刀剣や甲冑といった武具類などを展示。'),
  lacquer:area('漆工','1F-6','日本の代表的な工芸品である蒔絵を中心に、中国、朝鮮半島、琉球などの漆芸品も随時展示。'),
  paintings:area('絵画','2F-1～5',painting),
  ceramics:area('陶磁','3F-1','奈良から江戸時代にわたって用いられた日本の陶磁器を展示。また、中国の漢から唐時代の俑、宋・元時代の青磁や天目、元・明時代の青花や五彩磁、朝鮮半島の陶磁を展示。'),
  archaeology:area('考古','3F-2','日本各地から出土した縄文・弥生時代の土器や石器、古墳時代の埴輪や鏡のほか、飛鳥から平安時代の瓦、経塚出土品などさまざまな考古遺物を展示。')
};
const pictures=['絵巻','仏画','中世絵画','近世絵画','中国絵画'].map((label,i)=>
  area(label,'2F-'+(i+1),painting,'絵画　2F-1～5 共通'));
export function levelName(floor){
  return floor< -2.25?'BF':floor<2.25?'1F':floor<6.75?'2F':'3F';
}

export function locate(x,z,floor,inCar=false){
  const y=-z;
  if(inCar)return a.lift;
  const level=levelName(floor);
  const rect=(left,right,south,north)=>x>=left&&x<right&&y>=south&&y<north;
  if(level==='BF'){
    if(rect(72.9,94.3,16.96,30.04))return a.hall;
    return a.museum;
  }
  // Use the walker's supporting surface, not the adjustable camera eye.
  // Avoid announcing a gallery through the slab above or below a stair.
  const landing=level==='1F'?0:level==='2F'?4.5:9;
  if(Math.abs(floor-landing)>.09)return x>=0&&x<60&&y>0?a.gallery:a.museum;
  if(rect(62.36,68.41,13.29,14.82)||rect(-6.71,-3.58,20.05,21.69))return a.lift;
  if(rect(-7.95,-5.78,12.8,15.55))return a.rest;
  if(level==='1F'){
    if(rect(0,60.14,0,30.84)){
      if(y<13.03)return x<18.6?a.calligraphy:x<33.6?a.fabric:x<45.1?a.metal:a.lacquer;
      if(x<14.59&&y>=17.18)return a.special;
      if(x>=14.59&&y>=16.66)return a.sculpture;
      return a.gallery;
    }
    if(rect(64.2,75.9,-8.2,0))return a.front;
    if(rect(-13.55,-5.15,-4.6,2.5))return a.west;
    if(rect(60.28,67.8,0,8.15))return a.desk;
    if(rect(75.8,90.24,-.28,9.01))return a.shop;
    if(rect(68.5,75.67,16.82,25.6))return x<70.4&&y>=21.6?a.baby:a.lockers;
    if(rect(75.67,85.71,16.82,25.6))return a.wc;
    if(rect(2.1,48.7,-2.75,-.29)&&southBenches.some(a=>x>=a-.3&&x<a+3.65))return a.rest;
  }else if(level==='2F'){
    if(rect(0,60.14,0,30.56)){
      if(y<13.17)return pictures[x<13.2?1:x<30?2:x<46.7?3:4];
      if(y>=17.36&&x<15.05)return pictures[0];
      return a.paintings;
    }
    if(rect(63.95,74.03,-7,0))return a.lounge;
    if(rect(77.52,85.93,22.85,30.8))return a.lab;
    if(rect(68.5,77.52,16.75,28.24))return a.reference;
  }else if(level==='3F'){
    if(rect(0,60.14,12.98,35.61))return x<37.55?a.archaeology:a.ceramics;
  }
  if(level!=='1F'){
    if(rect(77.48,85.7,16.84,22.85))return a.wc;
    if(rect(72.25,75.75,14.66,16.8))return a.rest;
  }
  // Unnamed shared circulation does not inherit the last room's text.
  return a.museum;
}
