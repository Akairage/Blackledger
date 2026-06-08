const STORAGE_KEY = "blackledger:v1";

const marketModes = {
  Stocks: {
    descriptor: "Equities workflow with catalyst, relative volume, VWAP, breadth, and sector context.",
    fields: ["Catalyst", "Relative Volume", "Gap %", "VWAP Relation", "Sector Strength", "Market Breadth"],
  },
  Options: {
    descriptor: "Options workflow with DTE, Greeks, IV regime, premium structure, and assignment risk.",
    fields: ["Underlying", "Contract", "Strike", "DTE", "Delta", "IV Rank", "Spread Type"],
  },
  Futures: {
    descriptor: "Auction-market workflow with ticks, value area, initial balance, liquidity sweep, and news windows.",
    fields: ["Contract", "Tick Value", "Initial Balance", "Value Area", "Liquidity Sweep", "News Window"],
  },
  Forex: {
    descriptor: "FX workflow with pip risk, session overlap, macro catalyst, spread, and HTF liquidity zones.",
    fields: ["Pair", "Pip Risk", "Lot Size", "Session Overlap", "Macro Catalyst", "Liquidity Zone"],
  },
  Crypto: {
    descriptor: "Crypto workflow with leverage, funding, liquidation proximity, weekend liquidity, and BTC context.",
    fields: ["Exchange", "Pair", "Leverage", "Funding Rate", "Liquidation Price", "BTC Dominance"],
  },
  "Prop Firm": {
    descriptor: "Evaluation workflow with drawdown buffer, daily loss limit, consistency, and rule-compliance state.",
    fields: ["Firm", "Phase", "Daily Loss Limit", "Trailing Drawdown", "Profit Target", "Rule Buffer"],
  },
  Backtest: {
    descriptor: "Replay workflow with hypothesis, sample size, inclusion rules, slippage, and robustness checks.",
    fields: ["Dataset Period", "Hypothesis", "Sample Size", "Inclusion Rules", "Slippage Assumption", "Out-of-Sample Notes"],
  },
};

const defaultState = {
  baseMode: "trading",
  selectedMode: "Futures",
  modeFilter: "All",
  rFilter: null,
  selectedDailyDate: new Date().toISOString().slice(0, 10),
  trades: [],
  playbooks: [],
  reviews: [],
  dailyEntries: {},
  accounts: [],
  ideas: [],
  alerts: [],
  missedTrades: [],
  aiSettings: {
    apiKey: "",
    model: "gemini-2.5-flash",
  },
  templates: {
    reviewLenses: [
      "Thesis quality",
      "Execution timing",
      "Risk placement",
      "Trade management",
      "Exit efficiency",
      "Psychological state",
      "Playbook conformance",
      "Market regime alignment",
    ],
    dailyPrompts: [
      "What did I notice today that I usually miss?",
      "Where did I act from discipline, and where did I act from impulse?",
      "What deserves more attention tomorrow?",
      "What gave me energy, and what drained it?",
    ],
    modeFields: {},
  },
  alertSettings: {
    newsKeywords: "FOMC OR CPI OR NFP OR Fed OR earnings OR inflation OR war OR oil",
    minAccountBuffer: 250,
    notifyAccountRisk: true,
    notifyBigNews: true,
  },
  settings: {
    accountCurrency: "USD",
    maxDailyLoss: 500,
    maxWeeklyLoss: 1500,
    riskPerTrade: 100,
    breakevenRange: 0.1,
    weekStartDay: 1,
    maxLosingStreak: 3,
  },
  processWeights: {
    checklistWeight: 0.65,
    disciplineWeight: 0.35,
    gradeA: 100,
    gradeB: 82,
    gradeC: 64,
    gradeD: 42,
    gradeF: 18,
  },
};

let state = loadState();
let chartPoints = [];
let undoStack = [];
let blotterSort = { key: "date", dir: "desc" };
let blotterPage = 0;
const BLOTTER_PAGE_SIZE = 25;

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function loadState() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return stored ? {
      ...defaultState,
      ...stored,
      settings: { ...defaultState.settings, ...stored.settings },
      alertSettings: { ...defaultState.alertSettings, ...stored.alertSettings },
      aiSettings: { ...defaultState.aiSettings, ...stored.aiSettings },
      processWeights: { ...defaultState.processWeights, ...stored.processWeights },
      missedTrades: stored.missedTrades || [],
      templates: {
        ...defaultState.templates,
        ...stored.templates,
        reviewLenses: stored.templates?.reviewLenses || defaultState.templates.reviewLenses,
        dailyPrompts: stored.templates?.dailyPrompts || defaultState.templates.dailyPrompts,
        modeFields: stored.templates?.modeFields || defaultState.templates.modeFields,
      },
    } : structuredClone(defaultState);
  } catch {
    return structuredClone(defaultState);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function commitState(message = "Change saved") {
  undoStack.push(JSON.stringify(state));
  undoStack = undoStack.slice(-30);
  return message;
}

function undoLastChange() {
  const previous = undoStack.pop();
  if (!previous) {
    toast("Nothing to undo.");
    return;
  }
  state = JSON.parse(previous);
  saveState();
  renderAll();
  showBaseMode(state.baseMode || "trading");
  toast("Last change undone.");
}

function init() {
  bindNavigation();
  populateModes();
  bindForms();
  bindVault();
  bindReview();
  bindNotifications();
  bindDailyJournal();
  bindAI();
  bindTemplates();
  bindUndo();
  bindTradeDialog();
  bindChartInteractions();
  bindBlotterControls();
  bindSettings();
  bindKeyboardShortcuts();
  $("#loadSampleBtn").addEventListener("click", loadSampleData);
  $("#tradeForm").elements.date.valueAsDate = new Date();
  $("#reviewDate").value = isoDate(new Date());
  $("#dailyDate").value = state.selectedDailyDate;
  const calInput = $("#calHeatmapMonth");
  if (calInput) calInput.value = isoDate(new Date()).slice(0, 7);
  renderAll();
  showBaseMode(state.baseMode || "trading");
}

function bindNavigation() {
  $$("#baseSwitch button").forEach((button) => {
    button.addEventListener("click", () => showBaseMode(button.dataset.base));
  });
  $$(".nav-item").forEach((button) => {
    button.addEventListener("click", () => showView(button.dataset.view));
  });
  $$("[data-view-target]").forEach((button) => {
    button.addEventListener("click", () => showView(button.dataset.viewTarget));
  });
}

function showBaseMode(base) {
  state.baseMode = base;
  saveState();
  $$("#baseSwitch button").forEach((button) => button.classList.toggle("active", button.dataset.base === base));
  if (base === "daily") {
    showView("dailyJournal");
  } else if (!$(".view.active") || $(".view.active").id === "dailyJournal") {
    showView("dashboard");
  }
}

function showView(viewId) {
  $$(".view").forEach((view) => view.classList.toggle("active", view.id === viewId));
  $$(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.view === viewId));
  const titles = {
    dashboard: "Command Dashboard",
    capture: "Trade Capture",
    analytics: "Edge Analytics",
    accounts: "Account Console",
    playbooks: "Playbook Lab",
    ideas: "Ideas or Thoughts",
    psychology: "Psychology Console",
    notifications: "Alert Engine",
    ai: "AI Reflection Analyst",
    templates: "Template Studio",
    dailyJournal: "Daily Journal",
    review: "Review Center",
    vault: "Data Vault",
    settings: "Settings",
  };
  $("#viewTitle").textContent = titles[viewId] || "BlackLedger";
  if (viewId === "dashboard") drawEquityCurve();
  if (viewId === "analytics") { drawEvDrift(); renderAnalyticsExtended(); }
  if (viewId === "review") renderProfitCalendar();
  if (viewId === "settings") renderSettings();
}

function populateModes() {
  const modeNames = Object.keys(marketModes);
  for (const select of [$("#modeSelect"), $("#tradeMode")]) {
    select.innerHTML = modeNames.map((mode) => `<option>${mode}</option>`).join("");
    select.value = state.selectedMode;
  }
  $("#modeSelect").addEventListener("change", (event) => {
    state.selectedMode = event.target.value;
    $("#tradeMode").value = state.selectedMode;
    saveState();
    renderModeFields();
    renderAll();
  });
  $("#tradeMode").addEventListener("change", (event) => {
    state.selectedMode = event.target.value;
    $("#modeSelect").value = state.selectedMode;
    saveState();
    renderModeFields();
    renderModeDescriptor();
  });
}

function bindForms() {
  $("#tradeForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    commitState();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const modeData = {};
    $$("#modeFields [name]").forEach((input) => {
      modeData[input.dataset.field] = input.value.trim();
    });
    const trade = normalizeTrade(data, modeData);
    trade.images = await readImageFiles($("#tradeImages").files);
    state.trades.unshift(trade);
    saveState();
    event.currentTarget.reset();
    event.currentTarget.elements.date.valueAsDate = new Date();
    event.currentTarget.elements.quantity.value = 1;
    event.currentTarget.elements.fees.value = 0;
    event.currentTarget.elements.checklistScore.value = 80;
    renderAll();
    evaluateAccountAlerts();
    showView("dashboard");
    toast("Trade logged with R-multiple and process metrics calculated.");
  });

  $("#playbookForm").addEventListener("submit", (event) => {
    event.preventDefault();
    commitState();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    state.playbooks.unshift({
      id: crypto.randomUUID(),
      ...data,
      createdAt: new Date().toISOString(),
    });
    saveState();
    event.currentTarget.reset();
    renderAll();
    toast("Playbook saved to the strategy inventory.");
  });

  $("#accountForm").addEventListener("submit", (event) => {
    event.preventDefault();
    commitState();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    state.accounts.unshift({
      id: crypto.randomUUID(),
      ...data,
      balance: number(data.balance),
      equity: number(data.equity),
      dailyLossLimit: number(data.dailyLossLimit),
      maxDrawdownLimit: number(data.maxDrawdownLimit),
      profitTarget: number(data.profitTarget),
      updatedAt: new Date().toISOString(),
    });
    saveState();
    event.currentTarget.reset();
    renderAll();
    evaluateAccountAlerts();
    toast("Account statistics saved.");
  });

  $("#ideaForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    commitState();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    state.ideas.unshift({
      id: crypto.randomUUID(),
      ...data,
      images: await readImageFiles($("#ideaImages").files),
      createdAt: new Date().toISOString(),
    });
    saveState();
    event.currentTarget.reset();
    renderAll();
    toast("Thought archived cleanly.");
  });

  $("#accountCsvInput").addEventListener("change", importAccountCsv);
}

function normalizeTrade(data, modeData) {
  const entry = number(data.entryPrice);
  const exit = number(data.exitPrice);
  const stop = number(data.stopPrice);
  const qty = number(data.quantity) || 1;
  const fees = number(data.fees);
  const directionFactor = data.direction === "Short" ? -1 : 1;
  const grossPnl = (exit - entry) * qty * directionFactor;
  const netPnl = grossPnl - fees;
  const unitRisk = Math.abs(entry - stop) || 1;
  const plannedRisk = unitRisk * qty;
  const realizedR = plannedRisk ? netPnl / plannedRisk : 0;
  const checklistScore = clamp(number(data.checklistScore), 0, 100);
  const pw = state.processWeights || defaultState.processWeights;
  const gradeMap = { A: pw.gradeA, B: pw.gradeB, C: pw.gradeC, D: pw.gradeD, F: pw.gradeF };
  const disciplineWeight = gradeMap[data.discipline] ?? 70;
  const processScore = Math.round((checklistScore * pw.checklistWeight) + (disciplineWeight * pw.disciplineWeight));

  return {
    id: crypto.randomUUID(),
    ...data,
    marketMode: data.marketMode || state.selectedMode,
    modeData,
    entryPrice: entry,
    exitPrice: exit,
    stopPrice: stop,
    targetPrice: number(data.targetPrice),
    quantity: qty,
    fees,
    grossPnl,
    netPnl,
    plannedRisk,
    realizedR,
    mae: number(data.mae),
    mfe: number(data.mfe),
    processScore,
    tags: splitTags(data.tags),
    mistakeTags: splitTags(data.mistakeTags),
    createdAt: new Date().toISOString(),
  };
}

function bindVault() {
  $("#exportJsonBtn").addEventListener("click", () => {
    const exportState = { ...state, aiSettings: { ...state.aiSettings, apiKey: "" } };
    download("blackledger-backup.json", JSON.stringify(exportState, null, 2), "application/json");
  });
  $("#exportCsvBtn").addEventListener("click", exportCsv);
  $("#importJsonInput").addEventListener("change", importJson);
  $("#importCsvInput").addEventListener("change", importCsv);
  $("#clearDataBtn").addEventListener("click", () => {
    if (!confirm("Clear all local BlackLedger data from this browser?")) return;
    commitState();
    state = structuredClone(defaultState);
    saveState();
    renderAll();
    toast("Local journal cleared.");
  });
}

function bindReview() {
  $("#generateReviewBtn").addEventListener("click", () => {
    commitState();
    const review = generateReview($("#reviewPeriod").value, $("#reviewDate").value);
    state.reviews.unshift(review);
    saveState();
    renderReview(review);
    toast("Session report generated.");
  });

  const calInput = $("#calHeatmapMonth");
  if (calInput) calInput.addEventListener("change", renderProfitCalendar);

  const missedForm = $("#missedTradeForm");
  if (missedForm) {
    missedForm.elements.date.valueAsDate = new Date();
    missedForm.addEventListener("submit", (event) => {
      event.preventDefault();
      commitState();
      const data = Object.fromEntries(new FormData(event.currentTarget));
      state.missedTrades = state.missedTrades || [];
      state.missedTrades.unshift({ id: crypto.randomUUID(), ...data, createdAt: new Date().toISOString() });
      saveState();
      renderMissedTrades();
      event.currentTarget.reset();
      event.currentTarget.elements.date.valueAsDate = new Date();
      toast("Missed trade logged.");
    });
  }
}

function bindNotifications() {
  $("#enableNotificationsBtn").addEventListener("click", async () => {
    if (!("Notification" in window)) {
      toast("This browser does not support desktop notifications.");
      return;
    }
    const permission = await Notification.requestPermission();
    toast(permission === "granted" ? "Desktop alerts enabled." : "Desktop alerts were not enabled.");
  });

  $("#testNotificationBtn").addEventListener("click", () => {
    pushAlert("BlackLedger test alert", "Your local notification engine is online.", "System");
  });

  $("#checkNewsBtn").addEventListener("click", checkBigNews);

  $("#alertSettingsForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    state.alertSettings = {
      newsKeywords: data.newsKeywords || defaultState.alertSettings.newsKeywords,
      minAccountBuffer: number(data.minAccountBuffer),
      notifyAccountRisk: Boolean(data.notifyAccountRisk),
      notifyBigNews: Boolean(data.notifyBigNews),
    };
    saveState();
    renderAll();
    toast("Alert rules saved.");
  });
}

function bindDailyJournal() {
  $("#dailyDate").addEventListener("change", (event) => {
    state.selectedDailyDate = event.target.value || isoDate(new Date());
    saveState();
    renderDailyJournal();
  });

  $("#dailyJournalForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    commitState();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const existing = state.dailyEntries[state.selectedDailyDate] || {};
    state.dailyEntries[state.selectedDailyDate] = {
      ...existing,
      ...data,
      tags: splitTags(data.tags),
      wordGoal: number(data.wordGoal),
      images: [...(existing.images || []), ...(await readImageFiles($("#dailyImages").files))],
      updatedAt: new Date().toISOString(),
    };
    saveState();
    renderAll();
    toast("Daily journal page saved.");
  });
}

