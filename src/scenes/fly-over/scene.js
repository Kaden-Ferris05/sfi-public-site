// scene.js — the homepage's moving fly-over: a lap of the border, the roads and the flights, drawn with three.js over NASA's
// pictures of the land. It is loaded by src/scenes/pages/home.js once the page is ready, on computers only, and runs behind
// the still picture until it can take the still's place.
//
// It is the mock-up's fly-over, version 13 (`sfi-prototype-public/public/flyover/` at `25f864a`), whose own notes are kept
// below ("v5", "v12": its versions) so that a later version can be carried across. Production changes:
//   - everything comes from this site (public/fly-over/, made by tools/fly-over.mjs), not from NASA, Amazon and jsDelivr;
//   - the land is fetched as the film needs it, not a whole lap at the start;
//   - the heights are worked out beforehand, so the browser no longer reads height pictures;
//   - its controls, checking tools and other looks are gone; it measures its own box, not the window;
//   - it builds itself in short steps, draws at most 60 times a second, and hands back to the still if it cannot run well.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROADS as ROAD_LL } from './roads.js';
import { AIR_ROADS } from './roads-air.js';              // v11: the roads from the hubs to Syracuse's and Ottawa's airports (the same way)
import { AIRPORTS2, AIR_ROADS2 } from './roads-air2.js';
import { VEINS } from './veins.js';
import { inCanada, borderKm } from './border.js';          // v13: the US-Canada border, drawn by hand, to keep every line on its own side
import logoFile from '../../assets/images/brand/sfi-logo-dark.png?url';

// Change the folder's name (here, in tools/fly-over.mjs and in public/_headers) whenever the files in it change: browsers
// keep them for a year.
const FILES = '/fly-over/1/';

async function get(name) {
  for (let left = 2; ; left--) try {
    const r = await fetch(FILES + name, { priority: 'low' });
    if (!r.ok) throw Object.assign(new Error(`${name}: ${r.status}`), { final: r.status === 404 });
    return await r.blob();
  } catch (e) { if (e.final || !left) throw e; await new Promise(wait => setTimeout(wait, 600)); }
}

// A tile's file: how long its heights are (4 bytes), its heights, its picture. The heights are whole metres, each less the one its
// neighbours lead one to expect, low bytes first and then high bytes, and zipped (tools/fly-over.mjs packs them).
const GRID = 51;
async function unpack(file) {
  const n = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0, true);
  const zipped = file.slice(4, 4 + n).stream().pipeThrough(new DecompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(zipped).arrayBuffer()), N = GRID * GRID, heights = new Uint16Array(N);
  for (let i = 0; i < N; i++) {
    const z = bytes[i] | bytes[N + i] << 8, x = i % GRID, up = i >= GRID;
    heights[i] = (x ? heights[i - 1] : 0) + (up ? heights[i - GRID] : 0) - (x && up ? heights[i - GRID - 1] : 0) + (z >> 1 ^ -(z & 1));
  }
  return { heights, picture: file.slice(4 + n, file.size, 'image/avif') };
}

// hero: the homepage's .fly. canvas and context: already made there, and already behind the still. Resolves, once it is playing, with its
// controls; rejects if it cannot.
export async function flyOver(hero, canvas, context) {

// What everything below needs first: the heights of every route, label and building, which tiles there are, and each city's lights at night
const CITY = 128;
const [data, cityLights] = await Promise.all([
  get('data.json').then(file => file.text()).then(JSON.parse),
  get('cities.webp').then(file => createImageBitmap(file)).then(bm => {
    const g = new OffscreenCanvas(bm.width, bm.height).getContext('2d'); g.drawImage(bm, 0, 0);
    const px = g.getImageData(0, 0, bm.width, bm.height).data; bm.close();
    return Uint8Array.from({ length: px.length / 4 }, (_, i) => px[i * 4]);
  }),
]);

// It does its building a little at a time, so the page stays quick to answer
let since = performance.now();
const rest = async () => { if (performance.now() - since < 12) return; await new Promise(next => setTimeout(next)); since = performance.now(); };

let viewW = hero.clientWidth, viewH = hero.clientHeight, over = false;
const labelBox = Object.assign(document.createElement('div'), { className: 'fly-labels' });
const customs = labelBox.appendChild(Object.assign(document.createElement('div'), { className: 'customs', textContent: '✓ Customs cleared' }));
hero.append(labelBox);
function giveUp(why) {                             // back to the still
  if (over) return;
  over = true; cancelAnimationFrame(turn); hero.classList.remove('playing'); sized.disconnect(); renderer.dispose(); canvas.remove(); labelBox.remove();
  console.info('The fly-over stays a still picture: ' + why + '.');
}

// ---------- basics ----------
const R = 6371, PI = Math.PI, D2R = PI / 180;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
const smoother = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * u * (u * (u * 6 - 15) + 10); };
const mod = (x, m) => ((x % m) + m) % m;
const V3 = () => new THREE.Vector3();

// lat/lon -> scene position (km). Y is the polar axis.
function ll(lat, lon, alt = 0, out = V3()) {
  const r = R + alt, phi = (lon + 180) * D2R, th = (90 - lat) * D2R;
  return out.set(-r * Math.cos(phi) * Math.sin(th), r * Math.cos(th), r * Math.sin(phi) * Math.sin(th));
}
function toLatLon(p) {
  const r = p.length(), lat = Math.asin(clamp(p.y / r, -1, 1)) / D2R;
  let lon = Math.atan2(p.z, -p.x) / D2R; lon = ((lon + 360) % 360) - 180;
  return [lat, lon];
}
// the local up, north and east at a point
const YAX = new THREE.Vector3(0, 1, 0);
function frameAt(p, up, north, east) { up.copy(p).normalize(); north.copy(YAX).addScaledVector(up, -up.y).normalize(); east.crossVectors(north, up); }

const EX = 10;            // vertical exaggeration of the terrain
let QUALITY = 1.3;         // screen pixels per imagery pixel before a tile splits; lower = sharper, more downloads
let REACH = 0.5;       // how much detail far, slanting ground keeps (v3: 0.2); higher = sharper further out, more downloads
let RELIEF = 8;       // the most screen pixels between two relief points on ground seen side-on; lower = finer far relief, more downloads
const SPEED = 1;       // playback rate
const OPEN_HOLD = 16;
const LOOP = 130 + OPEN_HOLD;                     // seconds for one circuit (v4: 100; v5 adds Canada: 130; v12: 146)
const REVEAL = 1;     // how fast a route draws itself in: 1 = its front runs 1.25x (trucks) or 1.6x (planes) the speed of its first vehicle
const OFFX = 0.11;                               // the view is centred this far right of the middle, clear of the headline
const VSIZE = 1;        // the trucks' and planes' size on screen (v6: 34 px trucks, 60 px planes at 1)
const PACE = 0.5;
const nPer = i => i % 2 ? 1 : 2;    // how many set off each way on the i-th road or flight, each lap: v6 three; at half pace one or two in turn (1.5 on average, so as many on the move across the map; on screen the planes show a third more often)
const DAY = LOOP, SUN_LAT = 20, NOON = 7;
const BRIDGE_LON = -75.47;

const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true });
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); giveUp('the graphics card was reset'); });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setClearColor(0x04060D); renderer.autoClear = false;
const scene = new THREE.Scene(), overlay = new THREE.Scene();     // the earth and sky; then routes and vehicles drawn over it
const camera = new THREE.PerspectiveCamera(45, 1, 1, 100000);

// ---------- looks (the sun) and backdrops (what is beyond the horizon) ----------
// v8: everything follows from where the sun is. Cycle moves it round the earth; Day, Dusk and Night hold it where versions 3-7
// put it (the point on the earth it stands over). The ground is lit point by point by how high the sun is there — white and
// strong when high, warm when low, the night lights coming on as it goes down — so the line between day and night crosses the
// land as the sun moves. The haze, the stars and the light on the vehicles follow the sun's height at the centre of the view.
// by the sun's height at the centre of the view, in degrees: night, twilight, sunset or sunrise, golden hour, day. The evening
// and the morning differ a little: the evening's haze warmer, the morning's rosier.
const SUN_KEYS = [-14, -6, 0, 8, 24];
const SUN_TAB = {
  haze:   [[.07, .16, .36], [.26, .22, .44], [.82, .45, .36], [.80, .60, .46], [.62, .76, .95]],
  hazeAM: [[.07, .16, .36], [.30, .26, .50], [.84, .55, .56], [.86, .70, .62], [.62, .76, .95]],
  fog:    [[.006, .011, .03], [.045, .04, .085], [.20, .115, .15], [.30, .25, .27], [.33, .50, .78]],
  fogAM:  [[.006, .011, .03], [.05, .05, .10], [.22, .15, .20], [.32, .30, .34], [.33, .50, .78]],
  key: [0, 0, 1.4, 2.0, 2.4], fill: [.5, .58, .9, 1.0, 1.15], stars: [1, .95, .85, .7, .55],
};
function sunKey(e, arr) {                           // the value at sun height e, eased between the keys
  const K = SUN_KEYS; if (e <= K[0]) return [arr[0], arr[0], 0]; if (e >= K[K.length - 1]) return [arr[K.length - 1], arr[K.length - 1], 0];
  let i = 0; while (e > K[i + 1]) i++; return [arr[i], arr[i + 1], smooth(K[i], K[i + 1], e)];
}
const keyNum = (e, arr) => { const [a, b, k] = sunKey(e, arr); return a + (b - a) * k; };
const keyCol = (e, arr, out) => { const [a, b, k] = sunKey(e, arr); return out.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k); };
// the sun's light where it stands s (the sine of its height) above the horizon: warm when low, white when high, and as bright on
// level ground at noon as versions 3-7's Day was with its sun at 21° (the same formula is in the ground's shader)
function sunColor(s, out) { const k = smooth(.04, .42, s), I = Math.min(2.35, 1.05 * (1 - Math.exp(-s / .25)) / (Math.abs(s) < 1e-4 ? 1e-4 : s)); return out.set(1, .587 + .37 * k, .348 + .543 * k).multiplyScalar(I); }
function sunAt(tau, out = V3()) { return ll(SUN_LAT, BRIDGE_LON - 360 * (tau - NOON) / DAY, 0, out).normalize(); }   // the sun moves west
const SKY = { fog: .30, stars: 1, glare: 1, up: 4 };    // the curve of the earth, a thin atmosphere, stars, the sun's glare and a lens flare; up: the view tips up this much at cruising height
const U = {
  sunDir: { value: sunAt(0) }, sunCol: { value: new THREE.Vector3(2.3, 2.2, 2.05) },
  haze: { value: new THREE.Vector3(.62, .76, .95) }, fogCol: { value: new THREE.Vector3(.33, .50, .78) }, lightsGain: { value: 1.2 },
  fogAmt: { value: SKY.fog }, hzDist: { value: 1000 }, skyHaze: { value: 0 }, starGain: { value: SKY.stars * .55 },
  glareGain: { value: SKY.glare }, auroraGain: { value: 0 }, time: { value: 0 },
  gDay: { value: null }, gNight: { value: null }, rDay: { value: null }, rNight: { value: null },
  rBox: { value: new THREE.Vector4(24, -128, 36, 76) },   // the regional images: lat min, lon min, lat span, lon span (v5: north to 60 N, for Canada)
};
const keyLight = new THREE.DirectionalLight(0xffffff, 2.4), fillLight = new THREE.HemisphereLight(0xe6efff, 0x4a5261, 1.15);
overlay.add(keyLight, fillLight);
const tmpV = V3(), tmpC = V3();
function moveSun(k) { U.sunDir.value.lerp(sunAt(t, tmpV), k).normalize(); }    // one day a lap
// what the sun means at the centre of the view, set every frame once the camera is placed: the haze, the stars, the light on the
// vehicles and whether their headlights are on. The sun in the sky and its glare are coloured as seen from the camera itself,
// which is high enough to see the sun for a few seconds after it has set on the ground below (and before it rises there).
const sunCam = { e: 0, pm: 0, dark: 0, lit: 1, time: 12, eSky: 0 };
const kCol = V3();
function applySun() {
  const sd = U.sunDir.value, s = clamp(vUp.dot(sd), -1, 1), e = Math.asin(s) / D2R, pm = smooth(-.15, .15, -vEa.dot(sd));   // the sun in the west: evening
  const cr = camera.position.length(), eSky = Math.asin(clamp(camera.position.dot(sd) / cr, -1, 1)) + Math.acos(clamp(R / cr, -1, 1)), ss = Math.sin(eSky);   // above the camera's own horizon
  sunColor(Math.max(ss, .02), U.sunCol.value).multiplyScalar(smooth(-.02, .03, ss));
  sunColor(s, kCol); const mk = Math.max(kCol.x, kCol.y, kCol.z, .001); keyLight.color.setRGB(kCol.x / mk, kCol.y / mk, kCol.z / mk);
  U.haze.value.copy(keyCol(e, SUN_TAB.hazeAM, tmpC)).lerp(keyCol(e, SUN_TAB.haze, tmpV), pm);
  U.fogCol.value.copy(keyCol(e, SUN_TAB.fogAM, tmpC)).lerp(keyCol(e, SUN_TAB.fog, tmpV), pm);
  U.starGain.value = SKY.stars * keyNum(e, SUN_TAB.stars);
  keyLight.intensity = keyNum(e, SUN_TAB.key); fillLight.intensity = keyNum(e, SUN_TAB.fill);
  shadows.material.opacity = .5 * smooth(0, 10, e);                                     // no sun, no shadow
  const [, sLon] = toLatLon(sd);
  Object.assign(sunCam, { e, pm, dark: 1 - smooth(2, 12, e), lit: smooth(-2, 12, e), time: mod(12 + (tLL[1] - sLon) / 15, 24), eSky: eSky / D2R });
}

// ---------- base pictures (NASA's Blue Marble and Black Marble): whole-earth and US-wide, for the ocean, the far side and the night lights ----------
const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());
// A picture of ours as a texture. Nothing is decoded on the page's own thread.
const bitmap = async (url, flip = true) => createImageBitmap(await get(url), flip ? { imageOrientation: 'flipY' } : {});
const tex = async url => {
  const tx = new THREE.Texture(await bitmap(url)); tx.flipY = false; tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = ANISO; tx.needsUpdate = true;
  return tx;
};

const LATLON = /* glsl */`float rr = length(vW); vLL = vec2(mod(degrees(atan(vW.z, -vW.x)) + 360.0, 360.0) - 180.0, degrees(asin(clamp(vW.y / rr, -1.0, 1.0))));`;
const VERT_GLOBE = /* glsl */`varying vec2 vLL; varying vec3 vW; varying vec3 vN;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); ${LATLON} gl_Position = projectionMatrix * viewMatrix * w; }`;
// a tile can stand anywhere between its parent's shape and picture (morph 0) and its own (morph 1), so a change of detail is a blend, not a swap
const VERT_TILE = /* glsl */`attribute vec3 positionP; attribute vec3 normalP; attribute vec2 uvP; uniform float morph;
varying vec2 vUv; varying vec2 vUvP; varying vec2 vLL; varying vec3 vW; varying vec3 vN;
void main(){ vec3 p = mix(positionP, position, morph); vN = normalize(mix(normalP, normal, morph)); vUv = uv; vUvP = uvP;
  vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; ${LATLON} gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`;
const FRAG = /* glsl */`
uniform sampler2D gDay, gNight, rDay, rNight; uniform vec4 rBox;
uniform vec3 sunDir, haze, fogCol; uniform float lightsGain, fogAmt, hzDist;
#ifdef TILE
uniform sampler2D map, mapP, nMap, nMapP; uniform float morph; uniform vec4 nBox, nBoxP; varying vec2 vUv; varying vec2 vUvP;
#endif
varying vec2 vLL; varying vec3 vW; varying vec3 vN;
float lum(vec3 c) { return dot(c, vec3(.299, .587, .114)); }
// v8: the sun's light and the sky's, by the sun's height s (a sine) at this very point — sunColor() in the script is the same
vec3 sunC(float s) { float k = smoothstep(.04, .42, s), I = min(2.35, 1.05 * (1. - exp(-s / .25)) / (abs(s) < 1e-4 ? 1e-4 : s)); return vec3(1., .587 + .37 * k, .348 + .543 * k) * I; }
vec3 ambAt(float s) { vec3 a = mix(vec3(.03, .04, .075), vec3(.06, .065, .11), smoothstep(-.21, 0., s)); return mix(a, vec3(.16, .19, .26), smoothstep(0., .42, s)); }
float lightsOf(float n) { return pow(clamp((n - .03) * 2.2, 0., 1.), 1.7); }      // night-image brightness -> light (versions 3-9's curve)
#ifdef TILE
// v10: the night lights at 500 m — NASA's Black Marble streamed with the tile (its red channel, stored as is), scaled to read like
// the whole-earth image's brightness — or, for a tile without one, the 1-2 km image
float nightAt(sampler2D m, vec4 b, float fb) {
  if (b.w < .5) return fb;
  float r = texture2D(m, vec2((vLL.x - b.y) / b.z, (vLL.y - b.x) / b.z)).r;
  return pow(r, 2.2) * .75;
}
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash12(i), hash12(i + vec2(1., 0.)), f.x), mix(hash12(i + vec2(0., 1.)), hash12(i + vec2(1., 1.)), f.x), f.y); }
// how much of this pixel is covered by grid lines (cells 1 wide, lines 1/N of a cell), averaged over the pixel — so lines finer
// than a pixel dim to their share of it rather than shimmer from frame to frame (Inigo Quilez's filtered grid). Each street is
// a run of one-block stretches, each with its own brightness and about one in five dark; far off, where many fall in one pixel,
// their average. (A grid of even lines read as graph paper.)
const float SEG_AVG = .70;                         // the average of a stretch's brightness below
float segB(vec2 k) { float h = hash12(k); return h < .2 ? 0. : .3 + 1.4 * h * h; }
// a cell's light: in a share occ of the cells, a soft spot of random brightness, at least about a pixel wide; the average is 1
float spots(vec2 x, float occ) {
  vec2 ci = floor(x), f = fract(x) - .5 - (vec2(hash12(ci + 3.7), hash12(ci + 9.1)) - .5) * .5;
  float b = hash12(ci) < occ ? pow(hash12(ci + 5.5), 1.5) / .4 / occ : 0., pw = length(fwidth(x)), s2 = .03 + pw * pw * .5;
  return b * exp(-dot(f, f) / s2) / (3.1416 * s2);
}
float gridCov(vec2 p, vec2 N, float salt) {
  vec2 w = max(fwidth(p), vec2(1e-4)), a = p + .5 * w, b = p - .5 * w;
  vec2 i = clamp((floor(a) + min(fract(a) * N, 1.) - floor(b) - min(fract(b) * N, 1.)) / (N * w), 0., 1.);
  vec2 c = floor(p); float far = smoothstep(.25, 1., max(w.x, w.y));
  float bx = mix(segB(c + salt), SEG_AVG, far), by = mix(segB(c.yx + salt + 71.3), SEG_AVG, far);
  return 1. - (1. - i.x * bx) * (1. - i.y * by);
}
vec3 cityLights(float env, float built, float water) {
  vec2 q = (vLL - vec2(-75.5, 44.7)) * vec2(80.1, 111.1);               // km east and north of the bridge (a flat map is near enough)
  vec2 di = floor(q / 2.1);
  float h1 = hash12(di), h2 = hash12(di + 17.31), h3 = hash12(di + 41.77), h4 = hash12(di + 5.13);
  float an = h2 < .62 ? 0. : (h2 - .62) * 2. - .38;                      // a third of the districts turned off north, up to 22 degrees
  vec2 cs = vec2(cos(an), sin(an)), qr = vec2(cs.x * q.x - cs.y * q.y, cs.y * q.x + cs.x * q.y);
  vec2 bs = mix(.11, .22, h1) * (h3 < .35 ? vec2(1., 2.3) : vec2(1.));   // block size, km: square, or long blocks
  vec2 Ns = bs / .016;                                                    // streets 16 m wide
  float a1 = 1. - (1. - SEG_AVG / Ns.x) * (1. - SEG_AVG / Ns.y), a2 = 1. - (1. - SEG_AVG * .045 / 1.609) * (1. - SEG_AVG * .045 / 1.609);
  float st = gridCov(qr / bs, Ns, h1 * 97.), ar = gridCov(q / 1.609, vec2(1.609 / .045), 13.);   // section roads: a mile apart, 45 m wide
  // the edge of a town is ragged, and its brightness uneven: the 500 m light varied by noise about a kilometre across
  float rag = .45 + 1.1 * vnoise(q / .9 + 7.), e = env * rag;
  float town = smoothstep(.03, .25, e), road = smoothstep(.01, .12, e);
  // the grain: the light gathered into separate points, as photographs of the earth at night show it. At every distance the points
  // sit in cells about 4 px across (70 m cells at the least, so close up they are single lamps along the streets) — two sizes
  // cross-faded as the camera climbs, so they never shimmer; each a soft spot with its own brightness. Where a place is dimly lit,
  // fewer cells hold a light, each brighter: farms and villages are scattered points, not a faint wash. Its average is 1.
  float fp = length(fwidth(q)), lv = log2(max(fp * 4., .07) / .07), l0 = floor(lv), occ = mix(.18, .92, smoothstep(.02, .4, e));
  float grain = mix(spots(q / (.07 * exp2(l0)), occ), spots(q / (.07 * exp2(l0 + 1.)), occ), lv - l0);
  float detail = (.12 + 2.6 * st * town + 2.8 * ar * road) * grain, avg = .12 + 2.6 * a1 * town + 2.8 * a2 * road;
  float I = lightsOf(e) * detail / avg * built * (1. - water);
  float led = smoothstep(.62, .82, vnoise(q / 2.6 + 31.)) * .85 + ar * .3;     // patches of white LED light, and the main roads whiter
  vec3 tint = mix(vec3(1., .52, .18), vec3(.92, .90, 1.), clamp(led, 0., 1.));   // sodium orange
  return mix(tint, vec3(1., .93, .82), smoothstep(.9, 2.6, I)) * I;            // the brightest whiten, as in the photographs
}
#endif
void main() {
  float r = length(vW);
  vec2 guv = vec2((vLL.x + 180.) / 360., (vLL.y + 90.) / 180.);
  vec2 ruv = vec2((vLL.x - rBox.y) / rBox.w, (vLL.y - rBox.x) / rBox.z);
  bool inR = all(greaterThan(ruv, vec2(.002))) && all(lessThan(ruv, vec2(.998)));
  vec3 base = inR ? texture2D(rDay, ruv).rgb : texture2D(gDay, guv).rgb;
  vec3 night = inR ? texture2D(rNight, ruv).rgb : texture2D(gNight, guv).rgb;
  vec3 alb = base; float isT = 0.;
  #ifdef TILE
    vec3 tc = mix(texture2D(mapP, vUvP).rgb, texture2D(map, vUv).rgb, morph);
    alb = mix(tc, base, 1. - smoothstep(.002, .012, max(tc.r, max(tc.g, tc.b))));   // Landsat is black over the ocean
    isT = 1.;
  #endif
  vec3 N = normalize(vN), Up = vW / r, V = normalize(cameraPosition - vW);
  float up = dot(Up, sunDir);
  float ndl = max(dot(N, sunDir), 0.) * smoothstep(-.04, .10, up);
  vec3 col = alb * (ambAt(up) + sunC(up) * ndl);
  float sat = max(max(alb.r, alb.g), alb.b) - min(min(alb.r, alb.g), alb.b);
  float urban = smoothstep(.07, .16, lum(alb)) * (1. - smoothstep(.03, .07, sat));
  #ifdef TILE
    float nl = mix(nightAt(nMapP, nBoxP, lum(night)), nightAt(nMap, nBox, lum(night)), morph);
    float water = 1. - smoothstep(.010, .024, lum(tc));                   // lakes and rivers are near black in the Landsat picture
    vec3 lights = cityLights(nl, mix(.55, 1.3, urban), water) + vec3(1., .62, .30) * lightsOf(lum(night)) * .10;
  #else
    vec3 lights = vec3(1., .66, .34) * lightsOf(lum(night));
  #endif
  col += lights * lightsGain * (1. - smoothstep(-.03, .20, up));
  float rim = pow(1. - max(dot(Up, V), 0.), 3.);
  col = mix(col, haze, rim * .35);
  col = mix(col, fogCol, smoothstep(.16, .78, length(cameraPosition - vW) / hzDist) * fogAmt);   // distance haze
  gl_FragColor = vec4(col, 1.);
  #include <colorspace_fragment>
}`;
const globeMat = new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: VERT_GLOBE, fragmentShader: FRAG });
const NO_NIGHT = (() => { const t = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat); t.needsUpdate = true; return t; })(), NO_BOX = new THREE.Vector4(0, 0, 1, 0);
function tileMat(map, n = null, nP = null) {      // v10: n, nP — the night images for this tile and for its parent (they blend as the tile does)
  return new THREE.ShaderMaterial({ uniforms: { ...U, map: { value: map }, mapP: { value: map }, morph: { value: 1 },
      nMap: { value: n?.tex || NO_NIGHT }, nBox: { value: n?.tex ? n.box : NO_BOX }, nMapP: { value: nP?.tex || NO_NIGHT }, nBoxP: { value: nP?.tex ? nP.box : NO_BOX } },
    vertexShader: VERT_TILE, fragmentShader: FRAG, defines: { TILE: 1 }, side: THREE.DoubleSide });
}

