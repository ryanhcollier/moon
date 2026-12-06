#!/usr/bin/env python3
"""
server.py
Ultra-lightweight multi-threaded HTTP server for DITHERMOON kiosk.
Uses Python built-in ThreadingHTTPServer for fast concurrent asset loading
and zero socket deadlocks on Raspberry Pi.
"""
import http.server
import os
import sys

PORT = 3001
DIST_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dist')

class QuietThreadingHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIST_DIR, **kwargs)

    def address_string(self):
        # Prevent 3-second reverse DNS socket lookup timeouts on Raspberry Pi
        return self.client_address[0]

    def log_message(self, format, *args):
        # Prevent log spam and I/O latency on SD card
        pass

def main():
    try:
        server = http.server.ThreadingHTTPServer(('0.0.0.0', PORT), QuietThreadingHandler)
        print(f"[LUNA-WEB] Multi-threaded server active on port {PORT} serving {DIST_DIR}", flush=True)
        server.serve_forever()
    except KeyboardInterrupt:
        sys.exit(0)

if __name__ == '__main__':
    main()
