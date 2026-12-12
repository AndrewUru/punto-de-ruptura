import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildVehicle, VEH } from './vehicles.js';
import { Sim, qrot, qinv } from './sim.js';
import { Pilot, SPEC } from './pilot.js';
import { Ascent, KM } from './ascent.js';
import { FLIGHT_WORLD } from './flight/FlightModel.js';
// ---------- Escena ----------
const $ = id => document.getElementById(id), phone = Math.min(innerWidth, innerHeight) < 600, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const store = { get() { try { return JSON.parse(localStorage.getItem('ruptura') || '{}'); } catch { return {}; } }, set(v) { try { localStorage.setItem('ruptura', JSON.stringify(v)); } catch { } } };
const cfg = { veh: 'nave', tool: 'misil', mode: 'destruir', n: phone ? 4000 : 6000, env: 'orbita', slow: true, fuel: true, snd: true, ...store.get() };
if (!VEH[cfg.veh]) cfg.veh = 'nave';
// Los cohetes traen su ficha de pilotaje generada a partir de su descripción
for (const k in VEH) if (VEH[k].pilot) SPEC[k] = VEH[k].pilot;
const isRocket = () => !!VEH[cfg.veh].rocket, rocketScale = () => VEH[cfg.veh].scale || 1;
const renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: false, powerPreference: 'high-performance' });
let dpr = Math.min(devicePixelRatio || 1, phone ? 2 : 1.75);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(42, 1, .1, 900);
const sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 70 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; scene.add(sun, sun.target);
const flashes = [0, 1].map(() => { const l = new THREE.PointLight(0xffa050, 0, 40, 1.6); scene.add(l); return l; }); let fi = 0;

const NOISE = `float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<7;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}`;
// El cielo se calcula una sola vez y se hornea en un cubo que también ilumina la aeronave
const ENV = {
  orbita: { ground: false, sun: [.25, .5, .75], flow: [0, 0, -1], sky: `vec3 sky(vec3 d){vec3 c=vec3(.0015,.002,.004);float m=pow(max(0.,1.-abs(dot(d,normalize(vec3(.5,.75,.2))))),6.);c+=m*fbm(d*5.)*vec3(.03,.028,.045);
    vec3 C=vec3(-.1,-1.12,-.3);float b=dot(d,C),q=b*b-dot(C,C)+1.;float al=sqrt(max(0.,dot(C,C)-b*b));float rim=b>0.?exp(-abs(al-1.)*34.):0.;
    if(q>0.&&b>0.){vec3 p=d*(b-sqrt(q))-C,n=normalize(p);float l=max(0.,dot(n,S)+.12);float land=smoothstep(.5,.56,fbm(n*3.4+3.));vec3 g=mix(vec3(.006,.03,.085),mix(vec3(.05,.075,.03),vec3(.2,.14,.075),fbm(n*9.)),land);float cl=smoothstep(.46,.74,fbm(n*6.+fbm(n*11.)*1.3));g=mix(g,vec3(.82),cl*.9);float f=pow(1.-max(0.,dot(n,-d)),3.);g=mix(g,vec3(.22,.5,1.),f*.75);c=mix(c+rim*vec3(.12,.38,1.)*1.1,g*l*1.15,smoothstep(0.,.0022,q));rim*=1.-smoothstep(0.,.0022,q)*.35;}
    c+=rim*vec3(.12,.38,1.)*1.1*max(.06,dot(normalize(d-C*.6),S)+.5);return c;}` },
  desierto: { ground: true, sun: [-.62, .5, .6], flow: [0, 0, -1], sky: `vec3 sky(vec3 d){float y=max(0.,d.y);vec3 c=mix(vec3(.78,.72,.64),vec3(.12,.29,.58),pow(y,.45));c+=vec3(1.,.7,.4)*pow(max(0.,dot(d,S)),9.)*.35;float cl=smoothstep(.5,.8,fbm(vec3(d.xz/(y+.12)*1.1,2.)));c=mix(c,vec3(.95,.93,.9),cl*.7*smoothstep(.03,.25,y));
    float a=atan(d.z,d.x);for(int i=0;i<3;i++){float k=float(i);float h=.028+.05*(2.-k)*.5*smoothstep(.42,.62,ns(vec3(a*(5.+k*3.),k*9.,1.)))+.012*fbm(vec3(a*30.,k,3.));if(d.y<h)c=mix(vec3(.42,.26,.18),vec3(.68,.58,.52),.75-k*.28)*(.85+.3*ns(vec3(a*60.,d.y*260.,k)));}
    return d.y<0.?vec3(.5,.41,.32):c;}` },
};
const pm = new THREE.PMREMGenerator(renderer), starGeo = new THREE.BufferGeometry();
{ const p = [], c = []; for (let i = 0; i < 1800; i++) { const v = new THREE.Vector3().randomDirection(); if (v.y < -.12) continue; p.push(v.x * 600, v.y * 600, v.z * 600); const b = Math.pow(Math.random(), 4) * 1.6 + .12, t = Math.random(); c.push(b * (1 - t * .2), b * .95, b * (.8 + t * .3)); } starGeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); starGeo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); }
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, depthWrite: false, transparent: true })); scene.add(stars);
const baked = {};
const skyMat = (sky, S, u = {}) => new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { S: { value: S }, K: { value: 40 }, ...u }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 d;uniform vec3 S;uniform float K;${NOISE}${sky}void main(){vec3 n=normalize(d);vec3 c=sky(n);float s=dot(n,S);c+=K*smoothstep(.9993,.9998,s)*vec3(1.,.95,.85)+K*.012*pow(max(0.,s),500.);gl_FragColor=vec4(c,1.);}` });
// Cielo del ascenso: el azul se apaga al subir y la Tierra (con el radio del planeta de Last Loop, 260 km) se curva
// bajo el cohete. H es la altitud en km y A el ángulo recorrido alrededor del planeta. Se repinta en un cubo pequeño.
const ASKY = `uniform float H,A;vec3 sky(vec3 d){float R=260.,h=max(H,.003),dn=clamp(1.-H/110.,0.,1.),at=pow(dn,1.6);
    float dip=sqrt(max(0.,1.-pow(R/(R+h),2.))),e=max(0.,d.y+dip);
    vec3 zen=vec3(.12,.29,.58)*pow(dn,3.),hor=mix(vec3(.1,.28,.8)*.8,vec3(.78,.72,.64),pow(dn,2.5))*smoothstep(0.,.45,dn);
    vec3 day=mix(hor,zen,pow(min(1.,e*(1.+2.5*(1.-dn))),.45));day+=vec3(1.,.7,.4)*pow(max(0.,dot(d,S)),9.)*.35*at;
    vec3 sp=vec3(.0015,.002,.004);float m=pow(max(0.,1.-abs(dot(d,normalize(vec3(.5,.75,.2))))),6.);sp+=m*fbm(d*5.)*vec3(.03,.028,.045);vec3 c=sp*(1.-at)+day;
    vec3 C=vec3(0.,-(R+h)/R,0.);float b=dot(d,C),q=b*b-dot(C,C)+1.,al=sqrt(max(0.,dot(C,C)-b*b)),rim=b>0.?exp(-abs(al-1.)*34.):0.;
    c+=rim*vec3(.12,.38,1.)*1.1*(1.-at)*max(.06,dot(normalize(d-C*.6),S)+.5);
    if(q>0.&&b>0.){vec3 p=d*(b-sqrt(q))-C,n=normalize(p);float ca=cos(A),sa=sin(A);n=vec3(ca*n.x+sa*n.y,-sa*n.x+ca*n.y,n.z);
      float l=max(0.,dot(n,S)+.12),land=smoothstep(.45,.52,fbm(n*3.4+3.)),sand=smoothstep(.3,.06,acos(clamp(n.y,-1.,1.)));
      vec3 g=mix(vec3(.006,.03,.085),mix(vec3(.05,.075,.03),vec3(.2,.14,.075),fbm(n*9.)),max(land,sand));g=mix(g,vec3(.5,.41,.32)*(.8+.4*fbm(n*40.)),sand*.85);
      float cl=smoothstep(.46,.74,fbm(n*6.+fbm(n*11.)*1.3))*smoothstep(3.,8.,H);g=mix(g,vec3(.82),cl*.9);g*=l*1.15;
      float f=pow(1.-max(0.,dot(normalize(p),-d)),3.);g=mix(g,vec3(.22,.5,1.)*l,f*.75*(1.-at));g=mix(g,hor*l,min(1.,at*(.25+.6*f)));
      c=mix(c+rim*vec3(.12,.38,1.)*(1.-at),g,smoothstep(0.,.0022,q));}
    return c;}`;
const live = { sz: phone ? 256 : 512, H: -1, A: 0, n: 0 };
function liveSky(H, A) {
  if (!live.rt) { live.rt = new THREE.WebGLCubeRenderTarget(live.sz, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter }); live.cc = new THREE.CubeCamera(.1, 50, live.rt); live.s = new THREE.Scene(); live.m = skyMat(ASKY, new THREE.Vector3(...ENV.desierto.sun).normalize(), { H: { value: 0 }, A: { value: 0 } }); live.s.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), live.m)); }
  if (++live.n < 3 && live.H >= 0) return live.rt.texture;
  if (Math.abs(H - live.H) < Math.max(.02, H * .012) && Math.abs(A - live.A) < .0015) return live.rt.texture;
  live.n = 0; live.H = H; live.A = A; live.m.uniforms.H.value = H; live.m.uniforms.A.value = A;
  const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; live.cc.update(renderer, live.s); renderer.toneMapping = tm; return live.rt.texture;
}
function bake(k) {
  if (baked[k]) return baked[k]; const E = ENV[k], S = new THREE.Vector3(...E.sun).normalize(), s2 = new THREE.Scene();
  const m = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), skyMat(E.sky, S)); s2.add(m);
  const size = Math.min(phone ? 1024 : 1536, renderer.capabilities.maxCubemapSize), rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter });
  const cc = new THREE.CubeCamera(.1, 50, rt), tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; cc.update(renderer, s2); renderer.toneMapping = tm;
  return baked[k] = { bg: rt.texture, env: pm.fromCubemap(rt.texture).texture, S };
}
// Suelo del campo de pruebas. uO desplaza el dibujo: en el ascenso el cohete se queda quieto y el suelo pasa por debajo
const groundMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .97, metalness: 0, envMapIntensity: .55, transparent: true }), uO = { value: new THREE.Vector2() };
const ground = new THREE.Group(); {
  const m = groundMat; // transparente para desvanecerse durante el ascenso; se dibuja la primera para no tapar el humo
  m.onBeforeCompile = s => { s.uniforms.uO = uO; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW;uniform vec2 uO;${NOISE}`).replace('#include <color_fragment>', `vec2 X=vW.xz+uO;float r=length(X);vec3 sand=(.9+.18*ns(vec3(X*.45,4.)))*mix(vec3(.46,.33,.22),vec3(.64,.5,.36),fbm(vec3(X*.12,1.)))*(.82+.32*ns(vec3(X*3.,2.))*smoothstep(90.,10.,length(vW-cameraPosition)));
    float g=fbm(vec3(X*.8,5.));vec3 con=vec3(.36,.355,.34)*(.72+.5*g);vec2 j=abs(fract(X/3.)-.5);con*=1.-.45*smoothstep(.492,.497,max(j.x,j.y));float ring=smoothstep(.12,.08,abs(r-8.2))+smoothstep(.1,.06,abs(r-4.2));con=mix(con,vec3(.75,.2,.05),ring*.75*smoothstep(.3,.6,g+.12));
    diffuseColor.rgb=mix(con,sand,smoothstep(12.6,13.4,r+g*1.2));`); };
  const f = new THREE.Mesh(new THREE.CircleGeometry(3000, 96).rotateX(-Math.PI / 2), m); f.receiveShadow = true; f.renderOrder = -1; ground.add(f); scene.add(ground);
}
const pylon = new THREE.Mesh(new THREE.CylinderGeometry(.16, .34, 1, 12), new THREE.MeshStandardMaterial({ color: 0xd9480f, roughness: .6, metalness: .2 })); pylon.castShadow = pylon.receiveShadow = true; scene.add(pylon);

