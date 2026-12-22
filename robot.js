// K-01. Metres, Y up, front along -Z. All shell details are combined by
// rigid link so articulating the robot takes a single draw per joint.
import * as T from './three.module.min.js';

const PI=Math.PI, HALF=PI/2;
export const shellPalette=[
  ['ホワイト',0xf3f3f3],['シルバー',0xb1bbc8],['グレー',0x606778],['ブラック',0x292a30],
  ['レッド',0xe44443],['オレンジ',0xff872e],['イエロー',0xffce32],['ライム',0xb2db3a],
  ['グリーン',0x36b56a],['ターコイズ',0x24c7bd],['スカイブルー',0x70caff],['ブルー',0x3379ed],
  ['ネイビー',0x354683],['パープル',0x935be0],['ピンク',0xed5b99],['サクラ',0xffbacc]
];
// The last component masks the outer shell. The joints and visor retain
// their original black pigment and independent surface finishes.
const shell=[shellPalette[0][1],.43,1],joint=[0x191919,.61,0],visor=[0x191919,.21,0];

// Ring sections are [height, width, depth, cornerRadius, offsetZ].
function loft(rows,n=5){
  const v=[],normals=[],indices=[],count=(n+1)*4;
  for(const [y,w,d,r,z=0] of rows){
    for(let j=0;j<4;j++){
      const x0=(j===0||j===3?1:-1)*(w/2-r),z0=(j<2?1:-1)*(d/2-r)+z;
      for(let k=0;k<=n;k++){
        const a=HALF*(j+k/n);
        v.push(x0+r*Math.cos(a),y,z0+r*Math.sin(a));
      }
    }
  }
  for(let i=0;i<rows.length-1;i++)for(let j=0;j<count;j++){
    const a=i*count+j,b=i*count+(j+1)%count;
    indices.push(a,a+count,b,b,a+count,b+count);
  }
  const last=count*(rows.length-1);
  for(let j=1;j<count-1;j++)indices.push(0,j,j+1,last,last+j+1,last+j);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setIndex(indices);
  // Match the curved corners to the four planar faces. Averaging the
  // normals of the two profile segments keeps broad highlights smooth.
  for(let i=0;i<rows.length;i++)for(let j=0;j<count;j++){
    const a=HALF*(Math.floor(j/(n+1))+(j%(n+1))/n);
    const cx=Math.cos(a),cz=Math.sin(a),k=(i*count+j)*3;
    const slope=(p,q)=>Math.atan2((v[q]-v[p])*cx+(v[q+2]-v[p+2])*cz,v[q+1]-v[p+1]);
    const below=i?slope(k-3*count,k):HALF;
    const above=i+1<rows.length?slope(k,k+3*count):-HALF;
    const t=(below+above)*.5;
    normals.push(cx*Math.cos(t),-Math.sin(t),cz*Math.cos(t));
  }
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  return g;
}
// Rounded rectangular housing with exact, smooth normals at the flat faces.
function rounded(w,h,d,r,s=2){
  const g=new T.BoxGeometry(w,h,d,2*s+1,2*s+1,2*s+1);
  const p=g.attributes.position,n=g.attributes.normal;
  const dim=[w,h,d],out=new T.Vector3(),core=new T.Vector3(),dir=new T.Vector3();
  r=Math.min(r,Math.min(w,h,d)*.49);
  for(let i=0;i<p.count;i++){
    out.fromBufferAttribute(p,i);
    for(let j=0;j<3;j++){
      const u=out.getComponent(j),a=dim[j]/2,sign=Math.sign(u);
      const t=Math.round((a-Math.abs(u))*(2*s+1)/dim[j]);
      out.setComponent(j,sign*(a-r*t/s));core.setComponent(j,sign*(a-r));
    }
    dir.subVectors(out,core).normalize();out.copy(core).addScaledVector(dir,r);
    p.setXYZ(i,out.x,out.y,out.z);n.setXYZ(i,dir.x,dir.y,dir.z);
  }
  return g;
}
function link(parent,name,x,y,z,material,design){
  const v=[],n=[],indices=[],colors=[],finish=[];
  function add(g,paint,x=0,y=0,z=0,rx=0,ry=0,rz=0){
    const at=v.length/3;
    if(rx)g.rotateX(rx);if(ry)g.rotateY(ry);if(rz)g.rotateZ(rz);
    g.translate(x,y,z);
    const c=new T.Color(paint[0]);
    const p=g.attributes.position,normal=g.attributes.normal;
    for(let i=0;i<p.count;i++){
      v.push(p.getX(i),p.getY(i),p.getZ(i));n.push(normal.getX(i),normal.getY(i),normal.getZ(i));
      colors.push(c.r,c.g,c.b);finish.push(paint[1],paint[2]);
    }
    for(const i of g.index.array)indices.push(at+i);
    g.dispose();
  }
  const box=(m,x,y,z,w,h,d,r,rx=0,ry=0,rz=0,s=2)=>add(rounded(w,h,d,r,s),m,x,y,z,rx,ry,rz);
  const cyl=(m,x,y,z,r,h)=>add(new T.CylinderGeometry(r,r,h,32),m,x,y,z);
  const ball=(m,x,y,z,w,h=w,d=w)=>add(new T.SphereGeometry(1,24,16).scale(w,h,d),m,x,y,z);
  const cap=(m,x,y,z,side,profile)=>{
    const section=profile.map(([r,h])=>new T.Vector2(r,h));
    add(new T.LatheGeometry(section,48),m,x,y,z,0,0,-side*HALF);
  };
  const skin=(m,rows,n=7)=>add(loft(rows,n),m);
  design({box,cyl,ball,skin,cap,add});
  const g=new T.BufferGeometry();
  for(const [k,a,size] of [['position',v,3],['normal',n,3],['pigment',colors,3],['finish',finish,2]])
    g.setAttribute(k,new T.Float32BufferAttribute(a,size));
  g.setIndex(indices);g.computeBoundingSphere();
  const mesh=new T.Mesh(g,material);
  mesh.name=g.name=name;mesh.position.set(x,y,z);parent.add(mesh);
  return mesh;
}

