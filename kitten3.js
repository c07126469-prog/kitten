const $=id=>document.getElementById(id);
const R=new THREE.WebGLRenderer({antialias:true});
R.setPixelRatio(Math.min(devicePixelRatio,1.25));document.body.prepend(R.domElement);
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(50,1,.1,400);
function resize(){R.setSize(innerWidth,innerHeight);cam.aspect=innerWidth/innerHeight;cam.fov=cam.aspect<1?68:48;cam.updateProjectionMatrix()}
addEventListener('resize',resize);resize();

// procedural terrain: a new landscape each visit
const S=[0,1,2].map(()=>Math.random()*6.28);
const H=(x,z)=>1.2*Math.sin(.09*x+S[0])*Math.sin(.07*z+S[1])+.5*Math.sin(.17*x+.13*z+S[2])+.12*Math.sin(.6*x-.5*z);
const N=40;
const U={inv:{value:Array.from({length:N},()=>new THREE.Matrix4())},count:{value:0},expo:{value:1},seed:{value:new THREE.Vector3(...S)}};
const common=`
precision highp float;
uniform mat4 inv[${N}];uniform int count;uniform float expo,self;uniform vec3 seed,color;
varying vec3 P;varying vec3 Nn;
const vec3 L=normalize(vec3(-.65,.55,.35));
float H(vec2 p){return 1.2*sin(.09*p.x+seed.x)*sin(.07*p.y+seed.y)+.5*sin(.17*p.x+.13*p.y+seed.z)+.12*sin(.6*p.x-.5*p.y);}
float hs(vec2 p){return fract(sin(dot(p,vec2(12.7,31.1)))*4375.5);}
float nz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y);}
vec3 sky(vec3 d){float s=max(dot(d,L),0.);
 vec3 c=mix(vec3(.82,.72,.65),vec3(.14,.3,.68),pow(clamp(d.y,0.,1.),.5));
 vec2 q=d.xz/(max(d.y,0.)+.15);float k=nz(q*1.5)*.6+nz(q*4.)*.3+nz(q*11.)*.1;
 c=mix(c,vec3(1.15,1.02,.94),smoothstep(.48,.8,k)*smoothstep(0.,.15,d.y));
 return c+vec3(1.,.65,.3)*pow(s,14.)*.5+vec3(30.,22.,12.)*pow(s,900.);}
float shadow(vec3 ro){
 for(int i=0;i<${N};i++){if(i>=count)break;if(abs(float(i)-self)<.5)continue;
  vec3 o=(inv[i]*vec4(ro,1.)).xyz,d=(inv[i]*vec4(L,0.)).xyz;
  float a=dot(d,d),b=dot(o,d),c=dot(o,o)-.92,k=b*b-a*c;
  if(k>0.&&-b+sqrt(k)>0.)return 0.;}
 float t=.5;for(int i=0;i<14;i++){vec3 p=ro+L*t;if(p.y<H(p.xz)-.02)return 0.;t*=1.35;}
 return 1.;}
vec3 tone(vec3 x){x*=expo;x=clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);return pow(x,vec3(.4545));}
vec3 light(vec3 alb,vec3 n){
 float sun=max(dot(n,L),0.)*shadow(P+n*.04);
 vec3 amb=mix(vec3(.22,.16,.12),vec3(.35,.45,.8),n.y*.5+.5);
 vec3 v=normalize(cameraPosition-P);
 float rim=pow(1.-max(dot(n,v),0.),3.);
 vec3 c=alb*(vec3(2.9,2.4,1.85)*sun+amb)+sky(reflect(-v,n))*rim*.07;
 return mix(c,sky(normalize(vec3(-v.x,.02,-v.z))),smoothstep(30.,75.,distance(P,cameraPosition)));}`;
