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
import { useEffect, useState } from "react";

export default function Meeting({ room, name, role }: { room: string; name: string; role: string }) {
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
      video
      audio
      onDisconnected={() => router.push("/")}
      data-lk-theme="default"
      className="flex h-screen flex-col"
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <span className="text-lg font-semibold">
          Meeting <code className="rounded bg-white/10 px-2">{room}</code>
        </span>
        <button onClick={copyLink} className="rounded-lg bg-amber-700 px-4 py-2 font-semibold text-white hover:bg-amber-800">
          {copied ? "Link copied!" : "Copy invite link"}
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* The shared 3D viewer goes here next */}
        <section className="flex flex-1 items-center justify-center border-white/10 p-6 text-center text-xl text-white/60 md:border-r">
          3D model area
          <br />
          (coming next)
        </section>
        <aside className="h-64 md:h-auto md:w-80">
          <Tiles />
        </aside>
      </div>

      <ControlBar variation="minimal" />
      <RoomAudioRenderer />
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
