// Procedural studio renderer (GLSL ES 3.00). Original code for APORIA: SDF raymarching with a
// softbox environment, soft shadows, AO, one reflection bounce and a reflective shadow-catcher
// floor. Output is premultiplied RGBA so products sit on any background.
export const FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uRes; uniform vec2 uTileO; uniform int uScene; uniform float uView; uniform int uSpp; uniform int uVar; uniform vec4 uCam;
out vec4 outColor;

const float FLOOR_Y = -1.55;

float sdRoundBox(vec3 p, vec3 b, float r){ vec3 q=abs(p)-b; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r; }
float sdCapsule(vec3 p, vec3 a, vec3 b, float r){ vec3 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return length(pa-ba*h)-r; }
// rounded cylinder, axis Y
float sdRCylY(vec3 p, float r, float h, float rr){ vec2 d=vec2(length(p.xz)-r, abs(p.y)-h); return min(max(d.x,d.y),0.)+length(max(d+rr,0.))-rr; }
float sdTorusY(vec3 p, float R, float t){ vec2 q=vec2(length(p.xz)-R,p.y); return length(q)-t; }
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
float sdEllipsoid(vec3 p, vec3 r){ float k0=length(p/r); float k1=length(p/(r*r)); return k0*(k0-1.0)/k1; }
float smin(float a,float b,float k){ float h=clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,h)-k*h*(1.-h); }

vec2 opU(vec2 a, vec2 b){ return a.x<b.x?a:b; }

// ---------- scene 0: wireless over-ear headphones ----------
vec2 mapHeadphones(vec3 p){
  vec3 q = p; q.x = abs(q.x); float sx = sign(p.x);
  // headband: flattened torus arc, upper half only
  vec3 hb = p - vec3(0.,0.05,0.);
  float band = length(vec2(length(hb.xy)-1.02, hb.z*((uVar==2)?1.0:0.5))) - ((uVar==2)?0.03:((uVar==1)?0.095:0.082));
  band = max(band, -(hb.y+0.37));
  // leather underside pad (top centre only)
  float pad = length(vec2(length(hb.xy)-0.93, hb.z*((uVar==2)?0.42:0.62))) - ((uVar==2)?0.075:0.055);
  pad = max(pad, max(-(hb.y-0.45), abs(hb.x)-((uVar==2)?0.86:0.62)));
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
  r = opU(r, vec2(cup, (uVar==2)?8.:1.));
  r = opU(r, vec2(cap, (uVar==2)?5.:2.));
  r = opU(r, vec2(ring, (uVar==1)?9.:4.));
  if(uVar==2){ float gr=1e3; for(int i=1;i<5;i++) gr=min(gr, sdTorusY(cu-vec3(0.,0.2,0.), 0.085*float(i), 0.011)); r = opU(r, vec2(gr, 2.)); }
  if(uVar==1){
    r = opU(r, vec2(sdCapsule(p, vec3(-1.25,-0.9,0.1), vec3(-1.0,-1.28,0.78), 0.032), 1.));
    r = opU(r, vec2(sdCapsule(p, vec3(-1.0,-1.28,0.78), vec3(-0.93,-1.33,0.92), 0.075), 9.));
  }
  r = opU(r, vec2(cush, 3.));
  r = opU(r, vec2(yoke, 2.));
  return r;
}


