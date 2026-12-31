(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const phoneForm = $("phoneForm");
  const passwordForm = $("passwordForm");
  const signupForm = $("signupForm");
  const phone = $("phone"), email = $("email"), otp = $("otp");
  const message = $("authMessage"), send = $("sendOtp"), verify = $("verifyOtp");
  const changeNumber = $("changeNumber");
  const query=new URLSearchParams(location.search),requested=query.get("next");
  const returnHelper=window.AiraAuthReturn;
  if(requested!==null)returnHelper?.remember(requested);
  else if(!query.has("auth_error")&&!query.has("second"))returnHelper?.clear();
  async function finishLogin(){
    const response=await fetch("/api/me",{credentials:"same-origin",cache:"no-store"});
    const account=await response.json().catch(()=>({}));
    if(!response.ok||!account.email)throw Error("Sign-in was accepted, but the AIRA session could not be verified. This may happen in a temporary preview. Please retry without changing your password.");
    window.location.assign(returnHelper?.consume()||"/chat#/home");
  }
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
    try {
      const response = await fetch(url, {
        method: "POST",
        credentials: "same-origin",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(payload)
      });
      let body = {};
      try { body = await response.json(); } catch (_) {}
      if(body.second){window.AiraShield.second();throw new Error("Complete the verification step.");}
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
      status.textContent = "Complete the security check before continuing.";
      const render = () => {
        if (!window.turnstile || turnstileWidgetId !== null) return;
        turnstileWidgetId = window.turnstile.render(widget, {
          sitekey: config.site_key,
          callback: (token) => { turnstileToken = token; status.textContent = "Security check completed."; status.classList.remove("error"); },
          "expired-callback": () => { turnstileToken = ""; status.textContent = "Security check expired. Complete it again."; },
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
      // Authentication remains usable when the optional protection config is unavailable.
    }
  }

  function say(node, text, bad) {
    if (!node) return;
    node.textContent = text || "";
    node.classList.toggle("error", !!bad);
  }

  function busy(button, active, label) {
    if (!button) return;
    button.disabled = active;
    if (active) {
      if (!button.dataset.idleLabel) button.dataset.idleLabel = button.textContent;
      button.textContent = label;
    } else {
      button.textContent = button.dataset.idleLabel || button.textContent;
    }
  }

  function normalizedPhone() {
    return phone.value.replace(/\D/g, "").slice(-10);
  }

  function setAuthTab(tab) {
    const isSignup = tab === "signup";
    $("loginTab").classList.toggle("active", !isSignup);
    $("signupTab").classList.toggle("active", isSignup);
    $("loginTab").setAttribute("aria-selected", String(!isSignup));
    $("signupTab").setAttribute("aria-selected", String(isSignup));
    $("loginTab").tabIndex = isSignup ? -1 : 0;
    $("signupTab").tabIndex = isSignup ? 0 : -1;
    passwordForm.hidden = isSignup;
    signupForm.hidden = !isSignup;
    $("authHeading").textContent = isSignup ? "Create your account" : "Welcome back";
    $("authIntro").textContent = isSignup ? "A few details and your AIRA workspace is ready." : "Log in to continue to your workspace.";
    $("passwordEmail").required = !isSignup;
    $("password").required = !isSignup;
    $("signupEmail").required = isSignup;
    $("signupPassword").required = isSignup;
    $("signupConfirm").required = isSignup;
    say($("passwordMessage"), "", false);
    say($("signupMessage"), "", false);
  }

  document.querySelectorAll("[data-auth-tab]").forEach((button) => {
    button.addEventListener("click", () => setAuthTab(button.dataset.authTab));
    if (button.dataset.authTab === "signup") button.tabIndex = -1;
    button.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === "Home" ? "login" : event.key === "End" ? "signup" : button.dataset.authTab === "login" ? "signup" : "login";
      setAuthTab(next);
      $(next + "Tab").focus();
    });
  });

  document.querySelectorAll("[data-password-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      const field = $(button.dataset.passwordToggle);
      const reveal = field.type === "password";
      field.type = reveal ? "text" : "password";
      button.textContent = reveal ? "Hide" : "Show";
      button.setAttribute("aria-label", reveal ? "Hide password" : "Show password");
    });
  });

  phone.addEventListener("input", () => { phone.value = phone.value.replace(/\D/g, "").slice(0, 10); });
  otp.addEventListener("input", () => { otp.value = otp.value.replace(/\D/g, "").slice(0, 6); });
  phone.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !otpSent) { event.preventDefault(); send.click(); }
  });

  changeNumber.addEventListener("click", () => {
    otpSent = false;
    otp.value = "";
    $("otpBlock").hidden = true;
    changeNumber.hidden = true;
    verify.hidden = true;
    send.hidden = false;
    send.disabled = false;
    send.textContent = "Send OTP";
    say(message, "Edit your number and request a new code.", false);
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
      busy(send, false, "Sending OTP…");
    }
  });

  phoneForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!otpSent) return;
    const number = normalizedPhone();
    const code = otp.value.replace(/\D/g, "");
    if (!/^\d{6}$/.test(code)) return say(message, "Enter the 6-digit OTP.", true);
    busy(verify, true, "Verifying…");
    say(message, "Verifying your number…", false);
    try {
      const result = await post("/api/phone/verify", {phone:number, otp:code, email:email.value.trim()});
      if (!result.ok) throw new Error(result.body.error || "Verification failed.");
      say(message, "Verified. Opening your AIRA workspace…", false);
      await finishLogin();
    } catch (error) {
      say(message, error.message || "Verification failed. Please try again.", true);
      busy(verify, false, "Verifying…");
    }
  });

  passwordForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = $("passwordEmail");
    if (!email.value.trim() || !email.validity.valid || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) {
      if (!email.hasAttribute("aria-invalid")) {
        const error = document.createElement("small");
        error.id = "passwordEmailError";
        error.setAttribute("role", "alert");
        error.textContent = "Enter a valid email address, like name@example.com.";
        email.after(error);
        email.setAttribute("aria-invalid","true");
        email.setAttribute("aria-describedby",error.id);
        email.addEventListener("input", () => {
          error.remove();
          email.removeAttribute("aria-invalid");
          email.removeAttribute("aria-describedby");
        }, {once:true});
      }
      email.focus();
      return;
    }
    const button = passwordForm.querySelector("button[type=submit]");
    busy(button, true, "Logging in…");
    say($("passwordMessage"), "Checking your account…", false);
    try {
      const result = await post("/api/login", {
        email: $("passwordEmail").value.trim(),
        password: $("password").value
      });
      if (!result.ok) throw new Error(result.body.error || "Login failed.");
      say($("passwordMessage"), "Login successful. Opening AIRA…", false);
      await finishLogin();
    } catch (error) {
      say($("passwordMessage"), error.message || "Login failed. Please try again.", true);
      busy(button, false, "Logging in…");
    }
  });

  signupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = $("signupPassword").value;
    const confirm = $("signupConfirm").value;
    if (password.length < 8 || password.length > 100) return say($("signupMessage"), "Password must be 8 to 100 characters.", true);
    if (password !== confirm) return say($("signupMessage"), "The passwords do not match. Check and try again.", true);
    const button = signupForm.querySelector("button[type=submit]");
    busy(button, true, "Creating account…");
    say($("signupMessage"), "Setting up your secure AIRA account…", false);
    try {
      const result = await post("/api/signup", {
        email: $("signupEmail").value.trim(),
        password
      });
      if (!result.ok) throw new Error(result.body.error || "Could not create account.");
      say($("signupMessage"), "Account created. Opening AIRA…", false);
      await finishLogin();
    } catch (error) {
      say($("signupMessage"), error.message || "Sign-up failed. Please try again.", true);
      busy(button, false, "Creating account…");
    }
  });

  setupSecurityCheck();

  const params = new URLSearchParams(location.search);
  const authError = params.get("auth_error");
  if (authError) {
    say($("accountNotice"), ({
      not_configured: "Google sign-in is not configured yet.",
      denied: "Google sign-in was cancelled.",
      state: "The sign-in expired. Please try again.",
      google: "Google could not complete sign-in.",
      token: "Google could not verify this sign-in.",
      unverified: "Your Google email is not verified.",
      conflict: "This email belongs to another Google account.",
      busy: "Too many sign-in attempts. Please wait."
    })[authError] || "Sign-in could not be completed.", true);
  }
  if (params.get("notice") === "signed-out-all") {
    say($("accountNotice"), "All active sessions have been signed out.", false);
  }
})();