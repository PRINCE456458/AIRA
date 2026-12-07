(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const phoneForm = $("phoneForm"), passwordForm = $("passwordForm");
  const phone = $("phone"), email = $("email"), otp = $("otp");
  const message = $("authMessage"), send = $("sendOtp"), verify = $("verifyOtp");
  const changeNumber = $("changeNumber");
  let otpSent = false;

  async function post(url, data) {
    const response = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify(data)
    });
    let body = {};
    try { body = await response.json(); } catch (_) {}
    return {ok: response.ok, body};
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
