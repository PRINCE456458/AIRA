(() => {
  "use strict";

  const V = window.AiraViews = window.AiraViews || {};
  const STORAGE_KEY = "aira_data_studio_v1";
  const MAX_BYTES = 2.5 * 1024 * 1024;
  const MAX_ROWS = 25000;
  const MAX_COLS = 80;

  const DEMO = {
    name: "student_performance.csv",
    headers: ["Student", "Subject", "Study_Hours", "Attendance", "Score", "Submitted"],
    rows: [
      ["Aarav","Maths","2.5","92","86","Yes"],["Diya","Physics","1.5","88","74","Yes"],
      ["Kabir","Maths","3","95","91","Yes"],["Meera","Chemistry","2","90","82","Yes"],
      ["Ishaan","Physics","1","72","61","No"],["Anaya","Maths","3.5","98","95","Yes"],
      ["Vivaan","Chemistry","2.5","85","79","Yes"],["Sara","Physics","2","91","84","Yes"],
      ["Arjun","Maths","","78","68","Yes"],["Riya","Chemistry","3","96","92","Yes"],
      ["Reyansh","Physics","1.5","","70","No"],["Myra","Maths","2","89","80","Yes"],
      ["Dev","Chemistry","1","76","63","No"],["Aanya","Physics","4","99","97","Yes"],
      ["Krish","Maths","2.5","87","78","Yes"],["Ira","Chemistry","2","93","88","Yes"],
      ["Advait","Physics","3","94","90","Yes"],["Kiara","Maths","1.5","81","72","Yes"],
      ["Yash","Chemistry","2.5","88","81","Yes"],["Tara","Physics","3.5","97","94","Yes"]
    ]
  };

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const uniqueName = (name, used) => {
    const base = String(name || "Column").trim() || "Column";
    let value = base, count = 2;
    while (used.has(value.toLowerCase())) value = base + "_" + count++;
    used.add(value.toLowerCase());
    return value;
  };
  const cellString = value => {
    if (value === null || value === undefined) return "";
    if (typeof value === "object") return JSON.stringify(value);
    return String(value);
  };
  const isBlank = value => String(value ?? "").trim() === "";

  function parseDelimited(text, delimiter) {
    const rows = [];
    let row = [], cell = "", quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"' && quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = !quoted;
      else if (ch === delimiter && !quoted) { row.push(cell); cell = ""; }
      else if ((ch === "\n" || ch === "\r") && !quoted) {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); cell = "";
        if (row.some(value => value !== "")) rows.push(row);
        row = [];
        if (rows.length > MAX_ROWS + 1) throw new Error("This file has more than " + MAX_ROWS.toLocaleString() + " rows.");
      } else cell += ch;
    }
    if (quoted) throw new Error("The file contains an unfinished quoted cell.");
    row.push(cell);
    if (row.some(value => value !== "")) rows.push(row);
    return rows;
  }
  function detectDelimiter(text) {
    const first = text.split(/\r?\n/, 1)[0] || "";
    const options = [",", "\t", ";"];
    return options.map(delimiter => {
      let quote = false, count = 0;
      for (let i = 0; i < first.length; i++) {
        if (first[i] === '"') quote = !quote;
        else if (first[i] === delimiter && !quote) count++;
      }
      return { delimiter, count };
    }).sort((a, b) => b.count - a.count)[0].delimiter;
  }
  function normalizeTable(headers, rows, name) {
    if (!Array.isArray(headers) || !headers.length) throw new Error("No column headers were found.");
    if (headers.length > MAX_COLS) throw new Error("This file has more than " + MAX_COLS + " columns.");
    const used = new Set();
    const safeHeaders = headers.map((value, index) => uniqueName(String(value || "").trim() || "Column_" + (index + 1), used));
    const safeRows = rows.slice(0, MAX_ROWS).map(row => safeHeaders.map((_, index) => cellString(row[index])));
    return { name: String(name || "dataset").slice(0, 100), headers: safeHeaders, rows: safeRows, updatedAt: Date.now() };
  }
  function parseDataset(text, name) {
    if (new TextEncoder().encode(text).length > MAX_BYTES) throw new Error("Please use a file smaller than 2.5 MB.");
    const extension = String(name || "").toLowerCase().split(".").pop();
    if (extension === "json" || /^[\s]*[\[{]/.test(text)) {
      let parsed;
      try { parsed = JSON.parse(text); } catch (_) { throw new Error("The JSON file is not valid. Check brackets, commas and quotation marks."); }
      if (!Array.isArray(parsed) || !parsed.length || typeof parsed[0] !== "object" || parsed[0] === null || Array.isArray(parsed[0])) {
        throw new Error("JSON import expects an array of objects, for example [{\"name\":\"Asha\",\"score\":90}].");
      }
      const headers = [];
      const seen = new Set();
      parsed.slice(0, MAX_ROWS).forEach(item => {
        Object.keys(item).forEach(key => { if (!seen.has(key) && headers.length < MAX_COLS) { seen.add(key); headers.push(key); } });
      });
      return normalizeTable(headers, parsed.slice(0, MAX_ROWS).map(item => headers.map(key => cellString(item[key]))), name);
    }
    const delimiter = extension === "tsv" ? "\t" : detectDelimiter(text);
    const parsed = parseDelimited(text.replace(/^\uFEFF/, ""), delimiter);
    if (parsed.length < 2) throw new Error("Add a header row and at least one data row.");
    const headers = parsed[0];
    if (headers.length > MAX_COLS) throw new Error("This file has more than " + MAX_COLS + " columns.");
    return normalizeTable(headers, parsed.slice(1), name);
  }
  function inferType(values) {
    const present = values.filter(value => !isBlank(value));
    if (!present.length) return "Empty";
    const numeric = present.filter(value => Number.isFinite(Number(String(value).replace(/,/g, ""))));
    if (numeric.length / present.length >= 0.85) return "Number";
    const dates = present.filter(value => /^\d{4}-\d{1,2}-\d{1,2}$/.test(value) && !Number.isNaN(Date.parse(value)));
    if (dates.length / present.length >= 0.85) return "Date";
    if (present.every(value => /^(true|false|yes|no)$/i.test(value))) return "Boolean";
    return "Text";
  }
  function numericValues(values) {
    return values.filter(value => !isBlank(value)).map(value => Number(String(value).replace(/,/g, ""))).filter(Number.isFinite);
  }
  function statsFor(values) {
    const nums = numericValues(values).sort((a, b) => a - b);
    if (!nums.length) return null;
    const sum = nums.reduce((total, value) => total + value, 0);
    const median = nums.length % 2 ? nums[(nums.length - 1) / 2] : (nums[nums.length / 2 - 1] + nums[nums.length / 2]) / 2;
    const mean = sum / nums.length;
    const variance = nums.reduce((total, value) => total + Math.pow(value - mean, 2), 0) / nums.length;
    return { count: nums.length, mean, median, min: nums[0], max: nums[nums.length - 1], range: nums[nums.length - 1] - nums[0], std: Math.sqrt(variance) };
  }
  function uniqueCount(values) {
    return new Set(values.filter(value => !isBlank(value)).map(value => String(value))).size;
  }
  function csvEscape(value) {
    const text = String(value ?? "");
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  V.datastudio = {
    mount() {},
    show(root) {
      root.replaceChildren();
      root.className = "view page-wrap aira-data-view";

      const head = el("div", "page-head");
      head.append(el("h2", "", "AIRA Data Studio"), el("p", "muted", "Explore CSV, TSV and JSON datasets. Clean messy rows, inspect columns, find patterns and export the result — your data stays in this browser."));
      root.appendChild(head);

      const shell = el("div", "data-studio");
      const toolbar = el("section", "data-card data-toolbar");
      const uploadLabel = el("label", "data-upload");
      uploadLabel.append(el("span", "data-upload-icon", "↑"), el("span", "", "Import CSV / TSV / JSON"));
      const fileInput = el("input", "data-file-input");
      fileInput.type = "file"; fileInput.accept = ".csv,.tsv,.txt,.json,text/csv,application/json,text/tab-separated-values"; fileInput.setAttribute("aria-label", "Import a CSV, TSV or JSON file");
      uploadLabel.appendChild(fileInput);
      const demoButton = el("button", "data-button secondary", "Load sample dataset");
      const saveButton = el("button", "data-button secondary", "Save locally");
      const exportButton = el("button", "data-button primary", "Download cleaned CSV");
      const exportJsonButton = el("button", "data-button secondary", "Export JSON");
      const fileName = el("span", "data-file-name", "No dataset loaded");
      toolbar.append(uploadLabel, demoButton, saveButton, exportButton, exportJsonButton, fileName);
      shell.appendChild(toolbar);

      const status = el("p", "data-status", "Import a dataset or load the sample to start exploring.");
      shell.appendChild(status);

      const metrics = el("div", "data-metrics");
      const metricNodes = {};
      [["rows","0","Rows"],["columns","0","Columns"],["missing","0","Missing cells"],["duplicates","0","Duplicate rows"]].forEach(([key,value,label]) => {
        const card = el("section", "data-card data-metric");
        const number = el("strong", "", value);
        card.append(number, el("span", "", label)); metrics.appendChild(card); metricNodes[key] = number;
      });
      shell.appendChild(metrics);

      const controls = el("section", "data-card data-controls");
      const search = el("input", "data-search");
      search.type = "search"; search.placeholder = "Search all cells..."; search.setAttribute("aria-label", "Search dataset");
      const columnFilter = el("select", "data-select");
      columnFilter.setAttribute("aria-label", "Filter column");
      const filterText = el("input", "data-filter-value");
      filterText.type = "search"; filterText.placeholder = "Filter value (contains)";
      const clearFilter = el("button", "data-button ghost", "Clear filters");
      controls.append(search, columnFilter, filterText, clearFilter);
      shell.appendChild(controls);

      const insightsGrid = el("div", "data-insights-grid");
      const schemaCard = el("section", "data-card data-schema-card");
      schemaCard.append(el("div", "data-card-title", "COLUMN OVERVIEW"), el("p", "data-muted", "Detected type, missing values and unique values."));
      const schemaList = el("div", "data-schema-list");
      schemaCard.appendChild(schemaList);
      const chartCard = el("section", "data-card data-chart-card");
      const chartTitle = el("div", "data-card-title", "DISTRIBUTION");
      const chartSelect = el("select", "data-select data-chart-select");
      chartSelect.setAttribute("aria-label", "Chart column");
      const chart = el("div", "data-chart");
      chartCard.append(chartTitle, chartSelect, chart);
      insightsGrid.append(schemaCard, chartCard);
      shell.appendChild(insightsGrid);

      const cleanCard = el("section", "data-card data-clean-card");
      cleanCard.append(el("div", "data-card-title", "QUICK CLEANING"));
      const cleanActions = el("div", "data-clean-actions");
      const trimButton = el("button", "data-button secondary", "Trim spaces");
      const emptyButton = el("button", "data-button secondary", "Remove empty rows");
      const duplicateButton = el("button", "data-button secondary", "Remove duplicates");
      const fillButton = el("button", "data-button secondary", "Fill missing values");
      const undoButton = el("button", "data-button ghost", "Undo last change");
      cleanActions.append(trimButton, emptyButton, duplicateButton, fillButton, undoButton);
      cleanCard.append(cleanActions, el("p", "data-muted", "Cleaning changes affect this local working copy. Use Undo before exporting if needed."));
      shell.appendChild(cleanCard);

      const tableCard = el("section", "data-card data-table-card");
      const tableTop = el("div", "data-table-top");
      tableTop.append(el("div", "data-card-title", "DATA PREVIEW"), el("span", "data-table-note", "Click a column name to sort."));
      const tableWrap = el("div", "data-table-wrap");
      const table = el("table", "data-table");
      tableWrap.appendChild(table);
      const pager = el("div", "data-pager");
      const prevButton = el("button", "data-button ghost", "Previous");
      const pageInfo = el("span", "data-muted", "No rows");
      const nextButton = el("button", "data-button ghost", "Next");
      pager.append(prevButton, pageInfo, nextButton);
      tableCard.append(tableTop, tableWrap, pager);
      shell.appendChild(tableCard);

      const notice = el("p", "data-privacy-note", "Privacy: files are read locally in your browser. AIRA does not upload this dataset. Large files are limited to 2.5 MB and 25,000 rows.");
      shell.appendChild(notice);
      root.appendChild(shell);

      let dataset = null;
      let originalDataset = null;
      let undoSnapshot = null;
      let currentPage = 0;
      let sortColumn = -1;
      let sortDirection = 1;
      let visibleRows = [];
      const PAGE_SIZE = 50;

      function setStatus(message, bad) {
        status.textContent = message;
        status.classList.toggle("is-error", !!bad);
      }
      function cloneData(data) {
        return { name:data.name, headers:data.headers.slice(), rows:data.rows.map(row=>row.slice()), updatedAt:data.updatedAt };
      }
      function setDataset(data, message) {
        dataset = cloneData(data);
        originalDataset = cloneData(data);
        undoSnapshot = null;
        currentPage = 0; sortColumn = -1; sortDirection = 1;
        fileName.textContent = dataset.name + " · " + dataset.rows.length.toLocaleString() + " rows";
        columnFilter.replaceChildren();
        const all = el("option", "", "All columns"); all.value = ""; columnFilter.appendChild(all);
        dataset.headers.forEach((header,index)=>{ const option=el("option","",header); option.value=String(index); columnFilter.appendChild(option); });
        chartSelect.replaceChildren();
        dataset.headers.forEach((header,index)=>{
          if (inferType(dataset.rows.map(row=>row[index])) === "Number") {
            const option=el("option","",header); option.value=String(index); chartSelect.appendChild(option);
          }
        });
        if (!chartSelect.options.length) {
          const option=el("option","","No numeric columns"); option.value=""; chartSelect.appendChild(option);
        }
        renderAll();
        setStatus(message || "Dataset loaded locally.");
      }
      function recordUndo() { if (dataset) undoSnapshot = cloneData(dataset); }
      function findDuplicates() {
        if (!dataset) return 0;
        const seen = new Set(); let count = 0;
        dataset.rows.forEach(row => { const key = JSON.stringify(row); if (seen.has(key)) count++; else seen.add(key); });
        return count;
      }
      function countMissing() {
        return dataset.rows.reduce((total,row)=>total+row.filter(isBlank).length,0);
      }
      function getFilteredRows() {
        if (!dataset) return [];
        const query=search.value.trim().toLowerCase();
        const selectedColumn=columnFilter.value === "" ? -1 : Number(columnFilter.value);
        const value=filterText.value.trim().toLowerCase();
        const entries=dataset.rows.map((row,index)=>({row,index}));
        return entries.filter(({row})=>{
          const matchesSearch=!query||row.some(cell=>String(cell).toLowerCase().includes(query));
          const matchesColumn=!value||(selectedColumn<0?row.some(cell=>String(cell||"").toLowerCase().includes(value)):String(row[selectedColumn]||"").toLowerCase().includes(value));
          return matchesSearch&&matchesColumn;
        });
      }
      function renderMetrics() {
        metricNodes.rows.textContent=dataset.rows.length.toLocaleString();
        metricNodes.columns.textContent=dataset.headers.length.toLocaleString();
        metricNodes.missing.textContent=countMissing().toLocaleString();
        metricNodes.duplicates.textContent=findDuplicates().toLocaleString();
      }
      function renderSchema() {
        schemaList.replaceChildren();
        dataset.headers.forEach((header,index)=>{
          const values=dataset.rows.map(row=>row[index]||"");
          const type=inferType(values);
          const missing=values.filter(isBlank).length;
          const unique=uniqueCount(values);
          const row=el("div","data-schema-row");
          const top=el("div","data-schema-top");
          top.append(el("b","",header),el("span","data-type",type));
          row.append(top,el("small","",missing+" missing · "+unique+" unique"));
          const sample=values.find(value=>!isBlank(value));
          if(sample!==undefined) row.append(el("p","data-schema-sample","Example: "+sample.slice(0,80)));
          schemaList.appendChild(row);
        });
      }
      function renderChart() {
        chart.replaceChildren();
        const index=chartSelect.value === "" ? -1 : Number(chartSelect.value);
        if(index<0||!dataset){chart.appendChild(el("p","data-muted","Import numeric data to see a distribution chart."));return;}
        const values=numericValues(dataset.rows.map(row=>row[index]));
        if(!values.length){chart.appendChild(el("p","data-muted","No numeric values in this column."));return;}
        const min=Math.min(...values),max=Math.max(...values);
        const buckets=Array.from({length:Math.min(10,Math.max(1,values.length))},(_,i)=>({label:"",count:0}));
        const width=max===min?1:(max-min)/buckets.length;
        values.forEach(value=>{const slot=max===min?0:Math.min(buckets.length-1,Math.floor((value-min)/width));buckets[slot].count++;});
        const highest=Math.max(1,...buckets.map(item=>item.count));
        const bars=el("div","data-bars");
        buckets.forEach((item,index)=>{
          const bar=el("div","data-bar-wrap");
          const fill=el("div","data-bar");
          fill.style.height=Math.max(3,Math.round(item.count/highest*100))+"%";
          fill.title=item.count+" values";
          bar.append(fill,el("span","",String(item.count)));
          bars.appendChild(bar);
        });
        const labels=el("div","data-chart-labels");
        labels.append(el("span","",String(min.toLocaleString(undefined,{maximumFractionDigits:2}))),el("span","",String(max.toLocaleString(undefined,{maximumFractionDigits:2}))));
        const summary=statsFor(dataset.rows.map(row=>row[index]));
        chart.append(bars,labels,el("p","data-chart-summary","Mean "+summary.mean.toFixed(2)+" · Median "+summary.median.toFixed(2)+" · Range "+summary.range.toFixed(2)));
      }
      function renderTable() {
        const filtered=getFilteredRows();
        visibleRows=filtered;
        const pageCount=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));
        currentPage=Math.min(currentPage,pageCount-1);
        const start=currentPage*PAGE_SIZE;
        const current=filtered.slice(start,start+PAGE_SIZE);
        table.replaceChildren();
        const thead=el("thead");
        const headRow=el("tr");
        dataset.headers.forEach((header,index)=>{
          const th=el("th");
          const button=el("button","data-sort",header+(sortColumn===index?(sortDirection===1?" ↑":" ↓"):""));
          button.type="button";button.addEventListener("click",()=>{
            if(sortColumn===index)sortDirection*=-1;else{sortColumn=index;sortDirection=1;}
            dataset.rows.sort((a,b)=>{
              const av=a[index]||"",bv=b[index]||"";
              const numeric=inferType(dataset.rows.map(row=>row[index]))==="Number";
              const compared=numeric?(Number(av||0)-Number(bv||0)):String(av).localeCompare(String(bv),undefined,{numeric:true,sensitivity:"base"});
              return compared*sortDirection;
            });
            renderTable();
          });
          th.appendChild(button);headRow.appendChild(th);
        });
        thead.appendChild(headRow);
        const tbody=el("tbody");
        current.forEach(({row,index})=>{
          const tr=el("tr");
          row.forEach(value=>{
            const td=el("td",isBlank(value)?"is-missing":"",isBlank(value)?"—":String(value));
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
        });
        table.append(thead,tbody);
        pageInfo.textContent=filtered.length?("Rows "+(start+1)+"–"+(start+current.length)+" of "+filtered.length.toLocaleString()):"No matching rows";
        prevButton.disabled=currentPage===0;
        nextButton.disabled=currentPage>=pageCount-1;
      }
      function renderAll() {
        if (!dataset) return;
        renderMetrics();renderSchema();renderChart();renderTable();
        const hasRows=dataset.rows.length>0;
        [saveButton,exportButton,exportJsonButton,trimButton,emptyButton,duplicateButton,fillButton].forEach(button=>button.disabled=!hasRows);
        undoButton.disabled=!undoSnapshot;
      }
      function mutate(mutator, label) {
        if(!dataset)return;
        recordUndo();
        const before=dataset.rows.length;
        mutator();
        dataset.updatedAt=Date.now();
        renderAll();
        setStatus(label+" · "+before+" → "+dataset.rows.length+" rows.");
      }
      function exportCSV() {
        if(!dataset)return;
        const lines=[dataset.headers,...dataset.rows].map(row=>row.map(csvEscape).join(","));
        const blob=new Blob(["\uFEFF"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"});
        const url=URL.createObjectURL(blob);const link=el("a");link.href=url;link.download=(dataset.name.replace(/\.[^.]+$/,"")||"dataset")+"_cleaned.csv";document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
        setStatus("Cleaned CSV downloaded.");
      }
      function exportJSON() {
        if(!dataset)return;
        const rows=dataset.rows.map(row=>Object.fromEntries(dataset.headers.map((header,index)=>[header,row[index]])));
        const url=URL.createObjectURL(new Blob([JSON.stringify(rows,null,2)],{type:"application/json"}));
        const link=el("a");link.href=url;link.download=(dataset.name.replace(/\.[^.]+$/,"")||"dataset")+"_cleaned.json";document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
        setStatus("Cleaned JSON downloaded.");
      }

      fileInput.addEventListener("change",async()=>{
        const file=fileInput.files&&fileInput.files[0];if(!file)return;
        if(file.size>MAX_BYTES){setStatus("File is larger than 2.5 MB. Please choose a smaller dataset.",true);fileInput.value="";return;}
        try{
          const text=await file.text();
          const parsed=parseDataset(text,file.name);
          setDataset(parsed,"Imported "+file.name+" locally.");
        }catch(error){setStatus(error.message||"Could not read this file.",true);}
        fileInput.value="";
      });
      demoButton.addEventListener("click",()=>setDataset(clone(DEMO),"Sample dataset loaded. Try search, sorting and cleaning."));
      saveButton.addEventListener("click",()=>{
        if(!dataset){setStatus("Load a dataset first.",true);return;}
        try{localStorage.setItem(STORAGE_KEY,JSON.stringify(dataset));setStatus("Dataset saved in this browser.");}
        catch(_){setStatus("Browser storage is full. Export the CSV to keep a copy.",true);}
      });
      exportButton.addEventListener("click",exportCSV);
      exportJsonButton.addEventListener("click",exportJSON);
      search.addEventListener("input",()=>{currentPage=0;renderTable();});
      columnFilter.addEventListener("change",()=>{currentPage=0;renderTable();});
      filterText.addEventListener("input",()=>{currentPage=0;renderTable();});
      chartSelect.addEventListener("change",renderChart);
      clearFilter.addEventListener("click",()=>{search.value="";filterText.value="";columnFilter.value="";currentPage=0;renderTable();});
      prevButton.addEventListener("click",()=>{currentPage=Math.max(0,currentPage-1);renderTable();});
      nextButton.addEventListener("click",()=>{currentPage++;renderTable();});
      trimButton.addEventListener("click",()=>mutate(()=>{dataset.rows=dataset.rows.map(row=>row.map(value=>String(value).trim()));},"Whitespace trimmed"));
      emptyButton.addEventListener("click",()=>mutate(()=>{dataset.rows=dataset.rows.filter(row=>row.some(value=>!isBlank(value)));},"Empty rows removed"));
      duplicateButton.addEventListener("click",()=>mutate(()=>{
        const seen=new Set();dataset.rows=dataset.rows.filter(row=>{const key=JSON.stringify(row);if(seen.has(key))return false;seen.add(key);return true;});
      },"Duplicate rows removed"));
      fillButton.addEventListener("click",()=>{
        if(!dataset)return;
        recordUndo();
        dataset.headers.forEach((header,index)=>{
          const values=dataset.rows.map(row=>row[index]);
          const type=inferType(values);
          const present=values.filter(value=>!isBlank(value));
          let replacement="";
          if(type==="Number"){const stats=statsFor(values);replacement=stats?String(stats.median):"0";}
          else if(type==="Boolean")replacement="No";
          else replacement="Not provided";
          dataset.rows.forEach(row=>{if(isBlank(row[index]))row[index]=replacement;});
        });
        renderAll();setStatus("Missing values filled using column medians or text defaults.");
      });
      undoButton.addEventListener("click",()=>{
        if(!undoSnapshot){setStatus("There is no cleaning action to undo.",true);return;}
        dataset=cloneData(undoSnapshot);undoSnapshot=null;renderAll();setStatus("Last cleaning action undone.");
      });

      const saved=(()=>{try{return JSON.parse(localStorage.getItem(STORAGE_KEY)||"null");}catch(_){return null;}})();
      if(saved&&Array.isArray(saved.headers)&&Array.isArray(saved.rows))setDataset(saved,"Restored your last locally saved dataset.");
      else {
        table.replaceChildren();
        const body=el("tbody");const row=el("tr");const cell=el("td","data-empty","Import a CSV / TSV / JSON file or load the sample dataset.");
        cell.colSpan=4;row.appendChild(cell);body.appendChild(row);table.appendChild(body);
        metrics.querySelectorAll("strong").forEach(node=>node.textContent="—");
        [saveButton,exportButton,exportJsonButton,trimButton,emptyButton,duplicateButton,fillButton,undoButton].forEach(button=>button.disabled=true);
        chart.appendChild(el("p","data-muted","A chart appears when your dataset is loaded."));
      }
    }
  };
})();