// ---------- Partículas: se lanzan una vez y la GPU calcula su recorrido ----------
class Puffs {
  constructor(n, add) {
    this.n = n; this.i = 0; const g = this.g = new THREE.BufferGeometry(); this.a = {};
    for (const [k, s] of [['position', 3], ['vel', 3], ['inf', 4], ['col', 3]]) { this.a[k] = new THREE.BufferAttribute(new Float32Array(n * s), s).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, this.a[k]); }
    this.a.inf.array.fill(-99); this.u = { T: { value: 0 }, H: { value: 800 }, G: { value: 0 } };
    this.m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute vec3 vel,col;attribute vec4 inf;uniform float T,H,G;varying vec4 c;varying float s;varying float k;void main(){float a=T-inf.x,l=a/inf.y;k=inf.w;if(a<0.||l>1.){gl_Position=vec4(9.);gl_PointSize=0.;return;}float dr=inf.w>0.?1.8:.35;vec3 p=position+vel*(1.-exp(-dr*a))/dr;p.y-=(inf.w>0.?-.35:1.)*G*a*a*(inf.w>0.?.12:.5);s=inf.x*37.+inf.z*91.+vel.x*13.;
        float sz=inf.w>0.?inf.z*(.45+.9*sqrt(l)):inf.z*(1.-l*.6);vec4 mv=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(sz*H/-mv.z,1.,700.);${add ? 'vec3 hot=mix(col,vec3(1.,.16,.03)*.7,l);c=vec4(hot*(1.-l)*(1.-l)*(inf.w>0.?.62:3.2),1.);' : 'c=vec4(col,(1.-l)*smoothstep(0.,.08,l)*.5);'}}`,
      fragmentShader: `varying vec4 c;varying float s;varying float k;${NOISE}void main(){vec2 q=gl_PointCoord-.5;float r=length(q)*2.;if(r>1.)discard;float a=1.-r;if(k>0.){float n=fbm(vec3(q*3.2,s));a=smoothstep(.12,.75,a*(.45+1.2*n));}${add ? 'gl_FragColor=vec4(c.rgb*a,1.);' : 'gl_FragColor=vec4(c.rgb*(.6+.7*(.5-q.y)),c.a*a);'}}` })); this.m.frustumCulled = false; scene.add(this.m);
  }
  put(x, y, z, vx, vy, vz, life, size, soft, r, g, b) { const i = this.i = (this.i + 1) % this.n, A = this.a; A.position.setXYZ(i, x, y, z); A.vel.setXYZ(i, vx, vy, vz); A.inf.setXYZW(i, this.u.T.value, life, size, soft); A.col.setXYZ(i, r, g, b); this.d = 1; }
  up() { if (this.d) { for (const k in this.a) this.a[k].needsUpdate = true; this.d = 0; } }
  clear() { this.a.inf.array.fill(-99); this.d = 1; }
}
const smoke = new Puffs(phone ? 500 : 1100, false), fire = new Puffs(phone ? 3000 : 6000, true), rn = (a = 1) => (Math.random() * 2 - 1) * a;
const dir3 = () => { const v = new THREE.Vector3().randomDirection(); return [v.x, v.y, v.z]; };
function sparks(p, n, v, d = [0, 0, 0]) { for (let i = 0; i < n; i++) { const q = dir3(), s = v * (.2 + Math.random()); fire.put(p[0], p[1], p[2], q[0] * s + d[0] * v, q[1] * s + d[1] * v, q[2] * s + d[2] * v, .4 + Math.random() * 1.5, .035 + Math.random() * .05, 0, 1, .62, .25); } }
function fireball(p, s) {
  const g = ENV[cfg.env].ground, k = phone ? .6 : 1; sparks(p, 130 * s * k, 11 * Math.sqrt(s));
  for (let i = 0; i < 34 * k; i++) { const q = dir3(), v = (1 + Math.random() * 5) * s; fire.put(p[0] + q[0] * .2, p[1] + q[1] * .2, p[2] + q[2] * .2, q[0] * v, q[1] * v, q[2] * v, .35 + Math.random() * .9, (.8 + Math.random() * 1.5) * s, 1, 1, .5, .14); }
  for (let i = 0; i < (g ? 26 : 9) * k; i++) { const q = dir3(), v = (.8 + Math.random() * 3) * s, c = .05 + Math.random() * .12; smoke.put(p[0] + q[0] * .3, p[1] + q[1] * .3, p[2] + q[2] * .3, q[0] * v, q[1] * v, q[2] * v, (g ? 3 : 1.4) + Math.random() * 2.5, (1 + Math.random() * 2) * s, 1, c, c * .95, c * .9); }
  const l = flashes[fi++ % 2]; l.position.set(...p); l.intensity = 190 * s; shake = Math.min(1, shake + .35 * s); sound('boom', s);
}
let shake = 0;
function fx(t, p, v) {
  if (t === 'boom') { fireball(p, v); slowmo(); }
  else if (t === 'hit') { sparks(p, 70 * v, 8); for (let i = 0; i < 14; i++) smoke.put(p[0], p[1], p[2], rn(3), rn(3), rn(3), 1 + Math.random() * 1.6, .7 + Math.random(), 1, .3, .28, .26); shake = Math.min(1, shake + .4); sound('crash', v); slowmo(); }
  else if (t === 'grind') sparks(p, Math.min(40, v), 6);
  else if (t === 'dust') for (let i = 0; i < 5 * v; i++) smoke.put(p[0] + rn(.6), .15, p[2] + rn(.6), rn(4), Math.random() * 2, rn(4), 1.5 + Math.random() * 2.5, .9 + Math.random() * 1.6, 1, .5, .4, .3);
  else if (t === 'ash') fire.put(p[0], p[1], p[2], rn(1), rn(1) + .4, rn(1), .8 + Math.random() * 1.6, .05, 0, 1, .6, .3);
}
// ---------- Sonido sintetizado ----------
let AC, nb, hum; function audio() { if (!cfg.snd) return; if (!AC) { try { AC = new AudioContext(); nb = AC.createBuffer(1, AC.sampleRate * 3, AC.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } catch { } } AC?.resume?.(); }
let lastS = 0; function sound(k, s = 1) {
  if (!AC || !cfg.snd || AC.currentTime - lastS < .05) return; const t = lastS = AC.currentTime, n = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(), L = { boom: 2.6, crash: 1.1, shot: .35 }[k]; n.buffer = nb; n.playbackRate.value = .5 + Math.random() * .3 + (k === 'shot' ? .8 : 0); f.type = 'lowpass'; f.frequency.setValueAtTime({ boom: 900, crash: 3200, shot: 5000 }[k], t); f.frequency.exponentialRampToValueAtTime(k === 'boom' ? 45 : 200, t + L); g.gain.setValueAtTime(Math.min(.8, .4 * s + .15), t); g.gain.exponentialRampToValueAtTime(.001, t + L); n.connect(f).connect(g).connect(AC.destination); n.start(t, Math.random()); n.stop(t + L);
}
function laserHum(on) { if (on && AC && cfg.snd && !hum) { const o = AC.createOscillator(), g = AC.createGain(); o.type = 'sawtooth'; o.frequency.value = 96; g.gain.value = .035; o.connect(g).connect(AC.destination); o.start(); hum = o; } else if (!on && hum) { hum.stop(); hum = null; } }

// ---------- Malla: una sola llamada de dibujo, cada fragmento lee su posición de una textura ----------
let sim, mesh, tex, geoRange, built, posArr;
const uTex = { value: null };
const VH = `attribute vec3 aInf;attribute vec2 aUv;uniform sampler2D tS;varying vec3 vI;varying vec2 vU;varying float vH;varying float vSo;varying vec3 vP;
vec3 qr(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}ivec2 tc(int k){int i=int(aInf.x+.5);return ivec2((i%256)*3+k,i/256);}`;
const PV = 'vec4 t0=texelFetch(tS,tc(0),0),t1=texelFetch(tS,tc(1),0),t2=texelFetch(tS,tc(2),0);vec3 transformed=qr(t1,(position-t2.xyz)*t0.w+t2.xyz)+t0.xyz;vI=aInf;vU=aUv;vP=position;vSo=floor(t2.w/4.)/63.;vH=mod(t2.w,4.);';
const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .3 });
mat.onBeforeCompile = s => {
  s.uniforms.tS = uTex; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VH).replace('#include <beginnormal_vertex>', 'vec3 objectNormal=qr(texelFetch(tS,tc(1),0),normal);').replace('#include <begin_vertex>', PV);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vI;varying vec2 vU;varying float vH;varying float vSo;varying vec3 vP;${NOISE}
  float ln(float x,float w){float f=fwidth(x),d=abs(fract(x-.5)-.5);return (1.-smoothstep(w,w+f*1.3,d))*smoothstep(.5,.15,f);}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
    float m=vI.y,rg=.5,mt=.3;
    float gr=ns(vP*vec3(5.,5.,1.3))*.6+ns(vP*23.)*.4;
    if(vI.z<.5){
      if(m<.5){rg=.36;mt=.85;diffuseColor.rgb*=.8+.35*gr;}
      else if(m<2.5||m>2.5&&m<3.5){vec2 g=vU/vec2(.785,1.15);float L=max(ln(g.x,.003)*.7,ln(g.y,.003));vec2 rv=abs(fract(g*vec2(16.,23.))-.5);float near_=step(abs(fract(g.x-.5)-.5),.034)+step(abs(fract(g.y-.5)-.5),.024);float rf=max(fwidth(g.x),fwidth(g.y))*18.;float ri=(1.-smoothstep(.13,.2,length(rv)))*min(1.,near_)*smoothstep(.6,.2,rf);
        if(m>1.5&&m<2.5&&sin(atan(vP.y,vP.x)*2.+.8)>0.&&vP.z>0.&&vP.z<.96)diffuseColor.rgb=vec3(.012);
        diffuseColor.rgb*=(.86+.2*gr)*(.965+.06*h3(vec3(floor(g),m)));diffuseColor.rgb*=1.-.42*L;diffuseColor.rgb*=1.-.4*ri;rg=.42+.2*gr;mt=.12;}
      else if(m<4.5){float L=max(ln(vP.x*7.+vP.y*7.,.05),ln(vP.z*7.,.05));diffuseColor.rgb=mix(diffuseColor.rgb*(.8+.5*h3(floor(vP*7.))),vec3(.55),L*.6);rg=.16;mt=.55;}
      else if(m<5.5){rg=.04;mt=.6;}
      else{float c=ns(vP*14.);diffuseColor.rgb*=.6+.8*c;rg=.2+.25*c;mt=.95;}
    }else if(vI.z<1.5){rg=.55;mt=.45;diffuseColor.rgb*=.75+.4*gr;}else{rg=.3;mt=.9;diffuseColor.rgb*=.7+.6*ns(vP*40.);}
    float so=smoothstep(.0,.9,vSo*1.5*(.45+gr));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.018,.016,.015),so*.92);rg=mix(rg,.92,so);mt*=1.-so*.7;`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rg;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mt;')
    .replace('#include <emissivemap_fragment>', 'float he=vH*(vI.z>1.5?1.35:.8)*(.6+.8*gr);totalEmissiveRadiance+=vec3(1.,.22,.04)*smoothstep(.15,1.,he)*1.6+vec3(1.,.62,.2)*smoothstep(.8,2.4,he)*5.;');
};
const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); depth.onBeforeCompile = s => { s.uniforms.tS = uTex; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VH).replace('#include <begin_vertex>', PV); };

