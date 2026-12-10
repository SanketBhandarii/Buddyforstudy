// The one material of the hand-drawn 3D look. Flat colour or a picture, shaded in a few flat tones by a light that
// travels with the camera, a pencil line along every edge, pencil patterns (wood grain, plank seams, paper dots)
// drawn by the shader, and a fade towards the paper with distance, the way far things are drawn lighter.
//
// Colours are the plain numbers of the CSS colours (see theme.ts), and pictures are used as they are: what is drawn
// with a tone of 1 has exactly the colour it has in the rest of the app.
import { DoubleSide, FrontSide, ShaderMaterial, Vector3, Vector4, type IUniform, type Side, type Texture } from 'three';
import { rgb, type Rgb, type Theme } from './theme';

/** Values every paper material of one scene shares: change them once and the whole scene follows. */
export type PaperShared = {
  uLight: IUniform<Vector3>;   // towards the light, as the camera sees it
  uPencil: IUniform<Vector3>;
  uPaper: IUniform<Vector3>;   // what far things fade into
  uFog: IUniform<Vector3>;     // x: where the fade starts (m), y: where it is strongest, z: how strong (0..1)
  uLine: IUniform<Vector4>;    // x: pencil width (m), y: widest on screen (px), z: strength (0..1), w: wobble (m)
  uTones: IUniform<Vector3>;   // brightness of faces turned a little, more, and fully away from the light
  /** a pool of warm light on the floor where the reader stands: x, z (world), radius (m), strength (0: no pool) */
  uPool: IUniform<Vector4>;
  uWarm: IUniform<Vector3>;    // the colour of that light
  /** drawing the scene in: x the height (m) the pencil has reached, y the height the colour has reached, z softness (m).
   *  Very large numbers (the default) mean everything is drawn. */
  uDraw: IUniform<Vector3>;
};

export function paperShared(theme: Theme): PaperShared {
  const s: PaperShared = {
    uLight: { value: new Vector3(-0.28, 0.72, 0.63).normalize() },
    uPencil: { value: new Vector3() }, uPaper: { value: new Vector3() },
    uFog: { value: new Vector3(6, 30, 0.5) },
    uLine: { value: new Vector4(0.007, 3, 1, 0.0016) },
    uTones: { value: new Vector3(0.93, 0.84, 0.74) },
    uPool: { value: new Vector4(0, 0, 3, 0) },
    uWarm: { value: new Vector3(1, 0.95, 0.8) },
    uDraw: { value: new Vector3(1e4, 1e4, 0.3) },
  };
  themePaperShared(s, theme);
  return s;
}
export function themePaperShared(s: PaperShared, theme: Theme) {
  s.uPencil.value.set(...rgb(theme.pencil));
  s.uPaper.value.set(...rgb(theme.paper));
  s.uLine.value.z = 1;
  s.uLine.value.x = theme.highContrast ? 0.01 : 0.007;
  // lamplight is the post-it's yellow, thinned towards white so it warms without colouring
  const p = rgb(theme.postit), w = rgb(theme.white);
  const k = 0.32;
  s.uWarm.value.set(w[0] + (p[0] - w[0]) * k, w[1] + (p[1] - w[1]) * k, w[2] + (p[2] - w[2]) * k);
}

export type PaperOptions = {
  shared: PaperShared;
  color?: Rgb;
  map?: Texture | null;
  /** pencil lines along the edges: 'box' for unit boxes scaled per instance, 'face' for geometry with a `face` attribute */
  edges?: 'box' | 'face' | false;
  /** unit boxes or sheets stretched per instance know their size in metres even without pencil lines (for patterns) */
  sized?: boolean;
  /** patterns chosen per instance by the `style` attribute (see PATTERN) */
  patterns?: boolean;
  transparent?: boolean;
  opacity?: number;
  side?: Side | 'double';
  /** 0 shows the flat colour, 1 the picture: fade a picture in when it arrives */
  reveal?: number;
  /** 1: until its picture comes, the face is pencilled in (paper and light hatching) instead of a flat colour, so a
   *  thing still loading looks unfinished on purpose, not broken. Needs `map` and `edges`. */
  sketch?: number;
  /** false: the same brightness on every face (signs, shadows, the floor) */
  shaded?: boolean;
  fog?: boolean;
  depthWrite?: boolean;
};

