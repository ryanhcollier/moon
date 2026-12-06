/**
 * Luna Minimalist UI Controller
 * Manages:
 * - Bottom Left: Time, Date, Year
 * - Bottom Right: Phase %, Next Rise, Next Set
 * - Tap to Reveal / Auto-hide timer
 * - Automatic Day/Night Sky Theme (Artboard 1 vs Artboard 2)
 */

import { calculateLunarState, getNextMoonTimes } from './astronomy.js';

export class LunaUI {
  constructor(lunarRenderer) {
    this.lunarRenderer = lunarRenderer;

    // Observer permanently locked to New York City (EST/EDT)
    this.observer = {
      lat: 40.7128,
      lon: -74.0060,
      city: 'New York, US',
      timeZone: 'America/New_York'
    };

    // Formatters strictly bound to America/New_York
    this.nycFmtTime = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });

    this.nycFmtDate = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      weekday: 'long',
      month: 'long',
      day: 'numeric'
    });

    this.nycFmtYear = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric'
    });

    this.currentTime = new Date();
    this.isVisible = false;
    this.hideTimeout = null;
    this.autoHideDelay = 8000; // 8 seconds before fading out

    this.themeMode = 'auto'; // 'auto' (astronomical day/night), 'day', 'sunset', or 'night'
    this.currentDayProgress = 1.0;
    this.targetDayProgress = 1.0;
    this.isFirstRun = true;

    this.rotation = 0;

    this.elements = {
      overlay: document.getElementById('info-overlay'),
      time: document.getElementById('info-time'),
      date: document.getElementById('info-date'),
      year: document.getElementById('info-year'),
      phase: document.getElementById('info-phase'),
      rise: document.getElementById('info-rise'),
      set: document.getElementById('info-set')
    };

    this.setupRotation();
    // Observer and clock locked to New York City
    this.setupKeyboardShortcuts();
    this.updateData();
  }

  setupRotation() {
    const params = new URLSearchParams(window.location.search);
    const urlRotate = params.get('rotate');
    let savedRotate = null;
    try {
      savedRotate = localStorage.getItem('luna_display_rotation');
    } catch {}
    this.rotation = parseInt(urlRotate || savedRotate || '0', 10);
    this.applyRotation(this.rotation);
  }

  cycleRotation() {
    const sequence = [0, 90, 270];
    const currentIndex = sequence.indexOf(this.rotation);
    const nextRotation = sequence[(currentIndex + 1) % sequence.length];
    this.setRotation(nextRotation);
  }

  setRotation(deg) {
    this.rotation = deg;
    try {
      localStorage.setItem('luna_display_rotation', deg.toString());
    } catch {}
    this.applyRotation(deg);
  }

  applyRotation(deg) {
    document.body.classList.remove('rotate-90', 'rotate-180', 'rotate-270');
    if (deg === 90) document.body.classList.add('rotate-90');
    else if (deg === 180) document.body.classList.add('rotate-180');
    else if (deg === 270) document.body.classList.add('rotate-270');

    setTimeout(() => {
      if (this.lunarRenderer) {
        this.lunarRenderer.onWindowResize();
      }
    }, 60);
  }
  // Location is permanently locked to New York City (40.7128° N, 74.0060° W, America/New_York)

  setupKeyboardShortcuts() {
    window.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'b' || e.key === 'B') {
        this.toggleInfo();
      } else if (e.key === 't' || e.key === 'T') {
        // Cycle: Auto (real-time sunset) -> Day (before sunset) -> Sunset (twilight) -> Night (after sunset)
        if (this.themeMode === 'auto') this.setTheme('day');
        else if (this.themeMode === 'day') this.setTheme('sunset');
        else if (this.themeMode === 'sunset') this.setTheme('night');
        else this.setTheme('auto');
      } else if (e.key === 'r' || e.key === 'R') {
        // Cycle rotation: 0° -> 90° -> 270° -> 0° for vertical display adjustments
        this.cycleRotation();
      } else if (e.key === 'f' || e.key === 'F') {
        // Toggle Full Moon calibration mode vs Realtime Astronomical Moon Phase
        if (this.lunarRenderer) {
          this.lunarRenderer.toggleFullMoon();
          this.updateData();
        }
      }
    });
  }

  setTheme(mode) {
    this.themeMode = mode;
    this.updateData();
  }

  /**
   * Called on screen tap
   */
  toggleInfo() {
    if (this.isVisible) {
      this.hideInfo();
    } else {
      this.showInfo();
    }
  }

  showInfo() {
    this.isVisible = true;
    if (this.elements.overlay.classList.contains('visible')) {
      this.elements.overlay.classList.remove('visible');
      void this.elements.overlay.offsetWidth; // Force CSS reflow to re-trigger staggered entrance
    }
    this.elements.overlay.classList.add('visible');
    this.resetHideTimer();
  }

  hideInfo() {
    this.isVisible = false;
    this.elements.overlay.classList.remove('visible');
    if (this.hideTimeout) {
      clearTimeout(this.hideTimeout);
      this.hideTimeout = null;
    }
  }

  resetHideTimer() {
    if (this.hideTimeout) clearTimeout(this.hideTimeout);
    this.hideTimeout = setTimeout(() => {
      this.hideInfo();
    }, this.autoHideDelay);
  }

  update(now) {
    this.currentTime = new Date();

    // Smoothly animate dayProgress towards targetDayProgress (60fps continuous glide)
    if (Math.abs(this.currentDayProgress - this.targetDayProgress) > 0.001) {
      this.currentDayProgress += (this.targetDayProgress - this.currentDayProgress) * 0.08;
      this.applySkyTheme(this.currentDayProgress);
    }

    // Update digital clock every second
    const sec = this.currentTime.getSeconds();
    if (sec !== this.lastSec) {
      this.lastSec = sec;
      this.updateClock();

      // Refresh astronomical state once every minute
      if (sec === 0 || !this.lastEphemerisMin) {
        this.lastEphemerisMin = this.currentTime.getMinutes();
        this.updateData();
      }
    }
  }

  updateClock() {
    const d = this.currentTime;
    const parts = this.nycFmtTime.formatToParts(d);
    let hours = '12', mins = '00', secs = '00', ampm = 'AM';
    for (const p of parts) {
      if (p.type === 'hour') hours = p.value.padStart(2, '0');
      else if (p.type === 'minute') mins = p.value.padStart(2, '0');
      else if (p.type === 'second') secs = p.value.padStart(2, '0');
      else if (p.type === 'dayPeriod') ampm = p.value;
    }

    // Bottom Left: Line 1: 04:35:23 PM (New York City Time)
    this.elements.time.textContent = `${hours}:${mins}:${secs} ${ampm}`;

    // Line 2: Friday, October 2 (New York City Date)
    this.elements.date.textContent = this.nycFmtDate.format(d);

    // Line 3: 2026 (New York City Year)
    this.elements.year.textContent = this.nycFmtYear.format(d);
  }

  /**
   * Determine dayProgress (1.0 = Daytime Light Blue, 0.0 = Nighttime Pitch Black, intermediate = Sunset/Twilight)
   * Before sunset (sunAltitude > 2.0°): 1.0 (light blue)
   * After sunset (sunAltitude < -8.0°): 0.0 (pitch black)
   */
  calculateDayProgress(sunAltitudeDeg) {
    if (this.themeMode === 'day') return 1.0;
    if (this.themeMode === 'sunset') return 0.5;
    if (this.themeMode === 'night') return 0.0;

    // Auto: continuous astronomical transition around sunset (-0.833°)
    const maxAlt = 2.0;   // Daytime light blue before sunset
    const minAlt = -8.0;  // Nighttime pitch black after sunset
    return Math.max(0, Math.min(1, (sunAltitudeDeg - minAlt) / (maxAlt - minAlt)));
  }

  /**
   * Seamlessly interpolate solid background color and typography colors
   */
  applySkyTheme(dayProgress) {
    const p = Math.max(0, Math.min(1, dayProgress));

    const NIGHT = {
      bg: [0, 0, 0],
      textPrimary: [255, 255, 255],
      textSecondary: [255, 255, 255],
      textTertiary: [255, 255, 255]
    };

    const TWILIGHT = {
      bg: [58, 76, 108],
      textPrimary: [240, 246, 255],
      textSecondary: [215, 228, 245],
      textTertiary: [185, 205, 230]
    };

    const DAY = {
      bg: [114, 133, 185], // #7285b9 serene sky blue matching lunarRenderer sky scatter
      textPrimary: [15, 25, 45],
      textSecondary: [28, 48, 76],
      textTertiary: [45, 68, 100]
    };

    const lerp = (a, b, t) => a + (b - a) * t;
    const lerpColor = (c1, c2, t) => [
      Math.round(lerp(c1[0], c2[0], t)),
      Math.round(lerp(c1[1], c2[1], t)),
      Math.round(lerp(c1[2], c2[2], t))
    ];

    let bg, textPri, textSec, textTer;

    if (p < 0.5) {
      const t = p / 0.5;
      bg = lerpColor(NIGHT.bg, TWILIGHT.bg, t);
      textPri = lerpColor(NIGHT.textPrimary, TWILIGHT.textPrimary, t);
      textSec = lerpColor(NIGHT.textSecondary, TWILIGHT.textSecondary, t);
      textTer = lerpColor(NIGHT.textTertiary, TWILIGHT.textTertiary, t);
    } else {
      const t = (p - 0.5) / 0.5;
      bg = lerpColor(TWILIGHT.bg, DAY.bg, t);
      textPri = lerpColor(TWILIGHT.textPrimary, DAY.textPrimary, t);
      textSec = lerpColor(TWILIGHT.textSecondary, DAY.textSecondary, t);
      textTer = lerpColor(TWILIGHT.textTertiary, DAY.textTertiary, t);
    }

    const secAlpha = lerp(0.85, 0.95, p);
    const terAlpha = lerp(0.72, 0.88, p);

    const root = document.documentElement;
    root.style.setProperty('--bg-color', `rgb(${bg.join(',')})`);
    root.style.setProperty('--text-primary', `rgb(${textPri.join(',')})`);
    root.style.setProperty('--text-secondary', `rgba(${textSec.join(',')}, ${secAlpha.toFixed(2)})`);
    root.style.setProperty('--text-tertiary', `rgba(${textTer.join(',')}, ${terAlpha.toFixed(2)})`);

    // Update Three.js atmosphere, regolith tint, and edge halo
    this.lunarRenderer.updateDayNightAtmosphere(p);
  }

  updateData() {
    const state = calculateLunarState(this.currentTime, this.observer.lat, this.observer.lon);

    // Compute target dayProgress (1 = Day blue, 0.5 = Sunset dusk, 0 = Night black)
    this.targetDayProgress = this.calculateDayProgress(state.sunAltitudeDeg);

    if (this.isFirstRun) {
      this.isFirstRun = false;
      this.currentDayProgress = this.targetDayProgress;
      this.applySkyTheme(this.currentDayProgress);
    }

    // Update 3D Moon ephemeris state
    state.isDaytime = this.currentDayProgress > 0.5;
    this.lunarRenderer.updateLunarState(state);

    // Update Clock and Calendar
    this.updateClock();

    // Bottom Right: Line 1: Moon Phase
    if (this.lunarRenderer && this.lunarRenderer.forceFullMoon) {
      this.elements.phase.textContent = 'Full Moon: 100%';
    } else {
      this.elements.phase.textContent = `${state.phaseName}: ${state.illuminationPercent}%`;
    }

    // Bottom Right: Lines 2 & 3: Next Rise & Next Set
    const moonTimes = getNextMoonTimes(this.currentTime, this.observer.lat, this.observer.lon);
    this.elements.rise.textContent = `Next Rise: ${moonTimes.nextRiseFormatted}`;
    this.elements.set.textContent = `Next Set: ${moonTimes.nextSetFormatted}`;
  }
}
