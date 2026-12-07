// Procedural studio renderer (GLSL ES 3.00). Original code for APORIA: SDF raymarching with a
// softbox environment, soft shadows, AO, one reflection bounce and a reflective shadow-catcher
// floor. Output is premultiplied RGBA so products sit on any background.
export const FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uRes; uniform vec2 uTileO; uniform int uScene; uniform float uView; uniform int uSpp;
out vec4 outColor;

const float FLOOR_Y = -1.55;

float sdRoundBox(vec3 p, vec3 b, float r){ vec3 q=abs(p)-b; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r; }
float sdCapsule(vec3 p, vec3 a, vec3 b, float r){ vec3 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return length(pa-ba*h)-r; }
// rounded cylinder, axis Y
float sdRCylY(vec3 p, float r, float h, float rr){ vec2 d=vec2(length(p.xz)-r, abs(p.y)-h); return min(max(d.x,d.y),0.)+length(max(d+rr,0.))-rr; }
float sdTorusY(vec3 p, float R, float t){ vec2 q=vec2(length(p.xz)-R,p.y); return length(q)-t; }
float smin(float a,float b,float k){ float h=clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,h)-k*h*(1.-h); }

vec2 opU(vec2 a, vec2 b){ return a.x<b.x?a:b; }

// ---------- scene 0: wireless over-ear headphones ----------
vec2 mapHeadphones(vec3 p){
  vec3 q = p; q.x = abs(q.x); float sx = sign(p.x);
  // headband: flattened torus arc, upper half only
  vec3 hb = p - vec3(0.,0.05,0.);
  float band = length(vec2(length(hb.xy)-1.02, hb.z*0.5)) - 0.082;
  band = max(band, -(hb.y+0.37));
  // leather underside pad (top centre only)
  float pad = length(vec2(length(hb.xy)-0.93, hb.z*0.62)) - 0.055;
  pad = max(pad, max(-(hb.y-0.45), abs(hb.x)-0.62));
  // sliders: aluminium
  float slide = sdCapsule(q, vec3(1.02,0.0,0.), vec3(1.06,-0.36,0.), 0.056);
  // earcup (axis X), slight toe-in
  vec3 c = q - vec3(1.13,-0.74,0.);
  float a = -0.07; c.xy = mat2(cos(a),-sin(a),sin(a),cos(a))*c.xy;
  vec3 cu = vec3(c.y, c.x, c.z);               // axis -> Y for the helper
  float cup = sdRCylY(cu, 0.53, 0.16, 0.12);
  cup = smin(cup, sdRCylY(cu - vec3(0.,0.05,0.), 0.47, 0.17, 0.10), 0.04);
  // outer cap disc (metal) + subtle lime ring
  float cap = sdRCylY(cu - vec3(0.,0.185,0.), 0.40, 0.022, 0.02);
  float ring = sdTorusY(cu - vec3(0.,0.215,0.), 0.285, 0.012);
  // cushion (inner side), squashed torus
  vec3 cs = cu + vec3(0.,0.21,0.); cs.y *= 1.35;
  float cush = sdTorusY(cs, 0.355, 0.165);
  // yoke fork
  float yoke = sdCapsule(q, vec3(1.06,-0.34,0.), vec3(1.17,-0.30,0.), 0.055);
  yoke = smin(yoke, sdCapsule(q, vec3(1.17,-0.30,0.), vec3(1.17,-0.62,0.), 0.055), 0.05);
  vec2 r = vec2(band, 1.);
  r = opU(r, vec2(pad, 3.));
  r = opU(r, vec2(slide, 2.));
  r = opU(r, vec2(cup, 1.));
  r = opU(r, vec2(cap, 2.));
  r = opU(r, vec2(ring, 4.));
  r = opU(r, vec2(cush, 3.));
  r = opU(r, vec2(yoke, 2.));
  return r;
}


