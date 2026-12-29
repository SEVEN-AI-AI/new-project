/**
 * 美客多广告管理系统 - 前端逻辑
 * 视图切换、API调用、Dashboard、SKU明细、周报分析、数据管理
 */

const $ = (s, p = document) => p.querySelector(s);
const $$ = (s, p = document) => [...p.querySelectorAll(s)];



const profitColor=n=>n>0?'#087646':n<0?'#c42739':'inherit';
const profitColumns = [
  ['日期','date'],['店铺','store'],['图片','photo'],['SKU','sku'],['订单量','orders'],
  ['GMV','gmv'],['单品利润','unit'],['总利润','total_profit'],['广告花费','ad_spend'],['盈亏','net_profit']
].map(([label,key],i)=>({label,render:r=>{
  if(key==='photo')return listing.photoCell(r);
  const value=r[key];
  const text=value==null?(key==='unit'?erpData.escape(r.reason||'—'):'—'):i<4?erpData.escape(value):i===4?Utils.fmtNum(value):Number(value).toFixed(2);
  const attrs=key==='unit'&&r.basis?' title="'+erpData.escape(r.basis)+'"':key==='net_profit'?' style="font-weight:700;color:'+profitColor(value)+'"':
    key==='total_profit'&&r.quantity!=null?' title="按 '+r.orders+' 笔订单计算"':'';
  return '<td'+attrs+'>'+text+'</td>';
}}));

const detailColumns = [
  { label: '\u65e5\u671f', render: r => `<td><strong>${Utils.fmtDate(r.date)}</strong></td>` },
  { label: '\u66dd\u5149', className: 'num-cell', render: r => `<td class="num-cell editable" data-field="impressions"><span class="cell-value">${Utils.fmtNum(r.impressions)}</span></td>` },
  { label: '\u70b9\u51fb', className: 'num-cell', render: r => `<td class="num-cell editable" data-field="clicks"><span class="cell-value">${Utils.fmtNum(r.clicks)}</span></td>` },
  { label: '\u70b9\u51fb\u7387', className: 'num-cell calc-cell', render: r => `<td class="num-cell calc-cell metric-cell good-metric">${Utils.fmtPct(Utils.calcCTR(r.clicks, r.impressions))}</td>` },
  { label: '\u8f6c\u5316\u7387', className: 'num-cell calc-cell', render: r => `<td class="num-cell calc-cell metric-cell good-metric">${Utils.fmtPct(Utils.calcCVR(r.ad_sales, r.clicks))}</td>` },
  { label: 'CPC(USD)', className: 'num-cell', render: r => `<td class="num-cell editable" data-field="cpc_usd"><span class="cell-value">${Number(r.cpc_usd || 0).toFixed(4)}</span></td>` },
  { label: 'CPC(RMB)', className: 'num-cell calc-cell', render: r => `<td class="num-cell calc-cell">${Utils.calcCpcRmb(r.cpc_usd).toFixed(4)}</td>` },
  { label: '\u9884\u7b97', className: 'num-cell', render: r => `<td class="num-cell editable" data-field="budget_usd"><span class="cell-value">${r.budget_usd || '0'}</span></td>` },
  { label: '\u81ea\u7136\u9500\u91cf', className: 'num-cell', render: r => `<td class="num-cell editable" data-field="organic_sales"><span class="cell-value">${Utils.fmtNum(r.organic_sales)}</span></td>` },
  { label: '\u5e7f\u544a\u9500\u91cf', className: 'num-cell', render: r => `<td class="num-cell editable" data-field="ad_sales"><span class="cell-value">${Utils.fmtNum(r.ad_sales)}</span></td>` },
  { label: '\u82b1\u8d39(US)', className: 'num-cell', render: r => `<td class="num-cell editable" data-field="spend"><span class="cell-value">${Number(r.spend || 0).toFixed(4)}</span></td>` },
  { label: '\u6536\u5165(US)', className: 'num-cell', render: r => `<td class="num-cell editable" data-field="revenue"><span class="cell-value">${Number(r.revenue || 0).toFixed(2)}</span></td>` },
  { label: 'ACOS', className: 'num-cell calc-cell', render: r => { const acos = Utils.calcACOS(r.spend, r.revenue); return `<td class="num-cell calc-cell metric-cell ${acos > 0.3 ? 'bad-metric' : 'good-metric'}">${Utils.fmtPct(acos)}</td>`; } },
  { label: '\u95ee\u9898', className: 'text-cell', render: r => `<td class="text-cell editable" data-field="problem"><span class="cell-value">${erpData.escape(r.problem)}</span></td>` },
  { label: '\u8c03\u6574\u52a8\u4f5c', className: 'text-cell', render: r => `<td class="text-cell editable" data-field="action"><span class="cell-value">${erpData.escape(r.action)}</span></td>` },
  { label: '\u8fd0\u8425\u611f\u53d7', className: 'text-cell', render: r => `<td class="text-cell editable" data-field="note"><span class="cell-value">${erpData.escape(r.note)}</span></td>` },
];
const renderTableHead = (columns) => `<thead><tr>${columns.map(col => `<th${col.className ? ` class="${col.className}"` : ''}>${col.label}</th>`).join('')}</tr></thead>`;
const renderTableRow = (columns, row, attrs = '') => `<tr${attrs}>${columns.map(col => col.render(row)).join('')}</tr>`;
/* ═══════════════════════════════════════════════════════
   工具函数
   ═══════════════════════════════════════════════════════ */
const Utils = {
  // 数字格式化
  fmtNum(n, d = 0) {
    if (n == null || isNaN(n)) return '-';
    return Number(n).toLocaleString('zh-CN', { maximumFractionDigits: d });
  },

  fmtMoney(n, prefix = 'US$') {
    if (n == null || isNaN(n)) return '-';
    return `${prefix}${Number(n).toFixed(2)}`;
  },

  fmtPct(n) {
    if (n == null || isNaN(n)) return '-';
    return `${(Number(n) * 100).toFixed(2)}%`;
  },

  // 日期格式化 YYYY-MM-DD → M.D
  fmtDate(d) {
    if (!d) return '-';
    const parts = d.split('-');
    return `${parseInt(parts[1])}.${parseInt(parts[2])}`;
  },

  // 日期格式化 YYYY-MM-DD → YYYY年M月D日
  fmtDateFull(d) {
    if (!d) return '-';
    const parts = d.split('-');
    return `${parts[0]}年${parseInt(parts[1])}月${parseInt(parts[2])}日`;
  },

  // 月份格式化 YYYY-MM → YYYY.M
  fmtMonth(m) {
    if (!m) return '-';
    const parts = m.split('-');
    return `${parts[0]}.${parseInt(parts[1])}`;
  },

  toDate(d) {
    if (!d) return null;
    const [y, m, day] = d.split('-').map(Number);
    return new Date(y, m - 1, day);
  },

  isoDate(date) {
    if (!date) return '';
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  },

  addDays(date, days) {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
  },

  endOfMonth(month) {
    if (!month) return '';
    const [y, m] = month.split('-').map(Number);
    return Utils.isoDate(new Date(y, m, 0));
  },

  mexicoToday() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Mexico_City',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date()).reduce((acc, part) => {
      acc[part.type] = part.value;
      return acc;
    }, {});
    return `${parts.year}-${parts.month}-${parts.day}`;
  },


  // 计算列
  calcCTR(clicks, impressions) {
    return impressions > 0 ? clicks / impressions : 0;
  },

  calcCVR(adSales, clicks) {
    return clicks > 0 ? adSales / clicks : 0;
  },

  calcCpcRmb(cpcUsd) {
    return cpcUsd * 0.38;
  },

  calcACOS(spend, revenue) {
    return revenue > 0 ? spend / revenue : 0;
  },

  // 数组求和
  sum(arr, key) {
    return arr.map(r => Number(r[key] || 0)).reduce((a, b) => a + b, 0);
  }
};

