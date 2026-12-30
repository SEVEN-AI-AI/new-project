const $ = (selector) => document.querySelector(selector);
const keyOf = (value) => String(value ?? "").trim().toLowerCase();
const fmtMoney = (value) => value == null || value === "" ? "-" : `¥${Number(value).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}`;
const fmtNum = (value, digits = 1) => value == null || Number.isNaN(Number(value)) ? "-" : Number(value).toFixed(digits);
const fmtDate = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString("zh-CN") : "-";
const sum = (items) => items.map(Number).filter(Number.isFinite).reduce((a, b) => a + b, 0);
const avg = (items) => {
  const nums = items.map(Number).filter(Number.isFinite);
  return nums.length ? sum(nums) / nums.length : null;
};
const dayDiff = (start, end) => {
  if (!start || !end) return null;
  const diff = Math.round((new Date(`${end}T00:00:00`) - new Date(`${start}T00:00:00`)) / 86400000);
  return Number.isFinite(diff) && diff >= 0 ? diff : null;
};

let customShipments = readShipmentList(storageKey);
let editedBaseShipments = readShipmentList(editedBaseKey);
let deletedBaseShipments = readShipmentList(deletedBaseKey);
const costByNo = new Map(costRows.map((row) => [keyOf(row.no), row]));

function rawShipments() {
  return mergeShipmentRecords(customShipments, editedBaseShipments, deletedBaseShipments);
}

function enrich(row) {
  const cost = costByNo.get(keyOf(row.trackingNo));
  const waitDays = dayDiff(row.warehouseDate, row.departureDate);
  const firstLegDays = dayDiff(row.departureDate, row.portArrivalDate);
  const transferDays = dayDiff(row.portArrivalDate, row.truckDate);
  const lastMileDays = dayDiff(row.truckDate, row.overseasArrivalDate);
  const fromDepartureDays = dayDiff(row.departureDate, row.overseasArrivalDate);
  const totalDays = dayDiff(row.warehouseDate, row.overseasArrivalDate);
  const promisedDays = row.promisedDays === "" || row.promisedDays == null ? null : Number(row.promisedDays);
  const diff = totalDays != null && Number.isFinite(promisedDays) ? totalDays - promisedDays : null;
  let status = "normal";
  if (diff != null && diff > 0) status = "delayed";
  if (!row.overseasArrivalDate && Number.isFinite(promisedDays)) status = "risk";
  const costTotal = cost?.totalCost ?? row.fee;
  const quantity = row.quantity ?? cost?.qty ?? null;
  const avgCost = costTotal != null && quantity ? costTotal / quantity : null;
  return { ...row, waitDays, firstLegDays, transferDays, lastMileDays, fromDepartureDays, totalDays, promisedDays, diff, status, cost, costTotal, avgCost };
}

function shipments() {
  return rawShipments().filter(r=>shopDirectory.active(r.store)).map(r=>enrich({...r,platform:shopDirectory.platform(r.store,r.platform)}));
}

function filterState() {
  return {
    platform: $("#platform-filter").value,
    store: $("#store-filter").value,
    provider: $("#provider-filter").value,
    status: $("#status-filter").value,
    search: keyOf($("#global-search").value),
  };
}

function searchContext() {
  const search = filterState().search;
  if (!search) return { search, shipmentMatches: [], costMatches: [], shipmentIds: new Set(), costNos: new Set() };
  const allShipments = shipments();
  const directShipment = allShipments.filter((row) => keyOf(shipmentDisplayNo(row)).includes(search)
    || keyOf(row.masterId).includes(search)
    || keyOf(row.customerOrderNo).includes(search)
    || row.declarationItems?.some((item) => keyOf(item.sku).includes(search) || keyOf(item.orderNo).includes(search)));
  const directCost = costRows.filter((row) => shopDirectory.active(row.store) && keyOf(row.no).includes(search));
  const isRelated = (shipment, cost) => {
    const exactNo = keyOf(shipment.trackingNo) === keyOf(cost.no);
    const sameProvider = keyOf(shipment.provider) === keyOf(cost.provider);
    const sameCost = shipment.costTotal != null && Number(shipment.costTotal) === Number(cost.totalCost);
    const channelA = keyOf(shipment.channel);
    const channelB = keyOf(cost.channel);
    const closeChannel = channelA && channelB && (channelA.includes(channelB) || channelB.includes(channelA));
    const sameBoxes = shipment.pieces != null && Number(shipment.pieces) === Number(cost.boxes);
    return exactNo || (sameProvider && (sameCost || (closeChannel && sameBoxes)));
  };
  const relatedShipments = [
    ...directShipment,
    ...allShipments.filter((shipment) => directCost.some((cost) => isRelated(shipment, cost))),
  ];
  const relatedCosts = [
    ...directCost,
    ...costRows.filter((cost) => shopDirectory.active(cost.store) && directShipment.some((shipment) => isRelated(shipment, cost))),
  ];
  return {
    search,
    shipmentMatches: relatedShipments,
    costMatches: relatedCosts,
    shipmentIds: new Set(relatedShipments.map((row) => row.id)),
    costNos: new Set(relatedCosts.map((row) => keyOf(row.no))),
  };
}

function rowTextMatch(row, search, fields) {
  if (!search) return true;
  return fields.some((field) => keyOf(row[field]).includes(search));
}

function filteredShipments() {
  const state = filterState();
  const ctx = searchContext();
  return shipments().filter((row) => {
    const searchMatch = !state.search
      || (ctx.shipmentIds.size ? ctx.shipmentIds.has(row.id) : rowTextMatch(row, state.search, ["trackingNo", "platform", "provider", "channel", "store"]));
    return searchMatch
      && (state.platform === "all" || row.platform === state.platform || row.cost?.platform === state.platform)
      && (state.store === "all" || shopDirectory.same(row.store,state.store))
      && (state.provider === "all" || row.provider === state.provider)
      && (state.status === "all" || row.status === state.status);
  });
}

function filteredCosts() {
  const state = filterState();
  const ctx = searchContext();
  const shipmentNosForStore = state.store === "all" ? null : new Set(shipments().filter((row) => shopDirectory.same(row.store,state.store)).map((row) => keyOf(row.trackingNo)));
  return costRows.filter((row) => {
    if (!shopDirectory.active(row.store)) return false;
    const searchMatch = !state.search
      || (ctx.costNos.size ? ctx.costNos.has(keyOf(row.no)) : rowTextMatch(row, state.search, ["no", "platform", "provider", "channel"]));
    const statusMatch = state.status === "all"
      || (state.status === "risk" && row.status === "在途")
      || (state.status === "normal" && row.status === "完成")
      || (state.status === "delayed" && false);
    return searchMatch
      && (state.platform === "all" || row.platform === state.platform)
      && (state.provider === "all" || row.provider === state.provider)
      && (shipmentNosForStore == null || shipmentNosForStore.has(keyOf(row.no)))
      && statusMatch;
  });
}

function costRecordsFromShipments(rows) {
  return rows.map((shipment) => {
    const totalCost = shipment.costTotal;
    const quantity = shipment.quantity ?? shipment.cost?.qty ?? null;
    const avgCost = totalCost != null && quantity ? totalCost / quantity : null;
    return {
      status: shipment.overseasArrivalDate ? "完成" : shipment.status === "delayed" ? "延误" : "在途",
      no: shipmentDisplayNo(shipment),
      platform: shipment.platform,
      provider: shipment.provider,
      channel: shipment.channel || shipment.cost?.channel || "-",
      pieces: shipment.pieces ?? shipment.cost?.boxes ?? null,
      qty: quantity,
      volume: shipment.volume,
      weight: shipment.weight,
      declarationItems: shipment.declarationItems,
      totalCost,
      avgCost,
      usd: shipment.cost?.usd ?? (avgCost == null ? null : avgCost / 7),
      source: shipment.cost ? "费用表匹配" : shipment.fee != null ? "物流时效费用" : "待补费用",
    };
  });
}

