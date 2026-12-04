import { AccessToken } from "livekit-server-sdk";
import { NextRequest, NextResponse } from "next/server";

const ROLES = ["Client", "Maker"];

export async function GET(req: NextRequest) {
  const room = req.nextUrl.searchParams.get("room") ?? "";
  const name = (req.nextUrl.searchParams.get("name") ?? "").trim();
  const role = req.nextUrl.searchParams.get("role") ?? "";

  if (!/^[a-z0-9-]{3,40}$/.test(room) || !name || name.length > 40 || !ROLES.includes(role)) {
    return NextResponse.json({ error: "Bad room, name or role" }, { status: 400 });
  }

  const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
  if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
    return NextResponse.json(
      { error: "LiveKit keys missing. Copy .env.local.example to .env.local and fill it in." },
      { status: 500 },
    );
  }

  const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
    identity: `${name}-${crypto.randomUUID().slice(0, 6)}`,
    name: `${name} (${role})`,
    metadata: JSON.stringify({ role }),
  });
  // canPublishData lets us broadcast 3D edit commands over the same room later
  at.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });

  return NextResponse.json({ token: await at.toJwt(), url: LIVEKIT_URL });
}
