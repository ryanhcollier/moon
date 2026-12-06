/**
 * Luna Minimalist 3D WebGL Engine
 * Ultra-High-Resolution NASA SVS CGI Moon with Atmospheric Edge Blurring
 * 
 * Features:
 * - NASA SVS LROC Normalized Albedo & LOLA Normal Mapping
 * - Real-time astronomical phase illumination & observer sky orientation
 * - Strictly horizontal left/right spinning around world vertical axis
 * - Atmospheric limb blurring: softly dissolves the outer boundary into background sky
 * - Continuous Day -> Sunset -> Twilight -> Night atmospheric color transitions
 */

import * as THREE from 'three';

export const TEXTURE_TIERS = {
  PI_2K: {
    id: '2k',
    color: 'textures/moon_color_2k.jpg',
    normal: 'textures/moon_normal_2k.jpg',
    segments: 64
  },
  BALANCED_4K: {
    id: '4k',
    color: 'textures/moon_color_4k.jpg',
    normal: 'textures/moon_normal_4k.jpg',
    segments: 96
  },
  ULTRA_8K: {
    id: '8k',
    color: 'textures/moon_color_8k.jpg',
    normal: 'textures/moon_normal_4k.jpg',
    segments: 128
  }
};

export class LunarRenderer {
  constructor(canvasContainer) {
    this.container = canvasContainer;
    this.width = canvasContainer.clientWidth || window.innerWidth;
    this.height = canvasContainer.clientHeight || window.innerHeight;

    this.scene = null;
    this.camera = null;
    this.renderer = null;

    this.orientationGroup = null;
    this.moonMesh = null;
    this.moonMaterial = null;
    this.moonShader = null;
    this.moonRadius = 1.63125; // Reduced 10% (1.8125 * 0.90) for Acer SB220Q vertical display

    this.sunLight = null;
    this.earthshineLight = null;
    this.ambientLight = null;
    this.atmosphereGlow = null;
    this.limbGlowMesh = null;
    this.isDesktopWallpaper = window.location.protocol === 'luna:';

    this.textureLoader = new THREE.TextureLoader();
    this.currentTier = '2k';
    this.stars = null;

    this.currentLunarState = null;
    this.targetTiltZ = 0;

    // Limb blend colors
    this.currentLimbColor = new THREE.Color(0x02050b); // default night
    this.dayProgress = 0; // 0 = night, 1 = day

    // Full Moon calibration override (?full=true or press 'F')
    const params = new URLSearchParams(window.location.search);
    this.forceFullMoon = params.get('full') === 'true';

    // Shared Reactive Shader Uniforms
    this.uniforms = {
      uDayProgress: { value: 0.0 },
      uIllumination: { value: 1.0 },
      uSunDirection: { value: new THREE.Vector3(1, 0, 0) },
      uSkyScatter: { value: new THREE.Color(0x7285b9) },
      uMoonCenter: { value: new THREE.Vector3(0, 0, 0) },
      uMoonRadius: { value: this.moonRadius }
    };

    this.init();
  }

  init() {
    // 1. Scene
    this.scene = new THREE.Scene();

    // 2. Camera: Optimized for Vertical Portrait Viewport (9:16)
    const aspect = this.width / this.height;
    const fov = aspect < 1 ? 48 : 42;
    this.camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 1000);
    this.updateCameraFraming(aspect);

