<p align="center">
  <img src="docs/banner.png" alt="Boot Videos" width="100%">
</p>

<p align="center">
  <a href="https://github.com/DaddyThucro/Big-Picture-mode-easy-program/releases/latest"><img src="https://img.shields.io/github/v/release/DaddyThucro/Big-Picture-mode-easy-program?label=latest&style=for-the-badge&color=5aa9ff" alt="Latest release"></a>
  <a href="https://github.com/DaddyThucro/Big-Picture-mode-easy-program/releases"><img src="https://img.shields.io/github/downloads/DaddyThucro/Big-Picture-mode-easy-program/total?style=for-the-badge&color=8b6dff" alt="Downloads"></a>
  <img src="https://img.shields.io/badge/Windows-10%20%7C%2011-0b0f17?style=for-the-badge&logo=windows" alt="Windows 10/11">
</p>

<p align="center">
  <b>Change the video that plays when Steam Big Picture starts, in a couple of clicks or with your controller.</b><br>
  No digging through Steam folders, no renaming files.
</p>

<p align="center">
  <a href="https://github.com/DaddyThucro/Big-Picture-mode-easy-program/releases/latest"><b>⬇ Download Boot Videos</b></a>
</p>

---

<p align="center">
  <img src="docs/library.png" alt="Your library" width="100%">
</p>

## ✨ What it does

| | |
|---|---|
| 🎬 **Library** | All your boot videos with live previews. Press **A** and it plays the next time Big Picture opens. |
| 🔎 **Browse** | Search thousands of fan-made boot videos from [steamdeckrepo.com](https://steamdeckrepo.com). Download and use one with a single press. |
| 🔀 **Shuffle** | A different video from your library every time Big Picture opens. |
| 📐 **Fit to screen** | Steam squishes videos that aren't 16:9. Pick *Fill screen*, *Show everything* or *Original*, with a live preview. Your original is always kept. |
| ✂️ **Trim** | Keep only the best part. Drag the start and end handles, and the preview loops your pick. |
| 🟢 **Add to Steam** | One click adds Boot Videos to your Steam library, with artwork. |
| 🎮 **Controller friendly** | Made for the couch. Works with Xbox and PlayStation controllers, and with keyboard and mouse. |
| 📥 **Import anything** | Add your own mp4, mkv, mov or gif files. They're converted for you. |
| 🔄 **Auto-updates** | New versions download by themselves. Click **Restart** when it says so. |

<p align="center">
  <img src="docs/browse.png" alt="Browse thousands of boot videos" width="100%">
</p>

---

## 📦 Install

1. **Download** the newest `Boot-Videos-Setup-x.y.z.exe` from [**Releases**](https://github.com/DaddyThucro/Big-Picture-mode-easy-program/releases/latest).
2. **Run it.** Windows may show *"Windows protected your PC"* because the app isn't signed. Click **More info**, then **Run anyway**.
3. Click **Install**. You get a desktop and a Start menu shortcut.
4. Open **Boot Videos**. That's it.

### 🎮 Add it to Steam (optional, recommended)

Click **Add to Steam** at the top of the app. Boot Videos closes Steam for a moment, adds itself to your library with artwork, and starts Steam again. Then you can open it from Big Picture with your controller.

---

## 🕹️ How to use

1. Pick a video in **Library**, or find one in **Browse**.
2. Press **A** (or click **Set as startup video**).
3. Close and reopen Big Picture to see it. 🎉

To go back to Steam's own video, pick **Steam default** at the start of your library.

### Shuffle

Pick the **Shuffle** card and press **A**. Each time Big Picture opens, you get a different video from your library. A tiny helper starts with Windows and picks the next one right after Big Picture starts. Picking a normal video turns shuffle off again.

### Edit: fit to screen and trim

<p align="center">
  <img src="docs/fit-picker.gif" alt="Picking a format with live preview" width="80%">
</p>

Steam always shows the startup video in a **16:9 box**. A Steam Deck video (16:10) or one with black bars won't fill it. Press **X** (Edit) on a video and pick:

- **Fill screen**: no black bars. It trims the edges a little.
- **Show everything**: the whole picture, with black bars where needed.
- **Original**: the video exactly as you got it.
- **Trim ✂**: keep only part of the video. Move the handles with the stick (switch handle with up/down or LB/RB), or drag them with the mouse.

The big preview shows each option live before you choose. Format and trim work together, and your original is always kept.

### Controls

| Controller | Keyboard | Does |
|:---:|:---:|---|
| **A** | Enter | Set as startup / download & use |
| **X** | F | Edit (fit / trim) / just download |
| **Y** | M | Preview sound on or off |
| **LB / RB** | Tab | Switch between Library and Browse |
| **Menu** | / | Search (in Browse) |
| **View** | F11 | Fullscreen |
| **B** | Esc | Quit |

---

## ❓ FAQ

<details>
<summary><b>I set a video but Big Picture still plays the old one</b></summary>

Close Steam completely (tray icon → **Exit**) and start it again. If you picked a video in Steam's own **Settings → Customization**, set that back to the default.
</details>

<details>
<summary><b>There's a blur on the left and right of my ultrawide screen</b></summary>

That's Steam's own design. It always plays startup videos in a 16:9 box and blurs the sides on wider screens. No video can change that.
</details>

<details>
<summary><b>Where are my videos stored?</b></summary>

In `Documents\Boot Videos\Library`. They stay when you update or reinstall the app. The video Steam plays is a copy in `Steam\config\uioverrides\movies\bigpicture_startup.webm`.
</details>

<details>
<summary><b>How do updates work?</b></summary>

The app checks for a new version when it starts and every hour. It downloads updates in the background and shows a green **Restart** button when one is ready. You can also click the version number at the top left to check by hand.
</details>

<details>
<summary><b>How do I uninstall?</b></summary>

Use **Settings → Apps → Boot Videos → Uninstall** in Windows. Your library in Documents is left alone.
</details>

---

## 🛠️ For developers

```bash
npm install
npm start        # run the app
npm run dist     # build the installer into dist/
```

**Releasing:** bump `"version"` in `package.json` and push to `main`. GitHub Actions builds the installer and publishes release `vX.Y.Z`, and installed copies update themselves. You can also run it by hand under **Actions → Build & release → Run workflow**.

Built with Electron, ffmpeg (for Fit to screen and converting) and electron-updater.

---

<sub>Videos in Browse come from <a href="https://steamdeckrepo.com">steamdeckrepo.com</a> and belong to their creators. Screenshots use demo videos. Boot Videos isn't affiliated with Valve or steamdeckrepo.com.</sub>
