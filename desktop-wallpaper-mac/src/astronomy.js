/**
 * Luna Ephemeris Engine
 * High-accuracy astronomical calculations for Moon and Sun positions,
 * lunar phases, topocentric horizon coordinates, parallactic angle,
 * optical librations, rise/transit/set, and lunar quarter phases.
 * 
 * References:
 * - Jean Meeus, "Astronomical Algorithms" (2nd Ed.)
 * - NASA JPL Solar System Dynamics Horizons Ephemerides
 */

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function normalizeDegrees(deg) {
  let res = deg % 360;
  if (res < 0) res += 360;
  return res;
}

function normalizeRadians(rad) {
  let res = rad % (2 * Math.PI);
  if (res < 0) res += 2 * Math.PI;
  return res;
}

/**
 * Compute Julian Date from standard JS Date
 */
export function getJulianDate(date = new Date()) {
  const time = date.getTime();
  return time / 86400000 + 2440587.5;
}

/**
 * Julian centuries since J2000.0 (2000 Jan 1.5 TD)
 */
export function getJulianCenturies(jd) {
  return (jd - 2451545.0) / 36525.0;
}

/**
 * Greenwich Mean Sidereal Time in degrees
 */
export function getGMST(jd) {
  const T = (jd - 2451545.0) / 36525.0;
  let gmst = 280.46061837 + 360.98564736629 * (jd - 2451545.0) +
             0.000387933 * T * T - (T * T * T) / 38710000.0;
  return normalizeDegrees(gmst);
}

/**
 * Obliquity of the Ecliptic (Meeus formula)
 */
export function getEclipticObliquity(T) {
  const eps0 = 23.43929111 - (46.8150 * T + 0.00059 * T * T - 0.001813 * T * T * T) / 3600.0;
  return eps0 * DEG2RAD;
}

/**
 * High-accuracy Sun Geocentric Coordinates
 * Returns: { ra, dec, distanceAU, eclipticLon, eclipticLat }
 */
