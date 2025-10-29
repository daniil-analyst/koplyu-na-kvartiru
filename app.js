const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const ruMoney = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 });
const ruNum = new Intl.NumberFormat('ru-RU');

let form, inputs, kpis, tableBody, chart, btnExport, btnReset, yearEl, themeToggle;

function initDOM() {
  form = $('#calcForm');
  inputs = {
    targetPrice: $('#targetPrice'),
    initialSavings: $('#initialSavings'),
    monthlyContribution: $('#monthlyContribution'),
    annualYield: $('#annualYield'),
    annualInflation: $('#annualInflation'),
    maxYears: $('#maxYears'),
    startDate: $('#startDate'),
  };

  kpis = $('#kpis');
  tableBody = $('#scheduleTable tbody');
  chart = $('#chart');
  btnExport = $('#btnExport');
  btnReset = $('#btnReset');
  yearEl = $('#year');
  themeToggle = $('#themeToggle');

  if (yearEl) yearEl.textContent = new Date().getFullYear();
}

// Theme persistence
const THEME_KEY = 'aptcalc_theme_v1';
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
}

function initTheme() {
  const stored = localStorage.getItem(THEME_KEY);
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(stored || (prefersDark ? 'dark' : 'light'));
}

function setupThemeToggle() {
  if (!themeToggle) return;
  themeToggle.addEventListener('click', () => {
    const current = document.documentElement.dataset.theme;
    const next = current === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
  });
}

// Initialize after DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    initDOM();
    initTheme();
    setupThemeToggle();
    initApp();
  });
} else {
  initDOM();
  initTheme();
  setupThemeToggle();
  initApp();
}

// Storage
const STORAGE_KEY = 'aptcalc_state_v1';
function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function setInputs(state) {
  for (const key of Object.keys(inputs)) {
    if (state[key] !== undefined && state[key] !== null) {
      inputs[key].value = String(state[key]);
    }
  }
}

function getInputs() {
  return {
    targetPrice: +inputs.targetPrice.value || 0,
    initialSavings: +inputs.initialSavings.value || 0,
    monthlyContribution: +inputs.monthlyContribution.value || 0,
    annualYield: +inputs.annualYield.value || 0,
    annualInflation: +inputs.annualInflation.value || 0,
    maxYears: Math.min(50, Math.max(1, +inputs.maxYears.value || 30)),
    startDate: inputs.startDate.value || '',
  };
}

// Core calculation
function calculateSchedule({ targetPrice, initialSavings, monthlyContribution, annualYield, annualInflation, maxYears, startDate }) {
  const months = Math.round(maxYears * 12);
  const monthlyYield = Math.pow(1 + (annualYield || 0) / 100, 1/12) - 1;
  const monthlyInflation = Math.pow(1 + (annualInflation || 0) / 100, 1/12) - 1;

  let balance = Math.max(0, initialSavings);
  let target = Math.max(0, targetPrice);
  const start = startDate ? new Date(startDate + '-01T00:00:00') : new Date();
  start.setDate(1);

  const rows = [];
  let reachedIndex = -1;
  for (let i = 0; i <= months; i++) {
    const date = new Date(start);
    date.setMonth(start.getMonth() + i);

    if (i > 0) {
      balance = balance * (1 + monthlyYield) + monthlyContribution;
      target = target * (1 + monthlyInflation);
    }

    const income = i === 0 ? 0 : balance * monthlyYield;
    rows.push({
      i,
      date,
      balance,
      monthlyContribution: i === 0 ? 0 : monthlyContribution,
      income,
      target,
    });

    if (reachedIndex === -1 && balance >= target) {
      reachedIndex = i;
    }
  }

  return { rows, reachedIndex };
}

function kpi(label, value, hint) {
  const el = document.createElement('div');
  el.className = 'kpi';
  el.innerHTML = `<div class="label">${label}</div><div class="value">${value}</div>${hint ? `<div class="hint">${hint}</div>` : ''}`;
  return el;
}

function renderKpis(state, result) {
  const { rows, reachedIndex } = result;
  const last = rows[rows.length - 1];
  const reachStr = reachedIndex >= 0 ? `${reachedIndex} мес` : 'не достигнута';
  const reachDate = reachedIndex >= 0 ? rows[reachedIndex].date.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }) : '—';

  kpis.innerHTML = '';
  kpis.append(
    kpi('Текущая стоимость цели', ruMoney.format(rows[0].target), `растет с инфляцией: ${state.annualInflation || 0}%/год`),
    kpi('Баланс через 1 год', ruMoney.format(rows[Math.min(12, rows.length - 1)].balance), ''),
    kpi('Срок достижения', reachStr, reachDate),
    kpi('Баланс через горизонт', ruMoney.format(last.balance), `цель к тому времени: ${ruMoney.format(last.target)}`),
  );
}