const mat=(v,f,extra)=>new THREE.ShaderMaterial(Object.assign({uniforms:Object.assign({color:{value:new THREE.Color()},self:{value:-1}},U),vertexShader:v,fragmentShader:common+f},extra));
const vs=`uniform float shell,len;varying vec3 P;varying vec3 Nn;varying vec3 O;void main(){mat3 m=mat3(modelMatrix);vec3 s2=vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]));Nn=m*(normal/s2);O=position*sqrt(s2);P=(modelMatrix*vec4(position,1.)).xyz+normalize(Nn)*shell*len;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`;

// Catmull-Clark subdivision of a tapered cube cage
function blob(taper){
 let V=[],F=[[0,2,3,1],[4,5,7,6],[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3]];
 for(let i=0;i<8;i++){const t=i&2?taper:1;V.push(new THREE.Vector3((i&1?1:-1)*t,i&2?1:-1,(i&4?1:-1)*t))}
 for(let level=0;level<3;level++){
  const E=new Map(),key=(a,b)=>a<b?a+'_'+b:b+'_'+a;
  const acc=V.map(()=>({q:new THREE.Vector3(),r:new THREE.Vector3(),n:0}));
  const FP=F.map(f=>f.reduce((s,i)=>s.add(V[i]),new THREE.Vector3()).divideScalar(4));
  F.forEach((f,j)=>f.forEach((a,i)=>{const b=f[(i+1)%4],k=key(a,b);
   if(!E.has(k))E.set(k,{a,b,s:new THREE.Vector3()});E.get(k).s.add(FP[j]);
   acc[a].q.add(FP[j]);acc[a].n++}));
  const out=V.slice();
  E.forEach(e=>{const m=V[e.a].clone().add(V[e.b]);acc[e.a].r.addScaledVector(m,.5);acc[e.b].r.addScaledVector(m,.5);e.i=out.push(m.add(e.s).divideScalar(4))-1});
  V.forEach((p,i)=>{const{q,r,n}=acc[i];out[i]=q.divideScalar(n).addScaledVector(r,2/n).addScaledVector(p,n-3).divideScalar(n)});
  const nf=[];F.forEach((f,j)=>{const c=out.push(FP[j])-1;f.forEach((a,i)=>nf.push([a,E.get(key(a,f[(i+1)%4])).i,c,E.get(key(a,f[(i+3)%4])).i]))});
  V=out;F=nf;
 }
 const g=new THREE.BufferGeometry().setFromPoints(V);
 g.setIndex(F.flatMap(([a,b,c,d])=>[a,b,c,a,c,d]));g.computeBoundingBox();
 const b=g.boundingBox,s=b.getSize(new THREE.Vector3()),c=b.getCenter(new THREE.Vector3());
 g.translate(-c.x,-c.y,-c.z);g.scale(2/s.x,2/s.y,2/s.z);g.computeVertexNormals();return g;
}
const round=blob(1),cone=blob(.08),casters=[];
const objMat=mat(vs,`uniform float shell,fur,stripes;varying vec3 O;
void main(){vec3 c=color,n=normalize(Nn);
float h=hs(floor(O.xy*85.)+floor(O.z*85.)*17.3);
if(shell>0.&&h<shell)discard;
if(fur>0.){c*=(.7+.6*nz(vec2(O.x*38.+O.y*31.,O.z*12.)))*(.75+.55*shell);
c*=1.-.6*stripes*smoothstep(.2,.8,sin(O.z*34.+3.*nz(O.xy*9.)))*smoothstep(-.2,.5,n.y);}
else c*=.85+.3*nz(O.xy*9.+O.z*7.);
gl_FragColor=vec4(tone(light(c,n)),1.);}`);
function part(parent,size,pos,hex,geo=round,cast=true,fur=1,stripes=0){
 const m=objMat.clone();m.uniforms=Object.assign({color:{value:new THREE.Color(hex).convertSRGBToLinear()},self:{value:cast?casters.length:-1},shell:{value:0},len:{value:.055},fur:{value:fur},stripes:{value:stripes}},U);
 const o=new THREE.Mesh(geo,m);o.scale.set(...size);o.position.set(...pos);parent.add(o);
 if(cast)casters.push(o);
 if(fur)for(let i=1;i<8;i++){const s=m.clone();s.uniforms=Object.assign({},m.uniforms,{shell:{value:i/8}});o.add(new THREE.Mesh(geo,s))}
 return o;
}
function animal(fur,pale,dog){
 const g=new THREE.Group(),legs=[];scene.add(g);
 const st=0,hy=dog?1.22:1.2,hr=dog?.3:.36,fz=-.75-hr*.93;
 part(g,[.3,.31,.6],[0,.74,0],fur,round,true,1,st);
 part(g,[.33,.34,.3],[0,.76,.3],fur,round,true,1,st);
 part(g,[.25,.27,.28],[0,.68,-.36],pale,round,false);
 const neck=part(g,[.2,.3,.2],[0,.98,-.52],fur,round,true,1,st);neck.rotation.x=-.6;
 part(g,[hr,hr*.9,hr*.9],[0,hy,-.75],fur,round,true,1,st);
 part(g,dog?[.16,.13,.25]:[.17,.11,.12],[0,hy-.12,dog?-1.08:-1.06],pale,round,false);
 part(g,dog?[.08,.065,.06]:[.045,.035,.04],[0,hy-.07,dog?-1.35:-1.19],dog?0x17120f:0xc9707a,round,false,0);
 part(g,[dog?.075:.06,.2,.05],[0,hy+.08,fz],pale,round,false);
 if(dog)for(const s of[-1,1]){part(g,[.065,.04,.04],[s*.14,hy+.15,fz],0xb5652a,round,false);part(g,[.09,.085,.07],[s*.16,hy-.12,fz+.02],0xb5652a,round,false)}
 if(!dog){const w=[];for(const s of[-1,1])for(let i=0;i<4;i++)w.push(s*.09,hy-.11,-1.16,s*.52,hy-.2+i*.06,-1.05);
  const wg=new THREE.BufferGeometry();wg.setAttribute('position',new THREE.Float32BufferAttribute(w,3));g.add(new THREE.LineSegments(wg,new THREE.LineBasicMaterial({color:0xf4efe6})))}
 for(const x of[-1,1]){
  part(g,[.065,.07,.04],[x*.14,hy+.05,fz],dog?0x4a2a12:0x8ea63c,round,false,0);
  part(g,[dog?.035:.02,.055,.02],[x*.14,hy+.05,fz-.035],0x050505,round,false,0);
  part(g,[.013,.013,.008],[x*.14-.02,hy+.075,fz-.056],0xffffff,round,false,0);
  if(dog){const e=part(g,[.1,.3,.17],[x*.34,hy-.02,-.7],0x26262c);e.rotation.z=x*.3}
  else{const e=part(g,[.15,.22,.08],[x*.25,hy+.4,-.73],fur,cone);e.rotation.z=-x*.3}
  for(const z of[-.38,.4]){const p=new THREE.Group();p.position.set(x*.2,.6,z);g.add(p);part(p,[.11,.21,.14],[0,-.13,0],fur,round,true,1,st);
   const k=new THREE.Group();k.position.y=-.28;p.add(k);part(k,[.065,.19,.075],[0,-.12,0],dog?0xb5652a:fur,round,false,1,st);part(k,[.085,.055,.12],[0,-.29,-.04],pale,round,false);p.userData.k=k;legs.push(p)}
 }
 const tail=new THREE.Group();tail.position.set(0,.9,.55);g.add(tail);
 for(let i=0,ty=0,tz=0;i<(dog?6:10);i++){const a=i*(dog?.11:.14),r=.095-i*.003;
  const seg=part(tail,[r,r,.12],[0,ty,tz],i>(dog?4:7)?pale:fur,round,i%2===0,1,st);seg.rotation.x=-a;
  ty+=Math.sin(a)*.1;tz+=Math.cos(a)*.1}
 return{g,legs,tail};
}
const kit=animal(0x26262c,0xf4f2ec,false),dog=animal(0x26262c,0xf4f2ec,true);
kit.g.scale.setScalar(.85);dog.g.scale.setScalar(1.3);
const rocks=[0,1,2,3,4].map(i=>{const o=part(scene,[.65,.4,.55],[0,0,0],0x6e685e,round,true,0);o.userData.z=-18-i*11;o.userData.x=Math.random()*8-4;return o});
U.count.value=casters.length;
let got=0,bite=0;const LEVELS=[{speed:6.5,hit:.8,rec:.25,need:10},{speed:8,hit:1.2,rec:.12,need:20},{speed:11,hit:1.8,rec:.04,need:40}];let D=LEVELS[1];
document.querySelectorAll('#diff button').forEach((b,i,all)=>b.onclick=()=>{D=LEVELS[i];all.forEach(o=>o.setAttribute('aria-pressed',o===b))});
const intro=$('msg').textContent;
const fishes=[0,1,2,3,4].map(i=>{const f=new THREE.Group();scene.add(f);
 part(f,[.38,.2,.1],[0,0,0],0x3fa9e0,round,false,0);
 part(f,[.2,.18,.04],[.5,0,0],0xffa630,cone,false,0).rotation.z=Math.PI/2;
 part(f,[.05,.05,.02],[-.22,.05,.1],0x050505,round,false,0);
 f.userData={z:-10-i*13,x:Math.random()*7-3.5};return f});