// ---------- the sky: a dome behind everything, the stars, and the sun's glare over the top ----------
const SKY_VERT = /* glsl */`varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = vec4(p.xy, p.w, p.w); }`;
const SKY_FRAG = /* glsl */`
uniform vec3 sunDir, sunCol, fogCol; uniform float skyHaze, auroraGain, glareGain, starGain, time;
varying vec3 vDir;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * noise(p); p *= 2.03; a *= .5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float cr = length(cameraPosition); vec3 cu = cameraPosition / cr;
  vec3 pc = cameraPosition + d * max(-dot(cameraPosition, d), 0.);      // where this line of sight passes closest to the earth
  float pr = length(pc), h = max(pr - 6371., 0.);                       // and how high above the ground it passes, km
  vec3 pu = pc / pr;
  float sunUp = dot(pu, sunDir), mu = max(dot(d, sunDir), 0.);
  // the atmosphere seen edge-on: a bright thin line, a wide soft glow, warm where the sun is low, a faint airglow at night
  float day = smoothstep(-.12, .18, sunUp), tw = exp(-pow((sunUp - .02) / .14, 2.));
  float thin = exp(-h / 16.), wide = exp(-h / 70.);
  vec3 space = vec3(.10, .42, .40) * exp(-pow((h - 92.) / 14., 2.)) * .20 + vec3(.03, .06, .14) * wide * .5;
  space += (vec3(.50, .74, 1.) * thin * 1.25 + vec3(.10, .30, .85) * wide * .55) * day * (1. + 1.8 * pow(mu, 8.));
  space += (vec3(1., .46, .18) * thin * 1.1 + vec3(.55, .22, .45) * wide * .35) * tw * (.6 + .9 * pow(mu, 4.));
  // a faint band of the Milky Way
  float gb = exp(-pow(dot(d, normalize(vec3(.42, .56, -.71))) / .20, 2.));
  space += vec3(.30, .34, .52) * gb * (.25 + .75 * fbm(d.xz * 9. + d.y * 5.)) * .10 * starGain;
  // the sun
  float hasSun = smoothstep(0., 1.5, sunCol.r + sunCol.g + sunCol.b);    // v8: fades as the sun sets (a step here switched its halo off in one frame)
  vec3 sc = sunCol / max(max(sunCol.r, sunCol.g), max(sunCol.b, .001));
  space += sc * hasSun * (smoothstep(.99990, .99998, mu) * 6. + pow(mu, 900.) * 1.6 + pow(mu, 90.) * .30 * (1. + glareGain) + pow(mu, 10.) * .10 * glareGain);
  // northern lights: curtains at 100-300 km above the horizon, strongest to the north, only where it is dark
  if (auroraGain > .001) {
    vec3 nrt = normalize(vec3(0., 1., 0.) - cu * cu.y), hd = normalize(d - cu * dot(d, cu));
    float lon = atan(pu.z, -pu.x), lat = asin(clamp(pu.y, -1., 1.));
    float band = smoothstep(55., 100., h) * exp(-max(h - 100., 0.) / 90.);
    float cur = fbm(vec2(lon * 14. + time * .03, lat * 6.));
    float rays = .55 + .45 * sin(lon * 260. + cur * 9. + time * .25);
    float a = band * smoothstep(.25, .75, cur) * rays * (.25 + .75 * smoothstep(-.4, .7, dot(hd, nrt))) * mix(.2, 1., 1. - smoothstep(-.10, .12, sunUp));
    space += mix(vec3(.10, 1., .45), vec3(.35, .25, .95), smoothstep(110., 260., h)) * a * 1.5 * auroraGain;
  }
  // or no space at all: haze at the horizon, rising into the page's own navy
  float elev = asin(clamp(dot(d, cu), -1., 1.)) + acos(clamp(6371. / cr, 0., 1.));     // the angle above the horizon
  vec3 hz = mix(fogCol, vec3(.0012, .0018, .0040), smoothstep(0., .20, elev));
  gl_FragColor = vec4(mix(space, hz, skyHaze), 1.);
  #include <colorspace_fragment>
}`;
const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({ uniforms: U, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthTest: false, depthWrite: false }));
dome.frustumCulled = false; dome.renderOrder = -10; scene.add(dome);