function statusPill(status) {
  if (status === "delayed") return `<span class="pill danger">已延误</span>`;
  if (status === "risk") return `<span class="pill warn">在途风险</span>`;
  return `<span class="pill ok">正常</span>`;
}

function renderTable(target, headers, rows) {
  const head = `<thead><tr>${headers.map((h) => `<th>${h.label}</th>`).join("")}</tr></thead>`;
  const body = rows.map((row) => `<tr>${headers.map((h) => `<td>${h.render(row)}</td>`).join("")}</tr>`).join("");
  $(target).innerHTML = `${head}<tbody>${body || `<tr><td colspan="${headers.length}" class="muted">没有符合条件的数据</td></tr>`}</tbody>`;
}

function groupBy(items, keyFn) {
  return items.reduce((map, item) => {
    const key = keyFn(item) || "未填写";
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
    return map;
  }, new Map());
}

function providerStats(rows = shipments()) {
  return [...groupBy(rows, (r) => r.provider).entries()].map(([name, list]) => ({
    name,
    count: list.length,
    avgDays: avg(list.map((r) => r.totalDays)),
    avgCost: avg(list.map((r) => r.avgCost)),
    delayed: list.filter((r) => r.status === "delayed").length,
    risk: list.filter((r) => r.status === "risk").length,
    onTimeRate: list.length ? list.filter((r) => r.status === "normal").length / list.length * 100 : 0,
  }));
}

function channelStats(rows = filteredCosts()) {
  return [...groupBy(rows, (r) => r.channel).entries()].map(([name, list]) => ({ name, avgCost: avg(list.map((r) => r.avgCost)), totalCost: sum(list.map((r) => r.totalCost)), count: list.length })).sort((a, b) => b.avgCost - a.avgCost);
}

function renderBars(target, rows, valueKey, suffix, className = "") {
  const max = Math.max(...rows.map((r) => r[valueKey] || 0), 1);
  $(target).innerHTML = rows.length ? rows.map((row, index) => `
    <div class="bar-row">
      <div class="bar-meta"><strong><i class="rank-dot">${index + 1}</i>${row.name}</strong><span class="bar-value">${fmtNum(row[valueKey])}<small>${suffix}</small></span></div>
      <div class="bar-track"><div class="bar-fill ${className}" style="width:${Math.max(5, (row[valueKey] || 0) / max * 100)}%"></div></div>
    </div>
  `).join("") : `<p class="muted">没有符合条件的数据</p>`;
}

function renderKpis(rows, allocations) {
  const completed = rows.filter((r) => r.overseasArrivalDate);
  $("#kpi-grid").innerHTML = [
    ["▦", "物流票数", rows.length, `完成 ${completed.length} 票，在途 ${rows.length - completed.length} 票`],
    ["◷", "平均全链路时效", `${fmtNum(avg(completed.map((r) => r.totalDays)))} 天`, "按已到仓票计算"],
    ["¥", "头程费用合计", fmtMoney(sum(rows.map((r) => r.costTotal))), `匹配费用 ${rows.filter((r) => r.costTotal != null).length} 票`],
    ["!", "延误/风险", `${rows.filter((r) => r.status === "delayed").length}/${rows.filter((r) => r.status === "risk").length}`, "超承诺为延误，未到仓为风险"],
  ].map(([icon, label, value, note]) => `
    <div class="kpi">
      <div class="kpi-icon" aria-hidden="true">${icon}</div>
      <div class="kpi-copy">
        <span>${label}</span>
        <strong>${value}</strong>
        <small>${note}</small>
      </div>
    </div>
  `).join("");

  const priced = allocations.filter(row => row.cents != null);
  const quantity = sum(priced.map(row => row.item.quantity));
  const total = sum(priced.map(row => row.cents)) / 100;
  const inTransit = priced.filter(row => !row.shipment.overseasArrivalDate && row.shipment.shipmentStatus !== "完成");
  $("#cost-kpis").innerHTML = [
    ["SKU 分摊合计", priced.length ? skuCostMoney(total) : "-", "当前筛选下的 SKU 费用"],
    ["平均单件分摊", quantity ? skuCostMoney(total / quantity) : "-", "按已录费用的 SKU 数量加权"],
    ["在途 SKU 分摊", inTransit.length ? skuCostMoney(sum(inTransit.map(row => row.cents)) / 100) : "-", "尚未到仓的 SKU 费用"],
  ].map(([label, value, note]) => `<div class="kpi"><span>${label}</span><strong>${value}</strong><small>${note}</small></div>`).join("");
}

function timelineCell(row) {
  const box = (label, value, extra = "") => `<div class="time-box ${extra}"><strong>${value == null ? "--" : value}</strong><span>${label}</span></div>`;
  return `<div class="timeline-cell"><div class="timeline-grid">
    ${box("等船", row.waitDays)}
    ${box("头程", row.firstLegDays)}
    ${box("转换", row.transferDays)}
    ${box("尾程", row.lastMileDays)}
    ${box("开船后", row.fromDepartureDays)}
    ${box("全链路", row.totalDays, `total ${row.status === "delayed" ? "delayed" : ""}`)}
  </div></div>`;
}

function platformStoreCell(row) {
  return `<div class="platform-store-cell stack-cell"><strong>${row.platform || "-"}</strong><span>${row.store || "-"}</span></div>`;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

function dateRangeCell(row) {
  return `<div class="date-stack-cell stack-cell"><span>${fmtDate(row.warehouseDate)}</span><span class="muted">${fmtDate(row.overseasArrivalDate)}</span></div>`;
}

function promiseDiffCell(row) {
  const promise = row.promisedDays == null ? "-" : `${row.promisedDays} 天`;
  const diff = row.diff == null ? "-" : `${row.diff > 0 ? "+" : ""}${row.diff} 天`;
  const diffClass = row.diff > 0 ? "pill danger" : "diff-muted";
  return `<div class="promise-diff-cell stack-cell"><span>${promise}</span><span class="${diffClass}">${diff}</span></div>`;
}

function remarkCell(row) {
  const remark = String(row.remark ?? "").trim();
  if (!remark) return "-";
  const safe = escapeHtml(remark);
  return `<span class="remark-cell" tabindex="0"><span class="remark-preview">${safe}</span><span class="remark-pop">${safe.replace(/\n/g, "<br>")}</span></span>`;
}

const shipmentHeaders = [
  { label: "总 Shipment ID", render: r => window.flow?.master(r) || escapeHtml(r.masterId || "—") },
  { label: "状态", render: (r) => statusPill(r.status) },
  { label: "单号", render: (r) => `<button class="link-btn" type="button" data-edit-id="${r.id}">${escapeHtml(shipmentDisplayNo(r))}</button>` },
  { label: "平台/店铺", render: platformStoreCell },
  { label: "服务商", render: (r) => r.provider },
  { label: "渠道", render: (r) => r.channel || "-" },
  { label: "时间链路(天)", render: timelineCell },
  { label: "送仓/到仓", render: dateRangeCell },
  { label: "承诺/差异", render: promiseDiffCell },
  { label: "费用", render: (r) => fmtMoney(r.costTotal) },
];

function skuCostSelection(rows) {
  const select = $("#cost-sku-filter");
  const selected = select.value;
  const skus = new Map();
  for (const shipment of rows) {
    for (const item of shipment.declarationItems || []) {
      skus.set(item.sku, item.skuCode && item.skuCode !== item.sku ? `${item.sku}（${item.skuCode}）` : item.sku);
    }
  }
  if (selected && !skus.has(selected)) skus.set(selected, selected);
  select.replaceChildren(new Option("全部 SKU", ""), ...[...skus.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "zh-CN"))
    .map(([sku, label]) => new Option(label, sku)));
  select.value = selected;
  return selected;
}