let bank=0,lv=[0,0,0,0];try{const s=JSON.parse(localStorage.getItem('kitten-save'));if(s){bank=s.bank;lv=s.lv}}catch(e){}
const UPS=[['Quick paws','faster steering'],['Spring legs','higher jumps'],['Fish magnet','grab fish from farther'],['Fluffy coat','rocks slow you less']],COST=[50,120,250];
const save=()=>{try{localStorage.setItem('kitten-save',JSON.stringify({bank,lv}))}catch(e){}};
function shop(){const el=$('shop');el.innerHTML='<b>Upgrades: you have '+bank+' fish</b>';
 UPS.forEach(([n,d],i)=>{const b=document.createElement('button'),c=COST[lv[i]];b.innerHTML='<span>'+n+' '+lv[i]+'/3: '+d+'</span><span>'+(c?c+' fish':'Max')+'</span>';b.disabled=!c||bank<c;
  b.onclick=()=>{bank-=c;lv[i]++;save();shop()};el.append(b)})}
shop();
function end(title,msg){shop();run=false;$('card').hidden=false;$('h').textContent=title;$('msg').textContent=msg;$('go').textContent='Play again';$('back').hidden=false}
$('back').onclick=()=>{bite=0;shop();$('card').className='home';$('h').textContent='Kitten Getaway';$('msg').textContent=intro;$('go').textContent='Play';$('back').hidden=true};