/* ═══════════════════════════════════════════════════════
   API封装
   ═══════════════════════════════════════════════════════ */
const { get: apiGet, put: apiPut, post: apiPost, post: apiPostForm, remove: apiDelete } = erpData;
async function createMonthTab(owner) {
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const month = prompt('Input month, format YYYY-MM', App.state.currentMonth || defaultMonth);
  if (!month) return;
  const clean = month.trim();
  if (!/^\d{4}-\d{2}$/.test(clean)) {
    showToast('Month format must be YYYY-MM', 'error');
    return;
  }
  const res = await apiPost('/ads/months', { month: clean });
  if (res.error) {
    showToast(res.error, 'error');
    return;
  }
  App.state.currentMonth = clean;
  await App.loadMetadata();
  await App.loadAllData();
  owner.render();
  showToast(`Created ${Utils.fmtMonth(clean)}`, 'success');
}

async function deleteCurrentMonthTab(owner) {
  const month = App.state.currentMonth;
  if (!month) {
    showToast('Select a month first', 'error');
    return;
  }
  if (!confirm(`Delete ${Utils.fmtMonth(month)}? Daily data and weekly summaries for this month will also be deleted.`)) return;
  const res = await apiDelete(`/ads/months/${month}`);
  if (res.error) {
    showToast(res.error, 'error');
    return;
  }
  await App.loadMetadata();
  await App.loadAllData();
  App.state.currentMonth = App.state.months[App.state.months.length - 1] || '';
  owner.render();
  showToast(`Deleted ${Utils.fmtMonth(month)}`, 'success');
}


async function createSku(owner) {
  const sku = prompt('\u8bf7\u8f93\u5165\u65b0\u589e\u578b\u53f7');
  if (!sku || !sku.trim()) return;
  const res = await apiPost('/ads/skus', { sku: sku.trim() });
  if (res.error) {
    showToast(res.error, 'error');
    return;
  }
  App.state.currentSku = res.sku;
  await App.loadMetadata();
  await App.loadAllData();
  owner.render();
  showToast(`\u5df2\u65b0\u589e\u578b\u53f7\uff1a${res.sku}`, 'success');
}

async function deleteCurrentSku(owner) {
  const sku = App.state.currentSku;
  if (!sku) {
    showToast('\u8bf7\u5148\u9009\u62e9\u578b\u53f7', 'error');
    return;
  }
  if (!confirm(`\u786e\u5b9a\u5220\u9664\u578b\u53f7 ${sku}\uff1f\u8be5\u578b\u53f7\u5e7f\u544a\u6570\u636e\u3001\u5468\u62a5\u548c\u76c8\u5229\u6570\u636e\u90fd\u4f1a\u5220\u9664\u3002`)) return;
  const res = await apiDelete(`/ads/skus/${encodeURIComponent(sku)}`);
  if (res.error) {
    showToast(res.error, 'error');
    return;
  }
  await App.loadMetadata();
  App.state.currentSku = App.state.skus[0] || '';
  await App.loadAllData();
  owner.render();
  showToast(`\u5df2\u5220\u9664\u578b\u53f7\uff1a${sku}`, 'success');
}

function renderSkuTabs(containerId, owner, actions = false) {
  const container = $(`#${containerId}`);
  if (!container) return;
  const skus = App.state.skus;

  if (owner.multiSku) {
    const selected = App.getSelectedSkus();
    const isAll = selected.length === skus.length;
    container.innerHTML = `<div class="selection-summary">${isAll ? '\u5168\u90e8SKU' : `\u5df2\u9009\u62e9 ${selected.length}/${skus.length || 0} SKU`}</div>`;
    return;
  }

  const actionHtml = actions ? `
    <button class="tab-btn month-action" data-sku-action="add">+ \u578b\u53f7</button>
    <button class="tab-btn month-action danger" data-sku-action="delete">\u5220\u9664\u578b\u53f7</button>` : '';

  container.innerHTML = `<label class="field-select"><span>\u578b\u53f7</span><select class="tab-select" data-sku-select aria-label="SKU">
    ${skus.map(s => `<option value="${s}" ${s === App.state.currentSku ? 'selected' : ''}>${s}</option>`).join('')}
  </select></label>${actionHtml}`;

  const select = container.querySelector('[data-sku-select]');
  select?.addEventListener('change', () => {
    App.state.currentSku = select.value;
    App.syncGlobalSkuSelection([select.value]);
    owner.render();
  });

  const addBtn = container.querySelector('[data-sku-action="add"]');
  const deleteBtn = container.querySelector('[data-sku-action="delete"]');
  if (addBtn) addBtn.addEventListener('click', () => createSku(owner));
  if (deleteBtn) deleteBtn.addEventListener('click', () => deleteCurrentSku(owner));
}

function renderMonthTabs(containerId, owner, actions = true) {
  const container = $(`#${containerId}`);
  if (!container) return;
  const months = App.state.months;
  const actionHtml = actions ? `
    <button class="tab-btn month-action" data-month-action="add">+ Month</button>
    <button class="tab-btn month-action danger" data-month-action="delete">Delete Month</button>` : '';

  container.innerHTML = `<label class="field-select"><span>\u6708\u4efd</span><select class="tab-select" data-month-select aria-label="Month">
    ${months.map(m => `<option value="${m}" ${m === App.state.currentMonth ? 'selected' : ''}>${Utils.fmtMonth(m)}</option>`).join('')}
  </select></label>${actionHtml}`;

  const select = container.querySelector('[data-month-select]');
  select?.addEventListener('change', () => {
    App.state.currentMonth = select.value;
    App.syncGlobalMonth(select.value);
    owner.render();
  });

  const addBtn = container.querySelector('[data-month-action="add"]');
  const deleteBtn = container.querySelector('[data-month-action="delete"]');
  if (addBtn) addBtn.addEventListener('click', () => createMonthTab(owner));
  if (deleteBtn) deleteBtn.addEventListener('click', () => deleteCurrentMonthTab(owner));
}

/* Toast */
function showToast(msg, type = '') {
  const toast = $('#toast');
  toast.textContent = msg;
  toast.className = `toast ${type}`;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 3000);
}

/* ═══════════════════════════════════════════════════════
   主应用
   ═══════════════════════════════════════════════════════ */