/** What the `style` attribute of an instance means when `patterns` is on. */
export const PATTERN = { plain: 0, grain: 1, planks: 2, dots: 3, floor: 4, shade: 5, inset: 6, glow: 7, soft: 8, beam: 9 } as const;

const VERT = /* glsl */ `
#ifdef P_FACE
attribute vec4 face;
#endif
#ifdef P_PATTERN
attribute float style;
varying float vStyle;
#endif
uniform vec3 uLight;
uniform vec3 uFog;
varying vec2 vUv;
varying vec4 vFace;
varying float vTone;
varying float vFog;
varying vec3 vTint;
varying vec3 vWorld;
void main() {
  #ifdef USE_INSTANCING
    mat4 m = modelMatrix * instanceMatrix;
  #else
    mat4 m = modelMatrix;
  #endif
  vec4 world = m * vec4(position, 1.0);
  vec4 mv = viewMatrix * world;
  vec3 n = normalize(mat3(viewMatrix) * (mat3(m) * normal));
  vTone = dot(n, uLight);
  vUv = uv;
  vFace = vec4(0.0);
  #ifdef P_BOX
    // a unit box stretched per instance: the size of this face in metres comes from the stretch
    vec3 s = vec3(length(m[0].xyz), length(m[1].xyz), length(m[2].xyz));
    vec2 dim = abs(normal.x) > 0.5 ? s.zy : (abs(normal.y) > 0.5 ? s.xz : s.xy);
    vFace = vec4(uv * dim, dim);
  #endif
  #ifdef P_FACE
    vFace = face;
  #endif
  #ifdef P_PATTERN
    vStyle = style;
  #endif
  vFog = smoothstep(uFog.x, uFog.y, -mv.z) * uFog.z;
  vWorld = world.xyz;
  #ifdef USE_INSTANCING_COLOR
    vTint = instanceColor;
  #else
    vTint = vec3(1.0);
  #endif
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uPencil;
uniform vec3 uPaper;
uniform vec4 uLine;
uniform vec3 uTones;
uniform float uOpacity;
uniform float uReveal;
uniform float uSketch;
uniform vec4 uPool;
uniform vec3 uWarm;
uniform vec3 uDraw;
#ifdef P_MAP
uniform sampler2D map;
#endif
#ifdef P_PATTERN
varying float vStyle;
#endif
varying vec2 vUv;
varying vec4 vFace;
varying float vTone;
varying float vFog;
varying vec3 vTint;
varying vec3 vWorld;

// a stripe every 'period' along 'c', 'duty' of it filled; fades out when the stripes get thinner than a pixel
float stripes(float c, float period, float duty) {
  float w = fwidth(c) / period;
  float f = abs(fract(c / period) - 0.5) * 2.0;           // 0 at the middle of a stripe, 1 between stripes
  float line = 1.0 - smoothstep(duty - w, duty + w, f);
  return line * clamp(1.6 - w * 4.0, 0.0, 1.0);
}

void main() {
  vec3 col = uColor * vTint;
  float alpha = uOpacity;
  float lineStrength = uLine.z;
  #ifdef P_MAP
    // not here yet: paper with a few pencil strokes across it, the way the hall draws itself in
    vec2 at = vFace.xy * 0.7071;
    float strokes = stripes(at.x + at.y, 0.013, 0.14) * (0.7 + 0.3 * sin((at.x - at.y) * 41.0));
    col = mix(col, mix(uPaper, uPencil, strokes * 0.36), uSketch);
    vec4 t = texture2D(map, vUv);
    col = mix(col, t.rgb, uReveal);
    alpha *= mix(1.0, t.a, uReveal);
  #endif

  #ifdef P_PATTERN
    if (vStyle < 0.5) {
      // plain
    } else if (vStyle < 1.5) {                             // wood grain: fine strokes along the board
      vec2 along = vFace.z >= vFace.w ? vFace.xy : vFace.yx;   // the grain runs the long way of the board
      float g = stripes(along.y + along.x * 0.06 + sin(along.x * 9.0) * 0.002, 0.021, 0.16);
      col = mix(col, uPencil, g * 0.13);
    } else if (vStyle < 2.5) {                             // the back of a bookcase: a seam between planks
      float g = stripes(vFace.x + sin(vFace.y * 5.0) * 0.003, 0.31, 0.02);
      col = mix(col, uPencil, g * 0.16);
    } else if (vStyle < 3.5) {                             // a wall: the dots of the paper
      vec2 q = fract(vFace.xy / 0.085) - 0.5;
      float w = fwidth(vFace.x) / 0.085;
      float d = 1.0 - smoothstep(0.055 - w, 0.055 + w, length(q));
      col = mix(col, uPencil, d * 0.15 * clamp(1.3 - w * 5.0, 0.0, 1.0));
    } else if (vStyle < 4.5) {                             // floor boards: long seams and staggered ends
      float row = floor(vWorld.z / 0.19);
      float seam = stripes(vWorld.z, 0.19, 0.035);
      float off = fract(sin(row * 12.9898) * 43758.5453) * 1.7;
      float cellEnd = fract((vWorld.x + off) / 1.7);
      float end = (1.0 - smoothstep(0.004, 0.006 + fwidth(vWorld.x), abs(cellEnd - 0.5) * 1.7)) * clamp(1.0 - fwidth(vWorld.x) * 30.0, 0.0, 1.0);
      col = mix(col, uPencil, max(seam, end) * 0.2);
      lineStrength = 0.0;
    } else if (vStyle < 5.5) {                             // the shade under a shelf: hatching that thins out downwards
      float g = stripes(vFace.x + vFace.y * 0.8, 0.016, 0.3);
      float fall = smoothstep(0.0, 1.0, vFace.y / max(vFace.w, 0.0001));
      alpha *= g * fall * 0.5;
      col = uPencil;
      lineStrength = 0.0;
    } else if (vStyle < 6.5) {                             // a dark block with a dashed line set in from its edge
      vec2 d2 = min(vFace.xy, vFace.zw - vFace.xy);
      float d = min(d2.x, d2.y);
      float w = fwidth(d);
      float ring = (1.0 - smoothstep(0.0015, 0.0015 + w, abs(d - 0.009))) * step(0.5, fract((vFace.x + vFace.y) / 0.016));
      col = mix(col, uPaper, ring * 0.45);
      lineStrength = 0.0;
    } else if (vStyle < 7.5) {                             // lamp light: brightest in the middle
      vec2 q = vUv - 0.5;
      alpha *= (1.0 - smoothstep(0.1, 0.5, length(q))) * 0.55;
      lineStrength = 0.0;
    } else if (vStyle < 8.5) {                             // a soft contact shadow: dark in the middle, gone at the edges
      vec2 q = abs(vUv - 0.5) * 2.0;
      float d = max(q.x, q.y * 0.6 + q.x * 0.4);
      alpha *= (1.0 - smoothstep(0.25, 1.0, d)) * 0.42;
      col = uPencil;
      lineStrength = 0.0;
    } else if (vStyle < 9.5) {                             // a beam of light: strongest at the top, fading down and to the sides
      float side = 1.0 - smoothstep(0.15, 0.5, abs(vUv.x - 0.5));
      alpha *= side * smoothstep(0.0, 0.9, vUv.y) * 0.32;
      lineStrength = 0.0;
    }
  #endif

  #ifdef P_SHADED
    float facing = gl_FrontFacing ? vTone : -vTone;       // the back of a sheet is lit from its own side
    float tone = mix(uTones.z, mix(uTones.y, mix(uTones.x, 1.0, smoothstep(0.40, 0.52, facing)), smoothstep(0.02, 0.14, facing)), smoothstep(-0.46, -0.34, facing));
    // shade is warm, like pencil rubbed over paper: blue goes first
    col *= vec3(1.0) - (1.0 - tone) * vec3(0.86, 1.0, 1.16);
  #endif

  // the warm pool of light where the reader stands, and a little dusk away from it
  float pool = 1.0 - smoothstep(0.0, uPool.z, length(vWorld.xz - uPool.xy));
  col *= mix(vec3(1.0 - 0.13 * uPool.w), mix(vec3(1.0), uWarm, 0.55) * (1.0 + 0.07 * uPool.w), pool * uPool.w);
  // drawing in: before the colour arrives a face is the paper; before the pencil arrives, nothing at all
  float colourIn = smoothstep(vWorld.y - uDraw.z, vWorld.y, uDraw.y);
  float pencilIn = smoothstep(vWorld.y - uDraw.z * 0.4, vWorld.y, uDraw.x);
  col = mix(uPaper, col, colourIn);
  if (alpha < 0.999) alpha *= colourIn;   // shadows and light patches come with the colour
  lineStrength *= pencilIn;
  #ifdef P_EDGES
    vec2 e2 = min(vFace.xy, vFace.zw - vFace.xy);
    float e = min(e2.x, e2.y);
    e += sin((vFace.x - vFace.y) * 37.0 + vFace.z * 11.0) * uLine.w;        // the line wanders
    float px = max(fwidth(e), 1e-5);
    float width = clamp(uLine.x, px * 0.9, px * uLine.y);
    float line = 1.0 - smoothstep(width - px * 0.6, width + px * 0.6, e);
    col = mix(col, uPencil, line * lineStrength * (1.0 - vFog * 0.5));
  #endif

  #ifdef P_FOG
    col = mix(col, uPaper, vFog);
  #endif
  gl_FragColor = vec4(col, alpha);
}`;

