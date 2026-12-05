import { NextRequest, NextResponse } from "next/server";
import { cleanOp } from "@/lib/commands";

const PROMPT = `You control a 3D furniture model in a design meeting between a client and a furniture maker.
Turn the spoken request into edit operations on the whole model:
- color: hex colour, e.g. "make it walnut brown" -> {"action":"color","color":"#5c3a21"}
- scale: multiply size per axis, 1 = unchanged. y is height, x is width, z is depth.
  "make it taller" -> y 1.2, "a bit wider" -> x 1.1, "twice as big" -> x,y,z 2, "shorter" -> y 0.8
- rotate: turn the model around axis x, y or z by degrees. "turn it around" -> y 180
If the request needs a new shape or new parts (add drawers, curved armrest, different style),
put a short description of the wanted design in "regenerate" and return no ops.
If it is not an edit request, return no ops and an empty "regenerate".
"reply" is one short friendly sentence saying what you did, in the user's language.`;

const SCHEMA = {
  type: "OBJECT",
  properties: {
    ops: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          action: { type: "STRING", enum: ["color", "scale", "rotate"] },
          color: { type: "STRING" },
          x: { type: "NUMBER" },
          y: { type: "NUMBER" },
          z: { type: "NUMBER" },
          axis: { type: "STRING", enum: ["x", "y", "z"] },
          degrees: { type: "NUMBER" },
        },
        required: ["action"],
      },
    },
    regenerate: { type: "STRING" },
    reply: { type: "STRING" },
  },
  required: ["ops", "regenerate", "reply"],
};

export async function POST(req: NextRequest) {
  const { text } = await req.json().catch(() => ({}));
  if (typeof text !== "string" || !text.trim() || text.length > 500) {
    return NextResponse.json({ error: "Say or type a request first." }, { status: 400 });
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) return NextResponse.json({ error: "GEMINI_API_KEY missing in .env.local" }, { status: 500 });

  // Fast model first (~1s with minimal thinking); if it's busy or rate-limited, try the next one.
  const models = [process.env.GEMINI_MODEL, "gemini-3.1-flash-lite", "gemini-3.6-flash"].filter((m): m is string => !!m);
  let res: Response | undefined;
  for (const model of models) {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: PROMPT }] },
        contents: [{ role: "user", parts: [{ text }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: SCHEMA,
          thinkingConfig: { thinkingLevel: "minimal" },
        },
      }),
      signal: AbortSignal.timeout(15000),
    }).catch(() => undefined);
    if (res?.ok || (res && ![404, 429, 500, 503].includes(res.status))) break;
  }
  if (!res) return NextResponse.json({ error: "The AI didn't answer in time. Try again." }, { status: 504 });
  if (!res.ok) {
    console.error("Gemini error", res.status, await res.text());
    return NextResponse.json({ error: `Gemini error ${res.status}` }, { status: 502 });
  }

  try {
    const data = await res.json();
    const out = JSON.parse(data.candidates[0].content.parts[0].text);
    return NextResponse.json({
      ops: (out.ops ?? []).map(cleanOp).filter(Boolean),
      // Hook for the Hi3D path: big shape changes come back here instead of as ops.
      regenerate: String(out.regenerate ?? "").slice(0, 300),
      reply: String(out.reply ?? "").slice(0, 300),
    });
  } catch {
    return NextResponse.json({ error: "Could not understand Gemini's answer." }, { status: 502 });
  }
}
