# LUNA // Realtime Minimalist Moon Phase Display
### Inspired by Artboard 1 & Artboard 2 // Built for Vertical HD Display & Raspberry Pi 3 A+

A minimalist, photorealistic 3D Moon Phase display powered by **Three.js**, **NASA SVS CGI Moon Kit** normalized albedo maps, and **LOLA Laser Altimetry**.

---

## 🌟 Interaction & Experience Design

- **Pure Celestial View by Default**:
  - By default, **no text or interface elements are shown**—only the photorealistic 3D Moon floating in its current astronomical phase with a subtle glass reflection sheen.
- **Physical Single-Click Button (Raspberry Pi GPIO)**:
  - The installation operates on a non-touch portrait display.
  - A momentary push-button connected to the Raspberry Pi toggles the information overlay on click.
  - Information displays cleanly for 8 seconds before softly fading out (or click again to hide immediately).
- **Exact Information Displayed**:
  - **Bottom Left**:
    - Line 1: `HH:MM:SS AM/PM` (e.g. `04:35:23 PM`)
    - Line 2: `[Day of week], [Month] [Date]` (e.g. `Friday, October 2`)
    - Line 3: `[Year]` (e.g. `2026`)
  - **Bottom Right**:
    - Line 1: `[Phase Name]: [Percentage]%` (e.g. `Waning Gibbous: 57%`)
    - Line 2: `Next Rise: [HH:MM AM/PM]` (e.g. `Next Rise: 10:35 PM`)
    - Line 3: `Next Set: [HH:MM AM/PM]` (e.g. `Next Set: 02:51 PM`)
- **Large-Scale Celestial Framing (Acer SB220Q & Vertical Displays)**:
  - The Moon geometry is tailored with radius `1.63125`, occupying ~76% of the 1080×1920 vertical viewport width with clean gallery margins and elegant bottom space for the information overlay.
- **Dynamic Day / Night Atmosphere (Artboard 1 & 2)**:
  - **Day Mode (Artboard 1)**: Atmospheric daylight sky gradient with soft scattering on the lunar surface.
  - **Night Mode (Artboard 2)**: Deep space obsidian black background with starry depth and high-contrast regolith.
  - Automatically updates based on Sun altitude at your location, or press `T` to toggle manually.

---

## 🔌 Hardware Setup: Physical Single-Click Button

Connect any standard momentary push-button switch directly to the Raspberry Pi 40-pin GPIO header:

```
Raspberry Pi 40-Pin Header
┌──────────────────────────────────────┐
│  3.3V   (1)  (2)  5V                 │
│  GPIO 2 (3)  (4)  5V                 │
│  GPIO 3 (5)  (6)  GND                │
│  GPIO 4 (7)  (8)  GPIO 14            │
│  [GND]  (9) (10)  GPIO 15            │ <--- Terminal B: Ground (Pin 9)
│ [GPIO17](11)(12)  GPIO 18            │ <--- Terminal A: GPIO 17 (Pin 11)
│  ...                                 │
└──────────────────────────────────────┘
                   │
              [PUSH BUTTON]
```

- **Terminal A**: Pin 11 (`GPIO 17`)
- **Terminal B**: Pin 9 (`GND`)
- **No external resistor needed**: Uses Raspberry Pi internal pull-up resistor.
- **Debounced**: 50ms hardware debounce filters mechanical contact bounce.

---

## 🚀 Raspberry Pi 3 Model A+ Setup

The Raspberry Pi 3 A+ has 512MB RAM and VideoCore IV 3D GPU. The application includes adaptive texture loading and runs at solid 60 FPS.

### 1. Configure GPU Memory Split & Orientation
Edit `/boot/firmware/config.txt` (or `/boot/config.txt`):
```ini
dtoverlay=vc4-kms-v3d
gpu_mem=128
display_hdmi_rotate=1   # 90-degree vertical orientation for 1080x1920 HD monitor
```

### 2. Physical Button Daemon
The Python daemon monitors GPIO 17 and broadcasts click events over WebSocket (`ws://0.0.0.0:8088`):
```bash
# Install dependency if needed
sudo apt install -y python3-websockets python3-gpiozero

# Test daemon directly
python3 button_daemon.py --pin 17 --port 8088

# Install systemd service for auto-boot
sudo cp services/luna-button.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now luna-button
```

### 3. Run Kiosk Autostart
`kiosk.sh` automatically launches `button_daemon.py` and Chromium in hardware-accelerated non-touch vertical kiosk mode:
```bash
chmod +x kiosk.sh
./kiosk.sh
```

### 4. Development & Testing Shortcuts
When testing on a desktop or development machine:
- <kbd>B</kbd>, <kbd>Space</kbd>, or <kbd>Enter</kbd>: Simulates a physical button press to toggle display information.
- <kbd>T</kbd>: Cycles Day / Sunset / Night sky atmosphere themes.
- <kbd>R</kbd>: Cycles display rotation (0° -> 90° -> 270°).

---

## 📶 Raspberry Pi WiFi Setup (YOUR_WIFI_SSID)

### Option A: Automated Script on Raspberry Pi
Run the automated configuration script:
```bash
sudo ./setup_wifi.sh
```
This script will:
- Set WiFi regulatory domain to `US`.
- Unblock WiFi radio with `rfkill`.
- Automatically configure NetworkManager (`nmcli`) or `wpa_supplicant` for SSID `YOUR_WIFI_SSID` with password `YOUR_WIFI_PASSWORD`.
- Set system timezone to `America/New_York` (New York City) and synchronize NTP clock.
- Print your Raspberry Pi's assigned IP address.

### Option B: Headless SD Card Setup
Before inserting the microSD card into the Raspberry Pi:
1. Copy `wpa_supplicant.conf` to the root of the SD card boot partition (`/Volumes/boot` or `/Volumes/bootfs`).
2. Eject the SD card and boot the Pi; it will automatically connect to `YOUR_WIFI_SSID` and configure itself on first boot.