// ---------- scene 1: mechanical keyboard (lying on the desk) ----------
vec2 mapKeyboard(vec3 p){
  vec3 q = p - vec3(0.,-1.41,0.);
  float t = 0.075; q.yz = mat2(cos(t),-sin(t),sin(t),cos(t))*q.yz;
  float cs = sdRoundBox(q, vec3(1.74,0.07,0.62), 0.07);
  vec2 r = vec2(cs, 2.);
  float plate = sdRoundBox(q-vec3(0.,0.115,0.), vec3(1.66,0.012,0.54), 0.02);
  r = opU(r, vec2(plate, 1.));
  vec2 pitch = vec2(0.2);
  vec2 cell = clamp(floor(q.xz/pitch+0.5), vec2(-7.,-2.), vec2(7.,2.));
  vec2 lp = q.xz - pitch*cell;
  bool omit = (cell.y>1.5 && abs(cell.x)<2.5);
  float key = omit ? 1e3 : sdRoundBox(vec3(lp.x, q.y-0.2, lp.y), vec3(0.066,0.045,0.066), 0.024);
  float kid = 6.;
  if (abs(cell.x)>6.5 || cell.y>1.5 || cell.y<-1.5) kid = 1.;
  if (cell.x<-6.5 && cell.y<-1.5) kid = 4.;
  r = opU(r, vec2(key, kid));
  float sp = sdRoundBox(q-vec3(0.,0.2,0.4), vec3(0.5,0.045,0.066), 0.024);
  r = opU(r, vec2(sp, 1.));
  return r;
}
// ---------- scene 2: handheld console ----------
vec2 mapHandheld(vec3 p){
  vec3 q = p - vec3(0.,-1.42,0.);
  float t = 0.06; q.yz = mat2(cos(t),-sin(t),sin(t),cos(t))*q.yz;
  vec2 r = vec2(sdRoundBox(q, vec3(1.30,0.03,0.44), 0.11), 1.);
  r = opU(r, vec2(sdRoundBox(q-vec3(0.,0.135,0.), vec3(0.74,0.004,0.40), 0.012), 5.));
  r = opU(r, vec2(sdRoundBox(q-vec3(0.,0.147,0.), vec3(0.66,0.002,0.34), 0.006), 7.));
  vec3 d = q-vec3(-1.02,0.16,0.0);
  float dp = min(sdRoundBox(d, vec3(0.2,0.022,0.062),0.015), sdRoundBox(d, vec3(0.062,0.022,0.2),0.015));
  r = opU(r, vec2(dp, 6.));
  vec3 b = q-vec3(1.02,0.16,0.0);
  r = opU(r, vec2(sdRCylY(b-vec3(0.,0.,-0.15),0.056,0.022,0.012), 4.));
  r = opU(r, vec2(sdRCylY(b-vec3(0.,0.,0.15),0.056,0.022,0.012), 6.));
  r = opU(r, vec2(sdRCylY(b-vec3(-0.15,0.,0.),0.056,0.022,0.012), 6.));
  r = opU(r, vec2(sdRCylY(b-vec3(0.15,0.,0.),0.056,0.022,0.012), 6.));
  r = opU(r, vec2(sdRCylY(q-vec3(-0.9,0.16,0.3),0.1,0.03,0.015), 2.));
  r = opU(r, vec2(sdRCylY(q-vec3(0.9,0.16,-0.3),0.1,0.03,0.015), 2.));
  return r;
}
// ---------- scene 3: instant camera ----------
vec2 mapCamera(vec3 p){
  vec3 q = p - vec3(0.,-0.82,0.);
  vec2 r = vec2(sdRoundBox(q, vec3(1.05,0.58,0.40), 0.15), q.y>-0.08?6.:3.);
  vec3 l = q-vec3(0.05,-0.04,0.5);
  r = opU(r, vec2(sdRCylY(vec3(l.x,l.z,l.y), 0.52, 0.18, 0.06), 2.));
  r = opU(r, vec2(sdRCylY(vec3(l.x,l.z-0.17,l.y), 0.34, 0.035, 0.02), 5.));
  r = opU(r, vec2(sdTorusY(vec3(l.x,l.z-0.205,l.y), 0.405, 0.016), 4.));
  r = opU(r, vec2(sdRoundBox(q-vec3(0.62,0.62,0.12), vec3(0.26,0.09,0.2), 0.04), 5.));
  r = opU(r, vec2(sdRoundBox(q-vec3(-0.64,0.62,0.2), vec3(0.13,0.08,0.12), 0.03), 5.));
  r = opU(r, vec2(sdRCylY(q-vec3(-0.25,0.64,0.1), 0.08, 0.04, 0.02), 4.));
  return r;
}
// ---------- scene 4: power bank ----------
vec2 mapPower(vec3 p){
  vec3 q = p - vec3(0.,-0.70,0.);
  vec2 r = vec2(sdRoundBox(q, vec3(0.50,0.75,0.17), 0.10), abs(q.y+0.28)<0.075?4.:1.);
  r = opU(r, vec2(sdRoundBox(q-vec3(0.,0.32,0.268), vec3(0.2,0.075,0.004), 0.008), 7.));
  r = opU(r, vec2(sdRoundBox(q-vec3(0.,0.74,0.0), vec3(0.2,0.02,0.07), 0.015), 5.));
  return r;
}
// ---------- scene 5: speaker ----------
vec2 mapSpeaker(vec3 p){
  vec3 q = p - vec3(0.,-0.95,0.);
  float rib = 0.007*sin(atan(q.x,q.z)*72.);
  vec2 r = vec2(sdRCylY(q, 0.66, 0.60, 0.14)-rib*smoothstep(0.55,0.3,abs(q.y)+0.0), 3.);
  r = opU(r, vec2(sdRCylY(q-vec3(0.,0.6,0.), 0.69, 0.045, 0.04), 2.));
  r = opU(r, vec2(sdTorusY(q-vec3(0.,0.645,0.), 0.53, 0.016), 4.));
  r = opU(r, vec2(sdRCylY(q-vec3(0.,0.64,0.), 0.13, 0.035, 0.02), 2.));
  r = opU(r, vec2(sdRCylY(q-vec3(0.,-0.58,0.), 0.62, 0.03, 0.02), 1.));
  return r;
}

