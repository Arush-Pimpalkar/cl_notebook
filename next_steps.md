# Next steps — hosting & testing on Mac

Everything is implemented and verified locally (auth flow, PWA assets, production
build, and the handwritten-note backend with a real fact-check). What's left needs
your machine and accounts. Two tracks:

- **A. Host it** — deploy the backend so it's reachable from your iPad/Mac and installable as a PWA.
- **B. Test the iPad features on your Mac** — how far you can get without a physical iPad.

Do **A first** — the native iPad app loads the *hosted* URL, so the backend has to exist before the app is useful.

---

## A. Host the backend (Fly.io, ~$0–5/mo)

The app deploys as-is in a container with a persistent volume — `node:sqlite` DB and
uploaded PDFs live on the volume at `/data`, so nothing is rewritten. Scales to zero
when idle.

### A0. One-time prerequisites
- Install the Fly CLI: `brew install flyctl`
- Sign in / create an account: `fly auth login` (or `fly auth signup`)

### A1. Pick an app name
`app = "cl-notebook"` in [fly.toml](fly.toml) must be **globally unique**. Edit it to
something like `clnb-<yourname>`, and set `primary_region` to one near you (`sjc`, `iad`,
`lhr`, …). See `fly platform regions` for the list.

### A2. Create the app + volume
```bash
fly launch --no-deploy            # registers the app from fly.toml; don't let it overwrite the file
fly volumes create clnb_data --size 1 --region <same region as primary_region>
```
> The volume name (`clnb_data`) and mount (`/data`) already match `[[mounts]]` in fly.toml.

### A3. Set the secrets (server-side only — never in the repo)
```bash
fly secrets set \
  ANTHROPIC_API_KEY=sk-ant-...          # your Anthropic key
  APP_PASSWORD='choose-a-strong-password'  # the single login password
  COOKIE_SECRET=$(openssl rand -hex 32)    # signs the auth cookie
```
- `ANTHROPIC_API_KEY` — the only place the key exists; it never reaches the client.
- `APP_PASSWORD` — **required in production.** Without it the app fails closed (503),
  because a public URL with no gate lets anyone spend your API credits.
- `COOKIE_SECRET` — any 32-byte random hex; rotating it logs everyone out.

### A4. Deploy
```bash
fly deploy
```
Result: `https://<your-app>.fly.dev`. Open it → you'll hit `/login` → enter `APP_PASSWORD` → you're in.

### A5. Verify persistence
Create a document/note, then `fly apps restart <your-app>` (or just let it scale to zero
and reopen). Your data should still be there — that proves the volume is working.

### A6. Install as a PWA
- **iPad/iPhone (Safari):** open the URL → Share → **Add to Home Screen**. Launches
  standalone (no browser chrome) with the terracotta icon.
- **Mac (Safari):** File → **Add to Dock**. (Chrome/Edge: install icon in the address bar.)

### Redeploying later
Any code change: `fly deploy` again. Because the native app loads the hosted URL
(`server.url`), **web changes ship by redeploying the backend — no App Store round-trip.**

---

## B. Test the iPad features on your Mac

Ranked most-useful first. The only two things that *truly* need a physical iPad are
**real Apple Pencil input** and **confirming on-device recognition on iPadOS itself**
(the "networking off, still transcribes" proof). Everything else you can check on the Mac.

### B1. Compile the Swift plugin in Xcode — do this first
This is the one piece still unverified: the `recognizer.text(for: drawing)` call in
[native/ios/HandwritingPlugin.swift](native/ios/HandwritingPlugin.swift) (~line 121).
Compiling tells you immediately whether it matches the real `PKStrokeRecognizer` API — a
build error there is exactly what we want to catch. **No iPad needs to be plugged in to compile.**

Requirements & steps:
- **Xcode 27** (ships the iOS/macOS 27 SDK that `PKStrokeRecognizer` requires). As of now
  it's in **beta** (GA ~fall 2026), so you'll install the Xcode 27 beta. Your Mac is on
  macOS 26 — check the beta's minimum-macOS requirement before installing.
- Install Capacitor tooling and generate the iOS project (see [SETUP-ios.md](SETUP-ios.md) for the full walkthrough):
  ```bash
  npm i -D @capacitor/core @capacitor/cli @capacitor/ios
  npx cap add ios
  npx cap sync ios
  npx cap open ios
  ```
- In Xcode: drag `native/ios/HandwritingPlugin.swift` into the **App** target, set the
  deployment target to **iOS 27**, then **Build (⌘B)**.
- If `recognizer.text(for:)` doesn't compile, fix the method name against Apple's WWDC26
  sample *"Read between the strokes with PencilKit"* and update the Swift file.

### B2. Web app / PWA in Safari — works right now, no iPad
Everything web-side runs in a normal Mac browser against localhost:
```bash
npm run dev      # http://localhost:3000
```
Reader, select-to-ask, typed notes + fact-check, the two-pane layout, and the PWA
manifest/service-worker/icons all work.
**Gap:** the **Handwrite button is hidden** in a plain browser — [lib/handwriting.ts](lib/handwriting.ts)
only shows it when the native Capacitor plugin is present. So this path tests everything
*except* the handwriting entry point.

### B3. iOS Simulator — UI works, recognition doesn't
After B1, pick an iPad Simulator in Xcode and Run. You can draw on the canvas with the
trackpad/mouse (`.anyInput`). But:
- No real Pencil (no pressure / tilt / palm rejection).
- **On-device handwriting recognition generally doesn't run in the Simulator** (same
  reason Scribble doesn't). So this proves the UI and plumbing, **not** that recognition
  produces text.

### B4. "Designed for iPad" on your Apple-Silicon Mac — the one way to actually test recognition without an iPad
`PKStrokeRecognizer` is also a **macOS 27** API. If you're on the **macOS 27 beta with
Xcode 27**, run the iPad app natively on the Mac and draw with the trackpad — recognition
should genuinely run on-device. That validates the recognizer end-to-end, just with a
trackpad instead of a Pencil.

### B5. The full loop on a physical iPad (final validation)
When you have an iPadOS-27 iPad + Apple Pencil, follow [SETUP-ios.md](SETUP-ios.md):
open a doc → **Notes → Handwrite** → write → **Done**. Turn **networking off before Done**
to prove recognition is on-device (text + ink still appear), then re-enable so the
fact-check runs. Reload to confirm the note persists.

---

## Quick reference

| Task | Command / action | Needs |
|---|---|---|
| Deploy backend | `fly deploy` (after A1–A3) | Fly account |
| Set the login password | `fly secrets set APP_PASSWORD=...` | — |
| Install PWA | Safari → Add to Home Screen / Add to Dock | hosted URL |
| Compile the Pencil plugin | Xcode 27 → ⌘B | Xcode 27 beta |
| Test web features | `npm run dev` | — |
| Test recognition without iPad | Run "Designed for iPad" on Apple-Silicon Mac | macOS 27 + Xcode 27 |
| Full Pencil validation | SETUP-ios.md walkthrough | iPadOS-27 iPad + Pencil |

**Order that works:** A (deploy) → set `server.url` in [capacitor.config.json](capacitor.config.json)
to your `https://<app>.fly.dev` → B1 (compile) → B4/B5 (recognition).
