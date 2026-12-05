"use client";

import { useDataChannel, useRoomContext } from "@livekit/components-react";
import { RoomEvent } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { OBJExporter } from "three/examples/jsm/exporters/OBJExporter.js";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import Gestures from "./Gestures";
import PhotoTo3D from "./PhotoTo3D";
import { quickParse } from "@/lib/quick";
import { applyVersions, captureBase, chain, cleanVersions, type Base, type Op, type Version } from "@/lib/commands";

type Loaded = { model: THREE.Object3D; base: Base };
type Pen = { id: string; name: string } | null;

const enc = (x: unknown) => new TextEncoder().encode(JSON.stringify(x));
const dec = (b: Uint8Array) => JSON.parse(new TextDecoder().decode(b));

// ownCamera: no LiveKit video (Zoom mode), so hand gestures open the camera themselves.
export default function Viewer3D({ ownCamera = false }: { ownCamera?: boolean }) {
  const room = useRoomContext();
  const me = room.localParticipant;
  const mountRef = useRef<HTMLDivElement>(null);
  const three = useRef<{ scene: THREE.Scene; controls: OrbitControls; renderer: THREE.WebGLRenderer; camera: THREE.Camera } | null>(null);
  const fileRef = useRef<File | null>(null); // set only on the person who uploaded; they resend to late joiners
  const versionsRef = useRef<Version[]>([]);
  const atRef = useRef(-1);
  const penRef = useRef<Pen>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [versions, setVersions] = useState<Version[]>([]);
  const [at, setAt] = useState(-1); // which version everyone is looking at (-1 = original)
  const [preview, setPreview] = useState<Op | null>(null); // live gesture, not yet committed
  const [pen, setPenState] = useState<Pen>(null);
  const [status, setStatus] = useState("");
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [gestures, setGestures] = useState(false);
  const [photoPanel, setPhotoPanel] = useState<{ hint?: string } | null>(null);
  const holding = pen?.id === me.identity;

  // --- three.js scene ---
  useEffect(() => {
    const mount = mountRef.current!;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#1c1917");
    scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(3, 5, 4);
    scene.add(sun);
    scene.add(new THREE.GridHelper(4, 20, 0x57534e, 0x292524));

    const camera = new THREE.PerspectiveCamera(50, 1, 0.01, 1000);
    camera.position.set(2.5, 2, 3);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    mount.appendChild(renderer.domElement);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = mount;
      if (!w || !h) return; // hidden while a screen is shared
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    renderer.setAnimationLoop(() => {
      controls.update();
      renderer.render(scene, camera);
    });

    three.current = { scene, controls, renderer, camera };
    return () => {
      ro.disconnect();
      renderer.setAnimationLoop(null);
      controls.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, []);

  // Swap the model in the scene, then replay all edits (plus any live gesture) whenever they change.
  useEffect(() => {
    if (!loaded) return;
    const scene = three.current!.scene;
    scene.add(loaded.model);
    return () => void scene.remove(loaded.model);
  }, [loaded]);

  useEffect(() => {
    versionsRef.current = versions;
    atRef.current = at;
    if (!loaded) return;
    const shown = chain(versions, at);
    const all = preview ? [...shown, { say: "", ops: [preview], parent: 0 }] : shown;
    const size = applyVersions(loaded.model, loaded.base, all);
    three.current!.controls.target.set(0, size.y / 2, 0);
  }, [loaded, versions, at, preview]);

  async function openFile(file: File) {
    setStatus("Loading model…");
    const url = URL.createObjectURL(file);
    try {
      const model = file.name.toLowerCase().endsWith(".obj")
        ? await new OBJLoader().loadAsync(url)
        : (await new GLTFLoader().loadAsync(url)).scene;
      // Fit any size model to ~2 units before remembering its original look.
      const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).length() || 1;
      model.scale.multiplyScalar(2 / size);
      setLoaded({ model, base: captureBase(model) });
      setStatus("");
    } catch {
      setStatus("Could not open that file. Use a .glb, .gltf (single file) or .obj.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // --- room sync: edits + pen as small JSON messages, the model as a file stream ---
  const { send: sendEdits } = useDataChannel("edits", (msg) => {
    try {
      const d = dec(msg.payload);
      const v = cleanVersions(d?.versions);
      setVersions(v);
      setAt(Number.isInteger(d?.at) && d.at >= -1 && d.at < v.length ? d.at : v.length - 1);
    } catch {}
  });
  const { send: sendPen } = useDataChannel("pen", (msg) => {
    try {
      const p = dec(msg.payload);
      setPen(p && typeof p.id === "string" ? { id: p.id, name: String(p.name).slice(0, 60) } : null, false);
    } catch {}
  });
  // shortcut: whole list is resent each edit; fine below ~100 versions (data packet size limit).
  const shareEdits = (versions: Version[], at: number, to?: string[]) =>
    sendEdits(enc({ versions, at }), { reliable: true, destinationIdentities: to });

  function setPen(p: Pen, broadcast = true) {
    penRef.current = p;
    setPenState(p);
    if (!p || p.id !== me.identity) setGestures(false);
    if (broadcast) sendPen(enc(p), { reliable: true });
  }

  function update(v: Version[], to: number) {
    setVersions(v);
    setAt(to);
    shareEdits(v, to);
  }
  // A new edit builds on whatever version is showing; later versions stay in the list.
  const addVersion = (v: Omit<Version, "who" | "parent">) => {
    const list = versionsRef.current;
    update([...list, { ...v, who: me.name || "Someone", parent: atRef.current }], list.length);
  };
  const goTo = (i: number) => update(versionsRef.current, i);
  const redoTo = versions.findLastIndex((v) => v.parent === at); // newest version made on the current one

  useEffect(() => {
    room.registerByteStreamHandler("model", async (reader) => {
      const chunks = await reader.readAll();
      fileRef.current = null; // someone else's model now
      openFile(new File(chunks as BlobPart[], reader.info.name));
    });
    // Catch up late joiners. shortcut: only the uploader resends the model; if they left, newcomers must re-upload.
    const onJoin = async (p: { identity: string }) => {
      if (penRef.current?.id === me.identity) sendPen(enc(penRef.current), { reliable: true, destinationIdentities: [p.identity] });
      if (!fileRef.current) return;
      await me.sendFile(fileRef.current, { topic: "model", destinationIdentities: [p.identity] });
      shareEdits(versionsRef.current, atRef.current, [p.identity]);
    };
    const onLeave = (p: { identity: string }) => {
      if (penRef.current?.id === p.identity) setPen(null, false); // pen holder left: pen is free
    };
    room.on(RoomEvent.ParticipantConnected, onJoin);
    room.on(RoomEvent.ParticipantDisconnected, onLeave);
    return () => {
      room.unregisterByteStreamHandler("model");
      room.off(RoomEvent.ParticipantConnected, onJoin);
      room.off(RoomEvent.ParticipantDisconnected, onLeave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room]);

  async function upload(file: File) {
    fileRef.current = file;
    await openFile(file);
    update([], -1);
    setStatus("Sending model to the room…");
    await me.sendFile(file, { topic: "model" }).catch(() => {});
    setStatus("");
  }

  // --- commands: voice or typed -> Gemini -> ops ---
  async function command(say: string) {
    if (!say.trim() || penRef.current?.id !== me.identity) return;
    const quick = quickParse(say); // simple requests apply instantly, no AI round trip
    if (quick) {
      addVersion({ say, ...quick });
      setText("");
      return setStatus(quick.reply);
    }
    setStatus(`“${say}” — thinking…`);
    const res = await fetch("/api/command", { method: "POST", body: JSON.stringify({ text: say }) });
    const data = await res.json().catch(() => ({ error: "Server error" }));
    if (!res.ok) return setStatus(data.error);
    // Big shape change: Hi3D has no text input, so ask for a photo/sketch of the wanted design.
    if (data.regenerate) {
      setStatus(`Big change, needs a new model: “${data.regenerate}”`);
      return setPhotoPanel({ hint: data.regenerate });
    }
    if (!data.ops.length) return setStatus(data.reply || "No change made.");
    addVersion({ say, ops: data.ops as Op[], reply: data.reply });
    setText("");
    setStatus(data.reply);
  }

  function listen() {
    const w = window as unknown as Record<string, new () => SpeechRec>;
    const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Rec) return setStatus("Voice needs Chrome or Edge. You can type instead.");
    const rec = new Rec();
    rec.lang = "en-MY";
    rec.interimResults = true; // show words as they're heard, act on the final result
    rec.onresult = (e) => {
      const r = e.results[0];
      if (r.isFinal) command(r[0].transcript);
      else setStatus(`🎤 “${r[0].transcript}”`);
    };
    rec.onerror = () => setStatus("Didn't catch that. Try again or type it.");
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  }

  // --- export ---
  function download(data: BlobPart, name: string, type: string) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([data], { type }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function exportAs(kind: "glb" | "obj" | "stl") {
    if (!loaded) return;
    const name = `design-v${at + 2}.${kind}`;
    if (kind === "glb") download((await new GLTFExporter().parseAsync(loaded.model, { binary: true })) as ArrayBuffer, name, "model/gltf-binary");
    if (kind === "obj") download(new OBJExporter().parse(loaded.model), name, "text/plain");
    if (kind === "stl") download(new STLExporter().parse(loaded.model, { binary: true }).buffer as ArrayBuffer, name, "model/stl");
  }

  function exportSummary() {
    if (!loaded) return;
    const { renderer, scene, camera } = three.current!;
    renderer.render(scene, camera);
    const shot = renderer.domElement.toDataURL("image/png");
    const now = new THREE.Box3().setFromObject(loaded.model).getSize(new THREE.Vector3());
    const was = loaded.base.box.getSize(new THREE.Vector3()).multiply(loaded.base.scale);
    const ratio = (a: number, b: number) => `×${(a / b).toFixed(2)}`;
    const esc = (s = "") => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    const people = [me, ...room.remoteParticipants.values()].map((p) => esc(p.name || p.identity)).join(", ");
    const rows = chain(versions, at)
      .map((v) => `<tr><td>v${versions.indexOf(v) + 2}</td><td>${esc(v.who)}</td><td>${esc(v.say)}</td><td>${esc(v.reply)}</td></tr>`)
      .join("");
    const w = window.open("", "_blank");
    if (!w) return setStatus("Allow pop-ups to open the summary.");
    w.document.write(`<!doctype html><title>Design summary</title>
<style>body{font:16px/1.5 system-ui;max-width:800px;margin:2rem auto;padding:0 1rem;color:#1c1917}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #d6d3d1;padding:6px;text-align:left}
img{width:100%;border-radius:8px}button{font-size:16px;padding:8px 16px}@media print{button{display:none}}</style>
<h1>Design summary</h1>
<p><b>Meeting:</b> ${esc(room.name)} · <b>Date:</b> ${new Date().toLocaleString()}<br><b>People:</b> ${people}</p>
<img src="${shot}" alt="Final design">
<h2>Size compared with the original</h2>
<p>Height ${ratio(now.y, was.y)} · Width ${ratio(now.x, was.x)} · Depth ${ratio(now.z, was.z)}</p>
<h2>Agreed changes</h2>
${rows ? `<table><tr><th>Version</th><th>Who</th><th>Asked for</th><th>What changed</th></tr>${rows}</table>` : "<p>No changes from the original.</p>"}
<p><button onclick="print()">Print or save as PDF</button></p>`);
    w.document.close();
  }

  const btn = "rounded-lg px-4 py-2 font-semibold disabled:opacity-40";
  const ghost = `${btn} bg-white/15 text-white hover:bg-white/25`;
  return (
    <div className="relative h-full w-full">
      <div ref={mountRef} className="absolute inset-0" />
      {photoPanel && <PhotoTo3D hint={photoPanel.hint} onModel={upload} onClose={() => setPhotoPanel(null)} />}
      {gestures && (
        <Gestures
          ownCamera={ownCamera}
          onPreview={setPreview}
          onCommit={(op, say) => {
            setPreview(null);
            addVersion({ say, ops: [op], reply: "Hand gesture" });
          }}
          onStatus={setStatus}
        />
      )}

      <div className="absolute inset-x-3 top-3 flex flex-wrap items-center gap-2">
        <label className={`${btn} cursor-pointer bg-amber-700 text-white hover:bg-amber-800`}>
          Upload 3D model
          <input type="file" accept=".glb,.gltf,.obj" className="sr-only" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </label>
        <button className={`${btn} bg-amber-700 text-white hover:bg-amber-800`} onClick={() => setPhotoPanel({})}>
          📷 Photos to 3D
        </button>
        <button className={ghost} disabled={!holding || at < 0} onClick={() => goTo(versions[at].parent)}>
          Undo
        </button>
        <button className={ghost} disabled={!holding || redoTo < 0} onClick={() => goTo(redoTo)}>
          Redo
        </button>
        <details className="relative">
          <summary className={`${ghost} cursor-pointer list-none ${loaded ? "" : "pointer-events-none opacity-40"}`}>Export ▾</summary>
          <div className="absolute z-10 mt-1 flex w-56 flex-col rounded-lg bg-stone-800 p-1 text-white shadow-lg">
            {(["glb", "obj", "stl"] as const).map((k) => (
              <button key={k} className="rounded px-3 py-2 text-left hover:bg-white/10" onClick={() => exportAs(k)}>
                3D file (.{k}){k === "stl" ? " for 3D printing" : ""}
              </button>
            ))}
            <button className="rounded px-3 py-2 text-left hover:bg-white/10" onClick={exportSummary}>
              One-page summary
            </button>
          </div>
        </details>
        {status && <span className="rounded bg-black/70 px-3 py-1 text-white">{status}</span>}
      </div>

      {loaded && (
        <div className="absolute right-3 top-16 flex max-h-[60%] w-64 flex-col rounded-lg bg-black/70 p-2 text-sm text-white">
          <p className="px-2 pb-1 font-semibold">Design history</p>
          <ol className="space-y-1 overflow-auto">
            {[{ say: "Original" } as Version, ...versions].map((v, i) => (
              <li key={i}>
                <button
                  className={`w-full rounded px-2 py-1 text-left enabled:hover:bg-white/10 ${i - 1 === at ? "bg-amber-700/70" : ""}`}
                  disabled={!holding}
                  onClick={() => goTo(i - 1)}
                  title={holding ? "Show this version (later versions are kept)" : "Take the pen to change versions"}
                >
                  <b>v{i + 1}</b> {i > 0 && v.parent !== i - 2 && <span className="text-white/60">(from v{v.parent + 2})</span>} {v.who && <span className="text-white/60">{v.who}:</span>} {v.say}
                  {v.reply && <span className="block text-xs text-amber-200">AI: {v.reply}</span>}
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}

      {loaded ? (
        <div className="absolute inset-x-3 bottom-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-white">
            <span className="rounded bg-black/70 px-3 py-2">
              ✒️ {holding ? "You have the pen" : pen ? `${pen.name} has the pen` : "Nobody has the pen"}
            </span>
            {holding ? (
              <>
                <button className={ghost} onClick={() => setPen(null)}>
                  Give back pen
                </button>
                <button className={`${btn} ${gestures ? "bg-amber-700" : "bg-white/15"} text-white`} onClick={() => setGestures(!gestures)}>
                  ✋ Hand gestures {gestures ? "on" : "off"}
                </button>
              </>
            ) : (
              <button className={`${btn} bg-amber-700 text-white`} onClick={() => setPen({ id: me.identity, name: me.name || "Someone" })}>
                Take the pen
              </button>
            )}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              command(text);
            }}
          >
            <button type="button" onClick={listen} disabled={!holding || listening} className={`${btn} bg-amber-700 text-white`} aria-label="Speak a change">
              {listening ? "Listening…" : "🎤 Speak"}
            </button>
            <input
              value={text}
              disabled={!holding}
              onChange={(e) => setText(e.target.value)}
              placeholder={holding ? 'Or type, e.g. "make it walnut brown and a bit taller"' : "Take the pen to ask the AI for changes"}
              className="min-w-0 flex-1 rounded-lg bg-black/60 px-3 text-white placeholder:text-white/50"
            />
            <button className={ghost} disabled={!holding || !text.trim()}>
              Send
            </button>
          </form>
        </div>
      ) : (
        !status && (
          <p className="pointer-events-none absolute inset-x-0 bottom-4 text-center text-white/60">
            Upload a .glb or .obj file. Drag to turn, scroll to zoom.
          </p>
        )
      )}
    </div>
  );
}

type SpeechRec = {
  lang: string;
  interimResults: boolean;
  start(): void;
  onresult: (e: { results: ({ transcript: string }[] & { isFinal: boolean })[] }) => void;
  onerror: () => void;
  onend: () => void;
};
