import assert from "node:assert";
import { classify, curveFromPath } from "./gestures.ts";

// A hand: wrist at (0.5,0.9); index tip far up; others curled; thumb away -> point
const hand = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.8 }));
hand[9] = { x: 0.5, y: 0.7 }; // middle knuckle: size 0.2
hand[0] = { x: 0.5, y: 0.9 };
hand[6] = { x: 0.5, y: 0.65 }; hand[8] = { x: 0.5, y: 0.5 };
hand[10] = { x: 0.5, y: 0.7 }; hand[12] = { x: 0.5, y: 0.78 };
hand[14] = { x: 0.5, y: 0.7 }; hand[16] = { x: 0.5, y: 0.78 };
hand[18] = { x: 0.5, y: 0.7 }; hand[20] = { x: 0.5, y: 0.78 };
hand[4] = { x: 0.3, y: 0.75 };
assert.equal(classify(hand).kind, "point");
hand[4] = { x: 0.51, y: 0.51 };
assert.equal(classify(hand).kind, "pinch");

// straight vertical line -> no bend; a C bulging right in the middle -> positive middle
const line = Array.from({ length: 20 }, (_, i) => ({ x: 0.5, y: 0.2 + i * 0.03 }));
assert.equal(curveFromPath(line), null);
const c = curveFromPath(Array.from({ length: 20 }, (_, i) => ({ x: 0.5 + Math.sin((i / 19) * Math.PI) * 0.1, y: 0.2 + i * 0.03 })))!;
assert.ok(c && c[0] === 0 && Math.abs(c[7]) < 1e-9 && c[4] > 0.1, JSON.stringify(c));
console.log("gestures self-check ok");
