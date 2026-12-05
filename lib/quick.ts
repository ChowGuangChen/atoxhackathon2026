// Instant parser for simple requests ("make it red and a bit taller"), so they skip the AI round trip.
// Returns null unless every word is understood; anything else goes to Gemini.
import type { Op } from "./commands";

const COLORS: Record<string, string> = {
  red: "#c0392b", blue: "#2c5fa8", navy: "#1f2d4d", green: "#3c7a3c", black: "#1c1c1c", white: "#f4f4f2",
  grey: "#8a8a8a", gray: "#8a8a8a", brown: "#6b4423", yellow: "#e2b93b", orange: "#d9762b", pink: "#e69aaa",
  purple: "#6d4b8d", beige: "#d8c8a8", cream: "#efe6d0",
  walnut: "#5c3a21", oak: "#b08850", teak: "#8b5a2b", cherry: "#7b3f2a", mahogany: "#4e1f14", maple: "#d4a86a", ebony: "#2b211c",
};

// axis: which sizes change; f: factor for a plain "taller"
const SIZES: Record<string, { axes: ("x" | "y" | "z")[]; f: number }> = {
  taller: { axes: ["y"], f: 1.2 }, higher: { axes: ["y"], f: 1.2 }, shorter: { axes: ["y"], f: 0.8 }, lower: { axes: ["y"], f: 0.8 },
  wider: { axes: ["x"], f: 1.2 }, broader: { axes: ["x"], f: 1.2 }, narrower: { axes: ["x"], f: 0.8 }, thinner: { axes: ["x"], f: 0.8 },
  deeper: { axes: ["z"], f: 1.2 }, shallower: { axes: ["z"], f: 0.8 },
  bigger: { axes: ["x", "y", "z"], f: 1.2 }, larger: { axes: ["x", "y", "z"], f: 1.2 }, smaller: { axes: ["x", "y", "z"], f: 0.8 },
};

const FILLER = new Set(
  "make it its the a an and to be please can could you would i want like should look turn change paint colour color in into of this that whole thing model piece furniture chair table sofa bed cabinet shelf desk then also as more so"
    .split(" "),
);
const SOFT = new Set(["bit", "little", "slightly", "abit", "touch"]);
const STRONG = new Set(["much", "lot", "very", "way", "really"]);

export function quickParse(text: string): { ops: Op[]; reply: string } | null {
  const words = text.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 14) return null;
  const ops: Op[] = [];
  const done: string[] = [];
  let mood = 1; // 0.5 = "a bit", 2.5 = "much"
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (FILLER.has(w)) continue;
    if (SOFT.has(w)) { mood = 0.5; continue; }
    if (STRONG.has(w)) { mood = 2.5; continue; }
    if (COLORS[w]) {
      ops.push({ action: "color", color: COLORS[w] });
      done.push(w);
    } else if (SIZES[w]) {
      const { axes, f } = SIZES[w];
      const k = Math.round((1 + (f - 1) * mood) * 100) / 100;
      const s = { x: 1, y: 1, z: 1 };
      for (const a of axes) s[a] = k;
      ops.push({ action: "scale", ...s });
      done.push(mood === 0.5 ? `a bit ${w}` : mood > 1 ? `much ${w}` : w);
      mood = 1;
    } else if (w === "rotate" && words.slice(i + 1).some((x) => /^\d+$/.test(x))) {
      continue; // "rotate it 90 degrees": the number does the work
    } else if (w === "around" || w === "rotate") {
      ops.push({ action: "rotate", axis: "y", degrees: 180 });
      done.push("turned around");
    } else if (/^\d+$/.test(w)) {
      const n = Number(w);
      if (!(n > 0 && n <= 360)) return null;
      ops.push({ action: "rotate", axis: "y", degrees: n });
      done.push(`turned ${n}°`);
    } else if (w === "degrees" || w === "deg") {
      continue;
    } else if (w === "left" || w === "right") {
      ops.push({ action: "rotate", axis: "y", degrees: w === "left" ? 90 : -90 });
      done.push(`turned ${w}`);
    } else return null; // a word we don't know: let the AI handle it
  }
  if (!ops.length) return null;
  return { ops, reply: `Done: ${done.join(", ")}.` };
}
