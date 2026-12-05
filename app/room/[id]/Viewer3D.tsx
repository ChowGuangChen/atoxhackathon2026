"use client";

import { useDataChannel, useRoomContext } from "@livekit/components-react";
import { RoomEvent } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import PhotoTo3D from "./PhotoTo3D";
import { applyVersions, captureBase, cleanVersions, type Base, type Op, type Version } from "@/lib/commands";

type Loaded = { model: THREE.Object3D; base: Base };

export default function Viewer3D() {
  const room = useRoomContext();
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const fileRef = useRef<File | null>(null); // set only on the person who uploaded; they resend to late joiners
  const versionsRef = useRef<Version[]>([]);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [versions, setVersions] = useState<Version[]>([]);
  const [status, setStatus] = useState("");
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [photoPanel, setPhotoPanel] = useState<{ hint?: string } | null>(null);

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

    sceneRef.current = scene;
    controlsRef.current = controls;
    return () => {
      ro.disconnect();
      renderer.setAnimationLoop(null);
      controls.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, []);

  // Swap the model in the scene, then replay all edits whenever either changes.
  useEffect(() => {
    if (!loaded) return;
    const scene = sceneRef.current!;
    scene.add(loaded.model);
    return () => void scene.remove(loaded.model);
  }, [loaded]);

  useEffect(() => {
    versionsRef.current = versions;
    if (!loaded) return;
    const size = applyVersions(loaded.model, loaded.base, versions);
    controlsRef.current!.target.set(0, size.y / 2, 0);
  }, [loaded, versions]);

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

  // --- room sync: edits as a small JSON list, the model as a file stream ---
  const { send } = useDataChannel("edits", (msg) => {
    try {
      setVersions(cleanVersions(JSON.parse(new TextDecoder().decode(msg.payload))));
    } catch {}
  });
  // shortcut: whole list is resent each edit; fine below ~100 versions (data packet size limit).
  const share = (v: Version[], to?: string[]) =>
    send(new TextEncoder().encode(JSON.stringify(v)), { reliable: true, destinationIdentities: to });

  function update(v: Version[]) {
    setVersions(v);
    share(v);
  }

  useEffect(() => {
    room.registerByteStreamHandler("model", async (reader) => {
      const chunks = await reader.readAll();
      fileRef.current = null; // someone else's model now
      openFile(new File(chunks as BlobPart[], reader.info.name));
    });
    // shortcut: only the uploader sends the model to late joiners; if they left, newcomers must re-upload.
    const onJoin = async (p: { identity: string }) => {
      if (!fileRef.current) return;
      await room.localParticipant.sendFile(fileRef.current, { topic: "model", destinationIdentities: [p.identity] });
      share(versionsRef.current, [p.identity]);
    };
    room.on(RoomEvent.ParticipantConnected, onJoin);
    return () => {
      room.unregisterByteStreamHandler("model");
      room.off(RoomEvent.ParticipantConnected, onJoin);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room]);

  async function upload(file: File) {
    fileRef.current = file;
    await openFile(file);
    update([]);
    setStatus("Sending model to the room…");
    await room.localParticipant.sendFile(file, { topic: "model" }).catch(() => {});
    setStatus("");
  }

  // --- commands: voice or typed -> Gemini -> ops ---
  async function command(say: string) {
    if (!say.trim()) return;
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
    update([...versionsRef.current, { say, ops: data.ops as Op[] }]);
    setText("");
    setStatus(data.reply);
  }

  function listen() {
    const w = window as unknown as Record<string, new () => SpeechRec>;
    const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Rec) return setStatus("Voice needs Chrome or Edge. You can type instead.");
    const rec = new Rec();
    rec.lang = "en-MY";
    rec.onresult = (e) => command(e.results[0][0].transcript);
    rec.onerror = () => setStatus("Didn't catch that. Try again or type it.");
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  }

  async function exportGlb() {
    if (!loaded) return;
    const glb = (await new GLTFExporter().parseAsync(loaded.model, { binary: true })) as ArrayBuffer;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([glb], { type: "model/gltf-binary" }));
    a.download = `design-v${versions.length + 1}.glb`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const btn = "rounded-lg px-4 py-2 font-semibold disabled:opacity-40";
  return (
    <div className="relative h-full w-full">
      <div ref={mountRef} className="absolute inset-0" />
      {photoPanel && <PhotoTo3D hint={photoPanel.hint} onModel={upload} onClose={() => setPhotoPanel(null)} />}

      <div className="absolute inset-x-3 top-3 flex flex-wrap items-center gap-2">
        <label className={`${btn} cursor-pointer bg-amber-700 text-white hover:bg-amber-800`}>
          Upload 3D model
          <input type="file" accept=".glb,.gltf,.obj" className="sr-only" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </label>
        <button className={`${btn} bg-amber-700 text-white hover:bg-amber-800`} onClick={() => setPhotoPanel({})}>
          📷 Photos to 3D
        </button>
        <button className={`${btn} bg-white/15 text-white`} disabled={!versions.length} onClick={() => update(versions.slice(0, -1))}>
          Undo
        </button>
        <button className={`${btn} bg-white/15 text-white`} disabled={!loaded} onClick={exportGlb}>
          Download GLB
        </button>
        {status && <span className="rounded bg-black/70 px-3 py-1 text-white">{status}</span>}
      </div>

      {loaded && (
        <ol className="absolute right-3 top-16 max-h-[50%] w-56 space-y-1 overflow-auto rounded-lg bg-black/60 p-2 text-sm text-white">
          {[{ say: "Original" }, ...versions].map((v, i) => (
            <li key={i}>
              <button
                className={`w-full rounded px-2 py-1 text-left hover:bg-white/10 ${i === versions.length ? "bg-amber-700/70" : ""}`}
                onClick={() => update(versions.slice(0, i))}
                title="Go back to this version"
              >
                v{i + 1}: {v.say}
              </button>
            </li>
          ))}
        </ol>
      )}

      {loaded ? (
        <form
          className="absolute inset-x-3 bottom-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            command(text);
          }}
        >
          <button type="button" onClick={listen} disabled={listening} className={`${btn} bg-amber-700 text-white`} aria-label="Speak a change">
            {listening ? "Listening…" : "🎤 Speak"}
          </button>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder='Or type, e.g. "make it walnut brown and a bit taller"'
            className="min-w-0 flex-1 rounded-lg bg-black/60 px-3 text-white placeholder:text-white/50"
          />
          <button className={`${btn} bg-white/15 text-white`} disabled={!text.trim()}>
            Send
          </button>
        </form>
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
  start(): void;
  onresult: (e: { results: { transcript: string }[][] }) => void;
  onerror: () => void;
  onend: () => void;
};