// ---------- scene 6: wireless mouse ----------
vec2 mapMouse(vec3 p){
  vec3 q = p - vec3(0.,-1.12,0.);
  float taper = 1.0 - 0.18*smoothstep(-0.6,0.7,q.z);
  vec3 b = q; b.x /= taper;
  vec2 r = vec2(sdRoundBox(b, vec3(0.30,0.10,0.55), 0.26)*0.9, 1.);
  r.x = max(r.x, -(q.y+0.36)*1.0);
  r = opU(r, vec2(sdRoundBox(q-vec3(0.,0.28,0.38), vec3(0.006,0.03,0.30), 0.01)*1.0 - 0.0, 5.));
  r = opU(r, vec2(sdRCylY(vec3(q.y-0.37, q.x, q.z-0.30)*vec3(1.,1.,1.), 0.09, 0.05, 0.03)*1.0, 4.));
  return r;
}
// ---------- scene 7: camera lens ----------
vec2 mapLens(vec3 p){
  vec3 q = p - vec3(0.,-0.92,0.);
  vec3 l = vec3(q.x, q.z, q.y);
  vec2 r = vec2(sdRCylY(l, 0.60, 0.72, 0.08), 1.);
  float rib = 0.012*sin(l.y*46.);
  r = opU(r, vec2(sdRCylY(l-vec3(0.,0.15,0.), 0.625, 0.30, 0.05)-rib, 3.));
  r = opU(r, vec2(sdRCylY(l-vec3(0.,-0.66,0.), 0.56, 0.06, 0.03), 2.));
  r = opU(r, vec2(sdTorusY(l-vec3(0.,0.745,0.), 0.50, 0.018), 4.));
  r = opU(r, vec2(sdRCylY(l-vec3(0.,0.70,0.), 0.46, 0.02, 0.015), 5.));
  r = opU(r, vec2(sdRCylY(l-vec3(0.,-0.18,0.), 0.615, 0.035, 0.02), 2.));
  return r;
}
// ---------- scene 8: GaN charger ----------
vec2 mapCharger(vec3 p){
  vec3 q = p - vec3(0.,-1.0,0.);
  vec2 r = vec2(sdRoundBox(q, vec3(0.46,0.38,0.26), 0.14), 6.);
  r = opU(r, vec2(sdRoundBox(q-vec3(0.0,0.12,0.40), vec3(0.17,0.04,0.01), 0.032), 5.));
  r = opU(r, vec2(sdRCylY(vec3(q.x-0.26, q.z-0.40, q.y+0.20), 0.028, 0.012, 0.01), 4.));
  return r;
}

