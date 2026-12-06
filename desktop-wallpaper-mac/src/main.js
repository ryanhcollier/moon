/**
 * Luna — Minimalist Moon Phase Display Entry Point
 * Implements:
 * - Real-time astronomical Moon phase
 * - Minimalist artboard layout (Time, Date, Year, Phase %, Next Rise, Next Set)
 * - Information hidden by default, revealed on tap
 * - 3D Moon interactive spinning in its current state
 */

import { LunarRenderer } from './lunarRenderer.js';
import { LunarControls } from './controls.js';
import { LunaUI } from './ui.js';
import { ButtonClient } from './buttonClient.js';

window.addEventListener('DOMContentLoaded', () => {
  const container = document.getElementById('canvas-container');

  // Initialize 3D Lunar Scene (Scaled up 25%)
  const lunarRenderer = new LunarRenderer(container);

  // Initialize Minimalist UI
  const ui = new LunaUI(lunarRenderer);
  window.lunaUI = ui;
  window.lunarRenderer = lunarRenderer;

  // Initialize Physical Button Client (Only when running locally on Pi kiosk, not in Chrome extension or macOS wallpaper)
  const isEmbeddedApp =
    window.location.protocol === 'chrome-extension:' ||
    window.location.protocol === 'luna:';
  if (!isEmbeddedApp) {
    const buttonClient = new ButtonClient({
      url: 'ws://localhost:8088',
      onButtonClick: () => {
        ui.toggleInfo();
      }
    });
    window.buttonClient = buttonClient;
  }

  // Initialize Lunar Controls (Desktop mouse inspection; touch screen tap removed)
  const controls = new LunarControls(lunarRenderer, container);

  // Main Render Loop (with pause/resume control for macOS sleep & battery saving)
  let lastTime = performance.now();
  let isPaused = false;
  let rafId = null;

  function animate(now) {
    if (isPaused) {
      rafId = null;
      return;
    }
    rafId = requestAnimationFrame(animate);

    const deltaTime = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    controls.update(deltaTime);
    ui.update(now);
    lunarRenderer.render(deltaTime);
  }

  window.lunaWallpaper = {
    setPaused(paused) {
      isPaused = Boolean(paused);
      if (!isPaused && rafId === null) {
        lastTime = performance.now();
        ui.updateData();
        rafId = requestAnimationFrame(animate);
      }
    },
    isPaused() {
      return isPaused;
    }
  };

  rafId = requestAnimationFrame(animate);
});
