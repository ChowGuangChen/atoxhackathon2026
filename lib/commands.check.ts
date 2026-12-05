import assert from "node:assert";
import * as THREE from "three";
import { applyVersions, captureBase, cleanVersions } from "./commands.ts";
const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: "#ffffff" }));
const g = new THREE.Group(); g.add(m);
const base = captureBase(g);
const v = cleanVersions([{ say: "red taller", ops: [{ action: "color", color: "#ff0000" }, { action: "scale", x: 1, y: 2, z: 1 }, { action: "scale", x: 99 }, { action: "bogus" }] }]);
assert.deepEqual(v[0].ops[2], { action: "scale", x: 5, y: 1, z: 1 }); // clamped
assert.equal(v[0].ops.length, 3); // bogus dropped
let size = applyVersions(g, base, v);
assert.equal((m.material as THREE.MeshStandardMaterial).color.getHexString(), "ff0000");
assert.ok(Math.abs(size.y - 2) < 1e-6 && Math.abs(size.x - 5) < 1e-6);
assert.ok(Math.abs(new THREE.Box3().setFromObject(g).min.y) < 1e-6); // sits on grid
size = applyVersions(g, base, []); // undo all
assert.equal((m.material as THREE.MeshStandardMaterial).color.getHexString(), "ffffff");
assert.ok(Math.abs(size.y - 1) < 1e-6);
console.log("commands self-check ok");
