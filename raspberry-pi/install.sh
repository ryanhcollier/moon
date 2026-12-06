#!/bin/bash
# ==============================================================================
# LUNA // One-Step Raspberry Pi Setup & Installation Script
# Configures physical button daemon, autostart kiosk, and dependencies.
# ==============================================================================

set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CURRENT_USER="${SUDO_USER:-$USER}"

echo "=========================================================="
echo " [LUNA] Installing Moon Phase Kiosk on Raspberry Pi"
echo " Installation Directory: ${DIR}"
echo " Target User:            ${CURRENT_USER}"
echo " Timezone:               America/New_York"
echo "=========================================================="

# 1. Update package lists and install runtime dependencies
echo ""
echo "[1/6] Installing required system packages..."
sudo apt-get update || true
sudo apt-get install -y \
  python3-websockets \
  python3-gpiozero \
  chromium-browser \
  unclutter \
  netcat-openbsd \
  wireless-tools 2>/dev/null || sudo apt-get install -y python3-websockets python3-gpiozero chromium unclutter netcat-openbsd 2>/dev/null || true

# 2. Add user to gpio and video groups
echo ""
echo "[2/6] Configuring user permissions for GPIO and GPU..."
sudo usermod -a -G gpio,video "${CURRENT_USER}" 2>/dev/null || true

# 3. Set system timezone to America/New_York
echo ""
echo "[3/6] Setting system timezone to America/New_York..."
sudo timedatectl set-timezone America/New_York 2>/dev/null || true
sudo timedatectl set-ntp true 2>/dev/null || true

# 4. Make scripts executable
echo ""
echo "[4/6] Setting executable permissions..."
chmod +x "${DIR}/kiosk.sh"
chmod +x "${DIR}/setup_wifi.sh"
chmod +x "${DIR}/button_daemon.py"

# 5. Configure Physical Button systemd service
echo ""
echo "[5/6] Installing Luna Button GPIO Service..."
SERVICE_FILE="/etc/systemd/system/luna-button.service"
sudo bash -c "cat <<EOF > ${SERVICE_FILE}
[Unit]
Description=LUNA Physical Button Daemon (Raspberry Pi GPIO 17)
After=network.target

[Service]
Type=simple
User=${CURRENT_USER}
WorkingDirectory=${DIR}
ExecStart=/usr/bin/python3 ${DIR}/button_daemon.py --pin 17 --port 8088
Restart=always
RestartSec=3
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF"

sudo systemctl daemon-reload
sudo systemctl enable --now luna-button

# 6. Configure Desktop Autostart for Kiosk Mode
echo ""
echo "[6/6] Configuring GUI Kiosk Autostart..."
USER_HOME=$(eval echo "~${CURRENT_USER}")
AUTOSTART_DIR="${USER_HOME}/.config/autostart"
mkdir -p "${AUTOSTART_DIR}"
DESKTOP_ENTRY="${AUTOSTART_DIR}/luna-kiosk.desktop"

cat <<EOF > "${DESKTOP_ENTRY}"
[Desktop Entry]
Type=Application
Name=LUNA Moon Phase Kiosk
Comment=Full-screen real-time moon phase display
Exec=${DIR}/kiosk.sh
Terminal=false
Hidden=false
NoDisplay=false
X-GNOME-Autostart-enabled=true
EOF

chown -R "${CURRENT_USER}:${CURRENT_USER}" "${USER_HOME}/.config"

echo ""
echo "=========================================================="
echo " [SUCCESS] LUNA Installation Complete!"
echo "=========================================================="
echo " 1. Button Daemon: Active on port 8088 (GPIO 17 & GND)"
echo " 2. Autostart:     Configured in ~/.config/autostart/luna-kiosk.desktop"
echo " 3. Timezone:      Locked to America/New_York"
echo " 4. WiFi Setup:    Run 'sudo ./setup_wifi.sh' if not yet connected"
echo ""
echo " To test the display immediately, run:"
echo "   ./kiosk.sh"
echo ""
echo " To reboot into full kiosk mode, run:"
echo "   sudo reboot"
echo "=========================================================="