const skuCostMoney = value => value == null ? "-" : `¥${fmtNum(value, 2)}`;

function skuCostRows(rows, sku) {
  return rows.flatMap(shipment => {
    const items = shipment.declarationItems || [];
    const quantity = shipment.quantity > 0 ? shipment.quantity : sum(items.map(item => item.quantity));
    const total = shipment.costTotal == null || !quantity ? null : Math.round(shipment.costTotal * 100);
    let runningQuantity = 0;
    return items.map(item => {
      const previous = runningQuantity;
      if (item.quantity > 0) runningQuantity += Number(item.quantity);
      const cents = total == null || !(item.quantity > 0) ? null
        : Math.round(total * runningQuantity / quantity) - Math.round(total * previous / quantity);
      if(item.unitFee!=null)return {shipment,item,cents:Math.round(item.unitFee*item.quantity*100),unitCost:item.unitFee};return { shipment, item, cents, unitCost: total == null || !(item.quantity > 0) ? null : shipment.costTotal / quantity };
    }).filter(row => !sku || row.item.sku === sku);
  }).sort((a, b) => a.item.sku.localeCompare(b.item.sku) ||
    (b.shipment.orderDate || "").localeCompare(a.shipment.orderDate || ""));
}

function renderSkuCosts(data) {
  const dims = item => [item.lengthCm, item.widthCm, item.heightCm];
  const validDims = sizes => sizes.every(value => Number.isFinite(value) && value > 0);
  const itemVolume = ({ item, shipment }) => validDims(dims(item)) && item.cartons > 0
    ? dims(item).reduce((product, value) => product * value, item.cartons) / 1e6
    : shipment.declarationItems.length === 1 ? shipment.volume : null;
  renderTable("#cost-table", [
    { label: "SKU / 型号", render: ({ item }) => `<strong>${escapeHtml(item.sku)}</strong><br><span class="muted">${escapeHtml([item.skuCode !== item.sku && item.skuCode, item.model].filter(value => value && value !== "无").join(" · ") || item.name || "-")}</span>` },
    { label: "物流单号", render: ({ shipment }) => `<button type="button" class="link-btn" data-edit-id="${escapeHtml(shipment.id)}">${escapeHtml(shipment.trackingNo || "查看货件")}</button>` },
    { label: "客户单号", render: ({ shipment, item }) => escapeHtml(item.orderNo || shipment.customerOrderNo || "-") },
    { label: "归属店铺", render: ({ shipment }) => escapeHtml(shipment.store || "-") },
    { label: "服务商 / 渠道", render: ({ shipment }) => escapeHtml([shipment.provider, shipment.channel].filter(Boolean).join(" / ") || "-") },
    { label: "箱数", render: ({ item }) => item.cartons ?? "-" },
    { label: "箱规（cm）", render: ({ item }) => validDims(dims(item)) ? dims(item).join(" × ") : "-" },
    { label: "SKU 方数", render: row => fmtNum(itemVolume(row), 3) },
    { label: "总数量", render: ({ item }) => item.quantity ?? "-" },
    { label: "单件分摊（￥/件）", render: row => skuCostMoney(row.unitCost) },
    { label: "SKU 分摊费用", render: row => `<span class="sku-allocation">${skuCostMoney(row.cents == null ? null : row.cents / 100)}</span>` },
  ], data);
}

function renderAll() {
  const rows = filteredShipments();
  const costs = costRecordsFromShipments(rows);
  const allocations = skuCostRows(rows, skuCostSelection(rows));
  renderKpis(rows, allocations);
  renderBars("#provider-bars", providerStats(rows).filter((r) => r.avgDays != null).sort((a, b) => a.avgDays - b.avgDays), "avgDays", " 天");
  renderBars("#channel-bars", channelStats(costs).slice(0, 6), "avgCost", " 元/件", "cost");

  const priority = [...rows].sort((a, b) => ((b.status === "delayed" ? 3 : b.status === "risk" ? 2 : 0) * 1000 + (b.costTotal || 0) / 100) - ((a.status === "delayed" ? 3 : a.status === "risk" ? 2 : 0) * 1000 + (a.costTotal || 0) / 100)).slice(0, 8);
  renderTable("#priority-table", shipmentHeaders, priority);
  renderTable("#tracking-table", [{label:"选择",render:r=>'<input type="checkbox" class="flow-check" aria-label="选择货件" value="'+escapeHtml(r.id)+'">'}, ...shipmentHeaders.slice(0,-1),{label:"SKU / 图片",render:r=>trackingProducts(r,false)},shipmentHeaders.at(-1),{label:"总数量",render:r=>r.quantity??r.cost?.qty??"—"},{label:"SKU 分摊费用",render:r=>trackingProducts(r,true)}].concat([
    { label: "备注", render: remarkCell },
    { label: "操作", render: (r) => (r.overseasArrivalDate?`<button type="button" class="ship-action" data-flow="ticket-receive" data-key="${escapeHtml(r.id)}">登记入库</button>`:"")+`<button type="button" class="ship-action" data-edit-id="${escapeHtml(r.id)}">编辑</button><button class="danger-link-btn" type="button" data-delete-id="${r.id}" data-delete-no="${escapeHtml(shipmentDisplayNo(r))}">删除</button>` },
  ]), rows);
  trackingPhotos();bindDeleteButtons();
  window.flow?.render();

  renderSkuCosts(allocations);
  bindEditButtons();

  renderTable("#provider-table", [
    { label: "服务商", render: (r) => r.name },
    { label: "票数", render: (r) => r.count },
    { label: "平均时效", render: (r) => r.avgDays == null ? "-" : `${fmtNum(r.avgDays)} 天` },
    { label: "平均单件费", render: (r) => r.avgCost == null ? "-" : `¥${fmtNum(r.avgCost, 2)}` },
    { label: "延误票", render: (r) => r.delayed },
    { label: "在途风险", render: (r) => r.risk },
    { label: "正常率", render: (r) => `${fmtNum(r.onTimeRate)}%` },
  ], providerStats(rows).sort((a, b) => (a.avgDays ?? 999) - (b.avgDays ?? 999)));

  const alerts = rows.filter((r) => r.status !== "normal");
  $("#alert-list").innerHTML = alerts.length ? alerts.map((r) => `
    <article class="alert-card ${r.status === "delayed" ? "danger" : ""}">
      <h4>${r.provider} · ${escapeHtml(shipmentDisplayNo(r))} · ${r.channel || "-"}</h4>
      <p>${r.status === "delayed" ? `全链路实际 ${r.totalDays} 天，服务商承诺 ${r.promisedDays} 天，超出 ${r.diff} 天。` : `该票尚未海外仓到货，服务商承诺 ${r.promisedDays ?? "-"} 天，需要继续跟进节点。`}</p>
      <p class="muted">送仓 ${fmtDate(r.warehouseDate)}，到港 ${fmtDate(r.portArrivalDate)}，费用 ${fmtMoney(r.costTotal)}</p>
      ${r.remark ? `<p>${r.remark.replace(/\n/g, "<br>")}</p>` : ""}
    </article>
  `).join("") : `<p class="muted">当前筛选下没有延误或风险票。</p>`;
}

