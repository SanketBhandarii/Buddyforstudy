// A desk model as a file for Apple's AR viewer (AR Quick Look on iPhone and iPad opens a .usdz file and stands the
// model on a real surface). The file cannot run our code, so one loop of the model's motion is recorded into it:
// every part's place, turn and size, a few times a second, for `loopSeconds`. Sliders and steps are not in the file.
// Apple's viewer plays the loop again and again.
import {
  AnimationClip, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack,
  type InstancedMesh, type KeyframeTrack, type MeshBasicMaterial, type Object3D,
} from 'three';
import { USDZExporter } from 'three/addons/exporters/USDZExporter.js';
import { Kit } from './kit';
import type { DeskMeta, DeskModel } from './types';

const HIDDEN = 1e-5; // a hidden part is recorded as a very small one (the file has no "hidden at this moment")

export async function deskUsdzFile(meta: DeskMeta, build: (kit: Kit) => DeskModel, fps = 15): Promise<Uint8Array> {
  const kit = new Kit();
  kit.exporting = true;
  const model = build(kit);
  const root = new Group();
  root.add(model.root);
  const values = Object.fromEntries((meta.controls ?? []).map((c) => [c.id, c.init]));
  const extra: { dispose(): void }[] = [];

  // beads: the file has no "many copies of one shape", so each bead becomes a part of its own that follows its copy
  const flows: { inst: InstancedMesh; parts: Mesh[] }[] = [];
  const found: InstancedMesh[] = [];
  model.root.traverse((o) => { if ((o as InstancedMesh).isInstancedMesh) found.push(o as InstancedMesh); });
  for (const inst of found) {
    const holder = new Group();
    holder.position.copy(inst.position); holder.quaternion.copy(inst.quaternion); holder.scale.copy(inst.scale);
    const parts = Array.from({ length: inst.count }, () => new Mesh(inst.geometry, inst.material));
    holder.add(...parts);
    inst.parent!.add(holder);
    // the copies stay with the model (its update() writes to them), outside the tree that goes into the file
    inst.removeFromParent();
    inst.userData.holder = holder;
    flows.push({ inst, parts });
  }

  // labels: in the file they cannot turn to the reader, so they face the front and lean back a little
  const labels: Object3D[] = [];
  model.root.traverse((o) => {
    if (!o.userData.label) return;
    labels.push(o);
    const mesh = o as Mesh, old = mesh.material as MeshBasicMaterial;
    const m = new MeshStandardMaterial({ map: old.map, transparent: true, roughness: 1, metalness: 0 });
    extra.push(m);
    mesh.material = m;
  });
  const front = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.35), parentQ = new Quaternion();

  const nodes: Object3D[] = [];
  root.traverse((o) => { o.name = `n${nodes.length}`; nodes.push(o); });
  const frames = Math.max(2, Math.round(meta.loopSeconds * fps));
  const times = new Float32Array(frames + 1);
  const rec = nodes.map(() => ({ p: new Float32Array((frames + 1) * 3), q: new Float32Array((frames + 1) * 4), s: new Float32Array((frames + 1) * 3), seen: false }));
  const mx = new Matrix4(), lastQ = new Quaternion();

  for (let f = 0; f <= frames; f++) {
    const t = f / fps;
    times[f] = t;
    model.update({ t, dt: f ? 1 / fps : 0, step: 0, values, exporting: true });
    for (const { inst, parts } of flows) {
      const holder = inst.userData.holder as Group;
      holder.visible = inst.visible;
      parts.forEach((part, i) => { inst.getMatrixAt(i, mx); mx.decompose(part.position, part.quaternion, part.scale); part.visible = i < inst.count; });
    }
    root.updateMatrixWorld(true);
    for (const l of labels) { l.parent!.getWorldQuaternion(parentQ); l.quaternion.copy(parentQ.invert()).multiply(front); }
    nodes.forEach((o, i) => {
      const r = rec[i]!, k = o.visible ? 1 : 0;
      if (k) r.seen = true;
      r.p.set([o.position.x, o.position.y, o.position.z], f * 3);
      // the same turn can be written as q or as -q: keep to the one nearer the frame before, so nothing spins the long way
      if (f) { lastQ.fromArray(r.q, (f - 1) * 4); if (lastQ.dot(o.quaternion) < 0) o.quaternion.set(-o.quaternion.x, -o.quaternion.y, -o.quaternion.z, -o.quaternion.w); }
      r.q.set([o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w], f * 4);
      r.s.set(k ? [o.scale.x, o.scale.y, o.scale.z] : [HIDDEN, HIDDEN, HIDDEN], f * 3);
    });
  }

  // a part that moves gets its recorded track; a part that never shows is left out of the file
  const moves = (a: Float32Array, n: number) => { for (let i = n; i < a.length; i++) if (Math.abs(a[i]! - a[i % n]!) > 1e-6) return true; return false; };
  const tracks: KeyframeTrack[] = [];
  nodes.forEach((o, i) => {
    const r = rec[i]!;
    o.visible = r.seen || o === root;
    if (!o.visible) return;
    o.position.fromArray(r.p, 0); o.quaternion.fromArray(r.q, 0); o.scale.fromArray(r.s, 0);
    if (moves(r.p, 3)) tracks.push(new VectorKeyframeTrack(`${o.name}.position`, times, r.p));
    if (moves(r.q, 4)) tracks.push(new QuaternionKeyframeTrack(`${o.name}.quaternion`, times, r.q));
    if (moves(r.s, 3)) tracks.push(new VectorKeyframeTrack(`${o.name}.scale`, times, r.s));
  });
  root.updateMatrixWorld(true);

  try {
    const clip = new AnimationClip('loop', frames / fps, tracks);
    const bytes = await new USDZExporter().parseAsync(root, { animations: [clip], animationFrameRate: fps, quickLookCompatible: true, maxTextureSize: 512, onlyVisible: true } as never);
    return bytes;
  } finally {
    for (const x of extra) x.dispose();
    model.dispose?.();
    kit.dispose();
  }
}
