(() => {
  "use strict";

  const V = window.AiraViews = window.AiraViews || {};
  const FORMAT = "aira-local-backup";
  const VERSION = 1;
  const KDF_ITERATIONS = 310000;
  const MAX_BACKUP_BYTES = 15 * 1024 * 1024;
  const MAX_FILE_BYTES = 24 * 1024 * 1024;
  const MAX_KEYS = 500;
  const KEY_PATTERN = /^aira_[a-z0-9_.:-]{1,120}$/i;
  const SENSITIVE_KEY = /(token|secret|session|password|api.?key|csrf|oauth|credential)/i;

  const el = (tag, cls, value) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value !== undefined) n.textContent = value;
    return n;
  };
  const bytesToBase64 = bytes => {
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  };
  const base64ToBytes = value => {
    if (typeof value !== "string" || value.length > MAX_FILE_BYTES * 2) throw new Error("Backup data is invalid or too large.");
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  };
  const allowedKey = key => typeof key === "string" && KEY_PATTERN.test(key) && !SENSITIVE_KEY.test(key);
  const localEntries = () => {
    const entries = [];
    let total = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!allowedKey(key)) continue;
      const value = localStorage.getItem(key);
      if (typeof value !== "string") continue;
      total += new TextEncoder().encode(key).length + new TextEncoder().encode(value).length;
      if (total > MAX_BACKUP_BYTES) throw new Error("AIRA local data is larger than the 15 MB backup limit. Remove unused local projects or datasets and retry.");
      entries.push({ key, value });
    }
    if (entries.length > MAX_KEYS) throw new Error("Too many local AIRA storage items to back up safely.");
    entries.sort((a, b) => a.key.localeCompare(b.key));
    return { entries, total };
  };
  const deriveKey = async (password, salt, usages) => {
    const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({
      name: "PBKDF2",
      salt,
      iterations: KDF_ITERATIONS,
      hash: "SHA-256"
    }, material, { name: "AES-GCM", length: 256 }, false, usages);
  };
  const download = (filename, content) => {
    const blob = new Blob([content], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };
  const parseBackup = async file => {
    if (!file) throw new Error("Choose an AIRA backup file first.");
    if (file.size > MAX_FILE_BYTES) throw new Error("This backup file is too large (maximum 24 MB).");
    const envelope = JSON.parse(await file.text());
    if (!envelope || envelope.format !== FORMAT || envelope.version !== VERSION || envelope.encrypted !== true) {
      throw new Error("This is not a supported encrypted AIRA backup.");
    }
    const meta = envelope.encryption || {};
    if (meta.algorithm !== "AES-GCM" || meta.kdf !== "PBKDF2" || meta.hash !== "SHA-256" || meta.iterations !== KDF_ITERATIONS) {
      throw new Error("The backup encryption settings are not supported.");
    }
    const salt = base64ToBytes(meta.salt);
    const iv = base64ToBytes(meta.iv);
    const ciphertext = base64ToBytes(envelope.payload);
    if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 17) throw new Error("The backup file is incomplete or corrupted.");
    return { envelope, salt, iv, ciphertext };
  };
  const decryptBackup = async (backup, password) => {
    if (!password) throw new Error("Enter the backup password.");
    const key = await deriveKey(password, backup.salt, ["decrypt"]);
    let plain;
    try {
      plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: backup.iv }, key, backup.ciphertext);
    } catch (_) {
      throw new Error("Could not unlock this backup. Check the password or choose the correct file.");
    }
    const data = JSON.parse(new TextDecoder().decode(plain));
    if (!data || data.format !== FORMAT || data.version !== VERSION || !Array.isArray(data.items) || data.items.length > MAX_KEYS) {
      throw new Error("The decrypted backup contents are invalid.");
    }
    let total = 0;
    const seen = new Set();
    const items = [];
    for (const item of data.items) {
      if (!item || !allowedKey(item.key) || typeof item.value !== "string" || seen.has(item.key)) {
        throw new Error("The backup contains an invalid or duplicate storage entry.");
      }
      seen.add(item.key);
      total += item.key.length + item.value.length;
      if (total > MAX_BACKUP_BYTES) throw new Error("The decrypted backup is larger than the allowed limit.");
      items.push({ key: item.key, value: item.value });
    }
    return { items, createdAt: data.createdAt || backup.envelope.createdAt || null };
  };
  const mergeValues = (incoming, current) => {
    let a, b;
    try { a = JSON.parse(incoming); b = JSON.parse(current); } catch (_) { return current; }
    if (Array.isArray(a) && Array.isArray(b)) {
      const out = a.map(item => item);
      const byId = new Map();
      out.forEach((item, index) => {
        if (item && typeof item === "object" && item.id != null) byId.set(String(item.id), index);
      });
      b.forEach(item => {
        if (item && typeof item === "object" && item.id != null && byId.has(String(item.id))) {
          out[byId.get(String(item.id))] = item;
        } else {
          if (item && typeof item === "object" && item.id != null) byId.set(String(item.id), out.length);
          out.push(item);
        }
      });
      return JSON.stringify(out);
    }
    if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
      return JSON.stringify(Object.assign(Object.create(null), a, b));
    }
    return current;
  };
  const restoreItems = (items, mode) => {
    const plan = [];
    let kept = 0;
    for (const item of items) {
      const current = localStorage.getItem(item.key);
      if (current === null) {
        plan.push({ key: item.key, value: item.value });
      } else if (mode === "replace") {
        plan.push({ key: item.key, value: item.value });
      } else {
        const merged = mergeValues(item.value, current);
        if (merged === current) kept++;
        plan.push({ key: item.key, value: merged });
      }
    }
    const before = new Map();
    const written = [];
    try {
      for (const item of plan) {
        before.set(item.key, localStorage.getItem(item.key));
        localStorage.setItem(item.key, item.value);
        written.push(item.key);
      }
    } catch (error) {
      for (const key of written.reverse()) {
        try {
          const previous = before.get(key);
          if (previous === null) localStorage.removeItem(key);
          else localStorage.setItem(key, previous);
        } catch (_) { /* Best-effort rollback if browser storage is full. */ }
      }
      throw new Error("Restore stopped because browser storage is full or unavailable. A rollback was attempted. " + (error && error.name === "QuotaExceededError" ? "Free up browser storage and retry." : ""));
    }
    return { written: plan.length, kept };
  };

  V.backup = {
    mount() {},
    show(root) {
      root.replaceChildren();
      root.className = "view page-wrap aira-backup-view";

      const head = el("div", "page-head");
      head.append(el("h2", "", "Backup & Restore"));
      head.append(el("p", "muted", "Protect your AIRA work and move local projects between browsers or devices."));
      root.appendChild(head);

      const statusGrid = el("section", "bk-status-grid");
      const dataCard = el("article", "bk-status-card");
      dataCard.append(el("span", "bk-eyebrow", "LOCAL AIRA DATA"));
      const dataCount = el("strong", "bk-stat", "Checking…");
      const dataHint = el("p", "muted", "Scanning this browser only.");
      dataCard.append(dataCount, dataHint);
      const privacyCard = el("article", "bk-status-card");
      privacyCard.append(el("span", "bk-eyebrow", "PRIVACY"));
      privacyCard.append(el("strong", "bk-stat", "Encrypted"));
      privacyCard.append(el("p", "muted", "AES-256-GCM encryption. Password stays on this device."));
      statusGrid.append(dataCard, privacyCard);
      root.appendChild(statusGrid);

      const layout = el("section", "bk-layout");
      const createPanel = el("article", "bk-panel");
      createPanel.append(el("span", "bk-eyebrow", "01 · CREATE A BACKUP"));
      createPanel.append(el("h3", "", "Encrypt your local workspace"));
      createPanel.append(el("p", "muted", "Create a password-protected file containing AIRA data stored in this browser."));
      const createPassword = el("input", "bk-input");
      createPassword.type = "password"; createPassword.autocomplete = "new-password";
      createPassword.placeholder = "Backup password (at least 8 characters)";
      createPassword.maxLength = 128; createPassword.setAttribute("aria-label", "Backup password");
      const confirmPassword = el("input", "bk-input");
      confirmPassword.type = "password"; confirmPassword.autocomplete = "new-password";
      confirmPassword.placeholder = "Confirm backup password";
      confirmPassword.maxLength = 128; confirmPassword.setAttribute("aria-label", "Confirm backup password");
      const createButton = el("button", "primary bk-button", "Create encrypted backup");
      createButton.type = "button";
      const createStatus = el("p", "bk-status-message"); createStatus.setAttribute("role", "status"); createStatus.setAttribute("aria-live", "polite");
      createPanel.append(createPassword, confirmPassword, createButton, createStatus);

      const restorePanel = el("article", "bk-panel");
      restorePanel.append(el("span", "bk-eyebrow", "02 · RESTORE A BACKUP"));
      restorePanel.append(el("h3", "", "Unlock and restore your data"));
      restorePanel.append(el("p", "muted", "Choose an encrypted .aira-backup file and enter the password used when it was created."));
      const fileInput = el("input", "bk-input");
      fileInput.type = "file"; fileInput.accept=".aira-backup,.json,application/json";
      fileInput.setAttribute("aria-label", "Choose AIRA backup file");
      const restorePassword = el("input", "bk-input");
      restorePassword.type = "password"; restorePassword.autocomplete="current-password";
      restorePassword.placeholder="Backup password"; restorePassword.maxLength=128;
      restorePassword.setAttribute("aria-label","Backup password to unlock");
      const modeLabel = el("label", "bk-mode-label", "Restore behaviour");
      const modeSelect = el("select", "bk-input");
      const mergeOption = el("option", "", "Merge with current data (recommended)");
      mergeOption.value="merge";
      const replaceOption = el("option", "", "Replace matching backup items");
      replaceOption.value="replace";
      modeSelect.append(mergeOption, replaceOption);
      modeLabel.appendChild(modeSelect);
      const preview = el("div", "bk-preview");
      preview.append(el("b", "", "No backup unlocked"), el("span", "", "Your file is checked before any data is changed."));
      const restoreButton = el("button", "primary bk-button", "Unlock backup first");
      restoreButton.type="button"; restoreButton.disabled=true;
      const restoreStatus = el("p", "bk-status-message"); restoreStatus.setAttribute("role","status"); restoreStatus.setAttribute("aria-live","polite");
      restorePanel.append(fileInput, restorePassword, modeLabel, preview, restoreButton, restoreStatus);
      layout.append(createPanel, restorePanel);
      root.appendChild(layout);

      const info = el("section", "bk-information");
      const localInfo = el("article", "bk-info-card");
      localInfo.append(el("h3", "", "Included in this backup"));
      const included = el("ul", "");
      [
        "AIRA local chat state, preferences and unsent drafts stored in this browser.",
        "Saved Code Lab projects and Data Studio datasets.",
        "Other non-sensitive AIRA browser storage items using the aira_ namespace."
      ].forEach(item => included.appendChild(el("li", "", item)));
      localInfo.appendChild(included);
      const excludedInfo = el("article", "bk-info-card");
      excludedInfo.append(el("h3", "", "Not included"));
      const excluded = el("ul", "");
      [
        "Login sessions, cookies, passwords, API keys or authentication secrets.",
        "Cloud-saved chats, server projects, team data and account records.",
        "IndexedDB, browser cache and downloaded files outside AIRA localStorage."
      ].forEach(item => excluded.appendChild(el("li", "", item)));
      excludedInfo.appendChild(excluded);
      info.append(localInfo, excludedInfo);
      root.appendChild(info);

      const foot = el("p", "bk-footnote", "Keep your backup file and password in a safe place. AIRA cannot recover a forgotten backup password. The backup is created and encrypted entirely in your browser; it is not uploaded to AIRA servers.");
      root.appendChild(foot);

      let selectedBackup = null;
      let unlocked = null;
      const refreshCount = () => {
        try {
          const data = localEntries();
          dataCount.textContent = data.entries.length + " items";
          dataHint.textContent = Math.round(data.total / 1024) + " KB of AIRA browser data found.";
        } catch (error) {
          dataCount.textContent = "Limit reached";
          dataHint.textContent = error.message;
        }
      };
      refreshCount();

      createButton.addEventListener("click", async () => {
        createStatus.textContent = "";
        const password = createPassword.value;
        if (!window.isSecureContext || !crypto || !crypto.subtle) {
          createStatus.textContent = "Secure browser encryption is unavailable. Open AIRA using HTTPS in a modern browser.";
          return;
        }
        if (password.length < 8) {
          createStatus.textContent = "Use at least 8 characters for the backup password.";
          return;
        }
        if (password !== confirmPassword.value) {
          createStatus.textContent = "The passwords do not match.";
          return;
        }
        createButton.disabled = true;
        createButton.textContent = "Encrypting local data…";
        try {
          const snapshot = localEntries();
          if (!snapshot.entries.length) throw new Error("No local AIRA data was found on this browser yet.");
          const payload = new TextEncoder().encode(JSON.stringify({
            format: FORMAT,
            version: VERSION,
            createdAt: new Date().toISOString(),
            items: snapshot.entries
          }));
          const salt = crypto.getRandomValues(new Uint8Array(16));
          const iv = crypto.getRandomValues(new Uint8Array(12));
          const key = await deriveKey(password, salt, ["encrypt"]);
          const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, payload);
          const envelope = {
            format: FORMAT,
            version: VERSION,
            encrypted: true,
            createdAt: new Date().toISOString(),
            itemCount: snapshot.entries.length,
            encryption: {
              algorithm: "AES-GCM",
              kdf: "PBKDF2",
              hash: "SHA-256",
              iterations: KDF_ITERATIONS,
              salt: bytesToBase64(salt),
              iv: bytesToBase64(iv)
            },
            payload: bytesToBase64(new Uint8Array(encrypted))
          };
          const stamp = new Date().toISOString().replace(/[:.]/g,"-");
          download("aira-backup-" + stamp + ".aira-backup", JSON.stringify(envelope));
          createStatus.textContent = "Encrypted backup created. " + snapshot.entries.length + " local items exported.";
          createPassword.value = ""; confirmPassword.value = "";
        } catch (error) {
          createStatus.textContent = error.message || "Could not create the backup.";
        } finally {
          createButton.disabled = false;
          createButton.textContent = "Create encrypted backup";
        }
      });

      fileInput.addEventListener("change", async () => {
        selectedBackup = null; unlocked = null; restoreButton.disabled=true; restoreButton.textContent="Unlock backup first";
        restorePassword.disabled = false; restorePassword.value = "";
        restoreStatus.textContent = "";
        preview.replaceChildren(el("b","","Checking backup file…"));
        try {
          selectedBackup = await parseBackup(fileInput.files && fileInput.files[0]);
          const date = selectedBackup.envelope.createdAt ? new Date(selectedBackup.envelope.createdAt).toLocaleString() : "Unknown date";
          preview.replaceChildren(
            el("b","","Encrypted AIRA backup"),
            el("span","",String(selectedBackup.envelope.itemCount || "Unknown") + " items · Created " + date),
            el("span","","Unlock the file to validate its contents before restoring.")
          );
          restoreButton.disabled=false;
          restoreButton.textContent="Unlock and validate";
        } catch(error) {
          preview.replaceChildren(el("b","","Backup could not be read"),el("span","",error.message));
          restoreStatus.textContent=error.message;
        }
      });

      restoreButton.addEventListener("click", async () => {
        restoreStatus.textContent="";
        if (!selectedBackup) return;
        restoreButton.disabled=true;
        restoreButton.textContent=unlocked ? "Restoring…" : "Unlocking…";
        try {
          if (!unlocked) {
            unlocked = await decryptBackup(selectedBackup, restorePassword.value);
            const bytes = unlocked.items.reduce((n,item)=>n+item.key.length+item.value.length,0);
            const date = unlocked.createdAt ? new Date(unlocked.createdAt).toLocaleString() : "Unknown date";
            preview.replaceChildren(
              el("b","","Backup verified"),
              el("span","",unlocked.items.length + " local items · " + Math.round(bytes/1024) + " KB"),
              el("span","","Backup date: " + date),
              el("span","","Choose Merge or Replace matching items, then press Restore.")
            );
            restoreButton.textContent="Restore " + unlocked.items.length + " items";
            restoreButton.disabled=false;
            restorePassword.disabled=true;
            return;
          }
          const result = restoreItems(unlocked.items, modeSelect.value);
          restoreStatus.textContent = result.written + " items restored. " + result.kept + " existing values were kept. Reload AIRA or reopen a tool to refresh its view.";
          restoreButton.textContent="Restore complete";
          preview.appendChild(el("span","",modeSelect.value === "merge" ? "Merge completed without deleting current items." : "Only matching keys from this backup were replaced; other local data was left untouched."));
          restoreButton.disabled=true;
          restorePassword.value="";
          refreshCount();
        } catch(error) {
          restoreStatus.textContent=error.message || "Restore failed.";
          if (String(error.message || "").startsWith("Could not unlock")) {
            unlocked=null; restorePassword.disabled=false; restoreButton.textContent="Unlock and validate";
          } else {
            restoreButton.textContent=unlocked ? "Retry restore" : "Unlock and validate";
          }
          restoreButton.disabled=false;
        }
      });
    }
  };
})();