const App = {
  state: {
    currentView: 'ad-dashboard',
    skus: [],
    stores: [],
    months: [],
    allData: [],
    currentSku: '',
    currentStore: '',
    currentMonth: '',
    selectedSkus: [],
    dateRangeMode: '7',
    customStart: '',
    customEnd: '',
  },

  titles: {
    'ad-dashboard': '商品指标',
    'ad-profit': '盈利表',
    'ad-detail': '单品广告诊断',
    'ad-weekly': '周报分析',
  },

  async init() {
    this.bindNav();
    this.bindGlobalFilters();
    this.bindRefresh();
    this.updateTime();
    setInterval(() => this.updateTime(), 60000);
    await this.loadMetadata();
    await this.loadAllData();
    this.applyViewDefaultRange(this.state.currentView);
    this.renderCurrentView();
  },

  updateTime() {
    const now = new Date();
    const options = { month: 'long', day: 'numeric', weekday: 'long' };
    $('#header-time').textContent = now.toLocaleDateString('zh-CN', options);
  },

  bindNav() {
    $$('.nav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const view = btn.dataset.view;
        if (view === this.state.currentView) return;
        $$('.nav-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        $$('.view').forEach(v => v.classList.remove('active'));
        $(`#${view}`).classList.add('active');
        $('#view-title').textContent = this.titles[view] || '';
        this.state.currentView = view;
        this.applyViewDefaultRange(view);
        this.renderCurrentView();
      });
    });
  },

  applyViewDefaultRange(view) {
    const defaultRange = view === 'ad-dashboard' ? '7' : (view === 'ad-profit' ? 'today' : null);
    if (!defaultRange) return;
    const day=new URLSearchParams(location.search).get('day');
    this.defaultProfitMonth=view==='ad-profit'&&!day;
    if(view==='ad-profit'&&/^\d{4}-\d{2}-\d{2}$/.test(day)){
      $('#filter-range').value=this.state.dateRangeMode='custom';
      $('#filter-start').value=$('#filter-end').value=day;
      this.toggleCustomDates();return;
    }
    this.state.dateRangeMode = defaultRange;
    const rangeSelect = $('#filter-range');
    if (rangeSelect) rangeSelect.value = defaultRange;
    this.toggleCustomDates();
  },
  bindGlobalFilters() {
    const storeSelect = $('#filter-store');
    const skuSelect = $('#filter-sku');
    const rangeSelect = $('#filter-range');
    const monthSelect = $('#filter-month');
    const startInput = $('#filter-start');
    const endInput = $('#filter-end');

    storeSelect?.addEventListener('change', () => {
      this.state.currentStore = storeSelect.value;
      this.renderCurrentView();
    });

    skuSelect?.addEventListener('change', () => {
      const selected = skuSelect.value && skuSelect.value !== '__all__' ? [skuSelect.value] : [];
      this.state.selectedSkus = selected;
      if (selected.length === 1) this.state.currentSku = selected[0];
      this.syncGlobalSkuSelection(selected);
      this.renderCurrentView();
    });

    rangeSelect?.addEventListener('change', () => {
      this.state.dateRangeMode = rangeSelect.value;
      this.toggleCustomDates();
      this.renderCurrentView();
    });

    [startInput, endInput].filter(Boolean).forEach(input => input.addEventListener('change', () => {
      this.state.customStart = startInput?.value || '';
      this.state.customEnd = endInput?.value || '';
      this.renderCurrentView();
    }));

    monthSelect?.addEventListener('change', () => {
      this.state.currentMonth = monthSelect.value || this.state.currentMonth;
      if (rangeSelect && rangeSelect.value !== 'month') {
        rangeSelect.value = 'month';
        this.state.dateRangeMode = 'month';
        this.toggleCustomDates();
      }
      this.renderCurrentView();
    });
  },

  toggleCustomDates() {
    const isCustom = ($('#filter-range')?.value || this.state.dateRangeMode) === 'custom';
    $('#filter-start')?.toggleAttribute('hidden', !isCustom);
    $('#filter-end')?.toggleAttribute('hidden', !isCustom);
  },

  bindRefresh() {
    $('#refresh-data').addEventListener('click', async () => {
      showToast('正在刷新数据...');
      await this.loadAllData();
      this.renderCurrentView();
      showToast('数据已刷新', 'success');
    });
  },

  async loadMetadata() {
    this.state.skus = await apiGet('/ads/skus');
    this.state.months = await apiGet('/ads/months');
    const skuSelect = $('#filter-sku');
    const selected = new Set(this.state.selectedSkus);
    skuSelect.innerHTML = `<option value="__all__" ${selected.size ? '' : 'selected'}>\u5168\u90e8SKU</option>` + this.state.skus.map(s =>
      `<option value="${s}" ${selected.has(s) ? 'selected' : ''}>${s}</option>`
    ).join('');
    const monthSelect = $('#filter-month');
    monthSelect.innerHTML = '<option value="">全部月份</option>' + this.state.months.map(m =>
      `<option value="${m}">${Utils.fmtMonth(m)}</option>`
    ).join('');
    if (this.state.currentMonth) monthSelect.value = this.state.currentMonth;
    this.toggleCustomDates();
  },

  async loadAllData() {
    this.state.allData = await apiGet('/ads');
    this.populateStoreFilter();
    if (this.state.months.length && !this.state.currentMonth) {
      this.state.currentMonth = this.state.months[this.state.months.length - 1];
      const monthSelect = $('#filter-month');
      if (monthSelect) monthSelect.value = this.state.currentMonth;
    }
    if (this.state.skus.length && (!this.state.currentSku || !this.state.skus.includes(this.state.currentSku))) {
      this.state.currentSku = this.state.skus[0];
    }
  },

  getRowStore(row) {
    return row.store || row.shop || row.store_name || row.shop_name || row.account || '\u9ed8\u8ba4\u5e97\u94fa';
  },

  populateStoreFilter() {
    const storeSelect = $('#filter-store');
    if (!storeSelect) return;
    this.state.stores = shopDirectory.names();
    storeSelect.innerHTML = '<option value="">\u5168\u90e8\u5e97\u94fa</option>' + this.state.stores.map(store =>
      `<option value="${escapeHtml(store)}">${escapeHtml(store)}</option>`
    ).join('');
    storeSelect.value = this.state.currentStore || '';
  },

  getSelectedSkus() {
    const value = $('#filter-sku')?.value;
    return value && value !== '__all__' ? [value] : this.state.skus.slice();
  },

  syncGlobalSkuSelection(skus) {
    this.state.selectedSkus = skus.filter(Boolean).filter(v => v !== '__all__');
    const select = $('#filter-sku');
    if (select) select.value = this.state.selectedSkus[0] || '__all__';
  },

  syncGlobalMonth(month) {
    this.state.currentMonth = month;
    const rangeSelect = $('#filter-range');
    const monthSelect = $('#filter-month');
    if (rangeSelect) rangeSelect.value = 'month';
    if (monthSelect) monthSelect.value = month;
    this.state.dateRangeMode = 'month';
    this.toggleCustomDates();
  },

  getEffectiveTodayDate() {
    const mexicoToday = Utils.mexicoToday();
    const dates = [...new Set(this.state.allData.map(r => r.date).filter(Boolean))].sort();
    if (dates.includes(mexicoToday)) return mexicoToday;
    const latestAvailable = [...dates].reverse().find(date => date <= mexicoToday);
    return latestAvailable || dates[dates.length - 1] || mexicoToday;
  },

  getDateBounds(monthOverride) {
    const mode = $('#filter-range')?.value || this.state.dateRangeMode || 'month';
    if (mode === 'custom') {
      const start = $('#filter-start')?.value || this.state.customStart;
      const end = $('#filter-end')?.value || this.state.customEnd;
      return { start, end };
    }
    const effectiveToday = this.getEffectiveTodayDate();
    if (mode === 'today') return { start: effectiveToday, end: effectiveToday };
    if (['7', '15', '30', 'recent30'].includes(mode)) {
      const days = mode === 'recent30' ? 30 : Number(mode);
      const start = Utils.isoDate(Utils.addDays(Utils.toDate(effectiveToday), -(days - 1)));
      return { start, end: effectiveToday };
    }
    const month = monthOverride || $('#filter-month')?.value || this.state.currentMonth;
    if (!month) return { start: '', end: '' };
    return { start: `${month}-01`, end: Utils.endOfMonth(month) };
  },

  isDateInRange(date, monthOverride) {
    const { start, end } = this.getDateBounds(monthOverride);
    if (start && date < start) return false;
    if (end && date > end) return false;
    return true;
  },

  getFilteredData(sku, month) {
    let data = this.state.allData;
    const mode = $('#filter-range')?.value || this.state.dateRangeMode || 'month';
    const store = $('#filter-store')?.value || this.state.currentStore;
    if (store) data = data.filter(d => this.getRowStore(d) === store);
    const skuList = Array.isArray(sku) ? sku : (sku ? [sku] : this.getSelectedSkus());
    if (skuList.length && skuList.length < this.state.skus.length) data = data.filter(d => skuList.includes(d.sku));
    if (mode === 'month' && month) data = data.filter(d => d.year_month === month);
    data = data.filter(d => this.isDateInRange(d.date, month));
    return data;
  },

  renderCurrentView() {
    const view = this.state.currentView;
    const month = $('#filter-month')?.value || this.state.currentMonth;
    switch (view) {
      case 'ad-dashboard': itemMetrics(month); break;
      case 'ad-profit': Profit.render(); break;
      case 'ad-detail': window.loadAdRecords(); break;
      case 'ad-weekly': Weekly.render(); break;
    }
  }
};