// the stars: the globe page's recipe (thousands of pin-sharp points, a slow twinkle), with a fixed seed
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
{
  const rnd = rng(20261125), n = 6200, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), siz = new Float32Array(n), tw = new Float32Array(n * 2);
  const tints = [[.82, .88, 1], [1, 1, 1], [.78, .85, 1], [1, .92, .78]];
  for (let i = 0; i < n; i++) {
    const th = 2 * PI * rnd(), ph = Math.acos(2 * rnd() - 1), u = rnd();
    pos.set([Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)], i * 3);
    siz[i] = u < .62 ? 1 + rnd() * .6 : u < .92 ? 1.6 + rnd() * .9 : 2.5 + rnd() * 1.1;
    const tint = tints[(rnd() * tints.length) | 0], b = .34 + rnd() * .30 + (siz[i] > 2.4 ? .08 : 0);
    col.set([tint[0] * b, tint[1] * b, tint[2] * b], i * 3); tw.set([.3 + rnd() * 1.5, rnd() * PI * 2], i * 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(siz, 1)); g.setAttribute('aTw', new THREE.BufferAttribute(tw, 2));
  const stars = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uT: U.time, uPR: { value: renderer.getPixelRatio() }, gain: U.starGain },
    vertexShader: `attribute float aSize; attribute vec3 aColor; attribute vec2 aTw; uniform float uT, uPR, gain; varying vec3 vC;
      void main(){ vC = aColor * (0.82 + 0.18 * sin(uT * aTw.x + aTw.y)) * gain; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = vec4(p.xy, p.w, p.w); gl_PointSize = aSize * uPR; }`,
    fragmentShader: `varying vec3 vC; void main(){ float a = 1.0 - smoothstep(0.26, 0.5, length(gl_PointCoord - 0.5)); if (a < 0.02) discard; gl_FragColor = vec4(vC * a, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,     // drawn at the far plane, so the ground covers them
  }));
  stars.frustumCulled = false; stars.renderOrder = -9; scene.add(stars);
}
// the sun's glare and a lens flare, added over the finished picture
const glareMat = new THREE.ShaderMaterial({
  uniforms: { sun: { value: new THREE.Vector2(9, 9) }, vis: { value: 0 }, aspect: { value: 1 }, tint: { value: new THREE.Vector3(1, .9, .75) } },
  vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: `uniform vec2 sun; uniform float vis, aspect; uniform vec3 tint; varying vec2 vP;
    float disc(vec2 c, float r0){ vec2 q = vP - c; q.x *= aspect; return smoothstep(r0, r0 * .55, length(q)); }
    void main(){
      vec2 q = vP - sun; q.x *= aspect; float r = length(q);
      float g = exp(-r * r / .004) * 1.1 + exp(-r * r / .06) * .42 + exp(-r / .45) * .16;
      g += exp(-pow(q.y / .012, 2.)) * exp(-abs(q.x) / .8) * .38;                       // the wide streak
      vec3 col = tint * g;
      col += vec3(.45, .70, 1.) * disc(-sun * .45, .07) * .05 + vec3(1., .75, .5) * disc(-sun * .9, .11) * .035 + vec3(.6, 1., .8) * disc(-sun * 1.35, .045) * .06;
      gl_FragColor = vec4(col * vis, 1.);
    }`,
  transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
});
const glare = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), glareMat); glare.frustumCulled = false; glare.renderOrder = 20; overlay.add(glare);

// ---------- the streamed ground: Landsat tiles (~30 m) draped on real elevation ----------
// The pictures and heights are our own copies, made by tools/fly-over.mjs: a file for each tile, holding its heights and its picture.
// Imagery: NASA GIBS, on its EPSG:4326 grid — level L tiles are 288/2^L degrees and 512 px, origin at (-180, 90).
// Elevation: AWS Terrain Tiles (Mapzen).
const MAX_L = 11, BASE_L = 4, INSET = 2 / 512;     // BASE_L: the coarse stand-ins kept for the whole lap (v5: 18-degree tiles; v4's 9-degree ones came to 54 textures on v5's longer lap)
const SEG = 48, N1 = SEG + 1, M = SEG + 3;   // relief points along a tile's edge (v3: 32)

// a small priority queue of downloads, so the tiles needed soonest come first
const jobs = []; let active = 0; const MAXC = 12;
function enqueue(run, pri) { const j = { run, pri }; jobs.push(j); pump(); return j; }
function pump() {
  while (active < MAXC && jobs.length) {
    let bi = 0; for (let i = 1; i < jobs.length; i++) if (jobs[i].pri < jobs[bi].pri) bi = i;
    const j = jobs.splice(bi, 1)[0]; active++;
    j.run().catch(() => {}).finally(() => { active--; pump(); });
  }
}

// heights (km, exaggerated) that the routes, the labels and the buildings are laid on the ground with: worked out beforehand for every
// point that asks for one (tools/fly-over.mjs), and looked up here by the name of what is asking
function heightsFor(name, pts) {
  const h = data.heights[name];
  if (!h || h.length !== pts.length) throw new Error('no heights for ' + name);
  let m = 0; return h.map(step => (m += step) / 1000 * EX);      // kept in metres, each less the one before it
}

// what every tile shares: the triangle list, its own texture coordinates, and the four ways a tile sits inside its parent
const sharedIndex = (() => { const idx = []; for (let a = 0; a < M - 1; a++) for (let b = 0; b < M - 1; b++) { const p0 = a * M + b, p1 = p0 + 1, p2 = p0 + M, p3 = p2 + 1; idx.push(p0, p1, p3, p0, p3, p2); } return new THREE.BufferAttribute(new Uint16Array(idx), 1); })();
const uvFor = (oi, oj, step) => {
  const a = new Float32Array(M * M * 2);
  for (let ii = -1; ii <= SEG + 1; ii++) for (let jj = -1; jj <= SEG + 1; jj++) {
    const i = clamp(ii, 0, SEG), j = clamp(jj, 0, SEG), k = ((ii + 1) * M + (jj + 1)) * 2;
    a[k] = INSET + (oj + j * step) / SEG * (1 - 2 * INSET); a[k + 1] = INSET + (oi + i * step) / SEG * (1 - 2 * INSET);   // skip the edge pixels: some NASA tiles carry a dark border row
  }
  return new THREE.BufferAttribute(a, 2);
};
const UV_OWN = uvFor(0, 0, 1), UV_PAR = [[uvFor(SEG / 2, 0, .5), uvFor(SEG / 2, SEG / 2, .5)], [uvFor(0, 0, .5), uvFor(0, SEG / 2, .5)]];   // [dr][dc]
const gP = V3(), gN = V3();
function fillSkirted(pos, nor, get, center, skirt) {       // get(i, j) leaves an absolute position in gP and a normal in gN
  for (let ii = -1; ii <= SEG + 1; ii++) for (let jj = -1; jj <= SEG + 1; jj++) {
    const i = clamp(ii, 0, SEG), j = clamp(jj, 0, SEG), k = ((ii + 1) * M + (jj + 1)) * 3;
    get(i, j);
    if (i !== ii || j !== jj) gP.setLength(gP.length() - skirt);          // a skirt hides cracks between levels of detail
    pos[k] = gP.x - center.x; pos[k + 1] = gP.y - center.y; pos[k + 2] = gP.z - center.z;
    nor[k] = gN.x; nor[k + 1] = gN.y; nor[k + 2] = gN.z;
  }
}
const live = new Set();          // tiles holding a texture right now
// once a tile's shape is on the graphics card, the copy in the page is not needed again; a geometry is never disposed, so it is never uploaded twice
function freeArray() { this.array = null; }

// v10: the night lights at 500 m. NASA serves the Black Marble (2016) no finer than about 490 m a pixel: 2.25-degree squares of
// 512 px (level 7 of the tile grid). A ground tile of level 7 or finer reads the level-7 square it lies in; a level-6 tile its
// 4.5-degree square (~1 km); coarser, far-off tiles keep the 1-2 km image. Each square is downloaded once, with the first tile
// that needs it; it is made a texture — its red channel only, a
// quarter of the memory — while a tile on screen uses it, and released after.
const NIGHT_MIN = 6, NIGHT_MAX = 7, nightTiles = new Map();
function nightFor(L, row, col) {
  if (L < NIGHT_MIN) return null;
  const NL = Math.min(L, NIGHT_MAX), sh = L - NL, r = row >> sh, c = col >> sh, key = `${NL}/${r}/${c}`;
  let n = nightTiles.get(key);
  if (!n) {
    const s = 288 / 2 ** NL, lon0 = -180 + c * s, lat1 = 90 - r * s;
    n = { key, box: new THREE.Vector4(lat1 - s, lon0, s, 1), url: `night/${NL}/${r}-${c}.avif`, load: null, blob: null, tex: null, making: null, refs: 0 };
    nightTiles.set(key, n);
  }
  return n;
}
function nightFetch(n, pri) {
  if (!n) return Promise.resolve(null);
  n.load ??= new Promise(res => enqueue(async () => {
    try { n.blob = await get(n.url); res(n); } catch { res(null); }
  }, pri));
  return n.load;
}
function nightFree(n) { n.tex.dispose(); n.tex.image?.close?.(); n.tex = null; }
function nightTake(n) {                            // a texture of it, held while the caller uses it (give it back with nightGive)
  if (!n || !n.blob) return Promise.resolve(null);
  n.refs++;
  if (n.tex) return Promise.resolve(n);
  n.making ??= createImageBitmap(n.blob, { imageOrientation: 'flipY' }).then(bm => {
    const tx = new THREE.Texture(bm); tx.flipY = false; tx.format = THREE.RedFormat; tx.colorSpace = THREE.NoColorSpace; tx.anisotropy = ANISO; tx.needsUpdate = true;
    renderer.initTexture(tx); n.tex = tx; n.making = null;
    if (n.refs <= 0) nightFree(n);
    return true;
  }, () => { n.making = null; n.blob = null; return false; });
  return n.making.then(ok => ok && n.tex ? n : (n.refs--, null));
}
function nightGive(n) { if (!n) return; n.refs--; if (n.refs <= 0 && n.tex) { n.refs = 0; nightFree(n); } }

class Tile {
  constructor(L, row, col, parent = null, dr = 0, dc = 0) {
    this.L = L; this.row = row; this.col = col; this.parent = parent; this.dr = dr; this.dc = dc; this.s = 288 / 2 ** L;
    this.lon0 = -180 + col * this.s; this.lon1 = this.lon0 + this.s; this.lat1 = 90 - row * this.s; this.lat0 = this.lat1 - this.s;
    this.center = ll((this.lat0 + this.lat1) / 2, (this.lon0 + this.lon1) / 2);
    this.pts = [[this.lat0, this.lon0], [this.lat0, this.lon1], [this.lat1, this.lon0], [this.lat1, this.lon1]].map(p => ll(p[0], p[1]));
    this.sphere = new THREE.Sphere(this.center, Math.max(...this.pts.map(p => p.distanceTo(this.center))) + 30);
    this.pts.push(this.center);
    this.state = 'idle'; this.kids = null; this.mesh = null; this.tex = null; this.geo = null; this.H = null; this.P = null; this.NR = null; this.pri = Infinity;
    this.want = false; this.base = false; this.dark = false; this.linked = false; this.needsParent = false; this.resetPlan();
    this.night = nightFor(L, row, col); this.nightP = parent ? nightFor(parent.L, parent.row, parent.col) : null; this.nights = null;   // v10
  }
  resetPlan() { this.pk = -9; this.split = false; this.cur = null; this.merge = -1; this.since = -1e9; this.born = -9; this.justSplit = -9; }
  children() {
    if (!this.kids) this.kids = [0, 1].flatMap(dr => [0, 1].map(dc => new Tile(this.L + 1, this.row * 2 + dr, this.col * 2 + dc, this, dr, dc)));
    return this.kids;
  }
  request(pri) {
    this.pri = Math.min(this.pri, pri); if (this.job) this.job.pri = this.pri;
    if (this.state !== 'idle') return;
    this.state = 'loading';
    const own = new Promise(res => { this.job = enqueue(async () => {
      try { res(await unpack(await get(`land/${this.L}/${this.row}-${this.col}.tile`))); } catch { res(null); }
    }, this.pri); });
    const lights = this.dark ? [nightFetch(this.night, this.pri), nightFetch(this.nightP, this.pri)] : [];
    Promise.all([own, ...lights]).then(([own]) => {
      if (own) { this.blob = own.picture; this.H = own.heights; }
      this.state = 'loaded'; this.job = null;
      this.tryLink(); if (this.kids) for (const k of this.kids) k.tryLink();
      if (this.want || this.base) this.ensureTex();
    });
  }
  skirt() { return this.s * 111 * 0.02 + 0.6; }
  // the tile's shape, from its heights (metres, M x M of them: one step past its edges, so neighbouring tiles agree on the slope where
  // they meet). Let go when the tile leaves the view, and worked out again if it comes back
  shape() {
    if (this.P) return;
    const ds = this.s / SEG, c = this.center, E = new Float64Array(M * M * 3), v = V3();
    for (let ii = -1; ii <= SEG + 1; ii++) for (let jj = -1; jj <= SEG + 1; jj++) {
      const lat = clamp(this.lat0 + ds * ii, -89.9, 89.9), lon = this.lon0 + ds * jj, k = ((ii + 1) * M + (jj + 1)) * 3;
      ll(lat, lon, this.H[k / 3] / 1000 * EX, v); E[k] = v.x; E[k + 1] = v.y; E[k + 2] = v.z;
    }
    const P = this.P = new Float32Array(N1 * N1 * 3), NR = this.NR = new Float32Array(N1 * N1 * 3), e = V3(), n = V3(), nr = V3();
    for (let i = 0; i <= SEG; i++) for (let j = 0; j <= SEG; j++) {
      const k = ((i + 1) * M + (j + 1)) * 3, kE = k + 3, kW = k - 3, kN = k + M * 3, kS = k - M * 3, o = (i * N1 + j) * 3;
      e.set(E[kE] - E[kW], E[kE + 1] - E[kW + 1], E[kE + 2] - E[kW + 2]); n.set(E[kN] - E[kS], E[kN + 1] - E[kS + 1], E[kN + 2] - E[kS + 2]);
      nr.crossVectors(e, n).normalize(); if (nr.x * E[k] + nr.y * E[k + 1] + nr.z * E[k + 2] < 0) nr.negate();
      P[o] = E[k] - c.x; P[o + 1] = E[k + 1] - c.y; P[o + 2] = E[k + 2] - c.z; NR[o] = nr.x; NR[o + 1] = nr.y; NR[o + 2] = nr.z;
    }
  }
  // The tile's shape on the graphics card is made only when its texture is, and released with it
  makeGeo() {
    this.shape();
    const P = this.P, NR = this.NR, c = this.center, pos = new Float32Array(M * M * 3), nor = new Float32Array(M * M * 3);
    fillSkirted(pos, nor, (i, j) => { const o = (i * N1 + j) * 3; gP.set(P[o] + c.x, P[o + 1] + c.y, P[o + 2] + c.z); gN.set(NR[o], NR[o + 1], NR[o + 2]); }, c, this.skirt());
    const g = this.geo = new THREE.BufferGeometry(), pa = new THREE.BufferAttribute(pos, 3).onUpload(freeArray), na = new THREE.BufferAttribute(nor, 3).onUpload(freeArray);
    g.setAttribute('position', pa); g.setAttribute('normal', na); g.setAttribute('uv', UV_OWN);
    g.setAttribute('positionP', pa); g.setAttribute('normalP', na); g.setAttribute('uvP', UV_OWN);      // until linked to its parent, a tile's "parent shape" is its own
    g.setIndex(sharedIndex); g.boundingSphere = new THREE.Sphere(V3(), this.sphere.radius + 40);
    if (this.linked) this.parentShape();
  }
  freeGeo() {                         // release the shape's own buffers; the shared index and texture coordinates stay
    const g = this.geo; if (!g) return;
    g.deleteAttribute('uv'); g.deleteAttribute('uvP'); g.setIndex(null); g.dispose(); this.geo = null;
  }
  // can this tile start out looking exactly like its parent? (it needs both sets of heights)
  tryLink() {
    const p = this.parent;
    if (this.linked || !this.needsParent || !this.H || !p || !p.H) return;
    this.linked = true; if (this.geo) this.parentShape();
  }
  // where each of this tile's points sits on its parent's surface
  parentShape() {
    const p = this.parent; p.shape();
    const pos = new Float32Array(M * M * 3), nor = new Float32Array(M * M * 3), oi = this.dr ? 0 : SEG, oj = this.dc ? SEG : 0, pP = p.P, pN = p.NR, pc = p.center;
    fillSkirted(pos, nor, (i, j) => {
      const a = i + oi, b = j + oj, a0 = a >> 1, b0 = b >> 1, o0 = (a0 * N1 + b0) * 3, o1 = ((a0 + (a & 1)) * N1 + b0 + (b & 1)) * 3;   // a parent point, the middle of a parent edge, or of its diagonal
      gP.set((pP[o0] + pP[o1]) / 2 + pc.x, (pP[o0 + 1] + pP[o1 + 1]) / 2 + pc.y, (pP[o0 + 2] + pP[o1 + 2]) / 2 + pc.z);
      gN.set(pN[o0] + pN[o1], pN[o0 + 1] + pN[o1 + 1], pN[o0 + 2] + pN[o1 + 2]).normalize();
    }, this.center, this.skirt());
    this.geo.setAttribute('positionP', new THREE.BufferAttribute(pos, 3).onUpload(freeArray)); this.geo.setAttribute('normalP', new THREE.BufferAttribute(nor, 3).onUpload(freeArray));
    this.geo.setAttribute('uvP', UV_PAR[this.dr][this.dc]);
    if (!p.tex) p.P = p.NR = null;
  }
  ensureTex() {                       // the texture is made a couple of seconds before the tile is first drawn
    this.want = true;
    if (this.tex || this.making || !this.blob) return;
    this.making = true;
    const nt = [nightTake(this.night), nightTake(this.nightP)];                  // v10: its night images, made with it
    Promise.all([createImageBitmap(this.blob, { imageOrientation: 'flipY' }), ...nt]).then(([bm, n, nP]) => {
      this.making = false;
      if (!this.want && !this.base) { bm.close?.(); nightGive(n); nightGive(nP); return; }
      const tx = new THREE.Texture(bm); tx.flipY = false; tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = ANISO; tx.needsUpdate = true;
      renderer.initTexture(tx); this.tex = tx; this.nights = [n, nP];
      if (!this.geo) this.makeGeo();
      const m = this.mesh = new THREE.Mesh(this.geo, tileMat(tx, n, nP)); m.position.copy(this.center); m.matrixAutoUpdate = false; m.updateMatrix(); m.renderOrder = 1; m.visible = false;
      scene.add(m); live.add(this);
    }).catch(() => { this.making = false; this.blob = null; Promise.all(nt).then(([n, nP]) => { nightGive(n); nightGive(nP); }); });
  }
  drop() {
    this.want = false; if (!this.tex) return;
    scene.remove(this.mesh); this.mesh.material.dispose(); this.tex.dispose(); this.tex.image?.close?.(); this.tex = this.mesh = null; live.delete(this);
    if (this.nights) { nightGive(this.nights[0]); nightGive(this.nights[1]); this.nights = null; }
    this.freeGeo(); this.P = this.NR = null;
  }
  readyAncestor() { let a = this.parent; while (a && !a.mesh) a = a.parent; return a; }
  under(set) { let a = this.parent; while (a) { if (set.has(a)) return true; a = a.parent; } return false; }
}
// roots: level 3 (36 degree) tiles over North America
const ROOTS = []; for (let r = 0; r <= 1; r++) for (let c = 1; c <= 3; c++) ROOTS.push(new Tile(3, r, c));
const allTiles = () => { const a = []; const walkAll = t => { a.push(t); if (t.kids) t.kids.forEach(walkAll); }; ROOTS.forEach(walkAll); return a; };
const hosted = new Set(data.families);             // the tiles whose four children we have copies of: no other tile is ever split

// ---------- the camera's circuit (v5): one smooth closed curve through the US and Canada, flown clockwise ----------
// It crosses the river southbound at Prescott, runs to Baltimore, turns west over Virginia, runs north through Ohio and
// Michigan to Lake Superior, turns east across northern Ontario and Quebec, turns south over Lac-Saint-Jean and Saguenay,
// comes back up the St. Lawrence past Quebec City, Trois-Rivieres and Montreal, and curves onto the bridge. The US half is
// version 4's circuit. The camera always looks where it is going.
// The curve is a closed cubic B-spline (smooth in its turning, so no turn starts with a jolt) through control points on a
// flat map centred on P0. The three points around P0 lie on one line, equally spaced, so the opening is straight.
const P0 = [44.748, -75.468];                      // where the circuit starts: just north of the bridge
const HEAD0 = 190 * D2R;                           // the heading over the river
const dvx = Math.sin(HEAD0), dvy = Math.cos(HEAD0), nvx = Math.sin(HEAD0 + PI / 2), nvy = Math.cos(HEAD0 + PI / 2);
const p0r = P0[0] * D2R, sp0 = Math.sin(p0r), cp0 = Math.cos(p0r);
function aeXY(lat, lon) {                          // latitude and longitude -> km east and north of P0 (azimuthal equidistant)
  const f = lat * D2R, dl = (lon - P0[1]) * D2R, c = Math.acos(clamp(sp0 * Math.sin(f) + cp0 * Math.cos(f) * Math.cos(dl), -1, 1)), k = c < 1e-9 ? R : R * c / Math.sin(c);
  return [k * Math.cos(f) * Math.sin(dl), k * (cp0 * Math.sin(f) - sp0 * Math.cos(f) * Math.cos(dl))];
}
const UV = (u, v) => [dvx * u + nvx * v, dvy * u + nvy * v];      // u km along the heading over the river, v km to its right
const CTRL = [
  UV(0, 0), UV(60, 0), UV(120, 0), UV(250, 0), UV(400, 0), UV(520, 0), UV(620, 0),            // south to Baltimore
  UV(853, 97), UV(950, 330), UV(853, 563), UV(620, 660),                                       // the turn over Virginia (v4's)
  UV(400, 660), UV(150, 660), UV(-80, 660),                                                    // north through Ohio and Michigan
  ...[[47.5, -84.4], [48.6, -84.6], [49.4, -83.3],                                             // Lake Superior, turning east
    [49.7, -80.6], [49.9, -77.8], [50.1, -75.6],                                                // across northern Ontario and Quebec
    [50.25, -73.39], [49.40, -71.36], [47.85, -70.91], [46.75, -71.78],                         // the turn over Lac-Saint-Jean and Saguenay
    [46.4, -72.6], [46.15, -73.6], [46.10, -74.34],                                             // up the St. Lawrence, north of Montreal
    [45.92, -74.80], [45.63, -75.15]].map(p => aeXY(p[0], p[1])),                               // a wide left curve onto the bridge
  UV(-60, 0),
];
const NC = CTRL.length, SPS = 40, NS = NC * SPS, cumS = new Float64Array(NS + 1), kSm = new Float32Array(NS), kMx = new Float32Array(NS), bq = [0, 0];
function bspline(f, out = bq) {                    // f in [0, NC): the closed uniform cubic B-spline through CTRL
  f = mod(f, NC); const i = Math.min(NC - 1, Math.floor(f)), t = f - i, a = CTRL[mod(i - 1, NC)], b = CTRL[i], c = CTRL[(i + 1) % NC], d = CTRL[(i + 2) % NC];
  const t2 = t * t, t3 = t2 * t, w0 = (1 - t) ** 3 / 6, w1 = (3 * t3 - 6 * t2 + 4) / 6, w2 = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, w3 = t3 / 6;
  out[0] = w0 * a[0] + w1 * b[0] + w2 * c[0] + w3 * d[0]; out[1] = w0 * a[1] + w1 * b[1] + w2 * c[1] + w3 * d[1]; return out;
}
{                                                  // its length, and how sharply it turns at every point (mean over ±130 km, peak over ±50 km)
  const pts = Array.from({ length: NS }, (_, k) => bspline(k / SPS, [0, 0])), hd = [];
  for (let k = 1; k <= NS; k++) { const a = pts[k - 1], b = pts[k % NS]; cumS[k] = cumS[k - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]); }
  for (let k = 0; k < NS; k++) { const a = pts[k], b = pts[(k + 1) % NS]; hd.push(Math.atan2(b[0] - a[0], b[1] - a[1])); }
  const kap = hd.map((h, k) => Math.abs(mod(hd[(k + 1) % NS] - h + PI, 2 * PI) - PI) / (cumS[k + 1] - cumS[k] || 1));
  for (let k = 0; k < NS; k++) { let s = 0, m = 0; for (let j = -40; j <= 40; j++) { const a = kap[mod(k + j, NS)]; s += a; if (Math.abs(j) <= 15 && a > m) m = a; } kSm[k] = s / 81; kMx[k] = m; }
}
const LTOT = cumS[NS];
function trkIdx(s) { s = mod(s, LTOT); let lo = 0, hi = NS; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cumS[m] <= s) lo = m; else hi = m; } return lo; }
const tLL = [0, 0];
function trackLL(s, out = tLL) {                   // the point s km along the circuit -> [lat, lon]
  s = mod(s, LTOT); const k = trkIdx(s), f = (k + (s - cumS[k]) / (cumS[k + 1] - cumS[k] || 1)) / SPS, [x, y] = bspline(f);
  // x km east and y km north of P0 on an azimuthal equidistant map -> latitude and longitude
  const rho = Math.hypot(x, y); if (rho < 1e-9) { out[0] = P0[0]; out[1] = P0[1]; return out; }
  const c = rho / R, sc = Math.sin(c), cc = Math.cos(c);
  out[0] = Math.asin(clamp(cc * sp0 + y * sc * cp0 / rho, -1, 1)) / D2R;
  out[1] = P0[1] + Math.atan2(x * sc, rho * cp0 * cc - y * sp0 * sc) / D2R;
  return out;
}
const D_LOW = 16, D_HIGH = 250, TILT_LOW = 57, TILT_HIGH = 64;        // distance from the camera to the point it looks at (km); tilt from straight down (degrees)
const distAt = tt => { tt = mod(tt, LOOP); return Math.exp(Math.log(D_LOW) + Math.log(D_HIGH / D_LOW) * smoother(8.5 + OPEN_HOLD, 29 + OPEN_HOLD, tt) * (1 - smoother(LOOP - 23, LOOP - 1, tt))); };
const tiltAt = tt => { tt = mod(tt, LOOP); return TILT_LOW + (TILT_HIGH + SKY.up - TILT_LOW) * smoother(9 + OPEN_HOLD, 30 + OPEN_HOLD, tt) * (1 - smoother(LOOP - 24, LOOP - 2, tt)); };
// how far along the circuit the view is at each moment: a slow glide over the river, then speed that grows with height
// (so the ground never rushes past), easing off in the turns as v4's did — and in a sharper turn, slowing further so the
// view never turns faster than OMEGA (v4's wide turns peaked at about 9.4 degrees a second)
// v12: over the warehouses the glide slows to V_HOLD — from the last 6 s of a lap to OPEN_HOLD s into the next, then back up to
// V_OPEN over 7 s — so the view lingers over both warehouses while the story plays (it drifts about 8 km south in the first 24 s)
const V_OPEN = 1.0, V_HOLD = 0.25, TURN_SLOW = 0.42, OMEGA = 8.5 * D2R, NT = 6000, sTab = new Float64Array(NT + 1); let V_CRUISE = 0;
const holdK = tt => { tt = mod(tt, LOOP); const w = tt > LOOP - 6 ? smoother(LOOP - 6, LOOP, tt) : 1 - smoother(OPEN_HOLD, OPEN_HOLD + 7, tt); return 1 - (1 - V_HOLD / V_OPEN) * w; };
{
  const base = tt => (distAt(tt) - D_LOW) / (D_HIGH - D_LOW);
  const speed = (V, b, s) => { const k = trkIdx(s); return Math.min(V_OPEN + (V - V_OPEN) * b * (1 - TURN_SLOW * Math.min(1, kSm[k] * 330)), Math.max(V_OPEN, OMEGA / Math.max(kMx[k], 1e-9))); };
  const run = V => { let s = 0; sTab[0] = 0; const h = LOOP / NT; for (let i = 0; i < NT; i++) { const tm = (i + .5) * h; s += speed(V, base(tm), s) * holdK(tm) * h; sTab[i + 1] = s; } return s; };
  let lo = 5, hi = 500; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; run(m) < LTOT ? lo = m : hi = m; }
  // v12: the run ends within some tens of metres of the circuit's length (the speed steps with the turn table, so the bisection cannot
  // close the gap) — scale the whole run to end exactly on it. v5-v11 set the last entry alone to the length, a step of that size at the
  // seam: unseen at v11's 1 km/s, a visible 3 px jump at v12's 0.25 km/s over the warehouses
  V_CRUISE = (lo + hi) / 2; { const end = run(V_CRUISE); for (let i = 0; i <= NT; i++) sTab[i] *= LTOT / end; }
}
const sAt = tt => { const x = mod(tt, LOOP) / LOOP * NT, i = Math.min(NT - 1, Math.floor(x)); return sTab[i] + (sTab[i + 1] - sTab[i]) * (x - i); };
const bA = V3(), bB = V3(), bU = V3(), bN = V3(), bE = V3(), bLL = [0, 0];
function bearingAt(s) { trackLL(s, bLL); ll(bLL[0], bLL[1], 0, bA); trackLL(s + 0.5, bLL); ll(bLL[0], bLL[1], 0, bB); frameAt(bA, bU, bN, bE); bB.sub(bA); return Math.atan2(bB.dot(bE), bB.dot(bN)) / D2R; }
function headingAt(tt) {                           // the direction of travel, averaged over a few seconds so a turn begins and ends gently
  const c = bearingAt(sAt(tt)); let sum = 0, ws = 0;
  for (let i = -4; i <= 4; i++) { const w = Math.exp(-i * i / 6); sum += w * (mod(bearingAt(sAt(tt + i * 0.45)) - c + 180, 360) - 180); ws += w; }
  return c + sum / ws;
}

const vT = V3(), vUp = V3(), vNo = V3(), vEa = V3(), vDir = V3(), vA = V3();
const cs = { d: D_LOW, alt: 0, tilt: 0, hdg: 0 };       // where the camera ended up, for whoever draws the frame
function pose(cam, d, tilt) {
  const ti = tilt * D2R;
  cam.position.copy(vT).addScaledVector(vDir, -d * Math.sin(ti)).addScaledVector(vUp, d * Math.cos(ti));
  cam.up.copy(vUp).multiplyScalar(Math.sin(ti)).addScaledVector(vDir, Math.cos(ti));
  cam.lookAt(vT);
  const alt = cam.position.length() - R;
  cam.near = Math.max(0.05, alt * 0.15); cam.far = Math.sqrt((R + alt) ** 2 - R * R) + R * 0.6;
  cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  return alt;
}
function placeCamera(tt, cam) {
  trackLL(sAt(tt)); ll(tLL[0], tLL[1], 0, vT); frameAt(vT, vUp, vNo, vEa);
  const hdg = headingAt(tt), h = hdg * D2R; vDir.copy(vNo).multiplyScalar(Math.cos(h)).addScaledVector(vEa, Math.sin(h));
  const d = distAt(tt), tilt = tiltAt(tt);
  cs.alt = pose(cam, d, tilt); cs.d = d; cs.tilt = tilt; cs.hdg = hdg;
  return cs;
}

// ---------- the plan: which tiles are on screen at every quarter second of the circuit ----------
// Worked out once, before playing, by flying the circuit in advance. Detail only ever changes one level at a time, each change is a
// blend lasting DW steps, and every tile's texture is made PRE steps before it is first drawn. Nothing is decided while playing.
const DT = 0.25, K = Math.round(LOOP / DT), DW = 3, PRE = 8, HYST = 0.62;
let leavesAt = [], ensureAt = [], planned = false, planStamp = 0;
const sim = new THREE.PerspectiveCamera(), frustum = new THREE.Frustum(), pm = new THREE.Matrix4();
const camPos = V3(), vNear = V3(); let camLat = 0, camLon = 0, PXK = 1000;
function prepSim(tt) {
  placeCamera(tt, sim);
  camPos.copy(sim.position); const cl = toLatLon(camPos); camLat = cl[0]; camLon = cl[1];
  const f = sim.fov; sim.fov = f + 7; sim.updateProjectionMatrix();          // a little wider than the real view, to cover what the camera does between two steps
  pm.multiplyMatrices(sim.projectionMatrix, sim.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
  sim.fov = f; sim.updateProjectionMatrix();
}
function nearDist(t) { ll(clamp(camLat, t.lat0, t.lat1), clamp(camLon, t.lon0, t.lon1), 0, vNear); return Math.max(0.5, vNear.distanceTo(camPos)); }
function inView(t, dist) {
  if (!frustum.intersectsSphere(t.sphere)) return false;
  if (camLat >= t.lat0 && camLat <= t.lat1 && camLon >= t.lon0 && camLon <= t.lon1) return true;
  for (const p of t.pts) if (p.dot(camPos) - R * R > -R * 300) return true;   // on the camera's side of the horizon (generous)
  return false;
}
// how far a tile is over its detail budget (over 1: split it). Two budgets: how many screen pixels one imagery pixel covers,
// allowing for ground seen at a slant (but never discounting far ground below REACH); and how far apart its relief points
// are on screen — relief is not foreshortened by the slant, since a far ridge is seen side-on, and that is where it shows
function needOf(t, dist) {
  const slant = clamp((vNear.dot(camPos) - R * R) / (R * dist), 0, 1);
  const tex = (t.s * 111.2 / 512) / dist * PXK * Math.sqrt(Math.max(slant, REACH));
  const geo = (t.s * 111.2 / SEG) / dist * PXK * (1 - smooth(.12, .45, slant));      // only ground seen side-on needs the extra relief
  return Math.max(tex / QUALITY, geo / RELIEF);
}
const kidsQuiet = (t, k) => t.kids.every(kid => kid.pk !== k - 1 || (!kid.split && k - kid.since > DW));
function walk(t, k, rec, held) {
  const dist = nearDist(t);
  if (!inView(t, dist)) return;
  const fresh = t.pk !== k - 1; t.pk = k;
  const px = t.L >= MAX_L || !hosted.has(`${t.L}/${t.row}/${t.col}`) ? 0 : t.L < BASE_L ? Infinity : needOf(t, dist);
  if (fresh) { t.split = !held && px > 1; t.merge = -1; t.since = -1e9; t.born = -9; }                // just came into view: take the right level straight away
  else if (!held) {
    if (!t.split) { if (px > 1 && k - t.since > DW) { t.split = true; t.justSplit = k; } }             // split: the children fade in from this tile
    else if (t.merge < 0) { if (px < HYST && kidsQuiet(t, k)) t.merge = k; }                            // merge: the children fade back to this tile first
    else if (k - t.merge >= DW) { t.split = false; t.merge = -1; t.since = k; for (const kid of t.kids) if (kid.cur && kid.cur.b === k - 1) kid.cur.down = true; }
  }
  if (t.split) {
    const born = t.justSplit === k, hold = held || born || t.merge >= 0;
    for (const kid of t.children()) {
      if (born) { kid.pk = k - 1; kid.split = false; kid.merge = -1; kid.since = k; kid.born = k; }
      walk(kid, k, rec, hold);
    }
  } else {
    let c = t.cur;
    if (!c || c.b !== k - 1) c = t.cur = { tile: t, a: k, b: k, up: t.born === k, down: false, seen: false }; else c.b = k;
    if (rec) rec.push(c);
  }
}
const sunThen = V3(); let standIns = new Set();
let planning = 0;                                  // a window that changes shape again starts the plan again: only the newest goes on
async function makePlan(mine, dry = false) {        // dry: work the plan out and say how many textures it would hold, but keep the old plan
  sim.copy(camera); PXK = viewH * Math.min(devicePixelRatio, 1.25) / (2 * Math.tan(camera.fov * D2R / 2));
  for (const tl of allTiles()) { tl.resetPlan(); tl.needsParent = false; }
  const lv = Array.from({ length: K }, () => []);
  let k = 0;                                       // fly it three times: once to settle, once to record, and on until everything recorded has ended
  for (; k < 3 * K; k++) {
    if (k >= 2 * K && !lv[K - 1].some(c => c.b >= k - 1)) break;
    prepSim((k % K) * DT);
    const rec = k >= K && k < 2 * K ? lv[k - K] : null;
    for (const r of ROOTS) walk(r, k, rec, false);
    await rest(); if (mine !== planning) return 0;
  }
  const en = Array.from({ length: K }, () => new Set()), tiles = new Set();
  for (let s = 0; s < K; s++) for (const c of lv[s]) {
    if (c.seen) continue; c.seen = true;
    const tl = c.tile; tiles.add(tl);
    if (c.up || c.down) tl.needsParent = true;
    const from = c.a - DW - PRE, to = Math.min(c.b + 1 + DW, from + K - 1);
    for (let j = from; j <= to; j++) en[mod(j, K)].add(tl);
  }
  const bases = new Set(); for (const tl of tiles) { let b = tl; while (b.L > BASE_L && b.parent) b = b.parent; bases.add(b); }       // held all lap, so they count against the budget too (v5)
  if (dry) return Math.max(...en.map(s => { let n = s.size; for (const b of bases) if (!s.has(b)) n++; return n; }));
  leavesAt = lv; ensureAt = en; planned = true; planStamp++;
  for (const b of bases) if (!b.base) { b.base = true; if (b.state === 'loaded') b.ensureTex(); }       // coarse tiles kept at hand in case a finer one is late
  standIns = bases;
  // a tile drawn only in broad daylight never shows its lights, so they are not downloaded (the shader lights them where dot < .20)
  for (let s = 0; s < K; s++) { sunAt(s * DT, sunThen); for (const { tile } of lv[s]) if (tile.center.dot(sunThen) / tile.center.length() < .25 + Math.sin(tile.s * .71 * D2R)) tile.dark = true; }
  for (const tl of tiles) if (tl.needsParent) tl.tryLink();
  queueTiles();
}
// the tiles in the order the film needs them, from where it is now. They are asked for as it plays, AHEAD seconds before: someone who
// looks for ten seconds downloads the tiles for those ten seconds and a little more, not the whole lap's
const AHEAD = 18; let queue = [], queued = 0;
function queueTiles() {
  const from = Math.floor(t / DT), seen = new Set(standIns); queue = [...standIns].map(tl => [tl, played]); queued = 0;
  for (let j = 0; j < K; j++) for (const tl of ensureAt[(from + j) % K]) if (!seen.has(tl)) { seen.add(tl); queue.push([tl, played + j * DT]); }
}
function askAhead(seconds = AHEAD) {
  for (; queued < queue.length && queue[queued][1] <= played + seconds; queued++) {
    const [tl, at] = queue[queued]; tl.request(at); if (tl.needsParent) tl.parent.request(at);
  }
}
const TEX_BUDGET = 225, ASKED = { q: QUALITY, reach: REACH, relief: RELIEF };     // the most textures held at once, counting the stand-ins
async function fitPlan() {
  const mine = ++planning;
  QUALITY = ASKED.q; REACH = ASKED.reach; RELIEF = ASKED.relief;
  let steps = 0;
  while (await makePlan(mine, true) > TEX_BUDGET && steps < 14) { steps++; RELIEF *= 1.3; if (steps > 2) REACH = Math.max(.2, REACH * .85); if (steps > 5) QUALITY *= 1.1; }
  await makePlan(mine);
}
let prevWant = new Set(), curStep = -1, syncStamp = -1;
function syncTextures(k) {
  const want = ensureAt[k];
  for (const tl of prevWant) if (!want.has(tl) && !tl.base) tl.drop();
  for (const tl of live) if (!want.has(tl) && !tl.base) tl.drop();
  for (const tl of want) tl.ensureTex();
  prevWant = want;
}
const shown = [], blocked = new Set();
function drawTiles(tt) {
  const f = tt / DT, k = Math.min(K - 1, Math.floor(f)), fu = K + f;
  if (k !== curStep || syncStamp !== planStamp) { curStep = k; syncStamp = planStamp; syncTextures(k); }
  for (const m of shown) m.visible = false; shown.length = 0; blocked.clear();
  const list = leavesAt[k];
  for (const c of list) if (!c.tile.mesh) { const a = c.tile.readyAncestor(); if (a) blocked.add(a); }      // a late tile: its nearest loaded ancestor stands in
  for (const c of list) {
    const tl = c.tile; if (!tl.mesh || (blocked.size && tl.under(blocked))) continue;
    let m = 1;
    if (c.up) m = Math.min(m, smooth(0, 1, (fu - c.a) / DW));
    if (c.down) m = Math.min(m, 1 - smooth(0, 1, (fu - (c.b + 1 - DW)) / DW));
    const par = tl.parent, un = tl.mesh.material.uniforms;
    if (m < 1 && !(tl.linked && par && par.tex)) m = 1;
    un.morph.value = m; un.mapP.value = m < 1 ? par.tex : tl.tex;
    tl.mesh.visible = true; shown.push(tl.mesh);
  }
  for (const a of blocked) if (!a.under(blocked)) { const un = a.mesh.material.uniforms; un.morph.value = 1; un.mapP.value = a.tex; a.mesh.visible = true; shown.push(a.mesh); }
}

const PRESCOTT = [44.7120, -75.5185], OGDENSBURG = [44.6942, -75.4863];
const BRIDGE_MID = [44.7317, -75.4592];
const WH = { pre: [44.7312, -75.4985], ogd: [44.6866, -75.4672] }, WH_BRG = { pre: 58, ogd: 18 };
const SYR = [43.1112, -76.1063], YOW = [45.3225, -75.6692];
const HUB = { us: { air: SYR, rwy: 88, airKey: 'syr', roadKey: 'ogd' }, ca: { air: YOW, rwy: 127, airKey: 'yow', roadKey: 'pre' } };
const DEST = {
  nyc: ['New York', 'NY', 40.713, -74.006], bos: ['Boston', 'MA', 42.360, -71.059], phl: ['Philadelphia', 'PA', 39.953, -75.165],
  bal: ['Baltimore', 'MD', 39.290, -76.612], alb: ['Albany', 'NY', 42.653, -73.756], btv: ['Burlington', 'VT', 44.476, -73.212],
  pwm: ['Portland', 'ME', 43.661, -70.255], ric: ['Richmond', 'VA', 37.541, -77.436], ral: ['Raleigh', 'NC', 35.780, -78.639],
  clt: ['Charlotte', 'NC', 35.227, -80.843], atl: ['Atlanta', 'GA', 33.749, -84.388], bna: ['Nashville', 'TN', 36.163, -86.781],
  buf: ['Buffalo', 'NY', 42.886, -78.878], pit: ['Pittsburgh', 'PA', 40.441, -79.996], cle: ['Cleveland', 'OH', 41.499, -81.694],
  cmh: ['Columbus', 'OH', 39.961, -82.999], ind: ['Indianapolis', 'IN', 39.768, -86.158], det: ['Detroit', 'MI', 42.360, -83.070],
  chi: ['Chicago', 'IL', 41.878, -87.630], mia: ['Miami', 'FL', 25.762, -80.192], msp: ['Minneapolis', 'MN', 44.978, -93.265],
  dal: ['Dallas', 'TX', 32.777, -96.797], den: ['Denver', 'CO', 39.739, -104.990], phx: ['Phoenix', 'AZ', 33.448, -112.074],
  sea: ['Seattle', 'WA', 47.606, -122.332], lax: ['Los Angeles', 'CA', 34.052, -118.244], hou: ['Houston', 'TX', 29.760, -95.370],
  mco: ['Orlando', 'FL', 28.538, -81.379], msy: ['New Orleans', 'LA', 29.951, -90.072], mem: ['Memphis', 'TN', 35.149, -90.049],
  stl: ['St. Louis', 'MO', 38.627, -90.199], mci: ['Kansas City', 'MO', 39.100, -94.578], slc: ['Salt Lake City', 'UT', 40.761, -111.891],
  sfo: ['San Francisco', 'CA', 37.775, -122.419], las: ['Las Vegas', 'NV', 36.170, -115.140],
  ott: ['Ottawa', 'ON', 45.421, -75.697], mtl: ['Montréal', 'QC', 45.502, -73.567], yqb: ['Québec City', 'QC', 46.814, -71.208],
  sag: ['Saguenay', 'QC', 48.428, -71.068], tor: ['Toronto', 'ON', 43.653, -79.383], lon: ['London', 'ON', 42.984, -81.245],
  sud: ['Sudbury', 'ON', 46.491, -80.993], ssm: ['Sault Ste. Marie', 'ON', 46.522, -84.346], tmn: ['Timmins', 'ON', 48.477, -81.330],
  tby: ['Thunder Bay', 'ON', 48.381, -89.248], ywg: ['Winnipeg', 'MB', 49.895, -97.138], yqr: ['Regina', 'SK', 50.445, -104.619],
  yyc: ['Calgary', 'AB', 51.045, -114.057], yeg: ['Edmonton', 'AB', 53.546, -113.494], yvr: ['Vancouver', 'BC', 49.261, -123.114],
  yqm: ['Moncton', 'NB', 46.088, -64.778], yhz: ['Halifax', 'NS', 44.649, -63.575], yxe: ['Saskatoon', 'SK', 52.133, -106.670],
  yyt: ["St. John's", 'NL', 47.561, -52.713], yzf: ['Yellowknife', 'NT', 62.454, -114.372], yxy: ['Whitehorse', 'YT', 60.721, -135.057],
  yfb: ['Iqaluit', 'NU', 63.749, -68.517], hea: ['Hearst', 'ON', 49.692, -83.673], yuy: ['Rouyn-Noranda', 'QC', 48.236, -79.023],
  yvo: ["Val-d'Or", 'QC', 48.097, -77.783], ymt: ['Chibougamau', 'QC', 49.913, -74.379], yrd: ['Radisson', 'QC', 53.793, -77.617],
};
// Trucks follow real roads (roads.js, from OpenStreetMap via a router): over the Ogdensburg-Prescott International Bridge; to and from
// Ogdensburg on roads kept inside the US, to and from Prescott on roads kept inside Canada. v12: every road carries two lines — one in to
// the warehouse, one out of it — and when each truck sets off is worked out from the story in buildStory (v5-v11: a time per road here).
const TRUCKS = {
  us: ['alb', 'btv', 'nyc', 'bos', 'pwm', 'chi', 'bal', 'buf', 'phl', 'pit', 'ric', 'cle', 'det', 'ral', 'cmh', 'clt', 'ind', 'bna', 'atl'],
  ca: ['ott', 'mtl', 'tor', 'yqb', 'lon', 'sud', 'ssm', 'tmn', 'tby', 'ywg', 'yqr', 'yeg', 'yyc', 'yvr', 'hea', 'yuy', 'yvo', 'ymt', 'yrd', 'sag', 'yqm', 'yhz'],
};
const AIRPORT = {
  syr: { hub: 'us', ll: SYR, rwy: 88, name: 'Syracuse airport, NY', main: true },
  yow: { hub: 'ca', ll: YOW, rwy: 127, name: 'Ottawa airport, ON', main: true },
  alb: { hub: 'us', ll: AIRPORTS2.alb, rwy: 0, name: 'Albany airport, NY' },
  buf: { hub: 'us', ll: AIRPORTS2.buf, rwy: 50, name: 'Buffalo airport, NY' },
  yul: { hub: 'ca', ll: AIRPORTS2.yul, rwy: 45, name: 'Montréal airport, QC' },
  yyz: { hub: 'ca', ll: AIRPORTS2.yyz, rwy: 55, name: 'Toronto airport, ON' },
};
const AIR_KEYS = Object.keys(AIRPORT), ALL_AIR_ROADS = { ...AIR_ROADS, ...AIR_ROADS2 };
const FLIGHTS = {
  syr: ['nyc', 'atl', 'chi', 'clt', 'bna', 'phl', 'mia', 'det', 'msp', 'dal', 'den', 'phx', 'sea', 'lax', 'hou', 'mco', 'msy', 'mem', 'stl', 'mci', 'slc', 'sfo', 'las'],
  yow: ['ywg', 'yhz', 'tor', 'yyc', 'yvr', 'yeg', 'yqr', 'yxe', 'yyt', 'yfb', 'yzf', 'yxy'],
  alb: ['atl', 'mco', 'chi'], buf: ['den', 'dal', 'mco'], yul: ['yvr', 'yhz', 'yyc'], yyz: ['yvr', 'ywg', 'yeg'],
};

// ---------- paths ----------
const qTmp = new THREE.Quaternion(), qId = new THREE.Quaternion();
class Path {
  constructor(pts) {
    this.pts = pts; this.cum = [0];
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    this.total = this.cum[this.cum.length - 1];
  }
  at(f, out = V3()) {
    const s = clamp(f) * this.total, c = this.cum;
    let lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
    const k = c[hi] > c[lo] ? (s - c[lo]) / (c[hi] - c[lo]) : 0;
    return out.copy(this.pts[lo]).lerp(this.pts[hi], k);
  }
  fracNear(p) { let best = 0, bd = Infinity; this.pts.forEach((q, i) => { const d = q.distanceTo(p); if (d < bd) { bd = d; best = i; } }); return this.cum[best] / this.total; }
  // v8: the ground's side slope at each point (rise per km to the right of the way the path runs), kept with its running total
  // along the path, so it can be averaged over any stretch
  setSide(side) {
    this.side = side; const c = this.sideCum = new Float64Array(side.length);
    for (let i = 1; i < side.length; i++) c[i] = c[i - 1] + (side[i] + side[i - 1]) / 2 * (this.cum[i] - this.cum[i - 1]);
  }
  sideInt(s) {
    const c = this.cum; let lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
    const k = c[hi] > c[lo] ? (s - c[lo]) / (c[hi] - c[lo]) : 0, a = this.side[lo], b = a + (this.side[hi] - a) * k;
    return this.sideCum[lo] + (a + b) / 2 * (s - c[lo]);
  }
  // v8: the average rise along the path (per km) and the average side slope, over s-w to s+w km — what a vehicle that long sits on
  grade(s, w, out) {
    const a = clamp(s - w, 0, this.total), b = clamp(s + w, 0, this.total); out[0] = out[1] = 0; if (b - a < 1e-6) return out;
    out[0] = (this.at(b / this.total, gB).length() - this.at(a / this.total, gA).length()) / (b - a);
    if (this.side) out[1] = (this.sideInt(b) - this.sideInt(a)) / (b - a);
    return out;
  }
}
const gA = V3(), gB = V3();
// v8: for each point of a road, the points 1 km either side of it (right, then left), to measure the ground's side slope
function sidePoints(pts, d = 1) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], c = Math.cos(pts[i][0] * D2R);
    let e = (b[1] - a[1]) * c, n = b[0] - a[0]; const l = Math.hypot(e, n) || 1; e /= l; n /= l;      // the way the road runs (east, north)
    out.push([pts[i][0] - e * d / 111.2, pts[i][1] + n * d / (111.2 * c)], [pts[i][0] + e * d / 111.2, pts[i][1] - n * d / (111.2 * c)]);
  }
  return out;
}
function slerpUnit(a, b, u) { qTmp.setFromUnitVectors(a, b); return a.clone().applyQuaternion(qId.clone().slerp(qTmp, u)); }
function roadLL(wps, stepKm) {                     // waypoints -> closely spaced [lat, lon] points along the great circles between them
  const out = [];
  for (let i = 0; i < wps.length - 1; i++) {
    const a = ll(wps[i][0], wps[i][1]).normalize(), b = ll(wps[i + 1][0], wps[i + 1][1]).normalize(), n = Math.max(1, Math.ceil(a.angleTo(b) * R / stepKm));
    for (let k = 0; k < n; k++) out.push(toLatLon(slerpUnit(a, b, k / n)));
  }
  out.push(wps[wps.length - 1].slice(0, 2)); return out;
}
const fU = V3(), fN = V3(), fE = V3();
function toXY(o, p) { frameAt(o, fU, fN, fE); const k = R / p.dot(fU); return [p.dot(fE) * k, p.dot(fN) * k]; }               // a gnomonic map around o
function fromXY(o, x, y) { frameAt(o, fU, fN, fE); return fU.clone().multiplyScalar(R).addScaledVector(fE, x).addScaledVector(fN, y).normalize(); }
const bez = (p0, p1, p2, p3, u) => { const v = 1 - u; return [0, 1].map(i => v * v * v * p0[i] + 3 * v * v * u * p1[i] + 3 * v * u * u * p2[i] + u * u * u * p3[i]); };
const unitDir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const runwayEnd = (hdg, rwy) => (mod(hdg - rwy, 360) < 90 || mod(hdg - rwy, 360) > 270 ? rwy : rwy + 180) * D2R;      // the runway direction nearer a heading (degrees in, radians out)
// hub: 'from' (outbound: the hub is where it starts) or 'to' (inbound: the hub is where it lands); rwy: the hub's runway line; side: which way the far-end curve goes
// v13: vias — points the cruise passes on its way (to keep it on its own side of the border, below): the cruise runs along the great
// circles between them, its corners rounded off over about a fifth of the shorter leg
function flightPath(from, to, h0, h1, hub, rwy, side = 1, vias = []) {
  const a = ll(from[0], from[1]).normalize(), b = ll(to[0], to[1]).normalize(), V = vias.map(v => ll(v[0], v[1]).normalize());
  const a2 = V.length ? V[0] : b, b2 = V.length ? V[V.length - 1] : a, D1 = a.angleTo(a2) * R, D2 = b2.angleTo(b) * R, D = D1;
  const dep = Math.min(110, D1 * .25), arr = Math.min(80, D2 * .2), qa = slerpUnit(a, a2, dep / D1), qa2 = slerpUnit(a, a2, (dep + 2) / D1), qb = slerpUnit(b2, b, 1 - arr / D2), qb2 = slerpUnit(b2, b, 1 - (arr - 2) / D2);
  const units = [];
  {                                                // departure: along the runway, then a smooth turn onto the great circle
    const A3 = toXY(a, qa), g = unitDir(A3, toXY(a, qa2)), course = Math.atan2(g[0], g[1]);
    const hd = hub === 'from' ? runwayEnd(course / D2R, rwy) : course + side * 40 * D2R;
    const A1 = [Math.sin(hd) * 28, Math.cos(hd) * 28], A2 = [A3[0] - g[0] * 40, A3[1] - g[1] * 40];
    for (let k = 0; k < 48; k++) { const [x, y] = bez([0, 0], A1, A2, A3, k / 48); units.push(fromXY(a, x, y)); }
  }
  if (!V.length) for (let k = 0; k < 180; k++) units.push(slerpUnit(qa, qb, k / 180));          // the cruise, on the great circle
  else {                                           // v13: through the vias — great circles every ~4 km, then the corners rounded
    const knots = [qa, ...V, qb], raw = [];
    for (let j = 0; j < knots.length - 1; j++) { const m = Math.max(2, Math.ceil(knots[j].angleTo(knots[j + 1]) * R / 4)); for (let k = 0; k < m; k++) raw.push(slerpUnit(knots[j], knots[j + 1], k / m)); }
    raw.push(qb.clone());
    let minLeg = Infinity; for (let j = 0; j < knots.length - 1; j++) minLeg = Math.min(minLeg, knots[j].angleTo(knots[j + 1]) * R);
    const w = Math.max(2, Math.round(Math.min(160, .4 * minLeg) / 4)), sm = V3();
    for (let i = 0; i < raw.length; i++) { const k = Math.min(w, i, raw.length - 1 - i); sm.set(0, 0, 0); for (let j = -k; j <= k; j++) sm.add(raw[i + j]); units.push(sm.clone().normalize()); }
    units.pop();
  }
  {                                                // arrival: off the great circle and round onto a final approach
    const B0 = toXY(b, qb), g = unitDir(B0, toXY(b, qb2)), course = Math.atan2(g[0], g[1]);
    const hf = hub === 'to' ? runwayEnd(course / D2R, rwy) : course + side * 40 * D2R, f = [Math.sin(hf), Math.cos(hf)];
    const B1 = [B0[0] + g[0] * 30, B0[1] + g[1] * 30], B2 = [-f[0] * 18, -f[1] * 18];
    for (let k = 0; k <= 40; k++) { const [x, y] = bez(B0, B1, B2, [0, 0], k / 40); units.push(fromXY(b, x, y)); }
  }
  const cum = [0]; for (let i = 1; i < units.length; i++) cum.push(cum[i - 1] + units[i].angleTo(units[i - 1]) * R);
  // Its height: on the ground at each end (at a hub, inside its dot), then a gentle climb over the first 18 km to 0.3 km clear
  // of the ground plus the cruise's arc. (v5 began 0.3 km up and climbed at once, so close up its lines started above the dot.)
  const L = cum[cum.length - 1], H = Math.min(22, (V.length ? L : D) * 0.02);
  return new Path(units.map((p, i) => { const u = cum[i] / L, lift = Math.pow(Math.sin(PI * u), 0.6), climb = smoother(0.4, 18, Math.min(cum[i], L - cum[i])); return p.multiplyScalar(R + h0 + (h1 - h0) * u + 0.03 + (0.27 + H * lift) * climb); }));
}
const BORDER_KM = 5;
const GATES = {
  us: [[41.75, -80.60], [41.35, -82.40], [41.60, -83.90], [42.55, -78.95], [44.50, -92.00], [46.90, -100.50], [47.40, -110.00]],
  ca: [[47.95, -69.40], [48.10, -68.30], [47.35, -66.40], [46.40, -81.00], [48.10, -84.90], [48.85, -89.60], [49.80, -94.50]],
};
function flightFails(path, country, from, to) {
  const P = path.total, q = V3(), A = ll(from[0], from[1]), B = ll(to[0], to[1]);
  for (let s = 0; s <= P; s += 3) {
    path.at(s / P, q); const [la, lo] = toLatLon(q), wrong = inCanada(la, lo) !== (country === 'ca'), k = borderKm(la, lo);
    if (wrong && k > 1) return true;
    if (k < BORDER_KM && q.distanceTo(A) > 35 && q.distanceTo(B) > 35) return true;
  }
  return false;
}
function planFlight(from, to, country, rwy, side) {
  // fewest gates first (none, one, two, three, each set taken in order of distance from the airport); within the fewest that work, the
  // shortest. Each flight takes the gates a little further from the border than the next (0-0.5° of latitude, by where it is going), so
  // flights sharing a gate fan out through it rather than all crossing one point
  const jit = (((to[0] * 7.31 + to[1] * 3.17) % 1) + 1) % 1 * .5 * (country === 'ca' ? 1 : -1);
  const G = GATES[country].map(g => [g[0] + jit, g[1]]), dA = g => Math.hypot(g[0] - from[0], (g[1] - from[1]) * Math.cos(from[0] * D2R)), S = G.slice().sort((a, b) => dA(a) - dA(b));
  const levels = [[[]], S.map(g => [g]), [], []];
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) { levels[2].push([S[i], S[j]]); for (let k = j + 1; k < S.length; k++) levels[3].push([S[i], S[j], S[k]]); }
  for (const tries of levels) {
    let best = null;
    for (const v of tries) for (const sd of [side, -side]) {
      const p = flightPath(from, to, 0, 0, 'from', rwy, sd, v);
      if (best && p.total >= best.len) continue;
      if (!flightFails(p, country, from, to)) best = { vias: v, side: sd, len: p.total };
    }
    if (best) return best;
  }
  return { vias: [], side, len: -1, failed: true };
}

function colored(g, hex) {
  if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv');
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
const box = (sx, sy, sz, x, y, z, hex) => colored(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), hex);
const cylZ = (r, w, x, y, z, hex, seg = 14) => colored(new THREE.CylinderGeometry(r, r, w, seg).rotateX(PI / 2).translate(x, y, z), hex);             // an axle-wise cylinder (a wheel)
const cylX = (rFront, rBack, len, x, y, z, hex, seg = 16) => colored(new THREE.CylinderGeometry(rFront, rBack, len, seg).rotateZ(-PI / 2).translate(x, y, z), hex);
const cylY = (r, len, x, y, z, hex, seg = 8) => colored(new THREE.CylinderGeometry(r, r, len, seg).translate(x, y, z), hex);
const slab = (pts, th, y) => colored(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))), { depth: th, bevelEnabled: false }).rotateX(PI / 2).translate(0, y, 0), 0);   // a flat plate lying level, [x, z] points; recoloured by the caller
const recolor = (g, hex) => { const c = new THREE.Color(hex), a = g.attributes.color.array; for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; } return g; };
const ext = (pts, depth, hex, bevel = 0, z = 0) => colored(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))), { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 }).translate(0, 0, z - depth / 2), hex);   // a side profile, [x, y] points, extruded across
const lathe = (prof, hex, seg = 18) => colored(new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[1], p[0])), seg).rotateZ(-PI / 2), hex);   // [x, radius] pairs from tail to nose, turned about the X axis
const WHITE = 0xEDF2F8, RED = 0xE42C24, DARK = 0x1B1F27, TYRE = 0x0E0F12, GLASS = 0x0F1B2B, STEEL = 0xB9C2CE, WING = 0xD6DEE9, CHROME = 0xDCE3EB, GREY = 0x596171, PALE = 0xC9D1DC;
// model space: +X forward, +Y up, +Z to the right; one unit long; wheels on y = 0
const TRUCK_WHEEL_R = .030, TRUCK_AXLES1 = [.415], TRUCK_AXLES2 = [.11, .05, -.37, -.425];      // the steer axle; the drive and trailer axles (twin tyres)
function truckGeo() {
  // a conventional tractor (long bonnet, high-roof sleeper) and a van trailer
  const cab = [[.155, .072], [.155, .262], [.215, .267], [.283, .263], [.303, .252], [.317, .236], [.347, .173], [.364, .166], [.468, .149], [.490, .138], [.500, .116], [.502, .078], [.492, .068]];
  const screen = [[.3262, .2342], [.3514, .1812], [.3541, .1825], [.3289, .2355]];               // the windscreen, just proud of the cab's sloping front
  const side = [[.282, .176], [.338, .176], [.316, .229], [.284, .231]];                         // the door windows, along the windscreen's slope
  return mergeGeometries([
    box(.635, .186, .160, -.1825, .159, 0, WHITE),                                                // the trailer (its sides carry the SFI panel, drawn separately)
    box(.639, .008, .164, -.1825, .253, 0, STEEL), box(.639, .010, .164, -.1825, .066, 0, GREY),  // roof and bottom rails
    box(.008, .190, .166, .131, .159, 0, STEEL), box(.008, .190, .166, -.496, .159, 0, STEEL),    // corner posts
    box(.003, .176, .140, -.5015, .160, 0, PALE), box(.0035, .176, .004, -.503, .160, 0, GREY),   // the rear doors and their seam
    box(.30, .026, .004, -.155, .043, .077, DARK), box(.30, .026, .004, -.155, .043, -.077, DARK), // side skirts
    box(.56, .010, .06, -.19, .057, 0, DARK),                                                     // the trailer's frame
    box(.012, .040, .012, -.03, .040, .05, GREY), box(.012, .040, .012, -.03, .040, -.05, GREY),  // landing legs
    box(.010, .010, .150, -.490, .028, 0, DARK), box(.008, .03, .008, -.488, .043, .055, DARK), box(.008, .03, .008, -.488, .043, -.055, DARK),   // rear guard
    box(.004, .034, .030, -.462, .028, .058, DARK), box(.004, .034, .030, -.462, .028, -.058, DARK),   // mudflaps
    box(.42, .020, .06, .29, .052, 0, DARK), box(.07, .008, .10, .085, .064, 0, DARK),            // chassis rails, fifth wheel
    ext(cab, .136, RED, .007), ext(screen, .128, GLASS), ext(side, .154, GLASS),                  // cab, sleeper and bonnet in one rounded shape; glass
    box(.020, .006, .148, .318, .247, 0, DARK),                                                   // sun visor
    box(.007, .058, .094, .505, .100, 0, CHROME),                                                 // grille, with three dark bars
    box(.003, .004, .082, .5085, .086, 0, DARK), box(.003, .004, .082, .5085, .100, 0, DARK), box(.003, .004, .082, .5085, .114, 0, DARK),
    box(.016, .022, .158, .503, .060, 0, CHROME),                                                 // bumper
    cylX(.020, .020, .075, .245, .060, .081, CHROME, 12), cylX(.020, .020, .075, .245, .060, -.081, CHROME, 12),   // fuel tanks
    box(.040, .030, .012, .315, .060, .081, DARK), box(.040, .030, .012, .315, .060, -.081, DARK),                 // steps
    cylY(.0075, .240, .143, .180, .068, CHROME), cylY(.0075, .240, .143, .180, -.068, CHROME),                     // exhaust stacks
    box(.012, .030, .006, .333, .205, .088, DARK), box(.012, .030, .006, .333, .205, -.088, DARK),                 // mirrors
    box(.004, .004, .018, .333, .214, .079, DARK), box(.004, .004, .018, .333, .214, -.079, DARK),
    box(.004, .032, .030, .012, .028, .058, DARK), box(.004, .032, .030, .012, .028, -.058, DARK),                 // the tractor's mudflaps
  ]);
}
const truckLightGeo = () => mergeGeometries([
  box(.006, .014, .024, .506, .088, .058, 0xFFF3C4), box(.006, .014, .024, .506, .088, -.058, 0xFFF3C4),         // headlights
  box(.006, .018, .028, -.5045, .092, .062, 0xFF2A1A), box(.006, .018, .028, -.5045, .092, -.062, 0xFF2A1A),     // tail lights
  ...[-.025, 0, .025].map(z => box(.008, .005, .010, .290, .269, z, 0xFFB020)),                                  // amber markers on the roof
]);
function wheelGeo(twin) {            // one axle's wheels, turning about the axle (model Z); three dark spokes on each pale rim, so the turning shows
  const w = twin ? .048 : .026, zc = twin ? .058 : .060, parts = [];
  for (const s of [-1, 1]) {
    const face = s * (zc + w / 2);
    parts.push(cylZ(TRUCK_WHEEL_R, w, 0, 0, s * zc, TYRE, 18), cylZ(.020, .003, 0, 0, face + s * .0012, STEEL, 16), cylZ(.007, .004, 0, 0, face + s * .0028, DARK, 10));
    for (let k = 0; k < 3; k++) parts.push(colored(new THREE.BoxGeometry(.013, .0045, .002).translate(.0125, 0, 0).rotateZ(k * 2 * PI / 3).translate(0, 0, face + s * .0032), DARK));
  }
  return mergeGeometries(parts);
}
// the trailer's sides: white, a red stripe, and SFI's logo on its navy (the page's own logo file)
const TRAILER_TEX = (() => {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 290; const g = c.getContext('2d');
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = ANISO;
  const paint = img => {
    g.fillStyle = '#EDF2F8'; g.fillRect(0, 0, 1024, 290);
    g.fillStyle = '#E42C24'; g.fillRect(0, 252, 1024, 14);
    g.fillStyle = '#0B1530'; g.beginPath(); g.roundRect(150, 40, 724, 190, 18); g.fill();
    if (img) { const w = 620, h = w * img.height / img.width; g.drawImage(img, 512 - w / 2, 135 - h / 2, w, h); }
    else { g.fillStyle = '#fff'; g.font = '700 130px "Space Grotesk", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SFI', 512, 140); }
    tx.needsUpdate = true;
  };
  paint(null);
  const img = new Image(); img.onload = () => paint(img); img.src = logoFile;
  return tx;
})();
const panelGeo = () => mergeGeometries([new THREE.PlaneGeometry(.60, .168).translate(-.1825, .160, .0812), new THREE.PlaneGeometry(.60, .168).rotateY(PI).translate(-.1825, .160, -.0812)]);   // reads front-wards on both sides
function jetGeo() {                  // a twin-jet freighter: low swept wings, two engines under them, winglets
  return mergeGeometries([
    lathe([[-.505, 0], [-.50, .006], [-.47, .015], [-.42, .027], [-.34, .041], [-.26, .050], [-.18, .054], [.33, .054], [.38, .051], [.42, .046], [.45, .039], [.47, .031], [.485, .022], [.495, .012], [.50, 0]], WHITE),
    box(.50, .009, .1095, .075, .012, 0, RED),                                                    // a red cheatline along each side
    box(.032, .010, .066, .447, .030, 0, GLASS),                                                  // flight deck windows
    box(.17, .016, .078, 0, -.046, 0, PALE),                                                      // wing-to-body fairing
    recolor(slab([[.12, .05], [-.12, .48], [-.175, .48], [-.10, .05]], .012, -.024), WING),
    recolor(slab([[.12, -.05], [-.10, -.05], [-.175, -.48], [-.12, -.48]], .012, -.024), WING),
    ext([[-.125, -.030], [-.160, .025], [-.185, .025], [-.178, -.030]], .006, WING, 0, .48), ext([[-.125, -.030], [-.160, .025], [-.185, .025], [-.178, -.030]], .006, WING, 0, -.48),   // winglets
    ...[.165, -.165].flatMap(z => [
      cylX(.034, .027, .15, .085, -.072, z, PALE), cylX(.028, .028, .004, .1615, -.072, z, DARK),                    // nacelle, fan face
      colored(new THREE.ConeGeometry(.011, .022, 10).rotateZ(-PI / 2).translate(.168, -.072, z), WHITE),            // spinner
      cylX(.017, .007, .03, -.005, -.072, z, GREY, 10), box(.09, .012, .005, .07, -.034, z, WING),                  // exhaust cone, pylon
    ]),
    recolor(slab([[-.33, .02], [-.44, .19], [-.48, .19], [-.45, .02]], .009, .022), WING), recolor(slab([[-.33, -.02], [-.45, -.02], [-.48, -.19], [-.44, -.19]], .009, .022), WING),   // tailplane
    ext([[-.31, .035], [-.43, .22], [-.485, .22], [-.47, .03]], .012, RED),                       // the fin
  ]);
}
const jetLightGeo = () => mergeGeometries([box(.012, .008, .012, -.165, -.026, .483, 0x35FF7A), box(.012, .008, .012, -.165, -.026, -.483, 0xFF3B2F), box(.010, .010, .010, -.507, .006, 0, 0xFFFFFF)]);
function propGeo() {                 // a twin turboprop freighter: a high straight wing, engines under it, a T-tail
  return mergeGeometries([
    lathe([[-.505, 0], [-.50, .005], [-.47, .014], [-.42, .024], [-.36, .033], [-.28, .041], [-.20, .044], [.38, .044], [.42, .041], [.45, .036], [.47, .030], [.485, .022], [.495, .012], [.50, 0]], WHITE),
    box(.56, .008, .0895, .09, .004, 0, RED),                                                     // cheatline
    box(.030, .010, .058, .432, .026, 0, GLASS),                                                  // flight deck windows
    box(.15, .022, .074, .02, .044, 0, WHITE), box(.14, .024, .092, .02, -.030, 0, PALE),         // wing root fairing; the landing gear's fairings
    recolor(slab([[.09, .03], [.055, .53], [.005, .53], [-.035, .03]], .012, .058), WING), recolor(slab([[.09, -.03], [-.035, -.03], [.005, -.53], [.055, -.53]], .012, .058), WING),
    cylX(.022, .016, .20, .07, .030, .135, WHITE, 14), cylX(.022, .016, .20, .07, .030, -.135, WHITE, 14),       // engine nacelles
    ext([[-.30, .036], [-.42, .205], [-.465, .205], [-.455, .03]], .011, RED),                    // the fin
    recolor(slab([[-.415, .006], [-.445, .13], [-.475, .13], [-.47, .006]], .008, .213), WING), recolor(slab([[-.415, -.006], [-.47, -.006], [-.475, -.13], [-.445, -.13]], .008, .213), WING),   // tailplane on top
  ]);
}
const propLightGeo = () => mergeGeometries([box(.012, .008, .012, .025, .052, .533, 0x35FF7A), box(.012, .008, .012, .025, .052, -.533, 0xFF3B2F), box(.010, .010, .010, -.47, .212, 0, 0xFFFFFF)]);
function bladesGeo() {               // four propeller blades and the spinner, turning about the model X axis
  const parts = [colored(new THREE.ConeGeometry(.012, .03, 12).rotateZ(-PI / 2).translate(.012, 0, 0), WHITE)];
  for (let k = 0; k < 4; k++) parts.push(colored(new THREE.BoxGeometry(.004, .086, .015).rotateY(.45).translate(0, .053, 0).rotateX(k * PI / 2), DARK));
  return mergeGeometries(parts);
}

const bodyMat = new THREE.MeshPhongMaterial({ vertexColors: true, transparent: true, shininess: 48, specular: 0x2c323c });   // "transparent" only so they are drawn after the route lines
const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true });
function inst(geo, mat, n, order) { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; m.renderOrder = order; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); overlay.add(m); return m; }
const MAXT = 200, MAXP = 140;                      // v5: every route both ways (v4: 64, 48)
const truckBody = inst(truckGeo(), bodyMat, MAXT, 7), truckLights = inst(truckLightGeo(), lightMat, MAXT, 8);
const truckLogo = inst(panelGeo(), new THREE.MeshPhongMaterial({ map: TRAILER_TEX, transparent: true, shininess: 30, specular: 0x1c2026 }), MAXT, 7);
const wheels1 = inst(wheelGeo(false), bodyMat, MAXT * TRUCK_AXLES1.length, 7), wheels2 = inst(wheelGeo(true), bodyMat, MAXT * TRUCK_AXLES2.length, 7);
const jetBody = inst(jetGeo(), bodyMat, MAXP, 7), jetLights = inst(jetLightGeo(), lightMat, MAXP, 8);
const propBody = inst(propGeo(), bodyMat, MAXP, 7), propLights = inst(propLightGeo(), lightMat, MAXP, 8);
const blades = inst(bladesGeo(), bodyMat, MAXP * 2, 7);
const discs = inst(new THREE.CircleGeometry(.098, 28).rotateY(PI / 2), new THREE.MeshBasicMaterial({ color: 0xB8C2D0, transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide }), MAXP * 2, 7.5);   // the blur of a turning propeller
const shadowTex = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 32, 2, 64, 32, 62); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.45, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.setTransform(1, 0, 0, .5, 0, 16); g.fillStyle = gr; g.fillRect(0, -32, 128, 128); return new THREE.CanvasTexture(c); })();
const shadows = inst(new THREE.PlaneGeometry(1.5, .62).rotateX(-PI / 2).translate(-.02, .004, 0), new THREE.MeshBasicMaterial({ map: shadowTex, color: 0x000000, transparent: true, opacity: .5, depthWrite: false }), MAXT + MAXP, 6);
// puffs (the trucks' exhaust, the jets' contrails) and glows (strobes, beacons, headlights): soft points, rebuilt every frame
const PT_VERT = `attribute vec4 aCol; attribute float aSize; varying vec4 vC; void main(){ vC = aCol; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = aSize; }`;
const PT_FRAG = `varying vec4 vC; void main(){ vec2 q = gl_PointCoord - .5; float r2 = dot(q, q) * 4.; if (r2 > 1.) discard; gl_FragColor = vec4(vC.rgb, vC.a * exp(-r2 * 2.8) * (1. - r2)); }`;
function pointSet(max, additive, order) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(max * 3), col = new Float32Array(max * 4), siz = new Float32Array(max);
  for (const [k, a, n] of [['position', pos, 3], ['aCol', col, 4], ['aSize', siz, 1]]) g.setAttribute(k, new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage));
  g.setDrawRange(0, 0);
  const o = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: PT_VERT, fragmentShader: PT_FRAG, transparent: true, depthWrite: false, depthTest: !additive, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
  o.frustumCulled = false; o.renderOrder = order; overlay.add(o);
  return {
    n: 0,
    add(p, px, r, gg, b, a) { if (this.n >= max || a < .004 || px < .4) return; const i = this.n++; pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; col[i * 4] = r; col[i * 4 + 1] = gg; col[i * 4 + 2] = b; col[i * 4 + 3] = Math.min(1, a); siz[i] = px; },
    done() { g.setDrawRange(0, this.n); for (const k of ['position', 'aCol', 'aSize']) g.attributes[k].needsUpdate = true; },
  };
}
const smoke = pointSet(9000, false, 7.7), glow = pointSet(800, true, 8.5);     // puffs after the bodies, tested against them, so a trailer hides only what is truly behind it

function iconTexture(draw, size = 128) { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); draw(g, size); const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx; }
const RING = iconTexture((g, s) => { g.strokeStyle = '#ffffff'; g.lineWidth = 6; g.shadowColor = '#38BDF8'; g.shadowBlur = 12; g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 10, 0, PI * 2); g.stroke(); });
const pulses = Array.from({ length: 60 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: RING, sizeAttenuation: false, depthWrite: false, transparent: true, opacity: 0 })); s.renderOrder = 9; s.visible = false; overlay.add(s); return s; });

overlay.add(Object.assign(new THREE.Mesh(new THREE.SphereGeometry(R - 8, 128, 64), new THREE.MeshBasicMaterial({ colorWrite: false })), { renderOrder: -1 }));   // hides whatever is over the horizon

const BLD_VERT = /* glsl */`attribute vec3 color; attribute vec2 aB; varying vec3 vC, vNw, vPm, vNm, vW; varying vec2 vB;
void main(){ vC = color; vB = aB; vPm = position; vNm = normal; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vNw = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;
const BLD_FRAG = /* glsl */`uniform vec3 sunDir, keyCol, skyCol, gndCol, fogCol; uniform float fogAmt, hzDist, fade; uniform vec2 cell;
varying vec3 vC, vNw, vPm, vNm, vW; varying vec2 vB;
float hash13(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
void main() {
  if (fade < .999 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))) > fade) discard;   // fading: fewer pixels, never a smaller building
  vec3 N = normalize(vNw), up = normalize(vW);
  float night = 1. - smoothstep(2., 12., degrees(asin(clamp(dot(up, sunDir), -1., 1.))));     // as the trucks' headlights, but by the sun where it stands
  vec3 base = vC * (vNm.y > .5 ? .9 : 1.);                                                       // roofs a shade darker
  vec3 sky = mix(gndCol, skyCol, .5 * dot(N, up) + .5);
  vec3 col = base * (keyCol * max(dot(N, sunDir), 0.) + sky * 1.5) / 3.14159;                    // lit as the vehicles are
  float code = vB.y;                                                                             // 1: a tower's windows, 2: a low building's, 3: a crown
  if (code > .5 && code < 2.5 && abs(vNm.y) < .5) {
    float u = abs(vNm.x) > abs(vNm.z) ? vPm.z : vPm.x;
    vec2 cs = cell * (code > 1.5 ? 1.25 : 1.), g = vec2(u / cs.x, vPm.y / cs.y), cl = floor(g), f = fract(g), w = fwidth(g);
    float wx = smoothstep(.08 - w.x, .08 + w.x, f.x) - smoothstep(.92 - w.x, .92 + w.x, f.x), wy = smoothstep(.3 - w.y, .3 + w.y, f.y) - smoothstep(.92 - w.y, .92 + w.y, f.y);   // wide glass, a dark band between floors
    float far = smoothstep(.35, 1., max(w.x, w.y)), win = mix(wx * wy, .52, far);              // too small to draw one by one: their average
    float hf = hash13(vec3(7.1, cl.y, vB.x)), hw = hash13(vec3(cl, vB.x)), tone = hash13(vec3(cl.x * 1.3 + 4., cl.y, vB.x + 2.));
    float e = code > 1.5 ? clamp((code - 2.) / .4, 0., 1.) : 0.;                               // v13: how far out in the city's fringe (0-1)
    float share = (code > 1.5 ? .55 : .8) * (1. - .7 * e), p = share * (hf < .1 ? .2 : hf > .78 ? 1.25 : 1.);   // floor by floor: now and then a floor dark, some all lit (v13: low blocks .55, was .45)
    float lit = mix(step(hw, p), share, far);
    vec3 lc = tone < .5 ? vec3(1., .68, .36) : tone < .82 ? vec3(1., .85, .6) : vec3(.76, .87, 1.);   // warm, white and cool
    col = mix(col, col * .5 + sky * vec3(.12, .15, .2), win * (1. - night));                  // by day, glass: darker, with the sky in it
    col = mix(col, col * .35, win * night);                                                    // after dark the glass is dark …
    col += lc * win * lit * night * (1.6 + .9 * hash13(vec3(cl, vB.x + 9.))) * (1. - .55 * e);   // … but for the lit windows, which are most of a tower's (v13: fewer and dimmer outwards)
  } else if (code > 2.5 && abs(vNm.y) < .5) col += vec3(.92, .95, 1.) * night * 1.15;          // a crown, floodlit
  // v13: after dark a low building's roof takes the glow of the streets round it, so the low blocks and the fringe read as part of the
  // lit city rather than as dark roofs laid over the ground's lights; less of it outwards, where it thins into the ground's own lights
  if (code > 1.5 && code < 2.5 && vNm.y > .5) col += vec3(1., .74, .45) * night * (.3 + .34 * hash13(vec3(vB.x, 3.7, 1.))) * (1. - .45 * clamp((code - 2.) / .4, 0., 1.));
  col = mix(col, fogCol, smoothstep(.16, .78, length(cameraPosition - vW) / hzDist) * fogAmt);    // the distance haze, as the ground's
  gl_FragColor = vec4(col, 1.);
  #include <colorspace_fragment>
}`;
const BLD_U = { sunDir: U.sunDir, fogCol: U.fogCol, fogAmt: U.fogAmt, hzDist: U.hzDist, keyCol: { value: V3() }, skyCol: { value: V3() }, gndCol: { value: V3() } };
const bldMat = cell => new THREE.ShaderMaterial({ vertexShader: BLD_VERT, fragmentShader: BLD_FRAG, uniforms: { ...BLD_U, fade: { value: 1 }, cell: { value: new THREE.Vector2(...cell) } } });   // one per place, for its fade
const LOGO_MAT = new THREE.MeshPhongMaterial({ map: TRAILER_TEX, shininess: 20, specular: 0x14181e, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
function bpart(g, hex, seed = 0, win = 0) {        // a building part: its colour, and for the window shader its seed and its kind of wall
  g = colored(g, hex); const n = g.attributes.position.count, a = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { a[i * 2] = seed; a[i * 2 + 1] = win; }
  g.setAttribute('aB', new THREE.BufferAttribute(a, 2)); return g;
}
const bbox = (sx, sy, sz, x, y0, z, hex, seed, win) => bpart(new THREE.BoxGeometry(sx, sy, sz).translate(x, y0 + sy / 2, z), hex, seed, win);           // standing on y0
const bcyl = (r, h, x, y0, z, hex, seed, win, seg = 16, rTop = r) => bpart(new THREE.CylinderGeometry(rTop, r, h, seg).translate(x, y0 + h / 2, z), hex, seed, win);
const bpyr = (w, h, x, y0, z, hex, seed, win) => bpart(new THREE.CylinderGeometry(0, w / Math.SQRT2, h, 4).rotateY(PI / 4).translate(x, y0 + h / 2, z), hex, seed, win);   // a square point
const FACADE = [0x8FA3B8, 0xC9C3B5, 0x5A687D, 0xDCE2EA, 0x9C8C76, 0x7F95AA, 0xB5BDC7, 0x46546A], LOWRISE = [0xB9B2A6, 0xA9AFB8, 0xC7C9CC, 0x9B9184];
// v11: one tower, in one of five shapes, on a podium (some), with plant on a flat roof and a mast on some of the tallest. Returns its top.
function skyscraper(rnd, parts, x, z, w, d, h, col, s) {
  if (h > .22 && rnd() < .55) parts.push(bbox(w * 1.4, Math.min(.05, h * .12), d * 1.4, x, 0, z, LOWRISE[(rnd() * LOWRISE.length) | 0], s + 1, 2));   // a podium of lobbies and shops
  const kind = rnd(); let top = h, tw = w, td = d, flat = true;
  if (kind < .3 && h > .16) {                                    // setbacks: two or three tiers, each slimmer
    const hs = h > .45 ? [.52, .3, .18] : [.66, .34], ks = [1, .78, .56]; let y = 0;
    hs.forEach((k, i) => { parts.push(bbox(w * ks[i], h * k, d * ks[i], x, y, z, col, s, 1)); y += h * k; });
    tw = w * ks[hs.length - 1]; td = d * ks[hs.length - 1];
  } else if (kind < .42 && h > .14) {                           // a round tower with a ring of glass at the top
    parts.push(bcyl(w * .5, h * .93, x, 0, z, col, s, 1, 18), bcyl(w * .47, h * .07, x, h * .93, z, 0xDCE6F0, s, 3, 18)); flat = false;
  } else if (kind < .58 && h > .2) {                            // a stepped crown and a point
    const hb = h * .8; parts.push(bbox(w, hb, d, x, 0, z, col, s, 1));
    parts.push(bbox(w * .74, h * .07, d * .74, x, hb, z, col, s, 3), bbox(w * .5, h * .06, d * .5, x, hb + h * .07, z, col, s, 3), bpyr(w * .42, h * .14, x, hb + h * .13, z, 0xD5DBE3, s, 3));
    top = h * 1.07; flat = false;
  } else if (kind < .72 && h > .14) parts.push(bbox(w, h * .9, d, x, 0, z, col, s, 1), bbox(w * .96, h * .1, d * .96, x, h * .9, z, 0xC9D8E6, s, 3));   // a glass crown
  else parts.push(bbox(w, h, d, x, 0, z, col, s, 1));
  if (flat) {
    parts.push(bbox(tw * .45, h * .035 + .004, td * .4, x + tw * .12, top, z - td * .1, 0x6B7480, 0, 0), bbox(tw * .2, h * .02 + .003, td * .25, x - tw * .25, top, z + td * .2, 0x3A4350, 0, 0));
    if (h > .45 && rnd() < .45) { parts.push(bcyl(.0028, h * .16, x, top, z, 0xD5DBE3, 0, 0, 6, .0008)); top *= 1.16; }
  }
  return top;
}
// a downtown: n towers up to hmax tall (model units: a cluster is about one unit across), tallest in the middle, spread about the
// centre (cx, cz), stretched by (sx, sz); then low blocks round them. Returns the tallest tower: [x, 0, z, h, w, top].
// v13: the towers fall away faster from the middle (v10-v12: never below 15% of the tallest at the edge), the low blocks round them
// grow lower outwards, and none stands where the place is dark at night — water, mostly (env.light, below). taken: the footprints
// already used, shared with the fringe.
const collides = (taken, x, z, a, b) => taken.some(o => Math.abs(o[0] - x) < (o[2] + a) / 2 + .01 && Math.abs(o[1] - z) < (o[3] + b) / 2 + .01);
function downtown(rnd, parts, tops, { n, hmax, spread, cx = 0, cz = 0, sx = 1, sz = 1, low = 1.4 }, env = null, taken = []) {
  const free = (x, z, a, b) => !collides(taken, x, z, a, b), wet = (x, z) => env?.light && env.light(x, z) < .1;
  let tallest = null;
  for (let k = 0, tries = 0; k < n && tries < 600; tries++) {
    const r = spread * Math.sqrt(-Math.log(1 - .93 * rnd())) * .75, a = 2 * PI * rnd(), x = cx + r * Math.cos(a) * sx, z = cz + r * Math.sin(a) * sz;
    const w = .045 + .045 * rnd(), d = w * (.75 + .5 * rnd()); if (!free(x, z, w * 1.3, d * 1.3) || wet(x, z)) continue;
    taken.push([x, z, w * 1.3, d * 1.3]); k++;
    const h = hmax * (.12 + .88 * Math.exp(-2.2 * (r / spread) ** 2)) * (.55 + .45 * rnd()), col = FACADE[(rnd() * FACADE.length) | 0], s = 1 + rnd() * 900;
    const top = skyscraper(rnd, parts, x, z, w, d, h, col, s);
    if (!tallest || h > tallest[3]) tallest = [x, 0, z, h, w, top];
    if (h > hmax * .5) tops.push([x, top + .003, z]);
  }
  for (let k = 0, tries = 0; k < n * low * 1.6 && tries < 1400; tries++) {
    const r = spread * (.5 + 1.1 * rnd()), a = 2 * PI * rnd(), x = cx + r * Math.cos(a) * sx, z = cz + r * Math.sin(a) * sz;
    const w = .04 + .05 * rnd(), d = .04 + .05 * rnd(); if (!free(x, z, w, d) || wet(x, z)) continue;
    taken.push([x, z, w, d]); k++;
    const e = smooth(.5, 1.6, r / spread), hh = (.015 + .045 * rnd() * Math.min(1, hmax * 2.5)) * (1 - .5 * e), s = 1 + rnd() * 900;
    parts.push(bbox(w, hh, d, x, 0, z, LOWRISE[(rnd() * LOWRISE.length) | 0], s, 2 + .4 * .3 * e));
    if (rnd() < .6) parts.push(bbox(w * .3, .006, d * .3, x + w * (rnd() - .5) * .4, hh, z + d * (rnd() - .5) * .4, 0x7A828C, 0, 0));    // plant on the roof
  }
  return tallest;
}
function fringe(rnd, parts, taken, { r0, r1, hb, step = .05 }, env) {
  for (let gx = -r1; gx <= r1 + 1e-9; gx += step) for (let gz = -r1; gz <= r1 + 1e-9; gz += step) {
    const x = gx + (rnd() - .5) * step * .9, z = gz + (rnd() - .5) * step * .9, r = Math.hypot(x, z);
    if (r < r0 * .6 || r > r1) continue;
    const fall = 1 - smooth(r0, r1, r), L = env?.light ? smooth(.06, .5, env.light(x, z)) : .75;
    if (rnd() > .9 * fall ** .7 * L) continue;
    const s0 = .016 + .022 * fall + .01 * rnd(), w = s0 * (.75 + .5 * rnd()), d = s0 * (.75 + .5 * rnd());
    if (collides(taken, x, z, w, d)) continue;
    taken.push([x, z, w, d]);
    const hh = .003 + hb * fall ** 1.6 * (.35 + .65 * L) * (.45 + .55 * rnd());
    parts.push(bbox(w, hh, d, x, 0, z, LOWRISE[(rnd() * LOWRISE.length) | 0], 1 + rnd() * 900, 2 + .4 * (1 - fall)));
  }
}
const FRINGE = { nyc: { r0: .38, r1: 1.15, hb: .06 }, big: { r0: .3, r1: .95, hb: .05 }, mid: { r0: .26, r1: .75, hb: .04 }, town: { r0: .2, r1: .55, hb: .028, step: .045 } };
// v13: a place's turn on the ground, apart from how its buildings are drawn (v10-v12 took the last draw of its generator, so any change to
// the buildings turned the whole place)
const placeRot = key => key === 'nyc' ? 29 : rng([...key].reduce((a, c) => a * 31 + c.charCodeAt(0), 11))() * 90;
// v13: what lies under a place, in its own model units (x along ex, z along ez, scW km to a unit): how brightly it is lit at night, 0-1
// (NASA's Black Marble at ~500 m, read once from a small image of the place), and the ground's height against the place's centre — so
// every building stands on the ground under it, not on a plane at the centre's height (with the relief raised x10, the fringe would
// float over the valleys and sink into the hills)
function placeEnv(key, p, rot, scW, r1) {
  const up = p.clone().normalize(), no = V3(), ea = V3(); frameAt(p, up, no, ea);
  const th = rot * D2R, ex = ea.clone().multiplyScalar(Math.cos(th)).addScaledVector(no, -Math.sin(th)), ez = no.clone().multiplyScalar(Math.cos(th)).addScaledVector(ea, Math.sin(th)).negate();
  const q = V3(), at = (x, z) => toLatLon(q.copy(p).addScaledVector(ex, x * scW).addScaledVector(ez, z * scW));
  const [la, lo] = toLatLon(p), hk = r1 * scW * 1.2, dLa = hk / 111.2, dLo = hk / (111.2 * Math.cos(la * D2R)), N = 128;
  const v = (i, j) => cityLights[(data.cities.indexOf(key) * N + clamp(j, 0, N - 1)) * N + clamp(i, 0, N - 1)] / 255;
  const light = (x, z) => { const [a2, b2] = at(x, z), u = (b2 - lo + dLo) / (2 * dLo) * (N - 1), w = (la + dLa - a2) / (2 * dLa) * (N - 1), i = Math.floor(u), j = Math.floor(w), fu = u - i, fw = w - j;
    return (v(i, j) * (1 - fu) + v(i + 1, j) * fu) * (1 - fw) + (v(i, j + 1) * (1 - fu) + v(i + 1, j + 1) * fu) * fw; };
  const G = 17, pts = []; for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) pts.push(at(-r1 + 2 * r1 * i / (G - 1), -r1 + 2 * r1 * j / (G - 1)));
  const hs = heightsFor('place ' + key, pts), h0 = p.length() - R;
  const ground = (x, z) => { const u = clamp((x + r1) / (2 * r1)) * (G - 1), w = clamp((z + r1) / (2 * r1)) * (G - 1), i = Math.min(G - 2, Math.floor(u)), j = Math.min(G - 2, Math.floor(w)), fu = u - i, fw = w - j, H = (a, b) => hs[b * G + a];
    return ((H(i, j) * (1 - fu) + H(i + 1, j) * fu) * (1 - fw) + (H(i, j + 1) * (1 - fu) + H(i + 1, j + 1) * fu) * fw - h0) / scW; };
  return { light, ground };
}
function spire(parts, tops, t, k = .22) { if (!t) return; const [x, , z, h, , top] = t; parts.push(bcyl(.0032, h * k, x, top, z, 0xD5DBE3, 0, 0, 6, .0008)); tops.push([x, top + h * k, z]); }
const TIER = { nyc: 'nyc' };
for (const k of 'chi tor mtl bos phl atl dal hou lax sfo sea det yvr yyc mia msp den pit cle clt bal phx stl yeg'.split(' ')) TIER[k] = 'big';
for (const k of 'btv pwm ssm tmn yqm yyt yzf yxy yfb hea yuy yvo ymt yrd sag sud tby'.split(' ')) TIER[k] = 'town';
// one model unit on screen, px, at the moment the view passes nearest to looking straight at the place, in a window 911 px tall
// (a truck is 34 px long). hub: the two SFI warehouses; air: the two airports.
const TIER_PX = { nyc: 200, big: 130, mid: 95, town: 70, hub: 100, air: 90 };
const winCell = px => [4.6 / px, 6.2 / px];           // v11: a window bay and a floor, 4.6 x 6.2 px at that moment
const spanOf = g => { g.computeBoundingBox(); const b = g.boundingBox; return Math.max(b.max.x - b.min.x, b.max.z - b.min.z); };
function cityGeo(key, env = null) {
  const rnd = rng([...key].reduce((a, c) => a * 31 + c.charCodeAt(0), 7)), parts = [], tops = [], tier = TIER[key] || 'mid', taken = [];
  if (tier === 'nyc') {                            // Midtown and the Financial District, along the island
    spire(parts, tops, downtown(rnd, parts, tops, { n: 26, hmax: 1, spread: .2, cz: -.12, sx: .55, sz: 1.2 }, env, taken));
    spire(parts, tops, downtown(rnd, parts, tops, { n: 14, hmax: .95, spread: .12, cx: .04, cz: .38, sx: .7 }, env, taken), .3);
  } else {
    const t = downtown(rnd, parts, tops, { big: { n: 15, hmax: .62, spread: .22 }, mid: { n: 8, hmax: .38, spread: .18 }, town: { n: 5, hmax: .16, spread: .16, low: 2.2 } }[tier], env, taken);
    if (t && tier === 'big' && rnd() < .5) spire(parts, tops, t);
  }
  fringe(rnd, parts, taken, FRINGE[tier], env);                                      // v13
  const geo = mergeGeometries(parts);
  if (env?.ground) {                               // v13: every point stands on the ground under it
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + env.ground(pos.getX(i), pos.getZ(i)));
    for (const t of tops) t[1] += env.ground(t[0], t[2]);
  }
  return { geo, tops, lamps: [], px: TIER_PX[tier], rot: placeRot(key), tier, cell: winCell(TIER_PX[tier]), span: spanOf(geo), parts: parts.length };
}
// a warehouse: walls, a roof a little wider, a red band under the eaves, loading doors along one long side or both (a lamp over
// each), and SFI's panel on the front
function warehouse(parts, lamps, logos, { L, H, D, x, z, docks = 1, logo = true, seed = 1 }) {
  parts.push(bbox(L, H, D, x, 0, z, 0xE4E8ED, seed, 0), bbox(L + .008, .006, D + .008, x, H, z, 0xD0D5DC, seed, 0), bbox(L + .002, .012, D + .002, x, H - .022, z, RED, seed, 0));
  const nd = Math.max(3, Math.round(L / .055));
  for (const sd of docks === 2 ? [1, -1] : [1]) for (let i = 0; i < nd; i++) {
    const dx = x - L / 2 + (i + .5) * L / nd;
    parts.push(bbox(.030, .040, .006, dx, 0, z + sd * (D / 2 + .002), 0x2A313C, 0, 0)); lamps.push([dx, .05, z + sd * (D / 2 + .008)]);
  }
  if (logo) for (const sd of [1, -1]) logos.push([x, H * .48, z + sd * (D / 2 + .0012), Math.min(L * .55, .22), sd]);    // on both long sides
  parts.push(bbox(L * .12, .014, D * .2, x - L * .25, H + .006, z, 0xA7AFB9, 0, 0), bbox(L * .08, .01, D * .15, x + L * .2, H + .006, z - D * .15, 0x9AA2AC, 0, 0));   // v11: plant on the roof
}
function tower(parts, tops, { w, h, x, z, col = 0x6F87A2, seed = 7, back = .7 }) {      // an office tower with a slimmer top
  const h1 = h * back; parts.push(bbox(w * 1.3, .03, w * 1.3, x, 0, z, 0xB9B2A6, seed + 1, 2), bbox(w, h1, w, x, 0, z, col, seed, 1), bbox(w * .76, h - h1, w * .76, x, h1, z, col, seed, 1));
  parts.push(bbox(w * .76, h * .06, w * .76, x, h, z, 0xC9D8E6, seed, 3)); tops.push([x, h * 1.06 + .003, z]);
}
// v11: each hub is an SFI cross-dock warehouse that every road, and the bridge, runs into (model units, the warehouse's centre the
// origin, +X its border end — towards the bridge). Trucks drive in through doors in its two end walls, under the solid halls at each
// end, and their routes end in there, out of sight. Over the middle a glass roof shows the sorting floor, where the shipments ride
// conveyors from one end to the other: in one half, three lines from the domestic doors merge into the line for the border door —
// consolidated for the crossing — and in the other, the line from the bridge door splits three ways — distributed onto other trucks.
// The doors: v12 — four in the domestic end: two IN, on the side where the lines in merge (consolidation), and two OUT, on the side
// where the line from the bridge splits (distribution); v11 had three, both ways on each road. In the border end, one out
// (consolidated, cleared for customs) and one in. truck: a truck's length here, in the same units — the halls are deep enough to hide one.
const WHD = { L: 1.26, D: .42, H: .1, bay: .33, dIn: [-.15, -.05], dOut: [.05, .15], doorW: .07, bOut: -.1, bIn: .1, truck: .28, inset: .16 };
const CONV = { cons: { z: [-.17, -.115, -.06], to: -.1, at: .06 }, dist: { z: [.06, .115, .17], from: .1, at: -.06 } };
function hubGeo(key) {
  const parts = [], tops = [], lamps = [], logos = [], glass = [], { L, D, H, bay } = WHD, xg = L / 2 - bay;
  const WALL = 0xE4E8ED, ROOF = 0xCDD3DA, DOOR = 0x262C35, FRAME = 0xB8C0CA, BELT = 0x3A3F47;
  parts.push(bbox(L + .36, .0015, D + .34, 0, 0, 0, 0x8B9098, 0, 0));                                     // the yard, paved
  for (const sx of [-1, 1]) {                                                                              // the two dock halls, solid
    const cx = sx * (xg + bay / 2);
    parts.push(bbox(bay, H, D, cx, 0, 0, WALL, 0, 0), bbox(bay + .008, .006, D + .008, cx, H, 0, ROOF, 0, 0));
    parts.push(bbox(.09, .022, .07, cx, H + .006, -.09, 0xA7AFB9, 0, 0), bbox(.06, .016, .05, sx * (xg + bay * .3), H + .006, .1, 0x9AA2AC, 0, 0));   // plant on the roof
  }
  for (const sz of [-1, 1]) parts.push(bbox(2 * xg, H, .008, 0, 0, sz * (D / 2 - .004), WALL, 0, 0));     // the middle: its long walls,
  parts.push(bbox(2 * xg, .002, D - .016, 0, 0, 0, 0x767C84, 0, 0));                                      // its floor
  for (let i = 0; i <= 6; i++) parts.push(bbox(.006, .006, D, -xg + i * xg / 3, H, 0, FRAME, 0, 0));      // and the frame of its glass roof
  parts.push(bbox(2 * xg, .006, .006, 0, H, 0, FRAME, 0, 0));
  glass.push(new THREE.BoxGeometry(2 * xg, .002, D - .01).translate(0, H + .002, 0));
  for (const sd of [1, -1]) parts.push(bbox(L + .004, .016, .006, 0, H - .03, sd * (D / 2 - .001), RED, 0, 0), bbox(.006, .016, D + .004, sd * (L / 2 - .001), H - .03, 0, RED, 0, 0));   // the red band under the eaves, round the walls
  for (const z of [...WHD.dIn, ...WHD.dOut]) { parts.push(bbox(.004, .08, WHD.doorW, -L / 2 - .002, 0, z, DOOR, 0, 0)); lamps.push([-L / 2 - .012, .09, z]); }
  for (const z of [WHD.bOut, WHD.bIn]) { parts.push(bbox(.004, .08, .1, L / 2 + .002, 0, z, DOOR, 0, 0)); lamps.push([L / 2 + .012, .09, z]); }
  // the conveyors: straight belts, from each line's start to where it meets the others, and on
  const belt = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); parts.push(bpart(new THREE.BoxGeometry(l + .026, .01, .026).rotateY(Math.atan2(-dz, dx)).translate((a[0] + b[0]) / 2, .007, (a[1] + b[1]) / 2), BELT, 0, 0)); };
  for (const z of CONV.cons.z) belt([-xg - .02, z], [CONV.cons.at, CONV.cons.to]);
  belt([CONV.cons.at, CONV.cons.to], [xg + .02, CONV.cons.to]);
  for (const z of CONV.dist.z) belt([CONV.dist.at, CONV.dist.from], [-xg - .02, z]);
  belt([xg + .02, CONV.dist.from], [CONV.dist.at, CONV.dist.from]);
  for (const sd of [1, -1]) logos.push([0, H * .5, sd * (D / 2 + .0012), .34, sd]);                       // SFI's panel on both long sides
  for (const sd of [1, -1]) for (let i = 0; i < 4; i++) parts.push(bbox(.17, .046, .045, -.33 + i * .2 + (sd > 0 ? .06 : 0), 0, sd * (D / 2 + .1), WHITE, 0, 0), bbox(.17, .004, .045, -.33 + i * .2 + (sd > 0 ? .06 : 0), .046, sd * (D / 2 + .1), 0xD9DEE4, 0, 0));   // trailers waiting in the yard
  if (key === 'pre') tower(parts, tops, { w: .09, h: .34, x: -.1, z: -(D / 2 + .42), seed: 13 });         // an office tower or two, clear of the roads
  else { tower(parts, tops, { w: .095, h: .44, x: -.3, z: D / 2 + .45, seed: 23 }); tower(parts, tops, { w: .075, h: .28, x: -.05, z: D / 2 + .55, col: 0x8FA3B8, seed: 24, back: .8 }); }
  const geo = mergeGeometries(parts);
  return { geo, glass: mergeGeometries(glass), logo: logoGeo(logos), tops, lamps, px: TIER_PX.hub, rot: WH_BRG[key] - 90, tier: 'hub', cell: winCell(TIER_PX.hub), span: spanOf(geo) };
}
// the airports (SYR, YOW): north of the runway, a cargo hangar, a terminal and the control tower
function airGeo() {
  const parts = [], tops = [], lamps = [];
  parts.push(bbox(.2, .045, .14, -.06, 0, -.24, 0xC9CFD6, 31, 0),
    bpart(new THREE.CylinderGeometry(.07, .07, .2, 18, 1, false, 0, PI).rotateZ(PI / 2).translate(-.06, .045, -.24), 0xAFB7C2, 31, 0),     // the hangar's arched roof
    bbox(.17, .035, .06, .17, 0, -.30, 0xDCE1E7, 32, 1), bcyl(.011, .15, .33, 0, -.22, 0xD9DEE4, 33, 0, 10),
    bcyl(.026, .028, .33, .15, -.22, 0x2B3A4D, 34, 1, 12), bcyl(.03, .006, .33, .178, -.22, 0x9AA3AF, 0, 0, 12),
    bbox(.16, .04, .1, -.3, 0, -.27, 0xE4E8ED, 35, 0), bbox(.162, .01, .102, -.3, .03, -.27, RED, 0, 0));   // v11: a cargo shed beside the hangar
  tops.push([.33, .19, -.22]); lamps.push([-.06, .05, -.17], [.17, .045, -.268], [-.3, .045, -.219]);
  const geo = mergeGeometries(parts);
  return { geo, tops, lamps, px: TIER_PX.air, rot: 0, tier: 'air', cell: winCell(TIER_PX.air), span: spanOf(geo) };
}
const logoGeo = logos => logos.length ? mergeGeometries(logos.map(([x, y, z, w, sd]) => { const g = new THREE.PlaneGeometry(w, w * 290 / 1024); if (sd < 0) g.rotateY(PI); return g.translate(x, y, z); })) : null;
// v11: a place's one size, from flying the lap once at a 1920 x 911 window (so it does not depend on the window). refDist: how far off it
// is when the view passes nearest to looking straight at it (capped at 1.6 times its nearest approach on screen) — for the warehouses.
// placeKm: for the cities and airports, the size v10 gave it at the moment it is nearest the camera on screen, kept for the whole lap —
// so it is never larger on screen than it was in v10 (v10's grew on the ground with distance: as far off, it now shows smaller)
const KREF = 2 * Math.tan(22.5 * D2R) / 911;
let refPoses = null;
function refDist(p) {
  if (!refPoses) {
    const c = new THREE.PerspectiveCamera(45, 1920 / 911, 1, 100000); c.setViewOffset(1920, 911, -OFFX * 1920, 0, 1920, 911); refPoses = [];
    for (let i = 0; i < K; i++) { placeCamera(i * DT, c); refPoses.push({ pos: c.position.clone(), view: c.matrixWorldInverse.clone(), proj: c.projectionMatrix.clone(), look: vT.clone(), d: cs.d }); }
  }
  const q = V3(), m = V3(); let best = Infinity, dref = 0, dmin = Infinity, dany = Infinity, dmCs = 1;
  for (const P of refPoses) {
    const dist = p.distanceTo(P.pos); dany = Math.min(dany, dist);
    if (q.copy(P.pos).sub(p).dot(p) <= 0) continue;                                      // below its horizon
    q.copy(p).applyMatrix4(P.view).applyMatrix4(P.proj); if (q.z > 1 || Math.abs(q.x) > .95 || Math.abs(q.y) > .95) continue;
    m.copy(P.look).applyMatrix4(P.view).applyMatrix4(P.proj);
    const off = Math.hypot((q.x - m.x) * 960, (q.y - m.y) * 455); if (dist < dmin) { dmin = dist; dmCs = P.d; }
    if (off < best) { best = off; dref = dist; }
  }
  refDist.last = dmin < Infinity ? [dmin, dmCs] : [dany, D_HIGH];
  return dmin < Infinity ? Math.min(dref, 1.6 * dmin) : dany;
}
const placeKm = (p, px) => { refDist(p); const [d, cd] = refDist.last; return px * VSIZE * KREF * Math.pow(cd, .4) * Math.pow(d, .6); };
const places = [], hubPlace = {};
const GLASS_MAT = new THREE.MeshPhongMaterial({ color: 0xBFD8EA, emissive: 0x000000, transparent: true, opacity: .2, shininess: 90, specular: 0x55606c, depthWrite: false });
function addPlace(c, p, key, scW) {                // stand a cluster on the ground at p, turned c.rot degrees (model -Z along that bearing), scW km to a model unit
  const up = p.clone().normalize(), no = V3(), ea = V3(); frameAt(p, up, no, ea);
  const th = c.rot * D2R, F = no.clone().multiplyScalar(Math.cos(th)).addScaledVector(ea, Math.sin(th)), ex = ea.clone().multiplyScalar(Math.cos(th)).addScaledVector(no, -Math.sin(th));
  const g = new THREE.Group(); g.matrixAutoUpdate = false; g.visible = false;
  const mat = bldMat(c.cell), m = new THREE.Mesh(c.geo, mat); m.renderOrder = 4; g.add(m);
  let logo = null, glass = null;
  if (c.logo) { logo = new THREE.Mesh(c.logo, LOGO_MAT); logo.renderOrder = 4; g.add(logo); }
  if (c.glass) { glass = new THREE.Mesh(c.glass, GLASS_MAT.clone()); glass.renderOrder = 4.6; g.add(glass); }
  overlay.add(g);
  const b = { key, p, up, ex, ez: F.negate(), g, mat, logo, glass, tops: c.tops, lamps: c.lamps, px: c.px, tier: c.tier, span: c.span, scW, sc: 0 };
  places.push(b); return b;
}
// v11: the shipments on the sorting floors — a box every BOX_SP model units on each system, 261 a lap, so the flow repeats exactly
// each lap. A box's line is its number, in turn (the three lines in, or the three out) — hence a multiple of three. v12: 294 on the
// 146-second lap (the same pace as v11's; still a multiple of three)
const BOX_SP = .045, BOX_N = 294, BOX_V = BOX_SP * BOX_N / LOOP, MAXB = 120;
const boxes = inst(mergeGeometries([box(1, 1, 1, 0, .5, 0, 0xC49A62), box(1.02, .16, 1.02, 0, .55, 0, 0xE8D9B8)]), bodyMat, MAXB, 4.2);   // cardboard, with a band of tape
const bM = new THREE.Matrix4(), bQ = V3(), bL = new THREE.Matrix4();
function boxesAt(b, n) {
  const xg = WHD.L / 2 - WHD.bay, run = 2 * xg + .04, m0 = Math.floor(t * BOX_V / BOX_SP);
  for (const sys of ['cons', 'dist']) {
    const C = CONV[sys];
    for (let j = 0; j * BOX_SP <= run + BOX_SP && n < MAXB; j++) {
      const m = m0 - j, u = t * BOX_V - m * BOX_SP, k = mod(m, 3); if (u < 0 || u > run) continue;
      let x, z;
      if (sys === 'cons') { x = -xg - .02 + u; z = x < C.at ? C.z[k] + (C.to - C.z[k]) * (x + xg + .02) / (C.at + xg + .02) : C.to; }
      else { x = xg + .02 - u; z = x > C.at ? C.from : C.from + (C.z[k] - C.from) * (C.at - x) / (C.at + xg + .02); }
      if (Math.abs(x) > xg - .016) continue;                                              // under the solid halls
      bL.makeTranslation(x, .012, z).scale(vS.setScalar(.028)); boxes.setMatrixAt(n++, MW2.multiplyMatrices(bM, bL));
    }
  }
  return n;
}
// v11: a warehouse's dot and ring fade out as the warehouse grows on screen — close up, the building itself marks the place
const hubMarkK = k => 1 - smooth(28, 56, S_HUB * WHD.L / (HUBP[k].distanceTo(camera.position) * 2 * Math.tan(camera.fov * D2R / 2) / viewH));
function updateBuildings(kpx, pr) {
  const u = BLD_U;
  u.keyCol.value.set(keyLight.color.r, keyLight.color.g, keyLight.color.b).multiplyScalar(keyLight.intensity);
  u.skyCol.value.set(fillLight.color.r, fillLight.color.g, fillLight.color.b).multiplyScalar(fillLight.intensity);
  u.gndCol.value.set(fillLight.groundColor.r, fillLight.groundColor.g, fillLight.groundColor.b).multiplyScalar(fillLight.intensity);
  let n = 0, nb = 0;
  for (const b of places) {
    const hv = horizonVis(b.p), dist = b.p.distanceTo(camera.position), far = 1 - smooth(3.2 * cs.d + 150, 4.6 * cs.d + 250, dist);
    b.sc = b.scW / (dist * kpx);                    // a model unit's width on screen, px
    const fade = Math.max(0, hv) * far * smooth(2, 5, b.sc * b.span);
    if (fade <= .01) { b.g.visible = false; continue; }
    b.g.visible = true; n++; b.mat.uniforms.fade.value = fade; if (b.logo) b.logo.visible = fade > .5;
    bM.makeBasis(b.ex, b.up, b.ez).scale(vS.setScalar(b.scW)).setPosition(b.p); b.g.matrix.copy(bM); b.g.matrixWorldNeedsUpdate = true;
    const dark = 1 - smooth(2, 12, Math.asin(clamp(b.up.dot(U.sunDir.value), -1, 1)) / D2R), px = b.sc * pr;      // dusk here, by the sun's height
    if (b.glass) { b.glass.material.opacity = .2 * fade; b.glass.material.emissive.setRGB(.55 * dark, .45 * dark, .3 * dark); nb = boxesAt(b, nb); }
    if (dark > .02) {                              // after dark: a slow red light on the tallest, lamps over the loading doors
      for (const [i, o] of b.tops.entries()) { const bl = Math.exp(-(((mod(played + i * .37 + b.p.x * .01, 2) - .2) / .25) ** 2)); bQ.set(o[0], o[1], o[2]).applyMatrix4(bM); glow.add(bQ, Math.max(2.2 * pr, .02 * px), 1, .12, .07, dark * fade * (.3 + .7 * bl)); }
      for (const o of b.lamps) { bQ.set(o[0], o[1], o[2]).applyMatrix4(bM); glow.add(bQ, Math.max(1.6 * pr, .016 * px), 1, .88, .66, .8 * dark * fade); }
    }
  }
  boxes.count = nb; boxes.instanceMatrix.needsUpdate = true;
}

