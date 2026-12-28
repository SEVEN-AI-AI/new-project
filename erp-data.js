// ERP V1.0
window.erpData = (() => {
  'use strict';

  const key = 'erp.v1.store-and-ads.v1';
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City' }).format(new Date());
  const day = 86400000;
  const iso = time => new Date(time).toISOString().slice(0, 10);
  const shift = (date, days) => iso(Date.parse(date) + days * day);
  const unique = values => [...new Set(values)].sort();
  const sum = (rows, field) => rows.reduce((total, row) => total + Number(row[field] || 0), 0);
  const between = (rows, start, end) => rows.filter(row => row.date >= start && row.date <= end);
  const orderKey = row => JSON.stringify([row.date, row.sku, row.store]);

  function escape(value) {
    const span = document.createElement('span');
    span.textContent = value ?? '';
    return span.innerHTML;
  }

  function seed() {
    return { ads: [], orders: [], history: [], extraSkus: [], extraMonths: [] };
  }

  function read() {
    const saved = localStorage.getItem(key);
    if (saved) return JSON.parse(saved);
    const data = seed();
    localStorage.setItem(key, JSON.stringify(data));
    return data;
  }

  function aggregateOrders(lines,resolve=row=>row.sku){
    const groups=new Map();
    for(const row of lines){
      const sku=resolve(row);
      if(!sku)continue;
      const key=orderKey({...row,sku});
      if(!groups.has(key))groups.set(key,{date:row.date,store:row.store,sku,product_name:row.product_name,
        ids:new Set(),quantity:0,cents:0});
      const group=groups.get(key);
      group.ids.add(row.orderId);
      group.quantity+=row.quantity;
      group.cents+=row.cents;
    }
    return [...groups.values()].map(({ids,cents,...row})=>({...row,orderIds:[...ids],orders:ids.size,gmv:cents/100}));
  }
  function orderCount(rows){
    const ids=new Set();
    let count=0;
    for(const row of rows){
      if(row.orderIds)for(const id of row.orderIds)ids.add(id);
      else count+=row.orders;
    }
    return count+ids.size;
  }
  async function orderBatch(){
    
    const response=await fetch('/api/v1/orders',{cache:'no-store'});
    if(!response.ok)throw Error('订单数据加载失败');
    const batch=await response.json();
    if(!batch.every(b=>b.store==='跨境1店'&&b.paid.every(r=>r.store===b.store&&r.date===b.date)))throw Error('订单批次不匹配');
    return batch;
  }
  function totals(orders, ads) {
    orders=orders.filter(row=>!row.status||row.status==='paid');
    const gmv = sum(orders, 'gmv');
    const spend = sum(ads, 'spend');
    return {
      gmv, orders: orderCount(orders), skus: new Set(orders.map(row => row.sku)).size,
      ad_spend: spend, ad_gmv: sum(ads, 'revenue'),
      roi: spend ? gmv / spend : null, tacos: gmv ? spend / gmv * 100 : null,
    };
  }

  function periodBounds(date, period) {
    const anchor = new Date(date);
    if (period === 'month') {
      const nextMonth = Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 1);
      return [date.slice(0, 7) + '-01', iso(nextMonth - day)];
    }
    if (period === 'week') {
      const monday = shift(date, -((anchor.getUTCDay() + 6) % 7));
      return [monday, shift(monday, 6)];
    }
    return [date, date];
  }

  function overview(orders, ads, date, period) {
    const [start, end] = periodBounds(date, period);
    const aggregate = (from, to) => totals(between(orders, from, to), between(ads, from, to));
    const previous = periodBounds(shift(start, -1), period);
    const lastYear = period === 'month' ? (Number(start.slice(0, 4)) - 1) + start.slice(4) : shift(start, -364);
    const current = aggregate(start, end);
    const result = {
      start, end, current, daily: [], delta: {},
      mom: aggregate(...previous), yoy: aggregate(...periodBounds(lastYear, period)),
    };
    for (const mode of ['mom', 'yoy']) {
      result.delta[mode] = {};
      for (const [field, value] of Object.entries(current)) {
        const prior = result[mode][field];
        result.delta[mode][field] = prior && value != null ? (value - prior) / Math.abs(prior) * 100 : null;
      }
    }
    for (let date = start; date <= end; date = shift(date, 1)) {
      result.daily.push({ date, ...aggregate(date, date) });
    }
    return result;
  }

  function orderChart(orders, date, sku, days) {
    const axis = sku ? 'date' : 'sku';
    const start = sku ? shift(date, 1 - days) : date;
    const details = between(orders, start, date).filter(row => !sku || row.sku === sku);
    const groups = new Map();

    for (const row of details) {
      if(row.status&&row.status!=="paid")continue;
      const label = row[axis];
      if (!groups.has(label)) groups.set(label, { ...row, label, orders: 0, gmv: 0 });
      const group = groups.get(label);
      group.orders += row.orders;
      group.gmv += row.gmv;
    }
    const bars = [...groups.values()].sort((a, b) => sku ? a.date.localeCompare(b.date) : b.gmv - a.gmv);
    details.sort((a, b) => b.date.localeCompare(a.date) || (b.time||'').localeCompare(a.time||'') || b.gmv - a.gmv);
    return { date, start, end: date, axis, bars, details, summary: totals(details, []) };
  }

  // A paired platform day replaces a manual row with the same store/date/product key.
  function adRecords(ads, query) {
    const records=between(ads, query.get('start')||'', query.get('end')||'9999-12-31')
      .map(a=>({...a,product_sku:a.sku,site:a.site||'MX',orders:a.ad_orders??null,
        sales:a.revenue,organicOrders:a.organic_orders??null,organicGmv:a.organic_gmv,
        gmv:a.organic_gmv==null?null:a.revenue+a.organic_gmv}))
      .sort((a,b)=>b.date.localeCompare(a.date)||b.spend-a.spend||b.gmv-a.gmv);
    const summary={};
    for(const field of ['impressions','clicks','spend','orders','sales','organicOrders','organicGmv','gmv','organic_sales','ad_sales'])
      summary['total_'+field]=sum(records,field);
    for(const field of ['gmv','orders','organicOrders','organicGmv','organic_sales','ad_sales'])if(records.some(r=>r[field]==null))summary['total_'+field]=null;
    return { records,summary };
  }

  const profitDb=new Promise((resolve,reject)=>{
    const req=indexedDB.open('erp.v1.daily-profit',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('daily',{keyPath:'id'});
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  async function dailyProfit(batch,ads){
    await erpFx.update();
    await window.syncProfitClock?.();
    const pricing=window.dailyPriceLookup(),map=await listing.orderResolver();
    const byProduct=new Map((await listing.catalog()).map(p=>[p.sku,listing.code(p)]));
    const rows=new Map(),coverage=new Set();
    const key=r=>JSON.stringify([r.store,r.date,r.paired,r.sku]);
    const scope=r=>JSON.stringify([r.store,r.date]);
    function add(r){
      if(!rows.has(key(r)))rows.set(key(r),{date:r.date,store:r.store,sku:r.sku,paired:r.paired,
        product_sku:r.sku,quantity:null,orders:null,gmv:null,ad_spend:0});
      return rows.get(key(r));
    }
    for(const group of batch||[]){
      if(!shopDirectory.active(group.store))continue;
      coverage.add(scope(group));
      const separate=new Map();
      for(const r of group.paid){
        const sku=map(r);
        const paired=!!sku;
        if(!separate.has(paired))separate.set(paired,[]);
        separate.get(paired).push({...r,sku:sku||r.sku});
      }
      for(const [paired,lines] of separate)for(const sale of aggregateOrders(lines)){
        Object.assign(add({...sale,paired}),sale);
      }
    }
    for(const ad of ads){
      if(ad.store!=='跨境1店'||!ad.spend)continue;
      const row=add({...ad,paired:!!ad.paired});
      row.ad_spend+=ad.spend;
    }
    const money=n=>Math.round((n+Number.EPSILON)*100)/100;
    const todayMX=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City'}).format(new Date());
    const db=await profitDb;
    return new Promise((resolve,reject)=>{
    const tx=db.transaction('daily','readwrite'),table=tx.objectStore('daily'),out=[];
    tx.oncomplete=()=>resolve(out);
    tx.onabort=()=>reject(tx.error||Error('每日盈利存档失败'));
    for(const r of rows.values()){
      const code=r.paired?byProduct.get(r.product_sku):r.sku;
      const id=JSON.stringify([shopDirectory.identity(r.store),r.date,r.paired,code||r.sku]);
      const request=table.get(id);
      request.onsuccess=()=>{
      const saved=request.result;
      const covered=coverage.has(scope(r));
      if(covered&&r.orders==null)Object.assign(r,{orders:0,gmv:0,quantity:0,orderIds:[]});
      const price=r.paired?(code?pricing(r.store,code,r.date):{reason:'缺少产品编码'}):{reason:'待配对'};
      const frozen=!price.locked&&r.date<todayMX&&Number.isFinite(saved?.unit);
      const unit=frozen?saved.unit:price.unit??null;
      const basis=frozen?saved.basis:price.basis;
      const total=!covered?null:r.orders===0?0:unit==null?null:money(unit*r.orders);
      const spend=money(r.ad_spend);
      const rmbUnit=frozen&&Number.isFinite(saved?.rmbUnit)?saved.rmbUnit:price.rmb??null;
      const result={...r,rmbUnit,sku:code||r.sku,unit,basis,reason:unit==null?price.reason:null,total_profit:total,ad_spend:spend,
        net_profit:total==null?null:money(total-spend)};
      out.push(result);
      if(covered&&r.paired&&unit!=null&&shopDirectory.same(r.store,'跨境1店')){
        const record={rmbUnit,formula:'orders-v1',id,date:r.date,store:r.store,sku:code,unit,basis,quantity:r.quantity,orders:r.orders,gmv:r.gmv,total,spend,net:result.net_profit};
        if(JSON.stringify(record)!==JSON.stringify(saved))table.put(record);
      }
      };
    }
    });
  }
  async function get(url) {
    const { pathname, searchParams: query } = new URL(url, location.href);
    const path = pathname.replace(/^\/api\//, '/');
    const data = read();
    // Platform snapshots are ingested separately by listing.js.
    const store = query.get('store');
    const sku = query.get('sku');
    const date = query.get('date') || today;
    const byStore = row => shopDirectory.active(row.store) && (!store || shopDirectory.same(row.store,store));
    const batch=path.startsWith('/dashboard/')||path==='/profit'?await orderBatch():null;
    for(const group of batch||[]){
      data.orders=data.orders.filter(r=>r.store===group.store&&r.date!==group.date).concat(aggregateOrders(group.paid));
    }
    const orders = data.orders.filter(byStore);
    const merged=new Map(data.ads.map(a=>[orderKey(a),a]));
    if(window.listing && (path.startsWith('/ad')||path==='/profit')){
      const diagnostics=path.startsWith('/ad-records')||path==='/profit';
      const rows=await listing.daily({includePending:diagnostics,status:path==='/ad-records'?query.get('status'):null});
      for(const row of rows){
        const id=orderKey(row);
        // A platform SKU and a matched product SKU can have the same text.
        if(!row.paired && merged.get(id)?.paired)merged.set('pending:'+id,row);
        else {
          if(row.paired && merged.get(id)?.paired===false)merged.set('pending:'+id,merged.get(id));
          merged.set(id,row);
        }
      }
    }
    const ads = [...merged.values()].filter(row => byStore(row) && (!sku || row.sku === sku));
    switch (path) {
      case '/dashboard/meta': {
        const dates = unique(orders.map(row => row.date)).reverse();
        return { dates, latest_date: dates[0], skus: unique(orders.map(row => row.sku)),
          stores: unique([...orders, ...ads].map(row => row.store)) };
      }
      case '/dashboard/overview': return overview(orders, ads, date, query.get('period'));
      case '/dashboard/order-chart': return orderChart(orders, date, sku, Number(query.get('days')) || 30);
      case '/dashboard/imports': return data.history;
      case '/ads': return ads;
      case '/ads/months': return unique([...data.extraMonths, ...ads.map(row => row.year_month)]);
      case '/ads/skus': return unique([...data.extraSkus, ...ads.map(row => row.sku)]);
      case '/ad-records': return adRecords(ads, query);
      case '/ad-records/skus': return unique(ads.map(row => row.sku));
      case '/ad-records/stores': return unique(ads.map(row => row.store));
      case '/profit': return dailyProfit(batch,ads);
      default: throw new Error('暂不支持该查询');
    }
  }

  let spreadsheetLibrary;
  function loadExcel() {
    if (!spreadsheetLibrary) {
      spreadsheetLibrary = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = './vendor/xlsx-0.20.3.full.min.js';
        script.onload = () => resolve(window.XLSX);
        script.onerror = () => {
          spreadsheetLibrary = null;
          reject(new Error('Excel 组件加载失败，请重试'));
        };
        document.head.appendChild(script);
      });
    }
    return spreadsheetLibrary;
  }

  const headers = {
    date: ['日期', '销售日期', '订单日期', 'fecha de venta', 'order date', 'sale date', 'date'],
    sku: ['sku', '商品编码', '卖家sku', 'seller sku', '型号'], store: ['店铺', 'store'],
    product_name: ['商品标题', '商品名称', 'product title', 'item title', 'titulo'],
    orders: ['销量', '单位', '数量', 'units', 'quantity', 'unidades'],
    gmv: ['产品收入(USD)', '产品收入', '销售额(USD)', 'product revenue', 'item revenue', 'ingreso por producto', 'sales'],
    impressions: ['曝光', '曝光量', 'impressions'], clicks: ['点击', '点击量', 'clicks'],
    cpc_usd: ['CPC(USD)', 'CPC(US)', 'CPC'], budget_usd: ['预算', 'budget'],
    organic_sales: ['自然销量'], ad_sales: ['广告销量'], organic_orders:['自然订单'], ad_orders:['广告订单','订单'], organic_gmv:['自然GMV','自然销售额','自然销售额(USD)'],
    spend: ['花费($)','花费(US)', '花费(USD)', '花费', '广告花费', 'spend'],
    revenue: ['销售额($)','收入(US)', '收入(USD)', '收入', '销售额', '广告销售额', 'revenue'],
    unit_profit: ['单件利润'], problem: ['问题'], action: ['调整动作'], note: ['运营感受'],
  };
  const normalize = value => String(value ?? '').toLowerCase().replace(/\s+/g, '').replace(/（/g, '(').replace(/）/g, ')');
  const aliases = new Map(Object.entries(headers).flatMap(([key, names]) => names.map(name => [normalize(name), key])));

  function parseDate(value) {
    if (value instanceof Date) return iso(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()));
    if (typeof value === 'number') return iso(Date.UTC(1899, 11, 30) + Math.floor(value) * day);
    const text = String(value || '').trim();
    const date = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (date) return iso(Date.UTC(+date[1], +date[2] - 1, +date[3]));
    const match = text.match(/^([一二三四五六七八九十]+)月\s*(\d+)[,，]?\s*(\d{4})/);
    if (match) {
      const month = '一 二 三 四 五 六 七 八 九 十 十一 十二'.split(' ').indexOf(match[1]);
      if (month >= 0) return iso(Date.UTC(+match[3], month, +match[2]));
    }
    const time = Date.parse(text);
    return Number.isFinite(time) ? iso(time) : '';
  }

  function identifier(value) {
    const text = String(value ?? '').trim();
    if (!text || /[<>"'&]/.test(text)) throw new Error('请检查 SKU 或店铺名称');
    return text;
  }

  function numeric(value) {
    const number = Number(String(value ?? '').replace(/[$,\s]/g, ''));
    if (!Number.isFinite(number)) throw new Error('报表包含无法识别的数值');
    return number;
  }

  async function parseFile(file, isOrder, store) {
    const excel = await loadExcel();
    const bytes = await file.arrayBuffer();
    const book = excel.read(bytes, { type: 'array', cellDates: true, codepage: 65001 });
    const rows = [];
    for (const sheet of book.SheetNames) {
      const grid = excel.utils.sheet_to_json(book.Sheets[sheet], { header: 1, defval: '', blankrows: false });
      const first = grid.slice(0, 15).findIndex(row => {
        const keys = row.map(value => aliases.get(normalize(value)));
        return keys.includes('date') && (isOrder ? keys.includes('sku') && keys.includes('gmv')
          : keys.includes('impressions') || keys.includes('spend'));
      });
      if (first < 0) continue;
      const keys = grid[first].map(value => aliases.get(normalize(value)));
      for (const values of grid.slice(first + 1)) {
        const row = Object.fromEntries(keys.map((field, i) => [field, values[i]]).filter(([field]) => field));
        const date = parseDate(row.date);
        if (!date || (isOrder && !row.sku)) continue;
        const record = { date, sku: identifier(row.sku || sheet), store: identifier(store || row.store || '跨境1店'),
          product_name: String(row.product_name || row.sku || sheet) };
        if (isOrder) {
          record.orders = numeric(row.orders || 1);
          record.gmv = numeric(row.gmv);
        } else {
          record.year_month = date.slice(0, 7);
          for (const field of ['impressions', 'clicks', 'cpc_usd', 'budget_usd', 'organic_sales', 'ad_sales', 'spend', 'revenue']) {
            record[field] = ['organic_sales','ad_sales'].includes(field)&&!String(row[field]??'').trim()?null:numeric(row[field]);
          }
          for(const k of ['ad_orders','organic_orders','organic_gmv'])if(row[k]!=null&&row[k]!=='')record[k]=numeric(row[k]);
          if (row.unit_profit !== undefined) record.unit_profit = numeric(row.unit_profit);
          for (const field of ['note', 'problem', 'action']) record[field] = String(row[field] ?? '');
        }
        rows.push(record);
      }
    }
    if (!rows.length) throw new Error('未找到可导入的明细，请核对日期和表头。');
    return rows;
  }

  function importOrders(data, rows, file) {
    const batch = new Map();
    for (const row of rows) {
      const key = orderKey(row);
      const existing = batch.get(key);
      if (existing) {
        existing.gmv += row.gmv;
        existing.orders += row.orders;
      } else batch.set(key, { ...row });
    }
    data.orders = data.orders.filter(row => !batch.has(orderKey(row))).concat([...batch.values()]);
    const dates = unique(rows.map(row => row.date));
    const result = { date_from: dates[0], date_to: dates.at(-1), imported: batch.size,
      detail_rows: rows.length, summary: totals(rows.filter(row => row.date === dates.at(-1)), []) };
    data.history.unshift({ id: (data.history[0]?.id || 0) + 1, source_file: file.name, record_count: batch.size,
      import_time: new Date().toLocaleString('zh-CN'), status: '成功', note: rows[0].store,
      date_from: result.date_from, date_to: result.date_to });
    data.history = data.history.slice(0, 50);
    return result;
  }

  function importAds(data, rows, file) {
    const indexed = new Map(data.ads.map(row => [orderKey(row), row]));
    let nextId = Math.max(0, ...data.ads.map(row => row.id)) + 1;
    for (const row of rows) {
      const key = orderKey(row);
      const existing = indexed.get(key);
      indexed.set(key, { ...existing, ...row, id: existing?.id ?? nextId++ });
    }
    data.ads = [...indexed.values()];
    return { records: rows.length, file: file.name, sku: rows[0].sku, month: rows[0].year_month };
  }

  async function exportAds(month) {
    try {
      const excel = await loadExcel();
      const rows = read().ads.filter(row => !month || row.year_month === month);
      if (!rows.length) throw new Error('当前月份没有可导出的数据');
      const fields = Object.keys(headers).filter(key => !['gmv', 'orders'].includes(key));
      const grid = [fields.map(key => headers[key][0]), ...rows.map(row => fields.map(key => row[key] ?? ''))];
      const book = excel.utils.book_new();
      excel.utils.book_append_sheet(book, excel.utils.aoa_to_sheet(grid), '广告数据');
      excel.writeFile(book, '广告数据-' + month + '.xlsx');
    } catch (error) {
      window.showToast(error.message, 'error');
    }
  }

  function calculateWeeks(data, month) {
    const groups = new Map();
    for (const row of data.ads.filter(row => row.year_month === month)) {
      const [monday] = periodBounds(row.date, 'week');
      const key = JSON.stringify([row.store, row.sku, monday]);
      if (!groups.has(key)) groups.set(key, { sku: row.sku, store: row.store, monday, sales: 0, spend: 0, revenue: 0 });
      const week = groups.get(key);
      week.sales += row.organic_sales + row.ad_sales;
      week.spend += row.spend;
      week.revenue += row.revenue;
    }
    data.weeks ??= {};
    data.weeks[month] = [...groups.values()];
  }

  async function change(path, body) {
    const file = body instanceof FormData && body.get('file');
    const isOrder = path === '/dashboard/import-file';
    const rows = file && await parseFile(file, isOrder, body.get('store'));
    const data = read();
    let result = {};
    if (isOrder) result = importOrders(data, rows, file);
    else if (path === '/sync/excel-file') result = importAds(data, rows, file);
    else if (path === '/profit') {
      for (const row of data.ads) {
        if (row.sku === body.sku && row.date === body.date && (!body.store || row.store === body.store)) {
          row.unit_profit = body.unit_profit;
        }
      }
    } else if (path === '/ads/skus') {
      result.sku = identifier(body.sku);
      data.extraSkus = unique([...data.extraSkus, result.sku]);
    } else if (path === '/ads/months') {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(body.month)) return { error: '月份格式应为 YYYY-MM' };
      data.extraMonths = unique([...data.extraMonths, body.month]);
    } else if (path.startsWith('/ads/skus/')) {
      const sku = decodeURIComponent(path.slice('/ads/skus/'.length));
      data.ads = data.ads.filter(row => row.sku !== sku);
      data.extraSkus = data.extraSkus.filter(value => value !== sku);
    } else if (path.startsWith('/ads/months/')) {
      const month = path.slice('/ads/months/'.length);
      data.ads = data.ads.filter(row => row.year_month !== month);
      data.extraMonths = data.extraMonths.filter(value => value !== month);
    } else if (/^\/ads\/\d+$/.test(path)) {
      const row = data.ads.find(row => row.id === Number(path.split('/').at(-1)));
      if (!row) throw new Error('该明细已删除，请刷新');
      Object.assign(row, body);
    } else if (path === '/weekly/calculate') calculateWeeks(data, body.month);
    else throw new Error('请通过浏览按钮选择本地文件');
    localStorage.setItem(key, JSON.stringify(data));
    return { ok: true, ...result };
  }

  async function request(url, options = {}) {
    try {
      const result = options.method ? await change(url.replace(/^\/api\//, '/'), options.body) : await get(url);
      return Response.json(result);
    } catch (error) {
      return Response.json({ ok: false, error: error.message }, { status: 400 });
    }
  }

  return { orderBatch, orderCount, request, get, post: change, put: change, remove: change, exportAds, escape, today };
})();