const Dashboard = {
  spendTrendField: 'revenue',

  render(sku, month) {
    const data = App.getFilteredData(sku, month);

    // KPI汇总
    const totalImpressions = Utils.sum(data, 'impressions');
    const totalClicks = Utils.sum(data, 'clicks');
    const totalSpend = Utils.sum(data, 'spend');
    const totalRevenue = Utils.sum(data, 'revenue');
    const totalOrganic = Utils.sum(data, 'organic_sales');
    const totalAdSales = Utils.sum(data, 'ad_sales');
    const totalSales = totalOrganic + totalAdSales;
    const overallACOS = totalRevenue > 0 ? totalSpend / totalRevenue : 0;
    const avgCPC = totalClicks > 0 ? totalSpend / totalClicks : 0;

    // 渲染KPI
    const kpiData = [
      { icon: '&#x1F4B3;', label: '\u603b\u9500\u552e\u989d', value: Utils.fmtMoney(totalRevenue) },
      { icon: '&#x1F4B0;', label: '\u603b\u82b1\u8d39', value: Utils.fmtMoney(totalSpend), sub: `Avg CPC ${Utils.fmtMoney(avgCPC)}` },
      { icon: '&#x1F4C8;', label: 'ACOS', value: Utils.fmtPct(overallACOS), isACOS: true, good: overallACOS < 0.3 },
      { icon: '&#x1F4CA;', label: '\u603b\u66dd\u5149', value: Utils.fmtNum(totalImpressions) },
      { icon: '&#x1F5B1;', label: '\u603b\u70b9\u51fb', value: Utils.fmtNum(totalClicks), sub: `CTR ${Utils.fmtPct(Utils.calcCTR(totalClicks, totalImpressions))}` },
      { icon: '&#x1F6D2;', label: '\u603b\u9500\u91cf', value: Utils.fmtNum(totalSales), sub: `\u81ea\u7136 ${Utils.fmtNum(totalOrganic)} / \u5e7f\u544a ${Utils.fmtNum(totalAdSales)}` },
    ];

    const kpiGrid = $('#dashboard-kpis');
    kpiGrid.innerHTML = kpiData.map(k => `
      <div class="kpi ${k.isACOS ? (k.good ? 'acos-kpi' : 'acos-kpi') : ''}">
        <div class="kpi-icon">${k.icon}</div>
        <div class="kpi-copy">
          <span>${k.label}</span>
          <strong ${k.isACOS && !k.good ? 'class="danger"' : ''}>${k.value}</strong>
          ${k.sub ? `<small>${k.sub}</small>` : ''}
        </div>
      </div>
    `).join('');

    // 每日收入/花费趋势柱状图
    this.renderSkuChart('sku-spend-chart', data);
    // SKU销量对比柱状图
    this.renderSalesChart('sku-sales-chart', data);

    // 最新数据速览
    this.renderLatestTable(data);
  },

  renderSkuChart(containerId, data) {
    const container = $(`#${containerId}`);
    const field = this.spendTrendField || 'revenue';
    const metric = field === 'spend'
      ? { label: '\u82b1\u8d39', unit: 'US', className: 'spend-metric', fillClass: 'bar-fill' }
      : { label: '\u6536\u5165', unit: 'US', className: 'revenue-metric', fillClass: 'revenue-fill' };
    const byDate = {};
    data.forEach(d => { byDate[d.date] = (byDate[d.date] || 0) + Number(d[field] || 0); });
    const sorted = Object.entries(byDate).sort((a, b) => a[0].localeCompare(b[0]));
    const max = sorted.length ? Math.max(...sorted.map(([, v]) => v), 1) : 1;

    const toggleHtml = `<div class="segmented-toggle compact-toggle" role="group" aria-label="\u8d8b\u52bf\u6307\u6807\u5207\u6362">
      <button type="button" data-spend-trend="revenue" class="${field === 'revenue' ? 'active' : ''}">\u6536\u5165</button>
      <button type="button" data-spend-trend="spend" class="${field === 'spend' ? 'active' : ''}">\u82b1\u8d39</button>
    </div>`;
    const headerToggle = $('#sku-spend-toggle');
    const inlineToggle = `<div class="chart-mode-row">${toggleHtml}</div>`;
    if (headerToggle) headerToggle.innerHTML = toggleHtml;

    if (!sorted.length) {
      container.innerHTML = `${headerToggle ? '' : inlineToggle}<p style="color:var(--muted);text-align:center;padding:32px">\u6682\u65e0\u6570\u636e</p>`;
      this.bindSpendTrendToggle(headerToggle || container, data, container.id);
      return;
    }

    container.innerHTML = `${headerToggle ? '' : inlineToggle}<div class="tree-bars day-bars">${sorted.map(([date, val]) => {
      const height = Math.max(val / max * 100, 6);
      return `<div class="tree-bar-card" title="${Utils.fmtDate(date)} ${metric.label}: ${Utils.fmtNum(val, 2)} ${metric.unit}">
        <div class="tree-bar-shell"><div class="tree-bar ${metric.fillClass}" style="height:${height}%"></div></div>
        <div class="bar-value-label">
          <strong>${Utils.fmtDate(date)}</strong>
          <span class="chart-metric ${metric.className}">${Utils.fmtNum(val, 2)}</span>
        </div>
      </div>`;
    }).join('')}</div>`;
    this.bindSpendTrendToggle(headerToggle || container, data, container.id);
  },

  bindSpendTrendToggle(container, data, chartId = container.id) {
    container.querySelectorAll('[data-spend-trend]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (this.spendTrendField === btn.dataset.spendTrend) return;
        this.spendTrendField = btn.dataset.spendTrend;
        this.renderSkuChart(chartId, data);
      });
    });
  },

  renderSalesChart(containerId, data) {
    const container = $(`#${containerId}`);
    const byDate = {};
    data.forEach(d => {
      if (!byDate[d.date]) byDate[d.date] = { organic: 0, ad: 0 };
      byDate[d.date].organic += Number(d.organic_sales || 0);
      byDate[d.date].ad += Number(d.ad_sales || 0);
    });

    const sorted = Object.entries(byDate).sort((a, b) => a[0].localeCompare(b[0]));
    const max = sorted.length ? Math.max(...sorted.map(([, v]) => v.organic + v.ad), 1) : 1;

    if (!sorted.length) {
      container.innerHTML = '<p style="color:var(--muted);text-align:center;padding:40px">\u6682\u65e0\u6570\u636e</p>';
      return;
    }

    container.innerHTML = `<div class="tree-bars day-bars">${sorted.map(([date, v]) => {
      const total = v.organic + v.ad;
      const height = Math.max(total / max * 100, 6);
      const adPct = total > 0 ? v.ad / total * 100 : 0;
      const organicPct = total > 0 ? v.organic / total * 100 : 0;
      return `<div class="tree-bar-card" title="${Utils.fmtDate(date)} \u603b\u8ba2\u5355${Utils.fmtNum(total)} / \u81ea\u7136\u8ba2\u5355${Utils.fmtNum(v.organic)} / \u5e7f\u544a\u8ba2\u5355${Utils.fmtNum(v.ad)}">
        <div class="tree-bar-shell"><div class="tree-bar tree-bar-stack sales-gradient" style="height:${height}%">
          <span class="tree-seg organic" style="height:${organicPct}%"></span>
          <span class="tree-seg ad" style="height:${adPct}%"></span>
        </div></div>
        <div class="bar-value-label">
          <strong>${Utils.fmtDate(date)}</strong>
          <span class="chart-metric sales-metric">${Utils.fmtNum(total)}</span>
        </div>
      </div>`;
    }).join('')}</div>`;
  },
  renderLatestTable(data) {
    const table = $('#latest-table');
    const byDate = {};
    data.forEach(d => {
      if (!byDate[d.date]) {
        byDate[d.date] = { date: d.date, impressions: 0, clicks: 0, organic_sales: 0, ad_sales: 0, spend: 0, revenue: 0 };
      }
      byDate[d.date].impressions += Number(d.impressions || 0);
      byDate[d.date].clicks += Number(d.clicks || 0);
      byDate[d.date].organic_sales += Number(d.organic_sales || 0);
      byDate[d.date].ad_sales += Number(d.ad_sales || 0);
      byDate[d.date].spend += Number(d.spend || 0);
      byDate[d.date].revenue += Number(d.revenue || 0);
    });

    const rows = Object.values(byDate).sort((a, b) => b.date.localeCompare(a.date));

    table.innerHTML = `
      <thead><tr>
        <th>日期</th><th class="num-cell">曝光</th><th class="num-cell">点击</th><th class="num-cell">点击率</th>
        <th class="num-cell">CPC(US)</th><th class="num-cell">自然销量</th><th class="num-cell">广告销量</th>
        <th class="num-cell">花费(US)</th><th class="num-cell">收入(US)</th><th class="num-cell">ACOS</th>
      </tr></thead>
      <tbody>${rows.map(r => {
        const ctr = Utils.calcCTR(r.clicks, r.impressions);
        const cpc = r.clicks > 0 ? r.spend / r.clicks : 0;
        const acos = Utils.calcACOS(r.spend, r.revenue);
        return `<tr>
          <td><strong>${Utils.fmtDate(r.date)}</strong></td>
          <td class="num-cell">${Utils.fmtNum(r.impressions)}</td>
          <td class="num-cell">${Utils.fmtNum(r.clicks)}</td>
          <td class="num-cell metric-cell good-metric">${Utils.fmtPct(ctr)}</td>
          <td class="num-cell">${Utils.fmtNum(cpc, 4)}</td>
          <td class="num-cell">${Utils.fmtNum(r.organic_sales)}</td>
          <td class="num-cell">${Utils.fmtNum(r.ad_sales)}</td>
          <td class="num-cell">${Utils.fmtNum(r.spend, 2)}</td>
          <td class="num-cell">${Utils.fmtNum(r.revenue, 2)}</td>
          <td class="num-cell metric-cell ${acos > 0.3 ? 'bad-metric' : 'good-metric'}">${Utils.fmtPct(acos)}</td>
        </tr>`;
      }).join('')}</tbody>`;
  }
};