const vertexShader=`
  attribute vec3 pigment;
  attribute vec2 finish;
  uniform vec3 shellColor;
  varying vec3 pos,n,col;
  varying float coat;
  void main(){
    pos=(modelMatrix*vec4(position,1.)).xyz;
    n=mat3(modelMatrix)*normal;col=mix(pigment,shellColor,finish.y);coat=finish.x;
    gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
  }`;
const fragmentShader=`
  varying vec3 pos,n,col;
  varying float coat;
  uniform float exposure,coverage;
  uniform sampler2D lights;
  vec3 slice(vec2 xy,float k){
    vec2 tile=vec2(mod(k,8.),floor(k*.125));
    return texture2D(lights,(tile+(xy+.5)/vec2(320.,128.))*.125).rgb;
  }
  vec3 irradiance(vec3 p){
    vec3 u=clamp((vec3(p.x,-p.z,p.y)+vec3(16.,12.,7.))/.35,vec3(0.),vec3(319.,127.,62.99));
    vec3 f=mix(slice(u.xy,floor(u.z)),slice(u.xy,floor(u.z)+1.),fract(u.z))*2.931;
    return f*f;
  }
  void main(){
    // Screen-door fade writes depth, keeping the visor and the interior
    // mechanisms from stacking into opaque patches at close range.
    if(coverage<.999){
      float noise=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
      if(noise>coverage)discard;
    }
    vec3 N=normalize(n),V=normalize(cameraPosition-pos),R=reflect(-V,N);
    // Preserve the selected pigment under the warm gallery lighting.
    vec3 field=irradiance(pos+N*.10);
    field=mix(vec3(dot(field,vec3(.2126,.7152,.0722))),field,.34);
    float hemi=N.y*.5+.5,rough=coat;
    vec3 L=normalize(vec3(-.44,.79,.48));
    float rim=pow(1.-clamp(dot(N,V),0.,1.),3.);
    vec3 light=mix(vec3(.37,.35,.33),vec3(1.37,1.40,1.44),hemi);
    light+=field*(.50+.24*hemi)+vec3(1.07,1.02,.96)*max(dot(N,L),0.);
    float panel=smoothstep(.69,.99,R.y)*(.70+.30*cos(9.*R.x));
    float strip=smoothstep(.93,.997,abs(R.x))*smoothstep(-.40,.12,R.y);
    float gloss=pow(max(0.,dot(R,L)),mix(90.,10.,rough));
    vec3 spec=vec3(.34,.36,.38)*(panel+strip)+vec3(.97,.94,.91)*gloss;
    vec3 lit=col*light+spec*(1.-rough)*.77+vec3(.36,.39,.42)*rim*(1.-rough);
    lit*=exposure;
    lit=lit*(1.+.16*lit)/(1.+lit);
    gl_FragColor=vec4(pow(max(lit,vec3(0.)),vec3(.45455)),1.);
  }`;


