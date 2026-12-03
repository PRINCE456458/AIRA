(() => {
  "use strict";
  const root = document.getElementById("decisionLab");
  if (!root) return;
  const $ = (selector) => root.querySelector(selector);
  const nameA = $("#decisionNameA"), nameB = $("#decisionNameB");
  function safeScore(selector) {
    return Array.from(root.querySelectorAll(selector)).map((node) => {
      const value = Number(node.value);
      return Number.isFinite(value) ? Math.max(1, Math.min(5, value)) : 1;
    });
  }
  function updateLabels() {
    $("#decisionLabelA").textContent = (nameA.value.trim() || "OPTION A").toUpperCase().slice(0, 18);
    $("#decisionLabelB").textContent = (nameB.value.trim() || "OPTION B").toUpperCase().slice(0, 18);
  }
  function compare() {
    const weights = safeScore(".decision-weight");
    const a = safeScore(".decision-a");
    const b = safeScore(".decision-b");
    const criteria = Array.from(root.querySelectorAll(".decision-criterion")).map((n) => n.value.trim() || "Unnamed criterion");
    const totalWeight = weights.reduce((sum, n) => sum + n, 0);
    const scoreA = weights.reduce((sum, weight, i) => sum + weight * a[i], 0) / totalWeight;
    const scoreB = weights.reduce((sum, weight, i) => sum + weight * b[i], 0) / totalWeight;
    const labelA = nameA.value.trim() || "Option A";
    const labelB = nameB.value.trim() || "Option B";
    const diff = Math.abs(scoreA - scoreB);
    let conclusion = diff < 0.05 ? "This is a close call" : scoreA > scoreB ? labelA + " scores higher" : labelB + " scores higher";
    const result = $("#decisionResult");
    result.replaceChildren();
    const eyebrow = document.createElement("span"); eyebrow.textContent = "WEIGHTED COMPARISON";
    const p = document.createElement("p");
    const strong = document.createElement("strong");
    strong.textContent = conclusion + " · " + scoreA.toFixed(2) + " / 5 vs " + scoreB.toFixed(2) + " / 5";
    p.append(strong, document.createTextNode(". Scores reflect the ratings and importance levels you entered."));
    const detail = document.createElement("p");
    const strongest = criteria.map((name, i) => ({name, delta: weights[i] * (a[i] - b[i])})).sort((x,y) => Math.abs(y.delta)-Math.abs(x.delta))[0];
    detail.textContent = strongest ? "Biggest scoring difference: " + strongest.name + ". Use this as a discussion aid, not an automatic decision." : "Use the result as a discussion aid, not an automatic decision.";
    result.append(eyebrow, p, detail);
  }
  function reset() {
    nameA.value = "Option A"; nameB.value = "Option B";
    const defaults = [
      ["Learning / growth",5,4,3],
      ["Time / effort",3,3,4],
      ["Long-term value",5,4,3]
    ];
    root.querySelectorAll(".decision-row:not(.decision-table-labels)").forEach((row,i) => {
      const d = defaults[i]; if (!d) return;
      row.querySelector(".decision-criterion").value = d[0];
      row.querySelector(".decision-weight").value = d[1];
      row.querySelector(".decision-a").value = d[2];
      row.querySelector(".decision-b").value = d[3];
    });
    updateLabels();
    $("#decisionResult").innerHTML = "<span>YOUR COMPARISON</span><p>Fill in your criteria, then compare both options. The scores are a guide — your judgement still matters.</p>";
  }
  $("#decisionCompare").addEventListener("click", compare);
  $("#decisionReset").addEventListener("click", reset);
  nameA.addEventListener("input", updateLabels);
  nameB.addEventListener("input", updateLabels);
  updateLabels();
})();