/* Daily profit table */
const Profit = {
  currency:'RMB',
  get currencyName(){return {RMB:'人民币',USD:'美元',MXN:'比索'}[this.currency]},
  rows: [],
  multiSku: true,
  chartMode: 'summary',

  async render() {
    const selector=$('#profit-currency');
    selector.value=this.currency;
    selector.onchange=()=>{this.currency=selector.value;this.render()};
    $('#profit-unit').textContent=this.currencyName+'（'+this.currency+'）';
    if($('#profit-top-unit'))$('#profit-top-unit').textContent=this.currencyName;
    const button=$('#profit-recalc'),feedback=$('#profit-feedback');
    button.onclick=async()=>{button.disabled=true;try{await this.render()}catch(e){feedback.textContent=e.message}finally{button.disabled=false}};
    feedback.textContent='正在核对配对和每日定价…';
    await this.loadRows();
    const missing=this.rows.filter(r=>r.quantity>0&&r.unit==null);
    const estimated=this.rows.filter(r=>r.quantity>0&&r.basis?.includes('补算')).length;
    feedback.textContent='已核算 '+this.rows.length+' 行 · 未配对 '+missing.filter(r=>!r.paired).length+' 行 · 待核对定价 '+missing.filter(r=>r.paired).length+' 行 · 最早定价补算 '+estimated+' 行。历史单件利润保留，按墨西哥日期更新。';
    this.bindChartToggle();
    this.renderKpis();
    if(!this.rows.length||this.rows.some(r=>r.net_profit==null)){
      $('#profit-chart').textContent=$('#profit-top-chart').textContent=!shopDirectory.names().length?'请先在店铺管理启用跨境1店。':!this.rows.length?'当前筛选没有数据，请检查店铺和日期。':'有订单缺少 SKU 配对或单件利润。请在 LISTING 配对表关联产品，再在利润表补齐定价。下方保留已有订单和广告费。';
    }else{this.renderChart();this.renderTopChart();}
    this.renderTable();
  },

  bindChartToggle() {
    const toggle = $('#profit-chart-toggle');
    if (!toggle) return;
    toggle.querySelectorAll('button[data-mode]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === this.chartMode);
      if (btn.dataset.bound === '1') return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => {
        this.chartMode = btn.dataset.mode;
        this.renderChart();
        this.updateChartToggle();
      });
    });
    this.updateChartToggle();
  },

  updateChartToggle() {
    const toggle = $('#profit-chart-toggle');
    if (!toggle) return;
    toggle.querySelectorAll('button[data-mode]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === this.chartMode);
    });
    const note = $('#profit-chart-note');
    if (note) {
      const mode = $('#filter-range')?.value || App.state.dateRangeMode;
      note.textContent = this.chartMode === 'summary'
        ? (mode === 'today' ? '按SKU汇总展示今日盈亏(' + this.currencyName + ')' : '按日期汇总展示盈亏(' + this.currencyName + ')')
        : '按日期分组展示SKU盈利明细(' + this.currencyName + ')';
    }
  },

  async loadRows() {
    const all=(await apiGet('/profit')).map(r=>{
      const fx=erpFx.at(r.date)||erpFx.at(),valid=fx?.usd>0&&fx.cny>0;
      const rate=this.currency==='USD'?1:valid?(this.currency==='MXN'?1/fx.usd:1/(fx.usd*fx.cny)):null;
      const round=x=>Number(x.toFixed(2)),convert=x=>x==null?null:x===0?0:rate?round(x*rate):null;
      const unit=this.currency==='RMB'?r.rmbUnit:valid&&r.rmbUnit!=null?round(r.rmbUnit*fx.cny*(this.currency==='USD'?fx.usd:1)):null,total=r.orders===0?0:unit==null||r.orders==null?null:round(unit*r.orders),spend=convert(r.ad_spend);
      return {...r,unit,gmv:convert(r.gmv),ad_spend:spend,total_profit:total,net_profit:total==null||spend==null?null:round(total-spend),
        basis:'利润表 · 毛利润（RMB） · '+(r.basis||'')+(valid?' · 汇率日期 '+fx.date:' · 缺汇率')};
    });
    const select=$('#filter-sku'),chosen=select.value;
    const skus=[...new Set(all.map(r=>r.sku))].sort();
    select.replaceChildren(new Option('全部 SKU','__all__'),...skus.map(v=>new Option(v,v)));
    if(skus.includes(chosen))select.value=chosen;
    const stores=$('#filter-store');
    stores.replaceChildren(new Option('全部店铺',''),...shopDirectory.names().map(v=>new Option(v,v)));
    if([...stores.options].some(o=>o.value===App.state.currentStore))stores.value=App.state.currentStore;
    else App.state.currentStore='';
    const latest=all.filter(r=>r.orders!=null).map(r=>r.date).sort().at(-1);
    if(App.defaultProfitMonth&&latest){
      App.defaultProfitMonth=false;
      $('#filter-range').value=App.state.dateRangeMode='custom';
      $('#filter-start').value=App.state.customStart=latest.slice(0,7)+'-01';
      $('#filter-end').value=App.state.customEnd=latest;
      App.toggleCustomDates();
    }
    const custom=$('#filter-range').value==='today'&&latest;
    this.rows=all.filter(r=>(!stores.value||shopDirectory.same(r.store,stores.value))&&
      (select.value==='__all__'||select.value===r.sku)&&
      (custom?r.date===latest:App.isDateInRange(r.date,App.state.currentMonth)))
      .sort((a,b)=>b.date.localeCompare(a.date)||a.sku.localeCompare(b.sku));
  },

  renderKpis() {
    const qty = this.rows.some(r=>r.orders==null)?null:erpData.orderCount(this.rows);
    const complete=this.rows.every(r=>r.net_profit!=null);
    const gross = qty!=null&&this.rows.every(r=>r.gmv!=null)?Utils.sum(this.rows, 'gmv'):null;
    const spend = this.rows.every(r=>r.ad_spend!=null)?Utils.sum(this.rows, 'ad_spend'):null;
    const net = complete?Utils.sum(this.rows, 'net_profit'):null;
    const kpiBox = $('#profit-kpis');
    if (!kpiBox) return;
    kpiBox.innerHTML = [
      { icon: '&#x1F4B5;', label: '总 GMV(' + this.currencyName + ')', value: Utils.fmtNum(gross, 2) },
      { icon: '&#x1F4B0;', label: '广告费(' + this.currencyName + ')', value: Utils.fmtNum(spend, 2) },
      { icon: '&#x1F4C8;', label: '盈亏(' + this.currencyName + ')', value: Utils.fmtNum(net, 2), net },
      { icon: '&#x1F6D2;', label: '总订单量', value: Utils.fmtNum(qty) },
    ].map(k => `<div class="kpi profit-kpi-card"><div class="kpi-icon">${k.icon}</div><div class="kpi-copy"><span>${k.label}</span><strong style="color:${profitColor(k.net)}" class="${k.danger ? 'danger' : ''}">${k.value}</strong></div></div>`).join('');
  },

  renderChart() {
    if(!this.rows.length||this.rows.some(r=>r.net_profit==null))return;
    if (this.chartMode === 'summary') this.renderSummaryChart();
    else this.renderDetailChart();
  },

  renderSummaryChart() {
    const container = $('#profit-chart');
    if (!container) return;
    if (!this.rows.length) {
      container.innerHTML = '<p style="color:var(--muted);text-align:center;padding:44px">暂无盈利数据。请核对日期及 SKU 配对。</p>';
      return;
    }

    const mode = $('#filter-range')?.value || App.state.dateRangeMode;
    const isToday = mode === 'today';
    const groupedMap = {};
    this.rows.forEach(r => {
      const key = isToday ? r.sku : r.date;
      groupedMap[key] = (groupedMap[key] || 0) + Number(r.net_profit || 0);
    });

    const grouped = Object.entries(groupedMap)
      .map(([key, net]) => ({ key, net }))
      .sort((a, b) => isToday ? b.net - a.net : a.key.localeCompare(b.key));
    const maxAbs = Math.max(...grouped.map(r => Math.abs(r.net)), 1);

    container.innerHTML = `<div class="tree-bars profit-bars ${isToday ? '' : 'day-bars'}">${grouped.map(r => {
      const height = Math.max(Math.abs(r.net) / maxAbs * 100, 6);
      const label = isToday ? erpData.escape(r.key) : Utils.fmtDate(r.key);
      return `<div class="tree-bar-card profit-bar-card" title="${label}: ${Utils.fmtNum(r.net, 2)}">
        <div class="tree-bar-shell"><div class="tree-bar profit-fill" style="background:${profitColor(r.net)};height:${height}%"></div></div>
        <div class="bar-value-label">
          <strong>${label}</strong>
          <span class="chart-metric profit-metric" style="color:${profitColor(r.net)}">${Utils.fmtNum(r.net, 2)}</span>
        </div>
      </div>`;
    }).join('')}</div>`;
  },

  renderDetailChart() {
    const container = $('#profit-chart');
    if (!container) return;
    if (!this.rows.length) {
      container.innerHTML = '<p style="color:var(--muted);text-align:center;padding:44px">暂无盈利数据。请核对日期及 SKU 配对。</p>';
      return;
    }

    const byDate = {};
    this.rows.forEach(r => {
      if (!byDate[r.date]) byDate[r.date] = { date: r.date, total: 0, skus: [] };
      const net = Number(r.net_profit || 0);
      byDate[r.date].total += net;
      byDate[r.date].skus.push({ sku: r.sku, net });
    });

    const days = Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date));
    const maxAbs = Math.max(...days.flatMap(day => day.skus.map(item => Math.abs(item.net))), 1);

    container.innerHTML = `<div class="profit-day-groups">${days.map(day => {
      const rows = day.skus.sort((a, b) => b.net - a.net);
      return `<section class="profit-day-card">
        <header><strong>${Utils.fmtDate(day.date)}</strong><span>${Utils.fmtNum(day.total, 2)}</span></header>
        <div class="profit-day-skus">${rows.map(item => {
          const width = Math.max(Math.abs(item.net) / maxAbs * 100, 5);
          return `<div class="profit-day-row" title="${erpData.escape(item.sku)}: ${Utils.fmtNum(item.net, 2)}">
            <b>${erpData.escape(item.sku)}</b>
            <div class="profit-day-track"><i style="width:${width}%"></i></div>
            <em style="color:${profitColor(item.net)}">${Utils.fmtNum(item.net, 2)}</em>
          </div>`;
        }).join('')}</div>
      </section>`;
    }).join('')}</div>`;
  },

  renderTopChart() {
    const container = $('#profit-top-chart');
    if (!container) return;
    if (!this.rows.length) {
      container.innerHTML = '<p style="color:var(--muted);text-align:center;padding:44px">暂无盈利数据。</p>';
      return;
    }
    const bySku = {};
    this.rows.forEach(r => { bySku[r.sku] = (bySku[r.sku] || 0) + Number(r.net_profit || 0); });
    const top = Object.entries(bySku).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const maxAbs = Math.max(...top.map(([, v]) => Math.abs(v)), 1);
    container.innerHTML = `<div class="top-profit-list">${top.map(([sku, val], i) => {
      const width = Math.max(Math.abs(val) / maxAbs * 100, 5);
      return `<div class="top-profit-row">
        <b>${String(i + 1).padStart(2, '0')}</b><strong>${erpData.escape(sku)}</strong>
        <div class="top-profit-track"><span style="width:${width}%"></span></div>
        <em style="color:${profitColor(val)}">${Utils.fmtNum(val, 2)}</em>
      </div>`;
    }).join('')}</div>`;
  },

  renderTable() {
    const table = $('#profit-table');
    if (!table) return;
    table.innerHTML = `
      ${renderTableHead(profitColumns)}
      <tbody>${this.rows.map(r=>renderTableRow(profitColumns,r)).join('')||'<tr><td colspan="10">暂无可核算的 SKU，请检查配对和日期筛选。</td></tr>'}</tbody>`;
  },
};

