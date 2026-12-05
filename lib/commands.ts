// Edit commands shared by the Gemini route, the 3D viewer and room sync.
import * as THREE from "three";

export type Op =
  | { action: "color"; color: string }
  | { action: "scale"; x: number; y: number; z: number }
  | { action: "rotate"; axis: "x" | "y" | "z"; degrees: number }
  // Sideways offset (fraction of model width) at evenly spaced heights, bottom to top. From a finger-drawn curve.
  | { action: "bend"; curve: number[] };

// One version = one request (spoken, typed or gesture), who made it, and what the AI/gesture did.
// parent = index of the version this one was made on (-1 = original), so going back never deletes later versions.
export type Version = { say: string; ops: Op[]; who?: string; reply?: string; parent: number };

const clamp = (n: unknown, lo: number, hi: number, dflt: number) =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;

// Everything from Gemini or from other people in the room goes through here.
export function cleanOp(o: unknown): Op | null {
  if (!o || typeof o !== "object") return null;
  const r = o as Record<string, unknown>;
  if (r.action === "color" && typeof r.color === "string" && /^#[0-9a-f]{6}$/i.test(r.color))
    return { action: "color", color: r.color };
  if (r.action === "scale")
    return { action: "scale", x: clamp(r.x, 0.2, 5, 1), y: clamp(r.y, 0.2, 5, 1), z: clamp(r.z, 0.2, 5, 1) };
  if (r.action === "rotate" && (r.axis === "x" || r.axis === "y" || r.axis === "z"))
    return { action: "rotate", axis: r.axis, degrees: clamp(r.degrees, -360, 360, 0) };
  if (r.action === "bend" && Array.isArray(r.curve) && r.curve.length >= 2)
    return { action: "bend", curve: r.curve.slice(0, 16).map((n) => clamp(n, -0.5, 0.5, 0)) };
  return null;
}

export function cleanVersions(v: unknown): Version[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 100).map((x, i) => ({
    say: String(x?.say ?? "").slice(0, 200),
    ops: (Array.isArray(x?.ops) ? x.ops : []).map(cleanOp).filter((o: Op | null): o is Op => !!o),
    who: x?.who ? String(x.who).slice(0, 60) : undefined,
    reply: x?.reply ? String(x.reply).slice(0, 300) : undefined,
    parent: Number.isInteger(x?.parent) && x.parent >= -1 && x.parent < i ? x.parent : i - 1,
  }));
}

// The versions from the original up to `at` (-1 = original only), following parents.
export function chain(versions: Version[], at: number): Version[] {
  const out: Version[] = [];
  for (let i = at; i >= 0 && i < versions.length; i = versions[i].parent) out.unshift(versions[i]);
  return out;
}

type Shape = { geo: THREE.BufferGeometry; local: Float32Array; root: Float32Array; toLocal: THREE.Matrix4 };
export type Base = {
  scale: THREE.Vector3;
  quat: THREE.Quaternion;
  colors: Map<THREE.Material, THREE.Color>;
  shapes: Shape[];
  box: THREE.Box3; // model-space bounds of the original, for bends
  bendKey?: string;
};

// Call once after loading: gives every mesh its own materials and remembers the original look.
export function captureBase(model: THREE.Object3D): Base {
  const colors = new Map<THREE.Material, THREE.Color>();
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const own = (m: THREE.Material) => {
      const c = m.clone();
      if ("color" in c && c.color instanceof THREE.Color) colors.set(c, c.color.clone());
      return c;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
  });

  // Own copy of each geometry + its points in model space, so bends can be redone from scratch.
  model.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4();
  const inv = model.matrixWorld.clone().invert();
  const shapes: Shape[] = [];
  const box = new THREE.Box3();
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry = mesh.geometry.clone();
    const pos = mesh.geometry.attributes.position;
    toRoot.multiplyMatrices(inv, mesh.matrixWorld);
    const local = Float32Array.from(pos.array as ArrayLike<number>);
    const root = new Float32Array(local.length);
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(toRoot).toArray(root, i * 3);
      box.expandByPoint(v);
    }
    shapes.push({ geo: mesh.geometry, local, root, toLocal: toRoot.clone().invert() });
  });
  return { scale: model.scale.clone(), quat: model.quaternion.clone(), colors, shapes, box };
}

// Shift points sideways (x) by the sum of all bend curves, sampled by height.
function applyBends(base: Base, curves: number[][]) {
  const key = JSON.stringify(curves);
  if (base.bendKey === key) return;
  base.bendKey = key;
  const { min, max } = base.box;
  const h = max.y - min.y || 1;
  const w = max.x - min.x || 1;
  const at = (c: number[], t: number) => {
    const f = Math.min(Math.max(t, 0), 1) * (c.length - 1);
    const i = Math.min(Math.floor(f), c.length - 2);
    return c[i] + (c[i + 1] - c[i]) * (f - i);
  };
  const v = new THREE.Vector3();
  for (const s of base.shapes) {
    const pos = s.geo.attributes.position as THREE.BufferAttribute;
    if (!curves.length) (pos.array as Float32Array).set(s.local);
    else
      for (let i = 0; i < pos.count; i++) {
        v.fromArray(s.root, i * 3);
        const t = (v.y - min.y) / h;
        v.x += curves.reduce((sum, c) => sum + at(c, t), 0) * w;
        v.applyMatrix4(s.toLocal).toArray(pos.array as Float32Array, i * 3);
      }
    pos.needsUpdate = true;
    s.geo.computeVertexNormals();
    s.geo.computeBoundingBox();
    s.geo.computeBoundingSphere();
  }
}

// Reset to the original, replay every version, then sit the model on the grid centre.
export function applyVersions(model: THREE.Object3D, base: Base, versions: Version[]) {
  model.scale.copy(base.scale);
  model.quaternion.copy(base.quat);
  model.position.set(0, 0, 0);
  base.colors.forEach((c, m) => (m as THREE.MeshStandardMaterial).color.copy(c));

  for (const op of versions.flatMap((v) => v.ops)) {
    if (op.action === "color") base.colors.forEach((_, m) => (m as THREE.MeshStandardMaterial).color.set(op.color));
    if (op.action === "scale") model.scale.multiply(new THREE.Vector3(op.x, op.y, op.z));
    if (op.action === "rotate")
      model.rotateOnWorldAxis(new THREE.Vector3(+(op.axis === "x"), +(op.axis === "y"), +(op.axis === "z")), THREE.MathUtils.degToRad(op.degrees));
  }

  applyBends(base, versions.flatMap((v) => v.ops).flatMap((o) => (o.action === "bend" ? [o.curve] : [])));

  const box = new THREE.Box3().setFromObject(model);
  const c = box.getCenter(new THREE.Vector3());
  model.position.set(-c.x, -box.min.y, -c.z);
  return box.getSize(new THREE.Vector3());
}
