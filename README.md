# LUNA — Realtime Minimalist 3D Moon Phase Display

A photorealistic, real-time 3D Moon phase display powered by **Three.js**, **NASA SVS CGI Moon Kit** normalized albedo maps, and **LOLA Laser Altimetry**, packaged in three ready-to-use formats:

| Folder | Platform | Description |
|---|---|---|
| [`desktop-wallpaper-mac/`](./desktop-wallpaper-mac/) | **macOS** | Native Swift/WebKit menu bar app (`LunaWallpaper.app`) that renders the live 3D Moon behind your desktop icons across all displays and Spaces. |
| [`raspberry-pi/`](./raspberry-pi/) | **Raspberry Pi** | Original vertical HD kiosk installation with GPIO physical push-button daemon, systemd services, and kiosk autostart. |
| [`chrome-extension/`](./chrome-extension/) | **Chrome** | Manifest V3 New Tab extension (ready to load unpacked or install via `luna-newtab-extension.zip`). |

## Highlights
- Real-time astronomical lunar phase illumination, libration tilt, and next moonrise/moonset times.
- Automatic Day / Sunset / Night sky atmosphere transitions with solid banding-free backgrounds.
- Optional minimalist information overlay (time, date, year, phase %, next rise/set).