function bindAI() {
  $("#aiSettingsForm").addEventListener("submit", (event) => {
    event.preventDefault();
    commitState();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const apiKey = data.apiKey && !data.apiKey.includes("•") ? data.apiKey : state.aiSettings.apiKey;
    state.aiSettings = { apiKey, model: data.model || "gemini-2.5-flash" };
    saveState();
    renderAISettings();
    toast("AI settings saved locally.");
  });
  $("#aiTradeReviewBtn").addEventListener("click", () => runGeminiAnalysis("trading"));
  $("#aiDailyReviewBtn").addEventListener("click", () => runGeminiAnalysis("daily"));
}

function bindTemplates() {
  $("#templateForm").addEventListener("submit", (event) => {
    event.preventDefault();
    commitState();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    state.templates.reviewLenses = lines(data.reviewLenses);
    state.templates.dailyPrompts = lines(data.dailyPrompts);
    state.templates.modeFields = parseModeFieldOverrides(data.modeFields);
    saveState();
    renderAll();
    toast("Templates and properties updated.");
  });
}

function bindBlotterControls() {
  const search = $("#blotterSearch");
  const dir = $("#blotterDirection");
  const from = $("#blotterDateFrom");
  const to = $("#blotterDateTo");
  const clear = $("#blotterClearFilters");
  [search, dir, from, to].forEach((el) => {
    if (el) el.addEventListener("input", () => { blotterPage = 0; renderTrades(); });
  });
  if (clear) clear.addEventListener("click", () => {
    if (search) search.value = "";
    if (dir) dir.value = "";
    if (from) from.value = "";
    if (to) to.value = "";
    blotterPage = 0;
    renderTrades();
  });

  // Sortable headers
  document.addEventListener("click", (event) => {
    const th = event.target.closest("th[data-sort]");
    if (!th) return;
    const key = th.dataset.sort;
    if (blotterSort.key === key) {
      blotterSort.dir = blotterSort.dir === "asc" ? "desc" : "asc";
    } else {
      blotterSort.key = key;
      blotterSort.dir = "desc";
    }
    blotterPage = 0;
    renderTrades();
  });
}

function bindSettings() {
  const settingsForm = $("#settingsForm");
  const weightsForm = $("#processWeightsForm");
  if (settingsForm) {
    settingsForm.addEventListener("submit", (event) => {
      event.preventDefault();
      commitState();
      const data = Object.fromEntries(new FormData(event.currentTarget));
      state.settings = {
        ...state.settings,
        accountCurrency: data.accountCurrency,
        riskPerTrade: number(data.riskPerTrade),
        maxDailyLoss: number(data.maxDailyLoss),
        maxWeeklyLoss: number(data.maxWeeklyLoss),
        breakevenRange: number(data.breakevenRange),
        weekStartDay: number(data.weekStartDay),
        maxLosingStreak: number(data.maxLosingStreak),
      };
      saveState();
      renderAll();
      toast("Settings saved.");
    });
  }
  if (weightsForm) {
    weightsForm.addEventListener("submit", (event) => {
      event.preventDefault();
      commitState();
      const data = Object.fromEntries(new FormData(event.currentTarget));
      state.processWeights = {
        checklistWeight: number(data.checklistWeight),
        disciplineWeight: number(data.disciplineWeight),
        gradeA: number(data.gradeA),
        gradeB: number(data.gradeB),
        gradeC: number(data.gradeC),
        gradeD: number(data.gradeD),
        gradeF: number(data.gradeF),
      };
      saveState();
      renderAll();
      toast("Process weights saved. All trade scores recalculated on next capture.");
    });
  }
}

function bindKeyboardShortcuts() {
  const viewMap = { n: "capture", d: "dashboard", a: "analytics", r: "review", p: "playbooks", y: "psychology", j: "dailyJournal", v: "vault" };
  document.addEventListener("keydown", (event) => {
    if (event.target.tagName === "INPUT" || event.target.tagName === "TEXTAREA" || event.target.tagName === "SELECT") return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const view = viewMap[event.key.toLowerCase()];
    if (view) { showView(view); event.preventDefault(); }
  });
}

function bindUndo() {
  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      undoLastChange();
    }
  });
}

function bindTradeDialog() {
  $("#closeTradeDialog").addEventListener("click", () => $("#tradeDialog").close());
  $("#closeEditDialog").addEventListener("click", () => $("#editDialog").close());

  $("#deleteTradeBtn").addEventListener("click", () => {
    const id = $("#tradeDialog").dataset.tradeId;
    if (!id) return;
    if (!confirm("Permanently delete this trade?")) return;
    commitState();
    state.trades = state.trades.filter((t) => t.id !== id);
    saveState();
    renderAll();
    $("#tradeDialog").close();
    toast("Trade deleted.");
  });

  $("#editTradeBtn").addEventListener("click", () => {
    const id = $("#tradeDialog").dataset.tradeId;
    if (!id) return;
    const trade = state.trades.find((t) => t.id === id);
    if (!trade) return;
    openEditTrade(trade);
  });

  $("#editTradeForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const index = state.trades.findIndex((t) => t.id === data.id);
    if (index === -1) return;
    commitState();
    const existing = state.trades[index];
    const updated = normalizeTrade({ ...existing, ...data, marketMode: existing.marketMode }, existing.modeData || {});
    updated.id = existing.id;
    updated.createdAt = existing.createdAt;
    updated.images = existing.images || [];
    state.trades[index] = updated;
    saveState();
    renderAll();
    $("#editDialog").close();
    toast("Trade updated.");
  });
}

function openEditTrade(trade) {
  const form = $("#editTradeForm");
  const fields = ["id", "symbol", "direction", "date", "session", "entryPrice", "exitPrice", "stopPrice", "targetPrice", "quantity", "fees", "mae", "mfe", "emotion", "discipline", "checklistScore", "tags", "mistakeTags", "thesis", "executionNarrative", "managementNarrative", "lesson"];
  fields.forEach((key) => {
    const el = form.elements[key];
    if (!el) return;
    const val = Array.isArray(trade[key]) ? trade[key].join(", ") : trade[key] ?? "";
    el.value = val;
  });
  $("#editDialog").showModal();
}

function bindChartInteractions() {
  const canvas = $("#equityCanvas");
  const tooltip = $("#chartTooltip");
  canvas.addEventListener("mousemove", (event) => {
    const point = nearestChartPoint(event.offsetX, event.offsetY);
    if (!point) {
      tooltip.style.display = "none";
      return;
    }
    tooltip.style.display = "block";
    tooltip.style.left = `${event.clientX + 14}px`;
    tooltip.style.top = `${event.clientY + 14}px`;
    tooltip.innerHTML = `<strong>${escapeHtml(point.trade.symbol)}</strong><br>${currency(point.equity)} equity<br>${point.trade.realizedR.toFixed(2)}R on ${escapeHtml(point.trade.date)}`;
  });
  canvas.addEventListener("mouseleave", () => {
    tooltip.style.display = "none";
  });
  canvas.addEventListener("click", (event) => {
    const point = nearestChartPoint(event.offsetX, event.offsetY);
    if (point) openTradeDetail(point.trade.id);
  });
}

function renderAll() {
  renderModeDescriptor();
  renderModeFields();
  renderModeFilters();
  renderSetupSelect();
  renderKpis();
  renderTrades();
  renderRiskMonitor();
  renderAnalytics();
  renderAccounts();
  renderPlaybooks();
  renderIdeas();
  renderPsychology();
  renderAlerts();
  renderDailyJournal();
  renderAISettings();
  renderTemplates();
  renderStorage();
  renderMissedTrades();
  drawEquityCurve();
}

function renderModeDescriptor() {
  $("#modeDescriptor").textContent = marketModes[state.selectedMode].descriptor;
}

function renderModeFields() {
  $("#modeFieldsTitle").textContent = `${state.selectedMode} Context Matrix`;
  const fields = getModeFields(state.selectedMode);
  $("#modeFields").innerHTML = fields.map((field) => {
    const name = slug(field);
    return `<label>${field}<input name="${name}" data-field="${field}" placeholder="${field}" /></label>`;
  }).join("");
}

function renderModeFilters() {
  const modes = ["All", ...Object.keys(marketModes)];
  $("#modeFilters").innerHTML = modes.map((mode) => `<button class="${state.modeFilter === mode ? "active" : ""}" data-mode="${mode}">${mode}</button>`).join("") +
    (state.rFilter ? `<button class="active" data-clear-r="true">${escapeHtml(state.rFilter.label)} ×</button>` : "");
  $$("#modeFilters button").forEach((button) => {
    button.addEventListener("click", () => {
      if (button.dataset.clearR) {
        state.rFilter = null;
        saveState();
        renderAll();
        return;
      }
      state.modeFilter = button.dataset.mode;
      saveState();
      renderAll();
    });
  });
}

function renderSetupSelect() {
  const options = ['<option value="">No playbook</option>', ...state.playbooks.map((book) => `<option value="${book.id}">${escapeHtml(book.name)}</option>`)];
  $("#setupSelect").innerHTML = options.join("");
}

function renderKpis() {
  const trades = filteredTrades();
  const metrics = getMetrics(trades);
  const kpis = [
    ["Net P/L", currency(metrics.netPnl), "Realized after fees"],
    ["Expectancy", currency(metrics.expectancy), "Average outcome per trade"],
    ["Profit Factor", metrics.profitFactor.toFixed(2), "Gross wins / gross losses"],
    ["Max Drawdown", currency(metrics.maxDrawdown), "Peak-to-trough degradation"],
    ["Process Score", `${metrics.avgProcess.toFixed(0)}%`, "Playbook conformance proxy"],
  ];
  $("#kpiGrid").innerHTML = kpis.map(([label, value, sub]) => `
    <button class="kpi-card" data-kpi="${escapeHtml(label)}" title="Open analytics for ${escapeHtml(label)}">
      <span>${label}</span>
      <strong>${value}</strong>
      <span>${sub}</span>
    </button>
  `).join("");
  $$(".kpi-card").forEach((card) => {
    card.addEventListener("click", () => {
      showView("analytics");
      toast(`${card.dataset.kpi} opened in analytics context.`);
    });
  });
}

function getBlotterTrades() {
  let trades = filteredTrades();
  // Apply search filters
  const search = ($("#blotterSearch")?.value || "").toLowerCase().trim();
  const dir = $("#blotterDirection")?.value || "";
  const from = $("#blotterDateFrom")?.value || "";
  const to = $("#blotterDateTo")?.value || "";
  if (search) trades = trades.filter((t) => (t.symbol || "").toLowerCase().includes(search));
  if (dir) trades = trades.filter((t) => t.direction === dir);
  if (from) trades = trades.filter((t) => t.date >= from);
  if (to) trades = trades.filter((t) => t.date <= to);
  // Sort
  const { key, dir: sortDir } = blotterSort;
  trades = [...trades].sort((a, b) => {
    const av = a[key] ?? "";
    const bv = b[key] ?? "";
    const cmp = typeof av === "number" ? av - bv : String(av).localeCompare(String(bv));
    return sortDir === "asc" ? cmp : -cmp;
  });
  return trades;
}

function renderTrades() {
  const trades = getBlotterTrades();
  const total = trades.length;
  const maxPage = Math.max(0, Math.ceil(total / BLOTTER_PAGE_SIZE) - 1);
  blotterPage = clamp(blotterPage, 0, maxPage);
  const page = trades.slice(blotterPage * BLOTTER_PAGE_SIZE, (blotterPage + 1) * BLOTTER_PAGE_SIZE);

  // Update sort header classes
  $$("th[data-sort]").forEach((th) => {
    th.classList.toggle("asc", th.dataset.sort === blotterSort.key && blotterSort.dir === "asc");
    th.classList.toggle("desc", th.dataset.sort === blotterSort.key && blotterSort.dir === "desc");
  });

  $("#tradeRows").innerHTML = page.length ? page.map((trade) => {
    const playbook = state.playbooks.find((book) => book.id === trade.setupId);
    return `
      <tr data-trade-id="${trade.id}">
        <td>${escapeHtml(trade.date)}</td>
        <td><span class="mode-chip">${escapeHtml(trade.marketMode)}</span></td>
        <td>${escapeHtml(trade.symbol || "-")}</td>
        <td>${escapeHtml(trade.direction)}</td>
        <td>${escapeHtml(playbook?.name || "Unassigned")}</td>
        <td class="${trade.netPnl >= 0 ? "profit" : "loss"}">${currency(trade.netPnl)}</td>
        <td>${trade.realizedR.toFixed(2)}R</td>
        <td>${trade.processScore}%</td>
        <td><div class="row-actions">
          <button class="row-btn" data-open="${trade.id}" title="View">↗</button>
          <button class="row-btn del" data-delete="${trade.id}" title="Delete">✕</button>
        </div></td>
      </tr>
    `;
  }).join("") : `<tr><td colspan="9"><div class="empty-state">No trades match the current filter. Load sample data or capture your first execution.</div></td></tr>`;

  $$("#tradeRows tr[data-trade-id]").forEach((row) => {
    row.addEventListener("dblclick", () => openTradeDetail(row.dataset.tradeId));
  });
  $$("#tradeRows .row-btn[data-open]").forEach((btn) => {
    btn.addEventListener("click", (e) => { e.stopPropagation(); openTradeDetail(btn.dataset.open); });
  });
  $$("#tradeRows .row-btn[data-delete]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!confirm("Delete this trade?")) return;
      commitState();
      state.trades = state.trades.filter((t) => t.id !== btn.dataset.delete);
      saveState();
      renderAll();
      toast("Trade deleted.");
    });
  });

  // Pagination
  const countEl = $("#blotterCount");
  const pagesEl = $("#blotterPages");
  if (countEl) countEl.textContent = `${total} trade${total !== 1 ? "s" : ""}`;
  if (pagesEl) {
    const totalPages = Math.ceil(total / BLOTTER_PAGE_SIZE);
    if (totalPages <= 1) { pagesEl.innerHTML = ""; return; }
    pagesEl.innerHTML = `
      <button class="page-btn" id="pgPrev" ${blotterPage === 0 ? "disabled" : ""}>‹ Prev</button>
      <span style="padding:0 8px;font-size:12px;color:var(--muted)">${blotterPage + 1} / ${totalPages}</span>
      <button class="page-btn" id="pgNext" ${blotterPage >= totalPages - 1 ? "disabled" : ""}>Next ›</button>
    `;
    $("#pgPrev")?.addEventListener("click", () => { blotterPage--; renderTrades(); });
    $("#pgNext")?.addEventListener("click", () => { blotterPage++; renderTrades(); });
  }
}

function renderRiskMonitor() {
  const today = isoDate(new Date());
  const weekStart = startOfWeek(new Date());
  const dailyPnl = state.trades.filter((trade) => trade.date === today).reduce((sum, trade) => sum + trade.netPnl, 0);
  const weeklyPnl = state.trades.filter((trade) => new Date(`${trade.date}T00:00:00`) >= weekStart).reduce((sum, trade) => sum + trade.netPnl, 0);
  const losingStreak = getLosingStreak(state.trades);
  const maxStreak = state.settings.maxLosingStreak || 3;
  const rows = [
    ["Daily Loss Buffer", currency(state.settings.maxDailyLoss + dailyPnl), dailyPnl < -state.settings.maxDailyLoss ? "Kill switch breached" : "Within risk envelope"],
    ["Weekly Loss Buffer", currency(state.settings.maxWeeklyLoss + weeklyPnl), weeklyPnl < -state.settings.maxWeeklyLoss ? "De-risk immediately" : "Operating normally"],
    ["Drawdown Cluster", `${losingStreak} losses`, losingStreak >= maxStreak ? `Loss sequence active — review kill switch` : "No major cluster"],
    ["Mode Focus", state.selectedMode, marketModes[state.selectedMode].descriptor],
  ];
  $("#riskMonitor").innerHTML = rows.map(([label, value, sub]) => `
    <div class="risk-row"><div><strong>${label}</strong><br><span>${sub}</span></div><strong>${value}</strong></div>
  `).join("");
}