function updateDatalists() {
  const allShipments = shipments();
  const setOptions = (id, values) => {
    $(id).innerHTML = [...new Set(values.filter(Boolean))].sort().map((value) => `<option value="${escapeHtml(value)}"></option>`).join("");
  };
  setOptions("#platform-options", [...shopDirectory.platforms(), ...allShipments.map((r) => r.platform), ...costRows.map((r) => r.platform)]);
  setOptions("#provider-options", [...allShipments.map((r) => r.provider), ...costRows.map((r) => r.provider)]);
  const picker=$("#shipment-store"),current=picker.value,names=shopDirectory.names();
  picker.replaceChildren(new Option(names.length?"请选择店铺":"请先在店铺管理新增并启用店铺",""),...names.map(x=>new Option(x,x)));
  picker.value=shopDirectory.name(current);
  setOptions("#channel-options", [...allShipments.map((r) => r.channel), ...costRows.map((r) => r.channel)]);
}

function initFilters() {
  const allShipments = shipments();
  const platforms = [...new Set([...shopDirectory.platforms(),...allShipments.map((r) => r.platform), ...costRows.map((r) => r.platform)].filter(Boolean))].sort();
  const providers = [...new Set([...allShipments.map((r) => r.provider), ...costRows.map((r) => r.provider)].filter(Boolean))].sort();
  const currentPlatform = $("#platform-filter").value || "all";
  const currentStore = $("#store-filter").value || "all";
  const currentProvider = $("#provider-filter").value || "all";
  $("#platform-filter").innerHTML = `<option value="all">全部平台</option>${platforms.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join("")}`;
  $("#platform-filter").value = platforms.includes(currentPlatform) ? currentPlatform : "all";
  const stores = shopDirectory.names();
  $("#store-filter").innerHTML = `<option value="all">全部店铺</option>${stores.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("")}`;
  $("#provider-filter").innerHTML = `<option value="all">全部服务商</option>${providers.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join("")}`;
  $("#store-filter").value = stores.includes(currentStore) ? currentStore : "all";
  $("#provider-filter").value = providers.includes(currentProvider) ? currentProvider : "all";
  updateDatalists();
}

function computedFromData(data) {
  const result = {
    waitDays: dayDiff(data.warehouseDate, data.departureDate),
    firstLegDays: dayDiff(data.departureDate, data.portArrivalDate),
    transferDays: dayDiff(data.portArrivalDate, data.truckDate),
    lastMileDays: dayDiff(data.truckDate, data.overseasArrivalDate),
    fromDepartureDays: dayDiff(data.departureDate, data.overseasArrivalDate),
    totalDays: dayDiff(data.warehouseDate, data.overseasArrivalDate),
  };
  const promised = data.promisedDays === "" ? null : Number(data.promisedDays);
  result.diff = result.totalDays != null && Number.isFinite(promised) ? result.totalDays - promised : null;
  return result;
}

function formDataObject() {
  return Object.fromEntries(new FormData($("#shipment-form")).entries());
}

function formValues() {
  const data = formDataObject();
  const existing = data.recordId && rawShipments().find((row) => row.id === data.recordId);
  return {
    ...existing, declarationItems: declarations.get().length?declarations.get():undefined,
    id: data.recordId || `custom-${Date.now()}`,
    orderDate: data.orderDate,
    masterId: data.masterId.trim(),
    customerOrderNo: data.customerOrderNo.trim(),
    platform: data.platform.trim(),
    store: data.store.trim(),
    provider: data.provider.trim(),
    trackingNo: data.trackingNo.trim(),
    platformShipmentNo: data.platformShipmentNo.trim(),
    channel: data.channel.trim(),
    shipmentStatus: data.shipmentStatus,
    warehouseDate: data.warehouseDate,
    departureDate: data.departureDate,
    portArrivalDate: data.portArrivalDate,
    truckDate: data.truckDate,
    overseasArrivalDate: data.overseasArrivalDate,
    promisedDays: data.promisedDays === "" ? null : Number(data.promisedDays),
    pieces: data.pieces === "" ? null : Number(data.pieces),
    quantity: data.quantity === "" ? null : Number(data.quantity),
    volume: data.volume === "" ? null : Number(data.volume),
    billedVolume: data.billedVolume === "" ? null : Number(data.billedVolume),
    quotedCbmRate: data.quotedCbmRate === "" ? null : Number(data.quotedCbmRate),
    weight: data.weight === "" ? null : Number(data.weight),
    fee: data.fee === "" ? null : Number(data.fee),
    remark: data.remark,
  };
}

function renderFormCalc() {
  const data = formDataObject();
  const calc = computedFromData(data);
  const put = (id, value) => { $(id).textContent = value == null ? "--" : `${value}天`; };
  put("#calc-wait", calc.waitDays);
  put("#calc-first", calc.firstLegDays);
  put("#calc-transfer", calc.transferDays);
  put("#calc-last", calc.lastMileDays);
  put("#calc-from-departure", calc.fromDepartureDays);
  put("#calc-total", calc.totalDays);
  $("#calc-diff").textContent = calc.diff == null ? "--" : `${calc.diff > 0 ? "+" : ""}${calc.diff}天`;
  const unitFee = data.fee !== "" && Number(data.quantity) > 0
    ? fmtNum(Number(data.fee) / Number(data.quantity), 2) : "-";
  $("#linked-shipment-items").querySelectorAll(".sku-unit-fee").forEach((cell) => {
    cell.textContent = unitFee;
  });
}

function fillForm(row) {
  const form = $("#shipment-form");
  form.elements.masterId.value = "";
  form.elements.billedVolume.value = "";
  form.elements.quotedCbmRate.value = "";
  Object.entries(row).forEach(([key, value]) => {
    const field = form.elements[key];
    if (field) field.value = key==="store"?shopDirectory.name(value):value ?? "";
  });
  form.elements.recordId.value = row.id;
  $("#shipment-receive").dataset.key=row.id;
  $("#shipment-receive").hidden=!row.overseasArrivalDate || !shopDirectory.active(row.store);
  form.elements.customerOrderNo.value = row.customerOrderNo
    ?? row.declarationItems?.map(item => item.orderNo).filter(Boolean).join("、") ?? "";
  if (row.declarationItems && row.volume != null) form.elements.volume.value = fmtNum(row.volume, 2);
  form.elements.trackingNo.required = !row.declarationItems;
  const trackingLabel = $("#tracking-no-label");
  if (trackingLabel) trackingLabel.textContent = row.declarationItems ? "物流商单号（选填）" : "物流商单号 *";
  showDeclarationItems(row.declarationItems, row.id);
  $("#save-btn").textContent = "保存修改";
  $("#cancel-edit").style.display = "inline-flex";
  renderFormCalc();
  switchView("create");
}

function resetEditMode() {
  const form = $("#shipment-form");
  form.reset();
  form.elements.recordId.value = "";
  $("#shipment-receive").hidden=true;
  form.elements.trackingNo.required = true;
  const trackingLabel = $("#tracking-no-label");
  if (trackingLabel) trackingLabel.textContent = "物流商单号 *";
  showDeclarationItems();
  $("#save-btn").textContent = "保存记录";
  $("#cancel-edit").style.display = "none";
  renderFormCalc();
}

function shipmentDisplayNo(row) {
  return row.trackingNo || row.customerOrderNo || (row.declarationItems ? `待补单号 · ${row.id.slice(-6).toUpperCase()}` : "-");
}

const declarationImageUrls = [];

