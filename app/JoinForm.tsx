"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

// Used on the home page (no room yet) and on a shared room link (room given).
export default function JoinForm({ room }: { room?: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [role, setRole] = useState("Client");
  const [code, setCode] = useState("");

  function go(roomId: string) {
    if (!name.trim()) return;
    const q = new URLSearchParams({ name: name.trim(), role });
    router.push(`/room/${roomId}?${q}`);
  }

  const newRoom = () => go(crypto.randomUUID().slice(0, 8));
  const joinCode = code.trim().toLowerCase();

  return (
    <form
      className="w-full max-w-md space-y-5 rounded-2xl bg-white p-8 shadow-lg text-lg"
      onSubmit={(e) => {
        e.preventDefault();
        if (room) go(room);
        else if ((e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "join") go(joinCode);
        else newRoom();
      }}
    >
      <label className="block">
        <span className="font-semibold">Your name</span>
        <input
          required
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="mt-2 w-full rounded-lg border-2 border-stone-300 p-3"
          placeholder="e.g. Ahmad"
        />
      </label>

      <fieldset>
        <legend className="font-semibold">I am the</legend>
        <div className="mt-2 grid grid-cols-2 gap-3">
          {["Client", "Maker"].map((r) => (
            <label
              key={r}
              className={`cursor-pointer rounded-lg border-2 p-3 text-center ${
                role === r ? "border-amber-700 bg-amber-50 font-semibold" : "border-stone-300"
              }`}
            >
              <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="sr-only" />
              {r === "Client" ? "Client (buyer)" : "Maker (factory)"}
            </label>
          ))}
        </div>
      </fieldset>

      {room ? (
        <button className="w-full rounded-lg bg-amber-700 p-4 font-semibold text-white hover:bg-amber-800">
          Join meeting
        </button>
      ) : (
        <>
          <button value="new" className="w-full rounded-lg bg-amber-700 p-4 font-semibold text-white hover:bg-amber-800">
            Start a new meeting
          </button>
          <div className="flex items-center gap-3 text-stone-500">
            <hr className="flex-1" /> or join one <hr className="flex-1" />
          </div>
          <div className="flex gap-2">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => {
                // Enter here should join, not hit the first ("new meeting") button
                if (e.key !== "Enter") return;
                e.preventDefault();
                e.currentTarget.form?.requestSubmit(e.currentTarget.nextElementSibling as HTMLButtonElement);
              }}
              className="min-w-0 flex-1 rounded-lg border-2 border-stone-300 p-3"
              placeholder="Meeting code"
              aria-label="Meeting code"
            />
            <button value="join" disabled={!joinCode} className="rounded-lg border-2 border-amber-700 px-5 font-semibold text-amber-800 disabled:opacity-40">
              Join
            </button>
          </div>
        </>
      )}
    </form>
  );
}