function renderTable(rows) {
  const fragment = document.createDocumentFragment();
  tableBody.innerHTML = '';
  for (const r of rows) {
    const tr = document.createElement('tr');
    const monthLabel = r.date.toLocaleDateString('ru-RU', { month: 'short', year: 'numeric' });
    tr.innerHTML = `
      <td>${r.i} (${monthLabel})</td>
      <td>${ruMoney.format(r.balance)}</td>
      <td>${ruMoney.format(r.monthlyContribution)}</td>
      <td>${ruMoney.format(r.income)}</td>
      <td>${ruMoney.format(r.target)}</td>
    `;
    fragment.appendChild(tr);
  }
  tableBody.appendChild(fragment);
}

function renderChart(rows) {
  const width = 800, height = 300, pad = 32;
  chart.setAttribute('viewBox', `0 0 ${width} ${height}`);
  chart.innerHTML = '';

  const maxY = Math.max(...rows.map(r => Math.max(r.balance, r.target))) * 1.05 || 1;
  const x = (i) => pad + (i / (rows.length - 1)) * (width - pad * 2);
  const y = (v) => height - pad - (v / maxY) * (height - pad * 2);

  function pathFor(key) {
    let d = '';
    rows.forEach((r, i) => {
      const cmd = i === 0 ? 'M' : 'L';
      d += `${cmd}${x(i)},${y(r[key])}`;
    });
    return d;
  }

  const grid = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  grid.setAttribute('stroke', 'rgba(255,255,255,0.08)');
  grid.setAttribute('stroke-width', '1');
  for (let i = 0; i <= 4; i++) {
    const gy = pad + i * (height - pad * 2) / 4;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', String(pad));
    line.setAttribute('x2', String(width - pad));
    line.setAttribute('y1', String(gy));
    line.setAttribute('y2', String(gy));
    grid.appendChild(line);
  }
  chart.appendChild(grid);

  const targetPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  targetPath.setAttribute('d', pathFor('target'));
  targetPath.setAttribute('fill', 'none');
  targetPath.setAttribute('stroke', 'rgba(245,158,11,0.9)');
  targetPath.setAttribute('stroke-width', '2.5');

  const balancePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  balancePath.setAttribute('d', pathFor('balance'));
  balancePath.setAttribute('fill', 'none');
  balancePath.setAttribute('stroke', 'rgba(96,165,250,1)');
  balancePath.setAttribute('stroke-width', '2.5');

  const fillPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  fillPath.setAttribute('d', `${pathFor('balance')} L ${x(rows.length - 1)},${y(0)} L ${x(0)},${y(0)} Z`);
  fillPath.setAttribute('fill', 'url(#grad)');
  fillPath.setAttribute('opacity', '0.25');

  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  const grad = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
  grad.setAttribute('id', 'grad');
  grad.setAttribute('x1', '0'); grad.setAttribute('x2', '0'); grad.setAttribute('y1', '0'); grad.setAttribute('y2', '1');
  const stop1 = document.createElementNS('http://www.w3.org/2000/svg', 'stop'); stop1.setAttribute('offset', '0%'); stop1.setAttribute('stop-color', 'rgba(96,165,250,0.6)');
  const stop2 = document.createElementNS('http://www.w3.org/2000/svg', 'stop'); stop2.setAttribute('offset', '100%'); stop2.setAttribute('stop-color', 'rgba(96,165,250,0)');
  grad.append(stop1, stop2);
  defs.appendChild(grad);
  chart.appendChild(defs);

  chart.appendChild(fillPath);
  chart.appendChild(targetPath);
  chart.appendChild(balancePath);

  // Cursor elements (crosshair + markers)
  const cursorGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  const vline = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  vline.setAttribute('y1', String(pad));
  vline.setAttribute('y2', String(height - pad));
  vline.setAttribute('stroke', 'rgba(255,255,255,0.35)');
  vline.setAttribute('stroke-dasharray', '4 4');
  vline.setAttribute('visibility', 'hidden');

  const dotBal = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  dotBal.setAttribute('r', '4');
  dotBal.setAttribute('fill', 'rgba(96,165,250,1)');
  dotBal.setAttribute('stroke', '#fff');
  dotBal.setAttribute('stroke-width', '1.2');
  dotBal.setAttribute('visibility', 'hidden');

  const dotTar = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  dotTar.setAttribute('r', '4');
  dotTar.setAttribute('fill', 'rgba(245,158,11,0.95)');
  dotTar.setAttribute('stroke', '#fff');
  dotTar.setAttribute('stroke-width', '1.2');
  dotTar.setAttribute('visibility', 'hidden');

  cursorGroup.append(vline, dotBal, dotTar);
  chart.appendChild(cursorGroup);

  // Tooltip overlay element (HTML)
  let tooltip = document.querySelector('.tooltip');
  if (!tooltip) {
    tooltip = document.createElement('div');
    tooltip.className = 'tooltip';
    tooltip.style.visibility = 'hidden';
    chart.parentElement.appendChild(tooltip);
  }

  function updateTooltip(idx, clientX, clientY) {
    const r = rows[idx];
    const month = r.date.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
    const diff = r.balance - r.target;
    tooltip.innerHTML = `
      <div class="title">${idx} • ${month}</div>
      <div class="row"><span class="dot" style="background: rgba(96,165,250,1)"></span> Баланс: <b>${ruMoney.format(r.balance)}</b></div>
      <div class="row"><span class="dot" style="background: rgba(245,158,11,0.95)"></span> Цель: <b>${ruMoney.format(r.target)}</b></div>
      <div class="row">Δ: <b style="color:${diff>=0?'#22c55e':'#ef4444'}">${ruMoney.format(diff)}</b></div>
    `;
    const wrap = chart.parentElement.getBoundingClientRect();
    const xPos = Math.min(Math.max(clientX - wrap.left, 8), wrap.width - 8);
    const yPos = Math.min(Math.max(clientY - wrap.top, 8), wrap.height - 8);
    tooltip.style.left = xPos + 'px';
    tooltip.style.top = yPos + 'px';
  }

  function showAtClient(clientX, clientY) {
    const rect = chart.getBoundingClientRect();
    const localX = clientX - rect.left;
    const t = (localX - pad) / (rect.width - pad * 2);
    const idx = Math.max(0, Math.min(rows.length - 1, Math.round(t * (rows.length - 1))));
    const cx = x(idx);
    const cyBal = y(rows[idx].balance);
    const cyTar = y(rows[idx].target);

    vline.setAttribute('x1', String(cx));
    vline.setAttribute('x2', String(cx));
    dotBal.setAttribute('cx', String(cx));
    dotBal.setAttribute('cy', String(cyBal));
    dotTar.setAttribute('cx', String(cx));
    dotTar.setAttribute('cy', String(cyTar));

    vline.setAttribute('visibility', 'visible');
    dotBal.setAttribute('visibility', 'visible');
    dotTar.setAttribute('visibility', 'visible');
    tooltip.style.visibility = 'visible';
    updateTooltip(idx, clientX, clientY);
  }

  function hideTooltip() {
    vline.setAttribute('visibility', 'hidden');
    dotBal.setAttribute('visibility', 'hidden');
    dotTar.setAttribute('visibility', 'hidden');
    tooltip.style.visibility = 'hidden';
  }

  // Events
  chart.addEventListener('mousemove', (e) => showAtClient(e.clientX, e.clientY));
  chart.addEventListener('mouseleave', hideTooltip);
}

