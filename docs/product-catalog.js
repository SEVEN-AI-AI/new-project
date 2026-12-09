(function () {
  'use strict';

  const legacyCatalogKey = 'new-project.preview.product-catalog-v1';
  const carrierDefaultsKey = 'new-project.preview.carrier-defaults-v1';
  const carrierDeclarations = window.carrierDeclarations;
  const byId = (id) => document.getElementById(id);
  const search = byId('product-search');
  const selectAll = byId('product-select-all');
  const openDeclarationButton = byId('declaration-open');
  const productDialog = byId('product-dialog');
  const productForm = byId('product-form');
  const declarationDialog = byId('declaration-dialog');
  const declarationForm = byId('declaration-form');
  const imageInput = productForm.elements.namedItem('image');
  const imagePreview = byId('product-image-preview');
  const thumbnailUrls = [];
  const selectedSkus = new Set();
  const textFields = [
    'sku', 'name', 'englishName', 'material', 'hsCode', 'description', 'materialEn',
    'purposeZh', 'purposeEn', 'brand', 'model', 'battery', 'magnet', 'liquid', 'powder', 'dangerous',
  ];
  const numberFields = [
    'unitsPerCarton', 'lengthCm', 'widthCm', 'heightCm', 'declaredUnitPrice', 'cartonGrossWeight', 'unitWeight',
  ];
  let products = [];
  let editingSku = null;
  let editingImage = null;
  let previewUrl = null;
  let savingProduct = false;
  let declarationItems = [];
  let linkedShipment = null;
  let generatingDeclaration = false;

  const catalogDatabase = new Promise((resolve, reject) => {
    const open = indexedDB.open('new-project.preview.product-catalog', 2);
    open.onupgradeneeded = (event) => {
      if (event.oldVersion === 0) {
        const records = open.result.createObjectStore('products', { keyPath: 'sku' });
        const legacy = JSON.parse(localStorage.getItem(legacyCatalogKey) || JSON.stringify([
  {
    "sku": "TEST-A",
    "name": "桌面收纳盒（示例）",
    "englishName": "Storage box (sample)",
    "material": "ABS",
    "hsCode": "0000000001",
    "unitsPerCarton": 24,
    "lengthCm": 50,
    "widthCm": 40,
    "heightCm": 30,
    "description": "仅供测试。可编辑描述、上传图片并生成报关单。",
    "materialEn": "Sample material",
    "purposeZh": "示例收纳",
    "purposeEn": "Sample storage",
    "brand": "无",
    "model": "TEST-MODEL",
    "declaredUnitPrice": 12.59,
    "cartonGrossWeight": 15.25,
    "unitWeight": 0.5,
    "battery": "否",
    "magnet": "否",
    "liquid": "否",
    "powder": "否",
    "dangerous": "否"
  },
  {
    "sku": "TEST-B",
    "name": "布艺收纳袋（示例）",
    "englishName": "Storage bag (sample)",
    "material": "聚酯纤维",
    "hsCode": "0000000002",
    "unitsPerCarton": 12,
    "lengthCm": 40,
    "widthCm": 35,
    "heightCm": 25,
    "description": "仅供测试。可与另一个 SKU 一起生成报关单。",
    "materialEn": "Sample material",
    "purposeZh": "示例收纳",
    "purposeEn": "Sample storage",
    "brand": "无",
    "model": "TEST-MODEL",
    "declaredUnitPrice": 12.59,
    "cartonGrossWeight": 15.25,
    "unitWeight": 0.5,
    "battery": "否",
    "magnet": "否",
    "liquid": "否",
    "powder": "否",
    "dangerous": "否"
  }
]));
        for (const product of legacy) {
          records.add({ ...product, description: product.description ?? '', image: null });
        }
      }
      open.result.createObjectStore('declarationSequences');
    };
    open.onsuccess = () => {
      open.result.onversionchange = () => open.result.close();
      resolve(open.result);
    };
    open.onerror = () => reject(open.error);
    open.onblocked = () => setMessage('product-status', '请关闭其他仍打开旧版产品页的标签，再刷新此页。');
  });

  function setMessage(id, message = '') {
    const element = byId(id);
    element.textContent = message;
    element.hidden = !message;
  }

  async function allocateOrderNumbers(count) {
    const dateParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date());
    const { year, month, day } = Object.fromEntries(dateParts.map(({ type, value }) => [type, value]));
    const date = `${year}${month}${day}`;
    const db = await catalogDatabase;
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('declarationSequences', 'readwrite');
      const sequences = transaction.objectStore('declarationSequences');
      const request = sequences.get(date);
      let numbers;
      transaction.oncomplete = () => resolve(numbers);
      transaction.onabort = () => reject(transaction.error || new Error('无法保存客户订单号。'));
      request.onsuccess = () => {
        const last = request.result || 0;
        if (last + count > 999) {
          reject(new Error('今天的三位报关流水号已用完。'));
          transaction.abort();
          return;
        }
        numbers = Array.from({ length: count }, (_, index) => `${date}${String(last + index + 1).padStart(3, '0')}`);
        sequences.put(last + count, date);
      };
    });
  }

  async function loadProducts() {
    const db = await catalogDatabase;
    return new Promise((resolve, reject) => {
      const request = db.transaction('products').objectStore('products').getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function saveProduct(product, originalSku) {
    const db = await catalogDatabase;
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('products', 'readwrite');
      const records = transaction.objectStore('products');
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error || new Error('产品保存失败'));
      if (originalSku === null) {
        records.add(product);
        return;
      }
      const existing = records.get(originalSku);
      existing.onsuccess = () => {
        if (!existing.result) {
          reject(new Error('该 SKU 已在其他页面修改，请关闭弹窗后重试。'));
          transaction.abort();
        } else if (originalSku === product.sku) {
          records.put(product);
        } else {
          records.add(product);
          records.delete(originalSku);
        }
      };
    });
  }

  async function refreshProducts() {
    try {
      products = await loadProducts();
      const existingSkus = new Set(products.map((product) => product.sku));
      for (const sku of selectedSkus) {
        if (!existingSkus.has(sku)) selectedSkus.delete(sku);
      }
      setMessage('product-status');
    } catch {
      setMessage('product-status', '无法读取本地产品档案，请检查浏览器的站点存储设置。');
    }
    renderProducts();
  }

  function visibleProducts() {
    const query = search.value.trim().toLowerCase();
    return products.filter((product) =>
      [product.sku, product.name, product.englishName, product.hsCode, product.description]
        .some((value) => value.toLowerCase().includes(query))
    );
  }

  function renderSelection(visible) {
    const visibleSelected = visible.filter((product) => selectedSkus.has(product.sku)).length;
    selectAll.disabled = visible.length === 0;
    selectAll.checked = visible.length > 0 && visibleSelected === visible.length;
    selectAll.indeterminate = visibleSelected > 0 && !selectAll.checked;
    openDeclarationButton.disabled = selectedSkus.size === 0;
    byId('product-count').textContent = `共 ${products.length} 个产品，已选 ${selectedSkus.size} 个 SKU`;
  }

  function renderProducts() {
    const visible = visibleProducts();
    const rows = document.createDocumentFragment();
    for (const url of thumbnailUrls.splice(0)) URL.revokeObjectURL(url);
    for (const product of visible) {
      const row = document.createElement('tr');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = selectedSkus.has(product.sku);
      checkbox.setAttribute('aria-label', `勾选 ${product.sku}`);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) selectedSkus.add(product.sku);
        else selectedSkus.delete(product.sku);
        renderSelection(visible);
      });
      row.insertCell().append(checkbox);
      const imageCell = row.insertCell();
      if (product.image) {
        const image = document.createElement('img');
        image.className = 'product-thumbnail';
        image.alt = `${product.sku} 图片`;
        image.src = URL.createObjectURL(product.image);
        thumbnailUrls.push(image.src);
        imageCell.append(image);
      } else {
        imageCell.textContent = '—';
      }
      row.insertCell().textContent = product.sku;
      row.insertCell().textContent = product.name;
      const description = document.createElement('div');
      description.className = 'product-description';
      description.textContent = product.description || '—';
      row.insertCell().append(description);
      const size = [product.lengthCm, product.widthCm, product.heightCm].join(' × ');
      for (const value of [product.material, product.hsCode, product.unitsPerCarton, size]) {
        row.insertCell().textContent = value;
      }
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'ghost-btn';
      edit.textContent = '编辑';
      edit.setAttribute('aria-label', `编辑 ${product.sku}`);
      edit.addEventListener('click', () => openProductForm(product));
      row.insertCell().append(edit);
      rows.append(row);
    }
    if (!visible.length) {
      const row = document.createElement('tr');
      const cell = row.insertCell();
      cell.colSpan = 10;
      cell.className = 'product-empty';
      cell.textContent = products.length ? '没有匹配的产品' : '暂无产品，点击「新增产品」录入第一条档案。';
      rows.append(row);
    }
    byId('product-rows').replaceChildren(rows);
    renderSelection(visible);
  }

  function openProductForm(product) {
    editingSku = product?.sku ?? null;
    editingImage = product?.image ?? null;
    productForm.reset();
    productForm.querySelector('details').open = false;
    byId('product-dialog-title').textContent = product ? '编辑产品' : '新增产品';
    if (product) {
      for (const name of [...textFields, ...numberFields]) {
        productForm.elements.namedItem(name).value = product[name] ?? '';
      }
    }
    showImagePreview(editingImage);
    setMessage('product-form-error');
    productDialog.showModal();
  }

  function showImagePreview(image) {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = image ? URL.createObjectURL(image) : null;
    const preview = imagePreview.querySelector('img');
    if (previewUrl) preview.src = previewUrl;
    else preview.removeAttribute('src');
    imagePreview.hidden = !previewUrl;
  }

  async function resizeProductImage(file) {
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error('图片无法打开，请换一张可正常预览的图片。');
    }
    try {
      const scale = Math.min(1, 720 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const image = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85));
      if (!image) throw new Error('图片保存失败，请换一张图片。');
      return image;
    } finally {
      bitmap.close();
    }
  }

  imageInput.addEventListener('change', () => {
    const file = imageInput.files[0];
    if (file && (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024)) {
      imageInput.value = '';
      setMessage('product-form-error', '请选择一张不超过 20 MB 的 JPG、PNG 或 WebP 图片。');
    } else {
      setMessage('product-form-error');
    }
    showImagePreview(imageInput.files[0] ?? editingImage);
  });
  byId('product-image-remove').addEventListener('click', () => {
    imageInput.value = '';
    editingImage = null;
    showImagePreview(null);
  });
  productDialog.addEventListener('close', () => showImagePreview(null));
  productDialog.addEventListener('cancel', (event) => {
    if (savingProduct) event.preventDefault();
  });

  productForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (savingProduct) return;
    const fields = new FormData(productForm);
    const product = {};
    for (const key of textFields) product[key] = fields.get(key).trim();
    for (const key of numberFields) {
      const value = fields.get(key);
      product[key] = value === '' ? null : Number(value);
    }
    if (!product.sku || !product.name || !product.material) {
      setMessage('product-form-error', 'SKU、中文品名和材质不能为空。');
      return;
    }

    savingProduct = true;
    const buttons = productForm.querySelectorAll('button');
    buttons.forEach((button) => { button.disabled = true; });
    try {
      const file = imageInput.files[0];
      product.image = file ? await resizeProductImage(file) : editingImage;
      await saveProduct(product, editingSku);
      if (selectedSkus.delete(editingSku)) selectedSkus.add(product.sku);
    } catch (error) {
      const message = error.name === 'ConstraintError' ? '该 SKU 已存在，请编辑原有产品记录。'
        : error.name === 'QuotaExceededError' ? '浏览器存储空间不足，产品未保存。'
          : error instanceof DOMException ? '产品未保存，请检查浏览器是否允许保存站点数据。' : error.message;
      setMessage('product-form-error', message);
      return;
    } finally {
      savingProduct = false;
      buttons.forEach((button) => { button.disabled = false; });
    }

    productDialog.close();
    await refreshProducts();
    showNotice('产品已保存');
  });

  function openDeclarationForm() {
    const productsBySku = new Map(products.map((product) => [product.sku, product]));
    declarationItems = [...selectedSkus].map((sku) => productsBySku.get(sku)).filter(Boolean);
    if (!declarationItems.length) return;
    declarationForm.reset();
    linkedShipment = null;
    try {
      const configured = [...carrierDeclarations.carriers.keys()].map((provider) => ({ provider }));
      const records = declarationShipmentRecords().concat(costRows, configured);
      setShippingOptions('provider', records, '请选择货代');
      setShippingOptions('platform', records);
      declarationForm.elements.platform.value = '美客多';
    } catch {
      setMessage('product-status', '无法读取现有货件，请检查浏览器的站点存储设置。');
      return;
    }
    const rows = document.createDocumentFragment();
    for (const product of declarationItems) {
      const row = document.createElement('tr');
      row.insertCell().textContent = product.sku;
      row.insertCell().textContent = product.unitsPerCarton;
      const boxes = document.createElement('input');
      boxes.name = 'cartons';
      boxes.type = 'number';
      boxes.min = '1';
      boxes.max = '9999999';
      boxes.step = '1';
      boxes.required = true;
      boxes.setAttribute('aria-label', `${product.sku} 的箱数`);
      row.insertCell().append(boxes);
      const total = row.insertCell();
      total.textContent = '—';
      boxes.addEventListener('input', () => {
        total.textContent = boxes.value && boxes.validity.valid
          ? String(boxes.valueAsNumber * product.unitsPerCarton)
          : '—';
      });
      rows.append(row);
    }
    byId('declaration-rows').replaceChildren(rows);
    renderCarrierFields();
    setMessage('declaration-error');
    declarationDialog.showModal();
  }

  function carrierDefaults() {
    try {
      return JSON.parse(localStorage.getItem(carrierDefaultsKey) || '{}') || {};
    } catch {
      return {};
    }
  }

  function renderCarrierFields() {
    const provider = declarationForm.elements.provider.value;
    const carrier = carrierDeclarations.carriers.get(provider);
    const panel = byId('carrier-header');
    const grid = byId('carrier-header-fields');
    grid.replaceChildren();
    panel.hidden = !carrier;
    if (!carrier) return;
    byId('carrier-header-title').textContent = `${provider}模板资料`;
    const defaults = carrierDefaults()[carrier.id] || {};
    for (const field of carrier.fields) {
      const label = document.createElement('label');
      label.textContent = field.label + (field.required ? ' *' : '');
      if (field.wide) label.className = 'carrier-wide';
      const dynamicOptions = field.name === 'service';
      const input = document.createElement(dynamicOptions || field.options ? 'select' : 'input');
      input.name = `carrier_${field.name}`;
      input.setAttribute('aria-label', field.label);
      if (field.required) input.setAttribute('aria-required', 'true');
      if (input.tagName === 'SELECT') {
        input.append(new Option(dynamicOptions ? '加载服务类型中…' : '请选择', ''));
        for (const value of field.options || []) input.append(new Option(value, value));
      } else {
        input.maxLength = field.country ? 2 : field.wide ? 500 : 120;
      }
      input.value = defaults[field.name] || '';
      if (dynamicOptions) {
        carrierDeclarations.loadServices().then((all) => {
          if (!input.isConnected) return;
          input.replaceChildren(new Option('请选择服务类型', ''), ...all[carrier.id].map((service) => new Option(service, service)));
          input.value = defaults.service || '';
        }).catch((error) => {
          if (input.isConnected) {
            input.replaceChildren(new Option('服务类型加载失败', ''));
            setMessage('declaration-error', error.message);
          }
        });
      }
      label.append(input);
      grid.append(label);
    }
  }

  function readCarrierHeader(carrier, fields) {
    const header = {};
    for (const field of carrier.fields) {
      const value = fields.get(`carrier_${field.name}`).trim();
      if (field.required && !value) throw new Error(`请填写${field.label}。`);
      if (field.country && !/^[A-Z]{2}$/i.test(value)) throw new Error('收件人国家请输入两位字母代码。');
      header[field.name] = field.country ? value.toUpperCase() : value;
    }
    return header;
  }

  function saveCarrierDefaults(carrier, header) {
    const all = carrierDefaults();
    all[carrier.id] = Object.fromEntries(carrier.fields.filter((field) => !field.once)
      .map((field) => [field.name, header[field.name]]));
    try {
      localStorage.setItem(carrierDefaultsKey, JSON.stringify(all));
    } catch {
      // 下载可用时，浏览器禁止保存常用资料不影响本次导出。
    }
  }

  function declarationShipmentRecords() {
    return mergeShipmentRecords(readShipmentList(storageKey), readShipmentList(editedBaseKey), readShipmentList(deletedBaseKey));
  }

  function setShippingOptions(name, records, placeholder) {
    const values = [...new Set(records.map((record) => record[name]).filter(Boolean))];
    values.sort((a, b) => a.localeCompare(b, 'zh-CN'));
    const options = values.map((value) => new Option(value, value));
    if (placeholder) options.unshift(new Option(placeholder, ''));
    declarationForm.elements.namedItem(name).replaceChildren(...options);
  }

  function showNotice(message, record) {
    const notice = byId('product-notice');
    const link = byId('view-created-shipment');
    notice.querySelector('span').textContent = message;
    link.hidden = !record;
    if (record) link.href = `./erp.html?shipment=${encodeURIComponent(record.id)}`;
    else link.removeAttribute('href');
    notice.hidden = false;
  }

  function createDeclarationShipment(items, shipping) {
    const trackingNo = shipping.trackingNo.toLowerCase();
    if (trackingNo && declarationShipmentRecords().some((row) => row.trackingNo?.toLowerCase() === trackingNo)) {
      throw new Error('该物流商单号已有货件，请核对单号，或选择仅下载报关单。');
    }
    const totals = items.reduce((totals, item) => ({
      cartons: totals.cartons + item.cartons,
      quantity: totals.quantity + item.quantity,
      volume: totals.volume + item.lengthCm * item.widthCm * item.heightCm * item.cartons / 1e6,
    }), { cartons: 0, quantity: 0, volume: 0 });
    if (!Number.isSafeInteger(totals.quantity)) throw new Error('总件数超出可保存范围，请分批生成货件。');
    const id = Array.from(crypto.getRandomValues(new Uint32Array(2)), (value) => value.toString(16).padStart(8, '0')).join('');
    const record = {
      id: `custom-declaration-${id}`,
      orderDate: '',
      platform: shipping.platform,
      store: '',
      provider: shipping.provider,
      trackingNo: shipping.trackingNo,
      platformShipmentNo: '',
      channel: shipping.channel || '',
      shipmentStatus: '在途',
      warehouseDate: '',
      departureDate: '',
      portArrivalDate: '',
      truckDate: '',
      overseasArrivalDate: '',
      promisedDays: null,
      pieces: totals.cartons,
      quantity: totals.quantity,
      volume: Number(totals.volume.toFixed(3)),
      weight: null,
      fee: null,
      remark: '',
      declarationItems: items.map(({ sku, name, cartons, unitsPerCarton, quantity, orderNo }) =>
        ({ sku, name, cartons, unitsPerCarton, quantity, ...(orderNo ? { orderNo } : {}) })),
    };
    writeShipmentRecord(record);
    return record;
  }

  function declarationWorkbook(xlsx, product, shipping) {
    const sheet = xlsx.utils.aoa_to_sheet([
      ['货代报关单'],
      ['项目', '内容'],
      ['SKU', product.sku],
      ['中文品名', product.name],
      ['英文品名', product.englishName],
      ['材质', product.material],
      ['海关编码', product.hsCode],
      ['装箱数量（件/箱）', product.unitsPerCarton],
      ['箱长（厘米）', product.lengthCm],
      ['箱宽（厘米）', product.widthCm],
      ['箱高（厘米）', product.heightCm],
      ['发货箱数', product.cartons],
      ['总件数', product.quantity],
      ['产品描述', product.description],
      ['货代', shipping.provider],
      ['物流商单号', shipping.trackingNo],
    ]);
    sheet['!cols'] = [{ wch: 25 }, { wch: 52 }];
    sheet['!merges'] = [xlsx.utils.decode_range('A1:B1')];
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, sheet, '货代报关单');
    return xlsx.write(workbook, { bookType: 'xlsx', type: 'array', compression: true });
  }

  function download(content, type, filename) {
    const link = document.createElement('a');
    const url = URL.createObjectURL(new Blob([content], { type }));
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  declarationDialog.addEventListener('cancel', (event) => {
    if (generatingDeclaration) event.preventDefault();
  });

  declarationForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (generatingDeclaration) return;
    const xlsx = window.XLSX;
    if (!xlsx || (declarationItems.length > 1 && !window.fflate)) {
      setMessage('declaration-error', '报关单导出组件未加载，请刷新页面后重试。');
      return;
    }
    const fields = new FormData(declarationForm);
    const shipping = {
      provider: fields.get('provider'),
      platform: fields.get('platform'),
      trackingNo: fields.get('trackingNo').trim(),
    };
    const carrier = carrierDeclarations.carriers.get(shipping.provider);
    const createShipment = event.submitter?.value === 'create-shipment';
    if (createShipment && !shipping.provider) {
      setMessage('declaration-error', '请先选择货代，再创建货件。');
      declarationForm.elements.provider.focus();
      return;
    }
    const cartonCounts = fields.getAll('cartons').map(Number);
    const items = declarationItems.map((product, index) => ({
      ...product,
      cartons: cartonCounts[index],
      quantity: cartonCounts[index] * product.unitsPerCarton,
    }));
    const buttons = declarationForm.querySelectorAll('button');
    generatingDeclaration = true;
    buttons.forEach((button) => { button.disabled = true; });
    try {
      if (createShipment && !linkedShipment && shipping.trackingNo
        && declarationShipmentRecords().some((row) => row.trackingNo?.toLowerCase() === shipping.trackingNo.toLowerCase())) {
        throw new Error('该物流商单号已有货件，请核对单号，或选择仅下载报关单。');
      }
      let template;
      let header;
      if (carrier) {
        const incomplete = items.map((product) => ({
          sku: product.sku,
          fields: carrier.required.filter(([key]) => !product[key]).map(([, label]) => label),
        })).filter(({ fields }) => fields.length);
        if (incomplete.length) throw new Error(incomplete.map(({ sku, fields }) =>
          `SKU ${sku} 请补充：${fields.join('、')}`).join('。'));
        if (items.reduce((sum, item) => sum + item.cartons, 0) > 5000) {
          throw new Error('本次超过 5000 箱，请分批下载。');
        }
        header = readCarrierHeader(carrier, fields);
        shipping.channel = header.service;
        template = await carrierDeclarations.loadTemplate(carrier);
        const orderNumbers = await allocateOrderNumbers(items.length);
        items.forEach((item, index) => { item.orderNo = orderNumbers[index]; });
      }
      const files = [];
      for (const product of items) {
        const sku = Array.from(product.sku).slice(0, 64).join('')
          .replace(/[\\/:*?"<>|\x00-\x1F]/g, '_').replace(/[. ]+$/, '');
        files.push({
          name: carrier ? `${shipping.provider}-${product.orderNo}-${sku || 'SKU'}.xlsx` : `货代报关单-${sku || 'SKU'}.xlsx`,
          content: carrier
            ? await carrierDeclarations.buildWorkbook(carrier, template, product, header)
            : declarationWorkbook(xlsx, product, shipping),
        });
      }
      let archive;
      if (files.length === 1) {
        archive = { ...files[0], type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
      } else {
        const zipEntries = Object.fromEntries(files.map((file, index) => {
          const order = String(index + 1).padStart(3, '0');
          return [`${order}-${file.name}`, new Uint8Array(file.content)];
        }));
        archive = {
          content: window.fflate.zipSync(zipEntries, { level: 0 }),
          type: 'application/zip',
          name: carrier ? `${shipping.provider}-报关单-${items[0].orderNo}.zip` : '货代报关单-分SKU.zip',
        };
      }
      if (createShipment && !linkedShipment) linkedShipment = createDeclarationShipment(items, shipping);
      download(archive.content, archive.type, archive.name);
      if (carrier) saveCarrierDefaults(carrier, header);
    } catch (error) {
      const message = error instanceof DOMException ? '无法生成报关单，请检查浏览器站点存储后重试。' : error.message;
      setMessage('declaration-error', linkedShipment ? `货件已创建。${message}` : message);
      return;
    } finally {
      generatingDeclaration = false;
      buttons.forEach((button) => { button.disabled = false; });
    }
    declarationDialog.close();
    const message = `已生成 ${items.length} 份报关单${linkedShipment ? '并创建 1 个货件' : ''}。`;
    showNotice(message, linkedShipment);
  });

  search.addEventListener('input', renderProducts);
  selectAll.addEventListener('change', () => {
    const checked = selectAll.checked;
    for (const product of visibleProducts()) {
      if (checked) selectedSkus.add(product.sku);
      else selectedSkus.delete(product.sku);
    }
    renderProducts();
    selectAll.focus();
  });
  byId('product-add').addEventListener('click', () => openProductForm());
  openDeclarationButton.addEventListener('click', openDeclarationForm);
  declarationForm.addEventListener('input', () => setMessage('declaration-error'));
  declarationForm.elements.provider.addEventListener('change', renderCarrierFields);
  document.querySelectorAll('.product-dialog [data-close-dialog]').forEach((button) => {
    button.addEventListener('click', () => button.closest('dialog').close());
  });
  window.addEventListener('focus', refreshProducts);
  refreshProducts();
})();