// ---------- scene 1: mechanical keyboard (lying on the desk) ----------
vec2 mapKeyboard(vec3 p){
  bool v = (uVar==1);
  vec3 q = p - vec3(0.,-1.41,0.);
  float t = 0.075; q.yz = mat2(cos(t),-sin(t),sin(t),cos(t))*q.yz;
  float cs = sdRoundBox(q, vec3(v?1.52:1.74,0.07,0.62), 0.07);
  vec2 r = vec2(cs, v?10.:2.);
  float plate = sdRoundBox(q-vec3(0.,0.115,0.), vec3(v?1.45:1.66,0.012,0.54), 0.02);
  r = opU(r, vec2(plate, v?2.:1.));
  vec2 pitch = vec2(0.2);
  float nx = v?6.:7.;
  vec2 cell = clamp(floor(q.xz/pitch+0.5), vec2(-nx,-2.), vec2(nx,2.));
  vec2 lp = q.xz - pitch*cell;
  bool omit = (cell.y>1.5 && abs(cell.x)<2.5);
  float key = omit ? 1e3 : sdRoundBox(vec3(lp.x, q.y-0.2, lp.y), vec3(0.066,0.045,0.066), 0.024);
  float kid = v?10.:6.;
  bool mod_ = (abs(cell.x)>nx-0.5 || cell.y>1.5 || cell.y<-1.5);
  if (mod_) kid = v?2.:1.;
  if (cell.x<-nx+0.5 && cell.y<-1.5) kid = v?9.:4.;
  if (v && cell.x>nx-0.5 && cell.y>-0.5 && cell.y<0.5) kid = 9.;
  r = opU(r, vec2(key, kid));
  float sp = sdRoundBox(q-vec3(0.,0.2,0.4), vec3(0.5,0.045,0.066), 0.024);
  r = opU(r, vec2(sp, v?10.:1.));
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
  if(uVar==1){
    vec3 q = p - vec3(0.,-0.60,0.);
    q.yz = rot(-0.2)*q.yz;
    vec2 r = vec2(sdRoundBox(q, vec3(0.50,0.84,0.05), 0.08), 10.);
    r = opU(r, vec2(sdRoundBox(q-vec3(0.,0.0,0.131), vec3(0.34,0.012,0.003), 0.008), 4.));
    for(int i=0;i<4;i++) r = opU(r, vec2(length((q-vec3(-0.21+0.14*float(i),0.28,0.133))*vec3(1.,1.,4.))-0.035, (i<3)?4.:2.));
    r = opU(r, vec2(sdRoundBox(q-vec3(0.,-0.84,0.0), vec3(0.16,0.012,0.05), 0.012), 5.));
    return r;
  }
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
  bool pc = (uVar==1);
  float L = pc?0.22:0.72;
  vec3 q = p - vec3(0.,-0.92,0.);
  vec3 l = vec3(q.x, q.z, q.y);
  vec2 r = vec2(sdRCylY(l, 0.60, L, 0.08), pc?2.:1.);
  float rib = 0.012*sin(l.y*46.);
  r = opU(r, vec2(sdRCylY(l-vec3(0.,L*0.2,0.), 0.625, L*0.42+(pc?0.06:0.), 0.05)-rib, pc?1.:3.));
  r = opU(r, vec2(sdRCylY(l-vec3(0.,-L+0.06,0.), 0.56, 0.06, 0.03), 2.));
  r = opU(r, vec2(sdTorusY(l-vec3(0.,L+0.025,0.), 0.50, 0.018), 4.));
  r = opU(r, vec2(sdRCylY(l-vec3(0.,L-0.02,0.), 0.46, 0.02, 0.015), 5.));
  r = opU(r, vec2(sdRCylY(l-vec3(0.,-L*0.25,0.), 0.615, 0.035, 0.02), 2.));
  return r;
}
// ---------- scene 8: GaN charger ----------
vec2 mapCharger(vec3 p){
  vec3 q = p - vec3(0.,-1.0,0.);
  vec2 r = vec2(sdRoundBox(q, vec3(0.46,0.38,0.26), 0.14), (uVar==1)?1.:6.);
  if(uVar==1){
    r = opU(r, vec2(sdRoundBox(q-vec3(-0.19,0.52,0.0), vec3(0.1,0.01,0.04), 0.022), 5.));
    r = opU(r, vec2(sdRoundBox(q-vec3(0.19,0.52,0.0), vec3(0.1,0.01,0.04), 0.022), 5.));
    r = opU(r, vec2(sdRoundBox(q-vec3(0.0,0.40,0.395), vec3(0.2,0.012,0.012), 0.01), 4.));
    r = opU(r, vec2(sdRoundBox(vec3(abs(q.x)-0.17,q.y+0.12,q.z+0.56), vec3(0.013,0.1,0.075), 0.008), 2.));
  } else {
    r = opU(r, vec2(sdRoundBox(q-vec3(0.0,0.12,0.40), vec3(0.17,0.04,0.01), 0.032), 5.));
  }
  return r;
}

