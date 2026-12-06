# Luna Living Desktop Wallpaper (macOS)

Native Swift AppKit + WebKit menu bar app that renders the real-time 3D Moon at the macOS desktop wallpaper layer (`kCGDesktopWindowLevel + 1`), behind desktop icons and across all Spaces and connected displays.

## Quick Start
1. Unzip `LunaWallpaper.app.zip`.
2. Move `LunaWallpaper.app` to `/Applications` (optional) and open it.
3. Click the **moon & stars** icon in your macOS menu bar to:
   - **Peek Time & Phase (8s)** or **Always Show Info Overlay**
   - Switch **Sky Atmosphere** (`Auto`, `Day`, `Sunset`, `Night`)
   - Toggle **Full Moon Preview**
   - **Pause / Resume Animation** (also pauses automatically when displays sleep)
   - Toggle **Launch at Login**

## Build from Source
Requires Node.js and Xcode Command Line Tools (`swiftc`):
```bash
npm install
./build_mac_wallpaper.sh
open LunaWallpaper.app
```
