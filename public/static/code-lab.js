(() => {
  "use strict";

  const K = window.AiraKit;
  const V = window.AiraViews = window.AiraViews || {};
  const STORAGE_KEY = "aira_code_lab_projects_v1";
  const MAX_PROJECTS = 20;

  const LANGUAGES = [
    {id:"web",name:"Web (HTML + CSS + JavaScript)",ext:"html",group:"Web",run:true},
    {id:"html",name:"HTML",ext:"html",group:"Web",run:true},
    {id:"css",name:"CSS",ext:"css",group:"Web",run:true},
    {id:"javascript",name:"JavaScript",ext:"js",group:"Web",run:true},
    {id:"typescript",name:"TypeScript",ext:"ts",group:"Web"},
    {id:"python",name:"Python",ext:"py",group:"General purpose"},{id:"c",name:"C",ext:"c",group:"General purpose"},{id:"cpp",name:"C++",ext:"cpp",group:"General purpose"},
    {id:"java",name:"Java",ext:"java",group:"General purpose"},{id:"csharp",name:"C#",ext:"cs",group:"General purpose"},{id:"go",name:"Go",ext:"go",group:"General purpose"},{id:"rust",name:"Rust",ext:"rs",group:"General purpose"},
    {id:"ruby",name:"Ruby",ext:"rb",group:"General purpose"},{id:"php",name:"PHP",ext:"php",group:"General purpose"},{id:"kotlin",name:"Kotlin",ext:"kt",group:"General purpose"},{id:"swift",name:"Swift",ext:"swift",group:"General purpose"},
    {id:"dart",name:"Dart",ext:"dart",group:"General purpose"},{id:"lua",name:"Lua",ext:"lua",group:"General purpose"},{id:"perl",name:"Perl",ext:"pl",group:"General purpose"},{id:"scala",name:"Scala",ext:"scala",group:"General purpose"},
    {id:"haskell",name:"Haskell",ext:"hs",group:"General purpose"},{id:"julia",name:"Julia",ext:"jl",group:"General purpose"},{id:"elixir",name:"Elixir",ext:"ex",group:"General purpose"},{id:"erlang",name:"Erlang",ext:"erl",group:"General purpose"},{id:"fsharp",name:"F#",ext:"fs",group:"General purpose"},
    {id:"r",name:"R",ext:"r",group:"Data & query"},{id:"sql",name:"SQL",ext:"sql",group:"Data & query"},{id:"json",name:"JSON",ext:"json",group:"Data & query"},{id:"yaml",name:"YAML",ext:"yaml",group:"Data & query"},{id:"xml",name:"XML",ext:"xml",group:"Data & query"},{id:"markdown",name:"Markdown",ext:"md",group:"Data & query"},{id:"toml",name:"TOML",ext:"toml",group:"Data & query"},
    {id:"bash",name:"Bash / Shell",ext:"sh",group:"Shell & config"},{id:"powershell",name:"PowerShell",ext:"ps1",group:"Shell & config"},{id:"dockerfile",name:"Dockerfile",ext:"Dockerfile",group:"Shell & config"},{id:"solidity",name:"Solidity",ext:"sol",group:"Smart contracts"}
  ];
  const LANG = Object.fromEntries(LANGUAGES.map(item => [item.id,item]));
  // These languages execute in OneCompiler's embedded runtime. Data/config formats
  // remain editable/downloadable but are not presented as executable programs.
  const CLOUD_LANGUAGES = Object.freeze({
    typescript:"typescript", python:"python", c:"c", cpp:"cpp", java:"java",
    csharp:"csharp", go:"go", rust:"rust", ruby:"ruby", php:"php", kotlin:"kotlin",
    swift:"swift", dart:"dart", lua:"lua", perl:"perl", scala:"scala", haskell:"haskell",
    julia:"julia", elixir:"elixir", erlang:"erlang", fsharp:"fsharp", r:"r",
    bash:"bash", powershell:"powershell", solidity:"solidity"
  });
  const ONECOMPILER_ORIGIN = "https://onecompiler.org";
  const ONECOMPILER_EMBED_URL = ONECOMPILER_ORIGIN + "/embed/?listenToEvents=true&codeChangeEvent=true&theme=dark&fontSize=14";
  const CODE_STARTERS = {
    html:'<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><title>My page</title></head>\n<body>\n  <h1>Hello, world!</h1>\n  <p>My first HTML page.</p>\n</body>\n</html>',
    css:'body { font-family: system-ui, sans-serif; background: #100b1d; color: white; padding: 2rem; }\nh1 { color: #c4a4ff; }',
    javascript:'const message = "Hello from JavaScript!";\nconsole.log(message);\nconst heading = document.createElement("h1");\nheading.textContent = message;\ndocument.body.appendChild(heading);',
    typescript:'type User = { name: string; year: number };\nconst user: User = { name: "AIRA", year: 2026 };\nconsole.log("Hello, " + user.name);',
    python:'def greet(name):\n    return "Hello, " + name + "!"\n\nprint(greet("AIRA"))',
    c:'#include <stdio.h>\n\nint main(void) {\n    printf("Hello, world!\\n");\n    return 0;\n}',
    cpp:'#include <iostream>\nusing namespace std;\nint main() { cout << "Hello, world!" << endl; return 0; }',
    java:'public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello, world!");\n    }\n}',
    csharp:'using System;\nclass Program { static void Main() { Console.WriteLine("Hello, world!"); } }',
    go:'package main\nimport "fmt"\nfunc main() { fmt.Println("Hello, world!") }',
    rust:'fn main() {\n    println!("Hello, world!");\n}',
    ruby:'def greet(name)\n  "Hello, " + name + "!"\nend\nputs greet("AIRA")',
    php:'<?php\n$name = "AIRA";\necho "Hello, " . $name . "!\\n";\n?>',
    kotlin:'fun main() { println("Hello, world!") }',swift:'let name = "AIRA"\nprint("Hello, " + name + "!")',dart:'void main() { print("Hello, world!"); }',
    lua:'local name = "AIRA"\nprint("Hello, " .. name .. "!")',perl:'use strict;\nuse warnings;\nmy $name = "AIRA";\nprint "Hello, $name!\\n";',
    scala:'object Main { def main(args: Array[String]): Unit = println("Hello, world!") }',haskell:'main :: IO ()\nmain = putStrLn "Hello, world!"',julia:'name = "AIRA"\nprintln("Hello, ", name, "!")',
    elixir:'name = "AIRA"\nIO.puts("Hello, " <> name <> "!")',erlang:'-module(main).\n-export([start/0]).\nstart() -> io:format("Hello, world!~n").',fsharp:'printfn "Hello, world!"',
    r:'name <- "AIRA"\nmessage <- paste("Hello,", name, "!")\nprint(message)',
    sql:'CREATE TABLE students (id INTEGER PRIMARY KEY, name VARCHAR(80));\nINSERT INTO students (id, name) VALUES (1, \'AIRA\');\nSELECT * FROM students;',
    json:'{\n  "name": "AIRA",\n  "version": 1,\n  "active": true\n}',yaml:'app:\n  name: AIRA\n  version: 1\n  enabled: true',
    xml:'<?xml version="1.0" encoding="UTF-8"?>\n<app><name>AIRA</name><version>1</version></app>',
    markdown:'# My Notes\n\nWrite **bold** text, lists, links, and code:\n\n- First point\n- Second point',
    toml:'name = "AIRA"\nversion = "1.0.0"\nenabled = true\n\n[settings]\ntheme = "dark"',
    bash:'#!/usr/bin/env bash\nset -euo pipefail\nname="AIRA"\necho "Hello, $name!"',powershell:'$name = "AIRA"\nWrite-Output "Hello, $name!"',
    dockerfile:'FROM python:3.12-slim\nWORKDIR /app\nCOPY . .\nCMD ["python", "app.py"]',
    solidity:'// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\ncontract HelloAira { string public message = "Hello, world!"; }'
  };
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

  const owner=()=>{const state=window.AiraApp?.state;return state?.temporary?null:state?.accountId!=null?"account-"+state.accountId:state?.user?"email-"+state.user:"guest"};
  const storageKey=()=>owner()?STORAGE_KEY+":"+owner():null;
  const aliases={py:"python",python3:"python",cxx:"cpp","c++":"cpp",cc:"cpp",h:"c",hpp:"cpp","c#":"csharp",cs:"csharp",js:"javascript",jsx:"javascript",ts:"typescript",tsx:"typescript",sh:"bash",shell:"bash",ps1:"powershell",yml:"yaml",md:"markdown",kt:"kotlin",rb:"ruby",rs:"rust",hs:"haskell",jl:"julia",pl:"perl",ex:"elixir",erl:"erlang",fs:"fsharp",sol:"solidity",htm:"html",mysql:"sql",postgresql:"sql",sqlite:"sql"};
  function languageForFile(path,hint=""){
    const name=String(path).split("/").pop().toLowerCase(),ext=name.split(".").pop(),key=String(hint).toLowerCase();
    return LANG[key]?key:aliases[key]||aliases[ext]||LANGUAGES.find(x=>x.ext.toLowerCase()===ext||x.id===ext)?.id||null;
  }
  let pendingSource=null;
  window.AiraCodeLab={languageForFile,storageKey,openSource(path,content,hint=""){
    const lang=languageForFile(path,hint),activeOwner=owner();
    if(!lang||lang==="web"||!activeOwner||typeof content!=="string"||content.length>100000)return false;
    pendingSource={path,content,lang,owner:activeOwner};location.hash="#/codelab";return true;
  }};
  document.addEventListener("aira:update",()=>{if(pendingSource&&pendingSource.owner!==owner())pendingSource=null});
  function readProjects() {
    try {
      const key=storageKey();if(!key)return [];
      const value = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(value) ? value.filter(p => p && typeof p.id === "string" && p.files) : [];
    } catch (_) { return []; }
  }
  function writeProjects(items) {
    try {
      localStorage.setItem(storageKey(), JSON.stringify(items.slice(0, MAX_PROJECTS)));
      return true;
    } catch (_) { return false; }
  }
  function starter(key, language) {
    const selected = LANG[language || "web"] || LANG.web;
    if (selected.id !== "web") return { id:newId(), name:selected.name+" project", language:selected.id, starter:"default", updatedAt:Date.now(), files:{code:CODE_STARTERS[selected.id]||""} };
    const source = STARTERS[key] || STARTERS.webpage;
    return { id:newId(), name:source.label, starter:key, language:"web", updatedAt:Date.now(), files:{html:source.html,css:source.css,js:source.js} };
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
      const mountedOwner=owner();
      root.replaceChildren();
      root.className = "view page-wrap codelab-view";

      const intro = make("div", "page-head");
      intro.append(make("h2", "", "AIRA Code Lab"), make("p", "muted", "Edit web, Python, C, C++, Java, SQL and other languages. Browser previews are isolated; external compiler runs require confirmation."));
      root.appendChild(intro);

      const workspace = make("section", "cl-workspace");
      const toolbar = make("div", "cl-toolbar");
      const nameField = make("input", "cl-project-name");
      nameField.type = "text"; nameField.maxLength = 50; nameField.placeholder = "Project name"; nameField.setAttribute("aria-label", "Project name");
      const languageSelect = make("select", "cl-language-select");
      languageSelect.setAttribute("aria-label", "Programming language");
      let previousGroup = "", optionGroup = null;
      LANGUAGES.forEach(lang => {
        if (lang.group !== previousGroup) { previousGroup = lang.group; optionGroup = document.createElement("optgroup"); optionGroup.label = previousGroup; languageSelect.appendChild(optionGroup); }
        const option = make("option", "", lang.name); option.value = lang.id; optionGroup.appendChild(option);
      });
      const projectSelect = make("select", "cl-project-select");
      projectSelect.setAttribute("aria-label", "Saved local projects");
      const templateSelect = make("select", "cl-template-select");
      templateSelect.setAttribute("aria-label", "Starter template");
      Object.keys(STARTERS).forEach(key => {
        const option = make("option", "", STARTERS[key].label); option.value = key; templateSelect.appendChild(option);
      });
      const newButton = make("button", "cl-button secondary", "New project");
      const saveButton = make("button", "cl-button secondary", "Save draft");
      toolbar.append(nameField, languageSelect, projectSelect, templateSelect, newButton, saveButton);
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
      const sourceTab = make("button", "cl-tab", "SOURCE");
      sourceTab.type = "button"; sourceTab.setAttribute("aria-pressed", "true"); tabBar.appendChild(sourceTab);
      const editorFoot = make("div", "cl-editor-foot");
      const languageLabel = make("span", "", "HTML");
      const extensionLabel = make("span", "", ".html");
      const lineLabel = make("span", "", "1 line");
      const charLabel = make("span", "", "0 characters");
      editorFoot.append(languageLabel, extensionLabel, lineLabel, charLabel);
      editorPanel.insertBefore(tabBar, editors.html);
      editorPanel.appendChild(editorFoot);
      main.appendChild(editorPanel);

      const previewPanel = make("section", "cl-panel cl-preview-panel");
      const previewHead = make("div", "cl-panel-head");
      previewHead.append(make("b", "", "LIVE PREVIEW"), make("span", "cl-preview-note", "Runs only when you press Run"));
      let frame = make("iframe", "cl-frame");
      frame.setAttribute("sandbox", "allow-scripts");
      frame.setAttribute("title", "AIRA Code Lab isolated webpage preview");
      frame.setAttribute("referrerpolicy", "no-referrer");
      frame.loading = "lazy";
      const compilerFrame = make("iframe", "cl-compiler-frame");
      compilerFrame.setAttribute("title", "AIRA embedded multi-language compiler");
      compilerFrame.setAttribute("referrerpolicy", "no-referrer");
      compilerFrame.setAttribute("loading", "lazy");
      compilerFrame.setAttribute("allow", "clipboard-read; clipboard-write");
      compilerFrame.hidden = true;
      const runtimeInfo = make("div", "cl-runtime-info", "Select a language, then press Run.");
      previewPanel.append(previewHead, frame, compilerFrame, runtimeInfo);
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

      const note = make("p", "cl-safety-note", "HTML, CSS and JavaScript run in a restricted browser preview. Supported programming languages use the embedded OneCompiler runner; source code is sent to that service for execution. Never paste passwords, API keys or personal information.");
      workspace.appendChild(note);
      root.appendChild(workspace);

      let project = starter("webpage", "web");
      let currentTab = "html";
      let saveTimer = null;
      let consoleCount = 0;
      let activeCompilerRunId = "", approvedRun=null;

      function isWeb() { return project.language === "web"; }
      function currentLanguage() { return LANG[project.language] || LANG.web; }
      function canRun() { return project.language==="sql" || !!currentLanguage().run || !!CLOUD_LANGUAGES[project.language]; }
      function setStatus(text, bad) { status.textContent=text; status.classList.toggle("is-error",!!bad); }
      function updateCounts() {
        const value=editors[currentTab].value;
        languageLabel.textContent=isWeb()?currentTab.toUpperCase():currentLanguage().name;
        extensionLabel.textContent="."+(isWeb()?({html:"html",css:"css",js:"js"}[currentTab]):currentLanguage().ext);
        lineLabel.textContent=(value?value.split("\n").length:1)+" lines";
        charLabel.textContent=value.length+" characters";
      }
      function configureEditor() {
        const localRun = !!currentLanguage().run;
        const cloudRun = !!CLOUD_LANGUAGES[project.language], sqlRun=project.language==="sql";
        compilerFrame.hidden = true;
        if(isWeb()) {
          sourceTab.hidden=true;
          ["html","css","js"].forEach(key=>{tabButtons[key].hidden=false;editors[key].hidden=key!==currentTab;});
          runButton.disabled=false;runButton.textContent="▶ Run";frame.hidden=false;
          runtimeInfo.textContent="HTML, CSS and JavaScript execute in a restricted browser preview.";
        } else {
          sourceTab.hidden=false;sourceTab.textContent=currentLanguage().name.toUpperCase();
          Object.keys(editors).forEach(key=>{tabButtons[key].hidden=true;editors[key].hidden=key!=="html";});
          runButton.disabled=!localRun && !cloudRun&&!sqlRun;
          runButton.textContent=sqlRun?"▶ Run SQL scratch":localRun?"▶ Run":cloudRun?"▶ Run code":"Not executable";
          frame.hidden=!localRun;
          if(localRun) runtimeInfo.textContent="Restricted browser preview for "+currentLanguage().name+".";
          else if(sqlRun) runtimeInfo.textContent="Real SQLite in a fresh temporary database per Run. No access to AIRA or other account databases. Include your CREATE/INSERT statements in the same script.";
          else if(cloudRun) runtimeInfo.textContent=currentLanguage().name+" runs in the embedded OneCompiler environment. Its Result and STDIN panels appear here when you press Run.";
          else runtimeInfo.textContent=currentLanguage().name+" is a data, markup or configuration format, not a program runtime. You can still edit, save and download it.";
        }
        runtimeInfo.classList.toggle("is-source-only",!localRun && !cloudRun&&!sqlRun);
        updateCounts();
      }
      function refreshTemplates() {
        templateSelect.replaceChildren();
        if(isWeb()) {
          Object.keys(STARTERS).forEach(key=>{const option=make("option","",STARTERS[key].label);option.value=key;templateSelect.appendChild(option);});
          templateSelect.disabled=false;templateSelect.value=project.starter||"webpage";
        } else {
          const option=make("option","","Default "+currentLanguage().name+" starter");option.value="default";templateSelect.appendChild(option);templateSelect.disabled=true;
        }
      }
      function applyProject() {
        project.language=project.language||(project.files&&Object.prototype.hasOwnProperty.call(project.files,"code")?"python":"web");
        languageSelect.value=LANG[project.language]?project.language:"web";project.language=languageSelect.value;
        nameField.value=project.name||"Untitled project";currentTab="html";
        if(isWeb()) {
          editors.html.value=String(project.files.html||"");editors.css.value=String(project.files.css||"");editors.js.value=String(project.files.js||"");
        } else {
          editors.html.value=String(project.files.code!==undefined?project.files.code:(project.files.html||CODE_STARTERS[project.language]||""));
          editors.css.value="";editors.js.value="";
        }
        configureEditor();refreshTemplates();
      }
      function refreshProjectList() {
        const items = readProjects();
        projectSelect.replaceChildren();
        const current = make("option", "", "Saved projects (" + items.length + ")");
        current.value = "";
        projectSelect.appendChild(current);
        items.forEach(item => {
          const lang = LANG[item.language || "web"] || LANG.web;
          const option = make("option", "", (item.name || "Untitled project") + " · " + lang.name);
          option.value = item.id; projectSelect.appendChild(option);
        });
        projectSelect.value = "";
      }
      function storeCurrent(quiet) {
        if(!mountedOwner||mountedOwner!==owner()){setStatus("Account changed; reopen Code Lab.",true);return false;}
        project.name = (nameField.value.trim() || "Untitled project").slice(0, 50);
        project.files = isWeb() ? { html:editors.html.value,css:editors.css.value,js:editors.js.value } : { code:editors.html.value };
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
        if(!value||!value.files)return;activeCompilerRunId=newId();project=clone(value);applyProject();refreshProjectList();setStatus("Project opened");
        if(currentLanguage().run)run();else consoleList.replaceChildren(make("p","cl-console-empty","Source opened. Press Run to use an available compiler."));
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
      function filesForPreview() {
        if(isWeb())return {html:editors.html.value,css:editors.css.value,js:editors.js.value};
        if(project.language==="html")return {html:editors.html.value,css:"",js:""};
        if(project.language==="css")return {html:"<main><h1>AIRA CSS preview</h1><p>Edit CSS to style this page.</p></main>",css:editors.html.value,js:""};
        return {html:"<main><h1>JavaScript preview</h1><p>Use the output console to inspect logs.</p></main>",css:"body{font:16px system-ui;padding:24px;background:#100b1d;color:#f5f0ff}",js:editors.html.value};
      }
      function submitCompilerCode() {
        const compilerLanguage = CLOUD_LANGUAGES[project.language];
        if(!compilerLanguage || !compilerFrame.contentWindow||!approvedRun||approvedRun.id!==activeCompilerRunId||approvedRun.owner!==owner()||approvedRun.language!==project.language||approvedRun.code!==editors.html.value){setStatus("Code changed; press Run to approve the current source.",true);return;}
        const lang = currentLanguage();
        const baseName = project.language === "java" ? "Main" : project.language === "csharp" ? "Program" : "main";
        const fileName = baseName + "." + lang.ext;
        const runId = activeCompilerRunId;
        compilerFrame.contentWindow.postMessage({
          eventType:"populateCode",
          language:compilerLanguage,
          files:[{name:fileName,content:approvedRun.code}]
        }, ONECOMPILER_ORIGIN);
        consoleCount = 0;
        consoleList.replaceChildren(make("p","cl-console-empty","Execution output appears in the embedded runner's Result panel. Use its STDIN panel when your program asks for input."));
        runtimeInfo.textContent=lang.name+" is running in OneCompiler. Results and input are shown inside the embedded runner.";
        window.setTimeout(() => {
          if(runId !== activeCompilerRunId || !compilerFrame.contentWindow||approvedRun?.owner!==owner()) return;
          compilerFrame.contentWindow.postMessage({eventType:"triggerRun"}, ONECOMPILER_ORIGIN);
          setStatus("Execution started in OneCompiler");
        }, 550);
      }
      function runCloud() {
        activeCompilerRunId = newId();
        approvedRun={id:activeCompilerRunId,owner:owner(),language:project.language,code:editors.html.value};
        storeCurrent(true);
        frame.hidden=true;
        compilerFrame.hidden=false;
        setStatus("Connecting to compiler…");
        runtimeInfo.textContent="Opening the embedded compiler. Your source code is sent to OneCompiler for execution; do not enter passwords, API keys or personal information.";
        if(compilerFrame.dataset.ready === "1") {
          submitCompilerCode();
          return;
        }
        if(compilerFrame.dataset.loading === "1") return;
        compilerFrame.dataset.loading="1";
        const requestedRun=activeCompilerRunId;
        compilerFrame.addEventListener("load", () => {
          compilerFrame.dataset.ready="1";
          delete compilerFrame.dataset.loading;
          if(requestedRun===activeCompilerRunId&&mountedOwner===owner())submitCompilerCode();
        }, {once:true});
        compilerFrame.addEventListener("error", () => {
          delete compilerFrame.dataset.loading;
          setStatus("Compiler could not load", true);
          runtimeInfo.textContent="OneCompiler could not be loaded. Check your connection or try again later.";
        }, {once:true});
        compilerFrame.src=ONECOMPILER_EMBED_URL;
      }
      async function runSQLScratch(){
        if(!mountedOwner||mountedOwner!==owner()||window.AiraApp?.state?.temporary){setStatus("Sign in with a normal session before running SQL.",true);return;}
        const source=editors.html.value,runId=activeCompilerRunId=newId();runButton.disabled=true;setStatus("Running isolated SQLite scratch…");consoleCount=0;
        try{
          const response=await fetch("/api/coding/sql",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({sql:source})});
          const result=await response.json();if(runId!==activeCompilerRunId||mountedOwner!==owner()||project.language!=="sql")return;
          if(!response.ok)throw Error(result.error||"SQL scratch unavailable.");
          if(editors.html.value!==source){setStatus("SQL source changed since this run; run again for current results.",true);return;}
          for(const statement of result.results||[]){
            if(statement.status==="failed")appendConsole("error","Statement "+statement.statement+": "+statement.message);
            else if(statement.columns){appendConsole("log",statement.columns.join(" | "));for(const row of statement.rows)appendConsole("log",row.map(value=>value==null?"NULL":String(value)).join(" | "));if(statement.truncated)appendConsole("warn","Result truncated by scratch limit.");}
            else appendConsole("log","Statement "+statement.statement+" complete · affected rows: "+statement.affected);
          }
          setStatus(result.ok?"SQLite scratch completed · data discarded":"SQLite scratch stopped at error",!result.ok);
        }catch(e){if(runId===activeCompilerRunId&&mountedOwner===owner())setStatus(e.message,true);}
        finally{if(runId===activeCompilerRunId&&mountedOwner===owner()&&project.language==="sql")runButton.disabled=false;}
      }
      function run() {
        if(!canRun())return;
        if(project.language==="sql"){void runSQLScratch();return;}
        if(!currentLanguage().run) {
          if(!mountedOwner||mountedOwner!==owner())return;
          if(!window.confirm("Send this source file to OneCompiler for execution? Do not send secrets or private data."))return;
          runCloud();
          return;
        }
        activeCompilerRunId = newId();
        storeCurrent(true);
        consoleCount = 0;
        consoleList.replaceChildren();
        consoleEmpty.textContent = "Running your code…";
        consoleList.appendChild(consoleEmpty);
        activeRunId = newId();
        // Use a fresh opaque sandbox for every run. A srcdoc would inherit
        // the chat page's policy, which intentionally blocks inline scripts.
        const next = frame.cloneNode(false);
        const preview = makePreviewDocument(filesForPreview(), activeRunId);
        next.setAttribute("allow", "camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'");
        next.src = "/aira-stage";
        next.sendProject = port => {
          port.postMessage({page:"index.html", files:[{path:"index.html",content:preview}]});
          port.close();
        };
        frame.replaceWith(next);
        frame = next;
        activeFrame = frame;
        compilerFrame.hidden=true;
        frame.hidden=false;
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
        const safe=(nameField.value.trim()||"aira-project").replace(/[^a-z0-9-_]+/gi,"-").toLowerCase();
        if(isWeb()) {
          const content=makeExport({html:editors.html.value,css:editors.css.value,js:editors.js.value},nameField.value);
          K.download(safe+".html",content,"text/html;charset=utf-8");
        } else {
          const ext=currentLanguage().ext;
          const mime=({js:"text/javascript",json:"application/json",md:"text/markdown",html:"text/html",css:"text/css"})[ext]||"text/plain";
          K.download(safe+"."+ext,editors.html.value,mime+";charset=utf-8");
        }
        setStatus("Source file downloaded");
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
        activeCompilerRunId=newId();storeCurrent(true);project=starter(templateSelect.value,languageSelect.value);applyProject();setStatus("New project created");
        if(currentLanguage().run)run();
      });
      languageSelect.addEventListener("change", () => {
        const next=languageSelect.value;if(!LANG[next]||next===project.language)return;if(saveTimer)clearTimeout(saveTimer);
        const previous=project.language||"web";languageSelect.value=previous;storeCurrent(true);
        project=starter(next==="web"?"webpage":"default",next);languageSelect.value=next;applyProject();
        if(currentLanguage().run)run();
        else {activeCompilerRunId=newId();consoleCount=0;consoleList.replaceChildren(make("p","cl-console-empty","Source ready. Use Run if this language has an available compiler."));setStatus("Source editor ready");}
      });
      projectSelect.addEventListener("change", () => {
        const selected = readProjects().find(item => item.id === projectSelect.value);
        if (selected) loadProject(selected);
      });
      templateSelect.addEventListener("change", () => {
        if (!isWeb()) return;
        const selected = STARTERS[templateSelect.value];
        if (!selected) return;
        project.files = { html: selected.html, css: selected.css, js: selected.js };
        project.starter = templateSelect.value;
        ["html", "css", "js"].forEach(key => { editors[key].value = project.files[key]; });
        scheduleSave();
      });
      resetButton.addEventListener("click", () => {
        if(!window.confirm("Replace the current code with the selected starter template?"))return;
        if(isWeb()){const selected=STARTERS[project.starter]||STARTERS.webpage;["html","css","js"].forEach(key=>{editors[key].value=selected[key];});}
        else editors.html.value=CODE_STARTERS[project.language]||"";
        scheduleSave();if(currentLanguage().run)run();
      });
      downloadButton.addEventListener("click", downloadHTML);
      exportButton.addEventListener("click", () => {
        storeCurrent(true);
        K.download((nameField.value.trim() || "aira-project").replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() + ".json",
          JSON.stringify({ name: nameField.value, language: project.language, files: project.files }, null, 2),
          "application/json;charset=utf-8");
        setStatus("Project JSON exported");
      });
      clearConsole.addEventListener("click", () => {
        consoleCount = 0; consoleList.replaceChildren();
        consoleList.appendChild(make("p", "cl-console-empty", "Console cleared."));
      });

      const incoming=pendingSource;pendingSource=null;
      if(incoming&&incoming.owner===mountedOwner&&mountedOwner===owner()){
        project=starter("default",incoming.lang);project.name=incoming.path.split("/").pop().slice(0,50);project.files={code:incoming.content};
      }
      applyProject();
      refreshProjectList();
      if(currentLanguage().run&&!incoming)run();
      else consoleList.replaceChildren(make("p","cl-console-empty","Source ready to edit and export. Nothing has been sent to a compiler."));

      if (window.__airaOneCompilerMessage) window.removeEventListener("message", window.__airaOneCompilerMessage);
      window.__airaOneCompilerMessage = event => {
        if (mountedOwner!==owner()||compilerFrame.hidden||event.origin !== ONECOMPILER_ORIGIN || event.source !== compilerFrame.contentWindow || !event.data) return;
        const data = event.data;
        if (typeof data.language !== "string" || !Array.isArray(data.files)) return;
        if (data.language.toLowerCase() !== String(CLOUD_LANGUAGES[project.language] || "").toLowerCase()) return;
        const changedFile = data.files.find(file => file && typeof file.content === "string");
        if (changedFile && editors.html.value !== changedFile.content) {
          editors.html.value = changedFile.content;
          scheduleSave();
        }
      };
      window.addEventListener("message", window.__airaOneCompilerMessage);

      if (window.__airaCodeLabMessage) window.removeEventListener("message", window.__airaCodeLabMessage);
      window.__airaCodeLabMessage = event => {
        const data = event.data;
        if (activeFrame && event.source === activeFrame.contentWindow && event.origin === "null"
            && data === "aira:stage-ready" && event.ports[0] && activeFrame.sendProject) {
          activeFrame.sendProject(event.ports[0]);
          delete activeFrame.sendProject;
          return;
        }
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