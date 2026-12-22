import * as T from './three.module.min.js';

// Four seamless, seeded fields. Red is longitudinal timber, green is mineral,
// blue is the fine aggregate and alpha is the coarse growth pattern.
export function surfaceAtlas(){
  let seed=28719;
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)-.5;
  const n=1024, f=new Float32Array(n*n), px=new Uint8Array(n*n*4);
  for(let i=0;i<f.length;i++) f[i]=rnd();
  function field(x,y,w,h) {
    x*=w; y*=h;
    const i=Math.floor(x), j=Math.floor(y), x0=i&(w-1), x1=(i+1)&(w-1);
    const y0=(j&(h-1))*n,y1=((j+1)&(h-1))*n;
    let a=x-i,b=y-j; a=a*a*(3-2*a); b=b*b*(3-2*b);
    return (1-b)*((1-a)*f[x0+y0]+a*f[x1+y0])+b*((1-a)*f[x0+y1]+a*f[x1+y1]);
  }
  const byte=v=>Math.max(0,Math.min(255,Math.round(127.5+v*255)));
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=x/n,v=y/n,i=4*(x+n*y);
    const t=v+.056*field(u,v,4,4)+.014*field(u,v,8,16)+.002*field(u,v,16,64);
    const wave=(t*44+1.3*field(u,t,4,32))*Math.PI*2;
    const ring=Math.pow(.5-.5*Math.cos(wave),7);
    const grain=.48*field(u,t,8,256)+.25*field(u,t,32,512)+.13*field(u,t,64,1024);
    const cloud=.55*field(u,v,4,4)+.28*field(u,v,16,16)+.2*field(u,v,64,64);
    px[i]=byte(grain-.24*(ring-.2)+.25*field(u,t,4,64));
    px[i+1]=byte(cloud+.12*field(u,v,256,256));
    px[i+2]=byte(.68*rnd()+.48*field(u,v,256,256));
    px[i+3]=byte(.65*field(u,t,2,16)+.3*field(u,t,4,32));
  }
  const tex=new T.DataTexture(px,n,n,T.RGBAFormat);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.magFilter=T.LinearFilter;
  tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.anisotropy=4;tex.needsUpdate=true;
  return tex;
}

const vertexShader=`
varying vec3 pos,litPos;
varying vec2 st;
void main(){
  pos=(modelMatrix*vec4(position,1.)).xyz; st=uv; litPos=position;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const fragmentShader=`
