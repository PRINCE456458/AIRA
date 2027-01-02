// Tool sections, part 1: Writing Studio, Research, PDF & Notes, File Creator, Library, Image Studio.
(() => {
  "use strict";
  const K = window.AiraKit, V = window.AiraViews;
  const { el, call, toast, card, field, input, textarea, select, button, busy, status, say, spinner, empty, needLogin, pageHead, resultBox } = K;

  // ====================== Writing Studio ======================
  const WRITE = [
    ["blog", "Blog post", "topic"], ["article", "Article", "topic"], ["email", "Email", "topic"], ["caption", "Social media captions", "topic"],
    ["rewrite", "Rewrite my text", "text"], ["summarize", "Summarize my text", "text"], ["grammar", "Fix grammar", "text"], ["improve", "Improve my text", "text"],
  ];
  V.write = {
    mount() {},
    show(root) {
      root.replaceChildren();
      pageHead(root, "Writing Studio", "Write blogs, emails and captions, or improve text you already have.");
      if (!K.user()) return needLogin(root, "Log in to use the Writing Studio");
      const c = card();
      const task = select(WRITE.map((w) => [w[0], w[1]])), tone = select([["friendly", "Friendly"], ["professional", "Professional"], ["casual", "Casual"], ["formal", "Formal"], ["persuasive", "Persuasive"], ["funny", "Funny"], ["simple", "Simple"]]);
      const length = select([["short", "Short"], ["medium", "Medium"], ["long", "Long"]], "medium");
      const text = textarea(6, { maxlength: "6000" });
      const label = field("Topic", text);
      const sync = () => {
        const isText = WRITE.find((w) => w[0] === task.value)[2] === "text";
        label.firstChild.textContent = isText ? "Paste your text" : "What should it be about?";
        text.placeholder = isText ? "Paste the text here..." : "Example: Why first-year students should learn Python";
        text.maxLength = isText ? 6000 : 600;
      };
      task.addEventListener("change", sync); sync();
      const row = el("div", "fieldrow"); row.append(field("What do you want?", task), field("Tone", tone), field("Length", length));
      const msg = status(), out = el("div"), go = button("Write it", "primary");
      go.addEventListener("click", () => busy(go, "Writing...", async () => {
        out.replaceChildren(); say(msg, "");
        if (text.value.trim().length < 3) { say(msg, "Please fill in the box first.", true); return; }
        out.appendChild(spinner("Aira is writing..."));
        const isText = WRITE.find((w) => w[0] === task.value)[2] === "text";
        const r = await call("/api/write", "POST", { task: task.value, tone: tone.value, length: length.value, [isText ? "text" : "topic"]: text.value });
        out.replaceChildren();
        if (!r.ok) { say(msg, r.data.error || "Something went wrong.", true); return; }
        out.appendChild(resultBox(r.data.text, "aira-" + task.value));
        say(msg, "Saved to your Library.");
      }));
      c.append(row, label, go, msg, out);
      root.appendChild(c);
    },
  };

  // ====================== Research ======================
  function showResearch(box, answer, sources) {
    box.replaceChildren();
    const report=answer+"\n\nSources\n"+(sources||[]).map((s,i)=>"["+(i+1)+"] "+s.title+" "+s.url).join("\n");
    box.append(resultBox(report, "aira-research"),button("Download Markdown","ghost",()=>K.download("research.md",report)));
    const c = card("Sources", "Open them to check the facts yourself.");
    const ol = el("ol", "sources");
    (sources || []).forEach((s) => {
      const li = el("li"); const a = el("a", "", s.title || s.url);
      a.href = K.safeUrl(s.url); a.target = "_blank"; a.rel = "noopener noreferrer";
      li.appendChild(a); if (s.body) li.appendChild(el("span", "muted small", " - " + s.body));
      ol.appendChild(li);
    });
    c.appendChild(ol); box.appendChild(c);
  }
  V.research = {
    mount() {},
    async show(root) {
      root.replaceChildren();
      root.classList.add("aira-tools-refresh");
      pageHead(root, "Deep Research", "Ask a question and AIRA will search the web and draft a report from available sources.");
      if (!K.user()) return needLogin(root, "Log in to use Research");
      const c = card();c.classList.add("tool-composer");
      const q = textarea(3, { maxlength: "200", placeholder: "What would you like to research?", "aria-label":"Research prompt" });
      const msg = status(), out = el("div"), go = button("Start research", "primary");
      const ready=K.features().search!==false;go.disabled=!ready;
      let controller;
      const site=input("text",{placeholder:"Optional domain, e.g. nasa.gov",maxlength:80});
      const stop=button("Stop waiting","ghost",()=>controller?.abort());stop.hidden=true;
      const run = () => busy(go, "Searching...", async () => {
        out.replaceChildren(); say(msg, "");
        if (q.value.trim().length < 3) { say(msg, "Please type what you want to research.", true); return; }
        out.appendChild(spinner("Searching the web and writing a summary..."));
        const domain=site.value.trim();
        const query=q.value.trim()+(domain?" site:"+domain:"");
        if((domain&&!/^[a-z0-9.-]+[.][a-z]{2,}$/i.test(domain))||query.length>200){
          out.replaceChildren();return say(msg,"Use a valid domain and keep the full search within 200 characters.",true);
        }
        controller=new AbortController();stop.hidden=false;
        const started=Date.now(),timer=setInterval(()=>say(msg,"Waiting for report · "+Math.floor((Date.now()-started)/1000)+"s"),1000);
        let r;
        try{
          const response=await fetch("/api/research",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({query}),signal:controller.signal});
          r={ok:response.ok,data:await response.json()};say(msg,"");
        }catch(e){say(msg,e.name==="AbortError"?"Stopped waiting. The server may still save the report.":"Failed to load report.",true);return}
        finally{out.replaceChildren();clearInterval(timer);stop.hidden=true}
        if (!r.ok) { say(msg, r.data.error || "Search failed.", true); return; }
        showResearch(out, r.data.answer, r.data.sources); loadHistory();
      });
      go.addEventListener("click", run);
      q.addEventListener("keydown", (e) => { if (!go.disabled && (e.ctrlKey||e.metaKey) && e.key === "Enter") { e.preventDefault(); run(); } });
      const advanced=el("details","tool-advanced");advanced.append(el("summary","","Search options"),field("Optional search domain",site));
      c.append(field("Your question",q),advanced,go,stop,msg);
      if(!ready)c.append(el("p","muted","The web search provider is not configured. You can still review your saved reports."));
      const hist = card("Research history"), list = el("ul", "recent");
      hist.appendChild(list);
      async function loadHistory() {
        const r = await call("/api/items?kind=research");
        list.replaceChildren();
        if (!r.ok || !r.data.items.length) { list.appendChild(empty("Your searches will appear here.")); return; }
        r.data.items.slice(0, 15).forEach((it) => {
          const li = el("li", "projchat"), b = el("button", "recent-item", it.title); b.type = "button";
          b.addEventListener("click", async () => {
            const d = await call("/api/items/" + it.id);
            if (d.ok) { out.replaceChildren(); say(msg, ""); showResearch(out, d.data.item.body, d.data.item.meta.sources); window.scrollTo(0, 0); }
          });
          li.append(b, button("Delete", "ghost small", async () => { await call("/api/items/" + it.id, "DELETE"); loadHistory(); }));
          list.appendChild(li);
        });
      }
      root.append(c, out, hist);
      loadHistory();
    },
  };

  // ====================== PDF & Notes ======================
  V.docs = {
    mount() {},
    async show(root) {
      root.replaceChildren();
      pageHead(root, "PDF & Notes assistant", "Upload a PDF, Word, TXT or MD file (up to 3 MB), then summarise it, make notes, or ask questions.");
      if (!K.user()) return needLogin(root, "Log in to use PDF & Notes");
      const up = card("1. Upload a document");
      const file = input("file", { accept: ".pdf,.docx,.txt,.md" }), upMsg = status(), upBtn = button("Retry upload", "primary");
      upBtn.hidden = true;
      file.addEventListener("change", () => {
        upBtn.hidden = true;
        if (file.files.length) upBtn.click();
      });
      upBtn.addEventListener("click", () => busy(upBtn, "Reading file...", async () => {
        if (!file.files[0]) { say(upMsg, "Choose a file first.", true); return; }
        if (file.files[0].size > 3 * 1024 * 1024) { say(upMsg, "That file is bigger than 3 MB.", true); return; }
        file.disabled = true;
        say(upMsg, "Uploading and reading…");
        const fd = new FormData(); fd.append("file", file.files[0]);
        try {
          const res = await fetch("/api/docs", { method: "POST", body: fd });
          const d = await res.json().catch(() => ({}));
          if (!res.ok) { say(upMsg, d.error || "Upload failed.", true); return; }
          say(upMsg, d.truncated ? "Uploaded. The document was very long, so only the first part is used." : "Uploaded and read.");
          file.value = ""; selected = d.doc.id; await loadDocs();
        } catch (e) { say(upMsg, "No internet connection.", true); }
        finally {
          file.disabled = false;
          upBtn.hidden = !file.files.length;
        }
      }));
      up.append(el("p", "muted", "Selecting a file immediately uploads it and saves its text to your account."), file, upBtn, upMsg);
      const mine = card("2. Pick a document"), list = el("ul", "recent");
      mine.appendChild(list);
      const work = card("3. What do you want?");
      const out = el("div"), msg = status();
      let selected = null, docs = [];
      const q = input("text", { maxlength: "500", placeholder: "Type a question about the document" });
      async function act(action, btn) {
        if (!selected) { say(msg, "Pick a document first.", true); return; }
        if (action === "ask" && q.value.trim().length < 3) { say(msg, "Please type your question.", true); return; }
        await busy(btn, "Working...", async () => {
          out.replaceChildren(); say(msg, ""); out.appendChild(spinner("Aira is reading the document..."));
          const r = await call("/api/docs/" + selected + "/ask", "POST", { action, question: q.value });
          out.replaceChildren();
          if (!r.ok) { say(msg, r.data.error || "Something went wrong.", true); return; }
          const name = (docs.find((d) => d.id === selected) || {}).name || "document";
          const box = resultBox(r.data.text, "aira-" + action);
          box.lastChild.appendChild(button("Save as note", "ghost small", async () => {
            const s = await call("/api/items", "POST", { kind: "note", title: (action + ": " + name).slice(0, 100), body: r.data.text });
            toast(s.ok ? "Saved to your Library" : (s.data.error || "Could not save"), !s.ok);
          }));
          out.appendChild(box);
          if (r.data.partial) say(msg, "The document is long, so Aira used the parts that best match" + (action === "ask" ? " your question." : " the start of it."));
        });
      }
      const row = el("div", "row left");
      [["summary", "Summarise"], ["notes", "Make notes"], ["points", "Key points"]].forEach(([a, l]) => { const b = button(l, "ghost"); b.addEventListener("click", () => act(a, b)); row.appendChild(b); });
      const askBtn = button("Ask", "primary"); askBtn.addEventListener("click", () => act("ask", askBtn));
      q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); askBtn.click(); } });
      const askRow = el("div", "fieldrow"); askRow.append(q, askBtn);
      work.append(row, askRow, msg, out);
      async function loadDocs() {
        const r = await call("/api/docs"); list.replaceChildren();
        if(!r.ok){docs=[];selected=null;list.appendChild(empty(r.data.error||"Could not load documents."));return;}
        docs=r.data.docs||[];
        if (!docs.length) { list.appendChild(empty("No documents yet. Upload one above.")); selected = null; return; }
        if (!docs.some((d) => d.id === selected)) selected = docs[0].id;
        docs.forEach((d) => {
          const li = el("li", "projchat"), b = el("button", "recent-item" + (d.id === selected ? " current" : ""), d.name + " (" + d.pages + (d.pages === 1 ? " page, " : " pages, ") + d.chars + " characters)");
          b.type = "button"; b.addEventListener("click", () => { selected = d.id; loadDocs(); });
          li.append(b, button("Delete", "ghost small", async () => { if (confirm("Delete this document?")) { await call("/api/docs/" + d.id, "DELETE"); loadDocs(); } }));
          list.appendChild(li);
        });
      }
      root.append(up, mine, work);
      loadDocs();
    },
  };

  // ====================== PDF & DOCX Creator ======================
  V.files = {
    mount() {},
    show(root) {
      root.replaceChildren();
      pageHead(root, "Files", "Manage documents, extract information and create downloadable files.");
      if (!K.user()) return needLogin(root, "Log in to create files");
      const c = card("PDF & DOCX Creator","Turn text into PDF, Word, TXT or Markdown.");
      const title = input("text", { maxlength: "100", placeholder: "Document title (optional)" });
      const body = textarea(12, { maxlength: "40000", placeholder: "# Big heading\n## Smaller heading\nA normal paragraph.\n- A bullet point" });
      const fmt = select([["pdf", "PDF (.pdf)"], ["docx", "Word (.docx)"], ["txt", "Plain text (.txt)"], ["md", "Markdown (.md)"]]);
      const msg = status(), go = button("Create and download", "primary");
      go.addEventListener("click", () => busy(go, "Creating...", async () => {
        if (body.value.trim().length < 2) { say(msg, "Please write some text first.", true); return; }
        say(msg, ""); await K.makeFile(fmt.value, title.value, body.value);
      }));
      c.append(field("Title", title), field("Content", body, "Start a line with # for a heading, ## for a smaller heading, or - for a bullet."), field("File type", fmt), go, msg,
        el("p", "muted small", "PDF files support English and Hinglish (Latin letters). Other scripts such as Devanagari may show as ? in the PDF, use Word for those."));
      window.AiraFilesInsights?.mount(root);
      root.appendChild(c);
    },
  };

  // ====================== Library ======================
  const KINDS = [["", "All"], ["writing", "Writing"], ["research", "Research"], ["image", "Images"], ["note", "Notes"], ["plan", "Study tips"]];
  const LIB_RESOURCES = [
    ["PyTorch","Deep learning","Train a small image classifier","https://docs.pytorch.org/tutorials/beginner/basics/intro","import torch\nx = torch.tensor([1., 2., 3.])\nprint(x.mean())"],
    ["TensorFlow","Deep learning","Build a neural network for digit recognition","https://www.tensorflow.org/tutorials/quickstart/beginner","import tensorflow as tf\nprint(tf.reduce_mean([1., 2., 3.]))"],
    ["scikit-learn","Classical ML","Classify flower species using sample data","https://scikit-learn.org/stable/getting_started.html","from sklearn.datasets import load_iris\nX, y = load_iris(return_X_y=True)\nprint(X.shape)"],
    ["Hugging Face","NLP & LLMs","Learn how tokenizers and transformers work","https://huggingface.co/learn/llm-course/chapter1/1","from transformers import AutoTokenizer\n# Choose a tokenizer in the official course."],
    ["LangChain","AI applications","Design a document search assistant","https://docs.langchain.com/oss/python/learn",""],
    ["OpenStax Physics","Open textbooks","Study mechanics and waves with worked examples","https://openstax.org/subjects/physics",""]
  ];
  function smartLibrary(root, owner, onSaved) {
    const wrap=el("section","smart-library"), tabs=el("nav","smart-tabs"), content=el("section","smart-content");
    const labels=[["discover","Discover"],["learn","Learning paths"],["research","Research assistant"],["creative","Creative studio"],["opensource","Open-source AI"]];
    const keys=new Map(), valid=()=>K.user()===owner&&root.contains(wrap);
    let revision=0;
    function goChat(text){
      if(!valid())return;
      if(K.app().state.busy)return K.toast("Finish or stop the current chat first.",true);
      if(document.getElementById("input")?.value?.trim()&&!confirm("Replace your unsent chat draft with this starter?"))return;
      K.app().startChat("aira");location.hash="#/chat";K.app().prefillInput(text);
    }
    function link(text,href,external=false){
      const a=el("a","ghost linkbtn",text);a.href=href;if(external){a.target="_blank";a.rel="noopener noreferrer"}return a;
    }
    function block(title,desc){
      const c=card(title,desc);c.classList.add("smart-card");content.append(c);return c;
    }
    function draft(b,msg,prompt){
      if(!valid())return;
      if(!prompt.trim())return say(msg,"Enter a topic first.",true);
      goChat(prompt);
    }
    function research(discovery,rev){
      const c=block(discovery?"Find your next read":"Find and understand evidence",
        discovery?"Describe your interests, level or a book you enjoyed. Search for publisher pages, articles or papers.":"Find web evidence for your question in English, Hindi or other languages. Open the actual sources to verify them.");
      const query=textarea(3,{maxlength:150,placeholder:discovery?"e.g. beginner books on machine learning":"e.g. What are the benefits of retrieval-augmented generation?"});
      const mode=select(discovery?[["Books","Books"],["Papers","Research papers"],["Articles","Articles"],["Next read","Next read"]]:[["","General research"],["Research papers","Research papers"],["Review articles","Review articles"]]);
      const msg=status(),out=el("div","smart-report"),b=button(discovery?"Discover resources":"Research with sources","primary");
      b.disabled=K.features().search===false;
      if(b.disabled)c.append(el("p","muted","Web search isn't configured. You can still browse curated official resources and use the existing chat."));
      b.onclick=()=>busy(b,"Searching…",async()=>{
        const text=[mode.value,query.value.trim()].filter(Boolean).join(": ");
        if(query.value.trim().length<3)return say(msg,"Enter a search topic.",true);
        if(!valid()||rev!==revision)return;
        out.replaceChildren();say(msg,"Searching web sources. This may take a moment.");
        const r=await call("/api/research","POST",{query:text});
        if(!valid()||rev!==revision)return;
        if(!r.ok)return say(msg,r.data.error||"Research unavailable right now.",true);
        if(!r.data.answer||!Array.isArray(r.data.sources)||!r.data.sources.length)return say(msg,"No sourced answer returned. Try different search terms.",true);
        say(msg,r.data.id?"Report saved to your Library.":"Report received; save not confirmed.");
        showResearch(out,r.data.answer,r.data.sources);onSaved();
      });
      c.append(field(discovery?"Resource type":"Evidence type",mode),field("Topic or question",query),b,msg,out);
      if(!discovery){
        c.append(el("p","muted small","For translation, paste an excerpt you are allowed to use; open a chat draft to translate or explain it. Search snippets are not full paper text."));
        const excerpt=textarea(4,{maxlength:6000,placeholder:"Paste an excerpt or abstract"}),language=select(["English","Hindi","Gujarati"]);
        c.append(field("Text to summarise or translate",excerpt),field("Target language",language),button("Open translation draft","ghost",()=>{
          if(!excerpt.value.trim())return say(msg,"Paste an excerpt first.",true);
          draft(b,msg,"Summarise and translate this excerpt into "+language.value+". Separate translation from interpretation; do not invent missing facts.\n\n"+excerpt.value);
        }),link("Upload paper or notes","/docs"));
      }else c.append(link("Browse open textbooks","https://openstax.org/subjects/physics",true));
    }
    function learning(rev){
      const c=block("Build a learning path","Use your goal, level, time and feedback to draft a tailored study plan. Actual progress comes from AIRA Study.");
      const goal=input("text",{maxlength:180,placeholder:"e.g. learn Python for AI"}),level=select(["Beginner","Intermediate","Advanced"]),minutes=select(["15","30","60","90","120"]),feedback=textarea(3,{maxlength:900,placeholder:"What felt difficult? What have you learned already?"});
      const msg=status(),progress=el("div","smart-progress");let board=null;
      c.append(progress,field("Learning goal",goal),field("Current level",level),field("Minutes per day",minutes),field("Feedback",feedback),button("Draft my learning path","primary",()=>{
        if(!goal.value.trim())return say(msg,"Enter a learning goal.",true);
        const weak=(board?.topics||[]).filter(t=>t.weak).slice(0,5).map(t=>t.subject+" / "+t.topic).join("; ");
        draft(null,msg,"Create a practical personalised learning path for "+goal.value+". Level: "+level.value+". Time per day: "+minutes.value+" minutes. Feedback: "+(feedback.value||"None yet")+". "+(board?"My AIRA Study progress: "+board.completed+"/"+board.topics.length+" topics complete; weak topics: "+(weak||"none identified")+". ":"")+"Include small exercises, measurable milestones, review days, and suggested official or freely accessible resources. Distinguish recommendations from verified sources.");
      }),link("Open study tracker","/study-planner"),msg);
      call("/api/study/topics").then(r=>{
        if(!valid()||rev!==revision)return;
        if(!r.ok||!Array.isArray(r.data.topics)){progress.append(el("p","muted",r.data.error||"Study progress unavailable."));return;}
        board=r.data;const total=board.topics.length;
        progress.append(el("strong","",board.completed+"/"+total+" topics complete"));
        const p=el("progress");p.max=Math.max(1,total);p.value=board.completed;p.setAttribute("aria-label","Study progress");progress.append(p,el("p","muted small",board.weak+" weak · "+board.correct+"/"+board.attempts+" correct"));
      });
    }
    function creative(){
      const c=block("Make something new","Turn reading and ideas into text, an illustration brief, or a combined experiment using AIRA's existing tools.");
      const idea=textarea(4,{maxlength:1500,placeholder:"A story, poster, lesson or visual idea"}),type=select(["Story","Article","Visual concept","Text + image experiment"]),msg=status();
      c.append(field("Project type",type),field("Your idea",idea),button("Open creative draft","primary",()=>{
        if(!idea.value.trim())return say(msg,"Describe your idea.",true);
        draft(null,msg,"Develop this "+type.value.toLowerCase()+": "+idea.value+". "+(type.value.includes("image")||type.value==="Visual concept"?"Create an original visual brief and a separate image-generation prompt, not a claim that an image has already been generated.":"Include an original draft and improvement suggestions."));
      }),link("Open Writing Studio","/writing"),link("Open Image Studio","/image"),el("p","muted small",K.features().imageGen?"Image generation uses the existing configured Image Studio; no image is generated until you request it there.":"Image generation is unavailable until configured. You can still create an image prompt or written draft."),msg);
    }
    function resources(){
      const c=block("Learn from original documentation","Explore useful open-source AI projects and real learning examples. Links open their original sites.");
      const grid=el("div","smart-resource-grid");
      LIB_RESOURCES.forEach(([name,category,use,url,code])=>{
        const a=el("article","smart-resource");a.append(el("span","smart-kicker",category),el("h3","",name),el("p","",use),link("Official guide ↗",url,true),button("Walk me through it","ghost",()=>goChat("Teach me "+name+" using this official guide: "+url+". Help me build a beginner project: "+use+". Give steps and explain code; do not claim you ran it.")));
        if(code){const d=el("details");d.append(el("summary","","Starter snippet (not executed)"),el("pre","",code));a.append(d);}
        grid.append(a);
      });c.append(grid);
    }
    function choose(key){
      if(!valid())return;
      const rev=++revision;keys.forEach((b,k)=>b.setAttribute("aria-pressed",String(k===key)));
      content.replaceChildren();
      if(key==="discover"||key==="research")research(key==="discover",rev);
      else if(key==="learn")learning(rev);
      else if(key==="creative")creative();else resources();
    }
    labels.forEach(([key,text])=>{const b=button(text,"ghost",()=>choose(key));keys.set(key,b);b.setAttribute("aria-pressed","false");tabs.append(b)});
    tabs.setAttribute("aria-label","Smart Library tools");
    const hero=el("div","smart-hero");
    hero.append(el("span","smart-kicker","YOUR KNOWLEDGE WORKSPACE"),el("h2","","Discover. Learn. Create."),el("p","","Find resources, create a learning path and keep everything you save in one private Library."));
    wrap.append(hero,tabs,content);root.append(wrap);
  }
  V.library = {
    mount() {},
    async show(root) {
      root.replaceChildren();
      root.classList.add("aira-tools-refresh");
      pageHead(root, "Smart Library", "Explore knowledge and keep your saved writing, research, pictures, notes and study tips.");
      if (!K.user()) return needLogin(root, "Log in to see your Library");
      const owner=K.user(),valid=()=>K.user()===owner&&root.contains(list);
      let loadVersion=0, detailVersion=0;
      let kind = "", q = "";
      const bar = card(), chips = el("div", "chiprow");
      const search = input("search", { maxlength: "60", placeholder: "Search your Library" });
      const list = el("div", "libgrid"), detail = el("div");
      KINDS.forEach(([k, l]) => {
        const b = button(l, "tagchip btnchip" + (k === "" ? " on" : ""), () => { kind = k; chips.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); load(); });
        chips.appendChild(b);
      });
      search.addEventListener("input", () => { q = search.value.trim(); clearTimeout(search._t); search._t = setTimeout(load, 250); });
      // add a note by hand
      const nt = input("text", { maxlength: "120", placeholder: "Note title" }), nb = textarea(3, { maxlength: "50000", placeholder: "Write your note..." }), nm = status();
      const add = button("Save note", "primary", async () => {
        if(!valid())return;
        const r = await call("/api/items", "POST", { kind: "note", title: nt.value, body: nb.value });
        if(!valid())return;
        if (!r.ok) { say(nm, r.data.error || "Could not save.", true); return; }
        nt.value = ""; nb.value = ""; say(nm, "Note saved."); load();
      });
      const nbox = el("details", "faq"); nbox.appendChild(el("summary", "", "+ Write a new note")); nbox.append(nt, nb, add, nm);
      const sort=select(["Newest","Oldest","Name"]),toggle=button("List view","ghost",()=>{
        toggle.textContent=list.classList.toggle("moreList")?"Grid view":"List view";
      });
      sort.onchange=load;
      let favoritesOnly=false;
      const favorites=button("Favorites","ghost",()=>{
        favoritesOnly=!favoritesOnly;favorites.textContent=favoritesOnly?"Show all":"Favorites";load();
      });
      bar.append(search, chips, sort, toggle, favorites,nbox);
      async function open(id) {
        if(!valid())return;const version=++detailVersion;
        const r = await call("/api/items/" + id); if(!valid()||version!==detailVersion)return;detail.replaceChildren();
        if (!r.ok) { toast(r.data.error || "Could not open it.", true); return; }
        const it = r.data.item, c = card(it.title, it.kind + " - " + K.when(it.created));
        if (it.kind === "image") {
          const img = el("img", "genimg"); img.alt = it.meta.prompt || it.title; img.src = "/api/items/" + it.id + "/image"; c.appendChild(img);
          const a = el("a", "primary linkbtn", "Download picture"); a.href = img.src; a.download = "aira-picture.png"; c.appendChild(a);
        } else {
          c.appendChild(resultBox(it.body, "aira-" + it.kind));
          c.append(button("Use in new chat","ghost",()=>{
            if(it.body.length>1800)return K.toast("Select and copy a shorter passage first.",true);
            K.app().startChat("aira");location.hash="#/chat";K.app().prefillInput(it.body);
          }));
          (it.meta.sources || []).forEach((s) => { const a = el("a", "src", s.title); a.href = K.safeUrl(s.url); a.target = "_blank"; a.rel = "noopener noreferrer"; c.appendChild(a); });
        }
        c.append(favoriteButton(id,load),button("Rename","ghost",async()=>{
          const title=window.prompt("New title",it.title);
          if(title==null||!valid())return;
          const result=await call("/api/more/library/"+id,"PATCH",{title});
          if(!valid())return;
          if(!result.ok)return toast(result.data.error||"Could not rename.",true);
          open(id);load();
        }));
        c.appendChild(button("Delete from Library", "ghost danger", async () => { if (valid()&&confirm("Delete this item?")) { const r=await call("/api/items/" + id, "DELETE"); if(!valid())return; if(!r.ok)return toast(r.data.error||"Could not delete.",true);detail.replaceChildren(); load(); } }));
        detail.appendChild(c); detail.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      async function load() {
        if(!valid())return;const version=++loadVersion;
        const r = await call("/api/items?kind=" + encodeURIComponent(kind) + "&q=" + encodeURIComponent(q));
        if(!valid()||version!==loadVersion)return;list.replaceChildren();
        if(!r.ok){detail.replaceChildren();list.appendChild(empty(r.data.error||"Could not load Library."));return;}
        if (!r.data.items.length) { list.appendChild(empty(q || kind ? "Nothing matches." : "Your Library is empty. Things you write, research or generate appear here.")); return; }
        if(favoritesOnly){
          const saved=await call("/api/more/favorites");
          if(!valid()||version!==loadVersion)return;
          if(!saved.ok)return list.append(empty("Could not load favorites."));
          r.data.items=r.data.items.filter(it=>saved.data.value?.includes(it.id));
          if(!r.data.items.length)return list.append(empty("No favorites in these results."));
        }
        if(sort.value==="Oldest")r.data.items.reverse();
        if(sort.value==="Name")r.data.items.sort((a,b)=>a.title.localeCompare(b.title));
        r.data.items.forEach((it) => {
          const b = el("button", "libitem"); b.type = "button";
          if (it.kind === "image") { const t = el("img", "thumb"); t.alt = ""; t.loading = "lazy"; t.src = "/api/items/" + it.id + "/image"; b.appendChild(t); }
          b.appendChild(el("b", "", it.title)); b.appendChild(el("span", "tag", it.kind));
          if (it.preview) b.appendChild(el("span", "muted small", it.preview));
          b.addEventListener("click", () => open(it.id)); list.appendChild(b);
        });
      }
      smartLibrary(root,owner,load);
      root.append(el("h2","smart-saved-title","My saved Library"),bar, detail, list);
      load();
    },
  };

  function favoriteButton(id,refresh){
    const owner=K.user(),b=button("Toggle favorite","ghost",async()=>{
      if(K.user()!==owner||b.disabled)return;
      await busy(b,"Saving…",async()=>{
        const r=await call("/api/more/favorites");
        if(!r.ok||K.user()!==owner)return toast("Could not load favorites.",true);
        const ids=r.data.value||[],remove=ids.includes(id);
        const value=remove?ids.filter(x=>x!==id):[id,...ids];
        if(value.length>100)return toast("Remove one favorite before adding more.",true);
        const saved=await call("/api/more/favorites","PUT",{value});
        if(!saved.ok)return toast("Could not save favorites.",true);
        toast(remove?"Removed from favorites":"Added to favorites");refresh();
      });
    });
    return b;
  }

  // ====================== Image Studio ======================
  // Styles are prompt guidance for the one configured image API, not separate models.
  const IMAGE_STYLES = [
    "Original","Watercolor","Photography","Pencil sketch","3D render","Cinematic","Anime","Manga","Pixel art",
    "Oil painting","Gouache","Acrylic","Charcoal","Ink drawing","Pastel","Flat vector style","Line art","Isometric",
    "Low poly","Clay render","Paper cutout","Collage","Editorial illustration","Children’s book","Comic book",
    "Graphic novel","Retro poster","Art deco","Art nouveau","Bauhaus","Minimalist","Surrealism","Abstract",
    "Impressionism","Pop art","Neon cyberpunk","Fantasy concept art","Sci-fi concept art","Architecture visualization",
    "Product photography","Studio portrait","Street photography","Macro photography","Landscape photography",
    "Black and white","Vintage film","Dreamlike","Soft pastel illustration","Clean technical illustration"
  ];
  const STUDIO_MODES = [
    ["text","Text to image","Generate a new image from a written prompt.","Configured text provider"],
    ["photo","Photo remake & retouch","Background remove, glare correction, skin retouch, object erase and extend canvas.","Requires an image-editing provider"],
    ["reference","Reference images & style transfer","Multiple visual references, composition, lighting and photo-to-art transfer.","Requires an image-input provider"],
    ["restore","Restore & upscale","Restore damaged photos, colorize black-and-white images and increase resolution.","Requires restoration / upscaling provider"],
    ["motion","Video & motion","Short cinematic clips, motion posters, product showcases and social media ads.","Requires a video generation provider"]
  ];
  const ASSET_STARTERS = [
    ["Logo","Original logo concept for [brand], [brand values], simple bold shape, clean contrast"],
    ["Icon","Recognizable minimalist app icon for [purpose], cohesive colors and a clear silhouette"],
    ["Sticker","Playful sticker illustration of [subject], distinct outline and uncluttered background"],
    ["Pattern","Repeating spatial pattern of [motifs] in [colors]; preview idea, not a guaranteed seamless tile"],
    ["Wallpaper","A beautifully composed wallpaper of [subject], balanced detail and open negative space"],
    ["Character","Original character concept: [appearance], [personality], [costume], expressive pose"],
    ["Avatar","Original stylized avatar for [persona], distinctive facial features and color palette"],
    ["Brand assets","Brand asset concept for [brand], [palette], [type style], consistent mood and visual language"],
    ["UI style concept","Visual concept for app UI: [purpose], [palette], [typography], [spacing], readable hierarchy"],
    ["Product showcase","Product concept shot for [product], [setting], editorial lighting and clean composition"]
  ];
  V.image = {
    mount() {},
    async show(root) {
      root.replaceChildren(); root.classList.add("aira-tools-refresh","aira-image-studio");
      pageHead(root, "Images", "Image Studio · explore, create and save visuals in your private Library.");
      if (!K.user()) return needLogin(root, "Log in to use the Image Studio");
      const owner=K.user(), active=()=>K.user()===owner&&root.contains(c);
      const ready=()=>Boolean(K.features().imageGen);
      const c = card(), out = el("div"), msg = status(), go = button("Generate picture","primary");
      const prompt=textarea(4,{maxlength:"500",placeholder:"Describe a new image…","aria-label":"Image prompt"});
      const style=select(IMAGE_STYLES); style.setAttribute("aria-label","Image style");
      const brand=textarea(2,{maxlength:"180",placeholder:"e.g. sky-blue palette, rounded shapes, warm editorial style","aria-label":"Brand style brief"});
      const composition=textarea(2,{maxlength:"100",placeholder:"e.g. close-up, left-aligned subject, open negative space","aria-label":"Composition brief"});
      const exactText=textarea(2,{maxlength:"80",placeholder:"Exact wording, if the image needs text","aria-label":"Exact image text"});
      const constraints=textarea(2,{maxlength:"100",placeholder:"e.g. no extra lettering, preserve the palette","aria-label":"Image constraints"});
      const promptPreview=el("p","muted small studio-prompt-preview");promptPreview.setAttribute("data-testid","image-prompt-preview");
      const composer=el("div","studio-composer-fields"), guide=el("div","studio-mode-guide");
      const modes=el("div","studio-modes"), modeButtons=[];
      modes.setAttribute("role","group"); modes.setAttribute("aria-label","Image creation mode");
      let mode="text", running=false;
      const modeText=el("p","status"), count=el("small","muted");
      count.setAttribute("aria-live","polite");
      const description=()=>[prompt.value.trim(),style.value==="Original"?"":style.value,brand.value.trim()?"Brand style: "+brand.value.trim():"",composition.value.trim()?"Composition: "+composition.value.trim():"",exactText.value.trim()?"Exact visible text: "+JSON.stringify(exactText.value.trim())+"; no extra text":"",constraints.value.trim()?"Constraints: "+constraints.value.trim():""].filter(Boolean).join(", ");
      const link=(label,href)=>{const a=el("a","ghost linkbtn",label);a.href=href;return a};
      function makeMode(key) {
        if(running)return;
        mode=key; modeButtons.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.mode===mode)));
        const item=STUDIO_MODES.find(x=>x[0]===mode);
        composer.hidden=mode!=="text";
        go.disabled=running||mode!=="text"||!ready();
        modeText.textContent=mode==="text"?(ready()?"Text image generation is available.":"Image generation is not configured yet. The owner can configure the existing image provider and redeploy."):item[3]+".";
        modeText.classList.toggle("bad",mode!=="text"||!ready());
        guide.replaceChildren();
        guide.hidden=mode==="text";
        if(mode!=="text"){
          guide.append(el("h3","",item[1]),el("p","",item[2]),el("p","muted small","This operation is not connected. No image or reference upload is sent, and no editing or video generation takes place."),
            button("Use text to plan a concept","ghost",()=>{makeMode("text");prompt.focus()}),link("Open AIRA Spaces","/spaces"));
        }
        say(msg,"");syncCount();
      }
      for(const [key,label,desc,state] of STUDIO_MODES){
        const b=button("","studio-mode",()=>makeMode(key)); b.dataset.mode=key;
        b.append(el("strong","",label),el("span","",desc),el("small","studio-badge",key==="text"?(ready()?"Text provider":"Setup required"):state));
        modeButtons.push(b); modes.append(b);
      }
      function syncCount() {
        const used=description().length; count.textContent=used+" / 500 characters (including all prompt guidance)";
        count.classList.toggle("bad",used>500);
        promptPreview.textContent=description()||"Your assembled prompt appears here. Nothing is sent until you press Generate.";
        go.disabled=running||mode!=="text"||!ready()||used>500;
      }
      for(const field of [prompt,brand,composition,exactText,constraints])field.addEventListener("input",syncCount);style.addEventListener("change",syncCount);
      const saveBrand=button("Save brand brief to Library","ghost",async()=>{
        if(!active()||!brand.value.trim())return say(msg,"Enter a brand brief first.",true);
        await busy(saveBrand,"Saving…",async()=>{
          const r=await call("/api/items","POST",{kind:"note",title:"Image Studio brand brief",body:brand.value.trim()});
          if(active())say(msg,r.ok?"Brand brief saved as a private Library note.":r.data.error||"Could not save brief.",!r.ok);
        });
      });
      const brandDetails=el("details","studio-brand");
      brandDetails.append(el("summary","","Brand & reusable style"),el("p","muted small","Add consistent colors, mood, materials and typography as prompt guidance. This does not lock a model’s style or guarantee character consistency."),brand,saveBrand,link("Open saved Library","/library"));
      const detailBrief=el("details","studio-brand");
      detailBrief.append(el("summary","","Composition, text & constraints"),el("p","muted small","Describe the framing, exact words and things to preserve or avoid. These are prompt instructions, not guaranteed output settings."),field("Composition",composition),field("Exact lettering",exactText),field("Constraints",constraints));
      const previewDetails=el("details","studio-brand");
      previewDetails.append(el("summary","","Review exact generation prompt"),promptPreview);
      composer.append(field("Describe the picture",prompt),field("Style · prompt guidance",style),count,brandDetails,detailBrief,previewDetails);
      const hist=card("My images","Saved generations are separate history items. Reusing a prompt creates a new image; it never overwrites the selected result.");
      const grid=el("div","libgrid"); hist.appendChild(grid);
      const idOK=id=>typeof id==="string"&&/^[a-f0-9]{16}$/.test(id);
      const dataOK=src=>typeof src==="string"&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(src)&&src.length<=4300000;
      async function exportRaster(img,format){
        if(!active()||!img.isConnected)return;
        try{
          await img.decode();
          if(!active()||!img.isConnected)return;
          const w=img.naturalWidth,h=img.naturalHeight;
          if(!w||!h||w*h>16000000)throw Error("Image too large for browser export.");
          const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
          const ctx=canvas.getContext("2d");
          if(format==="jpeg"){ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h)}
          ctx.drawImage(img,0,0);
          const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/"+format,0.93));
          if(!active()||!img.isConnected)return;
          if(!blob)throw Error("Could not encode image.");
          const url=URL.createObjectURL(blob),a=el("a");a.href=url;a.download="aira-picture."+(format==="jpeg"?"jpg":"png");a.click();
          setTimeout(()=>URL.revokeObjectURL(url),5000);
        }catch(e){if(active())toast(e.message||"Could not export image.",true)}
      }
      function showPic(src,id,text){
        if(!active()||!(idOK(id)?src==="/api/items/"+id+"/image":dataOK(src)))return;
        out.replaceChildren();
        const box=card("Your creation"),img=el("img","genimg");img.alt=text||"Generated visual";img.src=src;
        box.appendChild(img);
        const actions=el("div","studio-result-actions");
        actions.append(button("Download picture","primary",()=>exportRaster(img,"png")),
          button("Export JPG","ghost",()=>exportRaster(img,"jpeg")),
          button("Reuse prompt","ghost",()=>{makeMode("text");prompt.value=text||"";style.value="Original";for(const field of [brand,composition,exactText,constraints])field.value="";syncCount();prompt.focus()}),
          button("Fullscreen","ghost",()=>{
            const d=el("dialog","moreFull");d.append(img.cloneNode(),button("Close","ghost",()=>d.close()));
            document.body.append(d);d.onclose=()=>d.remove();d.showModal();
          }));
        if(id){
          actions.append(favoriteButton(id,loadHistory),button("Delete","ghost danger",async()=>{
            if(!active()||!confirm("Delete this saved image?"))return;
            const r=await call("/api/items/"+id,"DELETE");
            if(!active())return;if(!r.ok)return toast(r.data.error||"Could not delete image.",true);
            out.replaceChildren();loadHistory();
          }));
        }
        if(navigator.share&&navigator.canShare)actions.append(button("Share","ghost",async()=>{
          try{
            if(!active())return;const response=await fetch(src,{credentials:"same-origin"});
            if(!response.ok)throw Error("Could not read image.");const blob=await response.blob();
            if(!active()||!img.isConnected)return;
            const type=blob.type;if(!["image/png","image/jpeg","image/webp"].includes(type))throw Error("Not an image.");
            const files=[new File([blob],"picture."+(type==="image/jpeg"?"jpg":type.split("/")[1]),{type})];
            if(!navigator.canShare({files}))return toast("Download to share on this device.");
            await navigator.share({files});
          }catch(e){if(e.name!=="AbortError"&&active())toast("Could not share.",true)}
        }));
        const review=el("details","studio-brand studio-image-review"),reviewStatus=el("p","status","0 / 3 manually checked · not evaluated by AI");
        reviewStatus.setAttribute("role","status");
        const metadata=el("p","muted small","Image dimensions are available after decoding.");
        const checks=[];
        let decoded=false;
        const refreshReview=()=>{const n=checks.filter(x=>x.checked).length;reviewStatus.textContent=n+" / 3 manually checked · "+(decoded&&n===3?"accepted by you":"review incomplete")+" · not evaluated by AI"};
        const setDimensions=()=>{if(active()&&img.isConnected&&img.naturalWidth&&img.naturalHeight){decoded=true;metadata.textContent=img.naturalWidth+" × "+img.naturalHeight+" pixels · browser decoded";checks.forEach(x=>x.disabled=false);if(checks.some(x=>x.checked))refreshReview()}};
        img.addEventListener("load",setDimensions,{once:true});
        img.addEventListener("error",()=>{if(active()&&img.isConnected){decoded=false;metadata.textContent="The browser could not decode this image.";checks.forEach(x=>{x.disabled=true;x.checked=false});refreshReview()}},{once:true});
        for(const label of ["Matches the requested subject and composition","Requested lettering is correct and legible (or not needed)","Style and constraints match; no unwanted details"]){
          const input=el("input");input.type="checkbox";input.disabled=true;const row=el("label","studio-review-check",label);row.prepend(input);checks.push(input);review.append(row);
          input.addEventListener("change",refreshReview);
        }
        review.prepend(el("summary","","Review this image"),metadata,el("p","muted small studio-prompt-preview",text||"No original prompt available."));
        review.append(reviewStatus,el("p","muted small","This review is local to the displayed result, not saved or sent to a provider."));
        box.append(actions,review,el("p","muted small","PNG and JPG are converted locally. Vector SVG and MP4 exports require suitable vector/video providers."));
        out.appendChild(box);setDimensions();
      }
      go.addEventListener("click",async()=>{
        if(!active()||running||mode!=="text"||!ready())return;
        const requested=description();
        if(prompt.value.trim().length<3)return say(msg,"Please describe the picture.",true);
        if(requested.length>500)return say(msg,"Shorten your prompt, style or brand brief.",true);
        running=true;modeButtons.forEach(b=>b.disabled=true);
        try{
          await busy(go,"Generating…",async()=>{
            out.replaceChildren(spinner("Generating your picture. This can take up to a minute…"));say(msg,"");
            const r=await call("/api/image","POST",{prompt:requested});
            if(!active())return;
            out.replaceChildren();
            if(!r.ok)return say(msg,r.data.error||"Could not make the picture.",true);
            const id=idOK(r.data.id)?r.data.id:null,src=id?"/api/items/"+id+"/image":r.data.image;
            if(!id&&!dataOK(src))return say(msg,"The provider did not return a usable image.",true);
            showPic(src,id,r.data.prompt||requested);
            say(msg,id?"Saved to your picture history.":"Download this image before leaving. It was too large to save.");
            loadHistory();
          });
        }finally{running=false;modeButtons.forEach(b=>b.disabled=false);if(active())syncCount()}
      });
      let loadVersion=0,detailVersion=0;
      async function loadHistory(){
        if(!active())return;const version=++loadVersion;
        const r=await call("/api/items?kind=image");
        if(!active()||version!==loadVersion)return;
        grid.replaceChildren();
        if(!r.ok)return grid.appendChild(empty(r.data.error||"Could not load image history."));
        if(!r.data.items.length)return grid.appendChild(empty("No pictures yet."));
        r.data.items.filter(it=>idOK(it.id)).forEach(it=>{
          const b=el("button","libitem");b.type="button";
          const t=el("img","thumb");t.alt=it.title;t.loading="lazy";t.src="/api/items/"+it.id+"/image";
          b.append(t,el("span","muted small",it.title),el("small","muted",K.when(it.created)));
          b.addEventListener("click",async()=>{
            if(!active()||running)return;const version=++detailVersion;
            const r=await call("/api/items/"+it.id);
            if(!active()||version!==detailVersion||running)return;
            if(r.ok&&r.data.item?.kind==="image")showPic("/api/items/"+it.id+"/image",it.id,r.data.item.meta?.prompt||it.title);
            else toast("Image unavailable.",true);
          });
          grid.appendChild(b);
        });
      }
      const groups={
        trending:[["Lantern festival","A lantern festival on the moon, blue and peach cinematic lighting","lantern"],["Retro postcard","A vintage seaside holiday postcard, retro illustration","retro"],["Misty mountains","Misty mountains at dawn, a quiet lake reflecting the sky","mountain"],["City under water","An imagined coral city at sunrise, whimsical 3D illustration","coral"],["Monsoon café","A cosy monsoon café in Mumbai, beautiful editorial photography","interior"],["Future garden","An elevated futuristic garden, architectural illustration","garden"]],
        templates:[["Poster","Design a beautiful poster for [event], with a strong visual hierarchy","poster"],["Interior design","Visualize a [room] with [style] interior design and natural light","interior"],["Logo","Create a simple original logo for [brand], clean shapes and clear contrast","logo"],["Illustration","Illustrate [subject] in a charming original editorial style","illustration"],["Headshot","A professional studio headshot of [subject], natural lighting","portrait"],["Icon","A minimal original app icon for [purpose], clean and recognizable","icon"],["Product photo","Editorial product photography of [product] on a neutral backdrop","product"],["Merch","Original artwork for a T-shirt about [theme], clean printable design","merch"],["Infographic","Create an easy-to-read infographic explaining [topic]","infographic"],["Flyer","Design a clean promotional flyer for [event] with clear title and date","flyer"]]
      };
      const tabs=el("div","tool-tabs"),gallery=el("section","tool-gallery"),buttons=[];
      const caption=el("p","muted small"),tiles=el("div","tool-gallery-grid");gallery.append(caption,tiles);
      let tab="trending";
      function draw(){
        buttons.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.tab===tab)));
        gallery.hidden=tab==="mine";hist.hidden=tab!=="mine";
        if(tab==="mine"){loadHistory();return}
        caption.textContent=tab==="trending"?"Ideas selected as creative starters — not a live popularity ranking.":"Choose a template to prefill your own prompt, then edit it before generating.";
        tiles.replaceChildren();
        for(const [name,idea,art] of groups[tab]){
          const tile=button("","tool-template",()=>{if(!running){makeMode("text");prompt.value=idea;syncCount();prompt.focus()}});
          const visual=el("span","tool-art art-"+art);visual.setAttribute("aria-hidden","true");
          visual.append(el("i"),el("i"),el("i"));
          tile.append(visual,el("strong","",name),el("small","muted","Use prompt"));tiles.append(tile);
        }
      }
      for(const [key,label] of [["trending","Trending"],["templates","Templates"],["mine","My images"]]){
        const b=button(label,"ghost",()=>{tab=key;draw()});b.dataset.tab=key;buttons.push(b);tabs.append(b);
      }
      c.classList.add("tool-composer","studio-create");
      const hero=el("div","studio-hero");
      hero.append(el("span","studio-kicker","AIRA · CREATIVE WORKSPACE"),el("h2","","From idea to visual."),
        el("p","","Create with a text prompt. Explore editing and motion workflows when their providers are connected."));
      const starters=card("Design & brand assets","Start from a real text-to-image brief. Logos, icons and interface concepts are raster visual drafts, not vector artwork or functional UI.");
      const assetGrid=el("div","studio-asset-grid");
      for(const [label,idea] of ASSET_STARTERS)assetGrid.append(button(label,"ghost",()=>{if(!running){makeMode("text");prompt.value=idea;syncCount();prompt.focus()}}));
      const review=button("Plan a UI design language in chat","ghost",()=>{K.app().startChat("aira");location.hash="#/chat";K.app().prefillInput("Help me define a design language: colors, typography, spacing, components and accessibility for ")});
      starters.append(assetGrid,review,link("Open Code Lab","/codelab"));
      const exports=card("Workspace & export","Keep saved images private, revisit previous generations and download the formats supported in your browser.");
      exports.append(el("p","muted small","Text generation saves supported images to Library. PNG and JPG export locally. True vector SVG, video MP4, automatic version lineage, multi-image editing and live collaborative canvas require dedicated providers or workspace support."),link("Open Spaces to organize files","/spaces"),link("View Library","/library"));
      c.append(el("h3","","Create"),modes,modeText,guide,composer,go,msg);
      root.append(hero,tabs,gallery,hist,c,out,starters,exports);
      makeMode("text");syncCount();draw();
    },
  };
})();
