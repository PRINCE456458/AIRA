(() => {
  "use strict";

  const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
  let mountedScene = null;
  let cleanupActive = null;

  const make = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function scheduleMount() {
    if (location.hash.split("/")[1] !== "hologram") {
      if (cleanupActive) cleanupActive();
      return;
    }
    window.requestAnimationFrame(() => window.requestAnimationFrame(mount));
  }

  function mount() {
    const scene = document.querySelector("#view-hologram .aira-holo-scene, .aira-holo-scene");
    if (!scene || location.hash.split("/")[1] !== "hologram" || scene === mountedScene) return;
    if (cleanupActive) cleanupActive();
    mountedScene = scene;

    const panel = make("section", "aira-hand-panel");
    panel.setAttribute("aria-label", "Hand gesture controls");
    const header = make("div", "aira-hand-head");
    const title = make("div", "aira-hand-title");
    title.append(make("strong", "", "HAND CONTROL"), make("span", "", "Camera stays off until you start it"));
    const status = make("span", "aira-hand-status", "OFF");
    header.append(title, status);

    const preview = make("div", "aira-hand-preview");
    const video = make("video", "aira-hand-video");
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute("aria-label", "Local hand tracking camera preview");
    const overlay = make("canvas", "aira-hand-overlay");
    const placeholder = make("div", "aira-hand-placeholder", "Hand tracking is off");
    preview.append(video, overlay, placeholder);

    const controls = make("div", "aira-hand-actions");
    const start = make("button", "aira-hand-start", "Enable hand control");
    start.type = "button";
    const stop = make("button", "aira-hand-stop", "Stop");
    stop.type = "button";
    stop.disabled = true;
    const gesture = make("p", "aira-hand-gesture", "Gesture: —");
    const hint = make("p", "aira-hand-hint", "Move your open hand to rotate AIRA. Open palm = listening animation, fist = idle, peace sign = thinking, thumbs-up = speaking animation. These gestures only change the avatar; they do not activate your microphone or send commands.");
    controls.append(start, stop);
    panel.append(header, preview, controls, gesture, hint);
    scene.appendChild(panel);

    let stream = null;
    let landmarker = null;
    let raf = 0;
    let active = false;
    let loading = false;
    let disposed = false;
    let lastVideoTime = -1;
    let lastGesture = "";
    let lastGestureAt = 0;
    const ctx = overlay.getContext("2d");

    const setStatus = (value, bad = false) => {
      status.textContent = value;
      status.classList.toggle("is-error", bad);
    };

    function stopCamera(message = "OFF") {
      active = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (stream) stream.getTracks().forEach(track => track.stop());
      stream = null;
      video.srcObject = null;
      if (landmarker) {
        landmarker.close();
        landmarker = null;
      }
      ctx.clearRect(0, 0, overlay.width, overlay.height);
      placeholder.hidden = false;
      start.disabled = false;
      stop.disabled = true;
      setStatus(message);
      gesture.textContent = "Gesture: —";
    }

    function countFingers(points) {
      const extended = [];
      [[8,6],[12,10],[16,14],[20,18]].forEach(([tip,pip]) => {
        extended.push(points[tip] && points[pip] && points[tip].y < points[pip].y);
      });
      const thumb = points[4] && points[3] && Math.abs(points[4].x - points[0].x) > Math.abs(points[3].x - points[0].x);
      return { count: extended.filter(Boolean).length + (thumb ? 1 : 0), extended, thumb };
    }

    function classify(points) {
      const f = countFingers(points);
      if (f.count >= 4) return "open";
      if (f.count <= 1 && !f.thumb) return "fist";
      if (f.extended[0] && f.extended[1] && !f.extended[2] && !f.extended[3]) return "peace";
      if (f.thumb && f.count <= 2) return "thumb";
      return "hand";
    }

    function draw(points) {
      const w = video.videoWidth, h = video.videoHeight;
      if (!w || !h) return;
      if (overlay.width !== w || overlay.height !== h) {
        overlay.width = w;
        overlay.height = h;
      }
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "rgba(116,74,255,.95)";
      ctx.strokeStyle = "rgba(116,74,255,.8)";
      ctx.lineWidth = Math.max(2, w / 360);
      const links = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
      links.forEach(([a,b]) => {
        if (!points[a] || !points[b]) return;
        ctx.beginPath();
        ctx.moveTo(points[a].x*w, points[a].y*h);
        ctx.lineTo(points[b].x*w, points[b].y*h);
        ctx.stroke();
      });
      points.forEach(p => {
        ctx.beginPath();
        ctx.arc(p.x*w, p.y*h, Math.max(3,w/180), 0, Math.PI*2);
        ctx.fill();
      });
    }

    function loop() {
      if (!active) return;
      if (video.readyState >= 2 && video.currentTime !== lastVideoTime && landmarker) {
        lastVideoTime = video.currentTime;
        try {
          const result = landmarker.detectForVideo(video, performance.now());
          const points = result.landmarks && result.landmarks[0];
          if (points) {
            draw(points);
            const x = Math.max(-1, Math.min(1, (points[9].x - 0.5) * 2));
            const y = Math.max(-1, Math.min(1, (points[9].y - 0.5) * 2));
            const kind = classify(points);
            scene.querySelector(".aira-holo-canvas")?.dispatchEvent(new CustomEvent("aira:handpose", { detail: { x, y, gesture: kind } }));
            const now = performance.now();
            if (kind !== lastGesture && now - lastGestureAt > 450) {
              lastGesture = kind;
              lastGestureAt = now;
              const labels = { open: "Open palm · Listening animation", fist: "Fist · Idle animation", peace: "Peace sign · Thinking animation", thumb: "Thumbs up · Speaking animation", hand: "Hand detected · Move to rotate" };
              gesture.textContent = "Gesture: " + (labels[kind] || "Hand detected");
            }
          } else {
            ctx.clearRect(0, 0, overlay.width, overlay.height);
            gesture.textContent = "Gesture: hand not detected";
          }
        } catch (error) {
          setStatus("TRACKING ERROR", true);
          gesture.textContent = error.message || "Could not track hand.";
        }
      }
      raf = requestAnimationFrame(loop);
    }

    start.addEventListener("click", async () => {
      if (loading || active) return;
      loading = true;
      start.disabled = true;
      setStatus("LOADING MODEL");
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera access needs HTTPS and a supported browser.");
        const vision = await import("/static/mediapipe/vision_bundle.mjs");
        const files = await vision.FilesetResolver.forVisionTasks("/static/mediapipe/wasm");
        try {
          landmarker = await vision.HandLandmarker.createFromOptions(files, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
            runningMode: "VIDEO", numHands: 1,
            minHandDetectionConfidence: 0.62,
            minHandPresenceConfidence: 0.58,
            minTrackingConfidence: 0.58
          });
        } catch (gpuError) {
          landmarker = await vision.HandLandmarker.createFromOptions(files, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: "CPU" },
            runningMode: "VIDEO", numHands: 1,
            minHandDetectionConfidence: 0.62,
            minHandPresenceConfidence: 0.58,
            minTrackingConfidence: 0.58
          });
        }
        if (disposed || !panel.isConnected) {
          landmarker.close();
          landmarker = null;
          return;
        }
        setStatus("REQUESTING CAMERA");
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }
        });
        if (disposed || !panel.isConnected) {
          stream.getTracks().forEach(track => track.stop());
          stream = null;
          if (landmarker) landmarker.close();
          landmarker = null;
          return;
        }
        video.srcObject = stream;
        await video.play();
        placeholder.hidden = true;
        active = true;
        lastVideoTime = -1;
        stop.disabled = false;
        setStatus("HAND TRACKING ON");
        loop();
      } catch (error) {
        stopCamera(error.name === "NotAllowedError" ? "CAMERA BLOCKED" : "UNAVAILABLE");
        gesture.textContent = error.name === "NotAllowedError"
          ? "Allow camera permission in your browser, then try again."
          : "Could not start hand tracking: " + (error.message || "unknown error");
      } finally {
        loading = false;
      }
    });

    stop.addEventListener("click", () => stopCamera());
    const onRoute = event => {
      if (event.detail && event.detail.view !== "hologram") cleanup();
    };
    function cleanup() {
      disposed = true;
      stopCamera();
      if (panel.isConnected) panel.remove();
      document.removeEventListener("aira:route", onRoute);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", cleanup);
      if (mountedScene === scene) mountedScene = null;
      if (cleanupActive === cleanup) cleanupActive = null;
    }
    const onVisibility = () => {
      if (document.hidden && active) stopCamera("PAUSED · TAB HIDDEN");
    };
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("aira:route", onRoute);
    window.addEventListener("pagehide", cleanup, { once: true });
    cleanupActive = cleanup;
  }

  document.addEventListener("aira:route", scheduleMount);
  document.addEventListener("aira:hologram-mounted", scheduleMount);
  window.addEventListener("hashchange", scheduleMount);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scheduleMount, { once: true });
  else scheduleMount();
})();