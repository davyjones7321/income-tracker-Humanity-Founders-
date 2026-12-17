/* eslint-disable */
/**
 * Nemo 3D scene runtime.
 *
 * Deliberately framework-free and import-free. The exact same file is imported
 * directly by the web renderer (`*.web.tsx`) and bundled by
 * `scripts/build-scene-bundle.mjs` into the string that runs inside the native
 * WebView. It never imports `three`: the namespace is handed in by the caller so
 * one implementation serves both environments.
 *
 * Factory signature:
 *   createNemoScene(THREE, canvas, options) => controller
 *   createOrbScene(THREE, canvas, options)  => controller
 *   createRingScene(THREE, canvas, options) => controller
 *
 * Every controller exposes the same surface (no-ops where a scene has no use
 * for a method):
 *   { setMood, setProgress, setAllocation, setInteractive, poke, resize, dispose }
 *
 * `options` may carry `onTap` (a function) which fires on a short tap.
 */

var TAU = Math.PI * 2;

/* ------------------------------------------------------------------ utils */

function clamp(value, min, max) {
  if (!isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}

function clamp01(value) {
  return clamp(value, 0, 1);
}

/** Frame-rate independent exponential smoothing. */
function damp(current, target, lambda, delta) {
  return current + (target - current) * (1 - Math.exp(-lambda * delta));
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function nowMs() {
  if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function pixelRatio() {
  var ratio = typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1;
  return clamp(ratio, 1, 2);
}

/* --------------------------------------------------------- shared plumbing */

function createRenderer(THREE, canvas) {
  var renderer = new THREE.WebGLRenderer({
    canvas: canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);
  if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }
  // Neutral keeps the brand teal saturated while still rolling off highlights.
  renderer.toneMapping = THREE.NeutralToneMapping !== undefined ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.setPixelRatio(pixelRatio());
  renderer.localClippingEnabled = true;
  return renderer;
}

/** Soft radial white sprite used for glows, shadows and point particles. */
function makeGlowTexture(THREE) {
  try {
    if (typeof document === 'undefined') return null;
    var size = 128;
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    var grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.38, 'rgba(255,255,255,0.42)');
    grad.addColorStop(0.72, 'rgba(255,255,255,0.1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    var texture = new THREE.CanvasTexture(canvas);
    if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  } catch (error) {
    return null;
  }
}

/**
 * Tiny procedural "warm paper studio" environment so glass and clearcoat have
 * something to reflect. Returns a WebGLRenderTarget (dispose it) or null.
 */
function makeStudioEnvironment(THREE, renderer) {
  try {
    if (typeof document === 'undefined' || !THREE.PMREMGenerator) return null;
    var width = 64;
    var height = 32;
    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    var grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.4, '#FFFCF8');
    grad.addColorStop(0.72, '#E6FAF7');
    grad.addColorStop(1, '#EFE6FF');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.ellipse(width * 0.26, height * 0.26, width * 0.14, height * 0.12, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,201,183,0.35)';
    ctx.beginPath();
    ctx.ellipse(width * 0.78, height * 0.74, width * 0.18, height * 0.14, 0, 0, TAU);
    ctx.fill();

    var texture = new THREE.CanvasTexture(canvas);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace;
    var pmrem = new THREE.PMREMGenerator(renderer);
    var target = pmrem.fromEquirectangular(texture);
    texture.dispose();
    pmrem.dispose();
    return target;
  } catch (error) {
    return null;
  }
}

function disposeMaterial(material) {
  if (!material) return;
  var keys = ['map', 'alphaMap', 'normalMap', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'envMap', 'gradientMap', 'lightMap', 'aoMap'];
  for (var i = 0; i < keys.length; i++) {
    var texture = material[keys[i]];
    if (texture && typeof texture.dispose === 'function') texture.dispose();
  }
  if (typeof material.dispose === 'function') material.dispose();
}

function disposeObject(root) {
  if (!root) return;
  root.traverse(function (object) {
    if (object.geometry && typeof object.geometry.dispose === 'function') object.geometry.dispose();
    if (object.material) {
      if (Array.isArray(object.material)) {
        for (var i = 0; i < object.material.length; i++) disposeMaterial(object.material[i]);
      } else {
        disposeMaterial(object.material);
      }
    }
  });
}

/**
 * Pointer/touch drag-to-rotate with inertia, and short-tap detection.
 * Reads the raw canvas element so it behaves identically for a DOM canvas and
 * for a canvas inside the WebView (where the platform forwards touches).
 */
function createRotationControl(canvas, options) {
  var opts = options || {};
  var control = {
    enabled: opts.enabled !== false,
    x: 0,
    y: 0,
    targetX: 0,
    targetY: 0,
    glideX: 0,
    glideY: 0,
    idle: 0,
    maxX: opts.maxX !== undefined ? opts.maxX : 0.5,
    onTap: opts.onTap || null,
  };

  var pressed = false;
  var startX = 0;
  var startY = 0;
  var lastX = 0;
  var lastY = 0;
  var startTime = 0;
  var travelled = 0;

  function begin(x, y) {
    if (!control.enabled) return;
    pressed = true;
    startX = x;
    startY = y;
    lastX = x;
    lastY = y;
    startTime = nowMs();
    travelled = 0;
    control.glideX = 0;
    control.glideY = 0;
    control.idle = 0;
  }

  function move(x, y) {
    if (!pressed) return;
    var dx = x - lastX;
    var dy = y - lastY;
    lastX = x;
    lastY = y;
    travelled += Math.abs(dx) + Math.abs(dy);
    control.targetY += dx * 0.0085;
    control.targetX = clamp(control.targetX + dy * 0.006, -control.maxX, control.maxX);
    control.glideY = clamp(dx * 0.06, -1.8, 1.8);
    control.glideX = clamp(dy * 0.04, -1.2, 1.2);
    control.idle = 0;
  }

  function end() {
    if (!pressed) return;
    pressed = false;
    var elapsed = nowMs() - startTime;
    if (travelled < 6 && elapsed < 250) {
      control.glideX = 0;
      control.glideY = 0;
      if (typeof control.onTap === 'function') control.onTap();
    }
    control.idle = 0;
  }

  function onPointerDown(event) {
    begin(event.clientX, event.clientY);
    if (canvas.setPointerCapture && event.pointerId !== undefined) {
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch (error) {}
    }
  }
  function onPointerMove(event) {
    move(event.clientX, event.clientY);
  }
  function onPointerUp() {
    end();
  }
  function onTouchStart(event) {
    var touch = event.touches && event.touches[0];
    if (!touch) return;
    begin(touch.clientX, touch.clientY);
  }
  function onTouchMove(event) {
    var touch = event.touches && event.touches[0];
    if (!touch) return;
    if (event.cancelable) event.preventDefault();
    move(touch.clientX, touch.clientY);
  }
  function onTouchEnd() {
    end();
  }

  var hasPointer = typeof window !== 'undefined' && 'PointerEvent' in window;
  var surface = canvas;
  var host = typeof window !== 'undefined' ? window : canvas;

  if (hasPointer) {
    surface.addEventListener('pointerdown', onPointerDown, { passive: true });
    host.addEventListener('pointermove', onPointerMove, { passive: true });
    host.addEventListener('pointerup', onPointerUp, { passive: true });
    host.addEventListener('pointercancel', onPointerUp, { passive: true });
  } else {
    surface.addEventListener('touchstart', onTouchStart, { passive: true });
    host.addEventListener('touchmove', onTouchMove, { passive: false });
    host.addEventListener('touchend', onTouchEnd, { passive: true });
    host.addEventListener('touchcancel', onTouchEnd, { passive: true });
  }

  control.update = function (delta) {
    if (pressed) {
      control.idle = 0;
    } else {
      control.idle += delta;
      if (Math.abs(control.glideY) > 0.002 || Math.abs(control.glideX) > 0.002) {
        control.targetY += control.glideY * delta;
        control.targetX = clamp(control.targetX + control.glideX * delta, -control.maxX, control.maxX);
        control.glideY *= Math.exp(-5.5 * delta);
        control.glideX *= Math.exp(-5.5 * delta);
      } else if (control.idle > 1.2) {
        control.targetY = damp(control.targetY, 0, 1.5, delta);
        control.targetX = damp(control.targetX, 0, 1.5, delta);
      }
    }
    control.x = damp(control.x, control.targetX, 11, delta);
    control.y = damp(control.y, control.targetY, 11, delta);
  };

  control.setEnabled = function (value) {
    control.enabled = !!value;
    if (!control.enabled) {
      pressed = false;
      control.glideX = 0;
      control.glideY = 0;
    }
  };

  control.reset = function () {
    control.targetX = 0;
    control.targetY = 0;
    control.glideX = 0;
    control.glideY = 0;
  };

  control.dispose = function () {
    if (hasPointer) {
      surface.removeEventListener('pointerdown', onPointerDown);
      host.removeEventListener('pointermove', onPointerMove);
      host.removeEventListener('pointerup', onPointerUp);
      host.removeEventListener('pointercancel', onPointerUp);
    } else {
      surface.removeEventListener('touchstart', onTouchStart);
      host.removeEventListener('touchmove', onTouchMove);
      host.removeEventListener('touchend', onTouchEnd);
      host.removeEventListener('touchcancel', onTouchEnd);
    }
  };

  return control;
}

function fitRenderer(renderer, camera, canvas) {
  var width = canvas.clientWidth || canvas.width || 0;
  var height = canvas.clientHeight || canvas.height || 0;
  if (width <= 0 || height <= 0) return;
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

/* ------------------------------------------------------- Nemo the mascot */

var NEMO_TEAL = 0x00c9b7;
var NEMO_TEAL_DEEP = 0x00786c;
var NEMO_TEAL_SOFT = 0x8fe9df;
var NEMO_BELLY = 0xd8fbf4;
var NEMO_LAVENDER = 0x8b5cf6;
var NEMO_AMBER = 0xf59e0b;
var NEMO_CORAL = 0xef4444;
var NEMO_INK = 0x0e1626;

/**
 * Per-mood animation targets. Everything is damped toward these numbers so
 * switching moods is always smooth, never a hard cut.
 */
var NEMO_MOODS = {
  idle: {
    key: 2.4,
    rim: NEMO_TEAL,
    rimIntensity: 1.7,
    bob: 0.05,
    bobSpeed: 1.5,
    bounce: 0,
    tiltZ: 0,
    tiltX: 0,
    smile: 1,
    frown: 0,
    mouthOpen: 0,
    dots: 0,
    spin: 0,
    confetti: 0,
    eyeCurve: 0,
    eyeUp: 0,
    blinkEvery: 3.6,
    blinkLength: 0.17,
    haloOpacity: 0.85,
  },
  happy: {
    key: 2.75,
    rim: 0x7bf3df,
    rimIntensity: 2.2,
    bob: 0.055,
    bobSpeed: 2.4,
    bounce: 0.1,
    tiltZ: 0,
    tiltX: -0.05,
    smile: 1.2,
    frown: 0,
    mouthOpen: 0.25,
    dots: 0,
    spin: 0,
    confetti: 0,
    eyeCurve: 1,
    eyeUp: 0.35,
    blinkEvery: 2.8,
    blinkLength: 0.15,
    haloOpacity: 1,
  },
  thinking: {
    key: 2.1,
    rim: 0xb69cff,
    rimIntensity: 1.6,
    bob: 0.035,
    bobSpeed: 0.9,
    bounce: 0,
    tiltZ: 0.2,
    tiltX: 0.03,
    smile: 0.45,
    frown: 0,
    mouthOpen: 0,
    dots: 1,
    spin: 0,
    confetti: 0,
    eyeCurve: 0,
    eyeUp: 1,
    blinkEvery: 4.4,
    blinkLength: 0.2,
    haloOpacity: 0.9,
  },
  talking: {
    key: 2.45,
    rim: NEMO_TEAL,
    rimIntensity: 1.9,
    bob: 0.04,
    bobSpeed: 1.8,
    bounce: 0,
    tiltZ: 0.03,
    tiltX: 0,
    smile: 1,
    frown: 0,
    mouthOpen: 0.8,
    dots: 0,
    spin: 0,
    confetti: 0,
    eyeCurve: 0.2,
    eyeUp: 0,
    blinkEvery: 3.2,
    blinkLength: 0.16,
    haloOpacity: 0.9,
  },
  celebrating: {
    key: 3.05,
    rim: 0xffd966,
    rimIntensity: 2.4,
    bob: 0.05,
    bobSpeed: 3.2,
    bounce: 0.2,
    tiltZ: 0,
    tiltX: -0.06,
    smile: 1.25,
    frown: 0,
    mouthOpen: 0.55,
    dots: 0,
    spin: 1,
    confetti: 1,
    eyeCurve: 1,
    eyeUp: 0.5,
    blinkEvery: 2.4,
    blinkLength: 0.14,
    haloOpacity: 1,
  },
  alert: {
    key: 2,
    rim: NEMO_CORAL,
    rimIntensity: 1.9,
    bob: 0.028,
    bobSpeed: 0.8,
    bounce: 0,
    tiltZ: -0.1,
    tiltX: 0.17,
    smile: 0,
    frown: 1,
    mouthOpen: 0,
    dots: 0,
    spin: 0,
    confetti: 0,
    eyeCurve: 0,
    eyeUp: -0.3,
    blinkEvery: 6.5,
    blinkLength: 0.3,
    haloOpacity: 0.55,
  },
};

export function createNemoScene(THREE, canvas, options) {
  var opts = options || {};
  var renderer = createRenderer(THREE, canvas);
  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(35, 1, 0.1, 60);
  camera.position.set(0, 0.16, 5.7);
  camera.lookAt(0, 0, 0);

  var env = makeStudioEnvironment(THREE, renderer);
  if (env) scene.environment = env.texture;
  var glowTexture = makeGlowTexture(THREE);

  /* ---- groups: root = drag, bob = vertical, character = breathing/tilt ---- */
  var root = new THREE.Group();
  var bob = new THREE.Group();
  var character = new THREE.Group();
  var spinGroup = new THREE.Group();
  root.add(bob);
  bob.add(character);
  character.add(spinGroup);
  scene.add(root);

  var materials = [];
  function track(material) {
    materials.push(material);
    return material;
  }

  /* ---- body ------------------------------------------------------------- */
  var bodyMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: NEMO_TEAL,
      roughness: 0.3,
      metalness: 0.02,
      clearcoat: 0.65,
      clearcoatRoughness: 0.24,
      sheen: 0.5,
      sheenColor: new THREE.Color(0x9cfff0),
      sheenRoughness: 0.7,
      envMapIntensity: 0.9,
    }),
  );
  var body = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), bodyMaterial);
  body.scale.set(1, 0.94, 0.92);
  spinGroup.add(body);

  var bellyMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: NEMO_BELLY,
      roughness: 0.5,
      metalness: 0,
      clearcoat: 0.3,
      clearcoatRoughness: 0.5,
      envMapIntensity: 0.6,
    }),
  );
  var belly = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), bellyMaterial);
  belly.scale.set(0.54, 0.32, 0.28);
  belly.position.set(0, -0.58, 0.5);
  spinGroup.add(belly);

  /* ---- translucent fins ------------------------------------------------- */
  var finMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: NEMO_TEAL_SOFT,
      roughness: 0.12,
      metalness: 0,
      transparent: true,
      opacity: 0.55,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      side: THREE.DoubleSide,
      depthWrite: false,
      envMapIntensity: 1.2,
    }),
  );

  var fins = [];
  [-1, 1].forEach(function (side) {
    var fin = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), finMaterial);
    fin.scale.set(0.1, 0.32, 0.44);
    fin.position.set(0.86 * side, 0.02, -0.04);
    fin.rotation.z = 0.34 * side;
    fin.rotation.y = -0.25 * side;
    spinGroup.add(fin);
    fins.push(fin);
  });

  // little crest fin on top, tilted back
  var crest = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), finMaterial);
  crest.scale.set(0.07, 0.24, 0.3);
  crest.position.set(0, 0.94, -0.16);
  crest.rotation.x = -0.45;
  spinGroup.add(crest);
  fins.push(crest);

  /* ---- tail ------------------------------------------------------------- */
  var tailGroup = new THREE.Group();
  tailGroup.position.set(0, -0.04, -0.78);
  var tail = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), bodyMaterial);
  tail.scale.set(0.3, 0.34, 0.42);
  tailGroup.add(tail);
  var tailFan = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), finMaterial);
  tailFan.scale.set(0.42, 0.3, 0.06);
  tailFan.position.set(0, 0.02, -0.34);
  tailFan.rotation.z = 0.2;
  tailGroup.add(tailFan);
  spinGroup.add(tailGroup);

  /* ---- eyes ------------------------------------------------------------- */
  var scleraMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.08,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.3,
    }),
  );
  var irisMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: NEMO_INK,
      roughness: 0.05,
      metalness: 0.15,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.4,
    }),
  );
  var sparkMaterial = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));

  var scleraGeometry = new THREE.SphereGeometry(0.3, 32, 24);
  var irisGeometry = new THREE.SphereGeometry(0.168, 28, 20);
  var sparkGeometry = new THREE.SphereGeometry(0.062, 16, 12);
  var sparkSmallGeometry = new THREE.SphereGeometry(0.03, 12, 8);

  var eyes = [];
  [-1, 1].forEach(function (side) {
    var group = new THREE.Group();
    group.position.set(0.33 * side, 0.2, 0.66);
    group.rotation.y = -0.16 * side;

    var sclera = new THREE.Mesh(scleraGeometry, scleraMaterial);
    group.add(sclera);

    var iris = new THREE.Mesh(irisGeometry, irisMaterial);
    iris.position.set(0.02 * side, 0, 0.155);
    iris.scale.set(1, 1, 0.86);
    group.add(iris);

    var spark = new THREE.Mesh(sparkGeometry, sparkMaterial);
    spark.position.set(0.07 * side, 0.09, 0.27);
    group.add(spark);

    var sparkSmall = new THREE.Mesh(sparkSmallGeometry, sparkMaterial);
    sparkSmall.position.set(-0.05 * side, -0.06, 0.28);
    group.add(sparkSmall);

    spinGroup.add(group);
    eyes.push({ group: group, iris: iris, side: side, baseY: 0, baseX: 0.02 * side });
  });

  /* ---- mouth ------------------------------------------------------------ */
  var mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, -0.24, 0.85);
  var mouthMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0a3b39,
      roughness: 0.35,
      metalness: 0,
      clearcoat: 0.7,
      clearcoatRoughness: 0.15,
    }),
  );
  var mouth = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.03, 12, 32, Math.PI), mouthMaterial);
  mouthGroup.add(mouth);
  mouthGroup.rotation.z = Math.PI;
  mouthGroup.rotation.x = -0.1;
  spinGroup.add(mouthGroup);

  /* ---- orbital halo ----------------------------------------------------- */
  var halo = new THREE.Group();
  halo.rotation.x = 1.18;
  halo.rotation.z = 0.12;
  halo.position.y = 0.02;
  spinGroup.add(halo);

  var haloSpin = new THREE.Group();
  halo.add(haloSpin);

  var ringMaterial = track(
    new THREE.MeshBasicMaterial({
      color: NEMO_TEAL,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
  );
  var ring = new THREE.Mesh(new THREE.TorusGeometry(1.24, 0.011, 8, 128), ringMaterial);
  haloSpin.add(ring);

  var haloGlowMaterial = track(
    new THREE.MeshBasicMaterial({
      color: NEMO_TEAL,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  var haloGlow = new THREE.Mesh(new THREE.TorusGeometry(1.24, 0.075, 8, 96), haloGlowMaterial);
  haloSpin.add(haloGlow);

  var accentMaterial = track(
    new THREE.MeshBasicMaterial({
      color: NEMO_LAVENDER,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  var accent = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.005, 6, 96), accentMaterial);
  accent.rotation.x = 0.5;
  accent.rotation.y = 0.34;
  halo.add(accent);

  /* ---- thinking data dots ---------------------------------------------- */
  var dotMaterial = track(
    new THREE.MeshBasicMaterial({
      color: 0xc8fff7,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  var dotGeometry = new THREE.SphereGeometry(0.038, 12, 8);
  var dataDots = [];
  var DOT_COUNT = 9;
  for (var d = 0; d < DOT_COUNT; d++) {
    var dot = new THREE.Mesh(dotGeometry, dotMaterial);
    dot.visible = false;
    halo.add(dot);
    dataDots.push(dot);
  }

  /* ---- confetti --------------------------------------------------------- */
  var CONFETTI_COUNT = 110;
  var confettiPositions = new Float32Array(CONFETTI_COUNT * 3);
  var confettiColors = new Float32Array(CONFETTI_COUNT * 3);
  var confettiVelocity = new Float32Array(CONFETTI_COUNT * 3);
  var confettiLife = new Float32Array(CONFETTI_COUNT);
  var confettiPalette = [
    new THREE.Color(NEMO_TEAL),
    new THREE.Color(NEMO_TEAL_SOFT),
    new THREE.Color(NEMO_LAVENDER),
    new THREE.Color(NEMO_AMBER),
    new THREE.Color(0xffffff),
  ];
  var confettiGeometry = new THREE.BufferGeometry();
  confettiGeometry.setAttribute('position', new THREE.BufferAttribute(confettiPositions, 3));
  confettiGeometry.setAttribute('color', new THREE.BufferAttribute(confettiColors, 3));
  var confettiMaterial = track(
    new THREE.PointsMaterial({
      size: 0.09,
      map: glowTexture || null,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  var confetti = new THREE.Points(confettiGeometry, confettiMaterial);
  confetti.visible = false;
  confetti.frustumCulled = false;
  scene.add(confetti);

  function respawnConfetti(index) {
    var offset = index * 3;
    confettiPositions[offset] = rand(-0.25, 0.25);
    confettiPositions[offset + 1] = rand(-0.2, 0.35);
    confettiPositions[offset + 2] = rand(-0.2, 0.35);
    var angle = rand(0, TAU);
    var speed = rand(0.7, 2.1);
    confettiVelocity[offset] = Math.cos(angle) * speed;
    confettiVelocity[offset + 1] = rand(0.9, 2.6);
    confettiVelocity[offset + 2] = Math.sin(angle) * speed * 0.7;
    var color = confettiPalette[(Math.random() * confettiPalette.length) | 0];
    confettiColors[offset] = color.r;
    confettiColors[offset + 1] = color.g;
    confettiColors[offset + 2] = color.b;
    confettiLife[index] = rand(0.6, 1.9);
  }

  for (var c = 0; c < CONFETTI_COUNT; c++) respawnConfetti(c);
  confettiGeometry.attributes.color.needsUpdate = true;

  /* ---- soft floor shadow ------------------------------------------------ */
  var shadowMaterial = track(
    new THREE.SpriteMaterial({
      map: glowTexture || null,
      color: 0x1e4a46,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
  );
  var shadow = new THREE.Sprite(shadowMaterial);
  shadow.scale.set(2.6, 0.85, 1);
  shadow.position.set(0, -1.16, -0.3);
  scene.add(shadow);

  /* ---- lights ----------------------------------------------------------- */
  var ambient = new THREE.AmbientLight(0xfff6ea, 0.55);
  var hemi = new THREE.HemisphereLight(0xe6faf7, 0xf3efff, 0.55);
  var keyLight = new THREE.DirectionalLight(0xfff1de, 2.4);
  keyLight.position.set(2.8, 3.6, 3.4);
  var rimLight = new THREE.DirectionalLight(NEMO_TEAL, 1.7);
  rimLight.position.set(-3.2, 1.4, -2.6);
  var fillLight = new THREE.DirectionalLight(NEMO_LAVENDER, 0.7);
  fillLight.position.set(-2.4, -1.2, 2.4);
  scene.add(ambient);
  scene.add(hemi);
  scene.add(keyLight);
  scene.add(rimLight);
  scene.add(fillLight);

  /* ---- animation state -------------------------------------------------- */
  var target = NEMO_MOODS.idle;
  var state = {
    key: target.key,
    rimIntensity: target.rimIntensity,
    bob: target.bob,
    bobSpeed: target.bobSpeed,
    bounce: target.bounce,
    tiltZ: target.tiltZ,
    tiltX: target.tiltX,
    smile: target.smile,
    frown: target.frown,
    mouthOpen: target.mouthOpen,
    dots: target.dots,
    spin: target.spin,
    confetti: target.confetti,
    eyeCurve: target.eyeCurve,
    eyeUp: target.eyeUp,
    blinkEvery: target.blinkEvery,
    blinkLength: target.blinkLength,
    haloOpacity: target.haloOpacity,
  };
  var rimColor = new THREE.Color(target.rim);
  var rimTargetColor = new THREE.Color(target.rim);

  function stepState(delta) {
    var lambda = 4.5;
    state.key = damp(state.key, target.key, lambda, delta);
    state.rimIntensity = damp(state.rimIntensity, target.rimIntensity, lambda, delta);
    state.bob = damp(state.bob, target.bob, lambda, delta);
    state.bobSpeed = damp(state.bobSpeed, target.bobSpeed, lambda, delta);
    state.bounce = damp(state.bounce, target.bounce, lambda, delta);
    state.tiltZ = damp(state.tiltZ, target.tiltZ, lambda, delta);
    state.tiltX = damp(state.tiltX, target.tiltX, lambda, delta);
    state.smile = damp(state.smile, target.smile, lambda, delta);
    state.frown = damp(state.frown, target.frown, lambda, delta);
    state.mouthOpen = damp(state.mouthOpen, target.mouthOpen, lambda, delta);
    state.dots = damp(state.dots, target.dots, lambda, delta);
    state.spin = damp(state.spin, target.spin, 3, delta);
    state.confetti = damp(state.confetti, target.confetti, 3, delta);
    state.eyeCurve = damp(state.eyeCurve, target.eyeCurve, lambda, delta);
    state.eyeUp = damp(state.eyeUp, target.eyeUp, lambda, delta);
    state.blinkEvery = damp(state.blinkEvery, target.blinkEvery, 2, delta);
    state.blinkLength = damp(state.blinkLength, target.blinkLength, 4, delta);
    state.haloOpacity = damp(state.haloOpacity, target.haloOpacity, lambda, delta);
    rimColor.lerp(rimTargetColor, 1 - Math.exp(-lambda * delta));
  }

  var rotation = createRotationControl(canvas, {
    enabled: opts.interactive !== false,
    maxX: 0.5,
    onTap: function () {
      poke();
      if (typeof opts.onTap === 'function') opts.onTap();
    },
  });

  var elapsed = 0;
  var lastTime = 0;
  var started = false;
  var blinkTimer = -1;
  var nextBlink = rand(1.4, 3.4);
  var pokeTime = 0;
  var pokeSmile = 0;
  var bouncePhase = 0;

  function poke() {
    pokeTime = 0.9;
    pokeSmile = 1;
  }

  function tick(timeMs) {
    var time = timeMs * 0.001;
    if (!started) {
      started = true;
      lastTime = time;
    }
    var delta = time - lastTime;
    lastTime = time;
    if (!(delta > 0)) delta = 0;
    if (delta > 0.05) delta = 0.05;
    elapsed += delta;

    stepState(delta);

    if (pokeTime > 0) pokeTime = Math.max(0, pokeTime - delta);
    pokeSmile = damp(pokeSmile, 0, 2.2, delta);

    rotation.update(delta);
    root.rotation.y = rotation.y;
    root.rotation.x = rotation.x;

    /* vertical bob, bounce, poke hop */
    bouncePhase += delta * (4.2 + state.bounce * 8);
    var bobY = Math.sin(elapsed * state.bobSpeed) * state.bob;
    var bounceY = Math.abs(Math.sin(bouncePhase)) * state.bounce;
    var pokeHop = pokeTime > 0 ? Math.abs(Math.sin(pokeTime * 13)) * pokeTime * 0.17 : 0;
    bob.position.y = bobY + bounceY + pokeHop;

    /* breathing and cartoon squash */
    var breath = 1 + Math.sin(elapsed * 1.15) * 0.016;
    var squash = pokeTime * 0.07;
    character.scale.set(breath * (1 + squash), breath * (1 - squash), breath);

    character.rotation.z = state.tiltZ;
    character.rotation.x = state.tiltX + Math.sin(elapsed * 0.7) * 0.012;

    /* celebrating spin, easing back to face front afterwards */
    if (state.spin > 0.01) {
      spinGroup.rotation.y += delta * 2.6 * state.spin;
    } else {
      var wrapped = spinGroup.rotation.y % TAU;
      if (wrapped > Math.PI) wrapped -= TAU;
      if (wrapped < -Math.PI) wrapped += TAU;
      spinGroup.rotation.y = damp(wrapped, 0, 2.4, delta);
    }

    /* blinks */
    if (elapsed >= nextBlink) {
      blinkTimer = 0;
      nextBlink = elapsed + state.blinkEvery * rand(0.75, 1.35);
    }
    var blinkOpen = 1;
    if (blinkTimer >= 0) {
      blinkTimer += delta;
      var blinkProgress = blinkTimer / state.blinkLength;
      if (blinkProgress >= 1) {
        blinkTimer = -1;
      } else {
        blinkOpen = 1 - Math.sin(blinkProgress * Math.PI) * 0.94;
      }
    }

    /* eyes: blink, happy curve, look direction */
    for (var i = 0; i < eyes.length; i++) {
      var eye = eyes[i];
      var openY = clamp(blinkOpen, 0.08, 1);
      var curve = state.eyeCurve;
      eye.group.scale.set(1 + curve * 0.05, openY * (1 - curve * 0.13), 1);
      eye.group.rotation.z = eye.side * 0.16 * curve;
      eye.iris.position.y = damp(eye.iris.position.y, state.eyeUp * 0.055, 8, delta);
      eye.iris.position.x = damp(eye.iris.position.x, eye.baseX + state.tiltZ * 0.06, 8, delta);
    }

    /* mouth: smile <-> frown, talking rhythm, poke grin */
    var smile = Math.max(state.smile, 0);
    var frown = clamp(state.frown, 0, 1);
    var talk = state.mouthOpen * (0.35 + 0.65 * Math.abs(Math.sin(elapsed * 9)));
    var open = clamp(talk + pokeSmile * 0.45, 0, 1.4);
    mouthGroup.rotation.z = Math.PI * (1 - frown);
    var mouthWidth = 0.85 + 0.18 * smile + 0.08 * open;
    var mouthHeight = (0.35 + 0.55 * smile) * (1 - 0.55 * Math.sin(frown * Math.PI)) + open * 0.5;
    mouthGroup.scale.set(mouthWidth, mouthHeight, 1);

    /* halo */
    haloSpin.rotation.z += delta * 0.32;
    ringMaterial.opacity = 0.5 + 0.32 * state.haloOpacity + 0.08 * Math.sin(elapsed * 1.7);
    haloGlowMaterial.opacity = 0.11 + 0.09 * state.haloOpacity + 0.03 * Math.sin(elapsed * 1.1);
    accentMaterial.opacity = 0.28 + 0.12 * Math.sin(elapsed * 0.8 + 1);
    halo.rotation.y = Math.sin(elapsed * 0.5) * 0.1;

    /* thinking data dots */
    var dotsVisible = state.dots > 0.04;
    for (var k = 0; k < dataDots.length; k++) {
      var dotMesh = dataDots[k];
      dotMesh.visible = dotsVisible;
      if (!dotsVisible) continue;
      var angle = (k / dataDots.length) * TAU + elapsed * 0.9;
      var radius = 1.24 + Math.sin(elapsed * 1.6 + k) * 0.03;
      dotMesh.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, Math.sin(elapsed * 2 + k) * 0.06);
      var pulse = 0.55 + 0.45 * Math.sin(elapsed * 3 + k * 1.3);
      dotMesh.scale.setScalar((0.5 + 0.9 * pulse) * state.dots);
    }

    /* confetti burst */
    var confettiActive = state.confetti > 0.05;
    confetti.visible = confettiActive;
    if (confettiActive) {
      for (var p = 0; p < CONFETTI_COUNT; p++) {
        var offset = p * 3;
        if (confettiLife[p] <= 0) respawnConfetti(p);
        confettiLife[p] -= delta;
        confettiVelocity[offset + 1] -= 2.4 * delta;
        confettiPositions[offset] += confettiVelocity[offset] * delta;
        confettiPositions[offset + 1] += confettiVelocity[offset + 1] * delta;
        confettiPositions[offset + 2] += confettiVelocity[offset + 2] * delta;
      }
      confettiGeometry.attributes.position.needsUpdate = true;
      confettiGeometry.attributes.color.needsUpdate = true;
    }

    /* lights */
    keyLight.intensity = state.key;
    rimLight.intensity = state.rimIntensity;
    rimLight.color.copy(rimColor);
    fillLight.intensity = 0.6 + 0.2 * Math.sin(elapsed * 0.9);
    ambient.intensity = 0.5 + 0.05 * Math.sin(elapsed * 0.6);

    /* tail sway and shadow */
    tailGroup.rotation.y = Math.sin(elapsed * 1.4) * 0.16;
    tailGroup.rotation.z = Math.sin(elapsed * 1.1) * 0.05;
    shadowMaterial.opacity = 0.15 - bob.position.y * 0.05;
    shadow.scale.set(2.6 - bob.position.y * 0.7, 0.85 - bob.position.y * 0.2, 1);

    renderer.render(scene, camera);
  }

  /* ---- public controller ------------------------------------------------ */
  fitRenderer(renderer, camera, canvas);
  if (opts.mood) setMood(opts.mood);
  renderer.setAnimationLoop(tick);

  function setMood(mood) {
    if (!mood || !NEMO_MOODS[mood]) return;
    target = NEMO_MOODS[mood];
    rimTargetColor.set(target.rim);
    if (mood === 'celebrating') {
      for (var i = 0; i < CONFETTI_COUNT; i++) {
        respawnConfetti(i);
        confettiLife[i] = rand(0.1, 1.7);
      }
    }
  }

  function setInteractive(value) {
    rotation.setEnabled(value);
  }

  function resize() {
    fitRenderer(renderer, camera, canvas);
  }

  function dispose() {
    renderer.setAnimationLoop(null);
    rotation.dispose();
    disposeObject(scene);
    if (glowTexture) glowTexture.dispose();
    if (env) env.dispose();
    renderer.dispose();
    if (renderer.forceContextLoss) {
      try {
        renderer.forceContextLoss();
      } catch (error) {}
    }
  }

  return {
    kind: 'nemo',
    setMood: setMood,
    setProgress: function () {},
    setAllocation: function () {},
    setInteractive: setInteractive,
    poke: poke,
    resize: resize,
    dispose: dispose,
  };
}

/* ------------------------------------------------------------ Savings orb */

export function createOrbScene(THREE, canvas, options) {
  var opts = options || {};
  var renderer = createRenderer(THREE, canvas);
  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(35, 1, 0.1, 40);
  camera.position.set(0, 0.16, 4.75);
  camera.lookAt(0, 0, 0);

  var env = makeStudioEnvironment(THREE, renderer);
  if (env) scene.environment = env.texture;
  var glowTexture = makeGlowTexture(THREE);

  var LIQUID_RADIUS = 0.86;
  var SURFACE_EMPTY = -0.9;
  var SURFACE_FULL = 0.95;

  var root = new THREE.Group();
  scene.add(root);

  var materials = [];
  function track(material) {
    materials.push(material);
    return material;
  }

  /* ---- glass shell ------------------------------------------------------ */
  var glassMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0,
      roughness: 0.07,
      transmission: 0.68,
      thickness: 0.55,
      ior: 1.42,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      transparent: true,
      opacity: 0.86,
      envMapIntensity: 1.4,
      depthWrite: false,
    }),
  );
  var glass = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), glassMaterial);
  root.add(glass);

  /* ---- liquid ----------------------------------------------------------- */
  var clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), SURFACE_EMPTY);
  var liquidMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0x35e3d2,
      emissive: new THREE.Color(0x0e6e66),
      emissiveIntensity: 0.75,
      roughness: 0.26,
      metalness: 0.05,
      side: THREE.DoubleSide,
      clippingPlanes: [clipPlane],
      envMapIntensity: 0.9,
    }),
  );
  var liquid = new THREE.Mesh(new THREE.SphereGeometry(LIQUID_RADIUS, 48, 32), liquidMaterial);
  root.add(liquid);

  var coreMaterial = track(
    new THREE.MeshBasicMaterial({
      color: 0x9dfff2,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  var core = new THREE.Mesh(new THREE.SphereGeometry(0.36, 24, 18), coreMaterial);
  root.add(core);

  /* ---- meniscus ring ---------------------------------------------------- */
  var meniscusMaterial = track(
    new THREE.MeshBasicMaterial({
      color: 0xdcfff9,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  var meniscus = new THREE.Mesh(new THREE.TorusGeometry(1, 0.016, 8, 72), meniscusMaterial);
  meniscus.rotation.x = Math.PI / 2;
  root.add(meniscus);

  /* ---- orbiting particles ---------------------------------------------- */
  var PARTICLE_COUNT = 22;
  var particlePositions = new Float32Array(PARTICLE_COUNT * 3);
  var particleSeeds = [];
  var particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
  for (var i = 0; i < PARTICLE_COUNT; i++) {
    particleSeeds.push({
      phase: Math.random(),
      rise: rand(0.05, 0.16),
      angle: rand(0, TAU),
      spin: rand(-0.5, 0.5),
      radius: rand(0.35, 0.95),
    });
  }
  var particleMaterial = track(
    new THREE.PointsMaterial({
      size: 0.075,
      map: glowTexture || null,
      color: 0xc9fff6,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  var particles = new THREE.Points(particleGeometry, particleMaterial);
  particles.frustumCulled = false;
  root.add(particles);

  /* ---- base ring, aura, shadow ------------------------------------------ */
  var baseRingMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0x0d8f83,
      roughness: 0.24,
      metalness: 0.45,
      envMapIntensity: 1.1,
    }),
  );
  var baseRing = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.032, 12, 96), baseRingMaterial);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = -1.05;
  root.add(baseRing);

  var baseGlowMaterial = track(
    new THREE.MeshBasicMaterial({
      color: 0x00c9b7,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  var baseGlow = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.11, 8, 72), baseGlowMaterial);
  baseGlow.rotation.x = Math.PI / 2;
  baseGlow.position.y = -1.05;
  root.add(baseGlow);

  var auraMaterial = track(
    new THREE.SpriteMaterial({
      map: glowTexture || null,
      color: 0x00c9b7,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  var aura = new THREE.Sprite(auraMaterial);
  aura.scale.set(3.4, 3.4, 1);
  aura.position.set(0, 0.1, -1.4);
  scene.add(aura);

  var shadowMaterial = track(
    new THREE.SpriteMaterial({
      map: glowTexture || null,
      color: 0x1e4a46,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    }),
  );
  var shadow = new THREE.Sprite(shadowMaterial);
  shadow.scale.set(2.2, 0.6, 1);
  shadow.position.set(0, -1.12, 0);
  scene.add(shadow);

  /* ---- glass specular highlights ---------------------------------------- */
  var sheenMaterial = track(
    new THREE.SpriteMaterial({
      map: glowTexture || null,
      color: 0xffffff,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    }),
  );
  var sheen = new THREE.Sprite(sheenMaterial);
  sheen.scale.set(0.75, 0.55, 1);
  sheen.position.set(-0.36, 0.48, 0.86);
  root.add(sheen);

  var sheenSmallMaterial = track(
    new THREE.SpriteMaterial({
      map: glowTexture || null,
      color: 0xffffff,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    }),
  );
  var sheenSmall = new THREE.Sprite(sheenSmallMaterial);
  sheenSmall.scale.set(0.34, 0.26, 1);
  sheenSmall.position.set(0.44, -0.34, 0.82);
  root.add(sheenSmall);

  /* ---- lights ----------------------------------------------------------- */
  var ambient = new THREE.AmbientLight(0xfff6ea, 0.6);
  var hemi = new THREE.HemisphereLight(0xe6faf7, 0xf3efff, 0.5);
  var keyLight = new THREE.DirectionalLight(0xfff1de, 2.2);
  keyLight.position.set(2.6, 3.4, 3.2);
  var rimLight = new THREE.DirectionalLight(0x00c9b7, 1.5);
  rimLight.position.set(-3, 1.2, -2.4);
  var innerLight = new THREE.PointLight(0x00c9b7, 6, 6, 2);
  innerLight.position.set(0, -0.2, 0);
  scene.add(ambient);
  scene.add(hemi);
  scene.add(keyLight);
  scene.add(rimLight);
  scene.add(innerLight);

  /* ---- animation -------------------------------------------------------- */
  var rotation = createRotationControl(canvas, {
    enabled: opts.interactive !== false,
    maxX: 0.35,
    onTap: function () {
      if (typeof opts.onTap === 'function') opts.onTap();
    },
  });

  var progressTarget = clamp01(opts.progress === undefined ? 0 : opts.progress);
  var progress = progressTarget;
  var surface = SURFACE_EMPTY;
  var elapsed = 0;
  var lastTime = 0;
  var started = false;

  function tick(timeMs) {
    var time = timeMs * 0.001;
    if (!started) {
      started = true;
      lastTime = time;
    }
    var delta = time - lastTime;
    lastTime = time;
    if (!(delta > 0)) delta = 0;
    if (delta > 0.05) delta = 0.05;
    elapsed += delta;

    progress = damp(progress, progressTarget, 3.4, delta);
    var targetSurface = SURFACE_EMPTY + clamp01(progress) * (SURFACE_FULL - SURFACE_EMPTY);
    surface = damp(surface, targetSurface, 5, delta);

    /* sloshing clip plane keeps the liquid below `surface` */
    var wobbleX = Math.sin(elapsed * 1.5) * 0.1;
    var wobbleZ = Math.cos(elapsed * 1.2) * 0.09;
    clipPlane.normal.set(wobbleX, -1, wobbleZ).normalize();
    clipPlane.constant = -clipPlane.normal.y * surface;

    /* meniscus ring hugs the sphere at the current surface height */
    if (Math.abs(surface) < LIQUID_RADIUS - 0.02) {
      var ringRadius = Math.sqrt(Math.max(0.0001, LIQUID_RADIUS * LIQUID_RADIUS - surface * surface));
      meniscus.visible = true;
      meniscus.position.y = surface;
      meniscus.scale.set(ringRadius, ringRadius, 1);
      meniscusMaterial.opacity = 0.45 + 0.25 * Math.sin(elapsed * 2.1);
    } else {
      meniscus.visible = false;
    }

    /* inner glow core */
    core.position.y = surface * 0.45;
    coreMaterial.opacity = 0.2 + 0.32 * clamp01(progress) + 0.05 * Math.sin(elapsed * 1.8);
    innerLight.position.y = surface * 0.5;
    innerLight.intensity = 3 + 5 * clamp01(progress);

    /* particles drifting up through the liquid */
    for (var p = 0; p < PARTICLE_COUNT; p++) {
      var seed = particleSeeds[p];
      var offset = p * 3;
      var cycle = (seed.phase + elapsed * seed.rise) % 1;
      var span = Math.max(0.25, surface + LIQUID_RADIUS);
      var y = clamp(surface - 0.05 - cycle * span, -LIQUID_RADIUS + 0.05, LIQUID_RADIUS - 0.05);
      var maxRadius = Math.sqrt(Math.max(0.0001, LIQUID_RADIUS * LIQUID_RADIUS - y * y));
      var angle = seed.angle + elapsed * seed.spin;
      var radius = maxRadius * seed.radius;
      particlePositions[offset] = Math.cos(angle) * radius;
      particlePositions[offset + 1] = y;
      particlePositions[offset + 2] = Math.sin(angle) * radius;
    }
    particleGeometry.attributes.position.needsUpdate = true;
    particleMaterial.opacity = 0.22 + 0.66 * clamp01(progress);
    particleMaterial.size = 0.055 + 0.04 * clamp01(progress);
    particles.visible = progress > 0.02;

    /* motion */
    rotation.update(delta);
    root.rotation.y = elapsed * 0.22 + rotation.y;
    root.rotation.x = rotation.x * 0.7;
    root.position.y = Math.sin(elapsed * 0.9) * 0.02;

    /* glass sheen and ambient breathing */
    sheenMaterial.opacity = 0.45 + 0.12 * Math.sin(elapsed * 1.3);
    sheenSmallMaterial.opacity = 0.26 + 0.08 * Math.sin(elapsed * 1.7 + 2);
    auraMaterial.opacity = 0.11 + 0.05 * Math.sin(elapsed * 0.8) + 0.09 * clamp01(progress);
    baseGlowMaterial.opacity = 0.1 + 0.05 * Math.sin(elapsed * 1.1);
    ambient.intensity = 0.58 + 0.05 * Math.sin(elapsed * 0.7);

    renderer.render(scene, camera);
  }

  /* ---- public controller ------------------------------------------------ */
  fitRenderer(renderer, camera, canvas);
  renderer.setAnimationLoop(tick);

  function setProgress(value) {
    progressTarget = clamp01(typeof value === 'number' ? value : 0);
  }

  function resize() {
    fitRenderer(renderer, camera, canvas);
  }

  function dispose() {
    renderer.setAnimationLoop(null);
    rotation.dispose();
    disposeObject(scene);
    if (glowTexture) glowTexture.dispose();
    if (env) env.dispose();
    renderer.dispose();
    if (renderer.forceContextLoss) {
      try {
        renderer.forceContextLoss();
      } catch (error) {}
    }
  }

  return {
    kind: 'orb',
    setMood: function () {},
    setProgress: setProgress,
    setAllocation: function () {},
    setInteractive: function (value) {
      rotation.setEnabled(value);
    },
    poke: function () {},
    resize: resize,
    dispose: dispose,
  };
}

/* --------------------------------------------------------- Paycheck ring */

export function createRingScene(THREE, canvas, options) {
  var opts = options || {};
  var renderer = createRenderer(THREE, canvas);
  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(35, 1, 0.1, 40);
  camera.position.set(0, 0.25, 5);
  camera.lookAt(0, 0, 0);

  var env = makeStudioEnvironment(THREE, renderer);
  if (env) scene.environment = env.texture;
  var glowTexture = makeGlowTexture(THREE);

  var RING_RADIUS = 1;
  var RING_TUBE = 0.115;
  var GAP = 0.075;
  var ARC_COLORS = [0x00c9b7, 0x8b5cf6, 0xf59e0b];
  var TILT = -0.34;

  var materials = [];
  function track(material) {
    materials.push(material);
    return material;
  }

  var outer = new THREE.Group();
  var tilt = new THREE.Group();
  var spin = new THREE.Group();
  tilt.rotation.x = TILT;
  outer.add(tilt);
  tilt.add(spin);
  scene.add(outer);

  /* ---- three allocation arcs ------------------------------------------- */
  var arcMeshes = [];
  var arcMaterials = [];
  var arcOrbs = [];
  var arcOrbMaterials = [];
  var orbGeometry = new THREE.SphereGeometry(0.085, 16, 12);

  for (var a = 0; a < 3; a++) {
    var arcMaterial = track(
      new THREE.MeshPhysicalMaterial({
        color: ARC_COLORS[a],
        emissive: new THREE.Color(ARC_COLORS[a]),
        emissiveIntensity: 0.12,
        roughness: 0.28,
        metalness: 0.15,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
        transparent: true,
        opacity: 1,
        envMapIntensity: 1.2,
      }),
    );
    var arcMesh = new THREE.Mesh(new THREE.TorusGeometry(RING_RADIUS, RING_TUBE, 18, 64, 1), arcMaterial);
    spin.add(arcMesh);
    arcMeshes.push(arcMesh);
    arcMaterials.push(arcMaterial);

    var orbMaterial = track(
      new THREE.MeshBasicMaterial({
        color: ARC_COLORS[a],
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    var orb = new THREE.Mesh(orbGeometry, orbMaterial);
    spin.add(orb);
    arcOrbs.push(orb);
    arcOrbMaterials.push(orbMaterial);
  }

  /* ---- central glass core ---------------------------------------------- */
  var coreMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0,
      roughness: 0.06,
      transmission: 0.6,
      thickness: 0.45,
      ior: 1.4,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      envMapIntensity: 1.4,
    }),
  );
  var core = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 24), coreMaterial);
  spin.add(core);

  var coreGlowMaterial = track(
    new THREE.MeshBasicMaterial({
      color: 0x9dfff2,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  var coreGlow = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 16), coreGlowMaterial);
  spin.add(coreGlow);

  var coreLight = new THREE.PointLight(0x00c9b7, 3.2, 5, 2);
  scene.add(coreLight);

  /* ---- thin orbit cage -------------------------------------------------- */
  var cageMaterial = track(
    new THREE.MeshBasicMaterial({
      color: 0xb69cff,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  var cage = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.005, 6, 128), cageMaterial);
  cage.rotation.x = Math.PI / 2;
  tilt.add(cage);

  /* ---- aura + shadow ---------------------------------------------------- */
  var auraMaterial = track(
    new THREE.SpriteMaterial({
      map: glowTexture || null,
      color: 0x00c9b7,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  var aura = new THREE.Sprite(auraMaterial);
  aura.scale.set(3.8, 3.8, 1);
  aura.position.set(0, 0, -1.5);
  scene.add(aura);

  var shadowMaterial = track(
    new THREE.SpriteMaterial({
      map: glowTexture || null,
      color: 0x1e4a46,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
    }),
  );
  var shadow = new THREE.Sprite(shadowMaterial);
  shadow.scale.set(2.8, 0.7, 1);
  shadow.position.set(0, -1.3, 0);
  scene.add(shadow);

  /* ---- lights ----------------------------------------------------------- */
  var ambient = new THREE.AmbientLight(0xfff6ea, 0.65);
  var hemi = new THREE.HemisphereLight(0xe6faf7, 0xf3efff, 0.5);
  var keyLight = new THREE.DirectionalLight(0xfff1de, 2.3);
  keyLight.position.set(2.6, 3.4, 3.2);
  var rimLight = new THREE.DirectionalLight(0x00c9b7, 1.6);
  rimLight.position.set(-3, 1.4, -2.6);
  scene.add(ambient);
  scene.add(hemi);
  scene.add(keyLight);
  scene.add(rimLight);

  /* ---- allocation -> arcs ---------------------------------------------- */
  var shares = [1 / 3, 1 / 3, 1 / 3];
  var dimmed = true;
  var flash = 0;

  function applyAllocation(essentials, savings, spending) {
    var e = Math.max(0, Number(essentials) || 0);
    var s = Math.max(0, Number(savings) || 0);
    var d = Math.max(0, Number(spending) || 0);
    var total = e + s + d;
    dimmed = !(total > 0);
    shares = dimmed ? [1 / 3, 1 / 3, 1 / 3] : [e / total, s / total, d / total];

    var span = TAU - GAP * 3;
    var cursor = 0;
    for (var i = 0; i < 3; i++) {
      var hasShare = dimmed || shares[i] > 0.0005;
      var arcLength = Math.max(0.12, shares[i] * span);
      var segments = Math.max(12, Math.round(arcLength * 46));
      var geometry = new THREE.TorusGeometry(RING_RADIUS, RING_TUBE, 18, segments, arcLength);
      arcMeshes[i].geometry.dispose();
      arcMeshes[i].geometry = geometry;
      arcMeshes[i].rotation.z = cursor;
      arcMeshes[i].visible = hasShare;

      arcMaterials[i].opacity = dimmed ? 0.3 : 1;
      arcMaterials[i].emissiveIntensity = dimmed ? 0.04 : 0.12;

      arcOrbs[i].visible = hasShare;
      arcOrbs[i].position.set(Math.cos(cursor) * RING_RADIUS, Math.sin(cursor) * RING_RADIUS, 0);
      arcOrbMaterials[i].opacity = dimmed ? 0.28 : 0.95;

      cursor += arcLength + GAP;
    }
  }

  applyAllocation(
    opts.essentials === undefined ? 0 : opts.essentials,
    opts.savings === undefined ? 0 : opts.savings,
    opts.spending === undefined ? 0 : opts.spending,
  );

  /* ---- animation -------------------------------------------------------- */
  var rotation = createRotationControl(canvas, {
    enabled: opts.interactive !== false,
    maxX: 0.4,
    onTap: function () {
      if (typeof opts.onTap === 'function') opts.onTap();
    },
  });

  var elapsed = 0;
  var lastTime = 0;
  var started = false;

  function tick(timeMs) {
    var time = timeMs * 0.001;
    if (!started) {
      started = true;
      lastTime = time;
    }
    var delta = time - lastTime;
    lastTime = time;
    if (!(delta > 0)) delta = 0;
    if (delta > 0.05) delta = 0.05;
    elapsed += delta;

    flash = damp(flash, 0, 2.6, delta);

    rotation.update(delta);
    outer.rotation.y = rotation.y;
    outer.rotation.x = rotation.x;

    spin.rotation.y = elapsed * 0.45;
    tilt.rotation.x = TILT + Math.sin(elapsed * 0.55) * 0.05;

    for (var i = 0; i < 3; i++) {
      var pulse = 0.12 + flash * 0.55 + 0.05 * Math.sin(elapsed * 1.4 + i * 1.7);
      arcMaterials[i].emissiveIntensity = dimmed ? 0.04 : pulse;
      var orbPulse = 0.9 + 0.1 * Math.sin(elapsed * 3 + i);
      arcOrbs[i].scale.setScalar(orbPulse * (dimmed ? 0.7 : 1));
    }

    coreGlowMaterial.opacity = 0.4 + 0.14 * Math.sin(elapsed * 1.6);
    coreLight.intensity = 2.6 + 0.8 * Math.sin(elapsed * 1.3);
    cageMaterial.opacity = 0.24 + 0.1 * Math.sin(elapsed * 0.9);
    auraMaterial.opacity = 0.12 + 0.05 * Math.sin(elapsed * 0.8);
    ambient.intensity = 0.62 + 0.05 * Math.sin(elapsed * 0.7);
    shadowMaterial.opacity = 0.09 + 0.02 * Math.sin(elapsed * 0.6);

    renderer.render(scene, camera);
  }

  /* ---- public controller ------------------------------------------------ */
  fitRenderer(renderer, camera, canvas);
  renderer.setAnimationLoop(tick);

  function setAllocation(essentials, savings, spending) {
    var e = Math.max(0, Number(essentials) || 0);
    var s = Math.max(0, Number(savings) || 0);
    var d = Math.max(0, Number(spending) || 0);
    var total = e + s + d;
    var next = total > 0 ? [e / total, s / total, d / total] : [1 / 3, 1 / 3, 1 / 3];
    var changed = 0;
    for (var i = 0; i < 3; i++) changed += Math.abs(next[i] - shares[i]);
    if (changed < 0.004) return;
    applyAllocation(e, s, d);
    flash = 1;
  }

  function resize() {
    fitRenderer(renderer, camera, canvas);
  }

  function dispose() {
    renderer.setAnimationLoop(null);
    rotation.dispose();
    disposeObject(scene);
    if (glowTexture) glowTexture.dispose();
    if (env) env.dispose();
    renderer.dispose();
    if (renderer.forceContextLoss) {
      try {
        renderer.forceContextLoss();
      } catch (error) {}
    }
  }

  return {
    kind: 'ring',
    setMood: function () {},
    setProgress: function () {},
    setAllocation: setAllocation,
    setInteractive: function (value) {
      rotation.setEnabled(value);
    },
    poke: function () {},
    resize: resize,
    dispose: dispose,
  };
}

