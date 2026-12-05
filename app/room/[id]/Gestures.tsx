"use client";

import { useLocalParticipant } from "@livekit/components-react";
import { useEffect, useRef } from "react";
import type { Op } from "@/lib/commands";
import { classify, curveFromPath, type Pt } from "@/lib/gestures";

// Loaded from the CDN at runtime: keeps it out of the bundle (and npm was unreachable while building this).
const MP = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0";
type Lm = { x: number; y: number };
type HandLandmarker = { detectForVideo(v: HTMLVideoElement, t: number): { landmarks: Lm[][] }; close(): void };
const MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

type Props = { ownCamera: boolean; onPreview: (op: Op | null) => void; onCommit: (op: Op, say: string) => void; onStatus: (s: string) => void };

/*
  Webcam hand control (only for whoever holds the pen):
  - pinch + move up/down   -> stretch taller/shorter
  - pinch + move sideways  -> turn the model
  - pinch with both hands, pull apart/together -> resize
  - point with one finger and draw a curve from top to bottom -> bend the model along it
*/
export default function Gestures(props: Props) {
  const { cameraTrack, isCameraEnabled } = useLocalParticipant();
  const { ownCamera } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cb = useRef(props);
  useEffect(() => void (cb.current = props));

  useEffect(() => {
    let stop = false;
    let landmarker: HandLandmarker | null = null;
    let ownStream: MediaStream | null = null;
    const video = videoRef.current!;

    // Drag state
    let drag: { start: Pt; mode?: "stretch" | "turn"; op?: Op } | null = null;
    let twoHand: { d0: number; op?: Op } | null = null;
    let path: Pt[] = [];
    let idle = 0; // frames since the hand stopped pinching/pointing

    function finish() {
      const op = twoHand?.op ?? drag?.op;
      if (op) {
        const say =
          op.action === "rotate" ? `✋ Turned ${Math.round(op.degrees)}°`
          : twoHand ? `✋ Resized ×${(op as { x: number }).x.toFixed(2)}`
          : `✋ Height ×${(op as { y: number }).y.toFixed(2)}`;
        cb.current.onCommit(op, say);
      } else cb.current.onPreview(null);
      if (path.length) {
        const curve = curveFromPath(path);
        if (curve) cb.current.onCommit({ action: "bend", curve }, "✋ Bent along a drawn curve");
      }
      drag = twoHand = null;
      path = [];
    }

    async function start() {
      // Use the same camera as the video call; only Zoom mode (no call video here) opens its own.
      const media = isCameraEnabled ? cameraTrack?.track?.mediaStreamTrack : undefined;
      if (!ownCamera && !media) return cb.current.onStatus("Hand gestures paused: turn your camera on (bottom bar) to use them.");
      cb.current.onStatus("Starting hand tracking…");
      if (media) video.srcObject = new MediaStream([media]);
      else video.srcObject = ownStream = await navigator.mediaDevices.getUserMedia({ video: true });
      await video.play();
      const mp = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${MP}/vision_bundle.mjs`);
      const files = await mp.FilesetResolver.forVisionTasks(`${MP}/wasm`);
      landmarker = await mp.HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL, delegate: "GPU" },
        runningMode: "VIDEO",
        numHands: 2,
      });
      if (stop) return;
      cb.current.onStatus("Hands ready: pinch and move to stretch or turn, point and draw to bend.");
      loop();
    }

    let last = -1;
    function loop() {
      if (stop || !landmarker) return;
      requestAnimationFrame(loop);
      if (video.currentTime === last) return;
      last = video.currentTime;
      const hands = landmarker.detectForVideo(video, performance.now()).landmarks;
      const g = hands.map((h) => classify(h));
      draw(g.map((x) => x.tip), g.map((x) => x.kind));

      const pinches = g.filter((x) => x.kind === "pinch");
      if (pinches.length === 2) {
        idle = 0;
        const d = Math.hypot(pinches[0].tip.x - pinches[1].tip.x, pinches[0].tip.y - pinches[1].tip.y);
        twoHand ??= { d0: d };
        drag = null;
        const s = Math.min(5, Math.max(0.2, d / twoHand.d0));
        twoHand.op = { action: "scale", x: s, y: s, z: s };
        cb.current.onPreview(twoHand.op);
      } else if (pinches.length === 1 && !twoHand) {
        idle = 0;
        const p = pinches[0].tip;
        drag ??= { start: p };
        const dx = p.x - drag.start.x;
        const dy = p.y - drag.start.y;
        if (!drag.mode && Math.hypot(dx, dy) > 0.04) drag.mode = Math.abs(dx) > Math.abs(dy) ? "turn" : "stretch";
        if (drag.mode === "turn") drag.op = { action: "rotate", axis: "y", degrees: Math.round(dx * 360) };
        if (drag.mode === "stretch") drag.op = { action: "scale", x: 1, y: Math.min(5, Math.max(0.2, 1 - dy * 2.5)), z: 1 };
        if (drag.op) cb.current.onPreview(drag.op);
      } else if (g.length === 1 && g[0].kind === "point" && !drag && !twoHand) {
        idle = 0;
        path.push(g[0].tip);
      } else if ((drag || twoHand || path.length) && ++idle > 6) {
        finish(); // hand opened or left the camera for a few frames
      }
    }

    function draw(tips: Pt[], kinds: string[]) {
      const c = canvasRef.current;
      if (!c) return;
      c.width = c.clientWidth;
      c.height = c.clientHeight;
      const ctx = c.getContext("2d")!;
      ctx.lineWidth = 6;
      ctx.strokeStyle = "#60a5fa";
      ctx.beginPath();
      path.forEach((p, i) => (i ? ctx.lineTo(p.x * c.width, p.y * c.height) : ctx.moveTo(p.x * c.width, p.y * c.height)));
      ctx.stroke();
      tips.forEach((t, i) => {
        ctx.fillStyle = kinds[i] === "pinch" ? "#f59e0b" : kinds[i] === "point" ? "#60a5fa" : "#ffffffaa";
        ctx.beginPath();
        ctx.arc(t.x * c.width, t.y * c.height, 12, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    start().catch(() => cb.current.onStatus("Hand tracking needs your camera. Turn the camera on and try again."));
    return () => {
      stop = true;
      landmarker?.close();
      ownStream?.getTracks().forEach((t) => t.stop());
      cb.current.onPreview(null);
    };
  }, [cameraTrack, isCameraEnabled, ownCamera]);

  return (
    <>
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />
      {/* mirrored so moving your hand right moves the dot right */}
      <video ref={videoRef} muted playsInline className="absolute bottom-28 left-3 w-40 -scale-x-100 rounded-lg border-2 border-amber-700" />
    </>
  );
}
