#!/usr/bin/env python3
"""
button_daemon.py
LUNA Physical Single-Click Button Daemon for Raspberry Pi 3 Model A+

Reads physical button clicks from a push-button switch connected to
Raspberry Pi GPIO 17 (Physical Pin 11) and Ground (Physical Pin 9),
debounces the mechanical contacts, and broadcasts {"action": "click"}
events over WebSocket (ws://0.0.0.0:8088) to the LUNA kiosk display.

Hardware Wiring (Raspberry Pi 40-pin GPIO Header):
  - Button Terminal 1 -> GPIO 17 (Physical Pin 11)
  - Button Terminal 2 -> Ground  (Physical Pin 9 or Pin 6)
  * Uses internal pull-up resistor (no external resistor needed).
  * 50ms hardware debounce time filters out mechanical switch bounce.

Usage:
  python3 button_daemon.py [--pin 17] [--port 8088] [--simulate]
"""

import sys
import os
import time
import json
import asyncio
import argparse
import signal
import logging

try:
    import websockets
except ImportError:
    print("[ERROR] 'websockets' library is required. Install via: pip install websockets or sudo apt install python3-websockets", file=sys.stderr)
    sys.exit(1)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S"
)
logger = logging.getLogger("luna_button")

CLIENTS = set()
EVENT_QUEUE = asyncio.Queue()

# Hardware detection
HAS_GPIO = False
try:
    from gpiozero import Button
    HAS_GPIO = True
except (ImportError, Exception) as e:
    logger.info(f"gpiozero not available ({e}). Running in simulation mode.")


async def register_client(websocket):
    """Registers connected browser client and keeps connection alive."""
    CLIENTS.add(websocket)
    remote = websocket.remote_address
    logger.info(f"Client connected from {remote}. Active clients: {len(CLIENTS)}")
    try:
        await websocket.send(json.dumps({
            "action": "status",
            "connected": True,
            "clients": len(CLIENTS),
            "device": "Raspberry Pi Physical Button Daemon"
        }))
        async for message in websocket:
            try:
                data = json.loads(message)
                if data.get("action") == "ping":
                    await websocket.send(json.dumps({"action": "pong"}))
                elif data.get("action") in ("click", "toggle", "button_press"):
                    logger.info("Button event triggered via client command")
                    EVENT_QUEUE.put_nowait({
                        "action": "click",
                        "button": "single_click",
                        "source": "client_cmd",
                        "timestamp": time.time()
                    })
            except json.JSONDecodeError:
                pass
    except websockets.exceptions.ConnectionClosed:
        pass
    finally:
        CLIENTS.discard(websocket)
        logger.info(f"Client disconnected from {remote}. Active clients: {len(CLIENTS)}")


async def broadcast_worker():
    """Consumes button click events and broadcasts to all connected clients."""
    while True:
        event = await EVENT_QUEUE.get()
        payload = json.dumps(event)
        if CLIENTS:
            logger.info(f"Broadcasting button event: {payload} to {len(CLIENTS)} client(s)")
            results = await asyncio.gather(
                *[client.send(payload) for client in CLIENTS],
                return_exceptions=True
            )
            for res in results:
                if isinstance(res, Exception):
                    logger.debug(f"Broadcast error: {res}")
        else:
            logger.info(f"Button clicked (no active browser clients connected): {payload}")
        EVENT_QUEUE.task_done()


def enqueue_event(loop, event):
    """Thread-safe event pusher."""
    loop.call_soon_threadsafe(EVENT_QUEUE.put_nowait, event)


def setup_gpio(loop, pin=17, bounce_time=0.05):
    """Initializes physical button via gpiozero."""
    logger.info(f"Initializing physical push-button on GPIO {pin} (Physical Pin 11) with bounce_time={bounce_time}s")
    button = Button(pin, pull_up=True, bounce_time=bounce_time)

    def on_press():
        logger.info(f"[HARDWARE] Physical button clicked on GPIO {pin}!")
        enqueue_event(loop, {
            "action": "click",
            "button": "single_click",
            "pin": pin,
            "timestamp": time.time()
        })

    button.when_pressed = on_press
    return button


async def simulation_stdin_worker(loop):
    """Allows pressing Enter in terminal or typing 'c' to trigger button click in simulation/dev mode."""
    logger.info("Simulation mode active: Press [ENTER] in this terminal to simulate a physical button click.")
    reader = asyncio.StreamReader()
    protocol = asyncio.StreamReaderProtocol(reader)
    try:
        await loop.connect_read_pipe(lambda: protocol, sys.stdin)
        while True:
            line = await reader.readline()
            if not line:
                break
            logger.info("[SIMULATION] Terminal button trigger activated!")
            enqueue_event(loop, {
                "action": "click",
                "button": "single_click",
                "source": "simulation",
                "timestamp": time.time()
            })
    except Exception as e:
        logger.debug(f"Stdin reader inactive: {e}")


async def main():
    parser = argparse.ArgumentParser(description="LUNA Raspberry Pi Physical Button Daemon")
    parser.add_argument("--pin", type=int, default=17, help="BCM GPIO pin number (default: 17, Physical Pin 11)")
    parser.add_argument("--port", type=int, default=8088, help="WebSocket server port (default: 8088)")
    parser.add_argument("--host", type=str, default="0.0.0.0", help="WebSocket server host (default: 0.0.0.0)")
    parser.add_argument("--bounce-time", type=float, default=0.05, help="Debounce time in seconds (default: 0.05)")
    parser.add_argument("--simulate", action="store_true", help="Force simulation mode")
    args = parser.parse_args()

    loop = asyncio.get_running_loop()

    # Setup termination signal handlers
    stop_event = asyncio.Event()
    def sig_handler():
        logger.info("Shutdown signal received.")
        stop_event.set()

    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, sig_handler)
        except NotImplementedError:
            pass

    # Start background broadcast consumer
    broadcast_task = asyncio.create_task(broadcast_worker())

    # Hardware or Simulation
    button_obj = None
    if HAS_GPIO and not args.simulate:
        try:
            button_obj = setup_gpio(loop, pin=args.pin, bounce_time=args.bounce_time)
            logger.info("Physical GPIO hardware listening.")
        except Exception as e:
            logger.error(f"Failed to initialize GPIO {args.pin}: {e}. Falling back to simulation.")
            asyncio.create_task(simulation_stdin_worker(loop))
    else:
        asyncio.create_task(simulation_stdin_worker(loop))

    logger.info(f"Starting LUNA Button WebSocket server on ws://{args.host}:{args.port}")
    async with websockets.serve(register_client, args.host, args.port):
        logger.info(f"LUNA Button Daemon ready and listening on port {args.port}.")
        await stop_event.wait()

    broadcast_task.cancel()
    logger.info("Button Daemon terminated cleanly.")


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
