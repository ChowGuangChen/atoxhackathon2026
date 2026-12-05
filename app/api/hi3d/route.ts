// Photo -> 3D via the Hi3D API (https://docs.hi3d.ai). Finished GLBs are cached in /generated
// so a demo can reload them without paying for a new generation.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

const API = "https://api.hitem3d.ai/open-api/v1";
const CACHE = path.join(process.cwd(), "generated");
const VIEWS = ["front", "back", "left", "right"]; // Hi3D's multi-view order
const okId = (id: string | null): id is string => !!id && /^[\w-]{1,80}$/.test(id);

let token: { value: string; until: number } | null = null;
async function auth() {
  if (token && token.until > Date.now()) return token.value;
  const { HI3D_ACCESS_KEY: k, HI3D_SECRET_KEY: s } = process.env;
  if (!k || !s) throw new Error("HI3D_ACCESS_KEY / HI3D_SECRET_KEY missing in .env.local");
  const res = await fetch(`${API}/auth/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${k}:${s}`).toString("base64")}`, "Content-Type": "application/json" },
  });
  const data = await res.json().catch(() => ({}));
  if (data.code !== 200) throw new Error(`Hi3D login failed: ${data.msg ?? res.status}`);
  // shortcut: token lifetime isn't documented; reuse for 10 min.
  token = { value: data.data.accessToken, until: Date.now() + 10 * 60_000 };
  return token.value;
}

const fail = (e: unknown, status = 502) => NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status });

// POST form-data with up to 4 photos named front/back/left/right (front required) -> { task }
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const photos = VIEWS.map((v) => form.get(v)).map((f) => (f instanceof File && f.size ? f : null));
    if (!photos[0]) return fail("Add at least a front photo.", 400);
    for (const f of photos)
      if (f && (!/^image\/(png|jpeg|webp)$/.test(f.type) || f.size > 20e6)) return fail("Photos must be PNG, JPG or WebP under 20 MB.", 400);

    const body = new FormData();
    const used = photos.filter((f): f is File => !!f);
    if (used.length === 1) body.append("images", used[0]);
    else {
      used.forEach((f) => body.append("multi_images", f));
      body.append("multi_images_bit", photos.map((f) => (f ? "1" : "0")).join(""));
    }
    body.append("request_type", "3"); // shape + texture
    body.append("model", "hi3dv3.0");
    body.append("resolution", "2048quality"); // cheapest v3 option, about 45 credits
    body.append("face", "200000"); // light enough to view and send around the room in a browser
    body.append("format", "2"); // glb
    body.append("pbr", "1");

    const res = await fetch(`${API}/submit-task`, { method: "POST", headers: { Authorization: `Bearer ${await auth()}` }, body });
    const data = await res.json().catch(() => ({}));
    if (data.code !== 200) return fail(`Hi3D: ${data.msg ?? res.status}`);
    return NextResponse.json({ task: data.data.task_id });
  } catch (e) {
    return fail(e);
  }
}

// Vercel's disk is read-only, so there the browser loads the GLB from Hi3D's link instead.
const CAN_CACHE = !process.env.VERCEL;
const local = (id: string) => `/api/hi3d?file=${id}`;

async function query(task: string) {
  const res = await fetch(`${API}/query-task?task_id=${task}`, { headers: { Authorization: `Bearer ${await auth()}` } });
  const data = await res.json().catch(() => ({}));
  if (data.code !== 200) throw new Error(`Hi3D: ${data.msg ?? res.status}`);
  return data.data as { state: string; url?: string };
}

// GET ?task=ID -> { state, url? } (url: cached copy, else Hi3D's 1-hour link)
// GET ?file=ID -> the GLB (from cache, else streamed from Hi3D)   GET -> { saved: [ids on disk] }
export async function GET(req: NextRequest) {
  const task = req.nextUrl.searchParams.get("task");
  const file = req.nextUrl.searchParams.get("file");
  try {
    if (okId(file)) {
      const glb = await readFile(path.join(CACHE, `${file}.glb`)).catch(() => null);
      if (glb) return new NextResponse(glb, { headers: { "Content-Type": "model/gltf-binary" } });
      // shortcut: Vercel caps responses at 4.5 MB; only a fallback if the browser can't fetch Hi3D's link itself.
      const { url } = await query(file);
      const res = url ? await fetch(url) : null;
      if (!res?.ok) return fail("Model link not available.");
      return new NextResponse(res.body, { headers: { "Content-Type": "model/gltf-binary" } });
    }
    if (!okId(task)) {
      const saved = (await readdir(CACHE).catch(() => [])).filter((f) => f.endsWith(".glb")).map((f) => f.slice(0, -4));
      return NextResponse.json({ saved });
    }

    const cached = path.join(CACHE, `${task}.glb`);
    if (await readFile(cached).then(() => true, () => false)) return NextResponse.json({ state: "success", url: local(task) });

    const { state, url } = await query(task);
    if (state !== "success" || !url) return NextResponse.json({ state }); // "failed" is refunded by Hi3D
    if (!CAN_CACHE) return NextResponse.json({ state, url });

    const glb = await fetch(url);
    if (!glb.ok) return fail(`Download failed (${glb.status})`);
    await mkdir(CACHE, { recursive: true });
    await writeFile(cached, Buffer.from(await glb.arrayBuffer()));
    return NextResponse.json({ state, url: local(task) });
  } catch (e) {
    return fail(e);
  }
}
