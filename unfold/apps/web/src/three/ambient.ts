// Small signs of life in a still scene: dust turning slowly in a beam of light. Everything moves in the vertex shader
// from one time value, so it costs one draw call each and nothing per frame on the CPU. The screen decides when time
// runs (never in calm mode, and only for a while after the reader did something, so a still scene still sleeps).
import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, Group, Mesh, NormalBlending, PlaneGeometry, Points, ShaderMaterial, Vector3 } from 'three';
import type { PaperShared } from './paper';
import { seeded } from './pencil';

const DUST_VERT = /* glsl */ `
attribute vec4 seed;
uniform float uTime;
uniform float uSize;
uniform vec3 uBox;
varying float vGlow;
void main() {
  // each mote drifts on its own slow loop and sinks a little, wrapping round inside its box
  vec3 p = position;
  float t = uTime * (0.6 + seed.w * 0.6);
  p.x += sin(t * 0.31 + seed.x * 6.28) * 0.06 + sin(t * 0.07 + seed.y * 9.0) * 0.1;
  p.z += cos(t * 0.27 + seed.y * 6.28) * 0.05;
  p.y = mod(p.y - t * 0.012 + sin(t * 0.21 + seed.z * 6.28) * 0.03, uBox.y);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.55 + seed.z * 0.9) / max(0.2, -mv.z);
  // brighter in the middle of the beam, gone at its edges and near the floor
  vGlow = (1.0 - smoothstep(0.25, 0.5, abs(position.x / uBox.x))) * smoothstep(0.0, 0.25, p.y / uBox.y) * (0.5 + 0.5 * sin(t * 0.9 + seed.x * 20.0));
}`;
const DUST_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uFade;
varying float vGlow;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = (1.0 - smoothstep(0.15, 0.5, d)) * vGlow * uFade * 0.8;
  gl_FragColor = vec4(uColor * a, a);
}`;
const BEAM_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uFade;
varying vec2 vUv;
void main() {
  float side = 1.0 - smoothstep(0.12, 0.5, abs(vUv.x - 0.5));
  float a = side * smoothstep(0.0, 1.0, vUv.y) * 0.38 * uFade;
  gl_FragColor = vec4(uColor, a);
}`;
const BEAM_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export class DustBeam {
  /** Place and turn this: its origin is on the floor at the foot of the beam, the beam leans towards -x as it rises. */
  readonly group = new Group();
  private dust: Points; private beam: Mesh;
  private dustMat: ShaderMaterial; private beamMat: ShaderMaterial;
  time = 0;

  constructor(shared: PaperShared, opts: { count?: number; width?: number; height?: number; size?: number } = {}) {
    const n = opts.count ?? 90, W = opts.width ?? 0.9, H = opts.height ?? 2.2;
    const rnd = seeded('dust'), pos: number[] = [], seed: number[] = [];
    for (let i = 0; i < n; i++) { pos.push((rnd() - 0.5) * W, rnd() * H, (rnd() - 0.5) * 0.5); seed.push(rnd(), rnd(), rnd(), rnd()); }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('seed', new Float32BufferAttribute(seed, 4));
    this.dustMat = new ShaderMaterial({
      vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uSize: { value: opts.size ?? 9 }, uBox: { value: new Vector3(W, H, 0.5) }, uColor: shared.uWarm, uFade: { value: 1 } },
    });
    this.dust = new Points(g, this.dustMat);
    this.dust.frustumCulled = false;
    const plane = new PlaneGeometry(W * 0.9, H * 1.15);
    plane.translate(0, H * 0.575, 0);
    this.beamMat = new ShaderMaterial({ vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG, transparent: true, depthWrite: false, blending: NormalBlending, uniforms: { uColor: shared.uWarm, uFade: { value: 1 } } });
    this.beam = new Mesh(plane, this.beamMat);
    this.beam.frustumCulled = false;
    // the light comes in from high on the left: the beam and its dust lean together
    const lean = new Group(); lean.rotation.z = 0.22; lean.add(this.beam, this.dust);
    this.group.add(lean);
    this.dust.renderOrder = 3; this.beam.renderOrder = 2;
  }
  /** 0 hides it, 1 shows it fully. */
  set fade(k: number) { this.dustMat.uniforms.uFade!.value = k; this.beamMat.uniforms.uFade!.value = k; this.group.visible = k > 0.001; }
  get fade() { return this.dustMat.uniforms.uFade!.value as number; }
  /** Move time on (seconds). */
  step(dt: number) { this.time += dt; this.dustMat.uniforms.uTime!.value = this.time; }
  dispose() { this.dust.geometry.dispose(); this.beam.geometry.dispose(); this.dustMat.dispose(); this.beamMat.dispose(); }
}
