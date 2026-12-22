import {makeWalk} from './walk.js';
import * as T from './three.module.min.js';
import {makeMaterial,surfaceAtlas} from './materials.js';

// The bundled GLB contains world-space, unskinned indexed primitives only.
// Reuse its typed array views directly, without rebuilding 2,345 object nodes.
function readScene(buffer,u) {
  const dv=new DataView(buffer);
  if(dv.getUint32(0,true)!==0x46546c67||dv.getUint32(8,true)!==buffer.byteLength)throw new Error('モデルデータが不完全です');
  const len=dv.getUint32(12,true);
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,len)));
  const mats=doc.materials.map(d=>makeMaterial(d,u));
  const attr=i=>{
    const a=doc.accessors[i], size={SCALAR:1,VEC2:2,VEC3:3}[a.type];
    const page=doc.bufferViews[a.bufferView], C={5126:Float32Array,5125:Uint32Array,5123:Uint16Array}[a.componentType];
    return new T.BufferAttribute(new C(buffer,28+len+page.byteOffset,a.count*size),size);
  };
  const scene=new T.Scene(), movers=[];
  const walk=makeWalk(doc.extras);
  for(const node of doc.nodes){
    const prim=doc.meshes[node.mesh].primitives[0],a=prim.attributes;
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',attr(a.POSITION));geo.setAttribute('uv',attr(a.TEXCOORD_0));geo.setIndex(attr(prim.indices));
    const {min,max}=doc.accessors[a.POSITION];
    geo.boundingBox=new T.Box3(new T.Vector3(...min),new T.Vector3(...max));
    geo.boundingSphere=geo.boundingBox.getBoundingSphere(new T.Sphere());
    const mesh=new T.Mesh(geo,mats[prim.material]);mesh.name=node.name;mesh.matrixAutoUpdate=false;
    mesh.bounds=geo.boundingBox;
    if(node.extras.track){
      mesh.offset=walk.offsets[node.extras.track];
      mesh.lift=walk.lifts[Math.floor((node.extras.track-1)/12)];
      mesh.bounds=geo.boundingBox.clone();
      movers.push(mesh);
    }
    scene.add(mesh);
  }
  return {scene,walk,movers};
}
const quadVS=`varying vec2 tc; void main(){tc=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const aoFS=`
uniform highp sampler2D depth;
uniform mat4 invProj;
uniform vec2 pixel,aoExtent;
uniform float radius,fy;

