// AIRA AI Developer Roadmap. Progress uses the existing private Study topic API.
(() => {
  "use strict";
  const K=window.AiraKit,{el,button,card,field,select,call,status,say}=K;
  const subject="AI Developer Roadmap";
  const stages=[
    {
      title:"Programming & AI foundations",level:"Foundation",duration:"Build the basics",
      topics:["Python and JavaScript: variables, conditionals, loops, functions and arrays","HTTP, JSON, REST APIs, errors and status codes","What a model learns; training vs inference; datasets and evaluation","Neural networks, text/image/audio modalities and effective prompting"],
      build:"Write a small local quiz and a mock API request, then explain how a model differs from ordinary program logic.",
      question:"What is inference?",answer:"Using a trained model to make a prediction or generate an output.",
      prompt:"Teach Python and JavaScript programming foundations with variables, loops, functions and REST APIs. Explain ML models, training vs inference, neural networks, modalities and prompting. Give beginner exercises and wait for my attempts."
    },{
      title:"Learn the AI toolkit",level:"Foundation",duration:"Compare tools",
      topics:["OpenAI API, Azure OpenAI / Azure AI and Google Vertex AI: compare authentication, pricing and model availability","PyTorch and TensorFlow: training and evaluation fundamentals","LangChain: composing model calls and tools","MongoDB and Firebase: application data; Pinecone and Chroma: vector search"],
      build:"Create a small mock API client and experiment with a tiny local dataset. Compare a normal database with vector similarity search.",
      question:"What is a vector database useful for?",answer:"Finding records by similarity between vector embeddings.",
      prompt:"Explain how OpenAI APIs, Azure AI and Vertex AI differ. Introduce PyTorch, TensorFlow, LangChain, MongoDB, Firebase, Pinecone and Chroma. Compare their roles, local or free options, security, and show a mock API example without paid calls or real credentials."
    },{
      title:"Build real projects",level:"Builder",duration:"Start small; grow steadily",
      topics:["Beginner: chatbot with memory, image captioning, voice notes and quiz app","Intermediate: personal assistant, document Q&A, translator and recommender","Advanced: permission-based AI agent, trained model evaluation and mobile AI app"],
      build:"Choose one beginner project; create a small working demo first, then add tests and improve its usability.",
      question:"Why build a small MVP before a large AI app?",answer:"To validate the core user flow and find problems before adding complexity.",
      prompt:"Help me build one beginner AI project (chatbot memory, image captioning, voice notes or quiz). Give an MVP, file structure, mock tests, and a progression toward a document Q&A app, translator, recommender, AI agent, trained model or mobile app."
    },{
      title:"Practise every day",level:"Routine",duration:"105 minutes + notes",
      topics:["30 min: learn one concept or read official documentation","60 min: implement one feature or solve a coding problem","15 min: debug, isolate errors and rerun tests","Write short notes: what worked, what failed, what to review tomorrow"],
      build:"Keep a development journal. Save one small working example, one bug explanation and tomorrow’s task.",
      question:"What should you do after changing code to fix a bug?",answer:"Rerun the failing test and check relevant existing behaviour for regressions.",
      prompt:"Create a realistic daily developer session: 30 minutes learning, 60 minutes coding, 15 minutes debugging, and a short notes recap. Give one task at my level and a measurable outcome."
    },{
      title:"Understand app architecture",level:"Builder",duration:"Design for reliability",
      topics:["User journey and interface: input, loading, results, errors, mobile and accessibility","Frontend → authenticated backend → provider API → model response","Data storage, user isolation, permissions and server-only secrets","Rate limits, timeouts, async jobs, monitoring, scaling, deployment and recovery"],
      build:"Sketch the full architecture of your selected app. Test mock responses, errors, and access control before connecting real providers.",
      question:"Where should a private provider API key be stored?",answer:"On the server in a secure environment variable or secret store.",
      prompt:"Help me design an AI app architecture with user flow, frontend, backend API, model provider, database, privacy, security, rate limits, async jobs, scaling, tests and deployment. Draw a text diagram and explain every step."
    },{
      title:"Choose your AI app idea",level:"Plan",duration:"Validate one problem",
      topics:["AI tutor, study coach or resume helper","Business assistant, recipe planner or content creation","Fitness or wellness support with clear non-medical limits","WhatsApp or messaging assistant using authorized accounts and explicit approval"],
      build:"Write the target user, problem, three important features and one success metric. Interview potential users before building.",
      question:"What should an MVP measure?",answer:"Whether the main user problem is actually solved.",
      prompt:"Help me choose and validate an AI app idea. Compare user needs, a small MVP, privacy risks, operating costs, measurable success, and a simple usability testing plan. Do not assume external accounts or paid services are connected."
    },{
      title:"Study existing AI apps",level:"Design",duration:"Observe, don't copy",
      topics:["Observe onboarding, chat flow, navigation, accessibility and mobile response","Compare how apps handle source citations, error recovery, long answers and user settings","Identify gaps in your target user's workflow and make an original design","Create usability tests that measure whether the main task can be completed"],
      build:"Compare two apps using a short usability checklist, then sketch your own original experience.",
      question:"Why study another app’s user experience?",answer:"To identify usability patterns and unmet user needs without copying the design.",
      prompt:"Create a UX study checklist for existing AI apps: onboarding, accessibility, navigation, responsiveness, privacy, source citations, long responses, errors and recovery. Help me design original improvements, not copy another app."
    },{
      title:"Deploy and launch",level:"Launch",duration:"Preview before production",
      topics:["Choose hosting (e.g. existing Vercel preview); configure frontend, backend, model and data storage","Keep real API keys server-side; configure development and preview separately","Run unit, integration, permission, responsive and real-provider tests with synthetic data","Preview, verify backup and recovery, obtain approval, publish and monitor"],
      build:"Deploy a preview of your own app with test data and a release checklist. Don't promote to production until security and reliability are verified.",
      question:"Why use a preview deployment?",answer:"To verify changes and security before affecting live users and data.",
      prompt:"Guide me through deploying an AI app: hosting options, responsive UI, backend APIs, database, server-only credentials, isolated preview, security tests, rollback and publish checklist. Do not deploy, buy anything, or request secrets; use placeholders."
    }
  ];
  const ideas=["AI tutor","Business assistant","Fitness coach","Recipe planner","Wellness support","Resume helper","WhatsApp assistant","Content creator"];
  function mount(parent,active=()=>true){
    const owner=K.user(),wrap=el("section","aira-dev-roadmap"),hero=el("div","dev-roadmap-hero"),head=el("div","dev-roadmap-head");
    const live=()=>Boolean(owner)&&K.user()===owner&&active()&&parent.contains(wrap);
    hero.append(el("span","dev-roadmap-eyebrow","8 STAGES • BUILD AS YOU LEARN"),el("h2","","AI Developer Roadmap"),el("p","","From your first line of code to a real AI application. Study, build and review at your own pace."));
    const progress=el("progress");progress.max=stages.length;progress.value=0;progress.setAttribute("aria-label","Roadmap completion");
    const label=el("strong","","Loading your progress…"),msg=status(),list=el("div","dev-roadmap-grid");
    const refresh=button("Refresh progress","ghost",()=>sync());
    head.append(label,progress,refresh);
    wrap.append(hero,head,msg,list);parent.append(wrap);
    let board=null,locked=false,detailsOpen=new Set(),selectedIdea=ideas[0];
    function draft(text){
      if(!live())return;
      const app=K.app(); app.startChat("aira");location.hash="#/chat";app.prefillInput(text);
    }
    function entry(stage,index){return (board?.topics||[]).find(t=>t.subject===subject&&t.topic===topicName(stage,index))}
    function topicName(stage,index){return (index+1)+". "+stage.title}
    function payload(stage,index){
      return {subject,topic:topicName(stage,index),question:stage.question,answer:stage.answer,hint:stage.build,notes:stage.topics.join("\n")};
    }
    async function sync(stage,index,desired){
      if(!live()||locked)return;
      locked=true;draw();say(msg,"Loading progress…");
      try{
        let r;
        if(stage){
          let row=entry(stage,index);
          if(!row&&desired===false)return;
          if(!row){
            r=await call("/api/study/topics","POST",payload(stage,index));
            if(!live())return;
            if(!r.ok){say(msg,r.data.error||"Could not add this stage. Refresh progress first.",true);return}
            board=r.data;row=entry(stage,index);
            if(!row){say(msg,"Stage added but progress could not be confirmed. Refresh and try again.",true);return}
          }
          if(desired===Boolean(row.done)){say(msg,"Progress saved.");return}
          r=await call("/api/study/topics/"+encodeURIComponent(row.id),"PATCH",{revision:row.revision,done:desired});
        }else r=await call("/api/study/topics");
        if(!live())return;
        if(!r.ok||!Array.isArray(r.data.topics)){say(msg,r.data.error||"Progress unavailable. Refresh before retrying.",true);return}
        board=r.data;say(msg,stage?"Progress saved to AIRA Study.":"");
      }finally{locked=false;if(live())draw();}
    }
    function draw(){
      const done=stages.filter((s,i)=>entry(s,i)?.done).length;
      label.textContent=board?done+" of "+stages.length+" stages complete":"Progress unavailable";
      progress.value=done;refresh.disabled=locked;
      list.replaceChildren();
      stages.forEach((stage,index)=>{
        const data=entry(stage,index),completed=Boolean(data?.done);
        const d=el("details","dev-roadmap-stage");d.open=detailsOpen.has(index);
        d.addEventListener("toggle",()=>{if(d.open)detailsOpen.add(index);else detailsOpen.delete(index)});
        const header=el("summary"),num=el("span","dev-roadmap-num",String(index+1).padStart(2,"0")),heading=el("span","dev-roadmap-title");
        heading.append(el("strong","",stage.title),el("small","",stage.level+" · "+stage.duration));
        header.append(num,heading,el("span","dev-roadmap-badge",completed?"Complete":data?"In progress":"Not started"));
        const body=el("div","dev-roadmap-body"),topics=el("ul");
        stage.topics.forEach(t=>topics.append(el("li","",t)));
        body.append(topics,el("h4","","Build challenge"),el("p","",stage.build));
        if(index===5){
          const idea=select(ideas,selectedIdea);idea.setAttribute("aria-label","AI app idea");idea.onchange=()=>{selectedIdea=idea.value};body.append(field("Choose an app idea",idea));
        }
        const actions=el("div","dev-roadmap-actions");
        actions.append(button("Learn with AIRA","primary",()=>draft(stage.prompt+(index===5?" My selected idea: "+selectedIdea+".":""))));
        if(!data){
          const add=button("Add to my study tracker","ghost",()=>addStage(stage,index));
          add.disabled=!board||locked;actions.append(add);
        }
        const mark=button(completed?"Mark incomplete":"Mark complete","ghost",()=>sync(stage,index,!completed));
        mark.disabled=!board||locked;actions.append(mark);
        body.append(actions,el("p","dev-roadmap-tip","Completion is your own progress check, not an AI certification or proof of mastery."));
        d.append(header,body);list.append(d);
      });
    }
    async function addStage(stage,index){
      if(!live()||locked||!board||entry(stage,index))return;
      locked=true;draw();say(msg,"Adding review topic…");
      try{
        const r=await call("/api/study/topics","POST",payload(stage,index));
        if(!live())return;
        if(!r.ok||!Array.isArray(r.data.topics))return say(msg,r.data.error||"Could not save stage.",true);
        board=r.data;say(msg,"Added to AIRA Study for review.");
      }finally{locked=false;if(live())draw();}
    }
    const help=el("a","ghost linkbtn","Open study tracker and quizzes");help.href="/study-planner";wrap.append(help,el("p","dev-roadmap-tip","Study prompts open as editable drafts. No provider is called until you send the prompt. Progress is saved privately to your existing Study account."));
    draw();sync();
    return wrap;
  }
  window.AiraDevRoadmap={mount};
})();
