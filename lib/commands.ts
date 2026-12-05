// Edit commands shared by the Gemini route, the 3D viewer and room sync.
import * as THREE from "three";

export type Op =
  | { action: "color"; color: string }
  | { action: "scale"; x: number; y: number; z: number }
  | { action: "rotate"; axis: "x" | "y" | "z"; degrees: number };

// One version = one spoken/typed request and the ops it produced.
export type Version = { say: string; ops: Op[] };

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
  return null;
}

export function cleanVersions(v: unknown): Version[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 100).map((x) => ({
    say: String(x?.say ?? "").slice(0, 200),
    ops: (Array.isArray(x?.ops) ? x.ops : []).map(cleanOp).filter((o: Op | null): o is Op => !!o),
  }));
}

export type Base = { scale: THREE.Vector3; quat: THREE.Quaternion; colors: Map<THREE.Material, THREE.Color> };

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
  return { scale: model.scale.clone(), quat: model.quaternion.clone(), colors };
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

  const box = new THREE.Box3().setFromObject(model);
  const c = box.getCenter(new THREE.Vector3());
  model.position.set(-c.x, -box.min.y, -c.z);
  return box.getSize(new THREE.Vector3());
}
