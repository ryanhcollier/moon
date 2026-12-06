#!/bin/bash
export NO_AT_BRIDGE=1
export GDK_BACKEND=wayland
export GDK_GL=gles
export WEBKIT_FORCE_COMPOSITING_MODE=1
export WAYLAND_DISPLAY="${WAYLAND_DISPLAY:-wayland-0}"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/1000}"
# DITHERMOON // Kiosk Autostart Script
# Tailored for Raspberry Pi 3 Model A+ & Vertical HD Monitor (1080x1920)
# Uses ultra-lightweight WebKit engine (~45 MB RAM) instead of Chromium (~300+ MB)

# Disable screen blanking & power management
xset s off 2>/dev/null
xset -dpms 2>/dev/null
xset s noblank 2>/dev/null

# Rotate display to Vertical Portrait if running under X11 or Wayland
ROTATION="${1:-${ROTATION:-0}}"
if [ "$ROTATION" = "90" ] || [ "$ROTATION" = "right" ]; then
  if command -v xrandr >/dev/null 2>&1; then
    xrandr --output HDMI-1 --rotate right 2>/dev/null || xrandr --output HDMI-A-1 --rotate right 2>/dev/null
  elif command -v wlr-randr >/dev/null 2>&1; then
    wlr-randr --output HDMI-A-1 --transform 90 2>/dev/null
  fi
elif [ "$ROTATION" = "270" ] || [ "$ROTATION" = "left" ]; then
  if command -v xrandr >/dev/null 2>&1; then
    xrandr --output HDMI-1 --rotate left 2>/dev/null || xrandr --output HDMI-A-1 --rotate left 2>/dev/null
  elif command -v wlr-randr >/dev/null 2>&1; then
    wlr-randr --output HDMI-A-1 --transform 270 2>/dev/null
  fi
fi

# Hide mouse cursor in kiosk mode
unclutter -idle 0.5 -root 2>/dev/null &

# Navigate to project directory
cd "$(dirname "$0")"

# Ensure Raspberry Pi system timezone is America/New_York
timedatectl set-timezone America/New_York 2>/dev/null || true

# Start physical button daemon if not already running on port 8088
BUTTON_PORT=8088
if ! nc -z localhost $BUTTON_PORT 2>/dev/null; then
  python3 button_daemon.py --pin 17 --port $BUTTON_PORT &
  sleep 1
fi

# Start web server serving dist/ if not already running on port 3001
PORT=3001
if ! nc -z localhost $PORT 2>/dev/null; then
  if [ -f "server.py" ] && command -v python3 >/dev/null 2>&1; then
    python3 server.py &
  elif [ -d "dist" ] && command -v python3 >/dev/null 2>&1; then
    python3 -m http.server $PORT --directory dist &
  else
    npm run preview -- --port $PORT &
  fi
  sleep 2
fi

TARGET_URL="http://localhost:$PORT"
if [ "$ROTATION" = "90" ] || [ "$ROTATION" = "270" ]; then
  TARGET_URL="http://localhost:$PORT?rotate=$ROTATION"
fi

# ==============================================================================
# Launch Lightweight Kiosk Engine (Prioritizes lightweight WebKit over Chromium)
# ==============================================================================

# 1. Native WebKit2GTK Python Kiosk (Lightest & fastest: ~45 MB RAM)
if python3 -c "import gi; gi.require_version('WebKit2', '4.1')" 2>/dev/null || \
   python3 -c "import gi; gi.require_version('WebKit2', '4.0')" 2>/dev/null; then
  echo "[DITHERMOON] Using lightweight WebKit2GTK Kiosk (~45 MB RAM)..."
  while true; do
    python3 webkit_kiosk.py "$TARGET_URL"
    echo "[DITHERMOON] WebKit Kiosk exited with code $?. Respawning in 1s..."
    sleep 1
  done
fi

# 2. Cog (WPE WebKit launcher: ~40 MB RAM)
if command -v cog >/dev/null 2>&1; then
  echo "[DITHERMOON] Using Cog WPE WebKit launcher..."
  exec cog --kiosk "$TARGET_URL"
fi

# 3. Epiphany (GNOME WebKit Browser: ~60 MB RAM)
if command -v epiphany-browser >/dev/null 2>&1; then
  echo "[DITHERMOON] Using Epiphany WebKit Browser..."
  exec epiphany-browser --application-mode "$TARGET_URL"
elif command -v epiphany >/dev/null 2>&1; then
  echo "[DITHERMOON] Using Epiphany WebKit Browser..."
  exec epiphany --application-mode "$TARGET_URL"
fi

# 4. Fallback to Chromium only if no lightweight WebKit engine is installed
echo "[DITHERMOON] Notice: Lightweight WebKit not installed, falling back to Chromium..."
BROWSER="chromium-browser"
if ! command -v chromium-browser >/dev/null 2>&1 && command -v chromium >/dev/null 2>&1; then
  BROWSER="chromium"
fi

exec $BROWSER \
  --kiosk \
  --noerrdialogs \
  --disable-infobars \
  --check-for-update-interval=31536000 \
  --disable-session-crashed-bubble \
  --disk-cache-dir=/tmp/chromium-cache \
  --ignore-gpu-blocklist \
  --enable-gpu-rasterization \
  --enable-zero-copy \
  --overscroll-history-navigation=0 \
  --disable-pinch \
  --autoplay-policy=no-user-gesture-required \
  --force-device-scale-factor=1.0 \
  "$TARGET_URL"
