/* AIRA procedural 3D character — generated locally at runtime; no GLB or texture files required. */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

(() => {
  "use strict";

  let active = null;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const material = (color, emissive, intensity, metalness, roughness) => new THREE.MeshStandardMaterial({
    color, emissive, emissiveIntensity: intensity, metalness, roughness
  });

  function createCharacter(scene) {
    const root = new THREE.Group();
    scene.add(root);

    const shell = material(0x8a7152, 0x4a3420, 0.12, 0.58, 0.34);
    const shellLight = material(0xcbb58f, 0x49351f, 0.1, 0.42, 0.38);
    const face = material(0xf1dfc4, 0x6c4b2b, 0.07, 0.2, 0.48);
    const hair = material(0x2b2119, 0x24170d, 0.08, 0.28, 0.42);
    const dark = material(0x211a13, 0x100b06, 0.04, 0.12, 0.38);
    const trim = material(0xd2a45f, 0x956021, 0.72, 0.68, 0.24);
    const violet = material(0xe6c58d, 0x94652d, 0.42, 0.48, 0.3);
    const white = material(0xfff8eb, 0xe8c98f, 0.12, 0.08, 0.26);

    function sphere(parent, mat, position, scale, detail = 32) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, detail, Math.max(16, Math.round(detail * 0.72))), mat);
      mesh.position.set(position[0], position[1], position[2]);
      mesh.scale.set(scale[0], scale[1], scale[2]);
      parent.add(mesh);
      return mesh;
    }

    function cylinder(parent, mat, top, bottom, height, position, radial = 32) {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, radial, 1, false), mat);
      mesh.position.set(position[0], position[1], position[2]);
      parent.add(mesh);
      return mesh;
    }

    function tube(parent, points, radius, mat) {
      const curve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(point[0], point[1], point[2])));
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, radius, 8, false), mat);
      parent.add(mesh);
      return mesh;
    }

    // Torso and neck.
    const torso = new THREE.Group();
    root.add(torso);
    sphere(torso, shell, [0, -0.91, 0], [0.78, 0.91, 0.48], 40);
    sphere(torso, shellLight, [0, -0.48, 0.025], [0.76, 0.43, 0.46], 36);
    cylinder(torso, face, 0.25, 0.31, 0.56, [0, -0.05, 0.015]);
    cylinder(torso, shellLight, 0.31, 0.35, 0.12, [0, -0.29, 0.015]);
    const chest = sphere(torso, shell, [0, -0.78, 0.405], [0.39, 0.47, 0.105], 32);
    chest.material = shellLight;
    sphere(torso, dark, [0, -0.67, 0.5], [0.19, 0.23, 0.035], 28);
    sphere(torso, trim, [0, -0.63, 0.538], [0.052, 0.052, 0.018], 20);
    tube(torso, [[-0.47,-0.44,0.37],[-0.28,-0.35,0.455],[0,-0.32,0.49],[0.28,-0.35,0.455],[0.47,-0.44,0.37]], 0.018, trim);
    tube(torso, [[-0.52,-1.14,0.31],[-0.29,-1.26,0.42],[0,-1.3,0.44],[0.29,-1.26,0.42],[0.52,-1.14,0.31]], 0.012, violet);

    // Shoulder shells, arms and illuminated cuffs.
    const arms = [];
    [-1, 1].forEach(side => {
      const arm = new THREE.Group();
      arm.position.set(side * 0.68, -0.48, 0);
      torso.add(arm);
      sphere(arm, shellLight, [0, 0, 0], [0.29, 0.31, 0.32], 28);
      const upper = sphere(arm, shell, [side * 0.08, -0.39, 0], [0.23, 0.48, 0.25], 28);
      upper.rotation.z = side * -0.12;
      sphere(arm, shellLight, [side * 0.1, -0.79, 0.025], [0.2, 0.22, 0.22], 24);
      sphere(arm, face, [side * 0.12, -1.02, 0.07], [0.16, 0.22, 0.17], 24);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 8, 32), trim);
      cuff.position.set(side * 0.12, -0.9, 0.075);
      cuff.rotation.x = Math.PI / 2.4;
      arm.add(cuff);
      arms.push(arm);
    });

    // Head rig.
    const neckPivot = new THREE.Group();
    neckPivot.position.set(0, 0.17, 0);
    root.add(neckPivot);
    sphere(neckPivot, hair, [0, 0.78, -0.11], [0.65, 0.8, 0.53], 40);
    const head = sphere(neckPivot, face, [0, 0.81, 0.055], [0.59, 0.75, 0.49], 48);
    head.material = face;

    // Hair cap and side locks.
    sphere(neckPivot, hair, [0, 1.24, -0.01], [0.63, 0.38, 0.56], 40);
    sphere(neckPivot, hair, [-0.48, 0.82, -0.005], [0.16, 0.55, 0.24], 28);
    sphere(neckPivot, hair, [0.48, 0.82, -0.005], [0.16, 0.55, 0.24], 28);
    tube(neckPivot, [[-0.43,1.19,0.32],[-0.34,1.08,0.45],[-0.18,1.01,0.49],[0.02,1.05,0.49]], 0.035, shellLight);
    tube(neckPivot, [[0.43,1.19,0.32],[0.34,1.08,0.45],[0.18,1.01,0.49],[-0.02,1.05,0.49]], 0.035, shellLight);
    tube(neckPivot, [[-0.22,1.48,0.17],[-0.12,1.39,0.36],[0.02,1.27,0.48],[0.16,1.18,0.48]], 0.026, violet);

    // Ears and face details.
    [-1, 1].forEach(side => {
      sphere(neckPivot, shellLight, [side * 0.57, 0.79, 0.025], [0.12, 0.19, 0.13], 24);
      sphere(neckPivot, trim, [side * 0.61, 0.8, 0.105], [0.035, 0.085, 0.025], 16);
    });
    const eyes = [];
    const irises = [];
    [-1, 1].forEach(side => {
      const eye = new THREE.Group();
      eye.position.set(side * 0.215, 0.89, 0.49);
      neckPivot.add(eye);
      sphere(eye, dark, [0, 0, 0], [0.13, 0.085, 0.045], 24);
      sphere(eye, trim, [0.012, 0, 0.038], [0.061, 0.06, 0.035], 24);
      sphere(eye, dark, [0.018, 0, 0.066], [0.027, 0.039, 0.022], 20);
      sphere(eye, white, [-0.006, 0.022, 0.084], [0.012, 0.012, 0.009], 12);
      eyes.push(eye);
      irises.push(eye);
      tube(neckPivot, [[side * 0.34,1.04,0.46],[side * 0.23,1.09,0.49],[side * 0.12,1.06,0.46]], 0.022, hair);
    });
    sphere(neckPivot, shellLight, [0, 0.68, 0.49], [0.075, 0.13, 0.065], 20);
    const mouth = sphere(neckPivot, dark, [0, 0.49, 0.495], [0.12, 0.024, 0.025], 24);
    tube(neckPivot, [[-0.11,0.48,0.51],[0,0.46,0.525],[0.11,0.48,0.51]], 0.008, trim);
    sphere(neckPivot, violet, [0, 1.38, 0.31], [0.08, 0.025, 0.025], 18);

    // Floating halo and base ring.
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.012, 8, 128), trim);
    halo.position.set(0, 0.85, -0.62);
    halo.rotation.y = 0.12;
    root.add(halo);
    const haloInner = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.006, 6, 120), violet);
    haloInner.position.set(0, 0.85, -0.64);
    root.add(haloInner);
    const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.83, 0.009, 8, 100), trim);
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.set(0, -1.83, 0);
    root.add(baseRing);

    // Tiny orbiting particles around the shoulders.
    const particlePositions = new Float32Array(72 * 3);
    for (let i = 0; i < 72; i++) {
      const angle = (i / 72) * Math.PI * 2;
      const radius = 1.06 + (i % 7) * 0.025;
      particlePositions[i * 3] = Math.cos(angle) * radius;
      particlePositions[i * 3 + 1] = -0.12 + Math.sin(angle * 2.0) * 0.78;
      particlePositions[i * 3 + 2] = -0.2 + Math.sin(angle) * 0.15;
    }
    const particlesGeometry = new THREE.BufferGeometry();
    particlesGeometry.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3));
    const particles = new THREE.Points(particlesGeometry, new THREE.PointsMaterial({ color: 0xe6c58d, size: 0.022, transparent: true, opacity: 0.58, depthWrite: false }));
    root.add(particles);

    return { root, torso, neckPivot, arms, eyes, irises, mouth, halo, haloInner, baseRing, particles, trim, violet };
  }

  function mount() {
    const sceneHost = document.querySelector("#view-hologram .aira-holo-scene, .aira-holo-scene");
    if (!sceneHost || location.hash.split("/")[1] !== "hologram" || active?.host === sceneHost) return;
    if (active) active.cleanup();

    const legacyCanvas = sceneHost.querySelector(".aira-holo-canvas");
    if (!legacyCanvas) return;

    const canvas = document.createElement("canvas");
    canvas.className = "aira-avatar-3d-canvas";
    canvas.setAttribute("aria-label", "AIRA procedural three-dimensional character");
    canvas.setAttribute("role", "img");
    sceneHost.appendChild(canvas);

    let renderer;
    try {
      const mobile = window.matchMedia("(max-width: 700px)").matches;
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !mobile, powerPreference: "low-power" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.2 : 1.5));
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    } catch (error) {
      canvas.remove();
      console.warn("AIRA 3D avatar unavailable; keeping the built-in hologram.", error);
      return;
    }

    const world = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
    camera.position.set(0, 0.02, 7.1);
    world.add(new THREE.HemisphereLight(0xfff1d8, 0x342719, 1.8));
    const key = new THREE.DirectionalLight(0xfff3dc, 2.35);
    key.position.set(-3, 4, 5);
    world.add(key);
    const cyan = new THREE.PointLight(0xe5b96f, 2.35, 9);
    cyan.position.set(2.3, 0.8, 3.2);
    world.add(cyan);
    const warmFill = new THREE.PointLight(0xffe3b0, 1.35, 8);
    warmFill.position.set(-2.5, -1.1, 2.1);
    world.add(warmFill);

    const character = createCharacter(world);
    const clock = new THREE.Clock();
    const pointer = new THREE.Vector2(0, 0);
    const target = new THREE.Vector2(0, 0);
    const modeColors = [0xd2a45f, 0xe8c98f, 0xb8a48a, 0x9cae9a];
    let mode = 0;
    let speechActive = false;
    let raf = 0;
    let lastFrame = 0;
    let alive = true;
    let dragging = false;
    let previous = { x: 0, y: 0 };
    let yaw = 0;
    let pitch = 0;

    function resize() {
      if (!alive) return;
      const rect = sceneHost.getBoundingClientRect();
      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (reducedMotion.matches) renderer.render(world, camera);
    }

    function setMode(value) {
      const next = Number(value);
      if (!Number.isFinite(next)) return;
      mode = Math.max(0, Math.min(3, Math.round(next)));
      const color = new THREE.Color(modeColors[mode]);
      character.trim.emissive.copy(color);
      character.trim.color.copy(color);
      cyan.color.copy(color);
      if (reducedMotion.matches) renderer.render(world, camera);
    }

    function setPointer(x, y) {
      target.set(THREE.MathUtils.clamp(x, -1, 1), THREE.MathUtils.clamp(y, -1, 1));
      if (reducedMotion.matches) renderer.render(world, camera);
    }

    function draw(now) {
      if (!alive || document.hidden || !sceneHost.isConnected) return;
      const interval = window.matchMedia("(max-width: 700px)").matches ? 1000 / 30 : 1000 / 45;
      if (!reducedMotion.matches && lastFrame && now - lastFrame < interval) {
        raf = requestAnimationFrame(draw);
        return;
      }
      lastFrame = now;
      const t = clock.getElapsedTime();
      if (!reducedMotion.matches) {
        pointer.lerp(target, 0.055);
        character.root.rotation.y = pointer.x * 0.34 + Math.sin(t * 0.25) * 0.035;
        character.root.rotation.x = -pointer.y * 0.13;
        character.root.position.y = Math.sin(t * 0.78) * 0.025;
        character.torso.scale.y = 1 + Math.sin(t * 1.55) * 0.008;
        character.neckPivot.rotation.y = pointer.x * 0.12 + (mode === 2 ? 0.18 : 0);
        character.neckPivot.rotation.x = -pointer.y * 0.08 + (mode === 2 ? -0.08 : 0);
        character.neckPivot.rotation.z = mode === 1 ? -0.035 : (mode === 2 ? 0.045 : Math.sin(t * 0.45) * 0.012);
        const blinkPhase = t % 4.8;
        const blink = blinkPhase > 4.56 ? Math.min(1, (blinkPhase - 4.56) / 0.09) : (blinkPhase > 4.44 ? 1 - (blinkPhase - 4.44) / 0.12 : 0);
        character.eyes.forEach(eye => { eye.scale.y = 1 - blink * 0.92; });
        const talkPulse = (mode === 3 || speechActive) ? 0.55 + 0.45 * Math.abs(Math.sin(t * 8.8)) : 0.45;
        character.mouth.scale.y = talkPulse;
        character.halo.rotation.z = t * 0.12;
        character.haloInner.rotation.z = -t * 0.16;
        character.baseRing.rotation.z = t * 0.09;
        character.particles.rotation.y = -t * 0.12;
        character.arms.forEach((arm, i) => { arm.rotation.z = Math.sin(t * 0.62 + i * Math.PI) * 0.018; });
      }
      renderer.render(world, camera);
      if (!reducedMotion.matches) raf = requestAnimationFrame(draw);
    }

    function requestDraw() {
      if (!alive) return;
      if (reducedMotion.matches) renderer.render(world, camera);
      else if (!raf && !document.hidden) raf = requestAnimationFrame(draw);
    }

    function onPointerDown(event) {
      dragging = true;
      previous = { x: event.clientX, y: event.clientY };
      if (canvas.setPointerCapture) canvas.setPointerCapture(event.pointerId);
    }
    function onPointerMove(event) {
      const rect = canvas.getBoundingClientRect();
      if (dragging) {
        yaw = THREE.MathUtils.clamp(yaw + (event.clientX - previous.x) * 0.007, -1.1, 1.1);
        pitch = THREE.MathUtils.clamp(pitch + (event.clientY - previous.y) * 0.005, -0.65, 0.65);
        previous = { x: event.clientX, y: event.clientY };
        target.set(yaw, pitch);
      } else {
        target.set(((event.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 0.55, ((event.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 0.38);
      }
      requestDraw();
    }
    const onPointerEnd = () => { dragging = false; };
    const onMode = event => setMode(event.detail?.value);
    const onSpeech = event => { speechActive = !!event.detail?.speaking; requestDraw(); };
    const onPointer = event => setPointer(event.detail?.x || 0, event.detail?.y || 0);
    const onHandPose = event => {
      const detail = event.detail || {};
      if (Number.isFinite(detail.x) && Number.isFinite(detail.y)) setPointer(detail.x, detail.y);
    };
    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else requestDraw();
    };
    const onRoute = event => {
      if (event.detail && event.detail.view !== "hologram") cleanup();
    };

    function cleanup() {
      if (!alive) return;
      alive = false;
      cancelAnimationFrame(raf);
      observer?.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerEnd);
      canvas.removeEventListener("pointercancel", onPointerEnd);
      legacyCanvas.removeEventListener("aira:handpose", onHandPose);
      document.removeEventListener("aira:avatar-mode", onMode);
      document.removeEventListener("aira:avatar-speech", onSpeech);
      document.removeEventListener("aira:avatar-pointer", onPointer);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("aira:route", onRoute);
      window.removeEventListener("pagehide", cleanup);
      renderer.dispose();
      world.traverse(object => {
        if (object.geometry) object.geometry.dispose();
        if (object.material) {
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach(item => item.dispose());
        }
      });
      canvas.remove();
      if (active?.cleanup === cleanup) active = null;
    }

    const observer = "ResizeObserver" in window ? new ResizeObserver(resize) : null;
    observer?.observe(sceneHost);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove, { passive: true });
    canvas.addEventListener("pointerup", onPointerEnd);
    canvas.addEventListener("pointercancel", onPointerEnd);
    legacyCanvas.addEventListener("aira:handpose", onHandPose);
    document.addEventListener("aira:avatar-mode", onMode);
    document.addEventListener("aira:avatar-speech", onSpeech);
    document.addEventListener("aira:avatar-pointer", onPointer);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("aira:route", onRoute);
    window.addEventListener("pagehide", cleanup, { once: true });
    active = { host: sceneHost, cleanup };
    resize();
    setMode(0);
    if (reducedMotion.matches) renderer.render(world, camera);
    else raf = requestAnimationFrame(draw);
    document.dispatchEvent(new CustomEvent("aira:avatar-3d-ready"));
  }

  function scheduleMount() {
    if (location.hash.split("/")[1] !== "hologram") {
      if (active) active.cleanup();
      return;
    }
    window.requestAnimationFrame(() => window.requestAnimationFrame(mount));
  }

  document.addEventListener("aira:hologram-mounted", scheduleMount);
  document.addEventListener("aira:route", scheduleMount);
  window.addEventListener("hashchange", scheduleMount);
  window.addEventListener("pageshow", scheduleMount);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scheduleMount, { once: true });
  else scheduleMount();
})();