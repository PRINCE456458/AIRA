(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const root = $("neuralArena");
  if (!root) return;
  const STORE = "aira_neural_arena_v1";
  const bank = [
    {c:"LOGIC",q:"A farmer has 17 sheep. All but 9 run away. How many are left?",o:["8","9","17"],a:1,e:"“All but 9” means every sheep except 9 ran away. So 9 remain."},
    {c:"NUMBER PATTERN",q:"What comes next? 2, 6, 12, 20, 30, …",o:["36","40","42"],a:2,e:"The differences are +4, +6, +8, +10. Next is +12, giving 42."},
    {c:"COMPUTER SCIENCE",q:"Which number system do computers use at their most basic level?",o:["Decimal (base 10)","Binary (base 2)","Roman numerals"],a:1,e:"Binary uses 0 and 1. Digital circuits represent information using two states."},
    {c:"LATERAL THINKING",q:"You have 3 apples and take away 2. How many apples do you have?",o:["1","2","3"],a:1,e:"You took 2 apples, so you have the 2 you took. A classic wording puzzle!"},
    {c:"MATHS",q:"A number is doubled and then 6 is added. The result is 20. What was the number?",o:["7","8","13"],a:0,e:"Work backwards: 20 − 6 = 14, then 14 ÷ 2 = 7. Correct answer: 7."},
    {c:"LOGIC",q:"If yesterday was Monday, what day is the day after tomorrow?",o:["Wednesday","Thursday","Friday"],a:1,e:"Yesterday Monday means today Tuesday. Tomorrow Wednesday, and the day after tomorrow Thursday."},
    {c:"TECH",q:"What does CPU stand for?",o:["Central Processing Unit","Computer Power Utility","Core Program Upload"],a:0,e:"CPU stands for Central Processing Unit — it executes instructions and coordinates core computing tasks."},
    {c:"OBSERVATION",q:"Which is heavier: 1 kg of iron or 1 kg of cotton?",o:["Iron","Cotton","They weigh the same"],a:2,e:"Both are exactly 1 kilogram. Their volume and density differ, not their weight."},
    {c:"MATHS",q:"What is 15% of 200?",o:["20","30","35"],a:1,e:"10% of 200 is 20 and 5% is 10. Together, 15% is 30."}
  ];
  const dateKey = (date) => [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
  const dayKey = () => dateKey(new Date());
  const read = () => { try { return JSON.parse(localStorage.getItem(STORE) || "{}") || {}; } catch (_) { return {}; } };
  let data = read(), today = dayKey(), run = data.day === today ? data.run : {day:today,index:0,answers:[]};
  if (!Array.isArray(run.answers)) run.answers = [];
  if (run.answers.length > 3) run.answers = run.answers.slice(0,3);
  const start = (() => { const d = new Date(today + "T12:00:00"); return Math.floor((d - new Date(d.getFullYear(),0,0))/86400000); })();
  const questions = [0,1,2].map((n) => bank[(start * 3 + n * 5) % bank.length]);
  const save = () => { data.day=today; data.run=run; localStorage.setItem(STORE,JSON.stringify(data)); };
  const total = () => Number(data.xp || 0);
  const level = () => Math.floor(total()/100)+1;
  const rank = () => level()>=10?"MASTERMIND":level()>=6?"STRATEGIST":level()>=3?"THINKER":"ROOKIE";
  function stats() {
    $("arenaProgress").textContent = run.answers.length + " / 3";
    $("arenaTotal").textContent = total();
    $("arenaLevel").textContent = level();
    $("arenaXp").textContent = (total()%100) + " / 100 XP";
    $("arenaRank").textContent = rank();
    $("arenaStreak").textContent = (data.streak || 0) + " days";
  }
  let checked = false;
  function render() {
    stats();
    const i = run.answers.length;
    if (i >= 3) {
      $("arenaCategory").textContent = "DAILY QUEST COMPLETE";
      $("arenaQuestionNo").textContent = "3 / 3 COMPLETE";
      $("arenaQuestion").textContent = "Mission accomplished. Your mind got its daily workout!";
      $("arenaOptions").replaceChildren();
      $("arenaFeedback").textContent = "You earned " + run.answers.reduce((s,a)=>s+(a.correct?25:0),0) + " XP today. Come back tomorrow for a fresh challenge.";
      $("arenaHint").textContent = "Keep your streak alive.";
      $("arenaNext").textContent = "Completed ✓"; $("arenaNext").disabled = true;
      return;
    }
    const q=questions[i]; checked=false;
    $("arenaCategory").textContent=q.c;
    $("arenaQuestionNo").textContent="QUESTION "+(i+1)+" / 3";
    $("arenaQuestion").textContent=q.q;
    $("arenaFeedback").textContent="Choose your answer to reveal the explanation.";
    $("arenaHint").textContent="Correct answer earns 25 XP.";
    $("arenaNext").textContent="Check answer"; $("arenaNext").disabled=true;
    const opts=$("arenaOptions"); opts.replaceChildren();
    q.o.forEach((label,n)=>{
      const b=document.createElement("button"); b.type="button"; b.className="arena-option"; b.textContent=label;
      b.addEventListener("click",()=>{
        if(checked)return;
        opts.querySelectorAll("button").forEach(x=>x.classList.remove("selected"));
        b.classList.add("selected"); run.choice=n; $("arenaNext").disabled=false;
      });
      opts.appendChild(b);
    });
  }
  $("arenaNext").addEventListener("click",()=>{
    const i=run.answers.length, q=questions[i];
    if(i>=3)return;
    if(!checked){
      if(!Number.isInteger(run.choice))return;
      checked=true;
      const correct=run.choice===q.a;
      if(correct){data.xp=total()+25;const previous=data.lastDay;const yesterday=new Date(today+"T12:00:00");yesterday.setDate(yesterday.getDate()-1);data.streak=previous===dateKey(yesterday)?(data.streak||0)+1:previous===today?(data.streak||0):1;data.lastDay=today;}
      run.answers.push({correct});
      $("arenaOptions").querySelectorAll("button").forEach((b,n)=>{b.disabled=true;if(n===q.a)b.classList.add("correct");else if(n===run.choice&&!correct)b.classList.add("incorrect");});
      $("arenaFeedback").textContent=(correct?"Correct! +25 XP. ":"Not quite. ") + q.e;
      $("arenaHint").textContent=correct?"Nice work — keep going.":"Learning counts too. Try the next one.";
      $("arenaNext").textContent=i===2?"Finish quest":"Next question";
      stats();save();return;
    }
    delete run.choice;render();save();
  });
  save();render();
})();