function renderAnalytics() {
  const trades = filteredTrades();
  const metrics = getMetrics(trades);
  $("#expectancyPanel").innerHTML = [
    ["Win Rate", `${metrics.winRate.toFixed(1)}%`],
    ["Average Win", currency(metrics.avgWin)],
    ["Average Loss", currency(metrics.avgLoss)],
    ["Payoff Ratio", metrics.payoffRatio.toFixed(2)],
    ["Average R", `${metrics.avgR.toFixed(2)}R`],
  ].map(metricRow).join("");

  const buckets = [
    ["<-2R", -999999, -2, trades.filter((t) => t.realizedR < -2).length],
    ["-2:-1R", -2, -1, trades.filter((t) => t.realizedR >= -2 && t.realizedR < -1).length],
    ["-1:0R", -1, 0, trades.filter((t) => t.realizedR >= -1 && t.realizedR < 0).length],
    ["0:1R", 0, 1, trades.filter((t) => t.realizedR >= 0 && t.realizedR < 1).length],
    ["1:2R", 1, 2, trades.filter((t) => t.realizedR >= 1 && t.realizedR < 2).length],
    [">2R", 2, 999999, trades.filter((t) => t.realizedR >= 2).length],
  ];
  const maxBucket = Math.max(1, ...buckets.map((bucket) => bucket[3]));
  $("#rDistribution").innerHTML = buckets.map(([label, min, max, count]) => `
    <button class="bar-row" data-label="${label}" data-min="${min}" data-max="${max}" title="Filter blotter to ${label}">
      <span>${label}</span><div class="bar-track"><div class="bar-fill" style="width:${(count / maxBucket) * 100}%"></div></div><strong>${count}</strong>
    </button>
  `).join("");
  $$("#rDistribution .bar-row").forEach((row) => {
    row.addEventListener("click", () => {
      state.rFilter = { label: row.dataset.label, min: Number(row.dataset.min), max: Number(row.dataset.max) };
      saveState();
      renderAll();
      showView("dashboard");
      toast(`Blotter filtered to ${row.dataset.label}.`);
    });
  });

  const modeCards = groupBy(trades, "marketMode").map(([name, list]) => attributionCard(name, list));
  const setupCards = topTags(trades.flatMap((trade) => trade.tags)).slice(0, 3).map(([tag, count]) => `
    <div class="metric-card"><strong>${escapeHtml(tag)}</strong><p>${count} tagged executions. Review for setup correlation and EV drift.</p></div>
  `);
  $("#attributionPanel").innerHTML = [...modeCards, ...setupCards].join("") || `<div class="empty-state">No attribution data yet.</div>`;
}

function renderAccounts() {
  $("#accountList").innerHTML = state.accounts.length ? state.accounts.map((account) => {
    const dailyBuffer = account.dailyLossLimit ? account.equity - (account.balance - account.dailyLossLimit) : 0;
    const drawdownBuffer = account.maxDrawdownLimit ? account.equity - (account.balance - account.maxDrawdownLimit) : 0;
    const targetProgress = account.profitTarget ? ((account.equity - account.balance) / account.profitTarget) * 100 : 0;
    return `
      <article class="playbook-card">
        <strong>${escapeHtml(account.name)}</strong>
        <p>${escapeHtml(account.platform)} | ${escapeHtml(account.phase || "Unspecified")} | updated ${new Date(account.updatedAt).toLocaleString()}</p>
        <div class="detail-list">
          <div><span>Balance</span><strong>${currency(account.balance)}</strong></div>
          <div><span>Equity</span><strong>${currency(account.equity)}</strong></div>
          <div><span>Daily Loss Buffer</span><strong>${currency(dailyBuffer)}</strong></div>
          <div><span>Drawdown Buffer</span><strong>${currency(drawdownBuffer)}</strong></div>
          <div><span>Target Progress</span><strong>${targetProgress.toFixed(1)}%</strong></div>
        </div>
        <p>${escapeHtml(account.notes || "No connection notes recorded.")}</p>
      </article>
    `;
  }).join("") : `<div class="empty-state">Add an MT5, prop, or manual account to monitor account-specific statistics.</div>`;
}

function renderIdeas() {
  $("#ideaList").innerHTML = state.ideas.length ? state.ideas.map((idea) => `
    <article class="playbook-card">
      <strong>${escapeHtml(idea.title)}</strong>
      <p>${escapeHtml(idea.symbol || "No symbol")} | ${new Date(idea.createdAt).toLocaleString()}</p>
      <p>${escapeHtml(idea.body)}</p>
      ${renderImages(idea.images)}
    </article>
  `).join("") : `<div class="empty-state">Capture chart-side thoughts here with screenshots and clean context.</div>`;
}

function renderAlerts() {
  const form = $("#alertSettingsForm");
  form.elements.newsKeywords.value = state.alertSettings.newsKeywords;
  form.elements.minAccountBuffer.value = state.alertSettings.minAccountBuffer;
  form.elements.notifyAccountRisk.checked = state.alertSettings.notifyAccountRisk;
  form.elements.notifyBigNews.checked = state.alertSettings.notifyBigNews;
  $("#alertTape").innerHTML = state.alerts.length ? state.alerts.slice(0, 20).map((alert) => `
    <article class="playbook-card">
      <strong>${escapeHtml(alert.title)}</strong>
      <p>${escapeHtml(alert.source)} | ${new Date(alert.createdAt).toLocaleString()}</p>
      <p>${escapeHtml(alert.body)}</p>
    </article>
  `).join("") : `<div class="empty-state">No alerts yet. Enable desktop alerts, then test or check big news.</div>`;
}

function renderDailyJournal() {
  const date = state.selectedDailyDate || isoDate(new Date());
  const form = $("#dailyJournalForm");
  const entry = state.dailyEntries[date] || {};
  $("#dailyDate").value = date;
  $("#dailyEntryTitle").textContent = new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  form.elements.mood.value = entry.mood || "Clear";
  form.elements.energy.value = entry.energy || "Stable";
  form.elements.tags.value = Array.isArray(entry.tags) ? entry.tags.join(", ") : "";
  form.elements.wordGoal.value = entry.wordGoal || 300;
  form.elements.intention.value = entry.intention || "";
  form.elements.body.value = entry.body || "";
  form.elements.reflection.value = entry.reflection || "";
  form.elements.gratitude.value = entry.gratitude || "";
  renderCalendar(date);
  renderDailyStats();
  renderDailyReview();
}

function renderCalendar(selectedDate) {
  const current = new Date(`${selectedDate}T00:00:00`);
  const year = current.getFullYear();
  const month = current.getMonth();
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  const blanks = first.getDay();
  const cells = [];
  for (let i = 0; i < blanks; i += 1) cells.push(`<span></span>`);
  for (let day = 1; day <= last.getDate(); day += 1) {
    const date = isoDate(new Date(year, month, day));
    const entry = state.dailyEntries[date];
    const words = wordCount([entry?.intention, entry?.body, entry?.reflection, entry?.gratitude].join(" "));
    cells.push(`<button class="${date === selectedDate ? "active" : ""} ${entry ? "has-entry" : ""}" data-date="${date}"><strong>${day}</strong><small>${words || ""}</small></button>`);
  }
  $("#journalCalendar").innerHTML = `<div class="calendar-title">${current.toLocaleString(undefined, { month: "long", year: "numeric" })}</div><div class="calendar-weekdays"><span>S</span><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span></div><div class="calendar-cells">${cells.join("")}</div>`;
  $$("#journalCalendar button[data-date]").forEach((button) => {
    button.addEventListener("click", () => {
      state.selectedDailyDate = button.dataset.date;
      saveState();
      renderDailyJournal();
    });
  });
}

function renderDailyStats() {
  const entries = Object.values(state.dailyEntries);
  const totalWords = entries.reduce((sum, entry) => sum + wordCount([entry.intention, entry.body, entry.reflection, entry.gratitude].join(" ")), 0);
  const moodCounts = topTags(entries.map((entry) => entry.mood));
  $("#journalStats").innerHTML = [
    ["Journal Days", entries.length],
    ["Total Words", totalWords],
    ["Dominant Mood", moodCounts[0]?.[0] || "-"],
    ["Prompt Lenses", state.templates.dailyPrompts.length],
  ].map(metricRow).join("");
}

function renderDailyReview() {
  const entries = Object.entries(state.dailyEntries).sort(([a], [b]) => b.localeCompare(a)).slice(0, 7);
  if (!entries.length) {
    $("#dailyReviewOutput").innerHTML = `<div class="empty-state">Write daily entries to generate weekly and monthly life patterns.</div>`;
    return;
  }
  const totalWords = entries.reduce((sum, [, entry]) => sum + wordCount([entry.intention, entry.body, entry.reflection, entry.gratitude].join(" ")), 0);
  const tags = topTags(entries.flatMap(([, entry]) => entry.tags || [])).slice(0, 5);
  $("#dailyReviewOutput").innerHTML = `
    <article class="review-card"><div><strong>Last 7 Entries</strong><p>${entries.length} days captured with ${totalWords} words. Main tags: ${tags.map(([tag]) => escapeHtml(tag)).join(", ") || "none yet"}.</p></div></article>
    <article class="review-card"><div><strong>Reflection Prompts</strong><p>${state.templates.dailyPrompts.map(escapeHtml).join(" ")}</p></div></article>
    <article class="review-card"><div><strong>Pattern Read</strong><p>${dailyPatternRead(entries.map(([, entry]) => entry))}</p></div></article>
  `;
}

function renderAISettings() {
  const form = $("#aiSettingsForm");
  form.elements.apiKey.value = state.aiSettings.apiKey ? "••••••••••••••••" : "";
  form.elements.model.value = state.aiSettings.model || "gemini-2.5-flash";
}

function renderTemplates() {
  const form = $("#templateForm");
  form.elements.reviewLenses.value = state.templates.reviewLenses.join("\n");
  form.elements.dailyPrompts.value = state.templates.dailyPrompts.join("\n");
  form.elements.modeFields.value = Object.entries(state.templates.modeFields || {}).map(([mode, fields]) => `${mode}: ${fields.join(", ")}`).join("\n");
}

function renderPlaybooks() {
  $("#playbookList").innerHTML = state.playbooks.length ? state.playbooks.map((book) => {
    const trades = state.trades.filter((trade) => trade.setupId === book.id);
    const metrics = getMetrics(trades);
    return `
      <article class="playbook-card">
        <strong>${escapeHtml(book.name)}</strong>
        <p>${escapeHtml(book.setupClass || "Unclassified")} | ${trades.length} trades | ${metrics.avgR.toFixed(2)}R average | ${metrics.winRate.toFixed(0)}% win rate</p>
        <p>${escapeHtml(book.thesis || "No thesis recorded.")}</p>
      </article>
    `;
  }).join("") : `<div class="empty-state">Create a playbook to measure conformance and setup-level expectancy.</div>`;
}

function renderPsychology() {
  const trades = filteredTrades();
  const mistakes = topTags(trades.flatMap((trade) => trade.mistakeTags));
  const tilt = calculateTilt(trades);
  $("#tiltPanel").innerHTML = `<div><strong>${tilt}</strong><span>Tilt Index / 100</span></div>`;
  $("#mistakePanel").innerHTML = mistakes.length ? mistakes.map(([tag, count]) => `<span class="tag">${escapeHtml(tag)} · ${count}</span>`).join("") : `<div class="empty-state">No bias flags recorded.</div>`;

  const byDiscipline = groupBy(trades, "discipline").sort(([a], [b]) => a.localeCompare(b));
  $("#disciplinePanel").innerHTML = byDiscipline.length ? byDiscipline.map(([grade, list]) => {
    const metrics = getMetrics(list);
    return metricRow([`Grade ${grade}`, `${list.length} trades | ${currency(metrics.netPnl)} | ${metrics.avgR.toFixed(2)}R avg`]);
  }).join("") : `<div class="empty-state">Log discipline grades to reveal behavioral edge leakage.</div>`;
}

function renderStorage() {
  const bytes = new Blob([JSON.stringify(state)]).size;
  $("#storagePanel").innerHTML = [
    ["Trades", state.trades.length],
    ["Playbooks", state.playbooks.length],
    ["Accounts", state.accounts.length],
    ["Ideas", state.ideas.length],
    ["Daily Pages", Object.keys(state.dailyEntries).length],
    ["Alerts", state.alerts.length],
    ["Reviews", state.reviews.length],
    ["Local Payload", `${(bytes / 1024).toFixed(1)} KB`],
  ].map(metricRow).join("");
}

function generateReview(period = "week", anchorDate = isoDate(new Date())) {
  const trades = tradesForPeriod(period, anchorDate);
  const metrics = getMetrics(trades);
  const mistakes = topTags(trades.flatMap((trade) => trade.mistakeTags)).slice(0, 3);
  const best = [...trades].sort((a, b) => b.realizedR - a.realizedR)[0];
  const worst = [...trades].sort((a, b) => a.realizedR - b.realizedR)[0];
  const byMode = groupBy(trades, "marketMode").map(([mode, list]) => ({ mode, metrics: getMetrics(list), count: list.length }));
  const bySetup = groupBy(trades, "setupId").map(([setupId, list]) => ({
    setup: state.playbooks.find((book) => book.id === setupId)?.name || "Unassigned",
    metrics: getMetrics(list),
    count: list.length,
  }));
  const tradeAudits = trades.map((trade) => buildTradeAudit(trade));
  const actionItems = [];
  if (metrics.avgProcess < 70) actionItems.push("Reduce size until process fidelity returns above 70%.");
  if (metrics.profitFactor < 1) actionItems.push("Audit losing setups for negative expectancy and remove low-quality triggers.");
  if (calculateTilt(trades) > 55) actionItems.push("Activate a kill switch after two rule breaks or one revenge-trade impulse.");
  if (!actionItems.length) actionItems.push("Maintain current risk envelope and continue collecting sample size.");

  return {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    period,
    anchorDate,
    mode: state.modeFilter,
    metrics,
    mistakes,
    best,
    worst,
    byMode,
    bySetup,
    tradeAudits,
    actionItems,
  };
}

function renderReview(review = state.reviews[0]) {
  if (!review) {
    $("#reviewOutput").innerHTML = `<div class="empty-state">Generate a review after logging trades or loading sample data.</div>`;
    return;
  }
  $("#reviewOutput").innerHTML = `
    <article class="review-card"><div><strong>Executive Read</strong><p>${escapeHtml(review.period || "session").toUpperCase()} review around ${escapeHtml(review.anchorDate || "")}: ${review.metrics.count} trades, ${currency(review.metrics.netPnl)} net, ${review.metrics.avgR.toFixed(2)}R average, ${review.metrics.avgProcess.toFixed(0)}% process fidelity, ${review.metrics.winRate.toFixed(1)}% win rate.</p></div></article>
    <article class="review-card"><div><strong>Edge Diagnosis</strong><p>${edgeDiagnosis(review.metrics)}</p></div></article>
    <article class="review-card"><div><strong>Best Execution</strong><p>${review.best ? `${escapeHtml(review.best.symbol)} at ${review.best.realizedR.toFixed(2)}R. Lesson: ${escapeHtml(review.best.lesson || "No lesson recorded.")}` : "No winner available."}</p></div></article>
    <article class="review-card"><div><strong>Worst Execution</strong><p>${review.worst ? `${escapeHtml(review.worst.symbol)} at ${review.worst.realizedR.toFixed(2)}R. Mistakes: ${escapeHtml(review.worst.mistakeTags.join(", ") || "None tagged.")}` : "No loser available."}</p></div></article>
    <article class="review-card"><div><strong>Mode Attribution</strong><p>${(review.byMode || []).map((row) => `${escapeHtml(row.mode)}: ${row.count} trades, ${currency(row.metrics.netPnl)}, ${row.metrics.avgR.toFixed(2)}R avg`).join(" | ") || "No mode sample."}</p></div></article>
    <article class="review-card"><div><strong>Setup Attribution</strong><p>${(review.bySetup || []).map((row) => `${escapeHtml(row.setup)}: ${row.count} trades, ${currency(row.metrics.netPnl)}, ${row.metrics.avgProcess.toFixed(0)}% process`).join(" | ") || "No setup sample."}</p></div></article>
    <article class="review-card"><div><strong>Bias Flags</strong><p>${review.mistakes.length ? review.mistakes.map(([tag, count]) => `${escapeHtml(tag)} (${count})`).join(", ") : "No dominant behavioral leak detected."}</p></div></article>
    <article class="review-card"><div><strong>Per-Trade Audit</strong><p>${(review.tradeAudits || []).map((audit) => `${escapeHtml(audit.symbol)}: ${escapeHtml(audit.read)}`).join(" ") || "No trade audits available."}</p></div></article>
    <article class="review-card"><div><strong>Next-Session Protocol</strong><p>${review.actionItems.map(escapeHtml).join(" ")}</p></div></article>
  `;
}