function pose() { const h = Math.SQRT1_2, g = ENV[cfg.env].ground; if (cfg.mode === 'pilotar' && g && cfg.veh === 'caza') return { py: 45, qy: .28, qw: .96 }; if (isRocket()) return g ? { qx: -h, qw: h, py: VEH[cfg.veh].lift } : { qx: -.2, qy: -.22, qz: .1, qw: .95 }; return g ? { py: cfg.veh === 'nave' ? 4.1 : 3, qy: .28, qw: .96 } : cfg.veh === 'nave' ? { qx: .06, qy: .3, qz: .1, qw: .94 } : { qx: .1, qy: .12, qz: -.3, qw: .93 }; }
function normQ(p) { const q = { qx: 0, qy: 0, qz: 0, qw: 1, ...p }, l = Math.hypot(q.qx, q.qy, q.qz, q.qw); q.qx /= l; q.qy /= l; q.qz /= l; q.qw /= l; return q; }
function build() {
  built = buildVehicle(cfg.veh, cfg.n); if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); tex.dispose(); }
  sim = new Sim(built, fx); const g = new THREE.BufferGeometry(); posArr = new Float32Array(built.P);
  g.setAttribute('position', new THREE.BufferAttribute(posArr, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(built.N), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(built.C), 3)); g.setAttribute('aInf', new THREE.BufferAttribute(new Float32Array(built.A), 3)); g.setAttribute('aUv', new THREE.BufferAttribute(new Float32Array(built.UV), 2)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(built.I), 1));
  geoRange = new Int32Array(sim.n + 1).fill(-1); const I = g.index.array; for (let t = 0; t < I.length; t += 3) { const id = built.A[I[t] * 3]; if (geoRange[id] < 0) geoRange[id] = t; } geoRange[sim.n] = I.length;
  tex = new THREE.DataTexture(sim.tex, sim.TW, sim.TH, THREE.RGBAFormat, THREE.FloatType); uTex.value = tex;
  mesh = new THREE.Mesh(g, mat); mesh.customDepthMaterial = depth; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; scene.add(mesh);
  for (const k of ['P', 'N', 'C', 'UV']) built[k] = null; $('nP').textContent = sim.n.toLocaleString('es-ES');
  $('parts').innerHTML = ''; partEl = sim.parts.map(p => { const d = document.createElement('div'), s = document.createElement('span'), v = document.createElement('span'), i = document.createElement('i'); s.textContent = p.name; d.append(s, v, i); $('parts').append(d); return [v, i]; });
  reset();
}
let partEl = [], rec = [], recDt = .05, recT = 0, rew = null, paused = false, slowT = 0, shots = [], beamOn = null, followT = new THREE.Vector3(), used = false;
function reset() {
  const E = ENV[cfg.env], b = bake(cfg.env); scene.background = b.bg; scene.environment = b.env; scene.fog = E.ground ? (cfg.mode === 'pilotar' ? new THREE.Fog(0xcdb8a2, 140, 1300) : new THREE.Fog(0xcdb8a2, 60, 260)) : null; stars.visible = !E.ground; ground.visible = E.ground;
  sun.color.set(E.ground ? 0xffe2bd : 0xfff6ea); sun.intensity = E.ground ? 3.4 : 4.2; renderer.toneMappingExposure = E.ground ? .82 : 1; mat.envMapIntensity = E.ground ? .9 : 1.9; bloom.threshold = E.ground ? 1.15 : .95; bloom.strength = E.ground ? .28 : .38;
  const p = normQ(pose()), f = qrot(p, 0, 0, -1); E.flow = f; sim.fuel = cfg.fuel; sim.reset(p, E); smoke.clear(); fire.clear(); rec = []; recDt = .05; recT = 0; rew = null; slowT = 0; shots = []; shake = 0; laserHum(false);
  ground.position.set(0, 0, 0); uO.value.set(0, 0); groundMat.opacity = 1; ground.visible = E.ground; stars.material.opacity = 1; dustO.set(0, 0, 0);
  for (const m of rocks) scene.remove(m); rocks = []; pylon.visible = E.ground && !isRocket() && cfg.mode !== 'pilotar';
  if (pylon.visible) { let x = 0, z = 0, y = 99, n = 0; sim.anchor.forEach((a, i) => { if (a) { x += sim.w[i * 3]; z += sim.w[i * 3 + 2]; y = Math.min(y, sim.w[i * 3 + 1]); n++; } }); x = sim.main.px; z = sim.main.pz; y = 99; for (let i = 0; i < sim.n; i++) if (Math.hypot(sim.w[i * 3] - x, sim.w[i * 3 + 2] - z) < .7) y = Math.min(y, sim.w[i * 3 + 1]); sim.anchor.fill(0); for (let i = 0; i < sim.n; i++) if (Math.hypot(sim.w[i * 3] - x, sim.w[i * 3 + 2] - z) < .8 && sim.w[i * 3 + 1] < y + .7) sim.anchor[i] = 1; pylon.scale.y = y + .05; pylon.position.set(x, (y + .05) / 2, z); }
  cfg.mode === 'pilotar' ? startPilot() : stopPilot();
  if (paused) pause(); snap(); ui();
}
// ---------- Grabación y rebobinado ----------
function snap() { if (rec.length >= (phone ? 110 : 180)) { rec = rec.filter((_, i) => i % 2 === 0); recDt *= 2; } rec.push(sim.tex.slice()); }
function rewind() { if (rew || rec.length < 3) return reset(); laserHum(false); beamOn = null; rec.push(sim.tex.slice()); rew = { t: rec.length - 1, v: Math.max(rec.length / 2.6, 12) }; smoke.clear(); fire.clear(); for (const m of rocks) m.visible = false; if (paused) pause(); }
function stepRew(dt) {
  rew.t -= dt * rew.v; if (rew.t <= 0) return reset(); const i = Math.floor(rew.t), f = rew.t - i, A = rec[i], B = rec[Math.min(i + 1, rec.length - 1)], T = sim.tex, c = sim.c;
  for (let s = 0; s < sim.n; s++) { // interpola el centro de cada pieza, no el origen
    const a = s * 12, Q = k => ({ qx: k[a + 4], qy: k[a + 5], qz: k[a + 6], qw: k[a + 7] }), qa = Q(A), qb = Q(B), x = c[s * 3], y = c[s * 3 + 1], z = c[s * 3 + 2], d = qa.qx * qb.qx + qa.qy * qb.qy + qa.qz * qb.qz + qa.qw * qb.qw < 0 ? -1 : 1;
    const q = { qx: qa.qx + (qb.qx * d - qa.qx) * f, qy: qa.qy + (qb.qy * d - qa.qy) * f, qz: qa.qz + (qb.qz * d - qa.qz) * f, qw: qa.qw + (qb.qw * d - qa.qw) * f }, l = 1 / Math.hypot(q.qx, q.qy, q.qz, q.qw); q.qx *= l; q.qy *= l; q.qz *= l; q.qw *= l;
    const oa = qrot(qa, x, y, z), ob = qrot(qb, x, y, z), o = qrot(q, x, y, z); for (let k = 0; k < 3; k++) { const pa = A[a + k] + oa[k], pb = B[a + k] + ob[k]; T[a + k] = pa + (pb - pa) * f - o[k]; } T[a + 3] = A[a + 3] + (B[a + 3] - A[a + 3]) * f; T[a + 4] = q.qx; T[a + 5] = q.qy; T[a + 6] = q.qz; T[a + 7] = q.qw; T[a + 11] = A[a + 11];
  }
}
function slowmo() { if (cfg.slow) slowT = Math.max(slowT, .9); }