vec2 map(vec3 p){
  if(uScene==6) return mapMouse(p);
  if(uScene==7) return mapLens(p);
  if(uScene==8) return mapCharger(p);
  if(uScene==1) return mapKeyboard(p);
  if(uScene==2) return mapHandheld(p);
  if(uScene==3) return mapCamera(p);
  if(uScene==4) return mapPower(p);
  if(uScene==5) return mapSpeaker(p);
  return mapHeadphones(p);
}

vec3 calcN(vec3 p){ vec2 e=vec2(.0008,0.); return normalize(vec3(map(p+e.xyy).x-map(p-e.xyy).x, map(p+e.yxy).x-map(p-e.yxy).x, map(p+e.yyx).x-map(p-e.yyx).x)); }

// ---------- studio environment: dark room, softboxes ----------
float box(vec3 d, vec3 cdir, vec3 up, vec2 hs, float soft){
  vec3 r = normalize(cross(up, cdir)); vec3 u = cross(cdir, r);
  float f = dot(d, cdir); if (f<=0.) return 0.;
  vec2 uv = vec2(dot(d,r), dot(d,u))/f;
  vec2 e = smoothstep(hs+soft, hs-soft, abs(uv));
  return e.x*e.y;
}
vec3 env(vec3 d, float rough){
  float s = 0.03 + rough*0.5;
  vec3 col = mix(vec3(0.012,0.013,0.015), vec3(0.05,0.052,0.058), clamp(d.y*.5+.5,0.,1.));
  col += vec3(1.0,0.98,0.95) * 7.0 * box(d, normalize(vec3(-0.75,0.65,0.85)), vec3(0,1,0), vec2(0.55,0.75), s);          // key
  col += vec3(0.80,0.90,1.0) * 3.0 * box(d, normalize(vec3(0.95,0.25,0.25)), vec3(0,1,0), vec2(0.18,0.95), s);            // fill strip
  col += vec3(0.98,1.0,0.88) * 6.0 * box(d, normalize(vec3(0.55,0.35,-0.95)), vec3(0,1,0), vec2(0.14,1.0), s);           // lime-tinted rim strip
  col += vec3(1.0) * 2.5 * box(d, normalize(vec3(-0.2,1.0,0.1)), vec3(0,0,1), vec2(0.7,0.5), s+0.05);                    // top
  return col;
}

float softShadow(vec3 ro, vec3 rd, float k){
  float res=1., t=0.02;
  for(int i=0;i<48;i++){ float h=map(ro+rd*t).x; res=min(res,k*h/t); t+=clamp(h,0.015,0.25); if(res<0.002||t>6.) break; }
  return clamp(res,0.,1.);
}
float calcAO(vec3 p, vec3 n){
  float occ=0., sca=1.;
  for(int i=0;i<5;i++){ float h=0.012+0.11*float(i); float d=map(p+n*h).x; occ+=(h-d)*sca; sca*=0.9; }
  return clamp(1.-2.2*occ,0.,1.);
}
vec2 march(vec3 ro, vec3 rd, float tmax){
  float t=0.05; float id=-1.;
  for(int i=0;i<150;i++){ vec2 h=map(ro+rd*t); if(h.x<0.0004*t){ id=h.y; break; } t+=h.x*0.9; if(t>tmax) break; }
  return vec2(t, t>tmax?-1.:id);
}

