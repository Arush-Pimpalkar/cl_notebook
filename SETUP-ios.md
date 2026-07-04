# Native iPad app (Apple Pencil handwriting)

The iPad app is a thin **Capacitor** shell that loads your hosted cl-notebook in a
WKWebView and adds one native capability: an Apple Pencil canvas with Apple's
**on-device** handwriting recognition (`PKStrokeRecognizer`). Recognition never
leaves the device; the recognized text (and ink image) is posted to
`/api/notes/handwritten` and fact-checked like any typed note.

The web app already contains everything else:
- `lib/handwriting.ts` — calls the native `Handwriting` plugin when present, hides the button otherwise.
- `native/ios/HandwritingPlugin.swift` — the PencilKit + `PKStrokeRecognizer` plugin.
- `capacitor.config.json` — Capacitor config (edit `server.url`).

## Prerequisites
- **macOS + Xcode 27** (iOS 27 SDK — `PKStrokeRecognizer` requires it).
- **An iPad on iPadOS 27** with an Apple Pencil.
- An Apple ID for signing (free personal team works; Apple Developer Program only if you want >7-day installs or TestFlight).
- CocoaPods (`sudo gem install cocoapods`) — Capacitor uses it.

## Steps

1. **Deploy the backend first** (see the deploy steps in `fly.toml`) and note the URL,
   e.g. `https://your-app.fly.dev`. Set it in `capacitor.config.json` → `server.url`.
   The app loads the live, password-gated site; you log in once inside the app.

2. **Add Capacitor + the iOS project** (tooling only; not needed by the web server):
   ```bash
   npm i -D @capacitor/core @capacitor/cli @capacitor/ios
   npx cap add ios
   npx cap sync ios
   ```

3. **Add the plugin to the Xcode target.** Open the project:
   ```bash
   npx cap open ios
   ```
   In Xcode, drag `native/ios/HandwritingPlugin.swift` into the **App** target
   (check "Copy items if needed" and the App target). Capacitor auto-registers it
   under the JS name `Handwriting` (what `lib/handwriting.ts` looks for).

4. **Set the deployment target to iOS 27** (App target → General → Minimum Deployments).
   No special entitlement is required — handwriting recognition is on-device.

5. **Verify the recognizer call.** `PKStrokeRecognizer` is brand-new; open
   `native/ios/HandwritingPlugin.swift` and confirm the one marked line
   (`recognizer.text(for: drawing)`) matches the final API from the WWDC session
   *"Read between the strokes with PencilKit"* — adjust the method name if Apple's
   sample differs. Everything else is stable PencilKit/UIKit.

6. **Sign & run.** Select your team (App target → Signing & Capabilities), plug in
   the iPad, choose it as the run destination, and Run.

7. **Try it.** In the app, log in → open a document → **Notes → Handwrite** → write
   with the Pencil → **Done**. The ink + on-device transcription appear as a note,
   and the fact-check runs against the document. Turn off networking before tapping
   Done to prove recognition is on-device (the fact-check needs the network afterward).

## Notes
- `server.url` means code changes ship by redeploying the backend — no App Store round-trip for web changes.
- Personal signing re-installs every 7 days; a paid Developer account removes that.
- In a plain browser/PWA (no native plugin), the Handwrite button is hidden; Scribble
  still lets you write into the note field on iPadOS.
