import assert from "node:assert";
import { quickParse } from "./quick.ts";
assert.deepEqual(quickParse("Make it red"), { ops: [{ action: "color", color: "#c0392b" }], reply: "Done: red." });
assert.deepEqual(quickParse("make it a bit taller and walnut")?.ops, [{ action: "scale", x: 1, y: 1.1, z: 1 }, { action: "color", color: "#5c3a21" }]);
assert.deepEqual(quickParse("much wider")?.ops, [{ action: "scale", x: 1.5, y: 1, z: 1 }]);
assert.deepEqual(quickParse("turn it around")?.ops, [{ action: "rotate", axis: "y", degrees: 180 }]);
assert.deepEqual(quickParse("rotate it 90 degrees")?.ops, [{ action: "rotate", axis: "y", degrees: 90 }]);
assert.equal(quickParse("add two drawers"), null); // unknown words go to the AI
assert.equal(quickParse("make it twice as tall"), null);
assert.equal(quickParse("hello"), null);
assert.equal(quickParse("make it"), null);
console.log("quick parser self-check ok");
