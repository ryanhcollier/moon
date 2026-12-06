#!/bin/bash
# ==============================================================================
# LUNA // Raspberry Pi WiFi Setup Script
# Network: YOUR_WIFI_SSID
# Timezone: America/New_York
# ==============================================================================

set -e

SSID="YOUR_WIFI_SSID"
PSK="YOUR_WIFI_PASSWORD"
COUNTRY="US"
TIMEZONE="America/New_York"

echo "=========================================================="
echo " [LUNA] Establishing Raspberry Pi WiFi & System Setup"
echo " Network:  ${SSID}"
echo " Timezone: ${TIMEZONE}"
echo "=========================================================="

# Check for root privileges
if [ "$EUID" -ne 0 ]; then
  echo "[-] Requesting sudo privileges..."
  exec sudo bash "$0" "$@"
fi

# 1. Unblock radio/wifi
echo "[1/6] Unblocking RF devices..."
if command -v rfkill >/dev/null 2>&1; then
  rfkill unblock wifi 2>/dev/null || true
  rfkill unblock all 2>/dev/null || true
fi

# 2. Set WiFi regulatory domain (US)
echo "[2/6] Setting WiFi regulatory domain to ${COUNTRY}..."
if command -v raspi-config >/dev/null 2>&1; then
  raspi-config nonint do_wifi_country "${COUNTRY}" 2>/dev/null || true
fi
if command -v iw >/dev/null 2>&1; then
  iw reg set "${COUNTRY}" 2>/dev/null || true
fi

# 3. Configure WiFi Connection (NetworkManager or wpa_supplicant)
echo "[3/6] Configuring WiFi connection for '${SSID}'..."

CONFIGURED=0

# A. Modern Raspberry Pi OS (Bookworm / NetworkManager)
if command -v nmcli >/dev/null 2>&1 && systemctl is-active --quiet NetworkManager 2>/dev/null; then
  echo "[+] Detected NetworkManager (nmcli)..."
  # Delete any existing profile with same SSID to ensure clean config
  nmcli connection delete "${SSID}" 2>/dev/null || true
  
  # Connect or add profile
  if nmcli device wifi connect "${SSID}" password "${PSK}"; then
    echo "[+] Successfully connected via NetworkManager!"
    CONFIGURED=1
  else
    echo "[!] Immediate connect failed, creating auto-connect profile..."
    nmcli connection add \
      type wifi \
      con-name "${SSID}" \
      ifname wlan0 \
      ssid "${SSID}" \
      wifi-sec.key-mgmt wpa-psk \
      wifi-sec.psk "${PSK}" \
      connection.autoconnect yes \
      connection.autoconnect-priority 100 || true
    nmcli connection up "${SSID}" || true
    CONFIGURED=1
  fi
fi

# B. Classic Raspberry Pi OS (Bullseye / Buster / wpa_supplicant)
WPA_CONF="/etc/wpa_supplicant/wpa_supplicant.conf"
if [ $CONFIGURED -eq 0 ] || [ -f "$WPA_CONF" ]; then
  echo "[+] Writing wpa_supplicant configuration to ${WPA_CONF}..."
  mkdir -p /etc/wpa_supplicant
  
  # Backup existing config if present
  if [ -f "$WPA_CONF" ] && [ ! -f "${WPA_CONF}.bak" ]; then
    cp "$WPA_CONF" "${WPA_CONF}.bak"
  fi

  cat <<EOF > "$WPA_CONF"
ctrl_interface=DIR=/var/run/wpa_supplicant GROUP=netdev
update_config=1
country=${COUNTRY}

network={
    ssid="${SSID}"
    psk="${PSK}"
    key_mgmt=WPA-PSK
    priority=100
}
EOF
  chmod 600 "$WPA_CONF"

  # Reconfigure wlan0 if interface exists
  if command -v wpa_cli >/dev/null 2>&1; then
    wpa_cli -i wlan0 reconfigure 2>/dev/null || true
  fi
  if command -v ifquery >/dev/null 2>&1 && ifquery wlan0 >/dev/null 2>&1; then
    ifdown wlan0 2>/dev/null || true
    ifup wlan0 2>/dev/null || true
  fi
fi

# 4. Set System Timezone to America/New_York
echo "[4/6] Setting system timezone to ${TIMEZONE}..."
if command -v timedatectl >/dev/null 2>&1; then
  timedatectl set-timezone "${TIMEZONE}" 2>/dev/null || true
elif [ -f "/usr/share/zoneinfo/${TIMEZONE}" ]; then
  ln -sf "/usr/share/zoneinfo/${TIMEZONE}" /etc/localtime
  echo "${TIMEZONE}" > /etc/timezone
fi

# 5. Enable & synchronize NTP time
echo "[5/6] Synchronizing system clock via NTP..."
if command -v timedatectl >/dev/null 2>&1; then
  timedatectl set-ntp true 2>/dev/null || true
fi
systemctl restart systemd-timesyncd 2>/dev/null || true

# 6. Verify connection status
echo "[6/6] Verifying connection..."
sleep 3

IP_ADDR=$(ip -4 addr show wlan0 2>/dev/null | grep -oP '(?<=inet\s)\d+(\.\d+){3}' || hostname -I 2>/dev/null | awk '{print $1}')

echo ""
echo "=========================================================="
if [ -n "$IP_ADDR" ]; then
  echo " [SUCCESS] Raspberry Pi WiFi Connected!"
  echo " IP Address: ${IP_ADDR}"
  echo " Time:       $(date)"
else
  echo " [INFO] Credentials configured. Waiting for IP assignment..."
  echo " If connection takes a moment, check with: ip addr show wlan0"
  echo " Current Time: $(date)"
fi
echo "=========================================================="