// Always reconstruct from the center of the same texel we fetched. At
// non-integer downscale ratios, normalized UV +/- one pixel could select
// the same depth twice (or skip a pixel), creating false normal spikes.
vec3 viewAt(ivec2 p){
  float z=texelFetch(depth,p,0).x;
  vec2 ndc=(vec2(p)+.5)*pixel*2.-1.;
  vec4 v=invProj*vec4(ndc,2.*z-1.,1.);
  return v.xyz/v.w;
}
void main(){
  ivec2 sizePx=textureSize(depth,0);
  ivec2 center=((ivec2(gl_FragCoord.xy)*2+1)*sizePx)/(ivec2(aoExtent)*2);
  if(any(lessThanEqual(center,ivec2(0)))||any(greaterThanEqual(center,sizePx-1))){
    gl_FragColor=vec4(0.);return;
  }
  vec3 p=viewAt(center);
  if(-p.z>50.) {gl_FragColor=vec4(0.);return;}
  const ivec2 sx=ivec2(1,0),sy=ivec2(0,1);
  vec3 l=p-viewAt(center-sx),r=viewAt(center+sx)-p;
  vec3 d=p-viewAt(center-sy),u=viewAt(center+sy)-p;
  vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(d.z)<abs(u.z)?d:u));
  float spread=float(sizePx.y)*min(.23,.5*fy*radius/max(.1,-p.z));
  float ang=6.283185*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec2 dir=vec2(cos(ang),sin(ang));
  float weight=0.;
  for(int i=0;i<18;i++){
    float h=(float(i)+.6)/18.;
    ivec2 v=center+ivec2(round(dir*max(1.4,spread*h*h)));
    dir=mat2(-.737369,.67549,-.67549,-.737369)*dir;
    if(any(lessThan(v,ivec2(0)))||any(greaterThanEqual(v,sizePx)))continue;
    vec3 delta=viewAt(v)-p;
    float dist=length(delta);
    float occ=max(dot(n,delta)-.004-.00045*(-p.z)-.07*dist,0.)/max(.0001,dist);
    weight+=occ*(1.-smoothstep(.03*radius,radius,dist));
  }
  gl_FragColor=vec4(min(1.,weight*.19),0.,0.,1.);
}`;
const finalFS=`
varying vec2 tc;
uniform sampler2D colors,aoMap,depth;
uniform vec2 pixel,apixel;
uniform float strength;
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
void main(){
  vec3 c=texture2D(colors,tc).rgb;
  vec2 x=vec2(pixel.x,0.),y=vec2(0.,pixel.y);
  vec3 a=texture2D(colors,tc+x).rgb,b=texture2D(colors,tc-x).rgb,d=texture2D(colors,tc+y).rgb,e=texture2D(colors,tc-y).rgb;
  float k=lum(c),j=lum(a),l=lum(b),m=lum(d),n=lum(e);
  float edge=max(max(abs(j-l),abs(m-n)),abs(k-.25*(j+l+m+n)));
  if(edge>.04){
    vec2 t=normalize(vec2(m-n,l-j)+.00001)*pixel*.64;
    vec3 aa=.5*(texture2D(colors,tc+t).rgb+texture2D(colors,tc-t).rgb);
    c=mix(c,aa*.75+.0625*(a+b+d+e),smoothstep(.04,.19,edge)*.86);
  }
  float o=0.,sum=0.;
  if(strength>0.){
    float z=texture2D(depth,tc).x;
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
      vec2 q=tc+vec2(float(i),float(j))*apixel*1.08;
      float dz=abs(texture2D(depth,q).x-z);
      float w=1./(1.+dz*60./max(.0001,1.-z));
      o+=texture2D(aoMap,q).x*w;sum+=w;
    }
    o/=max(sum,.0001);
  }
  c*=1.-min(.72,strength*o);
  c*=1.-.105*dot(tc-.5,tc-.5);
  gl_FragColor=vec4(c,1.);
}`;
const val=value=>({value});
export async function build(canvas,progress){
  const renderer=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});
  let shaderError='';
  if(renderer.debug)renderer.debug.onShaderError=(gl,program,vs,fs)=>{
    shaderError=gl.getProgramInfoLog(program)||gl.getShaderInfoLog(fs)||gl.getShaderInfoLog(vs)||'Shader error';
  };
  renderer.setClearColor(new T.Color(.88,.922,.951));
  const camera=new T.PerspectiveCamera(57,1,.065,300);
  camera.rotation.order='YXZ';
  const world=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)});
  const occlusion=new T.WebGLRenderTarget(1,1,{format:T.RedFormat,depthBuffer:false});
  const shadow=new T.WebGLRenderTarget(4096,1024,{depthTexture:new T.DepthTexture(4096,1024,T.UnsignedIntType)});
  const res=await fetch('./museum.glb.gz');
  if(!res.ok)throw Error('モデルを読み込めません');
  const lightTex=new T.TextureLoader().loadAsync('./light.png');
  let buf=await res.arrayBuffer();
  if(new Uint8Array(buf)[0]===31)buf=await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  progress('木目と石材を生成中',48);await waitPaint();
  const light=await lightTex;light.flipY=false;light.generateMipmaps=false;light.minFilter=T.LinearFilter;light.needsUpdate=true;
  const sun=new T.OrthographicCamera(-56,56,12,-12,1,110),target=new T.Vector3(39,3,4);
  sun.position.copy(target).addScaledVector(new T.Vector3(-.276,.527,.804),58);
  sun.lookAt(target);sun.updateMatrixWorld();
  const uniforms={atlas:val(surfaceAtlas()),lights:val(light),sunMatrix:val(new T.Matrix4().multiplyMatrices(sun.projectionMatrix,sun.matrixWorldInverse)),
    sunDepth:val(shadow.depthTexture),grain:val(1),sizing:val(1),exposure:val(1)};
  uniforms.footA=val(new T.Vector4(0,0,0,0));uniforms.footB=val(new T.Vector4(0,0,0,0));
  uniforms.bodyAO=val(new T.Vector4(0,0,0,0));
  const {scene,walk,movers}=readScene(buf,uniforms);
  const museum=scene.children.slice();
  progress('光と影を準備中',77);await waitPaint();
  for(const m of scene.children) m.visible=!m.material.transparent&&!m.offset;
  scene.overrideMaterial=new T.MeshDepthMaterial({side:T.DoubleSide});
  renderer.setRenderTarget(shadow); renderer.render(scene,sun);
  scene.overrideMaterial.dispose();scene.overrideMaterial=null;
  for(const m of scene.children)m.visible=true;
  renderer.setRenderTarget(null);
  const qcam=new T.OrthographicCamera(-1,1,1,-1,0,2);
  const pixel=val(new T.Vector2()),apixel=val(new T.Vector2()),depth=val(world.depthTexture);
  const quad=(fragmentShader,uniforms)=>new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms,vertexShader:quadVS,fragmentShader,depthWrite:false,depthTest:false}));
  const ao=quad(aoFS,{depth,invProj:val(camera.projectionMatrixInverse),pixel,aoExtent:val(new T.Vector2()),radius:val(.58),fy:val(1)});
  const final=quad(finalFS,{colors:val(world.texture),depth,aoMap:val(occlusion.texture),pixel,apixel,strength:val(1)});
  ao.frustumCulled=final.frustumCulled=false;
  const frustum=new T.Frustum(),vp=new T.Matrix4();
  function resize(scale){
    const dpr=Math.min(1.5,devicePixelRatio,Math.sqrt(2600000/(innerWidth*innerHeight)))*scale;
    const w=Math.max(2,Math.round(innerWidth*dpr)),h=Math.max(2,Math.round(innerHeight*dpr));
    // Use hardware multisampling only in high quality mode. The depth resolve
    // is needed by the SSAO pass, even if the color target is multisampled.
    const samples=scale===1&&renderer.capabilities?.maxSamples>=4?4:0;
    if(world.samples!==samples){world.dispose();world.samples=samples}
    renderer.setSize(w,h,false);world.setSize(w,h);
    occlusion.setSize(Math.ceil(w*.7),Math.ceil(h*.7));
    ao.material.uniforms.aoExtent.value.set(occlusion.width,occlusion.height);
    pixel.value.set(1/w,1/h);apixel.value.set(1/occlusion.width,1/occlusion.height);
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
  }
  // Moving meshes use the same translations as the collision shapes. Test
  // both bounds so an object leaving the frustum also clears the last frame.
  function syncMotion(){
    walk.visibility(camera.position);
    let visible=false;
    for(const m of movers){
      const {x,y}=m.offset;
      if(m.position.x===x&&m.position.y===y)continue;
      if(m.lift.visible&&m.visible)visible=true;
      m.position.set(x,y,0);m.updateMatrix();
      m.bounds.copy(m.geometry.boundingBox).translate(m.position);
      if(m.lift.visible&&frustum.intersectsBox(m.bounds))visible=true;
    }
    return visible;
  }
  function draw(cfg){
    uniforms.exposure.value=cfg.exposure;uniforms.grain.value=cfg.grain;uniforms.sizing.value=cfg.sizing;
    camera.updateMatrixWorld();frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const m of museum)m.visible=frustum.intersectsBox(m.bounds);
    renderer.setRenderTarget(world);renderer.render(scene,camera);
    if(cfg.ao>0){
      ao.material.uniforms.radius.value=cfg.radius;ao.material.uniforms.fy.value=camera.projectionMatrix.elements[5];
      renderer.setRenderTarget(occlusion);renderer.render(ao,qcam);
    }
    final.material.uniforms.strength.value=cfg.ao;
    renderer.setRenderTarget(null);renderer.render(final,qcam);
    if(shaderError)throw Error(shaderError);
  }
  return {camera,draw,resize,scene,walk,syncMotion,uniforms};
}
export function waitPaint(){return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))}
