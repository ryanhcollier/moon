#!/usr/bin/env python3
"""
DITHERMOON // Lightweight WebKit Kiosk
Ultra-lightweight replacement for Chromium on Raspberry Pi (uses ~45 MB RAM vs 300+ MB).
Leverages native WebKit2GTK with hardware accelerated WebGL and GLES compositing.
"""

import sys
import os
import signal

os.environ["NO_AT_BRIDGE"] = "1"

try:
    import gi
    gi.require_version('Gtk', '3.0')
    # Try WebKit2 4.1 (Debian Bookworm) first, then 4.0 (Debian Bullseye)
    try:
        gi.require_version('WebKit2', '4.1')
    except (ValueError, AttributeError):
        gi.require_version('WebKit2', '4.0')

    from gi.repository import Gtk, WebKit2, Gdk, GLib
except ImportError as e:
    print(f"[DITHERMOON] Error: WebKit2GTK / Gtk3 libraries not found ({e}).", file=sys.stderr)
    print("[DITHERMOON] Run: sudo apt-get install python3-gi gir1.2-webkit2-4.1 (or 4.0)", file=sys.stderr)
    sys.exit(1)

def main():
    target_url = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3001'

    # Graceful exit on SIGINT / SIGTERM
    signal.signal(signal.SIGINT, lambda s, f: Gtk.main_quit())
    signal.signal(signal.SIGTERM, lambda s, f: Gtk.main_quit())

    # Create top-level fullscreen frameless window
    window = Gtk.Window(type=Gtk.WindowType.TOPLEVEL)
    window.set_title("DITHERMOON")
    window.set_decorated(False)

    # Detect screen resolution (1080x1920 portrait or native)
    display = Gdk.Display.get_default()
    width, height = 1080, 1920
    if display:
        monitor = display.get_primary_monitor() or (display.get_monitor(0) if display.get_n_monitors() > 0 else None)
        if monitor:
            geom = monitor.get_geometry()
            width, height = geom.width, geom.height

    window.set_default_size(width, height)
    window.set_size_request(width, height)

    # Hide cursor
    if display:
        blank_cursor = Gdk.Cursor.new_for_display(display, Gdk.CursorType.BLANK_CURSOR)
        window.connect("realize", lambda win: win.get_window().set_cursor(blank_cursor))

    # Configure WebKit Settings
    settings = WebKit2.Settings()
    settings.set_enable_webgl(True)
    settings.set_enable_smooth_scrolling(False)
    settings.set_enable_page_cache(False)
    settings.set_enable_developer_extras(True)
    if hasattr(settings, 'set_enable_write_console_messages_to_stdout'):
        settings.set_enable_write_console_messages_to_stdout(True)
    try:
        settings.set_hardware_acceleration_policy(WebKit2.HardwareAccelerationPolicy.ALWAYS)
    except Exception:
        pass

    # Web View
    web_view = WebKit2.WebView.new_with_settings(settings)
    web_view.set_hexpand(True)
    web_view.set_vexpand(True)
    
    # Solid dark background while loading to prevent white flash
    rgba = Gdk.RGBA()
    rgba.parse("#181818")
    web_view.set_background_color(rgba)

    # WebProcess failure recovery (automatic reload if memory spike occurs)
    def on_web_process_terminated(view, reason):
        print(f"[DITHERMOON] WebProcess terminated ({reason}), reloading kiosk...", file=sys.stderr)
        GLib.timeout_add(1000, lambda: view.load_uri(target_url) and False)
        return True

    web_view.connect("web-process-terminated", on_web_process_terminated)

    # Key press handling (Escape to quit, others pass through to web app)
    def on_key_press(widget, event):
        if event.keyval == Gdk.KEY_Escape:
            Gtk.main_quit()
            return True
        return False

    window.connect("key-press-event", on_key_press)
    window.connect("destroy", Gtk.main_quit)

    # IPC Trigger handling for seamless testing and headless control
    def check_ipc():
        if os.path.exists('/tmp/toggle_info'):
            try:
                os.remove('/tmp/toggle_info')
            except OSError:
                pass
            print("[DITHERMOON] Triggering toggleInfo()...", flush=True)
            web_view.run_javascript('window.lunaUI && window.lunaUI.toggleInfo()', None, None)

        if os.path.exists('/tmp/reload_kiosk'):
            try:
                os.remove('/tmp/reload_kiosk')
            except OSError:
                pass
            print("[DITHERMOON] Reloading kiosk view...", flush=True)
            web_view.reload()

        return True

    GLib.timeout_add(250, check_ipc)

    window.add(web_view)
    window.show_all()

    # Enforce fullscreen and maximize
    window.maximize()
    window.fullscreen()

    # Focus web view for immediate keyboard input (Space, B, T, P, R shortcuts)
    web_view.grab_focus()

    # Load target URL
    print(f"[DITHERMOON] Launching WebKit Kiosk at: {target_url} ({width}x{height})")
    web_view.load_uri(target_url)

    Gtk.main()

if __name__ == '__main__':
    main()
