# Design Room

Design furniture together, live, in 3D.

Muar's furniture makers sell to buyers all over the world, and agreeing on a design usually takes weeks of emails, photos and samples. Design Room puts the buyer (Client) and the factory (Maker) in one call around a shared 3D model that both can see change as they talk.

Live: https://atoxhackathon2026.vercel.app

## What it does

- **Meet live.** Video call with screen sharing; share a link to invite the other side. Also runs inside Zoom as a Zoom App (`/zoom`).
- **See it in 3D.** Upload a `.glb`/`.obj` model, or turn up to four photos of a piece into a 3D model (Hi3D image-to-3D).
- **Say the change.** "Make it walnut and a bit taller." Gemini turns plain speech or text into edits (colour, size, rotation) that update the model for everyone.
- **Show the change.** Webcam hand gestures: pinch and move to stretch or turn, two-hand pinch to resize, point and draw to bend.
- **Take turns.** Only whoever holds the "pen" can edit, so the two sides never fight over the model.
- **Keep a record.** Design history shows every change and who made it; undo anytime.
- **Agree and build.** Export the final model (GLB, OBJ, or STL for 3D printing) and a one-page summary for the factory.

## How it's built

- Next.js 16 + Tailwind 4
- LiveKit for video, plus its data channel to sync edits, the pen and the model file between everyone in the room
- three.js for the 3D viewer and exports
- Gemini (structured output) to turn requests into edit operations, checked and clamped by `lib/commands.ts`
- Hi3D API for photo to 3D
- MediaPipe hand tracking (loaded from CDN) for gestures
- Zoom Apps SDK for the in-Zoom version

Edits are stored as a list of small operations and replayed on the original model, which makes sync, undo and history simple.

## Run it locally

```bash
npm install
cp .env.local.example .env.local   # then fill in the keys
npm run dev
npm run check                      # self-checks for edit and gesture maths
```

Keys needed: LiveKit (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`), `GEMINI_API_KEY`, and optionally Hi3D (`HI3D_ACCESS_KEY`, `HI3D_SECRET_KEY`).
