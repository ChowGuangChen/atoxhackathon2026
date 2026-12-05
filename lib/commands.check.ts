import assert from "node:assert";
import * as THREE from "three";
import { applyVersions, captureBase, chain, cleanVersions } from "./commands.ts";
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

// bend: top shifts right by 0.5 * width, bottom stays
const g2 = new THREE.Group(); const m2 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1, 1, 4, 1), new THREE.MeshStandardMaterial()); g2.add(m2);
const b2 = captureBase(g2);
const bent = cleanVersions([{ say: "bend", ops: [{ action: "bend", curve: [0, 0.25, 0.5] }] }]);
applyVersions(g2, b2, bent);
m2.geometry.computeBoundingBox();
assert.ok(Math.abs(m2.geometry.boundingBox!.max.x - 1) < 1e-6, "top moved right by half width");
applyVersions(g2, b2, []);
m2.geometry.computeBoundingBox();
assert.ok(Math.abs(m2.geometry.boundingBox!.max.x - 0.5) < 1e-6, "undo restores shape");
console.log("bend self-check ok");

// history: v0 -> v1, then back to v0 and a new edit v2 branches off v0; nothing is lost
const h = cleanVersions([{ say: "a", ops: [] }, { say: "b", ops: [] }, { say: "c", ops: [], parent: 0 }, { say: "bad", ops: [], parent: 9 }]);
assert.deepEqual(h.map((x) => x.parent), [-1, 0, 0, 2]); // bad parent falls back to previous
assert.deepEqual(chain(h, 2).map((x) => x.say), ["a", "c"]);
assert.deepEqual(chain(h, 1).map((x) => x.say), ["a", "b"]);
assert.deepEqual(chain(h, -1), []);
console.log("history self-check ok");
