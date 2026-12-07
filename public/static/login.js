(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const phoneForm = $("phoneForm"), passwordForm = $("passwordForm");
  const phone = $("phone"), email = $("email"), otp = $("otp");
  const message = $("authMessage"), send = $("sendOtp"), verify = $("verifyOtp");
  const changeNumber = $("changeNumber");
  let otpSent = false;
  let turnstileEnabled = false;
  let turnstileWidgetId = null;
  let turnstileToken = "";

  async function post(url, data) {
    const payload = {...data};
    if (turnstileEnabled) {
      if (!turnstileToken) throw new Error("Complete the security check before continuing.");
      payload.turnstile_token = turnstileToken;
      turnstileToken = "";
    }
    let response;
    try {
      response = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify(payload)
      });
      let body = {};
      try { body = await response.json(); } catch (_) {}
      return {ok: response.ok, body};
    } finally {
      if (turnstileEnabled && window.turnstile && turnstileWidgetId !== null) {
        turnstileToken = "";
        window.turnstile.reset(turnstileWidgetId);
      }
    }
  }
  async function setupSecurityCheck() {
    try {
      const response = await fetch("/api/auth/protection", {credentials:"same-origin", cache:"no-store"});
      const config = await response.json();
      if (!response.ok || !config.turnstile_enabled || !config.site_key) return;
      turnstileEnabled = true;
      const widget = $("turnstileWidget");
      const status = $("securityStatus");
      widget.hidden = false;
      status.textContent = "Complete the security check to continue.";
      const render = () => {
        if (!window.turnstile || turnstileWidgetId !== null) return;
        turnstileWidgetId = window.turnstile.render(widget, {
          sitekey: config.site_key,
          callback: (token) => { turnstileToken = token; status.textContent = "Security check completed."; status.classList.remove("error"); },
          "expired-callback": () => { turnstileToken = ""; status.textContent = "Security check expired. Please complete it again."; },
          "error-callback": () => { turnstileToken = ""; status.textContent = "Security check could not load. Refresh and try again."; status.classList.add("error"); }
        });
      };
      if (window.turnstile) return render();
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.onload = render;
      script.onerror = () => { status.textContent = "Security check failed to load. Refresh and try again."; status.classList.add("error"); };
      document.head.appendChild(script);
    } catch (_) {
      // Keep existing authentication available if the public feature-config endpoint is temporarily unavailable.
    }
  }
  function say(node, text, bad) {
    node.textContent = text || "";
    node.classList.toggle("error", !!bad);
  }
  function normalizedPhone() {
    return phone.value.replace(/\D/g, "").slice(-10);
  }
  function busy(button, active, label) {
    button.disabled = active;
    if (active) button.dataset.label = button.textContent;
    button.textContent = active ? label : (button.dataset.label || button.textContent);
  }

  phone.addEventListener("input", () => { phone.value = phone.value.replace(/\\D/g, "").slice(0, 10); });
  phone.addEventListener("keydown", (event) => { if (event.key === "Enter" && !otpSent) { event.preventDefault(); send.click(); } });

  changeNumber.addEventListener("click", () => {
    otpSent = false;
    otp.value = "";
    $("otpBlock").hidden = true;
    changeNumber.hidden = true;
    verify.hidden = true;
    send.hidden = false;
    send.disabled = false;
    send.textContent = send.dataset.label || "Continue with phone";
    say(message, "You can edit your mobile number and request a new code.", false);
    phone.focus();
  });

  send.addEventListener("click", async () => {
    const number = normalizedPhone();
    if (!/^\d{10}$/.test(number)) return say(message, "Enter a valid 10-digit Indian mobile number.", true);
    busy(send, true, "Sending OTP…");
    say(message, "Contacting the secure SMS provider…", false);
    try {
      const result = await post("/api/phone/send", {phone: number});
      if (!result.ok) throw new Error(result.body.error || "Could not send OTP.");
      otpSent = true;
      $("otpBlock").hidden = false;
      changeNumber.hidden = false;
      send.hidden = true;
      verify.hidden = false;
      otp.focus();
      say(message, "OTP sent. It expires in 5 minutes. Check your SMS.", false);
    } catch (error) {
      say(message, error.message || "Could not send OTP. Please try again.", true);
    } finally {
      busy(send, false, "");
    }
  });

  phoneForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!otpSent) return;
    const number = normalizedPhone();
    const code = otp.value.replace(/\D/g, "");
    if (!/^\d{6}$/.test(code)) return say(message, "Enter the 6-digit OTP.", true);
    verify.disabled = true;
    verify.textContent = "Verifying…";
    say(message, "Verifying your number…", false);
    try {
      const result = await post("/api/phone/verify", {phone: number, otp: code, email: email.value.trim()});
      if (!result.ok) throw new Error(result.body.error || "Verification failed.");
      say(message, "Verified. Opening your AIRA workspace…", false);
      window.location.assign("/#home");
    } catch (error) {
      say(message, error.message || "Verification failed. Please try again.", true);
      verify.disabled = false;
      verify.textContent = "Verify & log in";
    }
  });

  $("passwordToggle").addEventListener("click", () => {
    const show = passwordForm.hidden;
    passwordForm.hidden = !show;
    $("passwordToggle").textContent = show ? "Use phone number instead" : "Use email and password instead";
  });
  passwordForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = passwordForm.querySelector("button[type=submit]");
    busy(button, true, "Logging in…");
    say($("passwordMessage"), "Checking your account…", false);
    try {
      const result = await post("/api/login", {
        email: $("passwordEmail").value.trim(),
        password: $("password").value
      });
      if (!result.ok) throw new Error(result.body.error || "Login failed.");
      window.location.assign("/#home");
    } catch (error) {
      say($("passwordMessage"), error.message || "Login failed.", true);
      busy(button, false, "");
    }
  });

  setupSecurityCheck();

  const params = new URLSearchParams(location.search);
  const authError = params.get("auth_error");
  if (authError) say(message, ({
    not_configured: "Google sign-in is not configured yet.",
    denied: "Google sign-in was cancelled.",
    state: "The sign-in expired. Please try again.",
    google: "Google could not complete sign-in.",
    token: "Google could not verify this sign-in.",
    unverified: "Your Google email is not verified.",
    conflict: "This email belongs to another Google account.",
    busy: "Too many sign-in attempts. Please wait."
  })[authError] || "Sign-in could not be completed.", true);
})();