const Detail = {
  render() {
    this.renderSkuTabs();
    this.renderMonthTabs();
    this.renderTable();
  },

  renderSkuTabs() {
    renderSkuTabs('sku-tabs', this, true);
  },

  renderMonthTabs() {
    renderMonthTabs('detail-month-tabs', this, true);
  },

  renderTable() {
    const data = App.getFilteredData(App.state.currentSku, App.state.currentMonth)
      .sort((a, b) => a.date.localeCompare(b.date));
    const table = $('#detail-table');
    if (!table) return;
    table.innerHTML = `
      ${renderTableHead(detailColumns)}
      <tbody>${data.map(r => this.renderRow(r)).join('')}</tbody>`;
    this.bindEditing(table);
  },

  renderRow(r) {
    return renderTableRow(detailColumns, r, ` data-id="${r.id}"`);
  },

  bindEditing(table) {
    table.querySelectorAll('td.editable').forEach(td => {
      td.addEventListener('dblclick', () => {
        const field = td.dataset.field;
        const isText = ['problem', 'action', 'note'].includes(field);
        const currentValue = td.querySelector('.cell-value').textContent;
        td.classList.add('editing');
        td.innerHTML = isText
          ? `<textarea class="weekly-input" data-field="${field}">${erpData.escape(currentValue)}</textarea>`
          : `<input type="number" step="any" value="${currentValue.replace(/,/g, '')}" data-field="${field}" />`;
        const input = td.querySelector('input, textarea');
        input.focus();
        input.select();
        const save = async () => {
          const newVal = input.value.trim();
          td.classList.remove('editing');
          const rowId = td.closest('tr').dataset.id;
          const updateData = {};
          updateData[field] = isText ? newVal : (newVal === '' ? 0 : parseFloat(newVal));
          try {
            await apiPut(`/ads/${rowId}`, updateData);
            const cached = App.state.allData.find(d => d.id == rowId);
            if (cached) Object.assign(cached, updateData);
            showToast('已保存', 'success');
          } catch (e) {
            showToast('保存失败', 'error');
          }
          Detail.renderTable();
        };
        input.addEventListener('blur', save);
        input.addEventListener('keydown', e => {
          if (e.key === 'Enter' && !isText) { e.preventDefault(); input.blur(); }
          if (e.key === 'Escape') {
            input.removeEventListener('blur', save);
            Detail.renderTable();
          }
        });
      });
    });
  }
};