function declarationEditor(){
 const panel=$('#linked-shipment-items'), form=$('#shipment-form'), fields=form.elements, body=panel.querySelector('tbody')
 const h=x=>escapeHtml(String(x??'')), btn=(a,t)=>'<button type="button" class="ship-action" data-act="'+a+'">'+t+'</button>'
 panel.querySelector('.section-title').insertAdjacentHTML('beforeend',btn('add','＋ 添加 SKU'))
 panel.querySelector('thead tr').insertAdjacentHTML('afterbegin','<th>产品表</th>')
 panel.querySelector('thead tr').insertAdjacentHTML('beforeend','<th>操作</th>')
 panel.querySelectorAll('th')[7].textContent='单件分摊（元）';panel.querySelectorAll('th')[7].insertAdjacentHTML('afterend','<th>SKU 分摊费（元）</th>')
 const dlg=document.createElement('dialog')
 dlg.id='sku-picker'
 dlg.innerHTML='<header><strong>从产品表选择 SKU</strong>'+btn('close','关闭')+'</header><input type="search" placeholder="搜索 SKU 或品名"><div></div>'
 document.body.append(dlg)
 const search=dlg.querySelector('input'),list=dlg.querySelector('div')
 let rows=[],ticket='',target,products=[],pending=0
 function catalog(){return new Promise((resolve,reject)=>{
  const q=indexedDB.open(productCatalogDatabaseName)
  q.onupgradeneeded=()=>q.transaction.abort()
  q.onerror=()=>q.error.name==='AbortError'?resolve([]):reject(q.error)
  q.onsuccess=()=>{const db=q.result
   if(!db.objectStoreNames.contains('products')){db.close();resolve([]);return}
   const req=db.transaction('products').objectStore('products').getAll()
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);db.close()
  }
 })}
 function picture(el,blob,custom){
  el.replaceChildren()
  if(!custom&&!(blob instanceof Blob)){el.textContent='＋';return}
  const img=new Image();img.alt='SKU 图片';img.width=36;img.height=36
  img.src=custom||URL.createObjectURL(blob)
  if(!custom)img.onload=img.onerror=()=>URL.revokeObjectURL(img.src)
  el.append(img)
 }
 function options(){
  list.replaceChildren()
  products.forEach((x,i)=>{
   if(!keyOf(x.sku+' '+x.name).includes(keyOf(search.value)))return
   const b=document.createElement('button');b.type='button';b.dataset.index=i
   picture(b,x.image);b.append(document.createTextNode(x.sku+'  ·  '+(x.name||'')));list.append(b)
  })
  if(!list.children.length)list.textContent='暂无匹配商品，可直接手填 SKU'
 }
 search.oninput=options
 dlg.onclick=e=>{
  const b=e.target.closest('button');if(!b)return
  if(b.dataset.index!=null){
   const x=products[b.dataset.index]
   Object.assign(rows[target],{sku:x.sku,name:x.name||'',manualImage:''})
   draw()
  }
  dlg.close()
 }
 function draw(){
  body.innerHTML=rows.map((x,i)=>{
   const input=(k,label,num=false)=>'<td><input aria-label="'+label+'" data-col="'+k+'" value="'+h(x[k])+'" '+(num?'type="number" min="'+(k==='quantity'?1:0)+'" step="'+(['allocation','unitFee'].includes(k)?'any':1)+'"':'')+(['sku','quantity'].includes(k)?' required':'')+'></td>'
   return '<tr><td>'+btn('pick','选择')+'</td>'+input('sku','SKU')+'<td><button type="button" title="上传或替换图片" data-act="photo"></button><input hidden type="file" accept="image/*">'+(x.manualImage?btn('restore','还原'):'')+'</td>'+input('name','品名')+input('cartons','箱数',true)+input('unitsPerCarton','件/箱',true)+input('quantity','总件数',true)+input('unitFee','SKU 分摊费',true)+input('allocation','SKU 分摊费合计',true)+input('orderNo','报关订单号')+'<td>'+btn('remove','移除')+'</td></tr>'
  }).join('')
  const cells=[...body.querySelectorAll('[data-act=photo]')]
  const codes=rows.map(x=>x.sku).filter(Boolean)
  cells.forEach((c,i)=>picture(c,null,rows[i].manualImage))
  if(codes.length)Promise.all([readCatalogImages(codes).catch(()=>null),ticket?shipmentImageStore(ticket).catch(()=>null):null]).then(([cat,old])=>cells.forEach((c,i)=>{
   if(c.isConnected)picture(c,cat?.[rows[i].sku]||old?.[rows[i].sku],rows[i].manualImage)
  }))
  totals()
 }
 function totals(){
  if(rows.length){
   fields.quantity.value=sum(rows.map(x=>x.quantity))
   if(rows.some(x=>x.cartons!=null))fields.pieces.value=sum(rows.map(x=>x.cartons))
  }
  const auto=fields.fee.value!==''&&+fields.quantity.value?Number((+fields.fee.value/+fields.quantity.value).toFixed(6)):''
  let cumulative=0;const cents=Math.round(+fields.fee.value*100);body.querySelectorAll('[data-col=unitFee]').forEach((el,i)=>{const x=rows[i],q=+x.quantity||0,prev=cumulative;cumulative+=q;const total=el.closest('tr').querySelector('[data-col=allocation]');if(x.allocation!=null)x.unitFee=q?x.allocation/q:null;if(document.activeElement!==el)el.value=x.unitFee??auto;if(document.activeElement!==total)total.value=x.allocation??(x.unitFee!=null?+(x.unitFee*q).toFixed(2):auto===''?'':(Math.round(cents*cumulative/+fields.quantity.value)-Math.round(cents*prev/+fields.quantity.value))/100);el.title='留空恢复按总数量自动分摊'})
 }
 panel.onclick=async e=>{
  const b=e.target.closest('button[data-act]');if(!b)return
  const i=b.closest('tr')?.sectionRowIndex
  switch(b.dataset.act){
   case 'add':rows.push({sku:'',quantity:rows.length?1:+fields.quantity.value||1});draw();body.lastElementChild.querySelector('input').focus();break
   case 'remove':rows.splice(i,1);if(!rows.length){fields.quantity.value='';fields.pieces.value=''}draw();break
   case 'restore':delete rows[i].manualImage;draw();break
   case 'photo':b.nextElementSibling.click();break
   case 'pick':target=i;search.value='';list.textContent='正在读取产品表…';dlg.showModal();search.focus()
    try{products=await catalog();options()}catch{list.textContent='产品表读取失败，请重试'}break
  }
 }
 panel.oninput=e=>{
  const el=e.target,k=el.dataset.col;if(!k)return
  const x=rows[el.closest('tr').sectionRowIndex]
  x[k]=el.type==='number'?(el.value===''?null:+el.value):el.value
  if(k==='unitFee')delete x.allocation;if(k==='allocation')delete x.unitFee;if(k==='sku'){delete x.manualImage;el.setCustomValidity(el.value.trim()?'':'请填写 SKU')}
  if(['cartons','unitsPerCarton'].includes(k)&&x.cartons&&x.unitsPerCarton)
   el.closest('tr').querySelector('[data-col=quantity]').value=x.quantity=x.cartons*x.unitsPerCarton
  if(k==="cartons"&&rows.every(x=>x.cartons==null))fields.pieces.value=""
  totals()
 }
 panel.onchange=async e=>{
  const el=e.target,x=rows[el.closest('tr')?.sectionRowIndex]
  if(!x)return
  if(['unitFee','allocation'].includes(el.dataset.col))setTimeout(totals,0)
  if(el.dataset.col==='sku'){
   x.sku=x.sku.trim();const sku=x.sku
   try{const match=(await catalog()).find(y=>keyOf(y.sku)===keyOf(sku));if(x.sku===sku&&match){x.name=match.name}}catch{}
   if(el.isConnected&&x.sku===sku){el.value=x.sku;const tr=el.closest("tr");tr.querySelector("[data-col=name]").value=x.name||"";const imgs=await readCatalogImages([x.sku]).catch(()=>({}));if(el.isConnected&&el.value===x.sku)picture(tr.querySelector("[data-act=photo]"),imgs[x.sku])}
  }
  if(el.files?.[0]){
   pending++
   try{const im=await createImageBitmap(el.files[0]),c=document.createElement('canvas'),scale=Math.min(1,240/Math.max(im.width,im.height))
    c.width=Math.max(1,im.width*scale);c.height=Math.max(1,im.height*scale);c.getContext('2d').drawImage(im,0,0,c.width,c.height);im.close()
    x.manualImage=c.toDataURL('image/webp',.84);if(rows.includes(x))draw()
   }catch{alert('图片无法读取，请更换图片')}finally{pending--}
  }
 }
 form.addEventListener('input',e=>{
  if(['quotedCbmRate','volume','billedVolume'].includes(e.target.name)){
   const volume=fields.billedVolume.value||fields.volume.value
   if(volume&&fields.quotedCbmRate.value!=='')fields.fee.value=(volume*fields.quotedCbmRate.value).toFixed(2)
  }
  totals()
 })
 form.addEventListener('submit',e=>{if(pending){e.preventDefault();e.stopImmediatePropagation();alert('请等待图片处理完成')}else totals()},true)
 return {refresh:totals,show(items=[],id){ticket=id;rows=(items||[]).map((x,i)=>({...x,editIndex:i}));panel.hidden=false;draw()},get:()=>rows.map(x=>({...x,sku:x.sku.trim()}))}
}
function trackingProducts(r,fees){
 return (r.declarationItems||[]).map(x=>{
  const val=x.unitFee??r.avgCost
  return '<div class="ship-product">'+(fees?(val==null?'—':fmtMoney(x.allocation??val*x.quantity)+' · '+fmtMoney(val)+'/件'):'<span data-code="'+escapeHtml(x.sku)+'" data-id="'+escapeHtml(r.id)+'">'+(x.manualImage?.startsWith('data:image/')?'<img src="'+escapeHtml(x.manualImage)+'">':'')+'</span>'+escapeHtml(x.sku))+'</div>'
 }).join('')||'—'
}
async function trackingPhotos(){
 const cells=[...document.querySelectorAll('#tracking-table [data-code]:empty')]
 if(!cells.length)return
 const images=await readCatalogImages([...new Set(cells.map(c=>c.dataset.code))]).catch(()=>({})),cache=new Map()
 for(const c of cells){
  const {code,id}=c.dataset
  if(!images[code]&&!cache.has(id))cache.set(id,await shipmentImageStore(id).catch(()=>null))
  const blob=images[code]||cache.get(id)?.[code]
  if(c.isConnected&&blob instanceof Blob){const img=new Image();img.src=URL.createObjectURL(blob);img.onload=img.onerror=()=>URL.revokeObjectURL(img.src);c.append(img)}
 }
}
const declarations=window.erpShipmentEditor=declarationEditor();function showDeclarationItems(...args){declarations.show(...args)}
function setupInlineClearButtons() {
  document.querySelectorAll("#shipment-form label > input:not([type='hidden']), #shipment-form label > select, #shipment-form label > textarea").forEach((field) => {
    if (field.closest(".date-control") || field.closest(".inline-clear")) return;
    const wrap = document.createElement("span");
    wrap.className = "inline-clear";
    field.parentNode.insertBefore(wrap, field);
    wrap.appendChild(field);
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "×";
    button.dataset.clear = field.name;
    button.setAttribute("aria-label", `清空${field.name}`);
    wrap.appendChild(button);
  });
}