// ---------- Cámara ----------
const orb = { a: .75, e: .22, r: 17, ta: .75, te: .22, tr: 17 };
function fit() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); composer.setPixelRatio(dpr); composer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); smoke.u.H.value = fire.u.H.value = h * dpr / (2 * Math.tan(cam.fov * Math.PI / 360)); }
function frameCam() { const k = rocketScale(); if (cfg.mode === 'pilotar') { orb.tr = orb.r = isRocket() ? SPEC[cfg.veh].dist * (pilot?.ascent ? 1.25 : 1) : 17; orb.ta = orb.a = pilot?.ascent ? 0 : .6; orb.te = orb.e = pilot?.ascent ? .1 : .18; chase.a = chase.e = 0; return; } const p = innerWidth / innerHeight, wide = isRocket() && ENV[cfg.env].ground; orb.tr = orb.r = wide ? Math.max(25, 15 / p) * k : Math.min(36, Math.max(15.5, 15.5 / Math.min(1.35, p) * 1.1)) * (isRocket() ? Math.max(1, k) : 1); orb.ta = orb.a = cfg.veh === 'caza' ? .95 : 1.2; orb.te = orb.e = ENV[cfg.env].ground ? .13 : .26; followT.set(0, ENV[cfg.env].ground ? (wide ? 5.4 * k : 3.6) : 0, 0); }
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: phone ? 2 : 4 })), bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .5, .5, 1);
composer.addPass(new RenderPass(scene, cam)); composer.addPass(bloom); composer.addPass(new OutputPass());

// ---------- Puntería ----------
const rc = new THREE.Raycaster();
function aim(x, y) {
  rc.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), cam); const O = rc.ray.origin, D = rc.ray.direction, o = [O.x, O.y, O.z], d = [D.x, D.y, D.z], I = mesh.geometry.index.array; let best = 1e9, id = -1;
  for (const b of sim.bodies) {
    const rx = b.px - o[0], ry = b.py - o[1], rz = b.pz - o[2], s = rx * d[0] + ry * d[1] + rz * d[2]; if (rx * rx + ry * ry + rz * rz - s * s > b.rad * b.rad) continue;
    const l = qinv(b, -rx, -ry, -rz), p = [l[0] + b.cx, l[1] + b.cy, l[2] + b.cz], v = qinv(b, ...d);
    for (const i of b.sh) {
      const x = sim.c[i * 3] - p[0], y = sim.c[i * 3 + 1] - p[1], z = sim.c[i * 3 + 2] - p[2], t = x * v[0] + y * v[1] + z * v[2]; if (t < 0 || t - sim.r[i] > best || x * x + y * y + z * z - t * t > sim.r[i] ** 2 * 1.02 || sim.scale[i] < .2) continue;
      for (let k = geoRange[i]; k < geoRange[i + 1]; k += 3) { const A = I[k] * 3, B = I[k + 1] * 3, C = I[k + 2] * 3, P = posArr, e1x = P[B] - P[A], e1y = P[B + 1] - P[A + 1], e1z = P[B + 2] - P[A + 2], e2x = P[C] - P[A], e2y = P[C + 1] - P[A + 1], e2z = P[C + 2] - P[A + 2], hx = v[1] * e2z - v[2] * e2y, hy = v[2] * e2x - v[0] * e2z, hz = v[0] * e2y - v[1] * e2x, det = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(det) < 1e-9) continue; const sx = p[0] - P[A], sy = p[1] - P[A + 1], sz = p[2] - P[A + 2], u = (sx * hx + sy * hy + sz * hz) / det; if (u < 0 || u > 1) continue; const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, w = (v[0] * qx + v[1] * qy + v[2] * qz) / det; if (w < 0 || u + w > 1) continue; const T = (e2x * qx + e2y * qy + e2z * qz) / det; if (T > 0 && T < best) { best = T; id = i; } }
    }
  }
  return id < 0 ? null : { p: [o[0] + d[0] * best, o[1] + d[1] * best, o[2] + d[2] * best], d, id };
}
// ---------- Armas ----------
const IC = { misil: 'M4 20l4-1 10-10c2-2 2-5 2-5s-3 0-5 2L5 16zM14 6l4 4M5 16l-1 4', canon: 'M2 12h13M15 8l6 4-6 4zM4 7h5M4 17h5', laser: 'M3 21L14 10M14 10l1-6M14 10l6-1M14 10l5 5M14 10L9 5', roca: 'M8 4l7-1 5 6-1 8-7 4-7-4-2-7zM9 10l3 2M14 14l2-1', calor: 'M12 3c1 4 5 6 5 11a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-6 1-10z', caida: 'M12 3v13M7 11l5 5 5-5M4 21h16', disolver: 'M4 12h.1M8 8h.1M8 15h.1M12 11h.1M12 5h.1M12 18h.1M16 8h.1M16 14h.1M20 11h.1' };
const TOOLS = [['misil', 'Misil', 'explota justo bajo la superficie'], ['canon', 'Cañón', 'atraviesa de lado a lado'], ['laser', 'Láser', 'mantén y arrastra sobre ella para cortar'], ['roca', 'Roca', 'un asteroide impacta donde toques'], ['calor', 'Calor', 'simula la reentrada; toca para encender o apagar el calor'], ['disolver', 'Disolver', 'se deshace desde donde toques']];
const tools = () => ENV[cfg.env].ground ? TOOLS.map(t => t[0] === 'calor' ? ['caida', 'Caída', 'toca para estrellarla contra el suelo'] : t) : TOOLS;
const power = () => +$('rE').value / 100, misGeo = new THREE.CylinderGeometry(.05, .07, .7, 10).rotateX(Math.PI / 2), misMat = new THREE.MeshStandardMaterial({ color: 0xeeeeee, emissive: 0xff6a20, emissiveIntensity: .6 });
let rocks = []; const rockGeo = (() => { const g = new THREE.IcosahedronGeometry(1, 4), p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); const k = 1 + .16 * Math.sin(v.x * 4 + 1) * Math.cos(v.y * 3.3) + .09 * Math.sin(v.z * 8 + v.x * 5) + .04 * Math.sin(v.y * 19 + v.z * 13); p.setXYZ(i, v.x * k, v.y * k, v.z * k); } g.computeVertexNormals(); return g; })(), rockMat = new THREE.MeshStandardMaterial({ color: 0x5d5248, roughness: .95, flatShading: true });
function fire1(h) {
  const E = power(), t = cfg.tool; if (rew) return; if (!used) { used = true; $('hint').style.opacity = 0; }
  if (t === 'calor') { sim.entry = sim.entry ? 0 : E * 1.1; say(sim.entry ? 'Reentrada en marcha. Toca otra vez para pararla.' : 'Reentrada detenida.'); return; }
  if (t === 'caida') { reset(); pylon.visible = false; const b = sim.main; b.held = false; b.py += 7; b.vy = -6 - E * 9; b.vz = isRocket() ? 1.5 : 6; b.wx = isRocket() ? .25 : .5; b.wz = .25; sim.sync(); return; }
  if (!h) return;
  if (t === 'misil') { const s = cam.position.clone().add(new THREE.Vector3(1.6, -1.4, 0).applyQuaternion(cam.quaternion)), m = new THREE.Mesh(misGeo, misMat); m.position.copy(s); m.lookAt(...h.p); scene.add(m); const b = sim.bodies[sim.body[h.id]], l = qinv(b, h.p[0] - b.px, h.p[1] - b.py, h.p[2] - b.pz); shots.push({ m, s, h, t: 0, E, off: l, id: h.id, com: [b.cx, b.cy, b.cz] }); sound('shot'); }
  if (t === 'canon') { const o = cam.position, n = 60, L = Math.hypot(h.p[0] - o.x, h.p[1] - o.y, h.p[2] - o.z); for (let i = 0; i < n; i++) { const k = L * .35 + i / n * L * 1.3; fire.put(o.x + h.d[0] * k, o.y + h.d[1] * k, o.z + h.d[2] * k, rn(.2), rn(.2), rn(.2), .35 + Math.random() * .3, .09, 0, .6, .8, 1); } sparks(h.p, 60 * E, 8, h.d.map(v => -v * .5)); sparks(h.p, 90 * E, 9, h.d.map(v => v * 1.4)); sound('crash', .8); sim.pierce(h.p, h.d, .16 + .12 * E, 1.1 * E); const l = flashes[fi++ % 2]; l.position.set(...h.p); l.intensity = 90; shake = .35; slowmo(); }
  if (t === 'roca') { const r = .45 + .5 * E, sd = new THREE.Vector3(-1, .35, -.25).applyQuaternion(cam.quaternion).normalize(); if (ENV[cfg.env].ground) sd.y = Math.abs(sd.y) + .25; const p = [0, 1, 2].map(k => h.p[k] + sd.getComponent(k) * 15), v = [0, 1, 2].map(k => -sd.getComponent(k) * 13); if (ENV[cfg.env].ground) v[1] += 7 * 15 / 13 / 2; sim.rock(p, v, r); const m = new THREE.Mesh(rockGeo, rockMat); m.scale.setScalar(r); m.castShadow = m.receiveShadow = true; m.userData = sim.rocks[sim.rocks.length - 1]; scene.add(m); rocks.push(m); }
  if (t === 'disolver') sim.startWave(h.p, 1.2 + E * 2.2);
}
const lineG = new THREE.CylinderGeometry(.022, .022, 1, 6).rotateX(Math.PI / 2).translate(0, 0, .5), beam = new THREE.Mesh(lineG, new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 1.2, .5), fog: false })); beam.visible = false; scene.add(beam);
// ---------- Entrada ----------
const P = new Map(); let pinch = 0, moved = 0, cv = $('gl');
cv.addEventListener('pointerdown', e => { audio(); try { cv.setPointerCapture(e.pointerId); } catch { } P.set(e.pointerId, [e.clientX, e.clientY]); moved = P.size > 1 ? 99 : 0; pinch = 0; if (P.size === 1 && !pilot && cfg.tool === 'laser' && !rew && !paused && aim(e.clientX, e.clientY)) { beamOn = [e.clientX, e.clientY]; laserHum(true); used = true; $('hint').style.opacity = 0; } else { beamOn = null; laserHum(false); } });
cv.addEventListener('pointermove', e => {
  const q = P.get(e.pointerId); if (!q) return; const dx = e.clientX - q[0], dy = e.clientY - q[1]; q[0] = e.clientX; q[1] = e.clientY; moved += Math.abs(dx) + Math.abs(dy); if (beamOn) { beamOn = [e.clientX, e.clientY]; return; }
  if (P.size === 1) { if (moved > 7 && chaseOn()) { chase.a -= dx * .006; chase.e = Math.max(-.8, Math.min(.8, chase.e + dy * .004)); } else if (moved > 7) { orb.ta -= dx * .006; orb.te = Math.max(ENV[cfg.env].ground ? .03 : -1.4, Math.min(1.4, orb.te + dy * .005)); } }
  else { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) orb.tr = Math.max(4, Math.min(45, orb.tr * pinch / d)); pinch = d; }
});
const up = e => { if (!P.delete(e.pointerId)) return; if (beamOn) { beamOn = null; laserHum(false); } else if (moved <= 7 && !P.size && e.type === 'pointerup' && cfg.tool !== 'laser' && !pilot) { if (paused) pause(); fire1(aim(e.clientX, e.clientY)); } pinch = 0; };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', e => { e.preventDefault(); orb.tr = Math.max(4, Math.min(45, orb.tr * Math.exp(e.deltaY * .001))); }, { passive: false });
addEventListener('keydown', e => { if ($('dlg').open || e.target.matches('input')) return; if (pilot) { audio(); const k = e.key.toLowerCase(); if (KEYS.includes(k)) { e.preventDefault(); keys.add(k); if (k === ' ') stage(); return; } } const n = +e.key; if (n >= 1 && n <= 6) pick(tools()[n - 1][0]); else if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); pause(); } else if (e.key === 'r') reset(); else if (e.key === 'b' && !pilot) rewind(); });
addEventListener('keyup', e => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => keys.clear());
// ---------- Pilotaje ----------
let pilot = null, obst = [], engS = null; const keys = new Set(), KEYS = ['w', 's', 'a', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', 'control', ' '], stick = { x: 0, y: 0 };
const chase = { a: 0, e: 0, f: new THREE.Vector3(0, 0, 1), u: new THREE.Vector3(0, 1, 0) }, chaseOn = () => pilot && pilot.spec.cam === 'chase' && pilot.alive;
const engL = new THREE.PointLight(0xff8a3a, 0, 30, 1.8); scene.add(engL);
const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([...Array(1800)].map(() => (Math.random() - .5) * 80), 3)), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { C: { value: cam.position }, O: { value: new THREE.Vector3() }, K: { value: 1 } },
  vertexShader: 'uniform vec3 C,O;uniform float K;varying float a;void main(){vec3 p=mod(position+O-C+40.,80.)-40.+C;vec4 m=viewMatrix*vec4(p,1.);a=smoothstep(40.,8.,-m.z)*K;gl_Position=projectionMatrix*m;gl_PointSize=2.;}', fragmentShader: 'varying float a;void main(){gl_FragColor=vec4(vec3(.8,.85,1.),a*.55);}' }));