function openTradeDetail(tradeId) {
  const trade = state.trades.find((item) => item.id === tradeId);
  if (!trade) return;
  const playbook = state.playbooks.find((book) => book.id === trade.setupId);
  $("#tradeDialog").dataset.tradeId = tradeId;
  $("#tradeDialogTitle").textContent = `${trade.symbol || "Trade"} | ${trade.marketMode} | ${trade.realizedR.toFixed(2)}R`;
  $("#tradeDialogBody").innerHTML = `
    <section class="detail-section">
      <h2>Execution</h2>
      <div class="detail-list">
        <div><span>Date</span><strong>${escapeHtml(trade.date)}</strong></div>
        <div><span>Direction</span><strong>${escapeHtml(trade.direction)}</strong></div>
        <div><span>Entry</span><strong>${trade.entryPrice}</strong></div>
        <div><span>Exit</span><strong>${trade.exitPrice}</strong></div>
        <div><span>Stop</span><strong>${trade.stopPrice}</strong></div>
        <div><span>Quantity</span><strong>${trade.quantity}</strong></div>
      </div>
    </section>
    <section class="detail-section">
      <h2>Statistics</h2>
      <div class="detail-list">
        <div><span>Net P/L</span><strong>${currency(trade.netPnl)}</strong></div>
        <div><span>Planned Risk</span><strong>${currency(trade.plannedRisk)}</strong></div>
        <div><span>R-Multiple</span><strong>${trade.realizedR.toFixed(2)}R</strong></div>
        <div><span>MAE</span><strong>${currency(trade.mae)}</strong></div>
        <div><span>MFE</span><strong>${currency(trade.mfe)}</strong></div>
        <div><span>Process Fidelity</span><strong>${trade.processScore}%</strong></div>
      </div>
    </section>
    <section class="detail-section">
      <h2>Context Matrix</h2>
      <div class="detail-list">
        ${Object.entries(trade.modeData || {}).map(([key, value]) => `<div><span>${escapeHtml(key)}</span><strong>${escapeHtml(value || "-")}</strong></div>`).join("") || "<p>No mode-specific fields recorded.</p>"}
      </div>
    </section>
    <section class="detail-section">
      <h2>Psychology</h2>
      <div class="detail-list">
        <div><span>Emotion</span><strong>${escapeHtml(trade.emotion)}</strong></div>
        <div><span>Discipline</span><strong>${escapeHtml(trade.discipline)}</strong></div>
        <div><span>Playbook</span><strong>${escapeHtml(playbook?.name || "Unassigned")}</strong></div>
        <div><span>Tags</span><strong>${escapeHtml(trade.tags.join(", ") || "-")}</strong></div>
        <div><span>Mistakes</span><strong>${escapeHtml(trade.mistakeTags.join(", ") || "-")}</strong></div>
      </div>
    </section>
    <section class="detail-section full"><h2>Thesis</h2><p>${escapeHtml(trade.thesis || "No thesis recorded.")}</p></section>
    <section class="detail-section full"><h2>Execution Narrative</h2><p>${escapeHtml(trade.executionNarrative || "No execution narrative recorded.")}</p></section>
    <section class="detail-section full"><h2>Management Narrative</h2><p>${escapeHtml(trade.managementNarrative || "No management narrative recorded.")}</p></section>
    <section class="detail-section full"><h2>Lesson</h2><p>${escapeHtml(trade.lesson || "No lesson recorded.")}</p>${renderImages(trade.images)}</section>
  `;
  $("#tradeDialog").showModal();
}

function renderImages(images = []) {
  return images.length ? `<div class="image-grid">${images.map((image) => `<img src="${image.dataUrl}" alt="${escapeHtml(image.name)}" title="${escapeHtml(image.name)}" />`).join("")}</div>` : "";
}