// material params per id
void material(float id, out vec3 alb, out float rough, out float metal){
  alb=vec3(0.05); rough=0.45; metal=0.;
  if(id<1.5){ alb=vec3(0.03,0.032,0.036); rough=0.26; metal=0.; }            // satin charcoal plastic
  else if(id<2.5){ alb=vec3(0.78,0.79,0.80); rough=0.22; metal=1.; }            // brushed aluminium
  else if(id<3.5){ alb=vec3(0.035,0.033,0.034); rough=0.62; metal=0.; }         // protein leather
  else if(id<4.5){ alb=vec3(0.906,0.941,0.267); rough=0.35; metal=0.; }         // APORIA lime
  else if(id<5.5){ alb=vec3(0.02,0.02,0.022); rough=0.12; metal=0.; }           // glass / screen
  else { alb=vec3(0.92,0.9,0.85); rough=0.5; metal=0.; }
}

vec3 keyDir(){ return normalize(vec3(-0.75,0.65,0.85)); }

vec3 localShade(vec3 p, vec3 n, vec3 rd, float id, bool full){
  if(id>6.5){ float m=smoothstep(-0.5,0.5,p.x+p.z*0.3); return mix(vec3(0.75,0.85,0.08), vec3(0.85,0.28,0.18), m)*0.95; }
  vec3 alb; float rough, metal; material(id, alb, rough, metal);
  vec3 L = keyDir();
  float sh = full ? softShadow(p+n*0.01, L, 7.) : 1.;
  float ao = full ? calcAO(p,n) : 1.;
  vec3 diff = vec3(0.);
  diff += vec3(1.,0.98,0.95) * 2.2 * max(dot(n,L),0.) * sh;
  diff += vec3(0.80,0.90,1.0) * 0.5 * max(dot(n,normalize(vec3(0.95,0.25,0.25))),0.);
  diff += vec3(0.98,1.0,0.88) * 0.7 * max(dot(n,normalize(vec3(0.55,0.35,-0.95))),0.);
  diff += vec3(0.05,0.052,0.06) * (0.6+0.4*n.y);
  vec3 F0 = mix(vec3(0.04), alb, metal);
  vec3 r = reflect(rd,n);
  float fres = pow(1.-clamp(dot(-rd,n),0.,1.),5.);
  vec3 F = F0 + (max(vec3(1.-rough),F0)-F0)*fres;
  vec3 spec = env(r, rough) * F * mix(1.0, sh*0.6+0.4, 0.5);
  return (alb*(1.-metal)*diff + spec) * ao;
}