dust.frustumCulled = false; dust.visible = false; scene.add(dust); const dustO = dust.material.uniforms.O.value;
function input() {
  const K = k => keys.has(k) ? 1 : 0, st = pilot.spec.stick === 'yaw';
  const p = Math.max(-1, Math.min(1, stick.y + K('s') + K('arrowdown') - K('w') - K('arrowup'))), x = Math.max(-1, Math.min(1, stick.x + K('d') + K('arrowright') - K('a') - K('arrowleft'))), z = K('e') - K('q');
  return st ? { p, y: x, r: z } : { p, r: x, y: z };
}
function startPilot() {
  stopPilot(); const g = ENV[cfg.env].ground, b = sim.main; pilot = new Pilot(sim, SPEC[cfg.veh]); sim.ctrl = dt => pilot.step(dt, input());
  // En el campo de pruebas los cohetes despegan de verdad, hasta la órbita
  if (isRocket() && g && pilot.spec.flight) { pilot.ascent = new Ascent(sim, pilot, pilot.spec.flight); bake('orbita'); live.H = -1; }
  if (!isRocket() || !g) b.held = false;
  if (cfg.veh === 'caza') { const f = qrot(b, 0, 0, 1), v = g ? 32 : 6; b.vx = f[0] * v; b.vy = f[1] * v; b.vz = f[2] * v; pilot.thr = g ? .7 : .3; }
  let sd = 99; const R = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < (pilot.ascent ? 0 : g ? 46 : 64); i++) { // rocas en el desierto, asteroides en órbita
    const a = R() * 6.283, d = g ? 40 + R() * 420 : 28 + R() * 330, r = g ? 1.2 + R() * R() * 7 : 1.5 + R() * R() * 11;
    const p = g ? [Math.cos(a) * d, r * .55, Math.sin(a) * d] : (() => { const v = new THREE.Vector3(R() - .5, R() - .5, R() - .5).normalize().multiplyScalar(d); return [v.x, v.y, v.z]; })();
    const o = sim.rock(p, [0, 0, 0], r, true), m = new THREE.Mesh(rockGeo, rockMat); m.scale.set(r, r * (g ? .7 + R() * .4 : 1), r * (.8 + R() * .4)); m.rotation.set(R() * 6, R() * 6, R() * 6); m.position.set(...p); m.castShadow = m.receiveShadow = true; m.userData = o; scene.add(m); rocks.push(m);
  }
  dust.visible = !g; $('hint').style.opacity = 1; used = true;
  const kb = matchMedia('(hover:hover)').matches;
  if (pilot.ascent) return say((kb ? 'Mayús sube el empuje y Ctrl lo baja. ' : 'La barra de la derecha es el empuje. ') + 'Despega y sigue la flecha verde hasta la órbita.', true);
  const tip = isRocket() ? (g ? 'Sube el empuje para despegar. ' : '') + 'Espacio o el botón separan las etapas.' : cfg.veh === 'caza' ? (g ? 'Por debajo de 90 km/h el caza entra en pérdida. ' : '') + 'Esquiva los ' + (g ? 'peñascos.' : 'asteroides.') : (g ? 'La nave flota sola; inclínala y acelera para moverte.' : 'En el vacío no hay rozamiento: para frenar, date la vuelta.');
  say((kb ? 'W/S morro, A/D ' + (isRocket() ? 'giro' : 'alabeo') + ', Q/E ' + (isRocket() ? 'alabeo' : 'guiñada') + ', Mayús/Ctrl empuje. ' : 'Joystick para dirigir, barra de la derecha para el empuje. ') + tip);
}
function stopPilot() { pilot = null; if (sim) sim.ctrl = null; dust.visible = false; engL.intensity = 0; keys.clear(); if (engS) { try { engS.n.stop(); } catch { } engS = null; } }
function stage() { if (!pilot || paused) return; const a = pilot.ascent?.on && pilot.ascent, p = a ? a.separate() : pilot.separate(); if (!p) { if (a && !a.launched) say('Primero hay que despegar.'); return; } sparks(p, 50, 5); for (let i = 0; i < 16; i++) smoke.put(p[0], p[1], p[2], rn(2), rn(2), rn(2), 1.5, 1.2, 1, .8, .8, .8); sound('crash', .5); ui(); }
function flight(dt, real) {
  if (!pilot) return; const t = pilot.thr; if (keys.has('shift')) pilot.thr = Math.min(1, t + real * .7); if (keys.has('control')) pilot.thr = Math.max(0, t - real * .7);
  const a = pilot.ascent?.on && pilot.ascent, on = paused ? 0 : a ? a.burn : pilot.alive && pilot.F > 0 ? pilot.thr * Math.min(1, pilot.F * 2) : 0, g = ENV[cfg.env].ground;
  // En el ascenso solo arden los motores de la etapa de vuelo; el humo se lo lleva el aire y se acaba con la atmósfera
  const lit = a && new Set(a.burning()), dn = a ? a.st.atmosphereDensity : 1, fl = a ? a.flow : [0, 0, 0], gy = ground.position.y, big = a ? 1 + .5 * (1 - dn) : 1;
  if (AC && cfg.snd) { if (!engS) { const n = AC.createBufferSource(), f = AC.createBiquadFilter(), gn = AC.createGain(); n.buffer = nb; n.loop = true; f.type = 'lowpass'; gn.gain.value = 0; n.connect(f).connect(gn).connect(AC.destination); n.start(); engS = { n, f, g: gn }; } engS.g.gain.setTargetAtTime(on ? .03 + .2 * on : 0, AC.currentTime, .08); engS.f.frequency.setTargetAtTime(110 + 800 * on, AC.currentTime, .08); }
  if (!dt || !on) { engL.intensity *= .8; return; }
  let lx = 0, ly = 0, lz = 0, ln = 0;
  for (const z of pilot.noz) {
    const b = sim.bodies[sim.body[z.i]]; if (b !== pilot.b || lit && !lit.has(z.pt)) continue;
    const o = qrot(b, z.p[0] - b.cx, z.p[1] - b.cy, z.p[2] - b.cz), d = qrot(b, 0, 0, -1), q = [b.px + o[0], b.py + o[1], b.pz + o[2]]; lx += q[0]; ly += q[1]; lz += q[2]; ln++;
    const n = Math.ceil((phone ? 1.5 : 3) * on * (z.s > .3 ? 1.5 : 1)), ev = 12 + 16 * on;
    for (let j = 0; j < n; j++) { const k = Math.random() * dt; fire.put(q[0] - b.vx * k, q[1] - b.vy * k, q[2] - b.vz * k, b.vx + d[0] * ev + rn(1.5), b.vy + d[1] * ev + rn(1.5), b.vz + d[2] * ev + rn(1.5), .12 + .16 * on, z.s * (1 + on) * big, 1, 1, .55, .22); }
    if (g && isRocket() && Math.random() < on * (phone ? .25 : .5) * dn * dn) { const c = .55 + Math.random() * .25; smoke.put(q[0], q[1], q[2], b.vx * .3 + d[0] * 8 + fl[0] + rn(2), b.vy * .3 + d[1] * 8 + fl[1] + rn(2), b.vz * .3 + d[2] * 8 + fl[2] + rn(2), 3 + Math.random() * 3, 1.2 + Math.random() * 1.5, 1, c, c * .97, c * .94); }
    if (g && q[1] - gy < 9 && Math.random() < on * .4) { const r = Math.random() * 6.28, v = 6 + Math.random() * 6; smoke.put(q[0], gy + .3, q[2], Math.cos(r) * v + fl[0], Math.random() + fl[1], Math.sin(r) * v + fl[2], 1.5 + Math.random() * 2, 1 + Math.random(), 1, .62, .5, .38); }
  }
  if (ln) { engL.position.set(lx / ln, ly / ln, lz / ln); engL.intensity = 25 + 70 * on; } else engL.intensity *= .8;
}
const V3 = a => new THREE.Vector3(a[0], a[1], a[2]), _o = new THREE.Vector3(), _t = new THREE.Vector3();
function chaseCam(real) {
  const b = pilot.b, T0 = V3([b.px, b.py, b.pz]), k = 1 - Math.exp(-real * 5);
  chase.f.lerp(V3(qrot(b, 0, 0, 1)), k).normalize(); chase.u.lerp(V3(qrot(b, 0, 1, 0)), 1 - Math.exp(-real * 3)).normalize();
  if (!P.size) { chase.a *= Math.exp(-real * 1.5); chase.e *= Math.exp(-real * 1.5); }
  const D = pilot.spec.dist * orb.r / 17, side = _t.crossVectors(chase.f, chase.u).normalize();
  _o.copy(chase.f).multiplyScalar(-D).addScaledVector(chase.u, D * .26).applyAxisAngle(chase.u, chase.a).applyAxisAngle(side, chase.e);
  const q = calm ? 0 : shake * .22; cam.position.copy(T0).add(_o).add(V3([rn(q), rn(q), rn(q)])); if (ENV[cfg.env].ground) cam.position.y = Math.max(.5, cam.position.y);
  cam.up.copy(chase.u); cam.lookAt(T0.addScaledVector(chase.f, D * .45).addScaledVector(chase.u, -D * (innerWidth < 900 ? .2 : .08)));
}
function hud() {
  if (!pilot) return; const b = pilot.b, g = ENV[cfg.env].ground;
  if (pilot.ascent) return ascentHud(pilot.ascent);
  $('hV').textContent = Math.round(pilot.speed * 3.6).toLocaleString('es-ES'); $('hA').textContent = g ? Math.max(0, Math.round(b.py - 1)).toLocaleString('es-ES') + ' m' : '—'; $('hT').textContent = Math.round(pilot.thr * 100) + ' %';
  $('thrF').style.height = pilot.thr * 100 + '%';
  if (!pilot.alive && !pilot.told) { pilot.told = true; say('Sin control: la cabina se ha separado. Pulsa Reiniciar para volver a volar.'); }
  else if (pilot.alive && g && cfg.veh === 'caza' && pilot.speed < 25 && b.py > 3 && fr % 120 === 0) say('Pérdida: acelera o baja el morro.');
}
// HUD del ascenso: datos del modelo de vuelo y la instrucción del momento (como en Last Loop)
const why = st => st.reason || '';
const nf = (v, d = 0) => v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
function ascentHud(a) {
  const st = a.st, H = st.altitude, kb = matchMedia('(hover:hover)').matches, err = st.guidanceError * 180 / Math.PI;
  $('hV').textContent = nf(Math.round(st.speed * 3600)); $('hA').textContent = H < 1 ? nf(Math.round(H * 1000)) + ' m' : nf(H, H < 100 ? 1 : 0) + ' km';
  $('hT').textContent = Math.round(pilot.thr * 100) + ' %'; $('thrF').style.height = pilot.thr * 100 + '%';
  const fuel = st.stageCapacity > 0 ? Math.round(st.fuelRemaining / st.stageCapacity * 100) : 0, name = a.flight.stages[st.stage].name;
  const cue = !a.on ? (why(st) || 'El cohete se ha estrellado.') + ' Pulsa Reiniciar para volver a intentarlo.'
    : st.result ? why(st) + (st.result === 'success' ? ' Ya puedes abrir la cofia.' : ' Pulsa Reiniciar para volver a intentarlo.')
    : !st.launched ? (kb ? 'Mantén Mayús' : 'Sube la barra de empuje') + ' para encender los motores y despegar.'
    : st.separationCue ? 'Etapa vacía: sepárala' + (kb ? ' con Espacio.' : '.')
    : st.cutEngineCue ? (st.engineOn ? 'Ya tienes velocidad orbital: apaga el motor' + (kb ? ' (Ctrl).' : '.') : 'Planea hasta la órbita.')
    : !st.engineOn && st.fuelRemaining > .01 ? 'Enciende el motor' + (kb ? ' (Mayús).' : '.')
    : err > 6 ? 'Alinea el cohete con la flecha: inclínalo a la derecha' + (kb ? ' (D) →' : ' →') : err < -6 ? '← Alinea el cohete con la flecha: enderézalo' + (kb ? ' (A)' : '') : 'Rumbo correcto: mantén el empuje.';
  $('hM').innerHTML = `<b>${st.phase}</b> · ${name} · combustible ${fuel} %<br>${cue}`; ascentMap(a);
}
// Flecha de guía: al lado del cohete y paralela a donde hay que apuntar; se trata de alinear el cohete con ella.
// Verde si vas en rumbo, ámbar si no
const arrow = new THREE.Group(); {
  const m = new THREE.MeshBasicMaterial({ color: 0x5be38a, transparent: true, opacity: .9, depthTest: false, depthWrite: false, toneMapped: false });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, .72, 10).translate(0, -.14, 0), m), head = new THREE.Mesh(new THREE.ConeGeometry(.11, .28, 16).translate(0, .36, 0), m);
  arrow.add(shaft, head); arrow.renderOrder = 10; shaft.renderOrder = head.renderOrder = 10; arrow.visible = false; scene.add(arrow); arrow.userData.m = m;
}
const _up = new THREE.Vector3(0, 1, 0), _f = new THREE.Vector3(), _s = new THREE.Vector3();
function guideArrow(a) {
  const d = pilot.alive && a.guide(); arrow.visible = !!d; if (!d) return;
  // largo y grosor del cohete: la pieza más adelantada y la más alejada del eje
  const b = pilot.b, n = qrot(b, 0, 0, 1), w = sim.w; let nose = 0, tail = 0, wide = 0;
  for (const i of b.sh) { const x = w[i * 3] - b.px, y = w[i * 3 + 1] - b.py, z = w[i * 3 + 2] - b.pz, k = x * n[0] + y * n[1] + z * n[2]; nose = Math.max(nose, k); tail = Math.min(tail, k); wide = Math.max(wide, Math.hypot(x - n[0] * k, y - n[1] * k, z - n[2] * k)); }
  // a la izquierda del cohete mientras sube; por encima cuando ya va de lado
  const D = V3(d), side = _s.crossVectors(D, cam.getWorldDirection(_f)).normalize(), L = (nose - tail) * .55, mid = (nose + tail) / 2;
  arrow.position.set(b.px + n[0] * mid, b.py + n[1] * mid, b.pz + n[2] * mid).addScaledVector(side, wide + L * .18 + .4);
  arrow.quaternion.setFromUnitVectors(_up, D); arrow.scale.setScalar(L);
  arrow.userData.m.color.setHex(Math.abs(a.st.guidanceError) < 6 * Math.PI / 180 ? 0x5be38a : 0xffb14a);
}
// Mapa de la trayectoria (como en Last Loop): el planeta, la órbita buscada, lo recorrido y adónde irías si apagas el motor
const END = { caida: 'Si apagas ahora, caes', orbita: 'Si apagas ahora, llegas a la órbita', escape: 'Si apagas ahora, te pierdes en el espacio' };
function ascentMap(a) {
  const C = $('mapC'), x = C.getContext('2d'), W = C.width, st = a.st, F = FLIGHT_WORLD, R = F.planetRadius, S = W / 2 / (R + F.targetOrbitAltitude + 40);
  const P = p => [W / 2 + p.x * S, W / 2 + p.y * S], ring = (r, w) => { x.beginPath(); x.arc(W / 2, W / 2, r * S, 0, Math.PI * 2); w ? x.stroke() : x.fill(); };
  const line = (pts, close) => { x.beginPath(); pts.forEach((p, i) => { const [u, v] = P(p); i ? x.lineTo(u, v) : x.moveTo(u, v); }); if (close) x.closePath(); x.stroke(); };
  x.clearRect(0, 0, W, W); x.lineCap = x.lineJoin = 'round';
  x.fillStyle = 'rgba(90,160,255,.16)'; ring(R + F.atmosphereHeight); x.fillStyle = '#1b3550'; ring(R);
  x.fillStyle = '#c9a77c'; x.beginPath(); x.arc(W / 2, W / 2 - R * S, 5, 0, Math.PI * 2); x.fill(); // la plataforma
  const pr = a.predict(), col = { caida: '#ff5a1f', orbita: '#5be38a' }[pr.end] || '#ffb14a';
  x.setLineDash([6, 7]); x.strokeStyle = pr.end === 'orbita' ? '#5be38a' : 'rgba(255,255,255,.4)'; x.lineWidth = 2; ring(R + F.targetOrbitAltitude, 1); // la órbita buscada
  x.strokeStyle = col; x.lineWidth = 3; if (pr.points.length > 1) line(pr.points);
  x.setLineDash([]); x.strokeStyle = '#fff'; x.lineWidth = 3; if (a.track.length > 1) line([...a.track, st.position]);
  if (pr.end === 'caida' && pr.points.length) { const [u, v] = P(pr.points[pr.points.length - 1]); x.strokeStyle = '#ff5a1f'; x.lineWidth = 3; x.beginPath(); x.moveTo(u - 7, v - 7); x.lineTo(u + 7, v + 7); x.moveTo(u + 7, v - 7); x.lineTo(u - 7, v + 7); x.stroke(); }
  if (a.on) { const [u, v] = P(st.position), o = st.orientation; x.strokeStyle = '#fff'; x.lineWidth = 3; x.beginPath(); x.moveTo(u, v); x.lineTo(u + Math.cos(o) * 16, v + Math.sin(o) * 16); x.stroke(); x.fillStyle = '#fff'; x.beginPath(); x.arc(u, v, 6, 0, Math.PI * 2); x.fill(); }
  const t = !a.on ? 'Trayectoria' : st.orbitAchieved ? 'En órbita' : !st.launched ? 'Órbita: línea discontinua' : END[pr.end] || 'Trayectoria';
  if ($('mapT').textContent !== t) { $('mapT').textContent = t; C.setAttribute('aria-label', 'Mapa de la trayectoria. ' + t + '.'); }
}
// Ascenso: el suelo se aleja, el cielo se oscurece y la Tierra se curva; las estrellas y las líneas de velocidad aparecen
function ascentView(real) {
  const a = pilot?.ascent; if (!a) { arrow.visible = false; return; } const st = a.st, H = a.on ? st.altitude : 0, t = a.on ? 1 - st.atmosphereDensity : 0, sm = (x, y, v) => Math.min(1, Math.max(0, (v - x) / (y - x)));
  ground.position.y = -H * KM; if (a.on) uO.value.set(st.downrange * KM * a.dr[0], st.downrange * KM * a.dr[2]); // tras el choque el suelo vuelve a su sitio
  groundMat.opacity = 1 - sm(3, 8, H); ground.visible = groundMat.opacity > 0;
  if (scene.fog) { const k = 1 + 60 * sm(4, 20, H); scene.fog.near = 140 * k; scene.fog.far = 1300 * k; }
  scene.background = H > .05 ? liveSky(H, st.arcAngle || 0) : bake('desierto').bg; scene.environment = bake(t > .6 ? 'orbita' : 'desierto').env;
  const L = (x, y) => x + (y - x) * t; sun.intensity = L(3.4, 4.2); renderer.toneMappingExposure = L(.82, 1); mat.envMapIntensity = L(.9, 1.9); bloom.threshold = L(1.15, .95); bloom.strength = L(.28, .38);
  stars.visible = H > 30; stars.material.opacity = sm(30, 80, H);
  a.dip = .5 * sm(15, 110, H); // la cámara mira más hacia abajo para que se vea el planeta
  const sp = sm(1.2, 2.5, st.speed) * sm(12, 25, H); dust.visible = a.on && sp > 0; dust.material.uniforms.K.value = sp; dustO.addScaledVector(V3(a.flow), real); dustO.set(dustO.x % 80, dustO.y % 80, dustO.z % 80);
  guideArrow(a);
  const e = a.event; a.event = null; if (!e) return;
  if (e === 'despegue') say('¡Despegue!');
  else if (e === 'orbita') { say(why(st), true); orb.tr *= 1.6; }
  else { say(why(st), true); if (e === 'choque') { slowmo(); shake = 1; } }
  ui();
}
// Joystick y acelerador táctiles
{ const S = $('stick'), kn = $('knob'); let id = null;
  const mv = e => { const r = S.getBoundingClientRect(), R = r.width / 2 - 20; let x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; const l = Math.hypot(x, y); if (l > R) { x *= R / l; y *= R / l; } stick.x = x / R; stick.y = y / R; kn.style.transform = `translate(${x}px,${y}px)`; };
  S.addEventListener('pointerdown', e => { audio(); id = e.pointerId; try { S.setPointerCapture(id); } catch { } mv(e); }); S.addEventListener('pointermove', e => { if (e.pointerId === id) mv(e); });
  const end = e => { if (e.pointerId !== id) return; id = null; stick.x = stick.y = 0; kn.style.transform = ''; }; S.addEventListener('pointerup', end); S.addEventListener('pointercancel', end);
  const T = $('thr'); let tid = null; const tv = e => { const r = T.getBoundingClientRect(); if (pilot) pilot.thr = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height)); hud(); };
  T.addEventListener('pointerdown', e => { audio(); tid = e.pointerId; try { T.setPointerCapture(tid); } catch { } tv(e); }); T.addEventListener('pointermove', e => { if (e.pointerId === tid) tv(e); });
  T.addEventListener('pointerup', () => tid = null); T.addEventListener('pointercancel', () => tid = null);
  T.addEventListener('keydown', e => { if (!pilot) return; const d = { ArrowUp: .1, ArrowRight: .1, ArrowDown: -.1, ArrowLeft: -.1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); pilot.thr = Math.max(0, Math.min(1, pilot.thr + d)); hud(); } });
  $('bS').onclick = () => { audio(); stage(); };
}
// ---------- Interfaz ----------
const TS = [.05, .1, .25, .5, 1, 2], TL = ['1/20', '1/10', '1/4', '1/2', 'real', '×2'];
let sayT = 0; function say(t, keep) { $('hint').textContent = t; $('hint').style.opacity = 1; clearTimeout(sayT); sayT = setTimeout(() => { if (used) $('hint').style.opacity = 0; }, keep ? 7000 : 3200); }
function pick(t) { if (sim) sim.entry = 0; cfg.tool = t; store.set(cfg); const q = tools().find(x => x[0] === t); say(q[1] + ': ' + q[2] + '.'); ui(); }
function pause() { paused = !paused; $('bP').textContent = paused ? 'Seguir' : 'Pausa'; }
const btn = (box, items, cur, f) => { box.innerHTML = ''; for (const [k, html] of items) { const b = document.createElement('button'); b.innerHTML = html; b.setAttribute('aria-pressed', k === cur); b.onclick = () => f(k); box.append(b); } };
function busy(f) { $('load').style.display = 'grid'; $('load').style.background = 'rgba(7,9,13,.6)'; $('loadT').textContent = 'Ensamblando piezas…'; setTimeout(() => { f(); $('load').style.display = 'none'; }, 40); }
function ui() {
  const fly = cfg.mode === 'pilotar'; btn($('mode'), [['destruir', 'Destruir'], ['pilotar', 'Pilotar']], cfg.mode, k => { if (k === cfg.mode) return; audio(); cfg.mode = k; store.set(cfg); busy(() => { reset(); frameCam(); }); });
  $('tools').hidden = $('sl').hidden = $('bR').hidden = fly; $('fly').hidden = !fly;
  $('hM').hidden = $('map').hidden = !pilot?.ascent;
  const st = pilot?.spec.stages; $('bS').hidden = !st || pilot.stage >= st.length || pilot.ascent && !pilot.ascent.on; if (st && pilot.stage < st.length) $('bS').textContent = st[pilot.stage].label;
  $('lS').textContent = SPEC[cfg.veh].stick === 'yaw' ? 'Dirección' : 'Morro y alabeo';
  btn($('veh'), Object.entries(VEH).map(([k, v]) => [k, v.name]), cfg.veh, k => { cfg.veh = k; store.set(cfg); busy(() => { build(); frameCam(); }); });
  btn($('tools'), tools().map(t => [t[0], `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[t[0]]}"/></svg>${t[1]}`]), cfg.tool, pick);
  const O = [['Escenario', 'env', [['orbita', 'Órbita'], ['desierto', 'Campo de pruebas']]], ['Número de piezas (más piezas, más exigente)', 'n', [[1500, '1.500'], [4000, '4.000'], [6000, '6.000'], [10000, '10.000']]], ['Depósitos', 'fuel', [[true, 'Llenos, explotan'], [false, 'Vacíos']]], ['Cámara lenta al impactar', 'slow', [[true, 'Sí'], [false, 'No']]], ['Sonido', 'snd', [[true, 'Sí'], [false, 'No']]]];
  $('opts').innerHTML = ''; for (const [l, k, it] of O) { const d = document.createElement('div'); d.className = 'opt'; d.innerHTML = `<span>${l}</span><div class="seg" role="group" aria-label="${l}"></div>`; btn(d.lastChild, it, cfg[k], v => { cfg[k] = v; if (k === 'snd') audio(); if (k === 'env' && (cfg.tool === 'calor' || cfg.tool === 'caida')) cfg.tool = v === 'desierto' ? 'caida' : 'calor'; store.set(cfg); if (k === 'n') busy(build); else if (k === 'env') { busy(() => { reset(); frameCam(); }); } else { if (k === 'fuel') sim.fuel = v; ui(); } }); $('opts').append(d); }
  if (innerWidth < 900) { const b = document.createElement('button'); b.style.cssText = 'width:100%;border:1px solid var(--line);margin-bottom:8px'; b.textContent = $('parts').classList.contains('on') ? 'Ocultar estado de componentes' : 'Ver estado de componentes'; b.onclick = () => { $('parts').classList.toggle('on'); ui(); $('dlg').close(); }; $('opts').append(b); }
}
$('bP').onclick = pause; $('bR').onclick = () => { audio(); rewind(); }; $('bN').onclick = () => reset(); $('bA').onclick = () => $('dlg').showModal(); $('bC').onclick = () => $('dlg').close(); $('dlg').addEventListener('click', e => { if (e.target === $('dlg')) $('dlg').close(); });
const lab = () => { $('oE').textContent = $('rE').value + ' %'; $('oT').textContent = TL[+$('rT').value]; if (sim?.entry) sim.entry = power() * 1.1; }; $('rE').oninput = $('rT').oninput = lab;
function stats() {
  if (rew) return; $('nF').textContent = (sim.bodies.length - 1).toLocaleString('es-ES'); $('nI').textContent = Math.round(100 - sim.broken / sim.nb * 100) + ' %';
  partEl.forEach(([v, i], k) => { const p = Math.max(0, Math.round(100 - sim.pBrk[k] / Math.max(1, sim.pTot[k]) * 100)); if (v.dataset.p == p) return; v.dataset.p = p; v.textContent = p + ' %'; i.style.setProperty('--p', p + '%'); i.style.setProperty('--c', p > 80 ? '#fff' : p > 35 ? '#ffb14a' : '#ff5a1f'); });
}
// ---------- Bucle ----------
let last = 0, fr = 0, slow = 0, idle = 0;
function advance(real) {
  let k = pilot ? 1 : TS[+$('rT').value]; if (slowT > 0 && k > .2) { slowT -= real; k *= slowT > .25 ? .18 : .18 + .82 * (1 - Math.max(0, slowT) / .25); } let dt = paused ? 0 : real * k;
  if (rew) { stepRew(real); tex.needsUpdate = true; return 0; }
  for (let i = shots.length - 1; i >= 0; i--) { const s = shots[i]; s.t += dt * 2.6; const b = sim.bodies[sim.body[s.id]], o = qrot(b, s.off[0] + s.com[0] - b.cx, s.off[1] + s.com[1] - b.cy, s.off[2] + s.com[2] - b.cz), T = [b.px + o[0], b.py + o[1], b.pz + o[2]], t = Math.min(1, s.t * s.t * .6 + s.t * .4); s.m.position.set(s.s.x + (T[0] - s.s.x) * t, s.s.y + (T[1] - s.s.y) * t, s.s.z + (T[2] - s.s.z) * t); if (dt) { const q = s.m.position; fire.put(q.x, q.y, q.z, rn(.3), rn(.3), rn(.3), .35, .4, 1, 1, .55, .2); if (sim.env.ground) smoke.put(q.x, q.y, q.z, rn(.2), rn(.2), rn(.2), 1.1, .3, 1, .5, .5, .5); } if (s.t >= 1) { scene.remove(s.m); shots.splice(i, 1); const p = T.map((v, k) => v + s.h.d[k] * .22); fireball(p, .55 + .55 * s.E); sim.blast(p, .45 + .5 * s.E, 1.7 * s.E); slowmo(); } }
  let left = dt; while (left > 1e-6) { const h = Math.min(left, 1 / 50); sim.step(h); left -= h; recT += h; if (recT >= recDt) { recT = 0; if (!pilot && (sim.broken || sim.entry || sim.rocks.length || !sim.main.held && sim.env.ground)) snap(); } }
  flight(dt, real);
  beam.visible = false; if (beamOn && dt) { const h = aim(...beamOn); if (h) { sim.beam(h.p, h.d, Math.max(dt, real * .4), power()); const s = new THREE.Vector3(.9, -.9, -.5).applyQuaternion(cam.quaternion).add(cam.position); beam.position.copy(s); beam.lookAt(...h.p); beam.scale.z = s.distanceTo(new THREE.Vector3(...h.p)); beam.visible = true; sparks(h.p, 4, 4, h.d.map(v => -v * .4)); fire.put(...h.p, 0, 0, 0, .08, .6, 1, 1, .6, .3); } }
  if (dt && (sim.entry || sim.broken)) { // estelas de las piezas al rojo
    const f = sim.env.flow, e = sim.entry, n = phone ? 24 : 50; for (let j = 0; j < n; j++) { const i = Math.random() * sim.n | 0; if (sim.heat[i] < .7 || sim.scale[i] < .5) continue; const s = e ? 12 * e : 0; fire.put(sim.w[i * 3], sim.w[i * 3 + 1], sim.w[i * 3 + 2], f[0] * s + rn(.4), f[1] * s + rn(.4), f[2] * s + rn(.4), e ? .55 : .4, e ? .6 : .28, 1, e ? .45 : 1, e ? .17 : .45, e ? .05 : .12); }
  }
  tex.needsUpdate = true; return dt;
}
function frame(now) {
  requestAnimationFrame(frame); const real = Math.min(.05, (now - last) / 1000 || 0); last = now; const dt = advance(real);
  smoke.u.T.value += dt; fire.u.T.value += dt; smoke.u.G.value = fire.u.G.value = ENV[cfg.env].ground && !(pilot?.ascent?.on && pilot.ascent.launched) ? 7 : 0; smoke.up(); fire.up(); for (const l of flashes) l.intensity *= Math.exp(-real * 7);
  for (const m of rocks) { const a = m.userData; if (a.fixed) continue; m.position.set(...a.p); m.rotation.set(a.life * a.ax, a.life * a.ay, 0); if (a.life > 13.9) m.visible = false; }
  const M = sim.main, g = ENV[cfg.env].ground; if (pilot) followT.set(pilot.b.px, pilot.b.py, pilot.b.pz); else if (sim.broken > sim.nb * .02 || g && !M.held) { const t = new THREE.Vector3(M.px, g ? Math.max(1.2, M.py * .8) : M.py, M.pz); if (t.length() < 26 && M.sh.length > sim.n * .15) followT.lerp(t, 1 - Math.exp(-real * 1.2)); }
  if (!used && !P.size && !calm && !pilot) orb.ta += real * .05; const s = 1 - Math.exp(-real * 12); orb.a += (orb.ta - orb.a) * s; orb.e += (orb.te - orb.e) * s; orb.r += (orb.tr - orb.r) * s; shake *= Math.exp(-real * 4);
  if (chaseOn()) chaseCam(real); else {
  cam.up.set(0, 1, 0); const lift = (pilot?.ascent ? .16 : innerWidth < 900 ? (cfg.env === 'orbita' ? .07 : .05) : .035) * orb.r, q = calm ? 0 : shake * .22; const e = Math.min(1.45, orb.e + (pilot?.ascent?.dip || 0)); cam.position.set(followT.x + Math.sin(orb.a) * Math.cos(e) * orb.r + rn(q), Math.max(g ? ground.position.y + .4 : -99, followT.y + Math.sin(e) * orb.r + rn(q)), followT.z + Math.cos(orb.a) * Math.cos(e) * orb.r + rn(q)); cam.lookAt(followT.x, followT.y - lift, followT.z); }
  ascentView(real);
  const S = bake(cfg.env).S; sun.target.position.copy(followT); sun.position.copy(S).multiplyScalar(32).add(followT);
  composer.render(); if (++fr % 8 === 0) { stats(); hud(); }
  if (real > .034) slow++; else slow = Math.max(0, slow - .5); if (slow > 40 && dpr > .8) { dpr *= .82; slow = 0; fit(); }
}
addEventListener('resize', fit);
setTimeout(() => { $('loadT').textContent = 'Ensamblando piezas…'; setTimeout(() => { fit(); build(); frameCam(); lab(); $('hint').textContent = cfg.tool === 'misil' ? 'Toca la aeronave para lanzar un misil. Arrastra para girar.' : 'Toca la aeronave para atacar. Arrastra para girar.'; $('load').style.display = 'none'; $('load').style.background = ''; requestAnimationFrame(frame); }, 30); }, 30);
/*TEST*/window.__t = { hud, get pilot() { return pilot; }, get asc() { return pilot?.ascent; }, frameCam, keys, stick, stage, get sim() { return sim; }, advance, aim, fire1, cfg, orb, pick, reset, rewind, cam, get rew() { return rew; }, beamAt: v => beamOn = v };