/** A paper material. Its `uniforms.uColor`, `uOpacity`, `uReveal`, `uSketch` and `map` may be changed at any time. */
export function paperMaterial(o: PaperOptions): ShaderMaterial {
  const defines: Record<string, string> = {};
  if (o.map !== undefined) defines.P_MAP = '';
  if (o.edges === 'box' || o.sized) defines.P_BOX = '';
  if (o.edges === 'face') defines.P_FACE = '';
  if (o.edges) defines.P_EDGES = '';
  if (o.patterns) defines.P_PATTERN = '';
  if (o.shaded !== false) defines.P_SHADED = '';
  if (o.fog !== false) defines.P_FOG = '';
  const s = o.shared;
  const m = new ShaderMaterial({
    defines,
    uniforms: {
      uLight: s.uLight, uPencil: s.uPencil, uPaper: s.uPaper, uFog: s.uFog, uLine: s.uLine, uTones: s.uTones,
      uPool: s.uPool, uWarm: s.uWarm, uDraw: s.uDraw,
      uColor: { value: new Vector3(...(o.color ?? [1, 1, 1])) },
      uOpacity: { value: o.opacity ?? 1 },
      uReveal: { value: o.reveal ?? 1 },
      uSketch: { value: o.sketch ?? 0 },
      map: { value: o.map ?? null },
    },
    vertexShader: VERT, fragmentShader: FRAG,
    transparent: !!o.transparent,
    side: o.side === 'double' ? DoubleSide : (o.side ?? FrontSide),
    depthWrite: o.depthWrite ?? !o.transparent,
  });
  return m;
}
export const setPaperColor = (m: ShaderMaterial, c: Rgb) => { (m.uniforms.uColor!.value as Vector3).set(c[0], c[1], c[2]); };
