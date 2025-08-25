## GestureMusic

Web-based music app powered by hand tracking + Tone.js.

Features
- Webcam video with MediaPipe Hands overlay
- Finger counting maps 1–5 to I–V triads in C major
- Playback modes: play once, sustain, arpeggiate
- Mouse-draggable synth knobs (ADSR, filter cutoff, resonance)
- Ready for GitHub Pages deployment (workflow included)

Quick start
1. Install deps
```
npm install
```
2. Run dev server
```
npm run dev
```
3. Open the app, click Start Camera and allow access. Click the mode dropdown to switch playback modes.

Build
```
npm run build
```

Deploy to GitHub Pages
- Push to `main` or `master`. The included GitHub Action builds and publishes `dist/` to the `gh-pages` branch.
- Ensure Pages is set to deploy from `gh-pages` in your repo settings.

Notes
- First audio playback requires a user gesture; starting the camera also resumes the audio context.
- Finger detection uses a simple heuristic based on fingertip vs MCP joint y positions which works best with an upright hand facing the camera.