function drawEquityCurve() {
  const canvas = $("#equityCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const rect = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.max(600, Math.floor(rect.width * ratio));
  canvas.height = 280 * ratio;
  ctx.scale(ratio, ratio);
  const width = canvas.width / ratio;
  const height = 280;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#070707";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#1f1f1f";
  ctx.lineWidth = 1;
  for (let x = 0; x < width; x += 48) line(ctx, x, 0, x, height);
  for (let y = 0; y < height; y += 40) line(ctx, 0, y, width, y);

  const trades = [...filteredTrades()].reverse();
  chartPoints = [];
  if (!trades.length) {
    ctx.fillStyle = "#a3a3a3";
    ctx.font = "14px system-ui";
    ctx.fillText("No equity curve yet. Load sample data or log a trade.", 24, 44);
    return;
  }

  const equitySeries = trades.reduce((acc, trade) => {
    acc.total += trade.netPnl;
    acc.values.push({ equity: acc.total, trade });
    return acc;
  }, { total: 0, values: [{ equity: 0, trade: trades[0] }] }).values;
  const points = equitySeries.map((point) => point.equity);
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = Math.max(1, max - min);
  const pad = 26;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  equitySeries.forEach((point, index) => {
    const value = point.equity;
    const x = pad + (index / Math.max(1, points.length - 1)) * (width - pad * 2);
    const y = height - pad - ((value - min) / range) * (height - pad * 2);
    chartPoints.push({ x, y, equity: value, trade: point.trade });
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  chartPoints.forEach((point) => {
    ctx.beginPath();
    ctx.arc(point.x, point.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  });
  ctx.fillStyle = "#f5f5f5";
  ctx.fillText(`${currency(points.at(-1))} net`, pad, pad);
}

function loadSampleData() {
  commitState();
  const samplePlaybook = {
    id: crypto.randomUUID(),
    name: "Opening Drive Liquidity Reclaim",
    setupClass: "Momentum Continuation",
    marketModes: "Futures, Stocks",
    thesis: "Price sweeps premarket liquidity, reclaims VWAP, and expands with aligned market internals.",
    entryRules: "Enter after reclaim confirmation with stop beyond failed auction.",
    invalidationRules: "No acceptance above VWAP or immediate loss of bid.",
    managementRules: "Scale at 1R, trail below structure, avoid moving stop wider.",
    killSwitch: "No trade during high-impact news or after two process violations.",
    createdAt: new Date().toISOString(),
  };
  state.playbooks = [samplePlaybook, ...state.playbooks];
  const samples = [
    ["Futures", "NQ", "Long", 18020, 18072, 18000, 2, 8, "A", 95, ["liquidity sweep", "vwap reclaim"], []],
    ["Futures", "ES", "Short", 5320, 5306, 5328, 3, 6, "B", 84, ["failed auction"], ["early exit"]],
    ["Stocks", "AAPL", "Long", 192.4, 195.1, 191.6, 50, 2, "A", 90, ["relative volume", "gap continuation"], []],
    ["Options", "SPY 540C", "Long", 2.1, 1.62, 1.82, 5, 3, "C", 58, ["iv expansion"], ["FOMO", "late entry"]],
    ["Crypto", "BTCUSDT", "Short", 68400, 67620, 68840, 0.05, 1, "B", 78, ["liquidation cluster"], []],
    ["Forex", "EURUSD", "Long", 1.082, 1.085, 1.0808, 100000, 7, "B", 82, ["london sweep"], []],
  ];
  state.trades = samples.map((row, index) => normalizeTrade({
    marketMode: row[0],
    symbol: row[1],
    direction: row[2],
    date: isoDate(new Date(Date.now() - index * 86400000)),
    session: index % 2 ? "NY AM" : "London",
    account: "Sample",
    entryPrice: row[3],
    exitPrice: row[4],
    stopPrice: row[5],
    targetPrice: "",
    quantity: row[6],
    fees: row[7],
    mae: Math.abs(row[3] - row[5]) * row[6] * 0.55,
    mfe: Math.abs(row[4] - row[3]) * row[6] * 1.2,
    setupId: samplePlaybook.id,
    tags: row[10].join(", "),
    mistakeTags: row[11].join(", "),
    emotion: row[11].length ? "FOMO" : "Confident",
    discipline: row[8],
    checklistScore: row[9],
    thesis: "Sample thesis generated for demonstration.",
    executionNarrative: "Execution reviewed against context, liquidity, and risk envelope.",
    managementNarrative: "Management assessed for exit efficiency and stop discipline.",
    lesson: row[11].length ? "Slow down when confirmation arrives late." : "Keep sizing consistent when structure is clean.",
  }, {}), ...state.trades);
  const today = isoDate(new Date());
  state.dailyEntries[today] = {
    mood: "Focused",
    energy: "Stable",
    tags: ["discipline", "clarity", "review"],
    wordGoal: 300,
    intention: "Trade less, observe more, and let the best setup come to me.",
    body: "Noticed that my best decisions came after slowing down and writing the thesis before acting.",
    reflection: "The day rewarded patience. I need to protect that state when volatility expands.",
    gratitude: "Clear charts, controlled risk, and one useful lesson.",
    images: [],
    updatedAt: new Date().toISOString(),
  };
  saveState();
  renderAll();
  toast("Sample journal loaded.");
}

function exportCsv() {
  const headers = ["date", "marketMode", "symbol", "direction", "entryPrice", "exitPrice", "stopPrice", "quantity", "fees", "netPnl", "realizedR", "processScore", "tags", "mistakeTags", "lesson"];
  const rows = state.trades.map((trade) => headers.map((key) => {
    const value = Array.isArray(trade[key]) ? trade[key].join("|") : trade[key] ?? "";
    return `"${String(value).replaceAll('"', '""')}"`;
  }).join(","));
  download("blackledger-trades.csv", [headers.join(","), ...rows].join("\n"), "text/csv");
}

async function importJson(event) {
  const file = event.target.files[0];
  if (!file) return;
  const imported = JSON.parse(await file.text());
  commitState();
  state = { ...defaultState, ...imported, settings: { ...defaultState.settings, ...imported.settings } };
  saveState();
  renderAll();
  toast("JSON backup restored.");
  event.target.value = "";
}

async function importCsv(event) {
  const file = event.target.files[0];
  if (!file) return;
  const text = await file.text();
  commitState();
  const [headerLine, ...lines] = text.trim().split(/\r?\n/);
  const headers = parseCsvLine(headerLine);
  const importedTrades = lines.map((line) => {
    const values = parseCsvLine(line);
    const row = Object.fromEntries(headers.map((header, index) => [header, values[index] || ""]));
    return normalizeTrade({
      marketMode: row.marketMode || state.selectedMode,
      symbol: row.symbol,
      direction: row.direction || "Long",
      date: row.date || isoDate(new Date()),
      session: row.session || "",
      account: row.account || "CSV",
      entryPrice: row.entryPrice || 0,
      exitPrice: row.exitPrice || 0,
      stopPrice: row.stopPrice || 0,
      targetPrice: row.targetPrice || "",
      quantity: row.quantity || 1,
      fees: row.fees || 0,
      mae: row.mae || 0,
      mfe: row.mfe || 0,
      setupId: "",
      tags: row.tags || "",
      mistakeTags: row.mistakeTags || "",
      emotion: row.emotion || "Neutral",
      discipline: row.discipline || "B",
      checklistScore: row.checklistScore || 75,
      thesis: row.thesis || "",
      executionNarrative: row.executionNarrative || "",
      managementNarrative: row.managementNarrative || "",
      lesson: row.lesson || "",
    }, {});
  });
  state.trades = [...importedTrades, ...state.trades];
  saveState();
  renderAll();
  toast(`${importedTrades.length} CSV trades imported.`);
  event.target.value = "";
}

async function importAccountCsv(event) {
  const file = event.target.files[0];
  if (!file) return;
  const text = await file.text();
  commitState();
  const [headerLine, ...lines] = text.trim().split(/\r?\n/);
  const headers = parseCsvLine(headerLine).map((header) => header.trim().toLowerCase());
  const rows = lines.map((line) => Object.fromEntries(parseCsvLine(line).map((value, index) => [headers[index], value])));
  const netPnl = rows.reduce((sum, row) => sum + number(row.profit || row.pnl || row["net profit"] || row.result), 0);
  const deposits = rows.reduce((sum, row) => sum + number(row.deposit || row.credit), 0);
  const withdrawals = rows.reduce((sum, row) => sum + Math.abs(number(row.withdrawal || row.debit)), 0);
  const account = {
    id: crypto.randomUUID(),
    name: file.name.replace(/\.[^.]+$/, ""),
    platform: "MT5 / Prop CSV",
    phase: "Imported",
    balance: deposits - withdrawals + netPnl,
    equity: deposits - withdrawals + netPnl,
    dailyLossLimit: state.settings.maxDailyLoss,
    maxDrawdownLimit: state.settings.maxWeeklyLoss,
    profitTarget: 0,
    notes: `${rows.length} account rows imported. This adapter reads common columns such as profit, pnl, net profit, deposit, credit, withdrawal, and debit.`,
    updatedAt: new Date().toISOString(),
  };
  state.accounts.unshift(account);
  saveState();
  renderAll();
  evaluateAccountAlerts();
  toast("Account CSV imported into the account console.");
  event.target.value = "";
}

async function checkBigNews() {
  if (!state.alertSettings.notifyBigNews) {
    toast("Big news alerts are disabled in alert rules.");
    return;
  }
  const query = encodeURIComponent(state.alertSettings.newsKeywords);
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${query}&mode=ArtList&format=json&maxrecords=5&sort=HybridRel`;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error("News request failed");
    const payload = await response.json();
    const article = payload.articles?.[0];
    if (!article) {
      toast("No major matching news found right now.");
      return;
    }
    pushAlert("Market news watch", article.title || "High-impact market headline detected.", article.domain || "GDELT");
  } catch {
    pushAlert("News check unavailable", "The free news endpoint could not be reached from this browser. Try again later or use your economic calendar beside the journal.", "System");
  }
}

function evaluateAccountAlerts() {
  if (!state.alertSettings.notifyAccountRisk) return;
  state.accounts.forEach((account) => {
    const dailyBuffer = account.dailyLossLimit ? account.equity - (account.balance - account.dailyLossLimit) : Infinity;
    const drawdownBuffer = account.maxDrawdownLimit ? account.equity - (account.balance - account.maxDrawdownLimit) : Infinity;
    const minBuffer = state.alertSettings.minAccountBuffer;
    if (dailyBuffer <= minBuffer) {
      pushAlert(`${account.name}: daily buffer compression`, `Daily loss buffer is ${currency(dailyBuffer)}. Reduce size or stop trading this account.`, account.platform);
    }
    if (drawdownBuffer <= minBuffer) {
      pushAlert(`${account.name}: drawdown buffer compression`, `Max drawdown buffer is ${currency(drawdownBuffer)}. Rule breach risk is elevated.`, account.platform);
    }
  });
}

function pushAlert(title, body, source) {
  commitState();
  const alert = { id: crypto.randomUUID(), title, body, source, createdAt: new Date().toISOString() };
  state.alerts.unshift(alert);
  state.alerts = state.alerts.slice(0, 50);
  saveState();
  renderAlerts();
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification(title, { body });
  }
  toast(title);
}

async function runGeminiAnalysis(kind) {
  if (!state.aiSettings.apiKey) {
    $("#aiOutput").innerHTML = `<div class="empty-state">Paste and save your Gemini API key first. I did not hardcode the key into the app because static browser files expose source code.</div>`;
    return;
  }
  $("#aiOutput").innerHTML = `<div class="empty-state">Analyzing ${kind === "trading" ? "trading journal" : "daily journal"} with Gemini...</div>`;
  const payloadText = kind === "trading" ? buildTradingAIPrompt() : buildDailyAIPrompt();
  try {
    const model = encodeURIComponent(state.aiSettings.model || "gemini-2.5-flash");
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(state.aiSettings.apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: payloadText }] }],
        generationConfig: { temperature: 0.35 },
      }),
    });
    const json = await response.json();
    if (!response.ok) throw new Error(json.error?.message || "Gemini request failed");
    const text = json.candidates?.[0]?.content?.parts?.map((part) => part.text).join("\n") || "No AI response returned.";
    $("#aiOutput").innerHTML = aiTextToCards(text);
  } catch (error) {
    $("#aiOutput").innerHTML = `<article class="review-card"><div><strong>AI Error</strong><p>${escapeHtml(error.message)}. Check key validity, model name, quota, and browser network access.</p></div></article>`;
  }
}

function buildTradingAIPrompt() {
  const trades = state.trades.slice(0, 80).map((trade) => ({
    date: trade.date,
    mode: trade.marketMode,
    symbol: trade.symbol,
    direction: trade.direction,
    pnl: trade.netPnl,
    r: Number(trade.realizedR.toFixed(2)),
    process: trade.processScore,
    tags: trade.tags,
    mistakes: trade.mistakeTags,
    thesis: trade.thesis,
    lesson: trade.lesson,
  }));
  return `You are an institutional trading performance reviewer. Produce a systematic, non-generic review with sections: Executive Diagnosis, Edge Quality, Risk and Drawdown, Setup Attribution, Psychology Leaks, Per-Trade Notes, Next Week Protocol. Use concise but deep language. Review lenses: ${state.templates.reviewLenses.join(", ")}. Trades JSON: ${JSON.stringify(trades)}`;
}

function buildDailyAIPrompt() {
  const entries = Object.entries(state.dailyEntries).slice(-45).map(([date, entry]) => ({ date, ...entry }));
  return `You are a private daily journal analyst. Produce a thoughtful weekly/monthly reflection with sections: Life Pattern Summary, Emotional Themes, Recurring Frictions, Energy Sources, Unfinished Loops, Decisions To Make, Next 7 Days. Avoid cliches. Daily prompts: ${state.templates.dailyPrompts.join(" | ")}. Entries JSON: ${JSON.stringify(entries)}`;
}

function aiTextToCards(text) {
  const sections = text.split(/\n(?=#{1,3}\s)|\n(?=[A-Z][A-Za-z /]+:)/).filter(Boolean);
  return sections.map((section) => {
    const cleaned = section.replace(/^#{1,3}\s*/, "");
    const [title, ...body] = cleaned.split(/\n|:\s/);
    return `<article class="review-card"><div><strong>${escapeHtml(title.trim() || "AI Insight")}</strong><p>${escapeHtml(body.join(" ").trim() || cleaned)}</p></div></article>`;
  }).join("");
}

function filteredTrades() {
  let trades = state.modeFilter === "All" ? state.trades : state.trades.filter((trade) => trade.marketMode === state.modeFilter);
  if (state.rFilter) {
    trades = trades.filter((trade) => trade.realizedR >= state.rFilter.min && trade.realizedR < state.rFilter.max);
  }
  return trades;
}

function tradesForPeriod(period, anchorDate) {
  const all = filteredTrades();
  if (period === "trade") return all.slice(0, 12);
  const anchor = new Date(`${anchorDate}T00:00:00`);
  if (period === "week") {
    const start = startOfWeek(anchor);
    const end = new Date(start);
    end.setDate(start.getDate() + 7);
    return all.filter((trade) => {
      const date = new Date(`${trade.date}T00:00:00`);
      return date >= start && date < end;
    });
  }
  if (period === "month") {
    return all.filter((trade) => {
      const date = new Date(`${trade.date}T00:00:00`);
      return date.getFullYear() === anchor.getFullYear() && date.getMonth() === anchor.getMonth();
    });
  }
  return all;
}

function buildTradeAudit(trade) {
  const warnings = [];
  if (trade.processScore < 70) warnings.push("process leak");
  if (trade.realizedR < -1) warnings.push("oversized loss");
  if (trade.mistakeTags.length) warnings.push(`bias: ${trade.mistakeTags.join(", ")}`);
  if (!trade.thesis) warnings.push("missing thesis");
  const read = warnings.length ? warnings.join("; ") : "clean execution sample";
  return { symbol: trade.symbol || "-", read };
}

function edgeDiagnosis(metrics) {
  if (!metrics.count) return "No trades in this review window. The correct action is observation, not conclusion.";
  const notes = [];
  notes.push(metrics.expectancy >= 0 ? "Positive expectancy sample" : "Negative expectancy sample");
  notes.push(metrics.profitFactor >= 1.5 ? "profit factor is healthy" : "profit factor needs repair");
  notes.push(metrics.avgProcess >= 80 ? "process fidelity supports repeatability" : "process fidelity is leaking edge");
  notes.push(metrics.payoffRatio >= 1 ? "payoff asymmetry is acceptable" : "average loss is too heavy versus average win");
  return `${notes.join("; ")}. Sample size: ${metrics.count}, max drawdown: ${currency(metrics.maxDrawdown)}.`;
}

function nearestChartPoint(x, y) {
  let nearest = null;
  let nearestDistance = Infinity;
  chartPoints.forEach((point) => {
    const distance = Math.hypot(point.x - x, point.y - y);
    if (distance < nearestDistance) {
      nearest = point;
      nearestDistance = distance;
    }
  });
  return nearestDistance <= 18 ? nearest : null;
}

function getMetrics(trades) {
  const count = trades.length;
  const wins = trades.filter((trade) => trade.netPnl > 0);
  const losses = trades.filter((trade) => trade.netPnl < 0);
  const grossWins = wins.reduce((sum, trade) => sum + trade.netPnl, 0);
  const grossLosses = Math.abs(losses.reduce((sum, trade) => sum + trade.netPnl, 0));
  const netPnl = trades.reduce((sum, trade) => sum + trade.netPnl, 0);
  const expectancy = count ? netPnl / count : 0;
  const avgWin = wins.length ? grossWins / wins.length : 0;
  const avgLoss = losses.length ? grossLosses / losses.length : 0;
  return {
    count,
    netPnl,
    expectancy,
    profitFactor: grossLosses ? grossWins / grossLosses : grossWins ? grossWins : 0,
    winRate: count ? (wins.length / count) * 100 : 0,
    avgWin,
    avgLoss,
    payoffRatio: avgLoss ? avgWin / avgLoss : avgWin ? avgWin : 0,
    avgR: count ? trades.reduce((sum, trade) => sum + trade.realizedR, 0) / count : 0,
    avgProcess: count ? trades.reduce((sum, trade) => sum + trade.processScore, 0) / count : 0,
    maxDrawdown: maxDrawdown(trades),
  };
}

function maxDrawdown(trades) {
  let equity = 0;
  let peak = 0;
  let maxDd = 0;
  [...trades].reverse().forEach((trade) => {
    equity += trade.netPnl;
    peak = Math.max(peak, equity);
    maxDd = Math.max(maxDd, peak - equity);
  });
  return maxDd;
}

function calculateTilt(trades) {
  if (!trades.length) return 0;
  const mistakes = trades.reduce((sum, trade) => sum + trade.mistakeTags.length, 0);
  const lowProcess = trades.filter((trade) => trade.processScore < 65).length;
  const negativeR = trades.filter((trade) => trade.realizedR < -1).length;
  return clamp(Math.round(((mistakes * 10) + (lowProcess * 14) + (negativeR * 8)) / trades.length), 0, 100);
}

function attributionCard(name, list) {
  const metrics = getMetrics(list);
  return `<div class="metric-card"><strong>${escapeHtml(name)}</strong><p>${list.length} trades | ${currency(metrics.netPnl)} net | ${metrics.avgR.toFixed(2)}R avg | ${metrics.avgProcess.toFixed(0)}% process</p></div>`;
}

function metricRow([label, value]) {
  return `<div class="metric-row"><span>${label}</span><strong>${value}</strong></div>`;
}

function topTags(tags) {
  const counts = new Map();
  tags.filter(Boolean).forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1));
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

function getModeFields(mode) {
  return state.templates.modeFields?.[mode]?.length ? state.templates.modeFields[mode] : marketModes[mode].fields;
}

function parseModeFieldOverrides(text) {
  const overrides = {};
  lines(text).forEach((line) => {
    const [mode, fieldsText] = line.split(":");
    if (!mode || !fieldsText) return;
    const cleanMode = Object.keys(marketModes).find((name) => name.toLowerCase() === mode.trim().toLowerCase());
    if (cleanMode) overrides[cleanMode] = fieldsText.split(",").map((field) => field.trim()).filter(Boolean);
  });
  return overrides;
}

function lines(text) {
  return String(text || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function wordCount(text) {
  return String(text || "").trim().split(/\s+/).filter(Boolean).length;
}

function dailyPatternRead(entries) {
  const moods = topTags(entries.map((entry) => entry.mood));
  const tags = topTags(entries.flatMap((entry) => entry.tags || []));
  const avgWords = entries.length ? Math.round(entries.reduce((sum, entry) => sum + wordCount([entry.intention, entry.body, entry.reflection, entry.gratitude].join(" ")), 0) / entries.length) : 0;
  return `Dominant mood is ${moods[0]?.[0] || "unclear"}, recurring themes include ${tags.slice(0, 3).map(([tag]) => tag).join(", ") || "none yet"}, and average entry depth is ${avgWords} words.`;
}

function groupBy(items, key) {
  const groups = new Map();
  items.forEach((item) => {
    const value = item[key] || "Unassigned";
    groups.set(value, [...(groups.get(value) || []), item]);
  });
  return [...groups.entries()];
}

function splitTags(value) {
  return String(value || "").split(",").map((tag) => tag.trim()).filter(Boolean);
}

function readImageFiles(fileList) {
  const files = [...(fileList || [])].slice(0, 8);
  return Promise.all(files.map((file) => new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve({
      id: crypto.randomUUID(),
      name: file.name,
      type: file.type,
      dataUrl: reader.result,
      createdAt: new Date().toISOString(),
    });
    reader.readAsDataURL(file);
  })));
}

function number(value) {
  return Number.parseFloat(value) || 0;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function currency(value) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: state.settings.accountCurrency, maximumFractionDigits: 2 }).format(value || 0);
}

function slug(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function startOfWeek(date) {
  const copy = new Date(date);
  const startDay = state.settings.weekStartDay ?? 1; // 1 = Monday default
  const day = copy.getDay();
  const diff = (day - startDay + 7) % 7;
  copy.setDate(copy.getDate() - diff);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function getLosingStreak(trades) {
  let streak = 0;
  for (const trade of trades) {
    if (trade.netPnl < 0) streak += 1;
    else break;
  }
  return streak;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}

function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function parseCsvLine(lineText) {
  const cells = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < lineText.length; index += 1) {
    const char = lineText[index];
    const next = lineText[index + 1];
    if (char === '"' && quoted && next === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      cells.push(cell);
      cell = "";
    } else {
      cell += char;
    }
  }
  cells.push(cell);
  return cells;
}

function toast(message) {
  const toastEl = $("#toast");
  toastEl.textContent = message;
  toastEl.classList.add("show");
  clearTimeout(toastEl.timeoutId);
  toastEl.timeoutId = setTimeout(() => toastEl.classList.remove("show"), 2600);
}

// ── Settings render ──────────────────────────────────────────────────────────
function renderSettings() {
  const sf = $("#settingsForm");
  const wf = $("#processWeightsForm");
  if (!sf || !wf) return;
  const s = state.settings;
  const pw = state.processWeights;
  sf.elements.accountCurrency.value = s.accountCurrency || "USD";
  sf.elements.riskPerTrade.value = s.riskPerTrade || 100;
  sf.elements.maxDailyLoss.value = s.maxDailyLoss || 500;
  sf.elements.maxWeeklyLoss.value = s.maxWeeklyLoss || 1500;
  sf.elements.breakevenRange.value = s.breakevenRange ?? 0.1;
  sf.elements.weekStartDay.value = s.weekStartDay ?? 1;
  sf.elements.maxLosingStreak.value = s.maxLosingStreak || 3;
  wf.elements.checklistWeight.value = pw.checklistWeight ?? 0.65;
  wf.elements.disciplineWeight.value = pw.disciplineWeight ?? 0.35;
  wf.elements.gradeA.value = pw.gradeA ?? 100;
  wf.elements.gradeB.value = pw.gradeB ?? 82;
  wf.elements.gradeC.value = pw.gradeC ?? 64;
  wf.elements.gradeD.value = pw.gradeD ?? 42;
  wf.elements.gradeF.value = pw.gradeF ?? 18;
}

// ── Missed trades ─────────────────────────────────────────────────────────────
function renderMissedTrades() {
  const el = $("#missedTradeList");
  if (!el) return;
  const list = state.missedTrades || [];
  el.innerHTML = list.length ? list.map((m) => `
    <article class="playbook-card" style="position:relative;">
      <strong>${escapeHtml(m.symbol || "Unknown")} — ${escapeHtml(m.setupType || "Setup")}</strong>
      <p>${escapeHtml(m.date)} | Reason: <span class="missed-tag">${escapeHtml(m.reason)}</span></p>
      <p>${escapeHtml(m.notes || "No notes.")}</p>
      <button class="row-btn del" data-delete-missed="${m.id}" title="Delete" style="position:absolute;top:10px;right:10px;">✕</button>
    </article>
  `).join("") : `<div class="empty-state">No missed trades logged. Capture opportunities you saw but didn't take.</div>`;
  $$("[data-delete-missed]").forEach((btn) => {
    btn.addEventListener("click", () => {
      commitState();
      state.missedTrades = (state.missedTrades || []).filter((m) => m.id !== btn.dataset.deleteMissed);
      saveState();
      renderMissedTrades();
      toast("Missed trade removed.");
    });
  });
}

// ── Profit Calendar Heatmap ───────────────────────────────────────────────────
function renderProfitCalendar() {
  const el = $("#profitCalendar");
  const input = $("#calHeatmapMonth");
  if (!el || !input) return;
  const monthStr = input.value || isoDate(new Date()).slice(0, 7);
  const [year, month] = monthStr.split("-").map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDay = new Date(year, month - 1, 1).getDay();
  const weekStart = state.settings.weekStartDay ?? 1;

  // Build daily P/L map
  const dailyMap = {};
  state.trades.forEach((t) => {
    if (!t.date.startsWith(monthStr)) return;
    dailyMap[t.date] = (dailyMap[t.date] || 0) + t.netPnl;
  });

  // Day headers (Mon-based or Sun-based)
  const dayHeaders = weekStart === 1
    ? ["M", "T", "W", "T", "F", "S", "S"]
    : ["S", "M", "T", "W", "T", "F", "S"];

  let cells = dayHeaders.map((d) => `<div class="profit-cal-cell" style="min-height:28px;border:none;background:transparent;color:var(--subtle);font-size:10px;text-align:center;display:grid;place-items:center;">${d}</div>`);

  // Blank cells to align first day
  const blankCount = ((firstDay - weekStart) + 7) % 7;
  for (let i = 0; i < blankCount; i++) cells.push(`<div class="profit-cal-cell"></div>`);

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const pnl = dailyMap[dateStr];
    const cls = pnl === undefined ? "" : pnl >= 0 ? "pos" : "neg";
    cells.push(`<div class="profit-cal-cell ${cls}"><strong>${d}</strong>${pnl !== undefined ? `<span style="font-size:10px;">${currency(pnl)}</span>` : ""}</div>`);
  }

  el.innerHTML = cells.join("");
}

// ── EV Drift Chart ────────────────────────────────────────────────────────────
function drawEvDrift() {
  const canvas = $("#evDriftCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const rect = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.max(400, Math.floor(rect.width * ratio));
  canvas.height = 160 * ratio;
  ctx.scale(ratio, ratio);
  const width = canvas.width / ratio;
  const height = 160;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#070707";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#1f1f1f";
  ctx.lineWidth = 1;
  for (let x = 0; x < width; x += 48) line(ctx, x, 0, x, height);
  for (let y = 0; y < height; y += 32) line(ctx, 0, y, width, y);

  const trades = [...filteredTrades()].reverse();
  const windowSize = 20;
  if (trades.length < 3) {
    ctx.fillStyle = "#a3a3a3";
    ctx.font = "12px system-ui";
    ctx.fillText("Need at least 3 trades for EV drift chart.", 16, 32);
    return;
  }

  const rollingEV = [];
  for (let i = windowSize - 1; i < trades.length; i++) {
    const window = trades.slice(i - windowSize + 1, i + 1);
    const ev = window.reduce((s, t) => s + t.netPnl, 0) / window.length;
    rollingEV.push(ev);
  }
  if (rollingEV.length < 2) {
    // Less than 20 trades — show all-trade rolling EV
    for (let i = 0; i < trades.length; i++) {
      const slice = trades.slice(0, i + 1);
      rollingEV.push(slice.reduce((s, t) => s + t.netPnl, 0) / slice.length);
    }
  }

  const vals = rollingEV;
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const range = Math.max(1, maxV - minV);
  const pad = 20;

  // Zero line
  const zeroY = height - pad - ((0 - minV) / range) * (height - pad * 2);
  ctx.strokeStyle = "#3a3a3a";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  line(ctx, pad, zeroY, width - pad, zeroY);
  ctx.setLineDash([]);

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  vals.forEach((v, i) => {
    const x = pad + (i / Math.max(1, vals.length - 1)) * (width - pad * 2);
    const y = height - pad - ((v - minV) / range) * (height - pad * 2);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  ctx.fillStyle = "#f5f5f5";
  ctx.font = "11px system-ui";
  ctx.fillText(`Rolling EV: ${currency(vals.at(-1))} per trade`, pad, pad);
}

// ── Extended analytics (MAE/MFE, Kelly, Streaks, Session, DoW) ───────────────
function renderAnalyticsExtended() {
  const trades = filteredTrades();

  // MAE / MFE table
  const maeRows = $("#maeMfeRows");
  if (maeRows) {
    const topTrades = [...trades].sort((a, b) => Math.abs(b.realizedR) - Math.abs(a.realizedR)).slice(0, 20);
    maeRows.innerHTML = topTrades.length ? topTrades.map((t) => {
      const efficiency = t.mfe > 0 ? ((t.netPnl / t.mfe) * 100).toFixed(0) + "%" : "—";
      return `<tr>
        <td>${escapeHtml(t.symbol || "-")}</td>
        <td class="${t.realizedR >= 0 ? "profit" : "loss"}">${t.realizedR.toFixed(2)}R</td>
        <td>${currency(t.mae)}</td>
        <td>${currency(t.mfe)}</td>
        <td>${efficiency}</td>
      </tr>`;
    }).join("") : `<tr><td colspan="5"><div class="empty-state">No trade data.</div></td></tr>`;
  }

  // Risk metrics: Kelly, RoR, Consistency
  const riskEl = $("#riskMetrics");
  if (riskEl && trades.length >= 2) {
    const metrics = getMetrics(trades);
    const kelly = metrics.winRate > 0 && metrics.payoffRatio > 0
      ? ((metrics.winRate / 100) - (1 - metrics.winRate / 100) / metrics.payoffRatio) * 100
      : 0;
    const kellyFraction = clamp(kelly, 0, 100);
    const rValues = trades.map((t) => t.realizedR);
    const mean = rValues.reduce((s, v) => s + v, 0) / rValues.length;
    const stdDev = Math.sqrt(rValues.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / rValues.length);
    const consistency = stdDev > 0 ? clamp(100 - Math.round(stdDev * 20), 0, 100) : 100;
    // Simple risk of ruin estimate: (1 - winRate) ^ consecutive_losses_to_ruin
    const riskCapital = state.settings.riskPerTrade || 100;
    const maxDd = state.settings.maxDailyLoss || 500;
    const tradesBeforeRuin = maxDd > 0 && riskCapital > 0 ? Math.floor(maxDd / riskCapital) : 10;
    const rorEstimate = Math.pow(1 - metrics.winRate / 100, tradesBeforeRuin) * 100;
    riskEl.innerHTML = [
      ["Kelly %", `${kellyFraction.toFixed(1)}%`, "Optimal position sizing fraction"],
      ["Consistency", `${consistency}%`, "R-multiple standard deviation proxy"],
      ["Risk of Ruin", `${Math.min(rorEstimate, 100).toFixed(1)}%`, "Probability of hitting daily stop"],
    ].map(([label, val, sub]) => `
      <div class="risk-metric-box">
        <strong>${escapeHtml(val)}</strong>
        <span>${escapeHtml(label)}</span><br><span>${escapeHtml(sub)}</span>
      </div>
    `).join("");
  } else if (riskEl) {
    riskEl.innerHTML = `<div class="empty-state" style="grid-column:1/-1">Need at least 2 trades for risk metrics.</div>`;
  }

  // Streak analysis
  const streakEl = $("#streakPanel");
  if (streakEl) {
    let curWin = 0, curLoss = 0, maxWin = 0, maxLoss = 0, tempW = 0, tempL = 0;
    [...trades].reverse().forEach((t, i) => {
      if (t.netPnl > 0) { tempW++; tempL = 0; }
      else { tempL++; tempW = 0; }
      maxWin = Math.max(maxWin, tempW);
      maxLoss = Math.max(maxLoss, tempL);
    });
    // Current streak (from most recent trade backwards)
    for (const t of trades) {
      if (curWin === 0 && curLoss === 0) {
        if (t.netPnl > 0) curWin = 1;
        else curLoss = 1;
      } else if (curWin > 0 && t.netPnl > 0) curWin++;
      else if (curLoss > 0 && t.netPnl < 0) curLoss++;
      else break;
    }
    streakEl.innerHTML = [
      ["Current Win", curWin, curWin > 0 ? "profit" : ""],
      ["Current Loss", curLoss, curLoss > 0 ? "loss" : ""],
      ["Best Win Run", maxWin, ""],
      ["Worst Loss Run", maxLoss, ""],
    ].map(([label, val, cls]) => `
      <div class="streak-chip">
        <strong class="${cls}">${val}</strong>
        <span>${escapeHtml(label)}</span>
      </div>
    `).join("");
  }

  // Session performance
  const sessEl = $("#sessionPanel");
  if (sessEl) {
    const bySession = groupBy(trades.filter((t) => t.session), "session");
    sessEl.innerHTML = bySession.length ? bySession.map(([sess, list]) => {
      const m = getMetrics(list);
      return metricRow([escapeHtml(sess), `${list.length} trades | ${currency(m.netPnl)} | ${m.avgR.toFixed(2)}R avg | ${m.winRate.toFixed(0)}% WR`]);
    }).join("") : `<div class="empty-state">Tag trades with a session (London, NY AM, Asia) to see breakdown.</div>`;
  }

  // Day of week
  const dowEl = $("#dowPanel");
  if (dowEl) {
    const days = ["Mon", "Tue", "Wed", "Thu", "Fri"];
    const dowMap = {};
    trades.forEach((t) => {
      if (!t.date) return;
      const d = new Date(`${t.date}T00:00:00`).getDay();
      if (d === 0 || d === 6) return; // skip weekends
      const label = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][d];
      if (!dowMap[label]) dowMap[label] = [];
      dowMap[label].push(t);
    });
    const header = `<span></span>` + days.map((d) => `<span style="text-align:center;">${d}</span>`).join("");
    const rows = [["Trades", (list) => list.length], ["Net P/L", (list) => currency(getMetrics(list).netPnl)], ["Avg R", (list) => getMetrics(list).avgR.toFixed(2) + "R"]];
    const cells = rows.map(([label, fn]) => {
      return `<span style="font-size:11px;color:var(--muted);display:grid;align-items:center;">${label}</span>` +
        days.map((d) => {
          const list = dowMap[d] || [];
          if (!list.length) return `<div class="heatmap-cell zero">—</div>`;
          const m = getMetrics(list);
          const cls = m.netPnl >= 0 ? "pos" : "neg";
          return `<div class="heatmap-cell ${cls}">${fn(list)}</div>`;
        }).join("");
    }).join("");
    dowEl.innerHTML = header + cells;
  }
}

window.addEventListener("resize", () => {
  drawEquityCurve();
  drawEvDrift();
});
document.addEventListener("DOMContentLoaded", init);



// ════════════════════════════════════════════════════════════════
// BLACKLEDGER v3 — All new features appended here
// ════════════════════════════════════════════════════════════════

// ── Account Selector on Dashboard ────────────────────────────────────────────
function renderDashAccountSelect() {
  const sel = $("#dashAccountSelect");
  if (!sel) return;
  const accounts = state.accounts || [];
  const current = sel.value;
  sel.innerHTML = `<option value="">All Trades</option>` +
    accounts.map(a => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)}</option>`).join("");
  if (current) sel.value = current;
  renderAccountStatsBar();
}

function renderAccountStatsBar() {
  const bar = $("#accountStatsBar");
  if (!bar) return;
  const sel = $("#dashAccountSelect");
  const id = sel ? sel.value : "";
  const account = id ? state.accounts.find(a => a.id === id) : null;

  if (!account) { bar.innerHTML = ""; return; }

  const stats = [
    { label: "Balance", value: currency(account.balance || 0), warn: false },
    { label: "Daily Limit", value: currency(account.dailyLossLimit || 0), warn: false },
    { label: "Max Drawdown", value: currency(account.maxDrawdownLimit || 0), warn: false },
    { label: "Profit Target", value: currency(account.profitTarget || 0), warn: false },
    { label: "Phase", value: account.phase || "—", warn: false },
    { label: "Platform", value: account.platform || "—", warn: false },
  ];

  bar.innerHTML = stats.map(s => `
    <div class="account-stat-chip ${s.warn ? "warn" : ""}">
      <span class="stat-label">${escapeHtml(s.label)}</span>
      <span class="stat-value">${escapeHtml(String(s.value))}</span>
    </div>
  `).join("");
}

// ── Full Playbook Management ──────────────────────────────────────────────────
const _origRenderPlaybooks = renderPlaybooks;
renderPlaybooks = function() {
  const el = $("#playbookList");
  if (!el) return;
  const list = state.playbooks || [];
  if (!list.length) {
    el.innerHTML = `<div class="empty-state">No playbooks yet. Define your first setup above.</div>`;
    return;
  }
  el.innerHTML = list.map(pb => {
    const trades = state.trades.filter(t => t.setupId === pb.id);
    const m = getMetrics(trades);
    return `
      <div class="mgmt-item" data-pb-id="${pb.id}">
        <div class="mgmt-item-actions">
          <button class="row-btn" data-edit-pb="${pb.id}" title="Edit">✎</button>
          <button class="row-btn del" data-del-pb="${pb.id}" title="Delete">✕</button>
        </div>
        <strong>${escapeHtml(pb.name)}</strong>
        <p>${escapeHtml(pb.setupClass || "")} ${pb.marketModes ? "· " + escapeHtml(pb.marketModes) : ""}</p>
        <p style="margin-top:6px;">${escapeHtml(pb.thesis || "No thesis written.")}</p>
        <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
          <span class="missed-tag">${trades.length} trades</span>
          ${trades.length ? `<span class="missed-tag">${m.expectancy >= 0 ? "+" : ""}${m.expectancy.toFixed(2)} exp</span>` : ""}
          ${trades.length ? `<span class="missed-tag">${m.winRate.toFixed(0)}% WR</span>` : ""}
        </div>
        <div class="inline-edit-form" id="pbEdit_${pb.id}" style="display:none;">
          <div class="form-grid single">
            <label>Name<input class="pb-edit-name" value="${escapeHtml(pb.name)}" /></label>
            <label>Setup Class<input class="pb-edit-class" value="${escapeHtml(pb.setupClass || "")}" /></label>
            <label>Market Modes<input class="pb-edit-modes" value="${escapeHtml(pb.marketModes || "")}" /></label>
            <label>Thesis<textarea class="pb-edit-thesis">${escapeHtml(pb.thesis || "")}</textarea></label>
            <label>Entry Rules<textarea class="pb-edit-entry">${escapeHtml(pb.entryRules || "")}</textarea></label>
            <label>Invalidation<textarea class="pb-edit-invalid">${escapeHtml(pb.invalidationRules || "")}</textarea></label>
            <label>Management<textarea class="pb-edit-mgmt">${escapeHtml(pb.managementRules || "")}</textarea></label>
            <label>Kill Switch<textarea class="pb-edit-kill">${escapeHtml(pb.killSwitch || "")}</textarea></label>
          </div>
          <div class="form-actions" style="margin-top:10px;">
            <button class="secondary-btn pb-edit-cancel" data-pb="${pb.id}">Cancel</button>
            <button class="primary-btn pb-edit-save" data-pb="${pb.id}">Save Playbook</button>
          </div>
        </div>
      </div>
    `;
  }).join("");

  // Bind edit/delete
  $$("[data-edit-pb]").forEach(btn => {
    btn.addEventListener("click", () => {
      const form = $(`#pbEdit_${btn.dataset.editPb}`);
      if (form) form.style.display = form.style.display === "none" ? "block" : "none";
    });
  });
  $$("[data-del-pb]").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!confirm("Delete this playbook?")) return;
      commitState();
      state.playbooks = state.playbooks.filter(p => p.id !== btn.dataset.delPb);
      saveState(); renderAll(); toast("Playbook deleted.");
    });
  });
  $$(".pb-edit-cancel").forEach(btn => {
    btn.addEventListener("click", () => { $(`#pbEdit_${btn.dataset.pb}`).style.display = "none"; });
  });
  $$(".pb-edit-save").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.pb;
      const form = $(`#pbEdit_${id}`);
      const idx = state.playbooks.findIndex(p => p.id === id);
      if (idx === -1 || !form) return;
      commitState();
      state.playbooks[idx] = {
        ...state.playbooks[idx],
        name: form.querySelector(".pb-edit-name").value,
        setupClass: form.querySelector(".pb-edit-class").value,
        marketModes: form.querySelector(".pb-edit-modes").value,
        thesis: form.querySelector(".pb-edit-thesis").value,
        entryRules: form.querySelector(".pb-edit-entry").value,
        invalidationRules: form.querySelector(".pb-edit-invalid").value,
        managementRules: form.querySelector(".pb-edit-mgmt").value,
        killSwitch: form.querySelector(".pb-edit-kill").value,
        updatedAt: new Date().toISOString(),
      };
      saveState(); renderAll(); toast("Playbook updated.");
    });
  });
};