let activeDateInput = null;
let pickerMonth = new Date();

function dateValue(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function setupDatePicker() {
  const popover = document.createElement("div");
  popover.className = "date-popover";
  popover.hidden = true;
  document.body.appendChild(popover);

  function renderPicker() {
    if (!activeDateInput) return;
    const selected = activeDateInput.value ? new Date(`${activeDateInput.value}T00:00:00`) : null;
    const year = pickerMonth.getFullYear();
    const month = pickerMonth.getMonth();
    const first = new Date(year, month, 1);
    const start = new Date(year, month, 1 - first.getDay());
    const days = Array.from({ length: 42 }, (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index));
    popover.innerHTML = `
      <div class="date-popover-head">
        <strong>${year}年${month + 1}月</strong>
        <div class="date-nav">
          <button type="button" data-month="-1">‹</button>
          <button type="button" data-month="1">›</button>
        </div>
      </div>
      <div class="date-week">${["日", "一", "二", "三", "四", "五", "六"].map((d) => `<span>${d}</span>`).join("")}</div>
      <div class="date-grid">
        ${days.map((day) => {
          const value = dateValue(day);
          const muted = day.getMonth() !== month ? "is-muted" : "";
          const picked = selected && value === dateValue(selected) ? "is-selected" : "";
          return `<button type="button" class="date-day ${muted} ${picked}" data-date="${value}">${day.getDate()}</button>`;
        }).join("")}
      </div>
      <div class="date-actions">
        <button type="button" data-date-clear>清空</button>
        <button type="button" data-date-today>今天</button>
      </div>
    `;
  }

  function openPicker(input) {
    activeDateInput = input;
    pickerMonth = input.value ? new Date(`${input.value}T00:00:00`) : new Date();
    renderPicker();
    const rect = input.getBoundingClientRect();
    const left = Math.min(rect.left, window.innerWidth - 380);
    popover.style.left = `${Math.max(12, left)}px`;
    popover.style.top = `${Math.min(rect.bottom + 8, window.innerHeight - 360)}px`;
    popover.hidden = false;
  }

  document.querySelectorAll("[data-date-input]").forEach((input) => {
    input.addEventListener("click", () => openPicker(input));
    input.addEventListener("focus", () => openPicker(input));
  });

  popover.addEventListener("click", (event) => {
    const monthChange = event.target.dataset.month;
    const pickedDate = event.target.dataset.date;
    if (monthChange) {
      pickerMonth = new Date(pickerMonth.getFullYear(), pickerMonth.getMonth() + Number(monthChange), 1);
      renderPicker();
      return;
    }
    if (pickedDate && activeDateInput) {
      activeDateInput.value = pickedDate;
      popover.hidden = true;
      renderFormCalc();
      return;
    }
    if (event.target.dataset.dateToday !== undefined && activeDateInput) {
      activeDateInput.value = dateValue(new Date());
      popover.hidden = true;
      renderFormCalc();
      return;
    }
    if (event.target.dataset.dateClear !== undefined && activeDateInput) {
      activeDateInput.value = "";
      popover.hidden = true;
      renderFormCalc();
    }
  });

  document.addEventListener("click", (event) => {
    if (!popover.hidden && !popover.contains(event.target) && !event.target.matches("[data-date-input]")) {
      popover.hidden = true;
    }
  });
}

function bindEditButtons() {
  document.querySelectorAll("[data-edit-id]").forEach((button) => {
    button.addEventListener("click", () => {
      const row = rawShipments().find((item) => item.id === button.dataset.editId);
      if (row) fillForm(row);
    });
  });
}

function bindDeleteButtons() {
  document.querySelectorAll("[data-delete-id]").forEach((button) => {
    button.addEventListener("click", () => {
      const no = button.dataset.deleteNo || "该记录";
      if (!window.confirm(`确认删除 ${no} 吗？`)) return;
      if (window.flow?.locked(button.dataset.deleteId)) return alert("该货件已下推或已付款，不能删除。");
      deleteRecord(button.dataset.deleteId);
      resetEditMode();
      initFilters();
      renderAll();
    });
  });
}

function saveRecord(record) {
  const latest = writeShipmentRecord(record);
  if (baseShipments.some(row => row.id === record.id)) editedBaseShipments = latest;
  else customShipments = latest;
}

function deleteRecord(id) {
  if (baseShipments.some(row => row.id === id)) {
    deletedBaseShipments = [...new Set([...readShipmentList(deletedBaseKey), id])];
    editedBaseShipments = readShipmentList(editedBaseKey).filter((row) => row.id !== id);
    localStorage.setItem(deletedBaseKey, JSON.stringify(deletedBaseShipments));
    localStorage.setItem(editedBaseKey, JSON.stringify(editedBaseShipments));
  } else {
    customShipments = readShipmentList(storageKey).filter((row) => row.id !== id);
    localStorage.setItem(storageKey, JSON.stringify(customShipments));
    if (id.startsWith("custom-declaration-")) shipmentImageStore(id, null).catch(() => {});
  }
}

function switchView(view) {
  if (window.navigateERP) return window.navigateERP(view);
  document.querySelectorAll(".nav-btn").forEach((item) => item.classList.toggle("active", item.dataset.view === view));
  document.querySelectorAll(".view").forEach((item) => item.classList.toggle("active", item.id === view));
  $("#back-to-list").hidden = view !== "create";
  $("#view-title").textContent = {
    dashboard: "全链路经营总览",
    create: "创建货件",
    tracking: "物流时效追踪",
    costs: "头程费用核算",
    providers: "服务商表现分析",
    alerts: "延误预警中心",
  }[view];
}

document.querySelectorAll(".nav-btn").forEach((btn) => btn.addEventListener("click", () => {
  if (btn.dataset.view === "create" && !$("#shipment-form").elements.recordId.value) resetEditMode();
  switchView(btn.dataset.view);
}));
document.querySelectorAll("[data-view-target]").forEach((btn) => btn.addEventListener("click", () => switchView(btn.dataset.viewTarget)));
["#store-filter", "#provider-filter", "#status-filter"].forEach((id) => {
  $(id).addEventListener("input", renderAll);
  $(id).addEventListener("change", renderAll);
});
$("#platform-filter").addEventListener("input", () => {
  initFilters();
  renderAll();
});
$("#platform-filter").addEventListener("change", () => {
  initFilters();
  renderAll();
});
$("#global-search").addEventListener("input", renderAll);
$("#cost-sku-filter").addEventListener("change", renderAll);
$("#shipment-form").addEventListener("input", renderFormCalc);
$("#shipment-form").addEventListener("reset", () => setTimeout(renderFormCalc, 0));
$("#shipment-form").addEventListener("click", (event) => {
  const todayName = event.target.dataset.today;
  const clearName = event.target.dataset.clear;
  if (todayName) $("#shipment-form").elements[todayName].value = new Date().toISOString().slice(0, 10);
  if (clearName) {
    const field = $("#shipment-form").elements[clearName];
    if (field.tagName === "SELECT") field.selectedIndex = 0;
    else field.value = "";
  }
  if (todayName || clearName) renderFormCalc();
});
$("#cancel-edit").addEventListener("click", resetEditMode);
$("#shipment-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const next = formValues();
  if (window.flow && !window.flow.validate(next)) return;
  try{saveRecord(next)}catch(e){alert("保存失败，请检查存储空间："+e.message);return}
  resetEditMode();
  initFilters();
  renderAll();
  switchView("tracking");
});

