"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";

// shortcut: model is local to this browser only; syncing it to the room comes with the edit-sync step.
export default function Viewer3D() {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  // Later edit commands (scale, colour, stretch) act on this object.
  const modelRef = useRef<THREE.Object3D | null>(null);
  const [status, setStatus] = useState("");
  const [hasModel, setHasModel] = useState(false);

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
    camera.position.set(2, 1.5, 2.5);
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
    cameraRef.current = camera;
    controlsRef.current = controls;
    return () => {
      ro.disconnect();
      renderer.setAnimationLoop(null);
      controls.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, []);

  async function load(file: File) {
    const scene = sceneRef.current!;
    setStatus("Loadingâ€¦");
    try {
      const url = URL.createObjectURL(file);
      const model = file.name.toLowerCase().endsWith(".obj")
        ? await new OBJLoader().loadAsync(url)
        : (await new GLTFLoader().loadAsync(url)).scene;
      URL.revokeObjectURL(url);

      // Fit any size model to ~2 units, centred on the grid.
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3()).length() || 1;
      model.scale.setScalar(2 / size);
      box.setFromObject(model);
      model.position.sub(box.getCenter(new THREE.Vector3()));
      model.position.y += box.getSize(new THREE.Vector3()).y / 2;

      if (modelRef.current) scene.remove(modelRef.current);
      scene.add(model);
      modelRef.current = model;
      setHasModel(true);
      controlsRef.current!.target.set(0, box.getSize(new THREE.Vector3()).y / 2, 0);
      cameraRef.current!.position.set(2, 1.5, 2.5);
      setStatus("");
    } catch {
      setStatus("Could not open that file. Use a .glb, .gltf (single file) or .obj.");
    }
  }

  return (
    <div className="relative h-full w-full">
      <div ref={mountRef} className="absolute inset-0" />
      <div className="absolute left-3 top-3 flex items-center gap-3">
        <label className="cursor-pointer rounded-lg bg-amber-700 px-4 py-2 font-semibold text-white hover:bg-amber-800">
          Upload 3D model
          <input
            type="file"
            accept=".glb,.gltf,.obj"
            className="sr-only"
            onChange={(e) => e.target.files?.[0] && load(e.target.files[0])}
          />
        </label>
        {status && <span className="rounded bg-black/60 px-3 py-1 text-white">{status}</span>}
      </div>
      {!hasModel && !status && (
        <p className="pointer-events-none absolute inset-x-0 bottom-4 text-center text-white/60">
          Upload a .glb or .obj file. Drag to turn, scroll to zoom.
        </p>
      )}
    </div>
  );
}