export function getSunCoordinates(jd) {
  const T = (jd - 2451545.0) / 36525.0;
  const eps = getEclipticObliquity(T);

  // Geometric mean longitude of the Sun
  const L0 = normalizeDegrees(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
  // Mean anomaly of the Sun
  const M = normalizeDegrees(357.52911 + 35999.05029 * T - 0.0001537 * T * T);
  const Mrad = M * DEG2RAD;

  // Sun equation of center
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(Mrad) +
            (0.019993 - 0.000101 * T) * Math.sin(2 * Mrad) +
            0.000289 * Math.sin(3 * Mrad);

  // Sun true longitude
  const sunTrueLon = normalizeDegrees(L0 + C);
  const sunLonRad = sunTrueLon * DEG2RAD;

  // Eccentricity of Earth's orbit
  const e = 0.016708634 - 0.000042037 * T - 0.0000001267 * T * T;
  const v = Mrad + C * DEG2RAD; // true anomaly
  const distanceAU = (1.000001018 * (1 - e * e)) / (1 + e * Math.cos(v));

  // Equatorial coordinates
  const ra = normalizeRadians(Math.atan2(Math.cos(eps) * Math.sin(sunLonRad), Math.cos(sunLonRad)));
  const dec = Math.asin(Math.sin(eps) * Math.sin(sunLonRad));

  return {
    ra,            // in radians
    dec,           // in radians
    distanceAU,    // astronomical units
    eclipticLon: sunTrueLon * DEG2RAD,
    eclipticLat: 0
  };
}

/**
 * High-accuracy Lunar Geocentric Position (Meeus Chap 47 truncated to major terms)
 * Returns: { ra, dec, distanceKm, eclipticLon, eclipticLat, angularDiameterArcmin }
 */
export function getMoonCoordinates(jd) {
  const T = (jd - 2451545.0) / 36525.0;
  const eps = getEclipticObliquity(T);

  // Fundamental arguments (degrees)
  const Lp = normalizeDegrees(218.3164477 + 481267.88123421 * T - 0.0015786 * T * T + T * T * T / 538841.0); // Moon mean longitude
  const D  = normalizeDegrees(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T + T * T * T / 545868.0);  // Moon mean elongation
  const M  = normalizeDegrees(357.5291092 + 35999.0502909 * T - 0.0001536 * T * T + T * T * T / 24490000.0); // Sun mean anomaly
  const Mp = normalizeDegrees(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T + T * T * T / 69699.0);   // Moon mean anomaly
  const F  = normalizeDegrees(93.2720950 + 483202.0175233 * T - 0.0036539 * T * T - T * T * T / 3526000.0);  // Moon argument of latitude

  // Radians
  const dRad  = D * DEG2RAD;
  const mRad  = M * DEG2RAD;
  const mpRad = Mp * DEG2RAD;
  const fRad  = F * DEG2RAD;

  // Major periodic perturbations for Longitude (Σl in 1/1,000,000 deg)
  let sumL = 6288774 * Math.sin(mpRad)
           + 1274027 * Math.sin(2 * dRad - mpRad)
           + 658314 * Math.sin(2 * dRad)
           + 213618 * Math.sin(2 * mpRad)
           - 185116 * Math.sin(mRad)
           - 114332 * Math.sin(2 * fRad)
           + 58793 * Math.sin(2 * dRad - 2 * mpRad)
           + 57066 * Math.sin(2 * dRad - mRad - mpRad)
           + 53322 * Math.sin(2 * dRad + mpRad)
           + 45758 * Math.sin(2 * dRad - mRad)
           - 40923 * Math.sin(mRad - mpRad)
           - 34720 * Math.sin(dRad)
           - 30383 * Math.sin(mRad + mpRad)
           + 15327 * Math.sin(2 * dRad - 2 * fRad)
           - 12528 * Math.sin(mpRad + 2 * fRad)
           + 10980 * Math.sin(mpRad - 2 * fRad);

  // Major periodic perturbations for Latitude (Σb in 1/1,000,000 deg)
  let sumB = 5128122 * Math.sin(fRad)
           + 280602 * Math.sin(mpRad + fRad)
           + 277693 * Math.sin(mpRad - fRad)
           + 173237 * Math.sin(2 * dRad - fRad)
           + 55413 * Math.sin(2 * dRad - mpRad + fRad)
           + 46271 * Math.sin(2 * dRad - mpRad - fRad)
           + 32573 * Math.sin(2 * dRad + fRad)
           + 17198 * Math.sin(2 * mpRad + fRad)
           + 9266 * Math.sin(2 * dRad + mpRad - fRad)
           + 8822 * Math.sin(2 * mpRad - fRad);

  // Major periodic perturbations for Distance (Σr in meters)
  let sumR = -20905355 * Math.cos(mpRad)
           - 3699111 * Math.cos(2 * dRad - mpRad)
           - 2955968 * Math.cos(2 * dRad)
           - 569925 * Math.cos(2 * mpRad)
           + 48888 * Math.cos(mRad)
           - 3149 * Math.cos(2 * fRad)
           + 246158 * Math.cos(2 * dRad - 2 * mpRad)
           - 152138 * Math.cos(2 * dRad - mRad - mpRad)
           - 170733 * Math.cos(2 * dRad + mpRad)
           - 204586 * Math.cos(2 * dRad - mRad)
           - 129620 * Math.cos(mRad - mpRad);

  const eclipticLon = normalizeRadians((Lp + sumL / 1000000.0) * DEG2RAD);
  const eclipticLat = (sumB / 1000000.0) * DEG2RAD;
  const distanceKm = 385000.56 + (sumR / 1000.0);

  // Equatorial coordinates transformation
  const sinLat = Math.sin(eclipticLat);
  const cosLat = Math.cos(eclipticLat);
  const sinLon = Math.sin(eclipticLon);
  const cosLon = Math.cos(eclipticLon);
  const sinEps = Math.sin(eps);
  const cosEps = Math.cos(eps);

  const ra = normalizeRadians(Math.atan2(sinLon * cosEps - (sinLat / cosLat) * sinEps, cosLon));
  const dec = Math.asin(sinLat * cosEps + cosLat * sinEps * sinLon);

  // Angular diameter (arcminutes)
  const angularDiameterArcmin = (358475.2 / distanceKm) * 31.07;

  return {
    ra,            // radians
    dec,           // radians
    distanceKm,    // kilometers
    eclipticLon,   // radians
    eclipticLat,   // radians
    angularDiameterArcmin,
    fundArgs: { Lp, D, M, Mp, F }
  };
}

/**
 * Optical Librations (sub-Earth longitude and latitude in degrees)
 */
export function getLunarLibrations(jd, moonCoords) {
  const T = (jd - 2451545.0) / 36525.0;
  const F = moonCoords.fundArgs.F * DEG2RAD;
  const D = moonCoords.fundArgs.D * DEG2RAD;
  const Mp = moonCoords.fundArgs.Mp * DEG2RAD;
  const M = moonCoords.fundArgs.M * DEG2RAD;

  // Mean inclination of lunar equator to ecliptic = 1° 32' 32.7" = 1.54242°
  const I = 1.54242 * DEG2RAD;

  // Approximate optical librations (Meeus chap 53)
  // Longitude libration l'
  const libLon = -1.2 * Math.sin(F) + 0.1 * Math.sin(2 * D) + 0.23 * Math.sin(Mp) - 0.05 * Math.sin(M);
  // Latitude libration b'
  const libLat = 1.54 * Math.sin(F + libLon * DEG2RAD) - 0.05 * Math.sin(Mp - F);

  // Position angle of the Moon's axis of rotation (C)
  const C = 1.54 * Math.sin(F) * Math.cos(moonCoords.dec);

  return {
    libLon, // degrees sub-Earth longitude (-8° to +8°)
    libLat, // degrees sub-Earth latitude (-7° to +7°)
    axisAngle: C * DEG2RAD
  };
}

/**
 * Comprehensive Lunar Ephemeris, Phase, and Observer Alignment
 * @param {Date} date
 * @param {number} observerLat Observer Latitude in degrees (+ for North, - for South)
 * @param {number} observerLon Observer Longitude in degrees (+ for East, - for West)
 */
export function calculateLunarState(date = new Date(), observerLat = 40.7128, observerLon = -74.0060) {
  const jd = getJulianDate(date);
  const T = getJulianCenturies(jd);
  const sun = getSunCoordinates(jd);
  const moon = getMoonCoordinates(jd);

  // Geocentric elongation psi between Sun and Moon
  const cosPsi = Math.sin(sun.dec) * Math.sin(moon.dec) +
                 Math.cos(sun.dec) * Math.cos(moon.dec) * Math.cos(sun.ra - moon.ra);
  const psi = Math.acos(Math.max(-1, Math.min(1, cosPsi)));

  // Phase angle i (taking into account distances)
  const rSunKm = sun.distanceAU * 149597870.7;
  const sinPsi = Math.sin(psi);
  const phaseAngle = Math.atan2(rSunKm * sinPsi, moon.distanceKm - rSunKm * cosPsi);

  // Illuminated fraction k (0.0 to 1.0)
  const illuminationFraction = (1 + Math.cos(phaseAngle)) / 2;

  // Position angle of the illuminated bright limb (chi) in equatorial coordinates
  // Measured from celestial North through East
  const numerator = Math.cos(sun.dec) * Math.sin(sun.ra - moon.ra);
  const denominator = Math.sin(sun.dec) * Math.cos(moon.dec) -
                      Math.cos(sun.dec) * Math.sin(moon.dec) * Math.cos(sun.ra - moon.ra);
  let brightLimbAngle = Math.atan2(numerator, denominator); // radians
  if (brightLimbAngle < 0) brightLimbAngle += 2 * Math.PI;

  // Synodic month age in days (0.00 to 29.53059)
  // Based on elongation angle D = eclipticLonMoon - eclipticLonSun
  let elongation = (moon.eclipticLon - sun.eclipticLon) * RAD2DEG;
  elongation = normalizeDegrees(elongation);
  const synodicMonth = 29.530588853;
  const ageDays = (elongation / 360.0) * synodicMonth;

  // Phase Name and Quarter categorization
  let phaseName = 'New Moon';
  let phaseKey = 'new';
  if (elongation >= 355 || elongation < 5) {
    phaseName = 'New Moon';
    phaseKey = 'new';
  } else if (elongation < 85) {
    phaseName = 'Waxing Crescent';
    phaseKey = 'waxing_crescent';
  } else if (elongation < 95) {
    phaseName = 'First Quarter';
    phaseKey = 'first_quarter';
  } else if (elongation < 175) {
    phaseName = 'Waxing Gibbous';
    phaseKey = 'waxing_gibbous';
  } else if (elongation < 185) {
    phaseName = 'Full Moon';
    phaseKey = 'full';
  } else if (elongation < 265) {
    phaseName = 'Waning Gibbous';
    phaseKey = 'waning_gibbous';
  } else if (elongation < 275) {
    phaseName = 'Third Quarter';
    phaseKey = 'third_quarter';
  } else {
    phaseName = 'Waning Crescent';
    phaseKey = 'waning_crescent';
  }

  // --- Observer Topocentric Horizon Coordinates ---
  const gmst = getGMST(jd);
  const lmst = normalizeDegrees(gmst + observerLon);
  const lmstRad = lmst * DEG2RAD;
  const latRad = observerLat * DEG2RAD;

  // Local Hour Angle H = LMST - Moon RA
  const H = normalizeRadians(lmstRad - moon.ra);

  // Altitude h (elevation above horizon)
  const sinAlt = Math.sin(latRad) * Math.sin(moon.dec) +
                 Math.cos(latRad) * Math.cos(moon.dec) * Math.cos(H);
  const altitude = Math.asin(Math.max(-1, Math.min(1, sinAlt))); // radians

  // Azimuth A (from North through East)
  const cosAlt = Math.cos(altitude);
  const cosAz = (Math.sin(moon.dec) - Math.sin(latRad) * sinAlt) / (Math.cos(latRad) * cosAlt);
  const sinAz = -Math.cos(moon.dec) * Math.sin(H) / cosAlt;
  let azimuth = Math.atan2(sinAz, cosAz); // radians
  if (azimuth < 0) azimuth += 2 * Math.PI;

  // Parallactic angle q (angle between celestial North and local Zenith)
  // tan(q) = sin(H) / (tan(phi)*cos(dec) - sin(dec)*cos(H))
  const qNum = Math.sin(H);
  const qDen = Math.tan(latRad) * Math.cos(moon.dec) - Math.sin(moon.dec) * Math.cos(H);
  const parallacticAngle = Math.atan2(qNum, qDen); // radians

  // Zenith-relative position angle of bright limb (what observer sees looking up!):
  // localTilt = chi - q
  const localTilt = brightLimbAngle - parallacticAngle;

  // 3D Sun Lighting Direction Relative to Earth-Moon Line
  // In our Three.js Moon coordinate frame:
  // Moon is at center (0,0,0), Earth/Camera is along +Z axis looking at Moon.
  // Z axis points from Moon towards Earth (z = cos(phaseAngle)).
  // Illuminated fraction k = (1 + z) / 2 matches illuminationFraction exactly.
  // In standard North-Up celestial orientation:
  // - Waxing (0° <= elongation <= 180°): illuminated on the RIGHT (+X), shadow on the LEFT (-X)
  // - Waning (180° < elongation < 360°): illuminated on the LEFT (-X), shadow on the RIGHT (+X)
  // Observer in Southern hemisphere sees inverted left/right orientation.
  const isSouthernHemisphere = observerLat < 0;
  const isWaxing = elongation <= 180;
  const signX = (isWaxing ? 1 : -1) * (isSouthernHemisphere ? -1 : 1);
  const sunZ = Math.cos(phaseAngle);
  const sinPhase = Math.sqrt(Math.max(0, 1 - sunZ * sunZ));
  const sunX = signX * sinPhase;
  const sunY = 0;

  // Librations
  const librations = getLunarLibrations(jd, moon);

  // Distance Classification: Supermoon / Micromoon
  let distanceClass = 'Average Distance';
  if (moon.distanceKm < 363300) {
    distanceClass = 'Supermoon (Near Perigee)';
  } else if (moon.distanceKm > 404000) {
    distanceClass = 'Micromoon (Near Apogee)';
  }

  // Sun local altitude for Day / Night determination
  const sunH = normalizeRadians(lmstRad - sun.ra);
  const sinSunAlt = Math.sin(latRad) * Math.sin(sun.dec) +
                    Math.cos(latRad) * Math.cos(sun.dec) * Math.cos(sunH);
  const sunAltitudeDeg = Math.asin(Math.max(-1, Math.min(1, sinSunAlt))) * RAD2DEG;
  const isDaytime = sunAltitudeDeg > -0.833;

  return {
    date,
    julianDate: jd,
    phaseName,
    phaseKey,
    illuminationFraction, // 0.0 - 1.0
    illuminationPercent: Math.round(illuminationFraction * 100),
    ageDays: ageDays.toFixed(1),
    synodicCycleProgress: elongation / 360.0,
    elongationDeg: elongation,
    phaseAngleDeg: phaseAngle * RAD2DEG,
    distanceKm: Math.round(moon.distanceKm),
    distanceMiles: Math.round(moon.distanceKm * 0.621371),
    distanceClass,
    angularDiameterArcmin: moon.angularDiameterArcmin.toFixed(2),
    brightLimbAngleDeg: brightLimbAngle * RAD2DEG,
    parallacticAngleDeg: parallacticAngle * RAD2DEG,
    localTiltDeg: localTilt * RAD2DEG,
    localTiltRad: localTilt,
    altitudeDeg: altitude * RAD2DEG,
    azimuthDeg: azimuth * RAD2DEG,
    isAboveHorizon: altitude > 0,
    isDaytime,
    sunAltitudeDeg,
    librations,
    sunLightVector: {
      x: sunX,
      y: sunY,
      z: sunZ
    },
    coordinates: {
      moonRa: moon.ra * RAD2DEG,
      moonDec: moon.dec * RAD2DEG,
      sunRa: sun.ra * RAD2DEG,
      sunDec: sun.dec * RAD2DEG
    }
  };
}

/**
 * Find the NEXT upcoming Moon Rise and Set times relative to the current moment
 */
export function getNextMoonTimes(date = new Date(), observerLat = 40.7128, observerLon = -74.0060) {
  const stepHours = 0.25; // 15-minute steps
  const maxHours = 32;

  let nextRise = null;
  let nextSet = null;

  function getAltAt(timeMs) {
    const jd = getJulianDate(new Date(timeMs));
    const moon = getMoonCoordinates(jd);
    const gmst = getGMST(jd);
    const lmst = normalizeDegrees(gmst + observerLon);
    const H = normalizeRadians(lmst * DEG2RAD - moon.ra);
    const sinAlt = Math.sin(observerLat * DEG2RAD) * Math.sin(moon.dec) +
                   Math.cos(observerLat * DEG2RAD) * Math.cos(moon.dec) * Math.cos(H);
    return Math.asin(sinAlt) * RAD2DEG;
  }

  const h0 = -0.583; // atmospheric refraction horizon
  let prevAlt = getAltAt(date.getTime());

  for (let h = stepHours; h <= maxHours; h += stepHours) {
    const tMs = date.getTime() + h * 3600000;
    const alt = getAltAt(tMs);

    // Rising event
    if (prevAlt < h0 && alt >= h0 && !nextRise) {
      const fraction = (h0 - prevAlt) / (alt - prevAlt);
      nextRise = new Date(tMs - stepHours * 3600000 * (1 - fraction));
    }

    // Setting event
    if (prevAlt >= h0 && alt < h0 && !nextSet) {
      const fraction = (h0 - prevAlt) / (alt - prevAlt);
      nextSet = new Date(tMs - stepHours * 3600000 * (1 - fraction));
    }

    if (nextRise && nextSet) break;
    prevAlt = alt;
  }

  const nycFmtMoonTime = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });

  const fmt = (d) => {
    if (!d) return '--:-- --';
    return nycFmtMoonTime.format(d);
  };

  return {
    nextRiseFormatted: fmt(nextRise),
    nextSetFormatted: fmt(nextSet),
    nextRiseDate: nextRise,
    nextSetDate: nextSet
  };
}