vec4 render(vec2 frag){
  vec2 uv = (frag - 0.5*uRes)/uRes.y;
  float a = uView;
  vec3 ro = vec3(3.9*sin(a), 0.55, 3.9*cos(a)) * 1.12; vec3 ta = vec3(0.0,-0.28,0.0); float fl = 1.18;
  if(uScene==1){ ro=vec3(3.9*sin(a),2.5,3.9*cos(a)); ta=vec3(0.,-1.5,0.); fl=1.12; }
  if(uScene==2){ ro=vec3(3.6*sin(a),2.6,3.6*cos(a)); ta=vec3(0.,-1.5,0.); fl=1.3; }
  if(uScene==3){ ro=vec3(4.4*sin(a),0.9,4.4*cos(a)); ta=vec3(0.,-1.1,0.); fl=1.3; }
  if(uScene==4){ ro=vec3(4.4*sin(a),0.6,4.4*cos(a)); ta=vec3(0.,-1.1,0.); fl=1.5; }
  if(uScene==5){ ro=vec3(4.4*sin(a),1.0,4.4*cos(a)); ta=vec3(0.,-1.2,0.); fl=1.5; }
  if(uScene==6){ ro=vec3(3.8*sin(a),2.3,3.8*cos(a)); ta=vec3(0.,-1.2,0.); fl=1.5; }
  if(uScene==7){ ro=vec3(4.6*sin(a),1.0,4.6*cos(a)); ta=vec3(0.,-1.15,0.); fl=1.25; }
  if(uScene==8){ ro=vec3(4.2*sin(a),0.8,4.2*cos(a)); ta=vec3(0.,-1.15,0.); fl=1.4; }
  vec3 ww = normalize(ta-ro), uu = normalize(cross(ww,vec3(0,1,0))), vv = cross(uu,ww);
  vec3 rd = normalize(uv.x*uu + uv.y*vv + fl*ww);

  vec2 h = march(ro, rd, 14.);
  // analytic floor
  float tf = (FLOOR_Y - ro.y)/rd.y; bool floorHit = rd.y<0. && tf>0. && (h.y<0. || tf<h.x);
  vec3 col = vec3(0.); float alpha = 0.;
  if (h.y>0. && !floorHit){
    vec3 p = ro+rd*h.x; vec3 n = calcN(p);
    col = localShade(p,n,rd,h.y,true);
    vec3 alb; float rough, metal; material(h.y, alb, rough, metal);
    if (h.y>6.5) { /* emissive */ } else if (metal>0.5 || (h.y>4.5 && h.y<5.5)){
      vec3 r = reflect(rd,n); vec2 h2 = march(p+n*0.01, r, 6.);
      if(h2.y>0.){ vec3 p2=p+n*0.01+r*h2.x; vec3 n2=calcN(p2); vec3 c2=localShade(p2,n2,r,h2.y,false); col = mix(col, c2*0.9, metal*0.55); }
    }
    alpha = 1.;
  } else if (floorHit){
    vec3 p = ro+rd*tf; vec2 xz = p.xz;
    float fade = 1.-smoothstep(1.4,3.4,length(xz*vec2(0.75,1.0)));
    fade *= smoothstep(0.5,0.28,abs(uv.x)) * smoothstep(-0.5,-0.22,uv.y); // never meet the frame edge
    float sh = softShadow(p+vec3(0,0.01,0), keyDir(), 5.);
    float ao = 1.; { float o=0.; for(int i=0;i<4;i++){ float hh=0.18+0.28*float(i); o += max(hh-map(p+vec3(0,hh,0)).x,0.)/hh*0.5; } ao = clamp(1.-o,0.,1.); }
    float shadowA = (1.-sh)*0.55 + (1.-ao)*0.7;
    // floor reflection (very glossy dark floor)
    vec3 r = reflect(rd, vec3(0,1,0)); vec2 h2 = march(p+vec3(0,0.01,0), r, 8.);
    vec3 rc = vec3(0.); float ra = 0.;
    if(h2.y>0.){ vec3 p2=p+vec3(0,0.01,0)+r*h2.x; vec3 n2=calcN(p2); rc = localShade(p2,n2,r,h2.y,false); ra = 1.; }
    float fres = 0.10 + 0.9*pow(1.-clamp(-rd.y,0.,1.),5.);
    float kr = clamp(fres*1.1,0.,1.)*ra*fade;
    float sa = clamp(shadowA,0.,0.85)*fade;
    // premultiplied: black shadow + reflection
    col = rc*kr; alpha = clamp(sa + kr - sa*kr,0.,1.);
  }
  // filmic tone map + gamma on colour, keep premultiplied
  vec3 c = col;
  c = (c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14);
  c = pow(clamp(c,0.,1.), vec3(1./2.2));
  return vec4(c*alpha, alpha);
}

void main(){
  vec2 f = gl_FragCoord.xy + uTileO;
  vec4 acc = vec4(0.);
  int n = uSpp;
  for(int j=0;j<4;j++) for(int i=0;i<4;i++){
    if(i>=n||j>=n) continue;
    vec2 o = (vec2(float(i),float(j))+0.5)/float(n)-0.5;
    acc += render(f+o);
  }
  outColor = acc/float(n*n);
}
`;