// ── Full Account Management ───────────────────────────────────────────────────
const _origRenderAccounts = renderAccounts;
renderAccounts = function() {
  const el = $("#accountList");
  if (!el) return;
  if (!state.accounts.length) {
    el.innerHTML = `<div class="empty-state">No accounts. Add one using the form.</div>`;
    renderDashAccountSelect();
    return;
  }
  el.innerHTML = state.accounts.map(a => `
    <div class="mgmt-item">
      <div class="mgmt-item-actions">
        <button class="row-btn del" data-del-acc="${a.id}" title="Delete">✕</button>
      </div>
      <strong>${escapeHtml(a.name)}</strong>
      <p>${escapeHtml(a.platform)} · ${escapeHtml(a.phase || "—")}</p>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:8px;">
        <div class="risk-metric-box"><strong>${currency(a.balance || 0)}</strong><span>Balance</span></div>
        <div class="risk-metric-box"><strong>${currency(a.dailyLossLimit || 0)}</strong><span>Daily Limit</span></div>
        <div class="risk-metric-box"><strong>${currency(a.profitTarget || 0)}</strong><span>Target</span></div>
      </div>
      ${a.notes ? `<p style="margin-top:8px;font-size:11px;color:var(--text-3);">${escapeHtml(a.notes.slice(0, 120))}${a.notes.length > 120 ? "…" : ""}</p>` : ""}
    </div>
  `).join("");

  $$("[data-del-acc]").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!confirm("Delete this account?")) return;
      commitState();
      state.accounts = state.accounts.filter(a => a.id !== btn.dataset.delAcc);
      saveState(); renderAll(); toast("Account deleted.");
    });
  });
  renderDashAccountSelect();
};