    // 3. Renderer with hardware optimization
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: true, // transparent to let CSS day/sunset/night sky show through
      stencil: false
    });
    this.renderer.setSize(this.width, this.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.container.appendChild(this.renderer.domElement);

    // 4. Hardware capability detection
    const maxTexSize = this.renderer.capabilities.maxTextureSize || 2048;
    if (maxTexSize <= 2048) {
      this.currentTier = '2k';
    } else if (maxTexSize <= 4096) {
      this.currentTier = '4k';
    } else {
      this.currentTier = '8k';
    }

    // 5. Lighting Setup with Sun white highlights
    this.setupLighting();

    // 6. Moon Mesh with Custom Soft-Edge Blur and Highlight Shader
    this.setupMoonMesh();

    // 6b. Desktop Wallpaper Only: Slight blurred glow on the brightest sunlit limb
    if (this.isDesktopWallpaper) {
      this.setupLimbGlow();
    }

    // 7. Window Resize
    window.addEventListener('resize', () => this.onWindowResize());
  }

  setupLighting() {
    // Directional Sunlight (pure white, casts crisp crater shadows & brilliant white highlights)
    this.sunLight = new THREE.DirectionalLight(0xffffff, 3.4);
    this.sunLight.position.set(25, 0, 0);
    this.scene.add(this.sunLight);

    // Earthshine: Zero intensity to keep unlit shadow 100% invisible
    this.earthshineLight = new THREE.DirectionalLight(0x4a6585, 0.0);
    this.earthshineLight.position.set(0, 0, 25);
    this.scene.add(this.earthshineLight);

    // Deep space ambient fill
    this.ambientLight = new THREE.AmbientLight(0x06090f, 0.0);
    this.scene.add(this.ambientLight);
  }

  setupMoonMesh() {
    this.orientationGroup = new THREE.Group();
    this.scene.add(this.orientationGroup);

    let tier = TEXTURE_TIERS.BALANCED_4K;
    if (this.currentTier === '2k') tier = TEXTURE_TIERS.PI_2K;
    if (this.currentTier === '8k') tier = TEXTURE_TIERS.ULTRA_8K;

    const geometry = new THREE.SphereGeometry(this.moonRadius, tier.segments, tier.segments);

    this.moonMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.80,
      metalness: 0.01,
      normalScale: new THREE.Vector2(0.9, 0.9),
      transparent: true,
      depthWrite: false
    });

    // Custom shader modification:
    // - Direct solar white highlights on crater rims and highlands (Lommel-Seeliger opposition effect)
    // - In daytime: authentic celestial photography appearance (matching Artboard 1 and target standard)
    //   Sunlit crescent glows softly in pale celestial white; unlit disk retains subtle spherical presence.
    // - Smooth, natural terminator gradient with zero noisy speckles
    // - Atmospheric limb feathering to softly dissolve the outer edge into the background sky
    this.moonMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uDayProgress = this.uniforms.uDayProgress;
      shader.uniforms.uIllumination = this.uniforms.uIllumination;
      shader.uniforms.uSunDirection = this.uniforms.uSunDirection;
      shader.uniforms.uSkyScatter = this.uniforms.uSkyScatter;
      this.moonShader = shader;

      // Pass world normal from vertex shader
      shader.vertexShader = `
        varying vec3 vWorldNormal;
      ` + shader.vertexShader;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `
        #include <worldpos_vertex>
        vWorldNormal = normalize((modelMatrix * vec4(objectNormal, 0.0)).xyz);
        `
      );

      shader.fragmentShader = `
        uniform float uDayProgress;
        uniform float uIllumination;
        uniform vec3 uSunDirection;
        uniform vec3 uSkyScatter;
        varying vec3 vWorldNormal;
      ` + shader.fragmentShader;

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        #include <dithering_fragment>
        float NdotV = dot(normalize(vNormal), normalize(vViewPosition));
        float macroNdotL = dot(normalize(vWorldNormal), normalize(uSunDirection));

        // 1. Direct Sun White Highlights & Lunar Regolith Photometric Response:
        // Lommel-Seeliger opposition effect keeps illuminated highlands crisp and luminous
        float sunFacing = clamp(macroNdotL, 0.0, 1.0);
        float regolithBoost = pow(sunFacing, 0.5) * 0.26;
        float craterHighlight = pow(sunFacing, 2.0) * 0.22;
        vec3 nightColor = gl_FragColor.rgb + gl_FragColor.rgb * regolithBoost + vec3(craterHighlight);

        // 2. Daytime Celestial Lunar Appearance (Artboard 1 & Reference Target):
        // Sunlit crescent glows softly in luminous celestial pale white
        vec3 faintWhiteTarget = vec3(0.92, 0.95, 0.99);
        vec3 dayColor = mix(gl_FragColor.rgb, faintWhiteTarget, 0.70) + vec3(0.12, 0.14, 0.17) * pow(sunFacing, 0.75);
        dayColor = clamp(dayColor, 0.0, 1.0);

        gl_FragColor.rgb = mix(nightColor, dayColor, uDayProgress);

        // 3. Strict Shadow Transparency:
        // The shadow part of the moon is completely invisible (0 opacity).
        // ONLY the part of the moon that light hits is visible.
        float litAlpha = smoothstep(-0.015, 0.05, macroNdotL);
        float limbAlpha = smoothstep(0.000, 0.038, NdotV);

        gl_FragColor.a = litAlpha * limbAlpha;
        `
      );
    };

    this.moonMesh = new THREE.Mesh(geometry, this.moonMaterial);
    this.moonMesh.rotation.y = -Math.PI / 2; // prime meridian facing camera
    this.moonMesh.updateMatrix();

    // Store realtime default astronomical orientation
    this.defaultQuaternion = new THREE.Quaternion().copy(this.moonMesh.quaternion);

    this.orientationGroup.add(this.moonMesh);

    this.loadTextures(tier);
  }

  /**
   * Desktop Wallpaper Only:
   * Subtle blurred outer glow hugging the brightest sunlit limb of the moon,
   * while keeping the shadow/terminator side completely clear so it maintains
   * its gradual fade out into the background.
   */
  setupLimbGlow() {
    const planeSize = this.moonRadius * 3.1;
    const geometry = new THREE.PlaneGeometry(planeSize, planeSize);

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uSunDirection: this.uniforms.uSunDirection,
        uDayProgress: this.uniforms.uDayProgress,
        uIllumination: this.uniforms.uIllumination,
        uMoonCenter: this.uniforms.uMoonCenter,
        uMoonRadius: this.uniforms.uMoonRadius
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPosition.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDirection;
        uniform float uDayProgress;
        uniform float uIllumination;
        uniform vec3 uMoonCenter;
        uniform float uMoonRadius;
        varying vec3 vWorldPos;

        // Interleaved gradient noise for 1-LSB dithering (prevents 8-bit banding on solid skies)
        float ign(vec2 p) {
          return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
        }

        void main() {
          vec3 ro = cameraPosition - uMoonCenter;
          vec3 rd = normalize(vWorldPos - cameraPosition);

          // Exact closest point along view ray to the moon's center
          float t = max(0.0, -dot(ro, rd));
          vec3 closest = ro + rd * t;
          float dist = length(closest);
          float r = dist / uMoonRadius;

          // Keep glow strictly on and just outside the limb
          if (r < 0.96 || r > 1.42) discard;

          // True silhouette surface normal tilted slightly toward the camera by arcsin(R/d)
          float camDist = length(ro);
          float sinTheta = clamp(uMoonRadius / max(camDist, uMoonRadius + 0.001), 0.0, 0.99);
          float cosTheta = sqrt(max(0.0, 1.0 - sinTheta * sinTheta));
          vec3 limbRadial = normalize(closest);
          vec3 toCam = normalize(ro);
          vec3 limbNormal = normalize(limbRadial * cosTheta + toCam * sinTheta);

          vec3 sunDir = normalize(uSunDirection);
          float sunDot = dot(limbNormal, sunDir);

          // Concentrate glow on the brightest sunlit edge; zero on the dark side
          // Full moon adds a soft uniform lift as illumination approaches 1.0
          float fullMoonLift = smoothstep(0.92, 1.0, uIllumination) * 0.55;
          float brightMask = smoothstep(0.04, 0.72, sunDot);
          brightMask = clamp(brightMask + fullMoonLift * smoothstep(-0.1, 0.3, sunDot), 0.0, 1.0);
          // Accentuate the brightest peak slightly while preserving smooth falloff
          brightMask = pow(brightMask, 1.35);

          // Tight Gaussian-like blurred halo right along the outer limb
          float edgeDist = max(0.0, r - 0.994);
          float innerFade = smoothstep(0.965, 0.998, r);
          float outerBlur = exp(-edgeDist * 24.0) * 0.72 + exp(-edgeDist * 9.5) * 0.28;
          float outerCut = smoothstep(1.40, 1.04, r);

          float intensity = innerFade * outerBlur * outerCut * brightMask;

          // Subtle photographic strength: slightly softer in daytime sky
          float strength = mix(0.30, 0.20, uDayProgress);
          float alpha = clamp(intensity * strength, 0.0, 1.0);

          // Dither 1 LSB to eliminate any visible banding on pure black/solid backgrounds
          float dither = (ign(gl_FragCoord.xy) - 0.5) / 255.0;
          vec3 nightGlow = vec3(0.86, 0.92, 1.0);
          vec3 dayGlow = vec3(0.96, 0.98, 1.0);
          vec3 glowColor = mix(nightGlow, dayGlow, uDayProgress);

          alpha = clamp(alpha + dither, 0.0, 1.0);
          if (alpha <= 0.0005) discard;

          gl_FragColor = vec4(glowColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    this.limbGlowMesh = new THREE.Mesh(geometry, material);
    this.limbGlowMesh.renderOrder = -1;
    this.orientationGroup.add(this.limbGlowMesh);
  }

  loadTextures(tier) {
    this.textureLoader.load(tier.color, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = Math.min(this.renderer.capabilities.getMaxAnisotropy(), 8);
      this.moonMaterial.map = tex;
      this.moonMaterial.needsUpdate = true;
    });

    this.textureLoader.load(tier.normal, (tex) => {
      tex.anisotropy = Math.min(this.renderer.capabilities.getMaxAnisotropy(), 8);
      this.moonMaterial.normalMap = tex;
      this.moonMaterial.normalScale.set(0.9, 0.9);
      this.moonMaterial.needsUpdate = true;
    });
  }

  /**
   * User spinning the moon:
   * STRICTLY rotates left / right around the screen's world vertical axis (0, 1, 0).
   * Transforms the world axis into the parent's frame to eliminate any vertical up/down wobble.
   * The sunlight vector remains fixed in space, so the astronomical phase/terminator stays stationary!
   */
  spinMoonHorizontal(deltaX) {
    if (!this.moonMesh) return;
    const worldUp = new THREE.Vector3(0, 1, 0);

    if (this.orientationGroup) {
      // Invert orientationGroup's rotation to map world vertical axis into moonMesh's parent frame
      const parentInvQuat = this.orientationGroup.quaternion.clone().invert();
      const axisInParent = worldUp.applyQuaternion(parentInvQuat);
      const qRot = new THREE.Quaternion().setFromAxisAngle(axisInParent, deltaX);
      this.moonMesh.quaternion.premultiply(qRot);
    } else {
      this.moonMesh.rotateOnWorldAxis(worldUp, deltaX);
    }
  }

  /**
   * Smoothly return to the realtime astronomical orientation (slerp back to defaultQuaternion)
   * @param {number} speed Slerp factor per frame (e.g. deltaTime * 2.2)
   * @returns {boolean} True when arrived at realtime state
   */
  returnToRealtime(speed = 0.05) {
    if (!this.moonMesh || !this.defaultQuaternion) return true;
    this.moonMesh.quaternion.slerp(this.defaultQuaternion, speed);
    const angle = this.moonMesh.quaternion.angleTo(this.defaultQuaternion);
    if (angle < 0.002) {
      this.moonMesh.quaternion.copy(this.defaultQuaternion);
      return true;
    }
    return false;
  }

  isAtRealtime() {
    if (!this.moonMesh || !this.defaultQuaternion) return true;
    return this.moonMesh.quaternion.angleTo(this.defaultQuaternion) < 0.002;
  }

  /**
   * Update astronomical lighting & bright limb tilt
   */
  toggleFullMoon() {
    this.forceFullMoon = !this.forceFullMoon;
    if (this.currentLunarState) {
      this.updateLunarState(this.currentLunarState);
    }
    return this.forceFullMoon;
  }

  /**
   * Update astronomical lighting & phase orientation
   */
  updateLunarState(lunarState) {
    this.currentLunarState = lunarState;
    if (!lunarState) return;

    let sv = lunarState.sunLightVector;
    let illumFraction = lunarState.illuminationFraction;

    if (this.forceFullMoon) {
      sv = { x: 0, y: 0, z: 1 };
      illumFraction = 1.0;
    }

    // 1. Position sunlight vector matching solar elongation
    const dist = 30.0;
    if (this.sunLight) {
      this.sunLight.position.set(sv.x * dist, sv.y * dist, sv.z * dist);
    }

    // Update shared shader uniforms directly (works before and after shader compilation)
    this.uniforms.uIllumination.value = illumFraction;
    this.uniforms.uSunDirection.value.set(sv.x, sv.y, sv.z).normalize();

    // 2. Unlit side is kept completely dark & invisible
    if (this.earthshineLight) {
      this.earthshineLight.intensity = 0.0;
    }

    // 3. Align Moon rotational polar axis (subtle optical libration tilt)
    this.targetTiltZ = (lunarState.librations && lunarState.librations.axisAngle) ? lunarState.librations.axisAngle : 0;
  }

  /**
   * Smooth Day -> Sunset -> Twilight -> Night Atmosphere Transition
   * @param {number} dayProgress 0.0 = Full Night Black, 1.0 = Full Day Blue, intermediate = Sunset/Twilight
   */
  updateDayNightAtmosphere(dayProgress) {
    this.dayProgress = Math.max(0, Math.min(1, dayProgress));
    this.uniforms.uDayProgress.value = this.dayProgress;

    const skyNight = new THREE.Color(0x02050b);
    const skyDay = new THREE.Color(0x7285b9); // #7285b9 serene mid-sky blue matching Artboard 1
    this.uniforms.uSkyScatter.value.copy(skyNight).lerp(skyDay, this.dayProgress);

    // Lunar regolith surface tint:
    const lunarNightColor = new THREE.Color(0xffffff);
    const lunarDayColor = new THREE.Color(0xffffff);
    if (this.moonMaterial) {
      this.moonMaterial.color.copy(lunarNightColor).lerp(lunarDayColor, this.dayProgress);

      const normalScaleNight = 0.95;
      const normalScaleDay = 0.85;
      const currentNormalScale = THREE.MathUtils.lerp(normalScaleNight, normalScaleDay, this.dayProgress);
      this.moonMaterial.normalScale.set(currentNormalScale, currentNormalScale);
    }

    // Ambient light:
    const ambientNight = new THREE.Color(0x06090f);
    const ambientDay = new THREE.Color(0x8fa8d6);
    if (this.ambientLight) {
      this.ambientLight.color.copy(ambientNight).lerp(ambientDay, this.dayProgress);
      this.ambientLight.intensity = THREE.MathUtils.lerp(0.06, 0.65, this.dayProgress);
    }

    // Sunlight intensity
    if (this.sunLight) {
      this.sunLight.intensity = THREE.MathUtils.lerp(3.6, 3.4, this.dayProgress);
    }
  }

  updateCameraFraming(aspect) {
    if (!this.camera) return;
    if (aspect < 0.65) {
      // Tall vertical portrait (e.g. 9:16 or 1080x1920)
      this.camera.position.set(0, 0, 8.6);
      if (this.orientationGroup) this.orientationGroup.position.set(0, 0.28, 0);
    } else if (aspect < 1.0) {
      this.camera.position.set(0, 0, 8.4);
      if (this.orientationGroup) this.orientationGroup.position.set(0, 0.2, 0);
    } else {
      this.camera.position.set(0, 0, 7.8);
      if (this.orientationGroup) this.orientationGroup.position.set(0, 0, 0);
    }
  }

  onWindowResize() {
    this.width = this.container.clientWidth || window.innerWidth;
    this.height = this.container.clientHeight || window.innerHeight;
    const aspect = this.width / this.height;

    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1 ? 48 : 42;
    this.updateCameraFraming(aspect);
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(this.width, this.height);
  }

  render(deltaTime = 0.016) {
    // Smoothly tilt orientation group to match local sky zenith angle
    if (this.orientationGroup) {
      this.orientationGroup.rotation.z = THREE.MathUtils.lerp(
        this.orientationGroup.rotation.z,
        this.targetTiltZ,
        0.06
      );
      if (this.limbGlowMesh) {
        this.uniforms.uMoonCenter.value.copy(this.orientationGroup.position);
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}
