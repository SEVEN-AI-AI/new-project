(function () {
  'use strict';

  const legacyCatalogKey = 'new-project.preview.product-catalog-v1';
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
  const textFields = ['sku', 'name', 'englishName', 'material', 'hsCode', 'description'];
  const numberFields = ['unitsPerCarton', 'lengthCm', 'widthCm', 'heightCm'];
  let products = [];
  let editingSku = null;
  let editingImage = null;
  let previewUrl = null;
  let savingProduct = false;
  let declarationItems = [];
  let linkedShipment = null;

  const catalogDatabase = new Promise((resolve, reject) => {
    const open = indexedDB.open('new-project.preview.product-catalog', 1);
    open.onupgradeneeded = () => {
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
    "description": "仅供测试。可编辑描述、上传图片并生成报关单。"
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
    "description": "仅供测试。可与另一个 SKU 一起生成报关单。"
  }
]));
      for (const product of legacy) {
        records.add({ ...product, description: product.description ?? '', image: null });
      }
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });

  function setMessage(id, message = '') {
    const element = byId(id);
    element.textContent = message;
    element.hidden = !message;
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
    byId('product-dialog-title').textContent = product ? '编辑产品' : '新增产品';
    if (product) {
      for (const name of [...textFields, ...numberFields]) {
        productForm.elements.namedItem(name).value = product[name];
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
    for (const key of numberFields) product[key] = Number(fields.get(key));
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
    declarationItems = products.filter((product) => selectedSkus.has(product.sku));
    if (!declarationItems.length) return;
    declarationForm.reset();
    linkedShipment = null;
    try {
      const records = declarationShipmentRecords().concat(costRows);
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
    setMessage('declaration-error');
    declarationDialog.showModal();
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
      channel: '',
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
      declarationItems: items.map(({ sku, name, cartons, unitsPerCarton, quantity }) =>
        ({ sku, name, cartons, unitsPerCarton, quantity })),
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

  declarationForm.addEventListener('submit', (event) => {
    event.preventDefault();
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
    let archive;
    try {
      const files = items.map((product) => {
        const sku = Array.from(product.sku).slice(0, 64).join('')
          .replace(/[\\/:*?"<>|\x00-\x1F]/g, '_').replace(/[. ]+$/, '');
        return {
          name: `货代报关单-${sku || 'SKU'}.xlsx`,
          content: declarationWorkbook(xlsx, product, shipping),
        };
      });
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
          name: '货代报关单-分SKU.zip',
        };
      }
    } catch {
      setMessage('declaration-error', '生成报关单失败，请重试。已输入的箱数仍保留。');
      return;
    }
    if (createShipment && !linkedShipment) {
      try {
        linkedShipment = createDeclarationShipment(items, shipping);
      } catch (error) {
        setMessage('declaration-error', error instanceof DOMException ? '货件未保存，请检查浏览器站点存储。' : error.message);
        return;
      }
    }
    try {
      download(archive.content, archive.type, archive.name);
    } catch {
      setMessage('declaration-error', linkedShipment ? '货件已创建，下载失败，请重试下载。' : '下载失败，请重试。');
      return;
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
  document.querySelectorAll('.product-dialog [data-close-dialog]').forEach((button) => {
    button.addEventListener('click', () => button.closest('dialog').close());
  });
  window.addEventListener('focus', refreshProducts);
  refreshProducts();
})();