const Weekly = {
  render() {
    this.renderSkuTabs();
    this.renderMonthTabs();
    this.renderKpis();
    this.renderTable();
    this.renderTrendChart();
  },

  renderSkuTabs() {
    renderSkuTabs('weekly-sku-tabs', this, true);
  },

  renderMonthTabs() {
    renderMonthTabs('weekly-month-tabs', this, true);
  },

  renderKpis() {
    const data = App.getFilteredData(App.state.currentSku, App.state.currentMonth);
    const totalSpend = Utils.sum(data, 'spend');
    const totalRevenue = Utils.sum(data, 'revenue');
    const totalOrganic = Utils.sum(data, 'organic_sales');
    const totalAdSales = Utils.sum(data, 'ad_sales');
    const totalSales = totalOrganic + totalAdSales;
    const acos = totalRevenue > 0 ? totalSpend / totalRevenue : 0;
    const box = $('#weekly-kpis');
    if (!box) return;
    box.innerHTML = [
      { icon: '&#x1F6D2;', label: '月总销量', value: Utils.fmtNum(totalSales) },
      { icon: '&#x1F4B0;', label: '月总花费', value: Utils.fmtMoney(totalSpend) },
      { icon: '&#x1F4C8;', label: '月ACOS', value: Utils.fmtPct(acos) },
    ].map(k => `<div class="kpi"><div class="kpi-icon">${k.icon}</div><div class="kpi-copy"><span>${k.label}</span><strong>${k.value}</strong></div></div>`).join('');
  },

  async renderTable() {
    const sku = App.state.currentSku;
    const month = App.state.currentMonth;
    const table = $('#weekly-table');
    if (!table) return;
    const weeklyData = await apiGet(`/weekly?sku=${encodeURIComponent(sku)}&month=${encodeURIComponent(month)}`);
    if (!weeklyData.length) {
      table.innerHTML = '<tbody><tr><td colspan="8" style="text-align:center;color:var(--muted);padding:40px">暂无周汇总数据</td></tr></tbody>';
      return;
    }
    table.innerHTML = `
      <thead><tr>
        <th>周次</th><th>日期范围</th><th class="num-cell">周销量</th>
        <th class="num-cell">周广告预算</th><th class="num-cell">周销售额</th>
        <th class="num-cell">周ACOS</th><th>关键词排名</th><th>周评论</th>
      </tr></thead>
      <tbody>${weeklyData.map(w => {
        const acosClass = w.weekly_acos > 0.3 ? 'danger-text' : '';
        return `<tr data-week-id="${w.id}">
          <td><strong>第${w.week_num}周</strong></td>
          <td>${Utils.fmtDate(w.week_start)} ~ ${Utils.fmtDate(w.week_end)}</td>
          <td class="num-cell">${Utils.fmtNum(w.weekly_sales)}</td>
          <td class="num-cell">${Utils.fmtMoney(w.weekly_budget)}</td>
          <td class="num-cell">${Utils.fmtMoney(w.weekly_revenue)}</td>
          <td class="num-cell ${acosClass}">${Utils.fmtPct(w.weekly_acos)}</td>
          <td><textarea class="weekly-input" data-field="keywords_ranking" placeholder="输入关键词排名...">${w.keywords_ranking || ''}</textarea></td>
          <td><textarea class="weekly-input" data-field="weekly_comments" placeholder="输入周评论...">${w.weekly_comments || ''}</textarea></td>
        </tr>`;
      }).join('')}</tbody>`;
    table.querySelectorAll('.weekly-input').forEach(textarea => {
      let debounce;
      textarea.addEventListener('input', () => {
        clearTimeout(debounce);
        debounce = setTimeout(async () => {
          const weekId = textarea.closest('tr').dataset.weekId;
          try { await apiPut(`/weekly/${weekId}`, { [textarea.dataset.field]: textarea.value }); }
          catch (e) { showToast('保存失败', 'error'); }
        }, 800);
      });
    });
  },

  renderTrendChart() {
    const container = $('#trend-chart');
    if (!container) return;
    const data = App.getFilteredData(App.state.currentSku, App.state.currentMonth)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (data.length < 2) {
      container.innerHTML = '<p style="color:var(--muted);text-align:center;padding:60px">需要至少2天数据才能生成趋势图</p>';
      return;
    }
    const impressions = data.map(d => Number(d.impressions || 0));
    const clicks = data.map(d => Number(d.clicks || 0));
    const spends = data.map(d => Number(d.spend || 0));
    const dates = data.map(d => Utils.fmtDate(d.date));
    const n = data.length;
    const W = 800, H = 300;
    const pad = { top: 20, right: 70, bottom: 50, left: 60 };
    const chartW = W - pad.left - pad.right;
    const chartH = H - pad.top - pad.bottom;
    const leftMax = Math.max(...impressions, ...clicks, 1);
    const rightMax = Math.max(...spends, 1);
    const xScale = i => pad.left + (i / (n - 1)) * chartW;
    const yLeft = v => pad.top + chartH - (v / leftMax) * chartH;
    const yRight = v => pad.top + chartH - (v / rightMax) * chartH;
    const makePath = (values, yFn) => values.map((v, i) => `${i === 0 ? 'M' : 'L'}${xScale(i).toFixed(1)},${yFn(v).toFixed(1)}`).join(' ');
    const gridLines = Array.from({ length: 5 }, (_, i) => {
      const y = pad.top + (chartH / 4) * i;
      return `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="#e8eef6" stroke-dasharray="4,4" />`;
    }).join('');
    const xLabels = dates.map((d, i) => `<text x="${xScale(i)}" y="${H - pad.bottom + 20}" text-anchor="middle" fill="#94a3b8" font-size="11">${d}</text>`).join('');
    container.innerHTML = `
      <div class="trend-legend">
        <span><span class="legend-dot" style="background:#7c3aed"></span> 曝光</span>
        <span><span class="legend-dot" style="background:#2563eb"></span> 点击</span>
        <span><span class="legend-dot" style="background:#059669"></span> 花费</span>
      </div>
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
        ${gridLines}${xLabels}
        <path d="${makePath(impressions, yLeft)}" fill="none" stroke="#7c3aed" stroke-width="2.5" />
        ${impressions.map((v, i) => `<circle cx="${xScale(i)}" cy="${yLeft(v)}" r="3.5" fill="#7c3aed" />`).join('')}
        <path d="${makePath(clicks, yLeft)}" fill="none" stroke="#2563eb" stroke-width="2.5" />
        ${clicks.map((v, i) => `<circle cx="${xScale(i)}" cy="${yLeft(v)}" r="3.5" fill="#2563eb" />`).join('')}
        <path d="${makePath(spends, yRight)}" fill="none" stroke="#059669" stroke-width="2.5" />
        ${spends.map((v, i) => `<circle cx="${xScale(i)}" cy="${yRight(v)}" r="3.5" fill="#059669" />`).join('')}
      </svg>`;
  }
};