window.addEventListener("storage", (event) => {
  if (event.key !== null && ![storageKey, editedBaseKey, deletedBaseKey].includes(event.key)) return;
  customShipments = readShipmentList(storageKey);
  editedBaseShipments = readShipmentList(editedBaseKey);
  deletedBaseShipments = readShipmentList(deletedBaseKey);
  initFilters();
  renderAll();
});

setupInlineClearButtons();
setupDatePicker();
initFilters();
resetEditMode();
renderAll();

// Historical shipment workbook import
;(()=>{
'use strict';
const labels=['物流单号','店铺','服务商','下单日期','SKU','总数量','箱数','平台货件号','总 Shipment ID','客户单号','物流渠道','总方数','账单方数','每方报价','实重(KG)','费用(￥)','付款日期','送仓日期','实际开船日期','实际到港日期','卡派时间','海外仓到货时间','承诺天数','备注'];
const aliases={'物流商单号':0,'归属店铺':1,'店铺编号':1,'货代':2,'型号':4,'数量':5,'送仓件数':6,'体积(CBM)':11,'单价':13,'待付金额':15,'头程费用':15,'到货日期':21};
const dlg=document.createElement('dialog'),h=escapeHtml;
dlg.className='lf-dialog';dlg.id='history-preview';document.body.append(dlg);
function show(body,apply){
 dlg.innerHTML='<div class="lf-head"><h3>导入货件</h3><button class="lf-plain">关闭</button></div>'+body+'<p role="alert" style="white-space:pre-wrap;color:#b42318"></p>'+(apply?'<button class="lf-main">确认导入</button>':'');
 dlg.querySelector('button').onclick=()=>dlg.close();
 if(apply)dlg.querySelector('.lf-main').onclick=apply;
 if(!dlg.open)dlg.showModal();
}
let lib;
async function excel(){
 if(window.XLSX)return XLSX;
 if(!lib)lib=new Promise((resolve,reject)=>{
  const s=document.createElement('script');s.src='./vendor/xlsx-0.20.3.full.min.js';
  s.onload=()=>resolve(window.XLSX);s.onerror=()=>{lib=null;reject(Error('Excel 组件加载失败，请重试'))};document.head.append(s);
 });
 return lib;
}
function error(e){show('<p>未导入任何货件</p>');dlg.querySelector('[role=alert]').textContent=e.message}
$('#history-template').onclick=async()=>{
 try{
  const x=await excel(),u=x.utils,b=u.book_new(),sheet=u.aoa_to_sheet([labels]);
  sheet['!cols']=labels.map(()=>({wch:20}));sheet['!autofilter']={ref:'A1:X1'};
  u.book_append_sheet(b,sheet,'历史货件');
  const notes=u.aoa_to_sheet([
   ['填写项','规则'],
   ['必填前六列','物流单号、已启用的店铺名称或编号、服务商、下单日期、SKU、总数量（此行 SKU 件数）。'],
   ['同票多款','一行一个 SKU。相同物流单号合为一票，前六列逐行填。箱数按行相加，平台货件号可不同。'],
   ['整票字段','总方数、账单方数、实重、费用等整票字段仅填一次或重复相同值。费用和每方报价使用人民币。'],
   ['日期','用 YYYY-MM-DD。填付款日期表示已付，须填费用。到货不自动登记入库。'],
   ['编号','长编号及含前导零的编号用文本格式。一个总 Shipment ID 可对应同一货代多票。'],
   ['检查','单号已存在、同票重复 SKU 和平台货件号或数据冲突时整批不写入。请先核对预览。']
  ]);notes['!cols']=[{wch:20},{wch:110}];u.book_append_sheet(b,notes,'填写说明');
  x.writeFile(b,'货件导入模板.xlsx');
 }catch(e){error(e)}
};
function parse(x,sheet,date1904){
 if(!sheet||!sheet['!ref'])throw Error('首个工作表为空');
 const range=x.utils.decode_range(sheet['!ref']);
 if(range.e.r>50000||range.e.c>255)throw Error('请精简首个工作表至 50000 行、256 列以内');
 const table=x.utils.sheet_to_json(sheet,{header:1,raw:false,defval:'',blankrows:true});
 const keys=table.shift().map(v=>String(v).trim());
 const idx=labels.map((label,i)=>keys.includes(label)?keys.indexOf(label):keys.findIndex(k=>Object.hasOwn(aliases,k)&&aliases[k]===i));
 const missing=labels.slice(0,6).filter((_,i)=>idx[i]<0);
 if(missing.length)throw Error('缺少表头：'+missing.join('、'));
 const existing=rawShipments(),known=new Set(existing.map(r=>keyOf(r.trackingNo))),groups=new Map(),masters=new Map(existing.filter(r=>r.masterId).map(r=>[r.masterId,r.provider]));
 const errors=[];
 table.forEach((line,index)=>{
  if(!line.some(v=>String(v).trim()))return;
  try{
   const get=i=>{
    const v=String(line[idx[i]]??'').trim();
    if(/[<>]/.test(v))throw Error(labels[i]+' 含不支持的符号');
    if(!v&&i<6)throw Error('请填写'+labels[i]);
    return v;
   };
   function number(i,min=0,integer=false){
    const value=get(i);if(!value)return null;
    const raw=sheet[x.utils.encode_cell({r:range.s.r+index+1,c:range.s.c+idx[i]})];
    const n=raw?.t==='n'?raw.v:Number(value.replace(/^\s*[¥￥]/,'').replace(/,(?=\d{3}(?:,|\.|$))/g,''));
    if(!Number.isFinite(n)||n<min||integer&&!Number.isSafeInteger(n))throw Error(labels[i]+' 数字无效');
    return n;
   }
   function date(i){
    let v=get(i);if(!v)return '';
    const cell=sheet[x.utils.encode_cell({r:range.s.r+index+1,c:range.s.c+idx[i]})];
    if(cell?.t==='n'&&cell.v>0&&cell.v<100000){
     const d=x.SSF.parse_date_code(cell.v,{date1904});v=d.y+'-'+d.m+'-'+d.d;
    }
    const m=v.match(/^(\d{4})[./-](\d\d?)[./-](\d\d?)(?:[ T].*)?$/);
    const iso=m&&[m[1],m[2].padStart(2,'0'),m[3].padStart(2,'0')].join('-');
    if(!iso||!Number.isFinite(Date.parse(iso))||new Date(iso).toISOString().slice(0,10)!==iso)throw Error(labels[i]+' 日期无效');
    return iso;
   }
   const trackingNo=get(0),key=keyOf(trackingNo),store=shopDirectory.name(get(1));
   if(known.has(key))throw Error('物流单号已存在 '+trackingNo);
   if(!store||!shopDirectory.active(store))throw Error('未登记或已停用的店铺 '+get(1));
   const fields={store,provider:get(2),orderDate:date(3),masterId:get(8),customerOrderNo:get(9),channel:get(10),volume:number(11),billedVolume:number(12),quotedCbmRate:number(13),weight:number(14),fee:number(15),paidDate:date(16),warehouseDate:date(17),departureDate:date(18),portArrivalDate:date(19),truckDate:date(20),overseasArrivalDate:date(21),promisedDays:number(22,0,true),remark:get(23)};
   const r=groups.get(key)||{trackingNo,id:'history-'+crypto.randomUUID(),platform:shopDirectory.platform(store),quantity:0,pieces:null,declarationItems:[]};
   for(const [k,v] of Object.entries(fields)){
    if(r[k]!=null&&r[k]!==''&&v!==null&&v!==''&&r[k]!==v)throw Error('同票信息不一致，请核对 '+trackingNo);
    if(r[k]==null||r[k]==='')r[k]=v;
   }
   if(r.masterId){
    if(masters.has(r.masterId)&&masters.get(r.masterId)!==r.provider)throw Error('同一总 Shipment ID 只能对应一个货代');
    masters.set(r.masterId,r.provider);
   }
   const sku=get(4),quantity=number(5,1,true),cartons=number(6,1,true),platformShipmentNo=get(7);
   if(r.declarationItems.some(a=>keyOf(a.sku)===keyOf(sku)&&keyOf(a.platformShipmentNo)===keyOf(platformShipmentNo)))throw Error('同票 SKU 和平台货件号重复 '+sku);
   r.declarationItems.push({sku,quantity,cartons,platformShipmentNo,name:'',unitsPerCarton:cartons&&quantity%cartons===0?quantity/cartons:null,orderNo:get(9)});
   r.quantity+=quantity;if(cartons)r.pieces+=cartons;
   r.shipmentStatus=r.overseasArrivalDate?'完成':'在途';
   r.platformShipmentNo=r.declarationItems.length===1?platformShipmentNo:'';
   groups.set(key,r);
  }catch(e){errors.push('第 '+(range.s.r+index+2)+' 行：'+e.message)}
 });
 const tickets=[...groups.values()];
 for(const r of tickets){if(r.fee==null&&r.quotedCbmRate!=null&&(r.billedVolume||r.volume)>0)r.fee=Math.round(((r.billedVolume||r.volume)*r.quotedCbmRate+1e-9)*100)/100;
  if(r.paidDate&&r.fee==null)errors.push(r.trackingNo+' 已填付款日期，请补充费用');
  if(r.pieces&&r.declarationItems.some(i=>!i.cartons))errors.push(r.trackingNo+' 箱数不完整，请全部填写或全部留空');
  const ds=[r.orderDate,r.warehouseDate,r.departureDate,r.portArrivalDate,r.truckDate,r.overseasArrivalDate].filter(Boolean);
  if(ds.some((d,i)=>i&&ds[i-1]>d))errors.push(r.trackingNo+' 物流日期先后顺序有误');
  for(const item of r.declarationItems)item.orderNo=r.customerOrderNo;
 }
 if(errors.length)throw Error(errors.length+' 处错误\n'+errors.slice(0,30).join('\n'));
 if(!tickets.length)throw Error('请在表头下填写货件数据');
 return tickets;
}
$('#history-import').onclick=()=>$('#history-file').click();
$('#history-file').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return;
 try{
  if(file.size>12*1024*1024)throw Error('单次导入文件请控制在 12 MB 内');
  const x=await excel(),book=x.read(await file.arrayBuffer(),{type:'array',cellFormula:false});
  const revision=localStorage.getItem(storageKey);
  if(revision!==null&&JSON.stringify(customShipments)!==revision)throw Error('数据已变化，请刷新重试');
  const tickets=parse(x,book.Sheets[book.SheetNames[0]],!!book.Workbook?.WBProps?.date1904);
  show('<p>共 '+tickets.length+' 票 · '+sum(tickets.map(r=>r.quantity))+' 件。按物流单号合并，费用按整票计算。入库需另行登记。</p><div class="lf-scroll" style="max-height:50vh"><table><thead><tr><th>物流单号</th><th>店铺</th><th>货代</th><th>SKU × 件数</th><th>费用（元）</th><th>付款日期</th></tr></thead><tbody>'+tickets.map(r=>'<tr>'+[r.trackingNo,r.store,r.provider,r.declarationItems.map(i=>i.sku+' × '+i.quantity).join('、'),r.fee??'—',r.paidDate||'—'].map(v=>'<td>'+h(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>',()=>{
   if(revision!==localStorage.getItem(storageKey))return error(Error('货件已更新，请重新导入核对'));
   const before=customShipments;
   try{
    customShipments=[...tickets.map(({paidDate,...r})=>r),...before];
    localStorage.setItem(storageKey,JSON.stringify(customShipments));
    flow.syncLines(tickets);
   }catch(err){
    customShipments=before;
    if(revision===null)localStorage.removeItem(storageKey);else localStorage.setItem(storageKey,revision);
    return error(err);
   }
   dlg.close();initFilters();window.navigateERP('tracking');
  });
 }catch(err){error(err)}
};
})();
