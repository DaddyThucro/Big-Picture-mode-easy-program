# Boot Videos

Pick the video that plays when **Steam Big Picture** starts. Controller friendly, made for the couch.

![Boot Videos](art/wide.png)

## Features

- **Library**: all your boot videos with live previews. Press **A** to make one play at startup.
- **Browse**: search thousands of fan-made boot videos from [steamdeckrepo.com](https://steamdeckrepo.com). Download and use one in a single press.
- **Fit to screen**: removes black bars and makes any video 16:9, so Steam doesn't squish it. It also converts mp4, mkv and gif files.
- **New in Downloads**: spots `.webm` files you just downloaded.
- **Steam default**: one press goes back to Steam's own startup video.
- **Auto-updates** from this repo's Releases.

## Install

1. Go to [**Releases**](../../releases/latest).
2. Download `Boot-Videos-Setup-x.y.z.exe` and run it.
3. Windows may say "unknown publisher". Click **More info → Run anyway**.

Your videos are kept in `Documents\Boot Videos\Library`, so they stay when you update or reinstall.

## Controls

| Controller | Keyboard | Does |
|---|---|---|
| A | Enter | Set as startup / download & use |
| X | F | Fit to screen / just download |
| Y | M | Preview sound on/off |
| LB / RB | Tab | Library / Browse |
| Menu | / | Search (Browse) |
| B | Esc | Quit |

## How it works

Steam plays `Steam\config\uioverrides\movies\bigpicture_startup.webm` when Big Picture opens. Boot Videos copies the video you pick to that file.

Steam always shows the video in a 16:9 box. On ultrawide screens Steam fills the sides with a blur. That's Steam's own design.

## Make a new release

1. Bump `"version"` in `package.json` (for example `1.0.1`).
2. Commit, then push a tag with the same number:
   ```
   git tag v1.0.1
   git push origin main --tags
   ```
3. GitHub Actions builds the installer and publishes the release. Installed copies update themselves.

## Build locally

```
npm install
npm start          # run
npm run dist       # build the installer into dist/
```

Boot videos on Browse come from steamdeckrepo.com and belong to their creators. This app isn't affiliated with Valve or steamdeckrepo.com.