export function createRobot(shared){
  const root=new T.Group();root.name='K-01';
  const shellColor=new T.Color(shell[0]);
  const material=new T.ShaderMaterial({name:'Satin shell and black joints',
    uniforms:{lights:shared.lights,exposure:shared.exposure,shellColor:{value:shellColor},coverage:{value:1}},vertexShader,fragmentShader});
  const part=(a,name,x,y,z,fn)=>link(a,name,x,y,z,material,fn);
  const hips=part(root,'Pelvis',0,.669,0,({box,cyl,skin})=>{
    box(joint,0,.003,-.006,.264,.109,.151,.056);
    skin(shell,[[-.036,.239,.147,.06,-.008],[-.028,.286,.182,.077,-.011],
      [.008,.300,.195,.081,-.012],[.039,.296,.190,.078,-.010],
      [.056,.269,.176,.075,-.008],[.060,.237,.161,.067,-.006]]);
    cyl(joint,0,.101,0,.094,.108);
  });
  const chest=part(hips,'Thorax',0,.117,0,({cyl,skin})=>{
    skin(shell,[[0,.18,.135,.052],[.014,.225,.182,.066],[.053,.243,.20,.071],
      [.178,.337,.236,.082],[.246,.353,.226,.076],[.282,.327,.207,.072],
      [.304,.254,.18,.062],[.311,.209,.15,.056]]);
    cyl(joint,0,.34,0,.081,.092);
  });
  const head=part(chest,'Head',0,.367,-.008,({add,skin,cap})=>{
    skin(shell,[[.000,.250,.192,.074],[.012,.313,.25,.09],[.036,.378,.309,.095],
      [.075,.423,.345,.113],[.156,.441,.36,.122],[.239,.433,.347,.119],
      [.282,.403,.317,.117],[.319,.333,.257,.116],[.337,.242,.179,.085],
      [.344,.145,.110,.052]],12);
    // A continuous shallow convex faceplate and two plain side covers.
    const glass=rounded(.412,.248,.175,.085,9),p=glass.attributes.position;
    for(let j=0;j<p.count;j++){
      const x=p.getX(j),y=p.getY(j);
      p.setZ(j,p.getZ(j)+.31*x*x+.31*y*y);
    }
    glass.computeVertexNormals();
    add(glass,visor,0,.162,-.121);
    for(const side of [-1,1]){
      cap(joint,side*.207,.153,.013,side,[[0,0],[.102,0],[.108,.004],
        [.108,.022],[.106,.028],[.101,.031],[0,.031]]);
      cap(shell,side*.235,.153,.013,side,[[0,0],[.09,0],[.099,.004],
        [.100,.010],[.097,.018],[.089,.024],[.069,.030],[.037,.034],[0,.035]]);
    }
  });
  const limbs=[];
  for(const s of [-1,1]){
    const label=s<0?'Left ':'Right ';
    const arm=part(chest,label+'shoulder',s*.203,.239,0,({ball,skin})=>{
      ball(joint,-s*.030,0,0,.075,.068,.067);
      skin(shell,[[-.153,.085,.088,.040],[-.143,.110,.117,.050],
        [-.102,.143,.158,.066],[-.020,.17,.184,.081],[.027,.164,.18,.075],
        [.069,.127,.139,.061],[.087,.076,.086,.037]]);
      ball(joint,0,-.168,0,.045,.061,.046);
    });
    const forearm=part(arm,label+'elbow',0,-.206,0,({skin,ball,box})=>{
      ball(joint,0,0,0,.053,.053,.053);
      skin(shell,[[-.197,.087,.09,.037],[-.178,.103,.112,.045],[-.077,.124,.136,.055],
        [-.048,.117,.125,.051],[-.033,.078,.083,.032]]);
      ball(joint,0,-.208,0,.039,.042,.040);
      box(joint,0,-.259,0,.086,.114,.096,.036,0,0,-s*.105,4);
      ball(joint,-s*.024,-.252,-.040,.027,.042,.023);
    });
    const thigh=part(hips,label+'hip',s*.089,0,0,({skin,ball})=>{
      ball(joint,0,-.016,0,.074);
      skin(shell,[[-.261,.093,.112,.045],[-.249,.124,.134,.054],[-.21,.137,.144,.061],
        [-.106,.151,.159,.068],[-.072,.136,.15,.059],[-.061,.103,.112,.048]]);
      ball(joint,0,-.252,0,.051,.054,.052);
    });
    const shin=part(thigh,label+'knee',0,-.30,0,({ball,box,skin})=>{
      ball(joint,0,0,0,.069,.064,.064);
      box(shell,0,-.013,-.059,.111,.111,.052,.025,.16,0,0,4);
      skin(shell,[[-.255,.102,.108,.049,.004],[-.243,.125,.132,.056,.004],
        [-.120,.155,.164,.067,.012],[-.077,.14,.148,.061,.007],[-.049,.086,.103,.039]]);
      ball(joint,0,-.271,0,.052,.052,.052);
    });
    const boot=part(shin,label+'ankle',0,-.30,0,({box,ball,skin})=>{
      ball(joint,0,0,0,.062,.052,.056);
      box(joint,0,-.082,-.037,.158,.041,.267,.019,0,0,0,4);
      skin(shell,[[-.066,.146,.251,.055,-.037],[-.056,.163,.261,.060,-.038],
        [-.022,.158,.249,.061,-.036],[.005,.143,.185,.055,-.016],[.019,.132,.136,.053]]);
    });
    limbs.push({s,arm,forearm,thigh,shin,boot});
  }
  return {root,hips,chest,head,limbs,coverage:material.uniforms.coverage,
    setColor(index){shellColor.setHex(shellPalette[index][1])}};
}