/* ═══════════════════════════════════════════════════════
   启动
   ═══════════════════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', () => App.init());

async function itemMetrics(month){
const root=document.querySelector('#ad-dashboard')
const {start,end}=App.getDateBounds(month)
const shop=document.querySelector('#filter-store')?.value||App.state.currentStore
if(!shopDirectory.active('跨境1店')||(shop&&!shopDirectory.same(shop,'跨境1店'))){root.textContent='当前仅接入跨境1店';return}
const a=start,b=end
if(!a||!b||a>b){root.textContent='请选择日期范围';return}
root.innerHTML='<section class="panel"><div class="metrics-head"><strong>商品指标</strong><span></span><input placeholder="搜索 SKU、商品 ID 或名称"><button class="ghost-btn">刷新访问量</button></div><div style="padding:0 18px 14px;color:#617087"></div><div class="table-wrap"><table><thead><tr><th>商品 / SKU</th><th>访问量</th><th>支付订单</th><th>转化率</th><th>销量</th><th>销售额 USD</th></tr></thead><tbody></tbody></table></div></section>'
const head=root.querySelector('.metrics-head'),note=head.nextElementSibling,input=head.querySelector('input'),btn=head.querySelector('button'),body=root.querySelector('tbody')
head.querySelector('span').textContent='跨境1店 · '+a+' 至 '+b
const sel=App.getSelectedSkus()
let rows=[]
function draw(){
body.replaceChildren()
for(const r of rows){
if(sel.length&&sel.length<App.state.skus.length&&!sel.includes(r.code)&&!sel.includes(r.id))continue
if(![r.code,r.id,r.title].join(' ').toLowerCase().includes(input.value.trim().toLowerCase()))continue
const tr=body.insertRow(),name=tr.insertCell()
name.textContent=(r.code||'未配对')+' · '+r.id
name.appendChild(document.createElement('small')).textContent=name.title=r.title||''
for(const x of [r.v??'—',r.orders,r.v?(100*r.orders/r.v).toFixed(2)+'%':'—',r.units,(r.cents/100).toFixed(2)])tr.insertCell().textContent=x
}
if(!body.rows.length)body.insertRow().insertCell().textContent='没有匹配商品'
}
input.oninput=draw
async function loadVisits(full){
btn.disabled=true
note.textContent='正在获取商品访问量…'
try{
rows=await productStats(a,b,full)
draw()
note.textContent='转化率 = 商品去重支付订单 ÷ 访问量。'+(rows.some(r=>r.v===null)?'部分访问量未获取，显示为 — 。请检查正式版访问接口配置。':'')
}catch{note.textContent='商品指标读取失败，请重试。'}finally{btn.disabled=false}}
btn.onclick=()=>loadVisits(true)
await loadVisits(false)
if(head.isConnected)await loadVisits(true)
}

async function productStats(start,end,load){
 const [orders,response]=await Promise.all([erpData.orderBatch(),fetch('/api/v1/ads',{cache:'no-store'})])
 if(!response.ok)throw Error()
 const rows=new Map(),pairs=new Map()
 function row(id,code,title){
   if(!rows.has(id))rows.set(id,{id,code,title,orders:new Set(),units:0,cents:0,v:null})
   return rows.get(id)
 }
 for(const b of await response.json()){
   if(b.store!=='跨境1店'||b.date<start||b.date>end)continue
   for(const ad of b.ads||[]){
     const code=ad.platformSku
     row(ad.item_id,code,ad.title)
     if(code){if(!pairs.has(code))pairs.set(code,new Set());pairs.get(code).add(ad.item_id)}
   }
 }
 for(const b of orders){
   if(b.date<start||b.date>end)continue
   for(const o of b.paid){
     const match=pairs.get(o.sku)
     const id=o.item_id||o.item||(match?.size===1?[...match][0]:o.sku)
     const r=row(id,o.sku,o.product_name)
     r.orders.add(o.orderId);r.units+=o.quantity;r.cents+=o.cents
   }
 }
 const result=[...rows.values()].map(r=>({...r,orders:r.orders.size})).sort((a,b)=>b.orders-a.orders)
 if(load)try{
   const response=await fetch('/api/v1/item-visits?'+new URLSearchParams({start,end}),{cache:'no-store'})
   if(response.ok)for(const v of await response.json()){
     const r=result.find(x=>x.id===v.id)
     if(r&&Number.isSafeInteger(v.v)&&v.v>=0)r.v=v.v
   }
 }catch{}
 return result
}