// ---------- 9: bookshelf speaker (walnut cabinet) ----------
vec2 mapBookshelf(vec3 p){
  vec3 q = p - vec3(0.,-0.52,0.);
  vec2 r = vec2(sdRoundBox(q, vec3(0.58,0.93,0.44), 0.07), 8.);
  vec3 w = vec3(q.x, q.z-0.51, q.y+0.32);
  r = opU(r, vec2(sdRCylY(w, 0.40, 0.012, 0.01), 2.));
  r = opU(r, vec2(sdRCylY(w-vec3(0.,-0.012,0.), 0.31, 0.02, 0.01), 3.));
  r = opU(r, vec2(length(w*vec3(1.,2.6,1.))-0.1, 1.));
  vec3 t = vec3(q.x, q.z-0.51, q.y-0.55);
  r = opU(r, vec2(sdRCylY(t, 0.17, 0.012, 0.01), 2.));
  r = opU(r, vec2(length(t*vec3(1.,2.2,1.))-0.115, 5.));
  r = opU(r, vec2(sdRoundBox(q-vec3(0.,-0.78,0.44), vec3(0.22,0.028,0.02), 0.02), 5.));
  return r;
}
// ---------- 10: true wireless earbuds + case ----------
vec2 mapEarbuds(vec3 p){
  vec3 q = p - vec3(0.,-1.06,-0.25);
  vec2 r = vec2(sdRoundBox(q, vec3(0.50,0.22,0.34), 0.27), 10.);
  r = opU(r, vec2(sdRCylY(vec3(q.x, q.z-0.605, q.y-0.0), 0.034, 0.01, 0.006), 4.));
  for(int i=0;i<2;i++){
    float s = (i==0)?-1.:1.;
    vec3 e = p - vec3(s*0.55,-1.30,1.05);
    e.xz = rot(s*0.55)*e.xz;
    float body = sdEllipsoid(e, vec3(0.15,0.125,0.17));
    float stem = sdCapsule(e, vec3(0.,-0.04,-0.03), vec3(0.0,-0.31,0.03), 0.048);
    r = opU(r, vec2(smin(body, stem, 0.05), 10.));
    r = opU(r, vec2(sdEllipsoid(e-vec3(0.,0.02,0.19), vec3(0.085,0.085,0.075)), 1.));
    r = opU(r, vec2(length(e-vec3(0.0,0.03,-0.17))-0.02, 4.));
  }
  return r;
}
// ---------- 11: USB podcast microphone on yoke ----------
vec2 mapMic(vec3 p){
  vec2 r = vec2(sdRCylY(p-vec3(0.,-1.505,0.), 0.58, 0.045, 0.03), 1.);
  r = opU(r, vec2(sdCapsule(p, vec3(0.,-1.49,0.), vec3(0.,-0.95,0.), 0.055), 2.));
  r = opU(r, vec2(sdCapsule(p, vec3(-0.37,-0.95,0.), vec3(0.37,-0.95,0.), 0.045), 2.));
  vec3 a = vec3(abs(p.x), p.y, p.z);
  r = opU(r, vec2(sdCapsule(a, vec3(0.37,-0.95,0.), vec3(0.37,-0.12,0.), 0.04), 2.));
  r = opU(r, vec2(sdCapsule(a, vec3(0.27,-0.12,0.), vec3(0.43,-0.12,0.), 0.07), 2.));
  float body = sdCapsule(p, vec3(0.,-0.5,0.), vec3(0.,0.5,0.), 0.27);
  body -= 0.007*sin(p.y*74.)*smoothstep(0.78,0.45,abs(p.y));
  r = opU(r, vec2(body, 3.));
  r = opU(r, vec2(sdTorusY(p-vec3(0.,0.5,0.), 0.275, 0.014), 2.));
  r = opU(r, vec2(sdTorusY(p-vec3(0.,-0.5,0.), 0.275, 0.014), 2.));
  r = opU(r, vec2(sdTorusY(p-vec3(0.,-0.66,0.), 0.2, 0.012), 4.));
  return r;
}
// ---------- 12: ergonomic wireless mouse ----------
vec2 mapMouse2(vec3 p){
  vec3 q = p - vec3(0.,-1.40,0.);
  q.xy = rot(0.12)*q.xy;
  float body = sdEllipsoid(q, vec3(0.44,0.30,0.74));
  body = smin(body, sdEllipsoid(q-vec3(-0.40,-0.03,0.10), vec3(0.17,0.13,0.30)), 0.12);
  body = max(body, -(q.y+0.17));
  body = max(body, -(sdRoundBox(q-vec3(0.0,0.22,0.52), vec3(0.004,0.15,0.30), 0.0)-0.004));
  vec2 r = vec2(body, 1.);
  r = opU(r, vec2(sdRCylY(vec3(q.y-0.26, q.x, q.z-0.36), 0.075, 0.03, 0.02), 4.));
  r = opU(r, vec2(sdRoundBox(q-vec3(0.28,0.12,-0.08), vec3(0.025,0.03,0.2), 0.02), 2.));
  return r;
}
// ---------- 13: articulating desk lamp ----------
vec2 mapLamp(vec3 p){
  vec3 j0 = vec3(-0.1,-1.50,0.), j1 = vec3(0.40,-0.30,0.), j2 = vec3(-0.50,0.50,0.1);
  vec2 r = vec2(sdRCylY(p-vec3(-0.1,-1.52,0.), 0.58, 0.03, 0.025), 1.);
  r = opU(r, vec2(sdCapsule(p, j0, j1, 0.045), 2.));
  r = opU(r, vec2(length(p-j1)-0.1, 4.));
  r = opU(r, vec2(sdCapsule(p, j1, j2, 0.04), 2.));
  r = opU(r, vec2(length(p-j2)-0.08, 2.));
  vec3 h = p - (j2 + vec3(-0.10,-0.10,0.0));
  h.xy = rot(-0.75)*h.xy;
  r = opU(r, vec2(sdRCylY(h, 0.30, 0.16, 0.08), 1.));
  r = opU(r, vec2(sdRCylY(h-vec3(0.,-0.155,0.), 0.235, 0.01, 0.006), 12.));
  return r;
}
// ---------- 14: monitor light bar ----------
vec2 mapBar(vec3 p){
  vec3 q = p - vec3(0.,-1.44,0.);
  vec2 r = vec2(sdRoundBox(q, vec3(1.0,0.045,0.07), 0.065), 1.);
  r = opU(r, vec2(sdRoundBox(q-vec3(0.,0.0,0.128), vec3(0.95,0.012,0.004), 0.01), 12.));
  r = opU(r, vec2(sdRoundBox(q-vec3(0.,0.17,-0.16), vec3(0.2,0.03,0.22), 0.03), 2.));
  r = opU(r, vec2(sdRCylY(vec3(q.y-0.22, q.x, q.z+0.42), 0.12, 0.15, 0.04), 1.));
  r = opU(r, vec2(sdRCylY(vec3(q.y-0.22, q.x-0.18, q.z+0.42), 0.04, 0.17, 0.01), 4.));
  return r;
}
// ---------- 15: retro portrait handheld ----------
vec2 mapRetro(vec3 p){
  vec3 q = p - vec3(0.,-0.5,0.15);
  q.yz = rot(-0.2)*q.yz;
  vec2 r = vec2(sdRoundBox(q, vec3(0.50,0.86,0.09), 0.11), 10.);
  r = opU(r, vec2(sdRoundBox(q-vec3(0.,0.40,0.2), vec3(0.40,0.30,0.006), 0.05), 1.));
  r = opU(r, vec2(sdRoundBox(q-vec3(0.,0.40,0.212), vec3(0.30,0.22,0.004), 0.02), 7.));
  vec3 d = q-vec3(-0.30,-0.36,0.2);
  r = opU(r, vec2(min(sdRoundBox(d, vec3(0.16,0.045,0.03), 0.02), sdRoundBox(d, vec3(0.045,0.16,0.03), 0.02)), 1.));
  vec3 b = q-vec3(0.30,-0.33,0.2);
  r = opU(r, vec2(sdRCylY(vec3(b.x-0.1,b.z,b.y+0.1), 0.075, 0.03, 0.02), 9.));
  r = opU(r, vec2(sdRCylY(vec3(b.x+0.1,b.z,b.y-0.1), 0.075, 0.03, 0.02), 9.));
  r = opU(r, vec2(sdRoundBox(q-vec3(-0.10,-0.72,0.2), vec3(0.07,0.018,0.012), 0.01), 1.));
  r = opU(r, vec2(sdRoundBox(q-vec3(0.10,-0.72,0.2), vec3(0.07,0.018,0.012), 0.01), 1.));
  for(int i=0;i<4;i++) r = opU(r, vec2(sdRoundBox(vec3(q.x-0.32, q.y+0.62-0.075*float(i), q.z-0.2), vec3(0.13,0.011,0.012), 0.008), 1.));
  return r;
}
// ---------- 16: wireless game controller ----------
vec2 mapPad(vec3 p){
  vec3 q = p - vec3(0.,-1.33,0.);
  float body = sdRoundBox(q, vec3(0.46,0.07,0.24), 0.13);
  vec3 g = vec3(abs(q.x), q.y*1.5, q.z);
  body = smin(body, sdCapsule(g, vec3(0.50,0.,-0.05), vec3(0.84,0.,0.52), 0.21)*0.7, 0.18);
  body = smin(body, sdRoundBox(vec3(abs(q.x)-0.42,q.y-0.02,q.z+0.30), vec3(0.12,0.03,0.04), 0.03), 0.08);
  vec2 r = vec2(body, 1.);
  vec3 ls = q-vec3(-0.40,0.20,-0.06);
  r = opU(r, vec2(sdRCylY(ls, 0.125, 0.025, 0.012), 5.));
  r = opU(r, vec2(sdRCylY(ls-vec3(0.,0.06,0.), 0.085, 0.04, 0.03), 2.));
  vec3 rs = q-vec3(0.17,0.20,0.2);
  r = opU(r, vec2(sdRCylY(rs, 0.125, 0.025, 0.012), 5.));
  r = opU(r, vec2(sdRCylY(rs-vec3(0.,0.06,0.), 0.085, 0.04, 0.03), 2.));
  vec3 dp = q-vec3(-0.19,0.21,0.2);
  r = opU(r, vec2(min(sdRoundBox(dp, vec3(0.1,0.018,0.034), 0.014), sdRoundBox(dp, vec3(0.034,0.018,0.1), 0.014)), 10.));
  vec3 fb = q-vec3(0.42,0.21,-0.06);
  r = opU(r, vec2(sdRCylY(fb-vec3(0.,0.,-0.1), 0.046, 0.02, 0.012), 4.));
  r = opU(r, vec2(sdRCylY(fb-vec3(0.,0.,0.1), 0.046, 0.02, 0.012), 9.));
  r = opU(r, vec2(sdRCylY(fb-vec3(-0.1,0.,0.), 0.046, 0.02, 0.012), 10.));
  r = opU(r, vec2(sdRCylY(fb-vec3(0.1,0.,0.), 0.046, 0.02, 0.012), 2.));
  r = opU(r, vec2(sdRCylY(q-vec3(0.,0.21,-0.02), 0.04, 0.01, 0.006), 4.));
  return r;
}
// ---------- 17: arcade fight pad ----------
vec2 mapFight(vec3 p){
  vec3 q = p - vec3(0.,-1.40,0.);
  vec2 r = vec2(sdRoundBox(q, vec3(1.1,0.06,0.58), 0.09), 1.);
  r = opU(r, vec2(sdRoundBox(q-vec3(0.,0.14,0.), vec3(1.0,0.01,0.48), 0.03), 2.));
  vec3 j = q-vec3(-0.68,0.16,0.05);
  r = opU(r, vec2(sdRCylY(j, 0.2, 0.02, 0.01), 1.));
  r = opU(r, vec2(sdCapsule(j, vec3(0.,0.,0.), vec3(0.05,0.42,0.), 0.032), 2.));
  r = opU(r, vec2(length(j-vec3(0.06,0.54,0.))-0.15, 9.));
  for(int i=0;i<8;i++){
    float col = mod(float(i),4.), row = floor(float(i)/4.);
    vec3 pos = vec3(0.02+col*0.27+row*0.07, 0.17, -0.12+row*0.28);
    float id = col<0.5?4.:(col<1.5?9.:(col<2.5?10.:2.));
    r = opU(r, vec2(sdRCylY(q-pos, 0.088, 0.024, 0.018), id));
  }
  r = opU(r, vec2(sdRoundBox(q-vec3(-0.18,0.16,0.42), vec3(0.06,0.012,0.022), 0.012), 10.));
  r = opU(r, vec2(sdRoundBox(q-vec3(0.0,0.16,0.42), vec3(0.06,0.012,0.022), 0.012), 10.));
  return r;
}
// ---------- 18: compact mirrorless camera with kit lens ----------
vec2 mapMirrorless(vec3 p){
  vec3 q = p - vec3(0.,-0.93,0.);
  float body = sdRoundBox(q, vec3(0.85,0.40,0.26), 0.13);
  body = smin(body, sdRoundBox(q-vec3(0.76,-0.02,0.2), vec3(0.14,0.42,0.2), 0.1), 0.08);
  body = smin(body, sdRoundBox(q-vec3(-0.12,0.56,-0.1), vec3(0.2,0.12,0.18), 0.08), 0.06);
  vec2 r = vec2(body, q.y>0.40?2.:1.);
  r = opU(r, vec2(sdRCylY(q-vec3(0.5,0.62,0.0), 0.14, 0.05, 0.02), 2.));
  r = opU(r, vec2(sdRCylY(q-vec3(0.76,0.6,0.2), 0.07, 0.04, 0.02), 4.));
  vec3 l = vec3(q.x+0.02, q.z, q.y);
  r = opU(r, vec2(sdRCylY(l-vec3(0.,0.33,0.), 0.5, 0.05, 0.02), 2.));
  r = opU(r, vec2(sdRCylY(l-vec3(0.,0.62,0.), 0.44, 0.27, 0.06), 1.));
  r = opU(r, vec2(sdRCylY(l-vec3(0.,0.7,0.), 0.46, 0.13, 0.04)-0.008*sin(l.y*64.), 3.));
  r = opU(r, vec2(sdRCylY(l-vec3(0.,0.88,0.), 0.31, 0.03, 0.02), 5.));
  r = opU(r, vec2(sdTorusY(l-vec3(0.,0.905,0.), 0.38, 0.011), 4.));
  return r;
}
// ---------- 19: pocket action camera on a mount ----------
vec2 mapAction(vec3 p){
  vec3 q = p - vec3(0.,-0.86,0.);
  vec2 r = vec2(sdRoundBox(q, vec3(0.40,0.28,0.18), 0.14), 1.);
  vec3 l = vec3(q.x+0.06, q.z-0.30, q.y-0.02);
  r = opU(r, vec2(sdRCylY(l, 0.27, 0.05, 0.02), 2.));
  r = opU(r, vec2(sdRCylY(l-vec3(0.,0.05,0.), 0.19, 0.02, 0.015), 5.));
  r = opU(r, vec2(sdTorusY(l-vec3(0.,0.075,0.), 0.225, 0.01), 4.));
  r = opU(r, vec2(sdRoundBox(q-vec3(0.3,0.2,0.325), vec3(0.075,0.06,0.003), 0.015), 7.));
  r = opU(r, vec2(sdRoundBox(vec3(abs(q.x)-0.1,q.y+0.5,q.z), vec3(0.03,0.09,0.11), 0.015), 9.));
  r = opU(r, vec2(sdRoundBox(q-vec3(0.,-0.67,0.), vec3(0.3,0.015,0.2), 0.02), 9.));
  return r;
}
// ---------- 20: smart fitness band ----------
vec2 mapBand(vec3 p){
  vec3 q = p - vec3(0.,-0.84,0.);
  vec2 e = vec2(q.x, q.y*1.28);
  float ring = length(vec2(length(e)-0.84, q.z*0.45)) - 0.085;
  vec2 r = vec2(ring, 9.);
  r = opU(r, vec2(sdRoundBox(q-vec3(0.,0.66,0.), vec3(0.2,0.05,0.34), 0.06), 2.));
  r = opU(r, vec2(sdRoundBox(q-vec3(0.,0.722,0.), vec3(0.15,0.006,0.28), 0.03), 7.));
  return r;
}
// ---------- 21: magnetic wireless charger puck ----------
vec2 mapPuck(vec3 p){
  vec3 q = p - vec3(0.,-1.5,0.);
  vec2 r = vec2(sdRCylY(q, 0.62, 0.045, 0.04), 10.);
  r = opU(r, vec2(sdTorusY(q-vec3(0.,0.046,0.), 0.34, 0.012), 2.));
  r = opU(r, vec2(sdRCylY(q-vec3(0.,0.044,0.), 0.06, 0.008, 0.004), 4.));
  vec3 a = vec3(0.62,0.,0.), b = vec3(1.0,0.,0.3), c = vec3(1.2,0.,0.8), d = vec3(0.95,0.,1.3), e = vec3(0.5,0.,1.5);
  float cab = min(min(sdCapsule(q,a,b,0.04), sdCapsule(q,b,c,0.04)), min(sdCapsule(q,c,d,0.04), sdCapsule(q,d,e,0.04)));
  r = opU(r, vec2(cab, 10.));
  r = opU(r, vec2(sdRoundBox(q-vec3(0.5,0.0,1.55), vec3(0.07,0.04,0.1), 0.03), 2.));
  return r;
}

