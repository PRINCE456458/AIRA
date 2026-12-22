/* AIRA Three.js hero core — decorative-only, lazy, responsive and motion-aware. */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

(() => {
  "use strict";
  const host = document.querySelector(".cc-core-art");
  if (!host) return;
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const mobile = window.matchMedia("(max-width: 700px)").matches;
  const reduce = motion.matches;
  const canvas = document.createElement("canvas");
  canvas.className = "aira-three-canvas";
  canvas.setAttribute("aria-hidden", "true");
  host.prepend(canvas);

  let renderer, raf = 0, alive = true, visible = false, width = 1, height = 1;
  const pointer = new THREE.Vector2(0, 0);
  const target = new THREE.Vector2(0, 0);
  const clock = new THREE.Clock();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 30);
  camera.position.set(0, 0, 5.1);

  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !mobile, powerPreference: "low-power" });
  } catch (_) {
    canvas.remove();
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.5));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const core = new THREE.Group();
  scene.add(core);
  const sphere = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.78, 3),
    new THREE.MeshStandardMaterial({ color: 0xb99aff, emissive: 0x5420a8, emissiveIntensity: 0.72, metalness: 0.55, roughness: 0.28, wireframe: true, transparent: true, opacity: 0.82 })
  );
  core.add(sphere);
  const inner = new THREE.Mesh(
    new THREE.SphereGeometry(0.48, 32, 24),
    new THREE.MeshBasicMaterial({ color: 0x9c72ff, transparent: true, opacity: 0.13 })
  );
  core.add(inner);

  const ringMaterials = [
    new THREE.MeshBasicMaterial({ color: 0xc6a7ff, transparent: true, opacity: 0.7 }),
    new THREE.MeshBasicMaterial({ color: 0xe1a6ff, transparent: true, opacity: 0.46 }),
    new THREE.MeshBasicMaterial({ color: 0x8f75ff, transparent: true, opacity: 0.42 })
  ];
  const rings = ringMaterials.map((mat, i) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.08 + i * 0.12, 0.008 + (i === 0 ? 0.003 : 0), 8, 120), mat);
    ring.rotation.set(0.9 + i * 0.65, 0.25 + i * 0.45, i * 0.55);
    core.add(ring);
    return ring;
  });

  const count = window.matchMedia("(max-width: 700px)").matches ? 95 : 180;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const radius = 1.25 + Math.random() * 1.1;
    const theta = Math.random() * Math.PI * 2;
    const z = (Math.random() - 0.5) * 2.2;
    positions[i * 3] = Math.cos(theta) * radius;
    positions[i * 3 + 1] = Math.sin(theta) * radius;
    positions[i * 3 + 2] = z;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: 0xc9aaff, size: 0.022, transparent: true, opacity: 0.78, sizeAttenuation: true }));
  core.add(stars);
  scene.add(new THREE.AmbientLight(0xffffff, 1.25));
  const key = new THREE.PointLight(0xb68aff, 3.1, 12);
  key.position.set(2, 2, 3);
  scene.add(key);
  const fill = new THREE.PointLight(0x7d68ff, 2.0, 10);
  fill.position.set(-2, -1, 1);
  scene.add(fill);

  function resize() {
    const rect = host.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  let lastFrame = 0;
  function draw(now = 0) {
    if (!alive || !visible || document.hidden) return;
    if (mobile && !reduce && now && lastFrame && now - lastFrame < 33) {
      raf = requestAnimationFrame(draw);
      return;
    }
    lastFrame = now;
    const t = clock.getElapsedTime();
    if (!reduce) {
      pointer.lerp(target, 0.035);
      core.rotation.y = t * 0.15 + pointer.x * 0.12;
      core.rotation.x = Math.sin(t * 0.28) * 0.08 - pointer.y * 0.08;
      core.position.y = Math.sin(t * 0.72) * 0.045;
      sphere.rotation.x = t * 0.08;
      sphere.rotation.z = t * 0.11;
      rings.forEach((ring, i) => { ring.rotation.z += (i % 2 ? -1 : 1) * 0.0018; });
      stars.rotation.y = -t * 0.025;
    }
    renderer.render(scene, camera);
    if (!reduce) raf = requestAnimationFrame(draw);
  }
  function update() {
    const home = location.hash === "" || location.hash === "#/" || location.hash === "#/home";
    visible = home && !host.closest(".view")?.hidden && !document.hidden;
    cancelAnimationFrame(raf);
    if (visible) {
      resize();
      draw();
    }
  }
  const onPointer = (event) => {
    const rect = host.getBoundingClientRect();
    target.x = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    target.y = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
  };
  host.addEventListener("pointermove", onPointer, { passive: true });
  host.addEventListener("pointerleave", () => target.set(0, 0), { passive: true });
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  window.addEventListener("hashchange", update);
  document.addEventListener("visibilitychange", update);
  window.addEventListener("pagehide", (event) => {
    if (event.persisted) { cancelAnimationFrame(raf); return; }
    alive = false;
    cancelAnimationFrame(raf);
    observer.disconnect();
    renderer.dispose();
    starGeometry.dispose();
    sphere.geometry.dispose();
    inner.geometry.dispose();
    rings.forEach((ring) => ring.geometry.dispose());
    ringMaterials.forEach((mat) => mat.dispose());
  });
  window.addEventListener("pageshow", (event) => { if (event.persisted) update(); });
  host.classList.add("aira-three-ready");
  update();
})();