// ── Full Ideas Management ─────────────────────────────────────────────────────
const _origRenderIdeas = renderIdeas;
renderIdeas = function() {
  const el = $("#ideaList");
  if (!el) return;
  if (!state.ideas.length) {
    el.innerHTML = `<div class="empty-state">No ideas captured yet.</div>`;
    return;
  }
  el.innerHTML = state.ideas.map(idea => `
    <div class="mgmt-item">
      <div class="mgmt-item-actions">
        <button class="row-btn del" data-del-idea="${idea.id}" title="Delete">✕</button>
      </div>
      <strong>${escapeHtml(idea.title || "Untitled")}</strong>
      <p style="font-size:11px;color:var(--text-3);margin-bottom:6px;">${escapeHtml(idea.symbol || "")} · ${escapeHtml(idea.createdAt ? idea.createdAt.slice(0,10) : "")}</p>
      <p>${escapeHtml(idea.body || "").slice(0, 200)}${(idea.body || "").length > 200 ? "…" : ""}</p>
    </div>
  `).join("");
  $$("[data-del-idea]").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!confirm("Delete this idea?")) return;
      commitState();
      state.ideas = state.ideas.filter(i => i.id !== btn.dataset.delIdea);
      saveState(); renderAll(); toast("Idea deleted.");
    });
  });
};

// ── Clear sample data only ────────────────────────────────────────────────────
function clearSampleData() {
  if (!confirm("Remove all sample data? (Trades tagged 'Sample', the sample playbook, and the sample daily entry)")) return;
  commitState();
  state.trades = state.trades.filter(t => t.account !== "Sample");
  state.playbooks = state.playbooks.filter(p => !p.name.includes("Opening Drive Liquidity"));
  const today = isoDate(new Date());
  if (state.dailyEntries[today]?.mood === "Focused" && state.dailyEntries[today]?.intention?.includes("observe more")) {
    delete state.dailyEntries[today];
  }
  saveState(); renderAll(); toast("Sample data cleared.");
}

// ── Enhanced export functions ─────────────────────────────────────────────────
function exportExcelCsv() {
  // Full-field CSV with all trade properties, Excel-friendly
  const headers = [
    "ID","Date","MarketMode","Symbol","Direction","Session","Account",
    "TradeOutcome","EntryPrice","ExitPrice","StopPrice","TargetPrice",
    "Quantity","Fees","GrossPnL","NetPnL","PlannedRisk","RealizedR",
    "MAE","MFE","ProcessScore","Discipline","ChecklistScore","Emotion",
    "Tags","MistakeTags","Thesis","ExecutionNarrative","ManagementNarrative","Lesson",
    "SetupName","CreatedAt"
  ];
  const rows = state.trades.map(t => {
    const pb = state.playbooks.find(p => p.id === t.setupId);
    return [
      t.id, t.date, t.marketMode, t.symbol, t.direction, t.session, t.account,
      t.tradeOutcome || "", t.entryPrice, t.exitPrice, t.stopPrice, t.targetPrice,
      t.quantity, t.fees, (t.grossPnlManual !== undefined && t.grossPnlManual !== "" ? t.grossPnlManual : t.grossPnl), t.netPnl,
      t.plannedRisk, t.realizedR.toFixed(4),
      t.mae, t.mfe, t.processScore, t.discipline, t.checklistScore, t.emotion,
      Array.isArray(t.tags) ? t.tags.join("; ") : t.tags,
      Array.isArray(t.mistakeTags) ? t.mistakeTags.join("; ") : t.mistakeTags,
      t.thesis, t.executionNarrative, t.managementNarrative, t.lesson,
      pb ? pb.name : "", t.createdAt
    ].map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",");
  });
  download("blackledger-trades-excel.csv", [headers.join(","), ...rows].join("\n"), "text/csv;charset=utf-8;");
}

function exportNotionMarkdown() {
  const lines = [
    "# BlackLedger — Trade Journal Export",
    `> Exported ${new Date().toLocaleDateString()} · ${state.trades.length} trades\n`,
    "---\n",
    "## Trade Log\n",
    "| Date | Symbol | Dir | Mode | Outcome | Net P/L | R | Process |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...state.trades.slice(0, 200).map(t => {
      const outcome = t.tradeOutcome || (t.netPnl >= 0 ? "Profit" : "Loss");
      return `| ${t.date} | ${t.symbol || "–"} | ${t.direction} | ${t.marketMode} | ${outcome} | ${currency(t.netPnl)} | ${t.realizedR.toFixed(2)}R | ${t.processScore}% |`;
    }),
    "\n---\n",
    "## Playbooks\n",
    ...state.playbooks.map(pb => [
      `### ${pb.name}`,
      `**Setup Class:** ${pb.setupClass || "–"}  `,
      `**Modes:** ${pb.marketModes || "–"}  `,
      `**Thesis:** ${pb.thesis || "–"}  `,
      `**Entry Rules:** ${pb.entryRules || "–"}  `,
      `**Invalidation:** ${pb.invalidationRules || "–"}  `,
      `**Kill Switch:** ${pb.killSwitch || "–"}  \n`,
    ].join("\n")),
    "\n---\n",
    "## Daily Journal Entries\n",
    ...Object.entries(state.dailyEntries).slice(-30).map(([date, entry]) => [
      `### ${date}`,
      `**Mood:** ${entry.mood || "–"} · **Energy:** ${entry.energy || "–"}`,
      `\n${entry.intention ? `> ${entry.intention}\n` : ""}`,
      entry.body || "",
      entry.reflection ? `\n*Reflection: ${entry.reflection}*` : "",
      "\n",
    ].join("\n")),
  ];
  download("blackledger-notion.md", lines.join("\n"), "text/markdown");
}

function exportMarkdownJournal() {
  const metrics = getMetrics(state.trades);
  const lines = [
    "# BlackLedger Trading Journal",
    `**Export Date:** ${new Date().toLocaleString()}  `,
    `**Total Trades:** ${state.trades.length}  `,
    `**Net P/L:** ${currency(metrics.netPnl)}  `,
    `**Expectancy:** ${metrics.expectancy.toFixed(2)}  `,
    `**Win Rate:** ${metrics.winRate.toFixed(1)}%  `,
    `**Profit Factor:** ${metrics.profitFactor.toFixed(2)}  \n`,
    "---\n",
    "## All Trades\n",
    ...state.trades.map((t, i) => [
      `### Trade ${i + 1} — ${t.symbol} (${t.date})`,
      `**Direction:** ${t.direction} · **Mode:** ${t.marketMode} · **Session:** ${t.session || "–"}`,
      `**Entry:** ${t.entryPrice} · **Exit:** ${t.exitPrice} · **Stop:** ${t.stopPrice}`,
      `**Net P/L:** ${currency(t.netPnl)} · **R:** ${t.realizedR.toFixed(2)}R · **Process:** ${t.processScore}%`,
      t.tradeOutcome ? `**Outcome:** ${t.tradeOutcome}` : "",
      t.thesis ? `\n**Thesis:** ${t.thesis}` : "",
      t.executionNarrative ? `\n**Execution:** ${t.executionNarrative}` : "",
      t.lesson ? `\n**Lesson:** ${t.lesson}` : "",
      "\n",
    ].filter(Boolean).join("  \n")),
  ];
  download("blackledger-journal.md", lines.join("\n"), "text/markdown");
}

function exportPrint() {
  const metrics = getMetrics(state.trades);
  const tradesHtml = state.trades.slice(0, 100).map(t => `
    <tr>
      <td>${t.date}</td><td>${t.symbol || "–"}</td><td>${t.direction}</td>
      <td>${t.marketMode}</td><td>${t.tradeOutcome || "–"}</td>
      <td style="color:${t.netPnl >= 0 ? "#2a7" : "#c55"}">${currency(t.netPnl)}</td>
      <td>${t.realizedR.toFixed(2)}R</td><td>${t.processScore}%</td>
    </tr>
  `).join("");

  const win = `<!doctype html><html><head><title>BlackLedger Report</title>
  <style>
    body{font-family:monospace;font-size:12px;color:#111;background:#fff;padding:24px;}
    h1{font-size:20px;margin-bottom:4px;}
    .kpis{display:flex;gap:16px;margin:12px 0;flex-wrap:wrap;}
    .kpi{padding:8px 12px;border:1px solid #ddd;border-radius:4px;min-width:100px;}
    .kpi strong{display:block;font-size:18px;}
    table{width:100%;border-collapse:collapse;margin-top:16px;}
    th,td{padding:6px 10px;border-bottom:1px solid #eee;text-align:left;font-size:11px;}
    th{background:#f5f5f5;text-transform:uppercase;font-size:10px;letter-spacing:.04em;}
    @media print{.no-print{display:none}}
  </style></head><body>
  <h1>BlackLedger Trading Journal</h1>
  <p style="color:#888">Generated ${new Date().toLocaleString()} · ${state.trades.length} total trades</p>
  <div class="kpis">
    <div class="kpi"><strong>${currency(metrics.netPnl)}</strong>Net P/L</div>
    <div class="kpi"><strong>${metrics.expectancy.toFixed(2)}</strong>Expectancy</div>
    <div class="kpi"><strong>${metrics.winRate.toFixed(1)}%</strong>Win Rate</div>
    <div class="kpi"><strong>${metrics.profitFactor.toFixed(2)}</strong>Profit Factor</div>
    <div class="kpi"><strong>${metrics.avgR.toFixed(2)}R</strong>Avg R</div>
    <div class="kpi"><strong>${state.trades.length}</strong>Trades</div>
  </div>
  <table><thead><tr><th>Date</th><th>Symbol</th><th>Dir</th><th>Mode</th><th>Outcome</th><th>Net P/L</th><th>R</th><th>Process</th></tr></thead>
  <tbody>${tradesHtml}</tbody></table>
  <scr\ipt>window.print();<\/script></body></html>`;

  const win2 = window.open("", "_blank");
  if (win2) { win2.document.write(win); win2.document.close(); }
}

// ── AI Chat Engine (multi-provider) ──────────────────────────────────────────
let aiChatHistory = [];
let currentAiMode = "trade_review";
let currentAiProvider = "gemini";

const AI_MODE_PROMPTS = {
  trade_review: `You are an elite institutional trading performance analyst. You will be given a trader's journal data. Provide a rigorous, structured analysis covering: Executive Summary, Edge Quality, Execution Patterns, Risk Management Assessment, Psychological Profile, and Specific Actionable Improvements. Use exact trade data. Be direct, data-driven, and unsparing. Format with clear headers.`,
  pattern: `You are a quantitative trading pattern analyst. Analyze the provided trade data to identify: statistical patterns in entries/exits, time-of-day and day-of-week patterns, setup quality patterns, position sizing patterns, and correlations between tags/setups and outcomes. Lead with what the data actually shows, not what the trader might want to hear.`,
  psychology: `You are a trading psychology specialist. From the journal data, identify: emotional state patterns and their P/L correlation, impulse behavior signatures, discipline drift indicators, peak performance state conditions, and specific behavioral change prescriptions. Be clinical and specific, not generic.`,
  risk: `You are a risk management specialist. Analyze: R-multiple distribution and consistency, position sizing discipline, stop placement quality, exposure clustering, drawdown structure, Kelly fraction vs actual sizing, and risk-of-ruin indicators. Give specific risk adjustments with numbers.`,
  playbook: `You are a strategy development coach. Based on the trade data and any playbooks provided: evaluate playbook conformance, identify which setups have genuine edge vs hope, suggest refinements to entry/exit rules, and flag setups that should be removed from the playbook. Use the actual trade statistics.`,
  free: `You are BlackLedger's AI trading analyst. Answer the user's question with precision using the journal data provided as context. Be direct, specific, and data-driven. Reference actual trades, stats, and patterns from the data when relevant.`
};

function buildAiContext() {
  const parts = [];
  if ($("#ctxTrades")?.checked) {
    const trades = state.trades.slice(0, 80);
    const m = getMetrics(trades);
    parts.push(`## Trade Data (${trades.length} trades)\nNet P/L: ${currency(m.netPnl)} | Expectancy: ${m.expectancy.toFixed(2)} | Win Rate: ${m.winRate.toFixed(1)}% | Profit Factor: ${m.profitFactor.toFixed(2)} | Avg R: ${m.avgR.toFixed(2)}R\n\n${JSON.stringify(trades.map(t => ({
      date: t.date, symbol: t.symbol, direction: t.direction, mode: t.marketMode,
      outcome: t.tradeOutcome, netPnl: t.netPnl, r: +t.realizedR.toFixed(3),
      process: t.processScore, emotion: t.emotion, discipline: t.discipline,
      tags: t.tags, mistakes: t.mistakeTags, lesson: t.lesson
    })), null, 0)}`);
  }
  if ($("#ctxPlaybooks")?.checked && state.playbooks.length) {
    parts.push(`## Playbooks\n${state.playbooks.map(p => `${p.name}: ${p.thesis || "no thesis"}`).join("\n")}`);
  }
  if ($("#ctxPsychology")?.checked) {
    const tilt = calculateTilt(state.trades);
    parts.push(`## Psychology\nTilt Index: ${tilt}/100\nMistake tags: ${[...new Set(state.trades.flatMap(t => Array.isArray(t.mistakeTags) ? t.mistakeTags : [t.mistakeTags]).filter(Boolean))].join(", ")}`);
  }
  if ($("#ctxJournal")?.checked) {
    const recent = Object.entries(state.dailyEntries).slice(-7).map(([d, e]) => `${d}: mood=${e.mood}, ${e.intention || ""}`).join("\n");
    if (recent) parts.push(`## Daily Journal (last 7 days)\n${recent}`);
  }
  if ($("#ctxAccount")?.checked && state.accounts.length) {
    parts.push(`## Accounts\n${state.accounts.map(a => `${a.name}: balance=${a.balance}, phase=${a.phase}, dailyLimit=${a.dailyLossLimit}`).join("\n")}`);
  }
  return parts.join("\n\n---\n\n");
}

