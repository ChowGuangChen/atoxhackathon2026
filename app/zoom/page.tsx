"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Meeting from "../room/[id]/Meeting";

// Minimal typing for the Zoom Apps SDK global (loaded from appssdk.zoom.us).
type ZoomSdk = {
  config(o: { version: string; capabilities: string[] }): Promise<{ runningContext: string }>;
  getMeetingUUID(): Promise<{ meetingUUID: string }>;
  getUserContext(): Promise<{ screenName: string }>;
  getRunningContext(): Promise<{ context: string }>;
  startCollaborate(o: { shareScreen: boolean }): Promise<unknown>;
  onRunningContextChange(h: (e: { runningContext: string }) => void): void;
};

const CAPABILITIES = ["getMeetingUUID", "getUserContext", "getRunningContext", "startCollaborate", "onRunningContextChange", "onCollaborateChange"];

// Resolves with nothing: zoomSdk treats every property as an API call, even "then", so it can't be a promise result.
function loadSdk(): Promise<void> {
  return new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = "https://appssdk.zoom.us/sdk.js";
    s.onload = () => ok();
    s.onerror = fail;
    document.head.appendChild(s);
  });
}

// Same Zoom meeting -> same 3D room, without putting the raw meeting id in our room name.
async function roomFor(uuid: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(uuid));
  return "zoom-" + [...new Uint8Array(hash)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export default function ZoomApp() {
  const [sdk, setSdk] = useState<ZoomSdk | null>(null);
  const [problem, setProblem] = useState("");
  const [room, setRoom] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [context, setContext] = useState("");

  useEffect(() => {
    (async () => {
      let zoom: ZoomSdk;
      try {
        await loadSdk();
        zoom = (window as unknown as { zoomSdk: ZoomSdk }).zoomSdk;
        // Outside the Zoom client config never answers, so give up after a few seconds.
        const cfg = await Promise.race([
          zoom.config({ version: "0.16", capabilities: CAPABILITIES }),
          new Promise<never>((_, no) => setTimeout(() => no(new Error("not in Zoom")), 5000)),
        ]);
        setContext(cfg.runningContext);
        zoom.onRunningContextChange((e) => setContext(e.runningContext));
      } catch {
        return setProblem("outside");
      }
      try {
        const [{ meetingUUID }, user] = await Promise.all([zoom.getMeetingUUID(), zoom.getUserContext()]);
        setRoom(await roomFor(meetingUUID));
        setName((user.screenName || "Guest").slice(0, 40));
        setSdk(zoom);
      } catch {
        setProblem("no-meeting");
      }
    })();
  }, []);

  const box = "m-auto max-w-md space-y-4 p-6 text-center text-lg";
  if (problem === "outside")
    return (
      <main className={box}>
        <h1 className="text-2xl font-bold">Open this inside Zoom</h1>
        <p>This page is the Zoom app version of Design Room. Outside Zoom, use the normal site.</p>
        <Link href="/" className="inline-block rounded-lg bg-amber-700 px-5 py-3 font-semibold text-white">
          Go to Design Room
        </Link>
      </main>
    );
  if (problem === "no-meeting")
    return (
      <main className={box}>
        <h1 className="text-2xl font-bold">Join a Zoom meeting first</h1>
        <p>Start or join a meeting, then open Design Room from the Apps button in the meeting.</p>
      </main>
    );
  if (!sdk) return <p className={box}>Connecting to Zoom…</p>;

  if (!role)
    return (
      <main className={box}>
        <h1 className="text-2xl font-bold">Hi {name}, who are you in this meeting?</h1>
        <div className="grid grid-cols-2 gap-3">
          {["Client", "Maker"].map((r) => (
            <button key={r} onClick={() => setRole(r)} className="rounded-lg bg-amber-700 p-4 font-semibold text-white hover:bg-amber-800">
              {r === "Client" ? "Client (buyer)" : "Maker (factory)"}
            </button>
          ))}
        </div>
      </main>
    );

  return (
    <Meeting
      room={room}
      name={name}
      role={role}
      zoomBar={
        <>
          <span className="font-semibold">Design Room in Zoom</span>
          {context === "inCollaborate" ? (
            <span className="text-sm text-white/70">Everyone in the meeting can open this app and edit together.</span>
          ) : (
            <button
              onClick={() => sdk.startCollaborate({ shareScreen: false }).catch(() => {})}
              className="rounded-lg bg-amber-700 px-4 py-2 font-semibold text-white hover:bg-amber-800"
            >
              Open for everyone in the meeting
            </button>
          )}
        </>
      }
    />
  );
}
