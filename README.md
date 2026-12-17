# Quickwright

**Rig it. Key it. Bring it to life.**

Quickwright is a free, open-source 2D animation studio built around rigging. Import a picture for every body part, place pivots and joints by hand, build parent-child hierarchies and two-bone IK, then animate with keyframes, audio, parallax backgrounds and camera moves — all in one project file.

Created by **Milo (WGSGSBit)** · [@wgsgmilo-bit](https://github.com/wgsgmilo-bit) · MIT licensed.

![Quickwright studio](docs/shots/desktop-studio.png)

## Download

Get the latest version from the [Releases page](https://github.com/wgsgmilo-bit/quickwright/releases/latest).

| Platform | Downloads |
| --- | --- |
| **Windows** | [Installer (.exe)](https://github.com/wgsgmilo-bit/quickwright/releases/download/v1.2.0/Quickwright_1.2.0_x64-setup.exe) · [MSI (.msi)](https://github.com/wgsgmilo-bit/quickwright/releases/download/v1.2.0/Quickwright_1.2.0_x64_en-US.msi) |
| **Linux** | [AppImage](https://github.com/wgsgmilo-bit/quickwright/releases/download/v1.2.0/Quickwright_1.2.0_amd64.AppImage) · [Debian (.deb)](https://github.com/wgsgmilo-bit/quickwright/releases/download/v1.2.0/Quickwright_1.2.0_amd64.deb) |
| **Android** | [APK — arm64](https://github.com/wgsgmilo-bit/quickwright/releases/download/v1.2.0/Quickwright-1.2.0-arm64-v8a.apk) (most phones) · [APK — armv7](https://github.com/wgsgmilo-bit/quickwright/releases/download/v1.2.0/Quickwright-1.2.0-armeabi-v7a.apk) (older 32-bit phones) |

On Windows and Linux, download the file for your system and open it. On Android, allow installation from this source when your device asks. Quickwright needs Android 7.0 or newer. Use the arm64 APK unless your phone is an older 32-bit model. Installing 1.2.0 over 1.1.0 keeps your saved projects on the device.

Want to build from source? See [Quick start](#quick-start-web), [Desktop builds](#desktop-builds-windows--linux) and [Android build](#android-build).

## What's new in 1.2.0

- **South Park body type.** The No Arms body type is gone. The South Park body type makes a big-head cut-out rig with simple arms and legs. Old projects that used No Arms open as South Park.
- **Body type changes keep your rig.** Switching body type no longer resets pivots, part positions, artwork sizes or face placement. Existing parts stay where they are. New parts are added only for roles that are missing.
- **Face shapes show up right away.** Adding an eyes, brows or mouth image makes it the active shape on stage. In Animate, it also adds a face key at the playhead. Brows, eyes and mouth now sit on separate rows instead of on top of each other.
- **Place the face.** Drag the pink face handle in the Rig tab to move the face as a group. Character settings has X/Y positions for each shape, plus face scale.
- **Move the whole rig.** Tap **Move rig** in the stage toolbar, then drag the stage to move the whole character. Character settings also has Origin X/Y and Scale. The Character settings button in the Part panel opens it from any selected part.
- **No tutorial or demo assets.** Removed the leftover tutorial image and the demo animation GIF. New projects start blank.

## Why Quickwright?

Most 2D animation tools are either frame-by-frame only or locked behind a subscription. Quickwright is rig-first: you build a reusable skeleton once, swap artwork and bodies, and animate with a timeline that feels like a small studio DAW. It runs on Windows, Linux and Android from one TypeScript + Tauri codebase.

- **Free and open source** — MIT, no accounts, no uploads, no telemetry.
- **Rig-first workflow** — pivots, parenting, rotation limits, two-bone IK and a rig library.
- **Three body types** — Regular, South Park and Object Show, plus custom extra parts.
- **Real audio workflow** — import, record, mix, detect beats and snap keys to the grid.
- **One project file** — `.qwr` bundles artwork, audio, rigs, keys and backgrounds.
- **Exports that work offline** — PNG sequence, GIF, WebM and MP4 with audio.

## Features

### Characters and rigging

- **Regular**, **South Park** and **Object Show** body types, each with a ready-made rig scaffold.
- **Change body type** at any time from Character settings; existing parts keep their artwork, position, pivots and keyframes.
- **Import a picture for every part** from the layer row, the Assets panel or Edit → Artwork. Pictures fit the part slot automatically, with an **Artwork size** slider and **Fit** reset.
- **Draw arm and leg pictures by hand** with the brush pad in Edit → Artwork.
- Custom **extra parts** (tails, hats, props, ears…) parented anywhere in the hierarchy.
- **Face sets** for eyes, brows and mouths, keyed as discrete steps. Each slot has its own position, and a draggable pink face handle moves the whole face in the Rig tab.
- **Multiple named bodies per character**, with body-swap keys on the timeline.
- **Rig library** to save a body and reuse it in another project.
- **Pivots and bone tips** edited directly on the stage.
- **Parent-child hierarchies** with per-part rotation limits.
- **Two-bone IK** chains with bend direction and draggable targets.
- **Rig-only** and **split artwork/rig** views, plus a rest-pose mode for precise rig edits.

![Rig view](docs/shots/rig-tab.png)

![Split rig view](docs/shots/rig-split.png)

### Animation

- Multi-track timeline with part, face, body-swap, IK, camera and audio lanes.
- Keyframes with easing curves, step/hold keys, copy/paste, duplicate and delete.
- Undo/redo for every edit, including stage drags and rig changes.
- Markers, beat snapping, timeline zoom and fit-to-length.
- Aspect presets: 16:9, 9:16, 1:1, 4:5 and custom sizes.
- Camera pan/zoom keys with parallax background layers.
- New projects start blank. Autosave keeps progress across app restarts and flushes when the app goes to the background.
- Built-in keyboard shortcuts.

### Audio studio

- Import WAV/MP3/OGG/M4A or record a voice line with the microphone.
- Audio lanes with waveforms, trim, fades, volume, mute and solo.
- Live FL-style spectrum analyser and level meter while the mix plays.
- Beat detection from a clip, manual BPM grid, and magnetic snapping for keys, clips and the playhead.

![Audio studio](docs/shots/audio.png)

![Live mixer](docs/shots/audio-mixer.png)

### Backgrounds

- Layered parallax backgrounds with per-layer depth, opacity and fit mode.
- Import your own artwork, replace images, duplicate layers and reorder them.
- Camera keys move each layer at its own parallax depth.
- Artboard fill colour and transparent export options.

![Backgrounds](docs/shots/backgrounds.png)

### Export

- **PNG sequence** in a ZIP with a JSON manifest.
- **Animated GIF** with optional transparency.
- **WebM** (VP9/VP8 + Opus) and **MP4** (H.264 + AAC where the WebView supports it).
- Resolution presets, custom size, FPS, start/end range and audio mix.
- Everything runs on your device — no uploads, no servers.

![Export dialog](docs/shots/export-dialog.png)

### Interface

- Dark neon glass UI with dockable desktop panels.
- Touch-first mobile layout: bottom sheets, large targets, pinch zoom, two-finger pan and a collapsible timeline.
- Splash screen, About dialog and keyboard shortcuts.

![Mobile layout](docs/shots/mobile-animate.png)

![Mobile bottom sheet](docs/shots/mobile-sheet.png)

## Quick start (web)

Requirements: **Node.js 22+**.

```bash
npm install
npm run dev
```

Open <http://localhost:3002>. The web build is fully usable for editing and export; native save/open dialogs are used automatically inside Tauri.

```bash
npm run typecheck   # TypeScript
npm test            # engine tests
npm run build       # production web bundle in dist/
```

## Desktop builds (Windows / Linux)

Requirements:

- **Rust stable** and Cargo.
- **Windows:** Visual Studio Build Tools with the C++ workload and WebView2 (preinstalled on Windows 10/11).
- **Linux:** `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev`, `patchelf` and a C toolchain.
- **Node.js 22+**.

```bash
npm install
npm run desktop:dev      # hot-reload desktop window
npm run desktop:build    # release bundles
```

Bundles are written to `src-tauri/target/release/bundle/`:

- Windows: `.exe` (NSIS installer) and `.msi`.
- Linux: `.AppImage` and `.deb`.

## Android build

Requirements: **Android Studio** (SDK + NDK 28), **Java 17**, Rust with the Android targets, and Node.js 22+.

```bash
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
npm install
npm run android:init     # tauri android init + microphone permission patch
npm run android:build    # builds an APK
```

The APK is written under `src-tauri/gen/android/app/build/outputs/apk/`. The `scripts/patch-android.mjs` step adds `RECORD_AUDIO` and `MODIFY_AUDIO_SETTINGS` to the generated manifest so voice recording works, and adds a release signing config that reads `src-tauri/gen/android/keystore.properties` (`keyAlias`, `password`, `storeFile`). The CI workflow decodes its keystore from repository secrets and publishes signed release APKs for `arm64-v8a` and `armeabi-v7a`. It builds the 64-bit library with 16 KB ELF alignment and checks the alignment of every APK, because Android 15+ phones with 16 KB memory pages (such as the Galaxy S25) refuse to install libraries that use 4 KB alignment. For a local signed release build, create that `keystore.properties` file and run `npx tauri android build --apk --split-per-abi` (release mode is the default).

## Releases and CI

- `.github/workflows/ci.yml` runs the TypeScript build, engine tests and a `cargo check` of the Tauri crate on every push and pull request.
- `.github/workflows/release.yml` runs on tags like `v1.2.0` and builds:
  - Windows `.exe` + `.msi`
  - Linux `.AppImage` + `.deb`
  - Android `.apk` (signed release builds for arm64-v8a and armeabi-v7a)
- All files are attached to the GitHub Release for that tag.

```bash
git tag v1.2.0
git push origin v1.2.0
```

## Project file (`.qwr`)

A `.qwr` file is a single JSON document containing the project settings, characters, rigs, tracks, keyframes, markers, backgrounds and embedded image/audio data URLs. It is human-readable, versioned and easy to back up. Autosave keeps a copy in IndexedDB, and the rig library stores reusable bodies separately.

## Tech stack

- **Tauri 2** for Windows, Linux and Android shells.
- **React 19 + TypeScript + Vite** for the UI.
- **PixiJS 8** (WebGL) for the stage.
- **Web Audio API** for playback, recording, mixing and analysis.
- **WebCodecs + mp4-muxer/webm-muxer** for offline video, with a MediaRecorder fallback.
- **gifenc** and **fflate** for GIF and ZIP export.

> PixiJS is pinned to 8.6.6 for WebView compatibility. `src/lib/glCompat.ts` hides the `WEBGL_provoking_vertex` extension on drivers where it breaks shader validation.

## Roadmap

**Draw — coming soon.** Frame-by-frame cels on top of rigs: pressure-sensitive inking, smoothing, eraser, shape helpers, onion skin and a rig + draw hybrid. For now, arm and leg pictures can be drawn by hand in Edit → Artwork.

**2.5D — coming soon.** Depth layers, perspective camera paths, dolly/truck/crane moves, depth of field, motion blur and 2D light/shadow.

Both tabs are visible in the app with a roadmap preview. Rigging, animation, audio, backgrounds and export are fully usable today.

## Contributing

Contributions are welcome.

1. Fork the repository and create a branch.
2. Run `npm ci`, then `npm run typecheck && npm test && npm run build`.
3. Keep the MIT license and the creator credit intact.
4. Do not add Adobe assets, names, icons or branding. Import only artwork and audio you own or have permission to use.
5. Open a pull request with a short description and screenshots for UI changes.

Bug reports and feature requests are welcome in GitHub Issues. Please include the platform, app version and steps to reproduce.

## Credits

**Created by Milo (WGSGSBit)** · [github.com/wgsgmilo-bit](https://github.com/wgsgmilo-bit)

Quickwright is an independent project and is not affiliated with, endorsed by, or connected to Adobe. No Adobe assets, names, icons or branding are used anywhere in this app. “Animate”, “Flash” and other trademarks belong to their respective owners.

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 Milo (WGSGSBit).