// ---------- route ribbons ----------
// Each route is one ribbon a fixed number of screen pixels wide, joined smoothly at every bend (so a translucent line never
// doubles up at a joint), with a bright core and a soft glow. It draws itself in from its start with a bright tip, carries
// pulses of light the way the traffic flows and a brighter trail behind each vehicle, fades into the haze as the ground does,
// and fades out as the ground beneath it reaches the horizon — so no route shows past the edge of the earth.
// Visible means seen against the ground: the line of sight to the point must go on to meet the earth behind it. Seen against
// the sky past the earth's edge, or with the earth in front of it, it fades out. (Close by, a plane above the camera may be
// seen against the sky; only far off, towards the edge of the earth, does the sky test apply.)
const HORIZON = /* glsl */`
uniform float hzDist;
float horizonVis(vec3 w) {
  vec3 C = cameraPosition, v = w - C; float L = length(v); vec3 d = v / L;
  float b = dot(C, d), c2 = dot(C, C) - b * b, Re = 6371.;
  float g = b < 0. ? sqrt(max(c2, 0.)) - Re : length(C) - Re;                    // how high the line of sight passes above the ground
  float sky = smoothstep(-hzDist * .012, 0., g) * smoothstep(.3, .55, L / hzDist);
  float hit = -b - sqrt(max(Re * Re - c2, 0.));                                   // where it first meets the ground
  float behind = g < 0. && b < 0. ? smoothstep(0., hzDist * .02, L - hit) : 0.;
  return (1. - sky) * (1. - behind);
}`;
const RIB_VERT = /* glsl */`
attribute vec3 aPrev, aNext; attribute float aSide, aS;
uniform vec2 res, fadeA, fadeB; uniform float width, nearZ, shift, total;
varying float vSide, vS, vKill; varying vec3 vW;
void main() {
  vSide = aSide; vS = aS; vKill = 0.; vW = (modelMatrix * vec4(position, 1.)).xyz;
  vec4 c = modelViewMatrix * vec4(position, 1.), p = modelViewMatrix * vec4(aPrev, 1.), n = modelViewMatrix * vec4(aNext, 1.);
  float zn = -nearZ * 1.002;
  // a point behind the camera slides along its segment to the near plane; with no neighbour in front, its segments are discarded
  if (c.z > zn) { vec4 q = n.z < zn ? n : p; if (q.z < zn) c = mix(c, q, (c.z - zn) / (c.z - q.z)); else { c.z = zn; vKill = 1.; } }
  if (p.z > zn) p = mix(p, c, (p.z - zn) / max(p.z - c.z, 1e-6));
  if (n.z > zn) n = mix(n, c, (n.z - zn) / max(n.z - c.z, 1e-6));
  vec4 C = projectionMatrix * c, P = projectionMatrix * p, N = projectionMatrix * n;
  vec2 h = res * .5, sc = C.xy / C.w * h, d1 = sc - P.xy / P.w * h, d2 = N.xy / N.w * h - sc;
  float l1 = length(d1), l2 = length(d2);
  d1 = l1 > 1e-3 ? d1 / l1 : (l2 > 1e-3 ? d2 / l2 : vec2(1., 0.)); d2 = l2 > 1e-3 ? d2 / l2 : d1;
  vec2 tg = d1 + d2; tg = length(tg) > 1e-3 ? normalize(tg) : d1;
  vec2 nr = vec2(-tg.y, tg.x);
  float mit = 1. / max(dot(nr, vec2(-d1.y, d1.x)), .55);          // a mitred joint, limited at sharp bends
  float sh = shift * (fadeA.y > 0. ? smoothstep(fadeA.x, fadeA.y, aS) : 1.) * (fadeB.y > 0. ? smoothstep(fadeB.x, fadeB.y, total - aS) : 1.);
  C.xy += nr * (aSide * width * mit - sh) / h * C.w;              // nr points to the left of the way the line runs: -sh keeps right
  gl_Position = C;
}`;
const RIB_FRAG = /* glsl */`
uniform vec3 colCore, colGlow; uniform vec2 oct;
uniform float width, core, glowAmt, alphaK, base, total, reveal, soft, trail, rate, time, fogAmt, rev, veh[4];
uniform vec4 hubA, hubB; uniform vec2 hubR;      // the dots of the hubs at the route's start and end: where they are on screen (px), and how far along the route (km) they reach
varying float vSide, vS, vKill; varying vec3 vW;
${HORIZON}
float pulse(float s, float L) { float x = fract(s / L - time * rate); return smoothstep(.45, .95, x) * (1. - smoothstep(.95, 1., x)); }
void main() {
  float s = rev > .5 ? total - vS : vS;                             // distance along the route, the way its traffic goes (v5: a road's return route reuses its line, read from the far end)
  if (vKill > .001 || s > reveal) discard;
  float px = abs(vSide) * width;                                    // distance from the centre line, in pixels
  float head = reveal < total ? exp(-pow((reveal - s) / soft, 2.)) : 0.;       // the bright tip while the route draws in
  float tr = 0.;                                                    // a comet's tail behind each vehicle
  for (int i = 0; i < 4; i++) { float x = veh[i] - s; if (veh[i] >= 0. && x > -.004 * trail && x < trail) tr = max(tr, pow(1. - clamp(x / trail, 0., 1.), 1.8)); }
  float pl = mix(pulse(s, oct.x), pulse(s, oct.x * 2.), oct.y);    // light flowing the way the traffic goes
  float lift = min(.5 * pl + tr + 1.2 * head, 1.4), l1 = min(lift, 1.);
  // at rest the route is a fine, quiet line; where something moves along it, it brightens and its glow widens
  float coreA = 1. - smoothstep(core * (1. + .5 * l1) - .8, core * (1. + .5 * l1) + .8, px);
  float glowA = exp(-pow(px / (width * (.22 + .3 * l1)), 2.)) * (1. - smoothstep(width - 1.5, width, px));
  float vis = horizonVis(vW) * (1. - .9 * fogAmt * smoothstep(.16, .78, length(cameraPosition - vW) / hzDist)) * alphaK;
  if (vS < hubA.z) vis *= smoothstep(hubR.x, hubR.y, length(gl_FragCoord.xy - hubA.xy));
  if (total - vS < hubB.z) vis *= smoothstep(hubR.x, hubR.y, length(gl_FragCoord.xy - hubB.xy));
  vec3 col = colCore * coreA * (base + (1. - base) * l1) + colGlow * glowA * glowAmt * (.3 * base + 1.15 * lift);
  float a = max(coreA, min(glowA * glowAmt * lift, 1.));
  gl_FragColor = vec4(col * vis, a * vis);                          // drawn with the brightest-wins blend
  #include <colorspace_fragment>
}`;
const RIB = { res: { value: new THREE.Vector2(1, 1) }, time: U.time, oct: { value: new THREE.Vector2(4, 0) }, hzDist: U.hzDist, fogAmt: U.fogAmt, nearZ: { value: 1 }, hubR: { value: new THREE.Vector2(3, 11) } };
// each hub's dot, shared by every route that starts or ends there: its place in the drawing buffer (px) and how far along a
// route (km) the fade may reach — set every frame by updateHubFade()
const HUBU = Object.fromEntries(['pre', 'ogd', ...AIR_KEYS, 'none'].map(k => [k, { value: new THREE.Vector4(-1e6, -1e6, -1, 0) }]));
const ribbons = [];
// v12: lane — { shift (px to the right), fa, fb ([from, to] km over which the shift grows from the start, and from the end) }
function routeLine(path, { core, glow, width, coreW, glowAmt = 1, alpha = 1, rate = 1, smoothKm = 0, base = .5 }, rev = false, reuse = null, hubs = [], lane = null) {
  const P = path.pts, n = P.length, c = P[0];
  let g = reuse?.geometry;                         // a return route shares its road's ribbon and reads it from the far end
  if (!g) {
    const pos = new Float32Array(n * 6), prv = new Float32Array(n * 6), nxt = new Float32Array(n * 6), side = new Float32Array(n * 2), sk = new Float32Array(n * 2), idx = new (n * 2 > 65535 ? Uint32Array : Uint16Array)((n - 1) * 6);
    const sm = smoothKm || path.total / 300, pa = V3(), pb = V3();
    for (let i = 0; i < n; i++) {
      // the ribbon's direction at each point is taken from points a little way either side, not the next points: real roads
      // zigzag at junctions, and a ribbon that followed every zigzag would bristle
      const p = P[i], a = path.at(Math.max(0, path.cum[i] - sm) / path.total, pa), b = path.at(Math.min(path.total, path.cum[i] + sm) / path.total, pb);
      for (let k = 0; k < 2; k++) {
        const o = (i * 2 + k) * 3;
        pos[o] = p.x - c.x; pos[o + 1] = p.y - c.y; pos[o + 2] = p.z - c.z; prv[o] = a.x - c.x; prv[o + 1] = a.y - c.y; prv[o + 2] = a.z - c.z;
        nxt[o] = b.x - c.x; nxt[o + 1] = b.y - c.y; nxt[o + 2] = b.z - c.z; side[i * 2 + k] = k ? 1 : -1; sk[i * 2 + k] = path.cum[i];
      }
      if (i < n - 1) idx.set([2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2], i * 6);
    }
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aPrev', new THREE.BufferAttribute(prv, 3)); g.setAttribute('aNext', new THREE.BufferAttribute(nxt, 3));
    g.setAttribute('aSide', new THREE.BufferAttribute(side, 1)); g.setAttribute('aS', new THREE.BufferAttribute(sk, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  const m = new THREE.ShaderMaterial({
    uniforms: { ...RIB, colCore: { value: new THREE.Color(core) }, colGlow: { value: new THREE.Color(glow) }, width: { value: width }, core: { value: coreW }, glowAmt: { value: glowAmt }, alphaK: { value: alpha }, base: { value: base },
      total: { value: path.total }, reveal: { value: 0 }, soft: { value: 1 }, trail: { value: 1 }, rate: { value: rate }, rev: { value: rev ? 1 : 0 }, veh: { value: [-1, -1, -1, -1] },
      hubA: HUBU[hubs[0]] || HUBU.none, hubB: HUBU[hubs[1]] || HUBU.none,
      shift: { value: lane ? lane.shift : 0 }, fadeA: { value: new THREE.Vector2(...(lane?.fa || [0, 0])) }, fadeB: { value: new THREE.Vector2(...(lane?.fb || [0, 0])) } },
    vertexShader: RIB_VERT, fragmentShader: RIB_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation,          // the brightest wins: routes sharing a road never pile up
  });
  m.userData.px = { width, coreW, shift: lane ? lane.shift : 0 };
  const mesh = new THREE.Mesh(g, m); mesh.position.copy(c); mesh.renderOrder = 5; mesh.frustumCulled = false; overlay.add(mesh); ribbons.push(mesh); return mesh;
}
// .
const VEIN_VERT = RIB_VERT.replace('attribute float aSide, aS;', 'attribute float aSide, aS, aT0, aL; varying float vT0, vL;').replace('vSide = aSide;', 'vT0 = aT0; vL = aL; vSide = aSide;');
const VEIN_FRAG = /* glsl */`
uniform vec3 colCore, colGlow; uniform vec2 oct; uniform float width, core, alphaK, time, lap, grow;
varying float vSide, vS, vKill, vT0, vL; varying vec3 vW;
uniform float fogAmt;
${HORIZON}
void main() {
  float g = time < lap ? (time - vT0) * grow : 1e9;                 // the first lap: drawn out from the city from its first arrival
  if (vKill > .001 || vS > g) discard;
  float px = abs(vSide) * width;
  float x = fract(vS / (oct.x * .5) - time * .55), pl = smoothstep(.55, .95, x) * (1. - smoothstep(.95, 1., x));   // light flowing outwards
  float head = g < 1e8 ? exp(-pow((g - vS) / 1.2, 2.)) : 0.;
  float coreA = 1. - smoothstep(core - .6, core + .6, px), glowA = exp(-pow(px / (width * .42), 2.)) * (1. - smoothstep(width - 1., width, px));
  float vis = horizonVis(vW) * (1. - .9 * fogAmt * smoothstep(.16, .78, length(cameraPosition - vW) / hzDist)) * alphaK * (1. - .8 * smoothstep(.35, 1., vS / vL));
  vec3 col = colCore * coreA * (.5 + .5 * pl + head) + colGlow * glowA * (.3 + .7 * pl + 1.2 * head);
  gl_FragColor = vec4(col * vis, max(coreA, glowA * .7) * vis);
  #include <colorspace_fragment>
}`;
const VEIN_U = { ...RIB, colCore: { value: new THREE.Color(0xD6F2FF) }, colGlow: { value: new THREE.Color(0x38BDF8) }, width: { value: 3.2 }, core: { value: .75 }, alphaK: { value: .62 },
  lap: { value: LOOP }, grow: { value: 9 }, total: { value: 0 }, shift: { value: 0 }, fadeA: { value: new THREE.Vector2(0, 0) }, fadeB: { value: new THREE.Vector2(0, 0) } };
function buildVeins(T0) {                    // T0: each city's first arrival on the first lap (film s)
  const list = []; for (const [k, vs] of Object.entries(VEINS)) if (T0[k] !== undefined) for (const v of vs) if (v.length > 1) list.push([k, roadLL(v, .6)]);
  const hs = heightsFor('veins', list.flatMap(([, v]) => v)), O = ll(44, -80);
  let n = 0; for (const [, v] of list) n += v.length;
  const pos = new Float32Array(n * 6), prv = new Float32Array(n * 6), nxt = new Float32Array(n * 6), side = new Float32Array(n * 2), sk = new Float32Array(n * 2), t0 = new Float32Array(n * 2), ln = new Float32Array(n * 2), idx = [];
  let o = 0, h = 0; const pa = V3(), pb = V3();
  for (const [k, v] of list) {
    const path = new Path(v.map(p => ll(p[0], p[1], hs[h++] + 0.12)));
    for (let i = 0; i < v.length; i++) {
      const p = path.pts[i], a = path.at(Math.max(0, path.cum[i] - .5) / path.total, pa), b = path.at(Math.min(path.total, path.cum[i] + .5) / path.total, pb);
      for (let s = 0; s < 2; s++) {
        const j = (o + i) * 2 + s, q = j * 3;
        pos[q] = p.x - O.x; pos[q + 1] = p.y - O.y; pos[q + 2] = p.z - O.z; prv[q] = a.x - O.x; prv[q + 1] = a.y - O.y; prv[q + 2] = a.z - O.z; nxt[q] = b.x - O.x; nxt[q + 1] = b.y - O.y; nxt[q + 2] = b.z - O.z;
        side[j] = s ? 1 : -1; sk[j] = path.cum[i]; t0[j] = T0[k]; ln[j] = path.total;
      }
      if (i < v.length - 1) { const b0 = (o + i) * 2; idx.push(b0, b0 + 1, b0 + 2, b0 + 1, b0 + 3, b0 + 2); }
    }
    o += v.length;
  }
  const g = new THREE.BufferGeometry();
  for (const [nm, arr, sz] of [['position', pos, 3], ['aPrev', prv, 3], ['aNext', nxt, 3], ['aSide', side, 1], ['aS', sk, 1], ['aT0', t0, 1], ['aL', ln, 1]]) g.setAttribute(nm, new THREE.BufferAttribute(arr, sz));
  g.setIndex(idx);
  // drawn over the buildings (depthTest off): a city's fringe covers the ground its veins run over, and they should read as coming out of
  // its dot, which is itself drawn over everything
  const m = new THREE.ShaderMaterial({ uniforms: VEIN_U, vertexShader: VEIN_VERT, fragmentShader: VEIN_FRAG, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation });
  m.userData.px = { width: 3.2, coreW: .75, shift: 0 };
  const mesh = new THREE.Mesh(g, m); mesh.position.copy(O); mesh.renderOrder = 4.9; mesh.frustumCulled = false; overlay.add(mesh); ribbons.push(mesh);
}
// the same horizon test for the vehicles, labels and rings
const hzA = V3();
function horizonVis(p) {
  const C = camera.position, hzd = Math.sqrt(Math.max(C.lengthSq() - R * R, 1)), L = hzA.copy(p).sub(C).length(); hzA.divideScalar(L);
  const b = C.dot(hzA), c2 = C.lengthSq() - b * b, g = b < 0 ? Math.sqrt(Math.max(c2, 0)) - R : C.length() - R;
  const sky = smooth(-hzd * .012, 0, g) * smooth(.3, .55, L / hzd), hit = -b - Math.sqrt(Math.max(R * R - c2, 0));
  const behind = g < 0 && b < 0 ? smooth(0, hzd * .02, L - hit) : 0;
  return (1 - sky) * (1 - behind);
}
// where each hub's dot is in the drawing buffer this frame: a route is faded out within 3-11 px of it, along its first stretch
function updateHubFade() {
  const bw = renderer.domElement.width, bh = renderer.domElement.height, pr = renderer.getPixelRatio(), kpx = 2 * Math.tan(camera.fov * D2R / 2) / viewH;
  RIB.hubR.value.set(3 * pr, 11 * pr);
  for (const [k, p] of Object.entries(HUBP)) {
    const u = HUBU[k].value; hzA.copy(p).project(camera);
    if (Math.abs(hzA.z) > 1) { u.set(-1e6, -1e6, -1, 0); continue; }                  // behind the camera
    u.set((hzA.x * .5 + .5) * bw, (hzA.y * .5 + .5) * bh, 60 * p.distanceTo(camera.position) * kpx, 0);   // the fade reaches as far along a route as 60 px of screen
  }
}

const routes = [], labels = [], arrival = {}, HUBP = {}, hubDots = [], frontDots = [], hubFrame = {};     // HUBP: each dot's point (v6); frontDots: the truck routes, each with its drawing end's dot (v10); hubFrame: each warehouse's ground frame (v11)
const customsP = V3();
function label(html, cls, kind, p, key, dx = -3) { const el = document.createElement('div'); el.className = 'lbl ' + cls; el.innerHTML = html; labelBox.appendChild(el); labels.push({ el, p, kind, key, dx }); return labels[labels.length - 1]; }
const TRUCK_LOOK = { core: 0xF4F8FF, glow: 0xA9C8FF, width: 7, coreW: 1.0, glowAmt: .8, alpha: .95, rate: 1.1, smoothKm: 2.5, base: .62 };  // white roads, as v3
const PLANE_LOOK = { core: 0xCDF3FF, glow: 0x38BDF8, width: 8, coreW: 1.05, glowAmt: 1.1, alpha: 1, rate: 1.7, base: .5 };                // the globe page's arc colour
const hubRings = [];                               // a steady ring at each hub and airport, at every height (v5: the planes' starting points had no mark)
let S_HUB = 1.5, TRUCK_HUB_KM = .4;                // v11: km to a warehouse model unit; a truck's length at a warehouse (set in buildStory)
const hubAt = (key, x, z, y = 0) => { const H = hubFrame[key]; return H.p.clone().addScaledVector(H.ex, x * S_HUB).addScaledVector(H.ez, z * S_HUB).addScaledVector(H.up, y * S_HUB); };   // a point of a warehouse's model, on the ground (km)
// v11: a route's hub end, rebuilt to run into its warehouse: from the road's point nearest the door (in its first 25 km), a smooth curve
// to the door, then straight in through it to WHD.inset inside, where the route ends out of sight. road: points from the hub outwards.
// Returns the new points (the hub end first), how many of the road's points were dropped, and how many were added before the rest.
function dockPath(key, dx, dz, road) {
  const H = hubFrame[key], out = Math.sign(dx), door = hubAt(key, dx + out * .02, dz), inside = hubAt(key, dx - out * WHD.inset, dz);
  let best = 1, bd = Infinity;
  for (let i = 1, s = 0; i < road.length; i++) { s += road[i].distanceTo(road[i - 1]); if (s > 25) break; const d = road[i].distanceTo(door); if (d < bd) { bd = d; best = i; } }
  const J = road[best], dirJ = road[Math.min(best + 1, road.length - 1)].clone().sub(J).normalize(), a = Math.max(.25, bd * .42);
  const c1 = door.clone().addScaledVector(H.ex, out * a), c2 = J.clone().addScaledVector(dirJ, -a), pts = [inside, hubAt(key, dx, dz)];
  for (let k = 0; k < 24; k++) { const u = k / 24, v = 1 - u; pts.push(door.clone().multiplyScalar(v * v * v).addScaledVector(c1, 3 * v * v * u).addScaledVector(c2, 3 * v * u * u).addScaledVector(J, u * u * u)); }
  return { pts: pts.concat(road.slice(best)), drop: best, add: pts.length };
}
const dockLen = (pts, add) => { let l = 0; for (let i = 1; i < add; i++) l += pts[i].distanceTo(pts[i - 1]); return l; };   // v12: the length of a dockPath's warehouse end

// v12: the story's pacing. LANE_PX: how far each line keeps to the right of its road's middle (px), so a road's line in and line out run
// side by side. IN_LEAD: how far ahead (in its first truck's own seconds) a line in draws itself. ARR_GAP, DEP_GAP: the least time between
// two trucks reaching, or leaving, one warehouse on the first lap. KR_T, KR_P: how much faster than its first truck (in that truck's own
// time) a line out or the crossing draws itself in, and a flight's (v7's: version 6's pace). FEED_T: the trip to each airport (s).
const LANE_PX = 4, IN_LEAD = 0.8, ARR_GAP = 0.6, DEP_GAP = 0.6, KR_T = Math.max(1.05, 1.25 * REVEAL / PACE), KR_P = Math.max(1.05, 1.6 * REVEAL / PACE);
const OUT_SLOW = 1.25, FEED_T = { syr: 16 * OUT_SLOW, yow: 12 * OUT_SLOW };
let V_HUB = 1;                                    // v12: a truck's pace at a warehouse (km/s): the crossing's (set in buildStory)
// v12: trucks slow down as they near a warehouse and pull away from one slowly (v5-v11 kept one speed the whole way, so close up they
// raced in and out of the doors). Within WARP_D0 km of the door a truck moves at V_HUB; beyond, its speed grows as (distance -
// WARP_D0)^1.5 until it reaches its own speed on the open road — the same rise for every truck, so none overtakes another near a
// warehouse. A Warp maps the seconds since a truck set off to how far along its route it is, and back.
const WARP_D0 = 0.8, WARP_K = 0.45;
class Warp {
  constructor(path, vC, atStart, atEnd) {
    const P = path.total, S = [0], T = [0], dh = s => Math.min(atStart ? s : Infinity, atEnd ? P - s : Infinity), v = s => Math.min(vC, V_HUB + WARP_K * Math.max(0, dh(s) - WARP_D0) ** 1.5);
    for (let s = 0; s < P;) { const s2 = Math.min(P, s + (dh(s) < 30 ? .1 : 2)); T.push(T[T.length - 1] + (s2 - s) * (1 / v(s) + 1 / v(s2)) / 2); S.push(s2); s = s2; }
    this.S = Float64Array.from(S); this.T = Float64Array.from(T); this.total = this.T[this.T.length - 1]; this.P = P; this.vC = vC;
  }
  pos(tau) {                                       // seconds since it set off -> km along
    const T = this.T, S = this.S; if (tau <= 0) return 0; if (tau >= this.total) return this.P;
    let lo = 0, hi = T.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= tau) lo = m; else hi = m; }
    return S[lo] + (S[hi] - S[lo]) * (tau - T[lo]) / (T[hi] - T[lo]);
  }
  timeAt(s) {                                      // km along -> seconds since it set off
    const T = this.T, S = this.S; if (s <= 0) return 0; if (s >= this.P) return this.total;
    let lo = 0, hi = S.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    return T[lo] + (T[hi] - T[lo]) * (s - S[lo]) / (S[hi] - S[lo]);
  }
}
const warpFor = (path, total, atStart, atEnd) => { let lo = V_HUB, hi = 400; for (let i = 0; i < 36; i++) { const m = (lo + hi) / 2; new Warp(path, m, atStart, atEnd).total > total ? lo = m : hi = m; } return new Warp(path, hi, atStart, atEnd); };   // the open-road speed that makes the trip take `total` s
// v12: how far (km) from its warehouse a line in leaves the opening's view, followed outwards (at a 1920 x 911 window, as refDist does)
function edgeOf(path, cam) {
  const P = path.total, q = V3();
  for (let d = 0; d < Math.min(P, 150); d += .25) { path.at((P - d) / P, q).project(cam); if (q.z > 1 || Math.abs(q.x) > 1 || Math.abs(q.y) > 1) return d; }
  return Math.min(P, 150);
}
// a route's first departure on the first lap, no earlier than its start (the story): its trucks or planes leave every LOOP/n s from off
const firstDep = r => { let best = Infinity; for (let i = 0; i < r.n; i++) { let d = mod(r.off + i * LOOP / r.n, LOOP); if (d < r.start - 1e-6) d += LOOP; best = Math.min(best, d); } return best; };
// v12: how much of LANE_PX a route keeps at s km along: none in a warehouse's door, all of it 0.6 km beyond the curve to the door
const laneK = (r, s) => (r.laneA ? smooth(r.laneA, r.laneA + .6, s) : 1) * (r.laneB ? smooth(r.laneB, r.laneB + .6, r.path.total - s) : 1);

async function buildStory() {
  // v11: the two warehouses' frames on the ground (+X along WH_BRG, towards the bridge), and their size: one size on the ground for
  // the whole lap (see the buildings), 100 px to a model unit as the view passes nearest to looking straight at them
  const hs = heightsFor('hubs', [WH.pre, WH.ogd, ...AIR_KEYS.map(k => AIRPORT[k].ll)]), airH = Object.fromEntries(AIR_KEYS.map((k, j) => [k, hs[2 + j]]));
  for (const [i, k] of ['pre', 'ogd'].entries()) {
    const p = ll(WH[k][0], WH[k][1], hs[i] + 0.12), up = p.clone().normalize(), no = V3(), ea = V3(); frameAt(p, up, no, ea);
    const th = (WH_BRG[k] - 90) * D2R;
    hubFrame[k] = { p, up, ex: ea.clone().multiplyScalar(Math.cos(th)).addScaledVector(no, -Math.sin(th)), ez: no.clone().multiplyScalar(Math.cos(th)).addScaledVector(ea, Math.sin(th)).negate() };
  }
  S_HUB = TIER_PX.hub * VSIZE * KREF * (refDist(hubFrame.pre.p) + refDist(hubFrame.ogd.p)) / 2; TRUCK_HUB_KM = WHD.truck * S_HUB;
  HUBP.pre = hubFrame.pre.p.clone(); HUBP.ogd = hubFrame.ogd.p.clone(); for (const k of AIR_KEYS) HUBP[k] = ll(AIRPORT[k].ll[0], AIRPORT[k].ll[1], airH[k] + 0.03);      // v13: six airports
  // the crossing, warehouse to warehouse: a consolidated load leaves one warehouse's border door, cleared for customs, crosses the bridge
  // and goes in at the other's (v11). v12: each way on its own line, keeping right, so the two never join in the middle
  const crossLL = roadLL(ROAD_LL.crossing, 0.04), crossH = heightsFor('crossing', crossLL), cp = crossLL.map((p, i) => ll(p[0], p[1], crossH[i] + 0.03)), core = new Path(cp).total;
  V_HUB = core * PACE / 8;                         // the crossing's pace (v6: 8 s over the road; v7: half) — and, v12, every truck's at a warehouse
  const across = (a, b) => {
    const A = dockPath(a, WHD.L / 2, WHD.bOut, a === 'pre' ? cp : cp.slice().reverse()), B = dockPath(b, WHD.L / 2, WHD.bIn, A.pts.slice().reverse());
    return { path: new Path(B.pts.slice().reverse()), d0: dockLen(A.pts, A.add), d1: dockLen(B.pts, B.add) };
  };
  const XL = { ...TRUCK_LOOK, width: 7, coreW: 1.4, smoothKm: 0.06, base: .7 }, nS = Math.round(LOOP * PACE / 1.35), nN = Math.round(LOOP * PACE / 2.1);     // as far apart on the bridge as in v6
  const crossing = (a, b, n) => { const { path, d0, d1 } = across(a, b); return { kind: 'truck', cls: 'x', dir: 'cross', cross: true, from: a, to: b, path, n, dur: path.total / V_HUB, px: 46,
    line: routeLine(path, XL, false, null, [a, b], { shift: LANE_PX, fa: [d0, d0 + .6], fb: [d1, d1 + .6] }), laneA: d0, laneB: d1,
    border: (path.cum[1] + .6 * TRUCK_HUB_KM) / path.total, customsAt: hubAt(a, WHD.L / 2 + .05, WHD.bOut, WHD.H + .1), prev: new Float32Array(n).fill(-1) }; };
  const xPre = crossing('pre', 'ogd', nS), xOgd = crossing('ogd', 'pre', nN);
  routes.push(xPre, xOgd);
  // every road, two lines (v12): OUT of its warehouse through one of the two out doors, and IN to it through one of the two in doors (v11:
  // one line, both ways, through one door); and the road from each warehouse to its airport, out only — air freight leaves from there
  // (v11: both ways). nth: a road's place in its warehouse's order, the airport road first; the doors are taken in turn by it, so trucks
  // leaving one after another use the two doors by turns
  // v13: the roads to the four other airports come last in each warehouse's order
  const more = h => AIR_KEYS.filter(k => !AIRPORT[k].main && AIRPORT[k].hub === h).map(k => [h, k, true]);
  const roads = [['us', 'syr', true], ...TRUCKS.us.map(k => ['us', k, false]), ...more('us'), ['ca', 'yow', true], ...TRUCKS.ca.map(k => ['ca', k, false]), ...more('ca')], nth = { us: 0, ca: 0 };
  const laid = [];
  for (const [hub, k, air] of roads) {
    const n0 = nth[hub]++, key = HUB[hub].roadKey, pts = roadLL(air ? ALL_AIR_ROADS[k] : ROAD_LL[k], 1.5), hs7 = heightsFor(`road ${hub} ${k} ${air ? 'air' : 'land'}`, pts), p3 = pts.map((p, i) => ll(p[0], p[1], hs7[i] + 0.15));
    // v8: the ground's side slope under the road, from the heights 1 km either side (as exaggerated as the road's own)
    const hsd = heightsFor(`beside ${hub} ${k} ${air ? 'air' : 'land'}`, sidePoints(pts));
    const sideOf = d => { const side = new Float32Array(d.pts.length); for (let i = d.drop; i < pts.length; i++) side[i - d.drop + d.add] = (hsd[2 * i] - hsd[2 * i + 1]) / 2; return side; };
    const dO = dockPath(key, -WHD.L / 2, WHD.dOut[n0 % 2], p3);
    if (air) dO.pts[dO.pts.length - 1] = HUBP[k].clone();                                       // the airport end: its dot
    const out = new Path(dO.pts); out.setSide(sideOf(dO));
    let inn = null, inDock = 0;
    if (!air) { const dI = dockPath(key, -WHD.L / 2, WHD.dIn[n0 % 2], p3), side = sideOf(dI).reverse().map(x => -x); inn = new Path(dI.pts.slice().reverse()); inn.setSide(side); inDock = dockLen(dI.pts, dI.add); }   // run from the city: its right is the other side
    laid.push({ hub, k, air, n0, out, outDock: dockLen(dO.pts, dO.add), inn, inDock });
    await rest();
  }
  const refCam = new THREE.PerspectiveCamera(45, 1920 / 911, 1, 100000); refCam.setViewOffset(1920, 911, -OFFX * 1920, 0, 1920, 911); placeCamera(0, refCam);
  const ins = [], outs = { us: [], ca: [] };
  for (const { hub, k, air, n0, out: pO, outDock, inn: pI, inDock } of laid) {
    const key = HUB[hub].roadKey, jj = hub === 'us' ? TRUCKS.us.indexOf(k) : TRUCKS.us.length + TRUCKS.ca.indexOf(k), nr = air ? (AIRPORT[k].main ? 3 : 2) : nPer(jj);
    const vC = pO.total / (clamp(10 + pO.total / 45, 14, 48) / PACE);                         // v7's speed on the open road
    const wO = air && AIRPORT[k].main ? warpFor(pO, FEED_T[k], true, false) : new Warp(pO, vC / OUT_SLOW, true, false);    // v13: out 25% slower
    const o = { kind: 'truck', cls: 'out', dir: 'out', hub, path: pO, warp: wO, dur: wO.total, n: nr, px: 34, dest: air ? undefined : k, air: air ? k : undefined, nth: n0,
      line: routeLine(pO, TRUCK_LOOK, false, null, air ? [key, k] : [key], { shift: LANE_PX, fa: [outDock, outDock + .6] }), laneA: outDock };
    outs[hub].push(o); routes.push(o);
    if (pI) {
      const wI = new Warp(pI, vC, false, true);
      const r = { kind: 'truck', cls: 'in', dir: 'in', hub, path: pI, warp: wI, dur: wI.total, n: nr, px: 34, dest: k, nth: n0, edge: edgeOf(pI, refCam),
        line: routeLine(pI, TRUCK_LOOK, false, null, [null, key], { shift: LANE_PX, fb: [inDock, inDock + .6] }), laneB: inDock };
      ins.push(r); routes.push(r);
    }
  }
  // the first lap's timetable (film seconds; from then on each truck or plane repeats every LOOP/n s). In: each road's first truck reaches
  // its warehouse so that its line comes in past the edge of the view 0.3-3.2 s into the film, no two at one warehouse closer than ARR_GAP
  const firstIn = {};
  for (const hub of ['us', 'ca']) {
    const list = ins.filter(r => r.hub === hub);
    for (const r of list) r.arrive = r.warp.total - r.warp.timeAt(r.path.total - r.edge) + (.3 + (r.nth * .83) % 2.9) + IN_LEAD;
    list.sort((a, b) => a.arrive - b.arrive);
    for (let i = 1; i < list.length; i++) list[i].arrive = Math.max(list[i].arrive, list[i - 1].arrive + ARR_GAP);
    for (const r of list) { r.dep1 = r.arrive - r.dur; r.off = mod(r.dep1, LOOP); r.start = -Infinity; }
    firstIn[HUB[hub].roadKey] = list[0].arrive;
  }
  // the crossing starts from each warehouse as its first truck comes in; each warehouse's trucks start out as the first crossing truck
  // reaches it — the airport road first, then the rest, DEP_GAP apart
  for (const x of [xPre, xOgd]) { x.off = x.start = x.dep1 = firstIn[x.from] + .4; x.arrive = x.dep1 + x.dur; }
  const tOut = { ogd: xPre.arrive + .4, pre: xOgd.arrive + .4 }, feedArr = {};
  for (const hub of ['us', 'ca']) outs[hub].sort((a, b) => a.nth - b.nth).forEach((r, i) => { r.off = r.start = r.dep1 = tOut[HUB[hub].roadKey] + i * DEP_GAP; if (r.air) feedArr[r.air] = r.dep1 + r.dur; });
  // the flights, out from each airport's runway: turboprops on the shorter flights, twin jets on the longer (v6). v12: out only
  // (v5-v11 also flew back in). Syracuse's leave once the first truck from Ogdensburg has got there, as the camera passes Syracuse;
  // Ottawa's as the camera comes home past Ottawa (as v11's) — never before a truck from Prescott has reached Ottawa's airport. v13: the
  // four other airports' once their first truck is in, a few seconds apart, and each once a lap (Syracuse's and Ottawa's once or twice)
  const flights = [];
  // v13: Syracuse's 0.3 s apart (v12: 0.45), so more of them take off while Syracuse is in view — it crosses the view from 33.5 to 40.5 s.
  // The four other airports are in view only as the camera comes home (at a 1920 x 911 window: Montréal 109-126 s, Albany 112-118,
  // Toronto 121-131, Buffalo 121-132), so their few flights leave then, 2.5 s apart — on the first lap too, as their trucks are in by 81 s
  const SEC_DEP = { yul: 110, alb: 112.5, yyz: 121.5, buf: 122.5 };
  for (const a of AIR_KEYS) FLIGHTS[a].forEach((k, i) => flights.push([a, k, a === 'syr' ? feedArr.syr + .5 + i * .3 : a === 'yow' ? LOOP - 24 + i * 1.1 : SEC_DEP[a] + i * 2.5, i]));
  const ends = heightsFor('flights', flights.map(([, k]) => [DEST[k][2], DEST[k][3]]));
  for (const [fi, [a, k, dep, i]] of flights.entries()) {
    const AP = AIRPORT[a], A = AP.ll, to = [DEST[k][2], DEST[k][3]], plan = planFlight(A, to, AP.hub, AP.rwy, fi % 2 ? 1 : -1);   // v13: on its own side of the border
    const ptype = ll(A[0], A[1]).normalize().angleTo(ll(to[0], to[1]).normalize()) * R < 1800 ? 'prop' : 'jet';
    const pOut = flightPath(A, to, airH[a], ends[fi], 'from', AP.rwy, plan.side, plan.vias), dur = (12 + pOut.total / 150) / PACE;
    const r = { kind: 'plane', cls: 'air', ptype, dir: 'out', hub: AP.hub, airport: a, path: pOut, line: routeLine(pOut, PLANE_LOOK, false, null, [a]), n: AP.main ? nPer(i) : 1, dur, off: mod(dep, LOOP), px: 60, dest: k, h0: airH[a], h1: ends[fi], start: feedArr[a] };
    r.dep1 = firstDep(r); routes.push(r);
    await rest();
  }
  for (const r of routes) {
    r.end = r.path.pts[r.path.pts.length - 1]; r.front = 0;
    if (r.cls === 'in') arrival[r.dest] = -1;                                                   // a city a line comes in from: labelled from the start
    else if (r.kind === 'plane') arrival[r.dest] = Math.min(arrival[r.dest] ?? Infinity, r.dep1);  // a city only a plane goes to: when its first plane sets off
    if (r.kind === 'truck') {
      // v11: how far in from each end a truck is inside a warehouse's hall (from its start, and from its end; -1: no warehouse there)
      const c = r.path.cum, P = r.path.total;
      r.hallA = r.cls === 'in' ? -1 : c[1] + .45 * TRUCK_HUB_KM; r.hallB = r.cls === 'out' ? -1 : P - c[c.length - 2] + .45 * TRUCK_HUB_KM;
      r.dot = document.createElement('div'); r.dot.className = 'frontdot'; labelBox.appendChild(r.dot); frontDots.push(r);      // v10
    }
  }
  // v13: the veins, each city's from its first truck's or plane's arrival on the first lap
  const T0 = {}; for (const r of routes) if (r.dir === 'out' && r.dest) T0[r.dest] = Math.min(T0[r.dest] ?? Infinity, r.dep1 + r.dur);
  buildVeins(T0); await rest();
  // the dots: each warehouse's (at its centre, at every height, fading out close up, where the warehouse itself marks the place) and
  // each airport's, where its flights and its trucks start. Close up the warehouses are labelled one by one; from higher up one label
  // sits beside the two dots
  label('Prescott, ON', 'hub', 'local', hubAt('pre', 0, -WHD.D / 2 - .16), undefined, 11); label('Ogdensburg, NY', 'hub', 'local', hubAt('ogd', 0, -WHD.D / 2 - .12), undefined, 11);
  for (const k of AIR_KEYS) label(AIRPORT[k].name, 'hub', 'air', HUBP[k], undefined, 11);
  const local = [[44.790, -75.470, 'Canada', 'region'], [44.645, -75.420, 'United States', 'region'], [44.633, -75.615, 'St. Lawrence River', 'river']];
  heightsFor('river', local).forEach((h, i) => label(local[i][2], local[i][3], 'local', ll(local[i][0], local[i][1], h + 0.05)));
  label('Prescott, ON · Ogdensburg, NY', 'hubmark', 'hub', HUBP.ogd, undefined, 13).anchorHubs = true;
  for (const k of [...AIR_KEYS, 'ogd', 'pre']) { const el = document.createElement('div'); el.className = 'hubdot'; labelBox.appendChild(el); hubDots.push({ el, p: HUBP[k], k }); }
  hubRings.push([HUBP.pre, 0.4, 'pre'], [HUBP.ogd, 1.2, 'ogd'], ...AIR_KEYS.map((k, j) => [HUBP[k], j * .8 % 1.6]));
  const keys = Object.keys(DEST).filter(k => arrival[k] !== undefined);
  heightsFor('labels', keys.map(k => [DEST[k][2], DEST[k][3]])).forEach((h, i) => { const d = DEST[keys[i]]; label(`<span class="dot"></span>${d[0]}, ${d[1]}`, 'city', 'city', ll(d[2], d[3], h + 0.3), keys[i]); });
  // the buildings (v10), each its one size on the ground (v11), standing on the ground at each place (heights a little finer than the labels')
  // v13: each city's buildings follow its night lights and stand on its ground (placeEnv), six places read at a time
  const hC = heightsFor('cities', keys.map(k => [DEST[k][2], DEST[k][3]])), made = [];
  for (const [i, k] of keys.entries()) {
    const d = DEST[k], tier = TIER[k] || 'mid', p = ll(d[2], d[3], hC[i]), scW = placeKm(p, TIER_PX[tier]);
    made.push({ c: cityGeo(k, placeEnv(k, p, placeRot(k), scW, FRINGE[tier].r1)), p, scW });
    await rest();
  }
  made.forEach(({ c, p, scW }, i) => { addPlace(c, p, keys[i], scW); labels.find(l => l.key === keys[i]).place = places[places.length - 1]; });
  for (const k of ['pre', 'ogd']) hubPlace[k] = addPlace(hubGeo(k), hubFrame[k].p, k, S_HUB);
  for (const k of AIR_KEYS) { const c = airGeo(), A = AIRPORT[k].ll, p = ll(A[0], A[1], airH[k]); addPlace(c, p, k, placeKm(p, c.px)); }
  customsP.copy(routes[0].customsAt);
  resize();
}

// ---------- build: base pictures, the story, the plan, then the tiles the first seconds need ----------
function resize() {
  const w = hero.clientWidth, h = hero.clientHeight; if (w < 50 || h < 50 || planned && w === viewW && h === viewH) return;
  viewW = w; viewH = h;
  renderer.setSize(viewW, viewH, false); camera.aspect = viewW / viewH; camera.setViewOffset(viewW, viewH, -OFFX * viewW, 0, viewW, viewH); camera.updateProjectionMatrix();
  const pr = renderer.getPixelRatio(); RIB.res.value.set(viewW * pr, viewH * pr);
  for (const r of ribbons) { const u = r.material.uniforms, px = r.material.userData.px; u.width.value = px.width * pr; u.core.value = px.coreW * pr; u.shift.value = px.shift * pr; }
  glareMat.uniforms.aspect.value = viewW / viewH;
  if (planned) { clearTimeout(planTimer); planTimer = setTimeout(fitPlan, 350); }
  if (held) drawAgain(performance.now() + 5000);
}
async function whole(uniform, name) { const tx = await tex(`base/${name}.avif`); renderer.initTexture(tx); U[uniform].value = tx; }
async function build() {
  await whole('gDay', 'world-day'); await whole('rDay', 'region-day');
  const globe = new THREE.Mesh(new THREE.SphereGeometry(R - 1.5, 256, 128), globeMat); globe.renderOrder = 0; scene.add(globe);
  resize(); await rest();
  await buildStory(); await rest();
  await fitPlan();
  // the still gives way only to a picture that is complete: the first moment's tiles, and nothing else yet
  const opening = leavesAt[0].map(c => c.tile), late = performance.now() + 60000;
  for (const tl of opening) tl.request(0);
  syncTextures(0); curStep = 0; syncStamp = planStamp;
  while (!opening.every(tl => tl.tex)) {
    if (over || performance.now() > late || opening.some(tl => tl.state === 'loaded' && !tl.blob)) throw new Error('its first pictures did not arrive');
    await new Promise(wait => setTimeout(wait, 100));
  }
  await Promise.all([renderer.compileAsync(scene, camera), renderer.compileAsync(overlay, camera)]);
  await warmUp();
}
// hands everything to the graphics card, one thing at a time: all at once, it would hold the page up for the best part of a second
async function warmUp() {
  const was = new Map(), meshes = [];
  for (const world of [scene, overlay]) world.traverse(o => {
    was.set(o, [o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false;
    if (o.isMesh) { o.layers.set(1); meshes.push([world, o]); }
  });
  placeCamera(0, camera);
  for (const [world, o] of meshes) { o.layers.set(0); renderer.render(world, camera); o.layers.set(1); await rest(); }
  for (const [, o] of meshes) o.layers.set(0);
  for (const [o, [visible, culled]] of was) { o.visible = visible; o.frustumCulled = culled; }
}

// ---------- playing ----------
let t = 0, played = 0, last = 0, held = false, planTimer = 0, againTimer = 0, turn = 0, frames = 0, slow = 0;
// ---------- frame ----------
const pA = V3(), pB = V3(), pC = V3(), sA = V3(), vF = V3(), vU = V3(), vU2 = V3(), vRt = V3(), vS = V3(), MX = new THREE.Matrix4(), v4 = new THREE.Vector4();
let lastFlash = -9;
let flash = null;
function flashCustoms(p) {                         // never cut a flash short (v5: trucks cross both ways)
  if (played - lastFlash < 1.15) return;
  lastFlash = played; customsP.copy(p);
  flash = customs.animate([{ opacity: 0, transform: 'translateY(6px) scale(.9)' }, { opacity: 1, transform: 'none', offset: .18 }, { opacity: 1, transform: 'none', offset: .75 }, { opacity: 0, transform: 'translateY(-10px)' }], { duration: 1100, easing: 'ease-out' });
}
// v5-v11: trucks kept right by LANE_T of their length and planes by LANE_P, so the two ways passed side by side on one line. v12: a truck
// sits on its own line, LANE_PX to the right of the road's middle; the planes fly out only, on their lines (LANE_P 0)
const LANE_P = 0;
// v6's moving parts, in model units (see the models). Wheels and propellers turn at a steady, stylised rate — slow enough not
// to strobe at 30 or 60 frames a second (a real propeller's would) — and every puff is left where it was made, so a trail forms
// behind. Everything here is worked out from the clock alone, so any moment can be drawn on demand (renderAt).
const WHEEL_RPS = 2.2, PROP_RPS = 3.3;
const STACKS = [[.143, .305, .068], [.143, .305, -.068]], HEADL = [[.512, .088, .058], [.512, .088, -.058]];
const ENGINES = [[-.02, -.072, .165], [-.02, -.072, -.165]], PROPS = [[.180, .030, .135], [.180, .030, -.135]];
const STROBE = { jet: [[-.168, -.026, .485], [-.168, -.026, -.485]], prop: [[.025, .056, .535], [.025, .056, -.535]] };
const BEACON = { jet: [[.02, .058, 0], [.02, -.058, 0]], prop: [[-.10, .049, 0], [-.10, -.047, 0]] };
const grow = x => smooth(0, .035, x) * (1 - smooth(.97, 1, x));      // a vehicle grows out of its hub and shrinks into its destination
const GROW_P = 1.5, growPlane = (s, P, L) => smooth(0, GROW_P * L, s) * smooth(0, GROW_P * L, P - s);
const MW = new THREE.Matrix4(), MW2 = new THREE.Matrix4(), pE = V3(), pQ = V3();
// v8: tilting. WHEELBASE: steer axle to rear axle, in model units; PLANE_LEN: nose to tail. A plane banks atan(turn x BANK_R):
// about 25° where its path turns on a 30 km radius, never more than BANK_MAX.
const WHEELBASE = Math.max(...TRUCK_AXLES1, ...TRUCK_AXLES2) - Math.min(...TRUCK_AXLES1, ...TRUCK_AXLES2);
const PLANE_LEN = (jetBody.geometry.computeBoundingBox(), jetBody.geometry.boundingBox.max.x - jetBody.geometry.boundingBox.min.x);
const ROLL = 1 / 3, ROLL_MAX = Math.tan(12 * D2R);
const BANK_R = 14, BANK_MAX = 35 * D2R, GR = [0, 0], vN = V3(), tP = V3(), tA = V3(), tB = V3(), tX = V3();
function turnAt(path, s, w, up) {                  // how sharply a path turns at s (radians per km, to the right positive), from the way it runs over w km either side
  const T = path.total, a = clamp(s - w, 0, T), b = clamp(s + w, 0, T); if (b - a < 1e-3) return 0;
  path.at(clamp(s, 0, T) / T, tP); path.at(a / T, tA); path.at(b / T, tB);
  tA.subVectors(tP, tA); tB.sub(tP); tA.addScaledVector(up, -tA.dot(up)); tB.addScaledVector(up, -tB.dot(up));
  if (tA.lengthSq() < 1e-8 || tB.lengthSq() < 1e-8) return 0;
  return Math.atan2(tX.crossVectors(tB, tA).dot(up), tA.dot(tB)) / ((b - a) / 2);
}
function ring(p, k, hv) { const s = pulses.find(q => !q.visible); if (!s) return; s.visible = true; s.position.copy(p); s.scale.setScalar(.012 + .05 * k); s.material.opacity = (1 - k) * .9 * hv; }
function updateVehicles() {
  let nT = 0, nJ = 0, nPr = 0, nS = 0, nW1 = 0, nW2 = 0, nPB = 0; smoke.n = glow.n = 0;
  for (const s of pulses) s.visible = false;
  for (const [p, ph, wk] of hubRings) { const k = mod(played + ph, 1.6) / 1.5, hv = horizonVis(p) * (wk ? hubMarkK(wk) : 1); if (k < 1 && hv > 0) ring(p, k, hv); }      // the hubs, always (v11: a warehouse's fades as it grows on screen)
  const kpx = 2 * Math.tan(camera.fov * D2R / 2) / viewH, kd = Math.pow(cs.d, .4), pr = renderer.getPixelRatio();
  const sun = sunCam.lit, smokeL = .32 + .55 * sun, trailL = .42 + .55 * sun, nightK = sunCam.dark;      // v8: from the sun's height at the centre of the view
  const off3 = (o, s, up) => pQ.copy(pA).addScaledVector(vF, o[0] * s).addScaledVector(up, o[1] * s).addScaledVector(vRt, o[2] * s);
  for (const r of routes) {
    // the route draws itself in, smoothly and to the metre, a little ahead of its first vehicle, after a one-second start. After the
    // first lap it stays. v12: a line in draws in IN_LEAD of its first truck's seconds ahead of it, from beyond the opening's view; a line
    // out, and the crossing, KR_T times as fast as its first truck, along its own time (slow out of the door, faster on the open road)
    const u = r.line.material.uniforms, P = r.path.total;
    let front;
    if (r.cls === 'in') front = r.warp.pos(played - r.dep1 + IN_LEAD);
    else { const x = played - (r.dep1 - .6), tau = x <= 0 ? 0 : (r.kind === 'plane' ? KR_P : KR_T) * (x < 1 ? x * x / 2 : x - .5); front = r.warp ? r.warp.pos(tau) : Math.min(P, tau * P / r.dur); }
    u.reveal.value = front >= P - 1e-6 ? P * 1.0001 + 1 : front; r.front = Math.min(front, P);
    u.soft.value = cs.d * 0.08; u.trail.value = cs.d * (r.kind === 'plane' ? 0.75 : 0.45);      // the tip's length follows the camera's height (v4 also scaled it with the route, up to 70 km)
    const veh = u.veh.value; veh.fill(-1); let nv = 0;
    for (let i = 0; i < r.n; i++) {
      const tau = mod(t - r.off - i * LOOP / r.n, LOOP), raw = tau / r.dur;
      // v12: not before its route's start in the story (v5-v11: not before the film began; a truck coming in may have set off before it)
      if (played - tau < r.start - 1e-3) { if (r.prev) r.prev[i] = -1; continue; }
      if (raw > 1) {                                // arrived: a ring at the far city (the hubs ring all the time)
        if (r.dir === 'out' && r.dest) { const k = (raw - 1) * r.dur / 1.6, hv = k < 1 ? horizonVis(r.end) : 0; if (hv > 0) ring(r.end, k, hv); }
        if (r.prev) r.prev[i] = -1; continue;
      }
      const sAl = r.warp ? r.warp.pos(tau) : raw * P, f = sAl / P;                              // where it is along the path (v12: slower near a warehouse)
      if (r.n <= 4 && nv < 4) veh[nv++] = sAl;                                                  // a brighter trail behind it on the route
      r.path.at(f, pA); const hv = horizonVis(pA); if (hv <= 0) continue;
      vU.copy(pA).normalize();
      // v11: a truck near a warehouse is drawn at the warehouse's scale, which is fixed on the ground, so the two agree and it fits its
      // doors; further out it is sized on screen, as before. It grows out of, and shrinks into, only its far end — at a warehouse it
      // drives in through a door and its route ends inside, out of sight (v5-v10: it shrank into the hub's dot). The crossing runs warehouse
      // to warehouse, at the warehouses' scale all the way.
      const dist = pA.distanceTo(camera.position), scr = r.px * VSIZE * kpx * kd * Math.pow(dist, .6) * Math.sqrt(hv);
      const hubD = r.cls === 'in' ? P - sAl : sAl;                                              // how far from its warehouse (v12: a line in ends at one)
      let base = scr, sc;
      if (r.kind === 'truck') { const w = r.cross ? 1 : 1 - smooth(2, 10, hubD); base = scr + (TRUCK_HUB_KM - scr) * w; sc = base * (r.cross ? 1 : r.cls === 'in' ? smooth(0, .035, raw) : 1 - smooth(.97, 1, raw)); }
      else sc = base * growPlane(raw * P, P, PLANE_LEN * base);
      const inHall = r.kind === 'truck' && (sAl < r.hallA || P - sAl < r.hallB);              // in a warehouse: no exhaust, no headlights
      const pxk = pr / (dist * kpx);                                                            // drawing-buffer pixels per km, at the vehicle
      if (sc <= 0) continue;
      {
        const hw = r.kind === 'truck' ? Math.max(.01, .42 * base) : Math.max(.2, .5 * PLANE_LEN * base);
        r.path.at(clamp((sAl + hw) / P), pB); r.path.at(clamp((sAl - hw) / P), pC); vF.subVectors(pB, pC);
        if (r.kind === 'truck') {
          vF.addScaledVector(vU, -vF.dot(vU)).normalize(); vRt.crossVectors(vF, vU);
          const lk = LANE_PX * dist * kpx; pB.addScaledVector(vRt, lk * laneK(r, sAl + hw)); pC.addScaledVector(vRt, lk * laneK(r, sAl - hw)); vF.subVectors(pB, pC);
        }
      }
      if (r.kind === 'truck') {
        if (nT >= MAXT) continue;
        r.path.grade(f * P, Math.max(.75, .5 * WHEELBASE * sc), GR); const gf = GR[0], gs = clamp(GR[1] * ROLL, -ROLL_MAX, ROLL_MAX);   // v12: every path runs the way its traffic goes
        vF.addScaledVector(vU, -vF.dot(vU)).normalize(); vRt.crossVectors(vF, vU);
        vN.copy(vU).addScaledVector(vF, -gf).addScaledVector(vRt, -gs).normalize();               // the ground's own up
        vF.addScaledVector(vU, gf).normalize(); vRt.crossVectors(vF, vN).normalize(); vN.crossVectors(vRt, vF);
        pA.addScaledVector(vRt, LANE_PX * laneK(r, sAl) * dist * kpx);                          // v12: on its own line, LANE_PX right of the road's middle
        MX.makeBasis(vF, vN, vRt).scale(vS.setScalar(sc)).setPosition(pA);
        truckBody.setMatrixAt(nT, MX); truckLights.setMatrixAt(nT, MX); truckLogo.setMatrixAt(nT, MX); nT++; shadows.setMatrixAt(nS++, MX);
        const th = -2 * PI * WHEEL_RPS * tau;                                                   // rolling forward
        for (const ax of TRUCK_AXLES1) wheels1.setMatrixAt(nW1++, MW2.multiplyMatrices(MX, MW.makeRotationZ(th).setPosition(ax, TRUCK_WHEEL_R, 0)));
        for (const ax of TRUCK_AXLES2) wheels2.setMatrixAt(nW2++, MW2.multiplyMatrices(MX, MW.makeRotationZ(th).setPosition(ax, TRUCK_WHEEL_R, 0)));
        // exhaust: a puff from each stack every 0.1 s, rising and drifting back over the trailer as it spreads and fades. It
        // travels with the truck: a truck here covers several of its own lengths a second on screen, so puffs left where they
        // were made thinned into a faint dotted line far behind it (tried first)
        for (let k = 0, a0 = mod(tau, .07); k < 11 && !inHall; k++) {
          const age = a0 + k * .07, a = age / .7; if (a > 1) break;
          const al = .62 * (1 - a) ** 1.3 * smooth(0, .06, age) * hv;
          for (const o of STACKS) { pQ.copy(pA).addScaledVector(vF, (o[0] - .55 * age) * sc).addScaledVector(vN, o[1] * sc).addScaledVector(vU, .16 * age * sc).addScaledVector(vRt, o[2] * (1 + .6 * a) * sc); smoke.add(pQ, (.10 + .24 * a) * sc * pxk, .86 * smokeL, .88 * smokeL, .92 * smokeL, al); }   // from the (tilted) stacks, rising straight up
        }
        if (nightK > .01 && !inHall) for (const o of HEADL) glow.add(off3(o, sc, vN), .2 * sc * pxk, 1, .86, .62, .8 * nightK * hv);
        if (r.border !== undefined) { const pv = r.prev[i]; if (pv >= 0 && pv !== f && (pv - r.border) * (f - r.border) <= 0 && cs.d < 60) flashCustoms(r.customsAt); r.prev[i] = f; }
      } else {
        const jet = r.ptype === 'jet';
        if ((jet ? nJ : nPr) >= MAXP) continue;
        const s0 = f * P, Lp = PLANE_LEN * sc;
        r.path.grade(s0, Math.max(.75, .5 * Lp), GR); const gf = GR[0];
        vF.addScaledVector(vU, -vF.dot(vU)).normalize(); vRt.crossVectors(vF, vU);
        const w2 = Math.max(3, .8 * Lp), bk = turnAt(r.path, s0, w2, vU), bank = clamp(Math.atan(bk * BANK_R), -BANK_MAX, BANK_MAX);
        vF.addScaledVector(vU, gf).normalize(); vU2.copy(vU).addScaledVector(vF, -vF.dot(vU)).normalize();
        vRt.crossVectors(vF, vU2); vU2.multiplyScalar(Math.cos(bank)).addScaledVector(vRt, Math.sin(bank)); vRt.crossVectors(vF, vU2).normalize();
        pA.addScaledVector(vRt, sc * LANE_P);
        MX.makeBasis(vF, vU2, vRt).scale(vS.setScalar(sc)).setPosition(pA);
        if (jet) { jetBody.setMatrixAt(nJ, MX); jetLights.setMatrixAt(nJ, MX); nJ++; }
        else {
          propBody.setMatrixAt(nPr, MX); propLights.setMatrixAt(nPr, MX); nPr++;
          const th = 2 * PI * PROP_RPS * played + i * 1.3;
          for (const o of PROPS) { MW2.multiplyMatrices(MX, MW.makeRotationX(th).setPosition(o[0], o[1], o[2])); blades.setMatrixAt(nPB, MW2); discs.setMatrixAt(nPB, MW2); nPB++; }
        }
        // strobes double-flash white at the wingtips; a red beacon pulses on top and underneath
        const ph = played + r.off * 1.37 + i * .41, s1 = mod(ph, 1.2), b1 = mod(ph + .5, 1.0);
        const strobe = Math.min(1, Math.exp(-(((s1 - .03) / .03) ** 2)) + Math.exp(-(((s1 - .17) / .03) ** 2))), beacon = Math.exp(-(((b1 - .08) / .06) ** 2));
        if (strobe > .02) for (const o of STROBE[r.ptype]) glow.add(off3(o, sc, vU2), .16 * sc * pxk, 1, 1, 1, strobe * hv);
        if (beacon > .02) for (const o of BEACON[r.ptype]) glow.add(off3(o, sc, vU2), .12 * sc * pxk, 1, .16, .10, beacon * hv);
        // a jet at cruising height leaves a contrail: a puff at each engine every 0.008 s (close enough to run together at a
        // jet's speed on screen, ~4 px apart), about three plane-lengths long
        if (jet) {
          const life = Math.min(1.1, 3.2 * base / (r.path.total / r.dur));
          for (let k = 0, step = .008 / PACE, e = Math.floor(tau / step) * step; k < 140 && e >= 0; k++, e -= step) {      // v7: as far apart as in v6 at the slower pace
            const age = tau - e, a = age / life; if (a > 1) break;
            const fe = e / r.dur, ck = smooth(.10, .22, fe) * (1 - smooth(.78, .90, fe)); if (ck <= 0) continue;
            const se = base * growPlane(fe * P, P, PLANE_LEN * base), al = .38 * ck * (1 - a) ** 1.4 * smooth(0, .04, age) * hv;
            r.path.at(fe, pE).addScaledVector(vRt, se * LANE_P);
            for (const o of ENGINES) { pQ.copy(pE).addScaledVector(vF, o[0] * se).addScaledVector(vU2, o[1] * se).addScaledVector(vRt, o[2] * se); smoke.add(pQ, (.08 + .12 * a) * se * pxk, .93 * trailL, .95 * trailL, trailL, al); }
          }
        }
        pB.copy(pA).normalize().multiplyScalar(R + r.h0 + (r.h1 - r.h0) * raw + 0.04);        // its shadow, on the ground below
        vF.addScaledVector(vU, -vF.dot(vU)).normalize(); vRt.crossVectors(vF, vU);
        MX.makeBasis(vF, vU, vRt).scale(vS.setScalar(sc * .8)).setPosition(pB); shadows.setMatrixAt(nS++, MX);
      }

    }
  }
  truckBody.count = truckLights.count = truckLogo.count = nT; wheels1.count = nW1; wheels2.count = nW2;
  jetBody.count = jetLights.count = nJ; propBody.count = propLights.count = nPr; blades.count = discs.count = nPB; shadows.count = nS;
  for (const m of [truckBody, truckLights, truckLogo, wheels1, wheels2, jetBody, jetLights, propBody, propLights, blades, discs, shadows]) m.instanceMatrix.needsUpdate = true;
  updateBuildings(kpx, pr);                         // v10 (its lights join the glows)
  smoke.done(); glow.done();
}
function updateLabels() {
  const W = viewW, H = viewH, lo = 1 - smooth(34, 60, cs.d), hi = smooth(55, 110, cs.d), mid = smooth(45, 75, cs.d);
  // the hub dots, at every height, each centred on the point its routes start from (v6); the right-most anchors the hub label
  let ax = -1e9, ay = 0, aop = 0;
  for (const d of hubDots) {
    const hv = horizonVis(d.p); sA.copy(d.p).project(camera);
    if (hv <= .001 || Math.abs(sA.z) > 1 || Math.abs(sA.x) > 1.2 || Math.abs(sA.y) > 1.2) { d.el.style.opacity = 0; continue; }
    const x = (sA.x * .5 + .5) * W, y = (-sA.y * .5 + .5) * H;
    const op = hv * (d.k === 'pre' || d.k === 'ogd' ? hubMarkK(d.k) : 1);
    d.el.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`; d.el.style.opacity = op;
    if ((d.k === 'pre' || d.k === 'ogd') && x > ax) { ax = x; ay = y; aop = op; }
  }
  for (const l of labels) {
    // close up, the two hubs and the airport are labelled one by one; from higher up, one label beside the three dots
    let op = l.kind === 'local' ? lo : l.kind === 'air' ? 1 : l.kind === 'hub' ? mid * aop : hi * (played >= arrival[l.key] - .6 ? smooth(arrival[l.key] - .6, arrival[l.key], played) : 0);
    if (op > .001 && l.kind !== 'local') op *= 1 - smooth(3.2 * cs.d + 150, 4.6 * cs.d + 250, l.p.distanceTo(camera.position));
    if (op > .001) op *= horizonVis(l.p);
    sA.copy(l.p).project(camera);
    if (op <= .001 || sA.z > 1 || Math.abs(sA.x) > 1.1 || Math.abs(sA.y) > 1.1) { l.el.style.opacity = 0; continue; }
    const x = l.anchorHubs ? ax : (sA.x * .5 + .5) * W, y = l.anchorHubs ? ay : (-sA.y * .5 + .5) * H;
    if (l.kind !== 'local') op *= smooth(Math.min(.36 * W, 540), Math.min(.44 * W, 640), x);
    const dy = l.place?.g.visible ? .1 * l.place.sc + 4 : 0;          // v10: a city's label sits just in front of its buildings, not across them
    l.el.style.transform = `translate(${x + l.dx}px, ${y - 7 + dy}px)`; l.el.style.opacity = op;
  }
  sA.copy(customsP).project(camera);                    // the customs badge sits over the border door a consolidated load has just left (v11; v5-v10: above the bridge)
  customs.style.translate = `${((sA.x * .5 + .5) * W + 14).toFixed(1)}px ${((-sA.y * .5 + .5) * H - 34).toFixed(1)}px`;
  if (cs.d > 60) flash?.cancel();
}
const fdP = V3(), fdQ = V3(), roadCells = new Map(), cellOf = (x, y, z) => `${x},${y},${z}`;
function indexRoads() {
  for (const r of frontDots) {
    if (r.cross) continue;
    for (let P = r.path.total, s = r.cls === 'in' ? Math.max(0, P - 80) : 0; s <= P; s += .5) { const p = r.path.at(s / P); const k = cellOf(Math.round(p.x), Math.round(p.y), Math.round(p.z)); let a = roadCells.get(k); if (!a) roadCells.set(k, a = []); a.push([r, s, p]); }
  }
}
function drawnOver(r, p, k) {                      // how far (0-1) the point p on r's line is already covered by another line's drawn part, of r's kind
  const cx = Math.round(p.x), cy = Math.round(p.y), cz = Math.round(p.z); let cov = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let l = -1; l <= 1; l++) {
    const a = roadCells.get(cellOf(cx + i, cy + j, cz + l)); if (!a) continue;
    for (const [ro, s, q] of a) {
      if (ro === r || ro.cls !== r.cls) continue;
      const d = q.distanceTo(p); if (d > .6) continue;
      const m = ro.front - s;                      // how far past this point its drawn line reaches
      if (m > 0) cov = Math.max(cov, smooth(.6, .25, d) * smooth(0, 10, m * k));
    }
  }
  return cov;
}
function updateFrontDots() {
  const W = viewW, H = viewH, kpx = 2 * Math.tan(camera.fov * D2R / 2) / viewH;
  if (!roadCells.size && frontDots.length) indexRoads();
  for (const r of frontDots) {
    const P = r.path.total, f = r.front, gap = P - f;
    let op = 0, x = 0, y = 0;
    if (f > 0 && f < P) {
      r.path.at(f / P, fdP);
      const dist = fdP.distanceTo(camera.position), k = 1 / (dist * kpx);         // screen px per km there
      op = smooth(3, 16, gap * k) * smooth(4, 12, f * k) * horizonVis(fdP) * (1 - smooth(3.2 * cs.d + 150, 4.6 * cs.d + 250, dist));
      if (op > .002) op *= 1 - drawnOver(r, fdP, k);
      sA.copy(fdP).project(camera);
      if (Math.abs(sA.z) > 1 || Math.abs(sA.x) > 1.1 || Math.abs(sA.y) > 1.1) op = 0;
      else {
        x = (sA.x * .5 + .5) * W; y = (-sA.y * .5 + .5) * H;
        r.path.at(Math.min(P, f + .3) / P, fdQ).project(camera);                  // the way the line runs on screen, to step to its right
        const tx = (fdQ.x - sA.x) * W, ty = (sA.y - fdQ.y) * H, tl = Math.hypot(tx, ty);
        if (tl > 1e-6 && Math.abs(fdQ.z) <= 1) { const lk = LANE_PX * laneK(r, f) / tl; x -= ty * lk; y += tx * lk; }
      }
    }
    if (op > .002) { r.dot.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`; r.dot.style.opacity = op.toFixed(3); r.dotOn = true; }
    else if (r.dotOn) { r.dot.style.opacity = 0; r.dotOn = false; }
  }
}
function updateGlare() {
  const sd = U.sunDir.value, sc = U.sunCol.value, u = glareMat.uniforms;
  v4.set(sd.x, sd.y, sd.z, 0).applyMatrix4(camera.matrixWorldInverse); const front = -v4.z;
  v4.applyMatrix4(camera.projectionMatrix);
  let vis = 0;
  if (front > 0.02 && v4.w > 1e-6) {
    u.sun.value.set(v4.x / v4.w, v4.y / v4.w);
    const tc = -camera.position.dot(sd); let clear = 1;                                    // is the earth in the way?
    if (tc > 0) clear = smooth(-10, 50, tmpV.copy(camera.position).addScaledVector(sd, tc).length() - R);
    vis = clear * smooth(0.02, 0.2, front) * (1 - smooth(1.2, 2.2, Math.max(Math.abs(u.sun.value.x), Math.abs(u.sun.value.y)))) * Math.min(1, sc.x + sc.y + sc.z) * U.glareGain.value;
  }
  u.vis.value = vis; const mxc = Math.max(sc.x, sc.y, sc.z, .001); u.tint.value.set(sc.x / mxc, sc.y / mxc, sc.z / mxc);
  glare.visible = vis > .001;
}
function draw() {
  placeCamera(t, camera); applySun(); updateHubFade();
  U.hzDist.value = Math.sqrt(camera.position.lengthSq() - R * R); U.time.value = played;
  // the routes' pulses are spaced in proportion to the camera's distance, by blending two fixed spacings, so they keep the
  // same size and speed on screen without sliding as the camera climbs
  const f = Math.log2(cs.d * 0.16), f0 = Math.floor(f); RIB.oct.value.set(2 ** f0, f - f0); RIB.nearZ.value = camera.near;
  drawTiles(t);
  keyLight.position.copy(U.sunDir.value); fillLight.position.copy(vUp);      // v8: the key light's colour is set in applySun()
  updateVehicles(); updateLabels(); updateFrontDots(); updateGlare();
  renderer.clear(); renderer.render(scene, camera);
  renderer.clearDepth(); renderer.render(overlay, camera);      // routes and vehicles go over the ground, never behind a hill
}
const SLOWEST = 1 / 18;                            // s a frame, on average over 100 of them: any slower, and the still is better
function frame(now) {
  turn = requestAnimationFrame(frame);
  const gap = (now - last) / 1000;
  if (gap < .0125) return;                         // a 120-a-second screen: every other turn
  last = now;
  if (gap < 1 && ++frames > 20) { slow += gap; if (frames === 120 && slow / 100 > SLOWEST) return giveUp('this computer draws it too slowly'); }
  const dt = Math.min(.1, gap);
  t += dt; played += dt; if (t >= LOOP) t -= LOOP;
  moveSun(1 - Math.exp(-dt * 4)); askAhead(); draw();
}
function drawAgain(until) {                         // paused, and its window changed size: the same moment again, until the tiles it now needs have come
  clearTimeout(againTimer);
  if (over || !held) return;
  askAhead(1); draw();
  if (performance.now() < until) againTimer = setTimeout(drawAgain, 250, until);
}
function hold(on) {                                // paused, or out of sight: time and drawing both stop
  if (over || held === on) return;
  held = on; cancelAnimationFrame(turn);
  if (!on) { last = performance.now(); turn = requestAnimationFrame(frame); }
}

const sized = new ResizeObserver(resize);
try { await build(); } catch (e) { giveUp(e.message); throw e; }
sized.observe(hero); draw();
last = performance.now(); turn = requestAnimationFrame(frame);
hero.classList.add('playing');
// the far lights, which show only once it gets dark
whole('gNight', 'world-night').then(() => whole('rNight', 'region-night')).catch(() => {});
return {
  hold, stop: () => giveUp('stopped'),
  // for checking it without watching it: holds any moment of the lap, as it is on the first lap or on a later one
  at(seconds, firstLap = false) {
    hold(true); t = mod(seconds, LOOP); played = firstLap ? seconds : LOOP + seconds; moveSun(1); queueTiles(); askAhead(); draw();
    return { waiting: leavesAt[curStep].filter(c => !c.tile.mesh).length };
  },
};
}