async function sendAiMessage(userText) {
  if (!userText.trim()) return;

  const provider = currentAiProvider;
  const settings = state.aiSettings || {};
  const key = settings.apiKey;
  const model = settings.model;

  if (!key && provider !== "custom") {
    appendAiMessage("assistant", "⚠️ No API key saved. Go to AI settings and save your key first.");
    return;
  }

  appendAiMessage("user", userText);
  showAiTyping(true);

  const systemPrompt = AI_MODE_PROMPTS[currentAiMode] || AI_MODE_PROMPTS.free;
  const context = buildAiContext();
  const fullUserMessage = context ? `${userText}\n\n[JOURNAL DATA CONTEXT]\n${context}` : userText;

  try {
    let responseText = "";

    if (provider === "gemini") {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model || "gemini-2.5-flash"}:generateContent?key=${key}`;
      const body = {
        contents: [
          ...aiChatHistory.slice(-6).map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
          { role: "user", parts: [{ text: fullUserMessage }] }
        ],
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
      };
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (data.error) throw new Error(data.error.message);
      responseText = data.candidates?.[0]?.content?.parts?.[0]?.text || "No response.";

    } else if (provider === "openai") {
      const url = "https://api.openai.com/v1/chat/completions";
      const messages = [
        { role: "system", content: systemPrompt },
        ...aiChatHistory.slice(-6).map(m => ({ role: m.role, content: m.content })),
        { role: "user", content: fullUserMessage }
      ];
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}` },
        body: JSON.stringify({ model: model || "gpt-4o", messages, max_tokens: 2048, temperature: 0.7 })
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error.message);
      responseText = data.choices?.[0]?.message?.content || "No response.";

    } else if (provider === "anthropic") {
      const url = "https://api.anthropic.com/v1/messages";
      const messages = [
        ...aiChatHistory.slice(-6).map(m => ({ role: m.role, content: m.content })),
        { role: "user", content: fullUserMessage }
      ];
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-calls": "true"
        },
        body: JSON.stringify({ model: model || "claude-sonnet-4-20250514", max_tokens: 2048, system: systemPrompt, messages })
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error?.message || JSON.stringify(data.error));
      responseText = data.content?.[0]?.text || "No response.";

    } else if (provider === "custom") {
      const endpoint = settings.customEndpoint || "";
      if (!endpoint) throw new Error("No custom endpoint configured.");
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(key ? { "Authorization": `Bearer ${key}` } : {}) },
        body: JSON.stringify({ model, messages: [{ role: "system", content: systemPrompt }, { role: "user", content: fullUserMessage }] })
      });
      const data = await res.json();
      responseText = data.choices?.[0]?.message?.content || data.content?.[0]?.text || JSON.stringify(data);
    }

    aiChatHistory.push({ role: "user", content: userText }, { role: "assistant", content: responseText });
    showAiTyping(false);
    appendAiMessage("assistant", responseText);

  } catch (err) {
    showAiTyping(false);
    appendAiMessage("assistant", `⚠️ Error: ${err.message}`);
  }
}

function appendAiMessage(role, content) {
  const hist = $("#aiChatHistory");
  if (!hist) return;

  // Remove empty state if present
  const empty = hist.querySelector(".empty-state");
  if (empty) empty.remove();

  const div = document.createElement("div");
  div.className = `ai-msg ${role}`;

  const label = document.createElement("span");
  label.className = "ai-msg-label";
  label.textContent = role === "user" ? "You" : "AI Analyst";

  const bubble = document.createElement("div");
  bubble.className = "ai-msg-bubble";

  // Render markdown-ish formatting
  const formatted = content
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/^#{1,3} (.+)$/gm, "<strong style='display:block;margin:8px 0 4px;font-size:14px;'>$1</strong>")
    .replace(/^- (.+)$/gm, "<li>$1</li>")
    .replace(/(<li>.*<\/li>)/gs, "<ul>$1</ul>")
    .split("\n\n").map(p => `<p>${p}</p>`).join("");

  bubble.innerHTML = formatted;
  div.appendChild(label);
  div.appendChild(bubble);
  hist.appendChild(div);
  hist.scrollTop = hist.scrollHeight;
}

function showAiTyping(show) {
  const el = $("#aiTypingIndicator");
  if (el) el.style.display = show ? "flex" : "none";
}

function bindAIv3() {
  // Provider tabs
  $$("#aiProviderTabs .ai-tab").forEach(tab => {
    tab.addEventListener("click", () => {
      $$("#aiProviderTabs .ai-tab").forEach(t => t.classList.remove("active"));
      tab.classList.add("active");
      currentAiProvider = tab.dataset.provider;
      const form = $("#aiSettingsForm");
      if (!form) return;
      form.elements.provider.value = currentAiProvider;
      const modelDefaults = { gemini: "gemini-2.5-flash", openai: "gpt-4o", anthropic: "claude-sonnet-4-20250514", custom: "" };
      form.elements.model.value = state.aiSettings.model || modelDefaults[currentAiProvider] || "";
      const endpointWrap = $("#aiEndpointWrap");
      if (endpointWrap) endpointWrap.style.display = currentAiProvider === "custom" ? "grid" : "none";
    });
  });

  // Analysis modes
  $$(".ai-mode-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      $$(".ai-mode-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      currentAiMode = btn.dataset.mode;
      const titles = {
        trade_review: "Trade Review Analyst",
        pattern: "Pattern Detection",
        psychology: "Psychology Audit",
        risk: "Risk Intelligence",
        playbook: "Playbook Coach",
        free: "Free Chat"
      };
      const el = $("#aiModeTitle");
      if (el) el.textContent = titles[currentAiMode] || "AI Analyst";
    });
  });

  // Send button
  const sendBtn = $("#aiSendBtn");
  const input = $("#aiUserInput");
  if (sendBtn && input) {
    sendBtn.addEventListener("click", () => {
      const text = input.value.trim();
      if (!text) return;
      input.value = "";
      sendAiMessage(text);
    });
    input.addEventListener("keydown", e => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        const text = input.value.trim();
        if (!text) return;
        input.value = "";
        sendAiMessage(text);
        e.preventDefault();
      }
    });
  }

  // Quick journal analyze button
  const quickBtn = $("#aiQuickTradeBtn");
  if (quickBtn) {
    quickBtn.addEventListener("click", () => {
      sendAiMessage("Analyze my full trading journal. Give me a complete institutional-grade performance review including edge quality, execution patterns, risk management, psychology, and specific actionable improvements with data backing.");
    });
  }

  // Clear chat
  const clearBtn = $("#aiClearChatBtn");
  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      aiChatHistory = [];
      const hist = $("#aiChatHistory");
      if (hist) hist.innerHTML = `<div class="empty-state">Chat cleared. Select an analysis mode and ask a question, or click Analyze Journal for a full review.</div>`;
    });
  }
}

// ── Live News Feed ────────────────────────────────────────────────────────────
async function fetchLiveNews() {
  const feed = $("#newsFeed");
  if (!feed) return;
  feed.innerHTML = `<div class="empty-state">Fetching news…</div>`;

  try {
    // GDELT free API - no key needed
    const keywords = (state.alertSettings?.newsKeywords || "FOMC CPI NFP Fed inflation earnings").replace(/ OR /g, " ").split(/\s+/).slice(0, 3).join(" ");
    const gdeltUrl = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(keywords + " site:reuters.com OR site:bloomberg.com OR site:marketwatch.com OR site:cnbc.com")}&mode=artlist&maxrecords=20&sort=DateDesc&format=json`;

    const res = await fetch(gdeltUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const articles = data.articles || [];

    if (!articles.length) throw new Error("No articles returned");

    feed.innerHTML = articles.map(a => {
      const domain = a.domain || "";
      const timeAgo = a.seendate ? getTimeAgo(a.seendate) : "";
      return `
        <div class="news-item" onclick="window.open('${escapeHtml(a.url || "#")}','_blank')">
          <div class="news-item-title">${escapeHtml((a.title || "").slice(0, 120))}</div>
          <div class="news-item-meta">
            <span>${escapeHtml(domain)}</span>
            ${timeAgo ? `<span>· ${timeAgo}</span>` : ""}
          </div>
        </div>
      `;
    }).join("");

    toast(`${articles.length} news articles loaded.`);

  } catch (err) {
    // Fallback: show static links to major financial news
    feed.innerHTML = [
      { title: "Reuters Markets — Live", url: "https://www.reuters.com/markets/", source: "reuters.com" },
      { title: "Bloomberg Markets", url: "https://www.bloomberg.com/markets", source: "bloomberg.com" },
      { title: "MarketWatch Latest News", url: "https://www.marketwatch.com/latest-news", source: "marketwatch.com" },
      { title: "CNBC Markets", url: "https://www.cnbc.com/markets/", source: "cnbc.com" },
      { title: "Investing.com News", url: "https://www.investing.com/news/latest-news", source: "investing.com" },
      { title: "ForexLive — Macro News", url: "https://www.forexlive.com/news/", source: "forexlive.com" },
    ].map(item => `
      <div class="news-item" onclick="window.open('${item.url}','_blank')">
        <div class="news-item-title">${item.title}</div>
        <div class="news-item-meta"><span>${item.source}</span><span class="news-impact-high">· External link</span></div>
      </div>
    `).join("");
    toast("Live fetch limited by CORS. Click any source to open directly.");
  }
}

function getTimeAgo(dateStr) {
  try {
    // GDELT date format: 20240101T120000Z
    const d = new Date(dateStr.replace(/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/, "$1-$2-$3T$4:$5:$6Z"));
    const diff = (Date.now() - d) / 1000;
    if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.round(diff / 3600)}h ago`;
    return `${Math.round(diff / 86400)}d ago`;
  } catch { return ""; }
}

async function aiNewsDigest() {
  const items = $$("#newsFeed .news-item .news-item-title");
  if (!items.length) { toast("Fetch news first, then run AI Digest."); return; }
  const headlines = [...items].map(el => el.textContent).join("\n");
  const prompt = `Here are today's financial headlines:\n\n${headlines}\n\nAs a trading analyst: which of these are high-impact for intraday traders? What market implications do they carry? What should I be watching or avoiding today? Be concise and specific.`;
  showView("ai");
  setTimeout(() => sendAiMessage(prompt), 100);
}

function bindNewsv3() {
  const refreshBtn = $("#refreshNewsBtn");
  if (refreshBtn) refreshBtn.addEventListener("click", fetchLiveNews);

  const digestBtn = $("#aiNewsDigestBtn");
  if (digestBtn) digestBtn.addEventListener("click", aiNewsDigest);
}

// ── Export bindings ───────────────────────────────────────────────────────────
function bindExportsv3() {
  const excelBtn = $("#exportExcelBtn");
  if (excelBtn) excelBtn.addEventListener("click", exportExcelCsv);

  const notionBtn = $("#exportNotionBtn");
  if (notionBtn) notionBtn.addEventListener("click", exportNotionMarkdown);

  const mdBtn = $("#exportMarkdownBtn");
  if (mdBtn) mdBtn.addEventListener("click", exportMarkdownJournal);

  const printBtn = $("#exportPrintBtn");
  if (printBtn) printBtn.addEventListener("click", exportPrint);

  const clearSample = $("#clearSampleBtn");
  if (clearSample) clearSample.addEventListener("click", clearSampleData);
}

// ── Dashboard account selector binding ───────────────────────────────────────
function bindDashAccountSelect() {
  const sel = $("#dashAccountSelect");
  if (sel) sel.addEventListener("change", renderAccountStatsBar);
}

// ── Outcome badge helper ──────────────────────────────────────────────────────
function outcomeBadge(outcome) {
  if (!outcome) return "";
  const map = { Profit: "profit", Loss: "loss", SL: "sl", TSL: "tsl", Exited: "exited", BE: "be" };
  const cls = map[outcome] || "be";
  return `<span class="outcome-badge outcome-${cls}">${escapeHtml(outcome)}</span>`;
}

// ── Patch renderTrades to show outcome badge ──────────────────────────────────
const _origGetBlotterTrades = getBlotterTrades;

// Re-patch after original renderTrades is defined (called at end of init)
function patchRenderTradesV3() {
  const _origRenderTradesInner = renderTrades;
  renderTrades = function() {
    const trades = getBlotterTrades();
    const total = trades.length;
    const maxPage = Math.max(0, Math.ceil(total / BLOTTER_PAGE_SIZE) - 1);
    blotterPage = clamp(blotterPage, 0, maxPage);
    const page = trades.slice(blotterPage * BLOTTER_PAGE_SIZE, (blotterPage + 1) * BLOTTER_PAGE_SIZE);

    $$("th[data-sort]").forEach(th => {
      th.classList.toggle("asc", th.dataset.sort === blotterSort.key && blotterSort.dir === "asc");
      th.classList.toggle("desc", th.dataset.sort === blotterSort.key && blotterSort.dir === "desc");
    });

    $("#tradeRows").innerHTML = page.length ? page.map(trade => {
      const playbook = state.playbooks.find(b => b.id === trade.setupId);
      return `
        <tr data-trade-id="${trade.id}">
          <td style="font-family:var(--font-mono)">${escapeHtml(trade.date)}</td>
          <td><span class="mode-chip">${escapeHtml(trade.marketMode)}</span></td>
          <td style="font-weight:600">${escapeHtml(trade.symbol || "–")}</td>
          <td>${escapeHtml(trade.direction)}</td>
          <td>${outcomeBadge(trade.tradeOutcome)}</td>
          <td class="${trade.netPnl >= 0 ? "profit" : "loss"}">${currency(trade.netPnl)}</td>
          <td style="font-family:var(--font-mono)">${trade.realizedR.toFixed(2)}R</td>
          <td><div class="row-actions">
            <button class="row-btn" data-open="${trade.id}" title="View">↗</button>
            <button class="row-btn del" data-delete="${trade.id}" title="Delete">✕</button>
          </div></td>
        </tr>
      `;
    }).join("") : `<tr><td colspan="8"><div class="empty-state">No trades match the filter. Load sample data or log a trade.</div></td></tr>`;

    $$("#tradeRows tr[data-trade-id]").forEach(row => {
      row.addEventListener("dblclick", () => openTradeDetail(row.dataset.tradeId));
    });
    $$("#tradeRows .row-btn[data-open]").forEach(btn => {
      btn.addEventListener("click", e => { e.stopPropagation(); openTradeDetail(btn.dataset.open); });
    });
    $$("#tradeRows .row-btn[data-delete]").forEach(btn => {
      btn.addEventListener("click", e => {
        e.stopPropagation();
        if (!confirm("Delete this trade?")) return;
        commitState();
        state.trades = state.trades.filter(t => t.id !== btn.dataset.delete);
        saveState(); renderAll(); toast("Trade deleted.");
      });
    });

    const countEl = $("#blotterCount");
    const pagesEl = $("#blotterPages");
    if (countEl) countEl.textContent = `${total} trade${total !== 1 ? "s" : ""}`;
    if (pagesEl) {
      const totalPages = Math.ceil(total / BLOTTER_PAGE_SIZE);
      if (totalPages <= 1) { pagesEl.innerHTML = ""; return; }
      pagesEl.innerHTML = `
        <button class="page-btn" id="pgPrev" ${blotterPage === 0 ? "disabled" : ""}>‹ Prev</button>
        <span style="padding:0 8px;font-size:11px;color:var(--text-3);font-family:var(--font-mono)">${blotterPage + 1} / ${totalPages}</span>
        <button class="page-btn" id="pgNext" ${blotterPage >= totalPages - 1 ? "disabled" : ""}>Next ›</button>
      `;
      $("#pgPrev")?.addEventListener("click", () => { blotterPage--; renderTrades(); });
      $("#pgNext")?.addEventListener("click", () => { blotterPage++; renderTrades(); });
    }
  };
}

// ── Override openEditTrade to include new fields ──────────────────────────────
const _origOpenEditTrade = openEditTrade;
openEditTrade = function(trade) {
  const form = $("#editTradeForm");
  const fields = ["id","symbol","direction","date","session","entryPrice","exitPrice","stopPrice","targetPrice",
    "quantity","fees","mae","mfe","tradeOutcome","grossPnlManual","emotion","discipline","checklistScore",
    "tags","mistakeTags","thesis","executionNarrative","managementNarrative","lesson"];
  fields.forEach(key => {
    const el = form?.elements[key];
    if (!el) return;
    const val = Array.isArray(trade[key]) ? trade[key].join(", ") : trade[key] ?? "";
    el.value = val;
  });
  $("#editDialog").showModal();
};

// ── Init all v3 bindings ──────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  setTimeout(() => {
    bindAIv3();
    bindNewsv3();
    bindExportsv3();
    bindDashAccountSelect();
    patchRenderTradesV3();
    renderDashAccountSelect();
    // Show welcome message in AI chat
    const hist = $("#aiChatHistory");
    if (hist && !hist.querySelector(".ai-msg")) {
      hist.innerHTML = `<div class="empty-state">Select an analysis mode on the left, then ask a question — or click <strong>Analyze Journal</strong> for a full performance review. Supports Gemini, OpenAI, Claude, and custom endpoints.</div>`;
    }
    renderAll();
  }, 100);
});
