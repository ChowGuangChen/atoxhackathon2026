"use client";

import "@livekit/components-styles";
import {
  ControlBar,
  GridLayout,
  LiveKitRoom,
  ParticipantTile,
  RoomAudioRenderer,
  useTracks,
} from "@livekit/components-react";
import { Track } from "livekit-client";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import Viewer3D from "./Viewer3D";

// zoomBar given = running inside a Zoom meeting: Zoom does the video/audio, we only show the shared 3D room.
export default function Meeting({ room, name, role, zoomBar }: { room: string; name: string; role: string; zoomBar?: ReactNode }) {
  const router = useRouter();
  const [conn, setConn] = useState<{ token: string; url: string } | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams({ room, name, role });
    fetch(`/api/token?${q}`)
      .then(async (r) => {
        const data = await r.json();
        if (r.ok) setConn(data);
        else setError(data.error);
      })
      .catch(() => setError("Could not reach the server."));
  }, [room, name, role]);

  function copyLink() {
    navigator.clipboard.writeText(`${location.origin}/room/${room}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (error) return <p className="m-auto p-6 text-lg text-red-700">{error}</p>;
  if (!conn) return <p className="m-auto p-6 text-lg">Connecting…</p>;

  return (
    <LiveKitRoom
      token={conn.token}
      serverUrl={conn.url}
      connect
      video={!zoomBar}
      audio={!zoomBar}
      onDisconnected={() => !zoomBar && router.push("/")}
      data-lk-theme="default"
      className="flex flex-col"
      style={{ height: "100dvh" }} // LiveKit CSS overrides Tailwind's h-screen
    >
      {zoomBar ? (
        <>
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2">{zoomBar}</header>
          <section className="relative min-h-0 flex-1">
            <Viewer3D ownCamera />
          </section>
        </>
      ) : (
      <>
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <span className="text-lg font-semibold">
          Meeting <code className="rounded bg-white/10 px-2">{room}</code>
        </span>
        <button onClick={copyLink} className="rounded-lg bg-amber-700 px-4 py-2 font-semibold text-white hover:bg-amber-800">
          {copied ? "Link copied!" : "Copy invite link"}
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <section className="relative min-h-64 flex-1 border-white/10 md:border-r">
          <Stage />
        </section>
        <aside className="h-64 md:h-auto md:w-80">
          <Tiles />
        </aside>
      </div>

      <ControlBar variation="minimal" />
      <RoomAudioRenderer />
      </>
      )}
    </LiveKitRoom>
  );
}

function Tiles() {
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }], { onlySubscribed: false });
  return (
    <GridLayout tracks={tracks} className="h-full">
      <ParticipantTile />
    </GridLayout>
  );
}

// A shared screen takes the centre; otherwise the 3D viewer. Viewer stays mounted so a loaded model survives a share.
function Stage() {
  const screens = useTracks([Track.Source.ScreenShare]);
  return (
    <>
      <div className={screens.length ? "hidden" : "h-full"}>
        <Viewer3D />
      </div>
      {screens.length > 0 && (
        <GridLayout tracks={screens} className="h-full">
          <ParticipantTile />
        </GridLayout>
      )}
    </>
  );
}