vec2 map(vec3 p){
  if(uScene==9) return mapBookshelf(p);
  if(uScene==10) return mapEarbuds(p);
  if(uScene==11) return mapMic(p);
  if(uScene==12) return mapMouse2(p);
  if(uScene==13) return mapLamp(p);
  if(uScene==14) return mapBar(p);
  if(uScene==15) return mapRetro(p);
  if(uScene==16) return mapPad(p);
  if(uScene==17) return mapFight(p);
  if(uScene==18) return mapMirrorless(p);
  if(uScene==19) return mapAction(p);
  if(uScene==20) return mapBand(p);
  if(uScene==21) return mapPuck(p);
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
  else if(id<6.5){ alb=vec3(0.92,0.9,0.85); rough=0.45; metal=0.; }              // off-white keycaps
  else if(id<8.5){ alb=vec3(0.30,0.15,0.07); rough=0.38; metal=0.; }             // walnut (grain in shader)
  else if(id<9.5){ alb=vec3(0.90,0.42,0.30); rough=0.40; metal=0.; }             // signal coral
  else { alb=vec3(0.80,0.78,0.72); rough=0.36; metal=0.; }                        // ivory satin
}

vec3 keyDir(){ return normalize(vec3(-0.75,0.65,0.85)); }

vec3 localShade(vec3 p, vec3 n, vec3 rd, float id, bool full){
  if(id>11.5) return vec3(1.0,0.93,0.75)*2.2;
  if(id>6.5 && id<7.5){ float m=smoothstep(-0.5,0.5,p.x+p.z*0.3); return mix(vec3(0.75,0.85,0.08), vec3(0.85,0.28,0.18), m)*0.95; }
  vec3 alb; float rough, metal; material(id, alb, rough, metal);
  if(id>7.5 && id<8.5) alb *= 0.88+0.16*sin(p.y*60.+sin(p.x*9.+p.z*6.)*1.2);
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
  if(uScene==10){ ro=vec3(3.6*sin(a),1.9,3.6*cos(a)); ta=vec3(0.,-1.2,0.55); fl=1.45; }
  if(uScene==12){ ro=vec3(3.0*sin(a),1.6,3.0*cos(a)); ta=vec3(0.,-1.3,0.); fl=1.5; }
  if(uScene==14){ ro=vec3(3.6*sin(a),1.3,3.6*cos(a)); ta=vec3(0.,-1.3,0.); fl=1.5; }
  if(uScene==16){ ro=vec3(3.3*sin(a),2.0,3.3*cos(a)); ta=vec3(0.,-1.3,0.); fl=1.45; }
  if(uScene==17){ ro=vec3(4.3*sin(a),2.3,4.3*cos(a)); ta=vec3(0.,-1.3,0.); fl=1.5; }
  if(uScene==21){ ro=vec3(4.0*sin(a),2.2,4.0*cos(a)); ta=vec3(0.,-1.4,0.4); fl=1.5; }
  if(uCam.x>0.){ ro=vec3(uCam.x*sin(a),uCam.y,uCam.x*cos(a)); ta=vec3(0.,uCam.z,0.); fl=uCam.w; }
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
    if (h.y>6.5 && (h.y<7.5 || h.y>11.5)) { /* emissive */ } else if (metal>0.5 || (h.y>4.5 && h.y<5.5)){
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
