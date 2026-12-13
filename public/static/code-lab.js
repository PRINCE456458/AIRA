(() => {
  "use strict";

  const K = window.AiraKit;
  const V = window.AiraViews = window.AiraViews || {};
  const STORAGE_KEY = "aira_code_lab_projects_v1";
  const MAX_PROJECTS = 20;
  let activeFrame = null;
  let activeRunId = "";

  const STARTERS = {
    webpage: {
      label: "Starter webpage",
      html: '<main class="hero">\n  <span class="eyebrow">MY FIRST WEB PROJECT</span>\n  <h1>Hello, web world.</h1>\n  <p>Edit the HTML, CSS and JavaScript, then press Run.</p>\n  <a class="button" href="#features">Explore the page</a>\n</main>\n<section id="features" class="features">\n  <article><b>HTML</b><p>Build the structure.</p></article>\n  <article><b>CSS</b><p>Shape the design.</p></article>\n  <article><b>JavaScript</b><p>Add interactions.</p></article>\n</section>',
      css: 'body {\n  margin: 0;\n  padding: 48px 24px;\n  font-family: system-ui, sans-serif;\n  color: #f5f0ff;\n  background: #100b1d;\n}\n.hero { max-width: 760px; margin: 5vh auto; }\n.eyebrow { color: #c4a4ff; letter-spacing: .16em; font-size: 12px; }\nh1 { font-size: clamp(36px, 7vw, 64px); margin: 14px 0; }\np { color: #c5bbd8; line-height: 1.7; }\n.button { display: inline-block; margin-top: 12px; padding: 12px 18px; border-radius: 10px; background: #8b5cf6; color: white; text-decoration: none; }\n.features { max-width: 760px; margin: 50px auto; display: grid; grid-template-columns: repeat(auto-fit,minmax(150px,1fr)); gap: 12px; }\narticle { padding: 20px; border: 1px solid #45335f; border-radius: 14px; background: #1b1329; }',
      js: 'console.log("AIRA Code Lab is ready!");\n\nconst button = document.querySelector(".button");\nbutton.addEventListener("click", () => {\n  console.log("Explore link clicked.");\n});'
    },
    counter: {
      label: "Interactive counter",
      html: '<main class="counter-card">\n  <p class="eyebrow">JAVASCRIPT PRACTICE</p>\n  <h1>Counter</h1>\n  <output id="count">0</output>\n  <div class="actions">\n    <button id="minus">−</button>\n    <button id="reset">Reset</button>\n    <button id="plus">+</button>\n  </div>\n  <p id="message">Press a button to change the number.</p>\n</main>',
      css: 'body { min-height: 100vh; margin: 0; display: grid; place-items: center; background: #100b1d; color: #f5f0ff; font-family: system-ui, sans-serif; }\n.counter-card { width: min(420px, calc(100% - 40px)); padding: 32px; text-align: center; border: 1px solid #493568; border-radius: 22px; background: #1b1329; box-sizing: border-box; }\n.eyebrow { color: #c4a4ff; letter-spacing: .14em; font-size: 11px; }\noutput { display: block; margin: 22px; font-size: 72px; font-weight: 800; }\n.actions { display: flex; justify-content: center; gap: 10px; }\nbutton { padding: 12px 18px; border: 0; border-radius: 10px; background: #8b5cf6; color: white; font-size: 18px; cursor: pointer; }\n#reset { background: #38284f; }\n#message { color: #c5bbd8; }',
      js: 'let count = 0;\nconst output = document.querySelector("#count");\nconst message = document.querySelector("#message");\nfunction render() {\n  output.textContent = count;\n  message.textContent = count === 0 ? "Ready for the next click." : "You changed the counter " + Math.abs(count) + " step(s).";\n}\ndocument.querySelector("#plus").addEventListener("click", () => { count++; render(); });\ndocument.querySelector("#minus").addEventListener("click", () => { count--; render(); });\ndocument.querySelector("#reset").addEventListener("click", () => { count = 0; render(); });'
    },
    portfolio: {
      label: "Personal portfolio",
      html: '<header class="top"><strong>YOUR NAME</strong><span>Portfolio</span></header>\n<main>\n  <p class="tag">STUDENT · DEVELOPER · CREATOR</p>\n  <h1>Building useful things for the web.</h1>\n  <p class="intro">Write a short introduction about yourself and the work you want to showcase.</p>\n  <section class="projects">\n    <article><small>PROJECT 01</small><h2>My first project</h2><p>Describe what you built and what you learned.</p></article>\n    <article><small>PROJECT 02</small><h2>Another idea</h2><p>Add a second project or a goal you are working towards.</p></article>\n  </section>\n  <button id="contact">Say hello</button>\n</main>',
      css: 'body { margin: 0; background: #0d0b13; color: #f7f2ff; font-family: system-ui, sans-serif; }\n.top { display: flex; justify-content: space-between; padding: 24px 7vw; border-bottom: 1px solid #30253f; color: #c5b8d9; }\nmain { max-width: 900px; margin: 12vh auto; padding: 0 24px; }\n.tag,small { color: #bd91ff; letter-spacing: .13em; font-size: 11px; }\nh1 { max-width: 720px; font-size: clamp(40px,8vw,76px); line-height: 1.05; }\n.intro { max-width: 600px; color: #c1b8d0; line-height: 1.7; }\n.projects { display: grid; grid-template-columns: repeat(auto-fit,minmax(220px,1fr)); gap: 14px; margin: 42px 0; }\narticle { padding: 22px; border: 1px solid #382b4d; border-radius: 15px; background: #171220; }\narticle p { color: #c1b8d0; line-height: 1.6; }\nbutton { padding: 13px 18px; border: 0; border-radius: 10px; background: #8b5cf6; color: white; cursor: pointer; }',
      js: 'document.querySelector("#contact").addEventListener("click", () => {\n  alert("Add your contact link or email here.");\n});'
    }
  };

  const make = (tag, className, text) => {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const newId = () => "cl-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  const clone = value => JSON.parse(JSON.stringify(value));

  function readProjects() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(value) ? value.filter(p => p && typeof p.id === "string" && p.files) : [];
    } catch (_) { return []; }
  }
  function writeProjects(items) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_PROJECTS)));
      return true;
    } catch (_) { return false; }
  }
  function starter(key) {
    const source = STARTERS[key] || STARTERS.webpage;
    return { id: newId(), name: source.label, starter: key, updatedAt: Date.now(), files: { html: source.html, css: source.css, js: source.js } };
  }
  function escapeForInlineScript(value) {
    return encodeURIComponent(value);
  }
  function makePreviewDocument(files, runId) {
    const config = escapeForInlineScript(JSON.stringify({ html: files.html, css: files.css, js: files.js, runId: runId }));
    return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; connect-src \'none\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'">' +
      '<title>AIRA Code Lab Preview</title></head><body><script>' +
      '(function(){' +
      'const cfg=JSON.parse(decodeURIComponent("' + config + '"));' +
      'const send=(type,extra)=>parent.postMessage(Object.assign({source:"aira-code-lab",runId:cfg.runId,type:type},extra||{}),"*");' +
      'const css=document.createElement("style");css.textContent=cfg.css;document.head.appendChild(css);' +
      'document.body.innerHTML=cfg.html;' +
      'const fmt=v=>{if(typeof v==="string")return v;try{return JSON.stringify(v);}catch(_){return String(v);}};' +
      '["log","info","warn","error"].forEach(method=>{const original=console[method].bind(console);console[method]=(...args)=>{original(...args);send("console",{method:method,text:args.map(fmt).join(" ")});};});' +
      'window.addEventListener("error",event=>send("console",{method:"error",text:(event.message||"Script error")+(event.lineno?" · line "+event.lineno:"")}));' +
      'window.addEventListener("unhandledrejection",event=>send("console",{method:"error",text:"Unhandled promise: "+fmt(event.reason)}));' +
      'try{const script=document.createElement("script");script.textContent=cfg.js;document.body.appendChild(script);send("ready");}' +
      'catch(error){send("console",{method:"error",text:error&&error.stack?error.stack:String(error)});}' +
      '})();</script></body></html>';
  }
  function makeExport(files, name) {
    const js = String(files.js || "").replace(/<\/script/gi, "<\\/script");
    const css = String(files.css || "").replace(/<\/style/gi, "<\\/style");
    return '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' +
      String(name || "AIRA Code Lab project").replace(/[<>&"]/g, "") +
      '</title>\n<style>\n' + css + '\n</style>\n</head>\n<body>\n' + files.html + '\n<script>\n' + js + '\n</script>\n</body>\n</html>';
  }

  V.codelab = {
    mount() {},
    show(root) {
      root.replaceChildren();
      root.className = "view page-wrap codelab-view";

      const intro = make("div", "page-head");
      intro.append(make("h2", "", "AIRA Code Lab"), make("p", "muted", "Write HTML, style it with CSS, add JavaScript, and run your webpage in an isolated browser preview."));
      root.appendChild(intro);

      const workspace = make("section", "cl-workspace");
      const toolbar = make("div", "cl-toolbar");
      const nameField = make("input", "cl-project-name");
      nameField.type = "text"; nameField.maxLength = 50; nameField.placeholder = "Project name"; nameField.setAttribute("aria-label", "Project name");
      const projectSelect = make("select", "cl-project-select");
      projectSelect.setAttribute("aria-label", "Saved local projects");
      const templateSelect = make("select", "cl-template-select");
      templateSelect.setAttribute("aria-label", "Starter template");
      Object.keys(STARTERS).forEach(key => {
        const option = make("option", "", STARTERS[key].label); option.value = key; templateSelect.appendChild(option);
      });
      const newButton = make("button", "cl-button secondary", "New project");
      const saveButton = make("button", "cl-button secondary", "Save draft");
      toolbar.append(nameField, projectSelect, templateSelect, newButton, saveButton);
      workspace.appendChild(toolbar);

      const actions = make("div", "cl-actions");
      const runButton = make("button", "cl-button primary", "▶ Run");
      const downloadButton = make("button", "cl-button secondary", "Download HTML");
      const exportButton = make("button", "cl-button secondary", "Export project JSON");
      const resetButton = make("button", "cl-button ghost", "Reset template");
      const status = make("span", "cl-status", "Ready");
      actions.append(runButton, downloadButton, exportButton, resetButton, status);
      workspace.appendChild(actions);

      const main = make("div", "cl-main");
      const editorPanel = make("section", "cl-panel cl-editor-panel");
      const tabBar = make("div", "cl-tabs");
      const editors = {};
      const tabButtons = {};
      ["html", "css", "js"].forEach((kind) => {
        const tab = make("button", "cl-tab", kind.toUpperCase()); tab.type = "button"; tab.setAttribute("aria-pressed", kind === "html" ? "true" : "false");
        const area = make("textarea", "cl-editor");
        area.spellcheck = false; area.autocapitalize = "off"; area.autocomplete = "off"; area.autocorrect = "off";
        area.setAttribute("aria-label", kind.toUpperCase() + " editor");
        area.wrap = "off"; area.hidden = kind !== "html";
        tabBar.appendChild(tab); editors[kind] = area; tabButtons[kind] = tab;
        editorPanel.appendChild(area);
      });
      const editorFoot = make("div", "cl-editor-foot");
      const languageLabel = make("span", "", "HTML");
      const lineLabel = make("span", "", "1 line");
      const charLabel = make("span", "", "0 characters");
      editorFoot.append(languageLabel, lineLabel, charLabel);
      editorPanel.insertBefore(tabBar, editors.html);
      editorPanel.appendChild(editorFoot);
      main.appendChild(editorPanel);

      const previewPanel = make("section", "cl-panel cl-preview-panel");
      const previewHead = make("div", "cl-panel-head");
      previewHead.append(make("b", "", "LIVE PREVIEW"), make("span", "cl-preview-note", "Runs only when you press Run"));
      const frame = make("iframe", "cl-frame");
      frame.setAttribute("sandbox", "allow-scripts");
      frame.setAttribute("title", "AIRA Code Lab isolated webpage preview");
      frame.setAttribute("referrerpolicy", "no-referrer");
      frame.loading = "lazy";
      previewPanel.append(previewHead, frame);
      main.appendChild(previewPanel);
      workspace.appendChild(main);

      const consolePanel = make("section", "cl-panel cl-console-panel");
      const consoleHead = make("div", "cl-panel-head");
      consoleHead.append(make("b", "", "OUTPUT CONSOLE"));
      const clearConsole = make("button", "cl-clear", "Clear");
      consoleHead.appendChild(clearConsole);
      const consoleList = make("div", "cl-console-list");
      const consoleEmpty = make("p", "cl-console-empty", "Run your project to see console messages and errors here.");
      consoleList.appendChild(consoleEmpty);
      consolePanel.append(consoleHead, consoleList);
      workspace.appendChild(consolePanel);

      const note = make("p", "cl-safety-note", "Runs in your browser, not on AIRA servers. The preview blocks network requests and access to the main AIRA page. Avoid putting passwords, API keys or other secrets in test code.");
      workspace.appendChild(note);
      root.appendChild(workspace);

      let project = starter("webpage");
      let currentTab = "html";
      let saveTimer = null;
      let consoleCount = 0;

      function setStatus(text, bad) {
        status.textContent = text;
        status.classList.toggle("is-error", !!bad);
      }
      function updateCounts() {
        const value = editors[currentTab].value;
        languageLabel.textContent = currentTab.toUpperCase();
        lineLabel.textContent = (value ? value.split("\n").length : 1) + " lines";
        charLabel.textContent = value.length + " characters";
      }
      function refreshProjectList() {
        const items = readProjects();
        projectSelect.replaceChildren();
        const current = make("option", "", "Saved projects (" + items.length + ")");
        current.value = "";
        projectSelect.appendChild(current);
        items.forEach(item => {
          const option = make("option", "", item.name || "Untitled project");
          option.value = item.id; projectSelect.appendChild(option);
        });
        projectSelect.value = "";
      }
      function storeCurrent(quiet) {
        project.name = (nameField.value.trim() || "Untitled project").slice(0, 50);
        project.files = { html: editors.html.value, css: editors.css.value, js: editors.js.value };
        project.updatedAt = Date.now();
        const items = readProjects().filter(item => item.id !== project.id);
        items.unshift(clone(project));
        const ok = writeProjects(items);
        refreshProjectList();
        if (ok) setStatus(quiet ? "Autosaved locally" : "Saved on this device");
        else setStatus("Browser storage is full", true);
        return ok;
      }
      function loadProject(value) {
        if (!value || !value.files) return;
        project = clone(value);
        nameField.value = project.name || "Untitled project";
        ["html", "css", "js"].forEach(key => { editors[key].value = String(project.files[key] || ""); });
        refreshProjectList();
        updateCounts();
        setStatus("Project opened");
      }
      function switchTab(kind) {
        currentTab = kind;
        Object.keys(editors).forEach(key => {
          editors[key].hidden = key !== kind;
          tabButtons[key].setAttribute("aria-pressed", key === kind ? "true" : "false");
        });
        updateCounts();
        editors[kind].focus();
      }
      function appendConsole(method, text) {
        if (consoleCount === 0) consoleList.replaceChildren();
        consoleCount++;
        const row = make("div", "cl-console-row " + (method === "error" ? "error" : method === "warn" ? "warn" : ""));
        row.append(make("span", "cl-console-method", method.toUpperCase()), make("span", "cl-console-text", String(text).slice(0, 4000)));
        consoleList.appendChild(row);
        while (consoleList.children.length > 100) consoleList.firstElementChild.remove();
      }
      function run() {
        storeCurrent(true);
        consoleCount = 0;
        consoleList.replaceChildren();
        consoleEmpty.textContent = "Running your code…";
        consoleList.appendChild(consoleEmpty);
        activeRunId = newId();
        activeFrame = frame;
        frame.srcdoc = makePreviewDocument({ html: editors.html.value, css: editors.css.value, js: editors.js.value }, activeRunId);
        setStatus("Running preview…");
      }
      function scheduleSave() {
        setStatus("Unsaved changes");
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => storeCurrent(true), 650);
        updateCounts();
      }
      function downloadHTML() {
        storeCurrent(true);
        const content = makeExport({ html: editors.html.value, css: editors.css.value, js: editors.js.value }, nameField.value);
        K.download((nameField.value.trim() || "aira-webpage").replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() + ".html", content, "text/html;charset=utf-8");
        setStatus("HTML file downloaded");
      }

      nameField.value = project.name;
      ["html", "css", "js"].forEach(key => {
        editors[key].value = project.files[key];
        editors[key].addEventListener("input", scheduleSave);
        editors[key].addEventListener("keydown", event => {
          if (event.key === "Tab") {
            event.preventDefault();
            const start = editors[key].selectionStart, end = editors[key].selectionEnd;
            editors[key].setRangeText("  ", start, end, "end");
            editors[key].dispatchEvent(new Event("input", { bubbles: true }));
          }
          if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
            event.preventDefault(); run();
          }
        });
      });
      nameField.addEventListener("input", scheduleSave);
      Object.keys(tabButtons).forEach(key => tabButtons[key].addEventListener("click", () => switchTab(key)));
      runButton.addEventListener("click", run);
      saveButton.addEventListener("click", () => storeCurrent(false));
      newButton.addEventListener("click", () => {
        storeCurrent(true);
        project = starter(templateSelect.value);
        nameField.value = project.name;
        ["html", "css", "js"].forEach(key => { editors[key].value = project.files[key]; });
        updateCounts(); setStatus("New project created"); run();
      });
      projectSelect.addEventListener("change", () => {
        const selected = readProjects().find(item => item.id === projectSelect.value);
        if (selected) loadProject(selected);
      });
      templateSelect.addEventListener("change", () => {
        const selected = STARTERS[templateSelect.value];
        if (!selected) return;
        project.files = { html: selected.html, css: selected.css, js: selected.js };
        project.starter = templateSelect.value;
        ["html", "css", "js"].forEach(key => { editors[key].value = project.files[key]; });
        scheduleSave();
      });
      resetButton.addEventListener("click", () => {
        const selected = STARTERS[project.starter] || STARTERS.webpage;
        if (!window.confirm("Replace the current code with the selected starter template?")) return;
        ["html", "css", "js"].forEach(key => { editors[key].value = selected[key]; });
        scheduleSave(); run();
      });
      downloadButton.addEventListener("click", downloadHTML);
      exportButton.addEventListener("click", () => {
        storeCurrent(true);
        K.download((nameField.value.trim() || "aira-project").replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() + ".json",
          JSON.stringify({ name: nameField.value, files: { html: editors.html.value, css: editors.css.value, js: editors.js.value } }, null, 2),
          "application/json;charset=utf-8");
        setStatus("Project JSON exported");
      });
      clearConsole.addEventListener("click", () => {
        consoleCount = 0; consoleList.replaceChildren();
        consoleList.appendChild(make("p", "cl-console-empty", "Console cleared."));
      });

      refreshProjectList();
      updateCounts();
      run();

      if (window.__airaCodeLabMessage) window.removeEventListener("message", window.__airaCodeLabMessage);
      window.__airaCodeLabMessage = event => {
        const data = event.data;
        if (!activeFrame || event.source !== activeFrame.contentWindow || !data || data.source !== "aira-code-lab" || data.runId !== activeRunId) return;
        if (data.type === "ready") {
          setStatus("Preview ready");
          if (consoleCount === 0) {
            consoleList.replaceChildren(make("p", "cl-console-empty", "No console messages. Your code ran without reported errors."));
          }
        } else if (data.type === "console") {
          appendConsole(data.method || "log", data.text || "");
          if (data.method === "error") setStatus("Runtime error", true);
        }
      };
      window.addEventListener("message", window.__airaCodeLabMessage);
    }
  };
})();