varying vec3 pos,litPos; varying vec2 st;
uniform sampler2D atlas, lights, sunDepth;
uniform mat4 sunMatrix;
uniform vec3 tint;
uniform vec4 bodyAO,footA,footB;
uniform float rough,metal,kind,opacity,glow,grain,sizing,rotateUV,exposure;
uniform vec2 repeatXY;
float contact(vec4 source,vec3 delta,vec3 falloff) {
  return source.w*exp(-dot(delta*delta,falloff));
}
vec3 probe(vec3 p,float k) {
  vec2 tile=vec2(mod(k,8.),floor(k*.125));
  vec2 u=clamp(p.xy,vec2(0.),vec2(319.,127.));
  return texture2D(lights,(tile+(u+.5)/vec2(320.,128.))*.125).rgb;
}
vec3 lightAt(vec3 p) {
  vec3 c=(vec3(p.x,-p.z,p.y)+vec3(16.,12.,7.))/.35;
  float k=clamp(c.z,0.,62.99);
  vec3 L=mix(probe(c,floor(k)),probe(c,floor(k)+1.),fract(k))*2.931;
  return L*L;
}
float sunshine(vec3 p) {
  vec3 q=(sunMatrix*vec4(p,1.)).xyz*.5+.5;
  if(min(q.x,q.y)<.001||max(q.x,q.y)>.999||q.z>1.||q.z<0.) return 0.;
  vec2 sz=vec2(4096.,1024.);
  vec2 f=fract(q.xy*sz-.5),b=(floor(q.xy*sz-.5)+.5)/sz; float l=0.;
  for(int x=-1;x<=2;x++)for(int y=-1;y<=2;y++){
    vec2 v=vec2(float(x),float(y));
    vec2 w=max(vec2(0.),vec2(1.5)-abs(v-f));
    l+=w.x*w.y*step(q.z-.00025,texture2D(sunDepth,b+v/sz).r);
  }
  return min(l*.19,1.);
}
vec3 displayColor(vec3 col){
  col*=exposure;
  col=col*(1.+.16*col)/(1.+col);
  return pow(max(vec3(0.),col),vec3(.45455));
}
void main(){
  vec3 N=normalize(cross(dFdx(pos),dFdy(pos))), V=normalize(cameraPosition-pos);
  float nv=max(.0,dot(N,V)),edge=pow(1.-clamp(nv,0.,1.),4.);
  vec3 R=reflect(-V,N);
  float r=rough;
  vec3 base=tint;
  vec2 uv=mix(st,st.yx,rotateUV);
  vec4 tex=texture2D(atlas,uv*repeatXY*mix(1.,sizing,step(.5,kind)*(1.-step(1.5,kind))))-.5;
  if(kind==1.){
    float band=tex.r*.82+tex.a*.46+tex.g*.18;
    base*=max(vec3(.38),1.+grain*band*vec3(1.03,1.24,1.37));
    r=clamp(r-.115*grain*band,.18,.95);
  }else if(kind==2.){
    base*=1.+tex.g*.23+tex.b*.69;
    r=clamp(r+tex.b*.13,.18,.93);
  }else if(kind==3.){
    base*=1.+.26*tex.g+.22*tex.b+.12*tex.a;
  }else if(kind==4.) {
    float weave=sin(uv.x*1800.)*sin(uv.y*1800.)*(1.-smoothstep(.0004,.002,max(fwidth(uv.x),fwidth(uv.y))));
    base*=1.+.1*tex.g+.38*tex.b+.055*weave;
  }else if(kind==5.) base*=.92+.95*tex.g+.35*tex.b;
  else base*=1.+tex.b*.075;
  vec3 field=lightAt(litPos+N*.12);
  float lobby=(1.-smoothstep(-.3,2.,-pos.z))*smoothstep(-1.,.2,pos.y);
  float outdoor=smoothstep(7.8,10.,pos.z);
  float hemi=clamp(N.y*.5+.5,0.,1.);
  vec3 irradiance=mix(vec3(.24,.195,.153),vec3(.40,.39,.373),hemi);
  irradiance+=field*(.49+.39*hemi)+vec3(.12,.14,.16)*lobby;
  irradiance+=vec3(.44,.46,.49)*outdoor;
  vec3 L=normalize(vec3(-.276,.527,.804));
  float sun=0.;
  if(lobby>.01&&pos.y>-.4&&dot(N,L)>0.) sun=sunshine(pos+N*.025)*lobby;
  irradiance+=sun*max(0.,dot(N,L))*vec3(1.91,1.58,1.19);
  float sky=smoothstep(-.08,.48,R.y);
  float window=smoothstep(.1,.7,R.z)*(1.-smoothstep(.53,.93,abs(R.y)))*lobby;
  float highlight=pow(abs(sin((R.x+.3*R.z)*12.)),9.)*.4+.6;
  vec3 ref=mix(vec3(.14,.12,.10),vec3(.68,.675,.65),sky)+field*.23;
  ref+=vec3(2.,2.35,2.6)*window*highlight;
  ref+=vec3(.85,.78,.65)*(.5+.5*field)*smoothstep(.5,.98,R.y);
  float gloss=pow(max(dot(R,L),0.),mix(155.,6.,r))*sun;
  ref+=vec3(3.,2.7,2.3)*gloss;
  vec3 f0=mix(vec3(.035),base,metal);
  vec3 spec=mix(f0,vec3(.26+.7*metal),edge)*(1.-.77*r);
  vec3 lit=base*(1.-.84*metal)*irradiance+ref*spec+base*glow;
  // Project the pilot's contact shadow on actual receiver surfaces. Using
  // world position keeps it attached to steps, glass borders and lift floors.
  vec3 fromBody=pos-bodyAO.xyz;
  if(bodyAO.w>0. && N.y>.42 && dot(fromBody,fromBody)<.95 && opacity>.99){
    float o=.26*contact(bodyAO,fromBody,vec3(7.5,16.,7.5));
    vec3 ellipsoid=vec3(69.,130.,69.);
    o+=.61*contact(footA,pos-footA.xyz,ellipsoid);
    o+=.61*contact(footB,pos-footB.xyz,ellipsoid);
    lit*=1.-min(.86,o);
  }
  float a=1.;
  if(opacity<1.){
    a=clamp(opacity*.43+edge*.32+.025*window,.04,.48);
    lit=mix(base*.4,ref*.61,.52+edge*.38);
  }
  gl_FragColor=vec4(displayColor(lit),a);
}`;
const timber=['09','10','11','12','13','28','29','34','AC','FX','MF','MO','RB','ST'];
export function makeMaterial(desc,shared){
  const p=desc.pbrMetallicRoughness, [r,g,b,a]=p.baseColorFactor;
  const key=desc.name.slice(0,2),glass=a<1;
  let type=0,repeat=[1,1];
  if(timber.includes(key)){
    type=1;repeat=({MO:[.57,1.95],AC:[.29,.98],ST:[.62,2.1],'28':[.42,1.3],MF:[.6,2]})[key]||[.45,1.68];
  }else if(key==='01'){type=2;repeat=[2.3,2.3]}
  else if(['03','GR','CC'].includes(key)){type=3;repeat=[.55,.9]}
  else if(['07','25','26','31','CB','CF','CP','FA','FB','MC','WR'].includes(key)){type=4;repeat=[3,3]}
  else if(['36','37'].includes(key)){type=5;repeat=[.42,.42]}
  const glow=({L2:3.5,L3:4,L4:.65,LN:2.9,CT:.65,IG:1.35,DL:2.2,LP:.8,WG:1.5,AD:1.9})[key]||(/backlit|opal|amber/i.test(desc.name)?1.4:0);
  const uniforms={...shared};
  for(const [k,v] of Object.entries({tint:new T.Vector3(r,g,b),rough:p.roughnessFactor,metal:p.metallicFactor,kind:type,opacity:a,glow,repeatXY:new T.Vector2(...repeat),rotateUV:['AC','34','12','RB'].includes(key)?1:0}))uniforms[k]={value:v};
  return new T.ShaderMaterial({name:desc.name,uniforms,vertexShader,fragmentShader,transparent:glass,depthWrite:!glass,side:T.DoubleSide,forceSinglePass:true});
}