function exportCSV(rows) {
  const header = ['Месяц','Дата','Баланс','Взнос','Доход','Цена цели'];
  const lines = [header.join(',')];
  for (const r of rows) {
    const dateStr = r.date.toISOString().slice(0,10);
    lines.push([
      r.i,
      dateStr,
      Math.round(r.balance),
      Math.round(r.monthlyContribution),
      Math.round(r.income),
      Math.round(r.target),
    ].join(','));
  }
  const blob = new Blob(["\uFEFF" + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'schedule.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function validate(state) {
  const errors = [];
  if (!state.targetPrice || state.targetPrice <= 0) errors.push('Укажите стоимость квартиры');
  if (!state.monthlyContribution || state.monthlyContribution <= 0) errors.push('Укажите ежемесячный взнос');
  if (state.initialSavings < 0) errors.push('Начальные сбережения не могут быть отрицательными');
  return errors;
}

function run() {
  if (!form || !kpis || !chart || !tableBody) {
    console.error('Required DOM elements not found');
    return;
  }

  const state = getInputs();
  saveState(state);
  const errors = validate(state);
  if (errors.length) {
    alert(errors.join('\n'));
    return;
  }
  const result = calculateSchedule(state);
  renderKpis(state, result);
  renderChart(result.rows);
  renderTable(result.rows);

  if (btnExport) {
    btnExport.onclick = () => exportCSV(result.rows);
  }
}

function initApp() {
  if (!form || !inputs.targetPrice) {
    console.error('DOM elements not found');
    return;
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); run(); });

  // Auto-recalculate on input change
  Object.values(inputs).forEach(input => {
    if (!input) return;
    input.addEventListener('input', () => {
      clearTimeout(input._timer);
      input._timer = setTimeout(() => run(), 500);
    });
    input.addEventListener('change', run);
  });

  if (btnReset) {
    btnReset.addEventListener('click', () => {
      form.reset();
      localStorage.removeItem(STORAGE_KEY);
      // Reset to defaults
      const defaults = {
        targetPrice: 12000000,
        initialSavings: 1500000,
        monthlyContribution: 120000,
        annualYield: 8,
        annualInflation: 6,
        maxYears: 20,
        startDate: new Date().toISOString().slice(0,7),
      };
      setInputs(defaults);
      run();
    });
  }

  // Initialize defaults
  const saved = loadState();
  const defaults = {
    targetPrice: 12000000,
    initialSavings: 1500000,
    monthlyContribution: 120000,
    annualYield: 8,
    annualInflation: 6,
    maxYears: 20,
    startDate: new Date().toISOString().slice(0,7),
  };
  
  // Set defaults if no saved state
  const stateToUse = saved || defaults;
  
  // Ensure startDate is set if not in saved state
  if (!stateToUse.startDate) {
    stateToUse.startDate = defaults.startDate;
  }
  
  setInputs(stateToUse);
  run();
}

// PWA registration
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}


