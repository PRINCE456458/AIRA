(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const KEY = "aira_flashcards_v1";
  const els = ["flashForm","flashFront","flashBack","flashTotal","flashProgress","flashShuffle","flashExport","flashCard","flashSide","flashText","flashHint","flashReveal","flashAgain","flashKnown","flashNext","flashStatus","flashClear"];
  if (els.some(id => !$(id))) return;
  let cards = [];
  let order = [];
  let index = 0;
  let revealed = false;
  let known = new Set();
  const buttons = ["flashCard","flashReveal","flashAgain","flashKnown","flashNext","flashShuffle","flashExport","flashClear"];
  const setEnabled = (on) => buttons.forEach(id => { $(id).disabled = !on; });
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cards)); } catch (_) { $("flashStatus").textContent = "Could not save: browser storage may be full."; } };
  const current = () => cards[order[index]];
  function render() {
    $("flashTotal").textContent = cards.length;
    setEnabled(cards.length > 0);
    if (!cards.length) {
      $("flashProgress").textContent = "No cards yet";
      $("flashSide").textContent = "QUESTION";
      $("flashText").textContent = "Add your first card to begin";
      $("flashHint").textContent = "Your question will appear here";
      $("flashStatus").textContent = "Build a small deck and practise active recall.";
      return;
    }
    const card = current();
    $("flashProgress").textContent = "Card " + (index + 1) + " of " + order.length + " · " + known.size + " mastered";
    $("flashSide").textContent = revealed ? "ANSWER" : "QUESTION";
    $("flashText").textContent = revealed ? card.back : card.front;
    $("flashHint").textContent = revealed ? "Take a moment to understand it, then rate your recall." : "Think of the answer, then reveal the card.";
    $("flashReveal").disabled = revealed;
    $("flashAgain").disabled = !revealed;
    $("flashKnown").disabled = !revealed;
    $("flashStatus").textContent = known.size ? known.size + " card(s) marked as known in this session." : "Tap the card or Reveal answer when you're ready.";
  }
  function next() { if (!cards.length) return; index = (index + 1) % order.length; revealed = false; render(); }
  $("flashForm").addEventListener("submit", e => {
    e.preventDefault();
    const front = $("flashFront").value.trim(), back = $("flashBack").value.trim();
    if (!front || !back) return;
    cards.push({id: Date.now().toString(36) + Math.random().toString(36).slice(2,7), front, back, createdAt: new Date().toISOString()});
    order = cards.map((_, i) => i); index = order.length - 1; revealed = false; known.clear(); save(); e.target.reset(); render();
    $("flashStatus").textContent = "Flashcard added. Ready to practise.";
  });
  $("flashCard").addEventListener("click", () => { if (!cards.length) return; revealed = !revealed; render(); });
  $("flashReveal").addEventListener("click", () => { revealed = true; render(); });
  $("flashAgain").addEventListener("click", () => { if (!cards.length) return; known.delete(current().id); next(); });
  $("flashKnown").addEventListener("click", () => { if (!cards.length) return; known.add(current().id); next(); });
  $("flashNext").addEventListener("click", next);
  $("flashShuffle").addEventListener("click", () => { for (let i=order.length-1;i>0;i--) { const j=Math.floor(Math.random()*(i+1)); [order[i],order[j]]=[order[j],order[i]]; } index=0; revealed=false; render(); $("flashStatus").textContent="Deck shuffled."; });
  $("flashExport").addEventListener("click", () => { const blob=new Blob([JSON.stringify(cards,null,2)],{type:"application/json"}); const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download="aira-flashcards.json"; a.click(); URL.revokeObjectURL(url); });
  $("flashClear").addEventListener("click", () => { if (!window.confirm("Clear all flashcards saved in this browser?")) return; cards=[]; order=[]; index=0; revealed=false; known.clear(); save(); render(); });
  try { const parsed=JSON.parse(localStorage.getItem(KEY)||"[]"); if(Array.isArray(parsed)) cards=parsed.filter(c=>c&&typeof c.front==="string"&&typeof c.back==="string").slice(0,500); } catch (_) {}
  order=cards.map((_,i)=>i); render();
})();