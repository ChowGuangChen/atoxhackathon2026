"use client";

import { useEffect, useState } from "react";

const VIEWS = ["front", "back", "left", "right"] as const;
const STATES: Record<string, string> = {
  created: "Sent to Hi3D…",
  queueing: "Waiting in the Hi3D queue…",
  processing: "Hi3D is building the 3D model (a few minutes)…",
};

// Photos -> Hi3D -> GLB file, handed to the viewer (which shows it and sends it to the room).
export default function PhotoTo3D({ onModel, hint, onClose }: { onModel: (f: File) => void; hint?: string; onClose: () => void }) {
  const [photos, setPhotos] = useState<Partial<Record<(typeof VIEWS)[number], File>>>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string[]>([]);

  // Saved = models cached on this computer's disk (local dev) + tasks made in this browser (works on Vercel too).
  useEffect(() => {
    const mine: string[] = JSON.parse(localStorage.getItem("hi3d-tasks") ?? "[]");
    fetch("/api/hi3d")
      .then((r) => r.json())
      .then((d) => d.saved ?? [], () => [])
      .then((disk: string[]) => setSaved([...new Set([...disk, ...mine])]));
  }, []);

  async function loadBlob(id: string, url: string) {
    // Hi3D's link may not allow direct browser download (CORS); then go through our server.
    const res = await fetch(url).catch(() => null);
    const blob = res?.ok ? await res.blob() : await (await fetch(`/api/hi3d?file=${id}`)).blob();
    onModel(new File([blob], `${id}.glb`));
    onClose();
  }

  async function loadSaved(id: string) {
    setMsg("Loading saved model…");
    const s = await (await fetch(`/api/hi3d?task=${id}`)).json().catch(() => ({}));
    if (s.url) return loadBlob(id, s.url);
    setMsg(s.error ?? "That model isn't ready or is no longer available.");
  }

  async function generate() {
    setBusy(true);
    setMsg("Uploading photos…");
    try {
      const body = new FormData();
      for (const v of VIEWS) if (photos[v]) body.append(v, photos[v]);
      const res = await fetch("/api/hi3d", { method: "POST", body });
      const { task, error } = await res.json();
      if (!res.ok) throw new Error(error);
      const mine = JSON.parse(localStorage.getItem("hi3d-tasks") ?? "[]");
      localStorage.setItem("hi3d-tasks", JSON.stringify([...mine, task]));

      for (;;) {
        await new Promise((r) => setTimeout(r, 5000));
        const s = await (await fetch(`/api/hi3d?task=${task}`)).json();
        if (s.error) throw new Error(s.error);
        if (s.state === "failed") throw new Error("Hi3D could not build this one (credits are refunded). Try clearer photos.");
        if (s.url) return loadBlob(task, s.url);
        setMsg(STATES[s.state] ?? "Working…");
      }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 text-stone-900">
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-2xl font-bold">Make a 3D model from photos</h2>
          <button onClick={onClose} disabled={busy} className="text-2xl leading-none" aria-label="Close">
            ×
          </button>
        </div>
        {hint && <p className="rounded-lg bg-amber-50 p-3">For: “{hint}”. Add a photo or sketch of the design you want.</p>}
        <p className="text-stone-600">A front photo is enough. More sides give a better model. Plain background works best.</p>

        <div className="grid grid-cols-4 gap-2">
          {VIEWS.map((v) => (
            <label key={v} className="cursor-pointer text-center text-sm font-semibold capitalize">
              <div className="mb-1 flex aspect-square items-center justify-center overflow-hidden rounded-lg border-2 border-dashed border-stone-300 bg-stone-50">
                {photos[v] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={URL.createObjectURL(photos[v])} alt={`${v} photo`} className="h-full w-full object-cover" />
                ) : (
                  <span className="text-3xl text-stone-400">+</span>
                )}
              </div>
              {v}
              {v === "front" && " *"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                disabled={busy}
                onChange={(e) => e.target.files?.[0] && setPhotos({ ...photos, [v]: e.target.files[0] })}
              />
            </label>
          ))}
        </div>

        <button
          onClick={generate}
          disabled={!photos.front || busy}
          className="w-full rounded-lg bg-amber-700 p-4 text-lg font-semibold text-white disabled:opacity-40"
        >
          {busy ? "Working…" : "Make 3D model (uses Hi3D credits)"}
        </button>
        {msg && <p className="text-center font-semibold">{msg}</p>}

        {saved.length > 0 && !busy && (
          <div>
            <p className="font-semibold">Or reuse a model made earlier (free):</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {saved.map((id, i) => (
                <button key={id} onClick={() => loadSaved(id)} className="rounded-lg border-2 border-stone-300 px-3 py-1 hover:border-amber-700">
                  Model {i + 1}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