const ground=new THREE.PlaneGeometry(160,160,220,220);ground.rotateX(-Math.PI/2);
const terrain=new THREE.Mesh(ground,mat(`uniform vec3 seed;varying vec3 P;varying vec3 Nn;
float H(vec2 p){return 1.2*sin(.09*p.x+seed.x)*sin(.07*p.y+seed.y)+.5*sin(.17*p.x+.13*p.y+seed.z)+.12*sin(.6*p.x-.5*p.y);}
void main(){P=(modelMatrix*vec4(position,1.)).xyz;P.y=H(P.xz);Nn=vec3(0,1,0);gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`,
`void main(){vec2 p=P.xz;float e=.1;
vec3 n=normalize(vec3(H(p-vec2(e,0))-H(p+vec2(e,0)),2.*e,H(p-vec2(0,e))-H(p+vec2(0,e))));
vec3 a=mix(vec3(.05,.17,.035),vec3(.24,.3,.05),nz(p*.35));
a*=.75+.5*nz(p*6.);
a=mix(a,vec3(.28,.15,.07),smoothstep(5.8,4.2,abs(p.x)+nz(p)*1.4));
gl_FragColor=vec4(tone(light(a,n)),1.);}`));
terrain.frustumCulled=false;scene.add(terrain);
const dome=new THREE.Mesh(new THREE.SphereGeometry(200,32,16),mat(vs,`void main(){gl_FragColor=vec4(tone(sky(normalize(P-cameraPosition))),1.);}`,{side:THREE.BackSide}));
scene.add(dome);

const blade=new THREE.InstancedBufferGeometry();blade.setAttribute('position',new THREE.Float32BufferAttribute([-.025,0,0,.025,0,0,0,1,0],3));
const off=new Float32Array(64000);for(let i=0;i<64000;i+=4)off.set([Math.random()*36-18,Math.random()*40,Math.random()*6.28,.15+Math.random()*.3],i);
blade.setAttribute('off',new THREE.InstancedBufferAttribute(off,4));blade.instanceCount=16000;
U.kz={value:0};U.time={value:0};
const grass=new THREE.Mesh(blade,mat(`attribute vec4 off;uniform float kz,time;uniform vec3 seed;varying vec3 P;varying vec3 Nn;
float H(vec2 p){return 1.2*sin(.09*p.x+seed.x)*sin(.07*p.y+seed.y)+.5*sin(.17*p.x+.13*p.y+seed.z)+.12*sin(.6*p.x-.5*p.y);}
void main(){vec2 w=vec2(off.x,mod(off.y-kz+30.,40.)+kz-30.);float s=off.w*(abs(w.x)<4.8?.15:1.),b=position.y*position.y*(.1+.07*sin(time*2.+w.x+w.y));
P=vec3(w.x+position.x*cos(off.z)+b,H(w)+position.y*s,w.y+position.x*sin(off.z));Nn=vec3(position.y,0,0);gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`,
`void main(){vec3 a=mix(vec3(.025,.09,.01),vec3(.28,.4,.07),Nn.x)*(.7+.6*nz(P.xz*.4));gl_FragColor=vec4(tone(light(a,vec3(0,1,0))),1.);}`,{side:THREE.DoubleSide}));
grass.frustumCulled=false;scene.add(grass);
let run=false,t=0,x=0,z=0,y=0,vy=0,gap=5,dx=0,dist=0,hurt=0;const keys={};
const jump=()=>{if(run&&y<=0)vy=7+lv[1]*.8};
addEventListener('keydown',e=>{keys[e.code]=true;if(e.code==='Space'&&run){e.preventDefault();jump()}});
addEventListener('keyup',e=>keys[e.code]=false);
let touch=0;const cv=R.domElement;
cv.addEventListener('pointerdown',e=>{const f=e.clientX/innerWidth;if(f<.35)touch=-1;else if(f>.65)touch=1;else jump()});
for(const n of['pointerup','pointercancel','pointerleave'])cv.addEventListener(n,()=>touch=0);
$('exp').oninput=e=>U.expo.value=+e.target.value;
$('go').onclick=()=>{run=true;x=y=vy=dist=hurt=dx=got=bite=0;gap=5;rocks.forEach((r,i)=>r.userData.z=z-18-i*11);fishes.forEach((f,i)=>f.userData.z=z-10-i*13);$('card').hidden=true;$('card').className='';$('go').blur()};
function pose(a,px,pz,py,phase,go=run){
 a.g.position.set(px,H(px,pz)+py,pz);
 a.legs.forEach((l,i)=>l.rotation.x=go?Math.sin(phase+(i%2)*Math.PI+(i>1?.5:0))*.9:0);
 a.legs.forEach((l,i)=>l.userData.k.rotation.x=go?-Math.max(0,Math.cos(phase+(i%2)*Math.PI+(i>1?.5:0)))*1.2:0);
 a.g.rotation.x=go?Math.sin(phase)*.07:0;
 a.tail.rotation.y=Math.sin(t*9)*.35;
}
let last=performance.now();
function loop(now){
 const dt=Math.min((now-last)/1000,.04);last=now;t+=dt;
 if(run){
  const speed=Math.min(D.speed+dist*.012,D.speed+6);z-=speed*dt;dist+=speed*dt;
  const dir=(keys.ArrowRight||keys.KeyD?1:0)-(keys.ArrowLeft||keys.KeyA?1:0)+touch;
  x=Math.max(-4.5,Math.min(4.5,x+Math.sign(dir)*(6+lv[0]*1.2)*dt));
  vy-=20*dt;y=Math.max(0,y+vy*dt);hurt-=dt;
  gap=Math.min(5.5,gap+D.rec*dt);
  for(const r of rocks)if(hurt<=0&&y<.55&&Math.abs(r.userData.z-z)<.8&&Math.abs(r.userData.x-x)<.85){gap-=D.hit*(1-lv[3]*.15);hurt=1}
  for(const f of fishes){const u=f.userData;if(Math.abs(u.z-z)<.9&&Math.abs(u.x-x)<.9+lv[2]*.55&&y<1.3+lv[2]*.3){got++;bank+=10;save();u.z-=65;u.x=Math.random()*7-3.5}}
 if(got>=D.need)end('You win!','All '+D.need+' fish caught in '+Math.floor(dist)+' m.');
 else if(gap<2.4){run=false;bite=.001;hurt=y=0}
  $('score').textContent='Fish '+got+'/'+D.need+', bank '+bank;
 }
 dx+=(x-dx)*Math.min(1,dt*3);
 const vx=Math.max(-6,Math.min(6,(x-kit.g.position.x)/Math.max(dt,.001)));
 kit.g.rotation.order='YXZ';kit.g.rotation.y+=((run?-Math.atan2(vx,8):0)-kit.g.rotation.y)*Math.min(1,dt*12);
 pose(kit,x,z,y,t*17);pose(dog,dx,z+gap,0,t*13);dog.g.rotation.y=0;
 if(bite){const was=bite;bite+=dt;
  if(bite<.45)pose(dog,dx,z+gap+(2.5-gap)*bite/.45,Math.sin(bite/.45*Math.PI)*.6,t*13,true);
  else if(bite<1.2){pose(dog,x,z+2.5,0,0,false);dog.g.rotation.x=Math.abs(Math.sin(bite*14))*.18;pose(kit,x,z,Math.sin((bite-.45)/.75*Math.PI)*1.1,0,false);$('score').textContent='Chomp! Ouch!'}
  else{const s=Math.min(bite-1.2,3);pose(dog,x+s*4,z+2.5+s*5,0,t*18,true);dog.g.rotation.y=Math.atan2(-4,-5)}
  if(was<2.8&&bite>=2.8)end('The dog got you!','It bit your tail and ran away. You had '+got+' of '+D.need+' fish.')}
 kit.g.visible=hurt<=0||Math.sin(t*30)>0;
 for(const r of rocks){const u=r.userData;if(u.z>z+14){u.z-=55;u.x=Math.random()*8-4}r.position.set(u.x,H(u.x,u.z)+.25,u.z)}
 for(const f of fishes){const u=f.userData;if(u.z>z+10){u.z-=65;u.x=Math.random()*7-3.5}f.position.set(u.x,H(u.x,u.z)+.75+Math.sin(t*4+u.x)*.12,u.z);f.rotation.y=Math.sin(t*3)*.4}
 terrain.position.set(0,0,Math.round(z)-40);
 cam.position.set(x*.6+3.4,H(x,z)+3,z+8);cam.lookAt(x*.85,H(x,z)+.7,z-.3);
 U.kz.value=z;U.time.value=t;
 dome.position.copy(cam.position);
 scene.updateMatrixWorld();
 casters.forEach((c,i)=>U.inv.value[i].copy(c.matrixWorld).invert());
 R.render(scene,cam);requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
