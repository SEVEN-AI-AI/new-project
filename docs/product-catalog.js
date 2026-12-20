(function () {
  'use strict';

  const legacyCatalogKey = 'new-project.preview.reset1.product-catalog-v1';
  const carrierDefaultsKey = 'new-project.preview.reset1.original-carrier-defaults-v1';
  const addressBookKey = 'new-project.preview.reset1.declaration-address-book-v1';
  const lastAddressKey = 'new-project.preview.reset1.declaration-last-address-v1';
  const carrierDeclarations = window.carrierDeclarations;
  const byId = (id) => document.getElementById(id);
  const search = byId('product-search');
  const categoryFilter = byId('product-category-filter');
  const categoryDialog = byId('product-categories-dialog');
  const categoryForm = byId('product-category-form');
  const importDialog = byId('product-import-dialog');
  const importForm = byId('product-import-form');
  const selectAll = byId('product-select-all');
  const openDeclarationButton = byId('declaration-open');
  const deleteSelectedButton = byId('product-delete-selected');
  const productDialog = byId('product-dialog');
  const productForm = byId('product-form');
  const declarationDialog = byId('declaration-dialog');
  const declarationForm = byId('declaration-form');
  const carrierProfileInput = byId('carrier-profile-file');
  const imageInput = productForm.elements.namedItem('image');
  const imagePreview = byId('product-image-preview');
  const thumbnailUrls = [];
  const selectedSkus = new Set();
  const goodsFlags = [
    ['battery', '带电'], ['magnet', '带磁'], ['liquid', '液体'], ['powder', '粉末'], ['dangerous', '危险品'],
  ];
  const textFields = [
    'sku', 'skuCode', 'name', 'englishName', 'material', 'hsCode', 'description', 'materialEn',
    'purposeZh', 'purposeEn', 'brand', 'model', ...goodsFlags.map(([key]) => key),
  ];
  const numberFields = ['purchaseCost', 'freightCost',
    'unitsPerCarton', 'lengthCm', 'widthCm', 'heightCm', 'declaredUnitPrice', 'cartonGrossWeight', 'unitWeight',
  ];
  let products = [];
  let categories = [];
  let editingCategory = '';
  let editingSku = null;
  let editingImage = null;
  let previewUrl = null;
  let savingProduct = false;
  let declarationItems = [];
  let linkedShipment = null;
  let generatingDeclaration = false;

  const catalogDatabase = new Promise((resolve, reject) => {
    const open = indexedDB.open(productCatalogDatabaseName, 4);
    open.onupgradeneeded = (event) => {
      if (event.oldVersion === 0) {
        const records = open.result.createObjectStore('products', { keyPath: 'sku' });
        const legacy = JSON.parse(localStorage.getItem(legacyCatalogKey) || '[]');
        for (const product of legacy) {
          records.add({ ...product, description: product.description ?? '', image: null });
        }
      }
      if (event.oldVersion < 2) open.result.createObjectStore('declarationSequences');
      if (event.oldVersion < 3) open.result.createObjectStore('declarationTemplates');
      if (event.oldVersion < 4) {
        open.result.createObjectStore('categories', { keyPath: 'id' })
          .createIndex('categoryKey', 'categoryKey', { unique: true });
      }
    };
    open.onsuccess = () => {
      open.result.onversionchange = () => open.result.close();
      resolve(open.result);
    };
    open.onerror = () => reject(open.error);
    open.onblocked = () => setMessage('product-status', '请关闭其他仍打开旧版产品页的标签，再刷新此页。');
  });

  window.readPricingCatalog = async () => {
    const db = await catalogDatabase;
    return new Promise((resolve,reject) => {
      const req = db.transaction('products').objectStore('products').getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  };

  function setMessage(id, message = '') {
    const element = byId(id);
    element.textContent = message;
    element.hidden = !message;
  }

  function businessDate() {
    const dateParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date());
    const { year, month, day } = Object.fromEntries(dateParts.map(({ type, value }) => [type, value]));
    return `${year}${month}${day}`;
  }

  async function readStored(storeName, key) {
    const db = await catalogDatabase;
    return new Promise((resolve, reject) => {
      const request = db.transaction(storeName).objectStore(storeName).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function orderPrefix(store) {
    return `${store}-${businessDate()}`;
  }

  function formatOrderNumber(prefix, number) {
    return `${prefix}${String(number).padStart(3, '0')}`;
  }

  async function showOrderNumber() {
    const input = declarationForm.elements.store;
    const output = byId('declaration-order-format');
    const store = input.value.trim().toUpperCase();
    output.value = '店铺-年月日+001';
    if (!/^[A-Z0-9][A-Z0-9_-]{0,29}$/.test(store)) return;
    const prefix = orderPrefix(store);
    const last = await readStored('declarationSequences', prefix).catch(() => null);
    if (orderPrefix(input.value.trim().toUpperCase()) === prefix) {
      output.value = last >= 999 ? '今日流水号已用完' : formatOrderNumber(prefix, (last || 0) + 1);
    }
  }

  async function allocateOrderNumbers(store, count, date) {
    const prefix = `${store}-${date}`;
    const db = await catalogDatabase;
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('declarationSequences', 'readwrite');
      const sequences = transaction.objectStore('declarationSequences');
      const request = sequences.get(prefix);
      let numbers;
      transaction.oncomplete = () => resolve(numbers);
      transaction.onabort = () => reject(transaction.error || new Error('无法保存客户订单号。'));
      request.onsuccess = () => {
        const last = request.result || 0;
        if (last + count > 999) {
          reject(new Error('该店铺今天剩余的三位流水号不足。'));
          transaction.abort();
          return;
        }
        numbers = Array.from({ length: count }, (_, index) => formatOrderNumber(prefix, last + index + 1));
        sequences.put(last + count, prefix);
      };
    });
  }

  async function loadCatalog() {
    const db = await catalogDatabase;
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['products', 'categories']);
      const products = transaction.objectStore('products').getAll();
      const categories = transaction.objectStore('categories').getAll();
      transaction.oncomplete = () => resolve({ products: products.result, categories: categories.result });
      transaction.onabort = () => reject(transaction.error);
    });
  }

  function requireCategory(transaction, categoryId, save, reject) {
    if (!categoryId) { save(); return; }
    const request = transaction.objectStore('categories').get(categoryId);
    request.onsuccess = () => {
      if (request.result) save();
      else {
        reject(new Error('所选分类已被删除，请重新选择。'));
        transaction.abort();
      }
    };
  }

  async function saveProduct(product, originalSku) {
    const db = await catalogDatabase;
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['products', 'categories'], 'readwrite');
      const records = transaction.objectStore('products');
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error || new Error('产品保存失败'));
      requireCategory(transaction, product.categoryId, () => {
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
      }, reject);
    });
  }

  async function refreshProducts() {
    try {
      const catalog = await loadCatalog();
      categories = catalog.categories.sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'));
      products = catalog.products.map((product) => ({
        ...product,
        ...Object.fromEntries(goodsFlags.map(([key]) => [key, product[key] === '是' ? '是' : '否'])),
      }));
      const existingSkus = new Set(products.map((product) => product.sku));
      for (const sku of selectedSkus) {
        if (!existingSkus.has(sku)) selectedSkus.delete(sku);
      }
      setMessage('product-status');
      renderCategories();
    } catch {
      setMessage('product-status', '无法读取本地产品档案，请检查浏览器的站点存储设置。');
    }
    renderProducts();
  }

  async function deleteProducts(skus) {
    if (!skus.length || !window.confirm(skus.length === 1
      ? `确定删除 SKU ${skus[0]}？此操作无法撤销。`
      : `确定删除已勾选的 ${skus.length} 个 SKU？包含搜索结果外已勾选的产品，此操作无法撤销。`)) return;
    try {
      const db = await catalogDatabase;
      await new Promise((resolve, reject) => {
        const transaction = db.transaction('products', 'readwrite');
        const records = transaction.objectStore('products');
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
        for (const sku of skus) records.delete(sku);
      });
      await refreshProducts();
      showNotice(`已删除 ${skus.length} 个 SKU。`);
    } catch {
      setMessage('product-status', '删除失败，请检查浏览器的站点存储设置后重试。');
    }
  }

  function visibleProducts() {
    const query = search.value.trim().toLowerCase();
    const category = categoryFilter.value;
    return products.filter((product) =>
      (!category || (category === 'none' ? !product.categoryId : product.categoryId === category)) &&
      [product.sku, product.skuCode, product.name, product.englishName, product.hsCode, product.description]
        .some((value) => (value || '').toLowerCase().includes(query))
    );
  }

  function renderCategories() {
    const categoryOptions = [
      [categoryFilter, [['全部分类', ''], ['未分类', 'none']]],
      [productForm.elements.categoryId, [['未分类', '']]],
    ];
    for (const [select, common] of categoryOptions) {
      const previous = select.value;
      const options = common.map(([label, value]) => new Option(label, value));
      options.push(...categories.map(category => new Option(category.name, category.id)));
      select.replaceChildren(...options);
      select.value = options.some(option => option.value === previous) ? previous : '';
    }
    const rows = categories.map(category => {
      const row = document.createElement('tr');
      row.insertCell().textContent = category.name;
      row.insertCell().textContent = products.filter(product => product.categoryId === category.id).length;
      const actions = row.insertCell();
      for (const [label, action] of [
        ['编辑', () => editCategory(category)],
        ['删除', () => deleteCategory(category)],
      ]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'ghost-btn';
        button.textContent = label;
        button.setAttribute('aria-label', `${label}分类 ${category.name}`);
        button.addEventListener('click', action);
        actions.append(button, ' ');
      }
      return row;
    });
    byId('product-category-rows').replaceChildren(...rows);
  }

  function editCategory(category) {
    editingCategory = category?.id || '';
    categoryForm.elements.categoryName.value = category?.name || '';
    categoryForm.querySelector('[type="submit"]').textContent = category ? '保存分类' : '新增分类';
    byId('product-category-cancel-edit').hidden = !category;
    setMessage('product-category-error');
    categoryForm.elements.categoryName.focus();
  }

  function openCategoryManager() {
    categoryDialog.showModal();
    editCategory();
  }

  async function updateCategory(category, editing) {
    const db = await catalogDatabase;
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('categories', 'readwrite');
      const store = transaction.objectStore('categories');
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error || new Error('分类保存失败。'));
      if (!editing) { store.add(category); return; }
      const existing = store.get(category.id);
      existing.onsuccess = () => {
        if (existing.result) store.put(category);
        else {
          reject(new Error('该分类已被删除，请刷新后重试。'));
          transaction.abort();
        }
      };
    });
  }

  async function deleteCategory(category) {
    if (!window.confirm(`确定删除分类「${category.name}」？该分类下的产品将移到「未分类」。`)) return;
    try {
      const db = await catalogDatabase;
      await new Promise((resolve, reject) => {
        const transaction = db.transaction(['categories', 'products'], 'readwrite');
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
        transaction.objectStore('categories').delete(category.id);
        const request = transaction.objectStore('products').openCursor();
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) return;
          if (cursor.value.categoryId === category.id) cursor.update({ ...cursor.value, categoryId: '' });
          cursor.continue();
        };
      });
      if (editingCategory === category.id) editCategory();
      await refreshProducts();
    } catch {
      setMessage('product-category-error', '分类删除失败。');
    }
  }

  categoryForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = categoryForm.elements.categoryName.value.trim();
    if (!name || name === '未分类') {
      setMessage('product-category-error', name ? '「未分类」是系统保留名称。' : '请输入分类名称。');
      return;
    }
    const button = categoryForm.querySelector('[type="submit"]');
    if (button.disabled) return;
    button.disabled = true;
    try {
      const editing = editingCategory;
      const id = editing || Array.from(crypto.getRandomValues(new Uint32Array(2)), value => value.toString(16).padStart(8, '0')).join('');
      await updateCategory({ id, name, categoryKey: name.normalize('NFKC').toLowerCase() }, Boolean(editing));
      editCategory();
      await refreshProducts();
    } catch (error) {
      setMessage('product-category-error', error.name === 'ConstraintError' ? '分类名称已存在。' : error.message);
    } finally {
      button.disabled = false;
    }
  });
  byId('product-categories').addEventListener('click', openCategoryManager);
  byId('product-category-cancel-edit').addEventListener('click', () => editCategory());

  function renderSelection(visible) {
    const visibleSelected = visible.filter((product) => selectedSkus.has(product.sku)).length;
    selectAll.disabled = visible.length === 0;
    selectAll.checked = visible.length > 0 && visibleSelected === visible.length;
    selectAll.indeterminate = visibleSelected > 0 && !selectAll.checked;
    openDeclarationButton.disabled = selectedSkus.size === 0;
    deleteSelectedButton.disabled = selectedSkus.size === 0;
    byId('product-count').textContent = `共 ${products.length} 个产品，已选 ${selectedSkus.size} 个 SKU`;
  }

  function productCell(row, values) {
    const cell = row.insertCell();
    const present = values.filter((value) => value != null && value !== '');
    for (const [index, value] of present.entries()) {
      const line = document.createElement('div');
      if (index) line.className = 'product-cell-secondary';
      line.textContent = value;
      cell.append(line);
    }
    if (!present.length) cell.textContent = '—';
  }

  let page = 1;
  function pageRows() {
    const all = visibleProducts(), size = Number(byId('products-limit').value);
    const pages = Math.max(1, Math.ceil(all.length / size));
    page = Math.max(1, Math.min(page, pages));
    byId('products-position').textContent = page + ' / ' + pages + ' 页 · 共 ' + all.length + ' 条';
    byId('products-prev').disabled = page === 1;
    byId('products-next').disabled = page === pages;
    return all.slice((page-1)*size,page*size);
  }
  byId('products-limit').onchange = () => {page=1;renderProducts()};
  byId('products-prev').onclick = () => {page--;renderProducts()};
  byId('products-next').onclick = () => {page++;renderProducts()};
  function renderProducts() {
    const visible = pageRows();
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
      productCell(row, [product.skuCode || product.sku]);
      productCell(row, [product.name, product.englishName, product.description]);
      row.insertCell().textContent = categories.find(category => category.id === product.categoryId)?.name || '未分类';
      const amount = n => n == null ? '—' : '¥' + Number(n.toFixed(4)).toFixed(Math.max(2, String(Number(n.toFixed(4))).split('.')[1]?.length || 0));
      const combined = product.purchaseCost == null || product.freightCost == null ? null : product.purchaseCost + product.freightCost;
      productCell(row, ['合计 ' + amount(combined), '采购 ' + amount(product.purchaseCost), '头程 ' + amount(product.freightCost)]);
      productCell(row, [product.material, product.materialEn]);
      productCell(row, [product.purposeZh, product.purposeEn]);
      productCell(row, [product.brand, product.model]);
      productCell(row, [product.hsCode]);
      productCell(row, [product.declaredUnitPrice]);
      productCell(row, [
        `${product.unitsPerCarton} 件/箱`,
        `${[product.lengthCm, product.widthCm, product.heightCm].join(' × ')} cm`,
        product.cartonGrossWeight && `单箱毛重 ${product.cartonGrossWeight} kg`,
        product.unitWeight && `单件 ${product.unitWeight} kg`,
      ]);
      productCell(row, goodsFlags.map(([key, label]) => `${label}：${product[key]}`));
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'ghost-btn';
      edit.textContent = '编辑';
      edit.setAttribute('aria-label', `编辑 ${product.sku}`);
      edit.addEventListener('click', () => openProductForm(product));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'ghost-btn';
      remove.textContent = '删除';
      remove.setAttribute('aria-label', `删除 ${product.sku}`);
      remove.addEventListener('click', () => deleteProducts([product.sku]));
      const actions = row.insertCell();
      actions.className = 'product-row-actions';
      actions.append(edit, ' ', remove);
      rows.append(row);
    }
    if (!visible.length) {
      const row = document.createElement('tr');
      const cell = row.insertCell();
      cell.colSpan = byId('product-select-all').closest('tr').cells.length;
      cell.className = 'product-empty';
      cell.textContent = products.length ? '没有匹配的产品' : '暂无产品，点击「新增产品」录入第一条档案。';
      rows.append(row);
    }
    byId('product-rows').replaceChildren(rows);
    renderSelection(visible);
  }

  const editorBody=productForm.querySelector('.pe-content');
  const menu=[...productForm.querySelectorAll('[data-pe]')];
  const sections=[...editorBody.querySelectorAll('section')];
  function markSection(index){
    menu.forEach((el,i)=>el.classList.toggle('current',i===index));
  }
  menu.forEach((el,i)=>el.onclick=()=>{
    editorBody.scrollTop+=sections[i].getBoundingClientRect().top-editorBody.getBoundingClientRect().top-12;
    markSection(i);
    sections[i].querySelector('input, select, textarea')?.focus({preventScroll:true});
  });
  editorBody.addEventListener('focusin',event=>markSection(sections.indexOf(event.target.closest('section'))));
  editorBody.addEventListener('scroll',()=>{
    const top=editorBody.getBoundingClientRect().top+32;
    const index=sections.filter(el=>el.getBoundingClientRect().top<=top).length-1;
    const focused=sections.findIndex(el=>el.contains(document.activeElement));
    if(focused>=0 && document.activeElement.getBoundingClientRect().top>=top-32 && document.activeElement.getBoundingClientRect().bottom<=editorBody.getBoundingClientRect().bottom)markSection(focused);
    else markSection(Math.max(0,index));
  });
  function showUnitCost() {
    const total = productForm.elements.purchaseCost.valueAsNumber + productForm.elements.freightCost.valueAsNumber;
    byId('unit-cost-total').value = Number.isFinite(total) && total >= 0 ? Number(total.toFixed(4)).toString() : '';
  }
  productForm.addEventListener('input', showUnitCost);
  function openProductForm(product) {
    editingSku = product?.sku ?? null;
    editingImage = product?.image ?? null;
    productForm.reset();
    productForm.elements.categoryId.value = product ? (product.categoryId || '') : (categoryFilter.value === 'none' ? '' : categoryFilter.value);
    byId('product-dialog-title').textContent = product ? '编辑产品' : '新增产品';
    if (product) {
      for (const name of [...textFields, ...numberFields]) {
        productForm.elements.namedItem(name).value = product[name] ?? '';
      }
    }
    showImagePreview(editingImage);
    setMessage('product-form-error');
    showUnitCost();
    productDialog.showModal();
    editorBody.scrollTop=0;
    markSection(0);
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
    product.categoryId = fields.get('categoryId');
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
      const records = declarationShipmentRecords().concat(costRows);
      setShippingOptions('provider', configured, '请选择货代');
      setShippingOptions('platform', [...shopDirectory.platforms().map(platform=>({platform})),...records]);
      declarationForm.elements.platform.value = '美客多';
      byId('declaration-store-options').replaceChildren(...[...new Set([...shopDirectory.codes(), ...records.map((record) => record.store)]
        .filter((store) => /^[a-z0-9][a-z0-9_-]{0,29}$/i.test(store || '')))].map((store) => new Option(store)));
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
    updateCarrierForm();
    showOrderNumber();
    setMessage('declaration-error');
    declarationDialog.showModal();
  }

  function importedCarrierProfiles() {
    try {
      return JSON.parse(localStorage.getItem(carrierDefaultsKey) || 'null');
    } catch {
      return null;
    }
  }

  function currentCarrier() {
    return carrierDeclarations.carriers.get(declarationForm.elements.provider.value);
  }

  function addressBook() {
    try {
      return JSON.parse(localStorage.getItem(addressBookKey) || '[]');
    } catch {
      return [];
    }
  }

  function textValue(value) {
    return typeof value === 'string' || Number.isFinite(value) ? String(value).trim() : '';
  }

  function exampleProfile(carrier) {
    return window.erpPreviewCarrierProfiles?.[carrier.id];
  }

  function defaultProfile(carrier) {
    return {
      service: carrier.id === 'shangda' ? '美墨线-普货' : '美转墨-普线S1',
      customsMethod: '买单报关',
      ...exampleProfile(carrier),
      ...(carrier.id === 'shangda' ? { dpid: '001' } : {}),
      ...importedCarrierProfiles()?.[carrier.id],
    };
  }

  function lastAddresses() {
    try {
      return JSON.parse(localStorage.getItem(lastAddressKey) || '{}');
    } catch {
      return {};
    }
  }

  function renderAddressOptions(carrier, keep) {
    const select = declarationForm.elements.savedAddress;
    const options = [new Option('手动填写地址', '')];
    if (carrier.id === 'shangda') options.unshift(new Option('MXRC03（默认）', 'warehouse-default'));
    if (importedCarrierProfiles()?.[carrier.id]) options.push(new Option('原表默认地址', 'original'));
    if (exampleProfile(carrier)) options.push(new Option('测试示例地址', 'example'));
    for (const entry of addressBook()) options.push(new Option(entry.name, `saved:${entry.name}`));
    select.replaceChildren(...options);
    select.value = options.some((option) => option.value === keep) ? keep : options[1]?.value || '';
  }

  function fillAddress() {
    const carrier = currentCarrier();
    const choice = declarationForm.elements.savedAddress.value;
    const profile = choice.startsWith('warehouse:')
      ? declarationWarehouses.find((row) => choice === `warehouse:${row.warehouseCode}`)
      : choice === 'warehouse-default' ? { ...defaultProfile(carrier), ...carrierDeclarations.defaultWarehouse }
      : choice === 'original' ? importedCarrierProfiles()?.[carrier.id]
      : choice === 'example' ? exampleProfile(carrier)
        : addressBook().find((entry) => choice === `saved:${entry.name}`);
    for (const [key] of carrierDeclarations.addressFields) {
      const input = declarationForm.elements.namedItem(`carrier_${key}`);
      if (input) input.value = textValue(profile?.[key]);
    }
    byId('carrier-address-name').hidden = true;
    declarationForm.elements.addressName.value = profile?.name || '';
    setMessage('carrier-address-status');
  }

  let declarationWarehouses = [];
  let warehouseRequest = 0;

  async function loadWarehouseOptions(carrier) {
    const request = ++warehouseRequest;
    const select = declarationForm.elements.savedAddress;
    select.replaceChildren(new Option('正在读取原表收件人…', ''));
    select.disabled = true;
    try {
      const stored = await readStored('declarationTemplates', carrier.id);
      const template = stored?.bytes || await carrierDeclarations.loadTemplate(carrier);
      const addresses = carrierDeclarations.warehouseAddresses(template);
      if (request !== warehouseRequest || currentCarrier() !== carrier) return;
      declarationWarehouses = addresses;
      if (!addresses.length) throw new Error('原模板的墨西哥平台仓库地址表没有可选收件人。');
      select.replaceChildren(...addresses.map((row) => new Option(
        row.receiverName === row.warehouseCode ? row.receiverName : `${row.receiverName}（${row.warehouseCode}）`,
        `warehouse:${row.warehouseCode}`,
      )));
      if (addresses.some((row) => row.warehouseCode === 'MXRC03')) select.value = 'warehouse:MXRC03';
      select.disabled = false;
      fillAddress();
    } catch (error) {
      if (request !== warehouseRequest || currentCarrier() !== carrier) return;
      setMessage('carrier-address-status', error.message);
    }
  }

  async function showTemplateStatus(carrier) {
    const template = await readStored('declarationTemplates', carrier.id).catch(() => null);
    if (currentCarrier() !== carrier) return;
    byId('carrier-template-status').textContent = template ? `已导入 ${template.name}`
      : carrier.id === 'tiehezi' ? '内置 MXRC03。导入原版模板后可选择原表中的其他收件人。'
      : exampleProfile(carrier) ? '当前为测试模板。使用原表附页时请导入原版模板。'
        : '请先导入此货代的原版模板（XLSX）。';
  }

  function updateCarrierForm() {
    const carrier = currentCarrier();
    const panel = byId('carrier-header');
    const grid = byId('carrier-header-fields');
    grid.replaceChildren();
    panel.hidden = !carrier;
    if (!carrier) return;
    const linked = carrier.id === 'tiehezi';
    byId('carrier-address-actions').hidden = linked;
    byId('carrier-address-name').hidden = true;
    declarationForm.elements.savedAddress.disabled = false;
    byId('carrier-header-title').textContent = `${declarationForm.elements.provider.value} · 本票寄送信息`;
    const defaults = defaultProfile(carrier);
    for (const [key, name] of carrierDeclarations.headerFields) {
      const required = carrier.requiredDefaults.includes(key);
      if (!required && !carrier.optionalDefaults.includes(key)) continue;
      const label = document.createElement('label');
      label.textContent = required ? `${name} *` : name;
      if (key === 'receiverAddress' || key === 'remark') label.className = 'carrier-wide';
      const input = document.createElement(key === 'service' ? 'select' : 'input');
      input.name = `carrier_${key}`;
      input.required = required;
      input.setAttribute('aria-label', name);
      if (input.tagName === 'SELECT') {
        const options = [];
        if (defaults[key] && !options.includes(defaults[key])) options.unshift(defaults[key]);
        input.append(new Option('请选择', ''), ...options.map((value) => new Option(value, value)));
        if (key === 'service') {
          carrierDeclarations.loadServices().then((services) => {
            if (!input.isConnected) return;
            const values = new Set([...services[carrier.id], ...options]);
            const value = input.value;
            input.replaceChildren(new Option('请选择服务类型', ''), ...[...values].map((option) => new Option(option, option)));
            input.value = value;
          }).catch((error) => { if (input.isConnected) setMessage('declaration-error', error.message); });
        }
      } else {
        input.maxLength = key === 'receiverCountry' ? 2 : label.className ? 500 : 120;
        if (key === 'receiverCountry') input.pattern = '[A-Za-z]{2}';
        if (linked && (key.startsWith('receiver') || key === 'warehouseCode')) input.readOnly = true;
      }
      input.value = textValue(defaults[key]);
      label.append(input);
      grid.append(label);
    }
    if (linked) {
      loadWarehouseOptions(carrier);
    } else {
      renderAddressOptions(carrier, lastAddresses()[carrier.id] ?? 'warehouse-default');
      fillAddress();
    }
    byId('carrier-template-status').textContent = '';
    showTemplateStatus(carrier);
  }

  function readCarrierHeader(carrier, fields, store) {
    const header = {
      ...defaultProfile(carrier),
      customsMethod: fields.get('customsMethod'),
      insurance: fields.get('insurance'),
      ...(carrier.id === 'tiehezi' ? { poNumber: store } : {}),
    };
    for (const [key] of carrierDeclarations.headerFields) {
      if (fields.has(`carrier_${key}`)) header[key] = textValue(fields.get(`carrier_${key}`));
    }
    header.receiverCountry = header.receiverCountry?.toUpperCase();
    if (carrier.id === 'tiehezi' && !header.currency) header.currency = 'USD';
    if (carrier.requiredDefaults.some((key) => !textValue(header[key]))) {
      throw new Error('请填写本票寄送信息中的必填项。');
    }
    return header;
  }

  function normalizeAddress(entry) {
    const address = Object.fromEntries(carrierDeclarations.addressFields.map(([key, label]) =>
      [key, textValue(entry?.[key] ?? entry?.[label])]));
    address.name = textValue(entry?.name ?? entry?.['地址名称']);
    address.receiverCountry = address.receiverCountry.toUpperCase();
    if (!address.name || address.name.length > 80 || !address.receiverAddress || !address.receiverName ||
        !address.receiverCity || !address.receiverPostcode || !/^[A-Z]{2}$/.test(address.receiverCountry)) {
      throw new Error('请填写地址名称、收件人、地址、城市、邮编和两位国家代码。');
    }
    return address;
  }

  function saveAddresses(entries) {
    const merged = new Map(addressBook().map((entry) => [entry.name, entry]));
    entries.forEach((entry) => merged.set(entry.name, entry));
    localStorage.setItem(addressBookKey, JSON.stringify([...merged.values()]));
  }

  function readAddressesCsv(text) {
    const rows = [];
    let row = [];
    let end = 0;
    for (const match of text.replace(/^\uFEFF/, '').matchAll(/("(?:[^"]|"")*"|[^",\r\n]*)(,|\r\n|\n|\r|$)/g)) {
      if (match.index !== end) throw new Error('CSV 格式不正确。');
      end = match.index + match[0].length;
      row.push(match[1].startsWith('"') ? match[1].slice(1, -1).replace(/""/g, '"') : match[1]);
      if (match[2] !== ',') {
        if (row.some((value) => value.trim())) rows.push(row);
        row = [];
      }
    }
    const keys = rows.shift()?.map((key) => key.trim()) || [];
    if (rows.some((values) => values.length !== keys.length)) throw new Error('CSV 表头与数据列数不一致。');
    return rows.map((values) => Object.fromEntries(keys.map((key, index) => [key, values[index]])));
  }

  carrierProfileInput.addEventListener('change', async () => {
    const file = carrierProfileInput.files[0];
    if (!file) return;
    try {
      if (file.size > 1024 * 1024) throw new Error('地址文件须小于 1 MB。');
      const text = await file.text();
      const data = /\.csv$/i.test(file.name) ? readAddressesCsv(text) : JSON.parse(text.replace(/^\uFEFF/, ''));
      if (data?.version === 1 && data.carriers) {
        const profiles = Object.fromEntries([...carrierDeclarations.carriers.values()].map((carrier) => {
          const source = data.carriers[carrier.id];
          normalizeAddress({ ...source, name: carrier.id });
          const values = [...carrier.requiredDefaults, ...carrier.optionalDefaults].map((key) => [key, textValue(source[key])]);
          return [carrier.id, Object.fromEntries(values)];
        }));
        localStorage.setItem(carrierDefaultsKey, JSON.stringify(profiles));
        updateCarrierForm();
        setMessage('carrier-address-status', '已恢复两家货代的原表默认地址。');
      } else {
        const records = Array.isArray(data) ? data : data?.addresses;
        if (!Array.isArray(records) || !records.length) throw new Error('地址文件中没有可导入的记录。');
        const entries = records.map((record, index) => {
          try { return normalizeAddress(record); }
          catch (error) { throw new Error(`第 ${index + 1} 条地址：${error.message}`); }
        });
        saveAddresses(entries);
        renderAddressOptions(currentCarrier(), `saved:${entries[0].name}`);
        fillAddress();
        setMessage('carrier-address-status', `已导入 ${entries.length} 条地址。`);
      }
    } catch (error) {
      setMessage('carrier-address-status', `导入失败。${error instanceof SyntaxError ? '请使用 UTF-8 CSV 或 JSON 地址文件。' : error.message}`);
    } finally {
      carrierProfileInput.value = '';
    }
  });
  byId('carrier-profile-import').addEventListener('click', () => carrierProfileInput.click());
  byId('carrier-address-example').addEventListener('click', () => {
    const headers = ['地址名称', ...carrierDeclarations.addressFields.map(([, label]) => label)];
    download(`\uFEFF${headers.join(',')}\r\n`, 'text/csv;charset=utf-8', '地址库导入模板.csv');
  });
  byId('carrier-address-save').addEventListener('click', () => {
    const label = byId('carrier-address-name');
    const input = declarationForm.elements.addressName;
    if (label.hidden) {
      label.hidden = false;
      input.focus();
      return;
    }
    try {
      const savedAddress = addressBook().find((entry) => declarationForm.elements.savedAddress.value === `saved:${entry.name}`);
      const address = Object.fromEntries(carrierDeclarations.addressFields.map(([key]) =>
        [key, declarationForm.elements.namedItem(`carrier_${key}`)?.value ?? savedAddress?.[key]]));
      const entry = normalizeAddress({ ...address, name: input.value });
      saveAddresses([entry]);
      renderAddressOptions(currentCarrier(), `saved:${entry.name}`);
      label.hidden = true;
      setMessage('carrier-address-status', '地址已保存。');
    } catch (error) {
      setMessage('carrier-address-status', error.message);
    }
  });

  const templateInput = byId('carrier-template-file');
  byId('carrier-template-import').addEventListener('click', () => templateInput.click());
  templateInput.addEventListener('change', async () => {
    const file = templateInput.files[0];
    const carrier = currentCarrier();
    if (!carrier || !file) return;
    try {
      if (file.size > 12 * 1024 * 1024 || !/\.xlsx$/i.test(file.name)) throw new Error();
      const bytes = await file.arrayBuffer();
      carrierDeclarations.checkTemplate(carrier, bytes);
      const db = await catalogDatabase;
      await new Promise((resolve, reject) => {
        const transaction = db.transaction('declarationTemplates', 'readwrite');
        transaction.objectStore('declarationTemplates').put({ name: file.name, bytes }, carrier.id);
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
      });
      showTemplateStatus(carrier);
      if (currentCarrier() === carrier && carrier.id === 'tiehezi') await loadWarehouseOptions(carrier);
    } catch {
      if (currentCarrier() === carrier) setMessage('declaration-error', '导入失败。请选择当前货代的 ERP 原版模板（XLSX，最大 12 MB）。');
    } finally {
      templateInput.value = '';
    }
  });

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
    if (record) link.href = `./erp.html?createdShipment=${encodeURIComponent(record.id)}`;
    else link.removeAttribute('href');
    notice.hidden = false;
  }

  async function createDeclarationShipment(items, shipping, date) {
    const trackingNo = shipping.trackingNo.toLowerCase();
    const totals = items.reduce((totals, item) => ({
      cartons: totals.cartons + item.cartons,
      quantity: totals.quantity + item.quantity,
      volume: totals.volume + item.lengthCm * item.widthCm * item.heightCm * item.cartons / 1e6,
      weight: totals.weight + item.cartonGrossWeight * item.cartons,
    }), { cartons: 0, quantity: 0, volume: 0, weight: 0 });
    if (!Number.isSafeInteger(totals.quantity)) throw new Error('总件数超出可保存范围，请分批生成货件。');
    const id = Array.from(crypto.getRandomValues(new Uint32Array(2)), (value) => value.toString(16).padStart(8, '0')).join('');
    const record = {
      id: `custom-declaration-${id}`,
      orderDate: date,
      customerOrderNo: items.map((item) => item.orderNo).join('、'),
      platform: shipping.platform,
      store: shipping.store,
      provider: shipping.provider,
      trackingNo: shipping.trackingNo,
      platformShipmentNo: '',
      channel: shipping.channel || '',
      shipmentStatus: '在途',
      warehouseDate: date,
      departureDate: '',
      portArrivalDate: '',
      truckDate: '',
      overseasArrivalDate: '',
      promisedDays: null,
      pieces: totals.cartons,
      quantity: totals.quantity,
      volume: Number(totals.volume.toFixed(2)),
      weight: Number(totals.weight.toFixed(2)),
      fee: null,
      remark: '',
      declarationItems: items.map(({ sku, skuCode, name, model, cartons, unitsPerCarton, quantity, orderNo, lengthCm, widthCm, heightCm }) =>
        ({ sku, skuCode, name, model, cartons, unitsPerCarton, quantity, orderNo, lengthCm, widthCm, heightCm })),
    };
    await shipmentImageStore(record.id, Object.fromEntries(items.map(({ sku, image }) => [sku, image])));
    try {
      if (trackingNo && declarationShipmentRecords().some((row) => row.trackingNo?.toLowerCase() === trackingNo)) {
        throw new Error('该物流商单号已有货件，请核对单号，或选择仅下载报关单。');
      }
      writeShipmentRecord(record);
    } catch (error) {
      await shipmentImageStore(record.id, null).catch(() => {});
      throw error;
    }
    return record;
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

  const importColumns = [
    ['sku', 'SKU'], ['skuCode', 'SKU 编码'], ['name', '中文品名'], ['englishName', '英文品名'],
    ['material', '中文材质'], ['materialEn', '英文材质'], ['hsCode', '海关编码'],
    ['purposeZh', '中文用途'], ['purposeEn', '英文用途'], ['declaredUnitPrice', '单件申报单价（USD）'],
    ['purchaseCost', '采购成本（元/件）'], ['freightCost', '头程成本（元/件）'],
    ['brand', '品牌'], ['model', '型号'], ['unitsPerCarton', '装箱数量（件/箱）'],
    ['lengthCm', '箱长（cm）'], ['widthCm', '箱宽（cm）'], ['heightCm', '箱高（cm）'],
    ['cartonGrossWeight', '单箱毛重（kg）'], ['unitWeight', '单件重量（kg）'],
    ...goodsFlags, ['description', '产品描述'], ['categoryName', '产品分类'],
  ];
  const requiredImportFields = ['sku', 'name', 'categoryName'];
  const productImageColumn = 'SKU 图片';
  let excelLibrary;
  function loadProductExcel() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    excelLibrary ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = './vendor/xlsx-0.20.3.full.min.js';
      script.onload = () => resolve(window.XLSX);
      script.onerror = () => {
        script.remove();
        excelLibrary = null;
        reject(new Error('Excel 组件加载失败，请重试。'));
      };
      document.head.append(script);
    });
    return excelLibrary;
  }

  async function downloadProductTemplate() {
    const excel = await loadProductExcel();
    const headers = [...importColumns.map(([, label]) => label), productImageColumn];
    const sheet = excel.utils.aoa_to_sheet([headers]);
    sheet['!cols'] = headers.map(label => ({ wch: Math.max(13, label.length * 2 + 3) }));
    // Preformat identifiers as text so Excel preserves leading zeroes.
    for (const column of ['A', 'B', 'G']) {
      for (let row = 2; row <= 501; row++) sheet[`${column}${row}`] = { t: 's', v: '', z: '@' };
    }
    sheet['!ref'] = `A1:${excel.utils.encode_col(headers.length - 1)}501`;
    const notes = excel.utils.aoa_to_sheet([
      ['填写说明'],
      ['在「产品表」第 2 行起填写，每行一个 SKU，保留第一行表头。'],
      [`必填列：${importColumns.filter(([key]) => requiredImportFields.includes(key)).map(([, label]) => label).join('、')}`],
      ['每行填写产品分类名称，新名称会自动创建。分类为空时会提示补填。同 SKU 更新已有档案，留空的可选列沿用原值。'],
      ['带电、带磁、液体、粉末和危险品填写「是」或「否」；新增 SKU 留空默认为「否」。'],
      ['在「SKU 图片」列插入 PNG 或 JPG，每行一张。悬浮图片请将左上角放在对应的 SKU 行内。'],
    ]);
    notes['!cols'] = [{ wch: 108 }];
    const book = excel.utils.book_new();
    excel.utils.book_append_sheet(book, sheet, '产品表');
    excel.utils.book_append_sheet(book, notes, '填写说明');
    download(excel.write(book, { bookType: 'xlsx', type: 'array' }),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '产品表导入模板.xlsx');
  }

  async function parseProductImport(file) {
    if (file.size > 30 * 1024 * 1024) throw new Error('产品表文件不能超过 30 MB，请分批导入。');
    const excel = await loadProductExcel();
    const csv = /\.csv$/i.test(file.name);
    const contents = csv ? await file.text() : await file.arrayBuffer();
    const book = csv ? excel.read(contents, { type: 'string', raw: true }) : excel.read(contents, { type: 'array' });
    const sheetName = book.Sheets['产品表'] ? '产品表' : book.SheetNames[0];
    const sheet = book.Sheets[sheetName];
    const rows = excel.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '', blankrows: true });
    const labels = rows.shift()?.map(value => String(value).trim().replace(/^\uFEFF/, '')) || [];
    const columns = importColumns.map(([key, label]) => ({ key, label, index: labels.indexOf(label) }));
    const missing = columns.filter(({ key, index }) => requiredImportFields.includes(key) && index < 0);
    if (missing.length) throw new Error(`缺少必填列：${missing.map(({ label }) => label).join('、')}。`);
    const seen = new Set();
    const records = new Map();
    for (const [index, row] of rows.entries()) {
      if (columns.every(({ index }) => !String(row[index] ?? '').trim())) continue;
      const record = {};
      for (const { key, label, index: column } of columns) {
        const value = String(row[column] ?? '').trim();
        if (key === 'categoryName') {
          if (value.length > 40) throw new Error('第 ' + (index + 2) + ' 行分类名称超过 40 字。');
          record.categoryName = value;
          continue;
        }
        const field = productForm.elements[key].cloneNode(true);
        field.value = value;
        const numeric = numberFields.includes(key);
        if (value && ((!field.checkValidity()) || (numeric && field.value === '') ||
          (field.maxLength >= 0 && value.length > field.maxLength) ||
          (field.tagName === 'SELECT' && !field.value))) {
          throw new Error(`第 ${index + 2} 行「${label}」格式不正确。`);
        }
        if (!value && requiredImportFields.includes(key)) throw new Error(`第 ${index + 2} 行缺少「${label}」。`);
        if (value) record[key] = numeric ? field.valueAsNumber : value;
      }
      if (seen.has(record.sku)) throw new Error(`第 ${index + 2} 行 SKU ${record.sku} 重复。`);
      seen.add(record.sku);
      records.set(index + 2, record);
    }
    if (!records.size) throw new Error('没有可导入的产品，请从模板第 2 行开始填写。');
    if (!csv) {
      const images = window.findProductImages(contents, sheetName, labels.indexOf(productImageColumn), records);
      for (const [row, { image }] of images) {
        try {
          records.get(row).image = await resizeProductImage(new Blob([image]));
        } catch {
          throw new Error(`第 ${row} 行的 SKU 图片无法打开，请换成可正常预览的 PNG 或 JPG。`);
        }
      }
    }
    return [...records.values()];
  }

  async function importProductFile(file) {
    const newProducts = await parseProductImport(file);
    const db = await catalogDatabase;
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['products', 'categories'], 'readwrite');
      const records = transaction.objectStore('products');
      let updated = 0;
      transaction.oncomplete = () => resolve({ updated, added: newProducts.length - updated,
        images: newProducts.filter(product => product.image).length });
      transaction.onabort = () => reject(transaction.error || new Error('产品导入失败。'));
      {
        const store = transaction.objectStore('categories');
        const all = store.getAll();
        all.onsuccess = () => {
          const ids = new Map(all.result.map(item => [item.categoryKey, item.id]));
          for (const {categoryName, ...product} of newProducts) {
            if (!categoryName) {
              reject(new Error('SKU ' + product.sku + ' 缺少产品分类，请在表格中补填。'));
              transaction.abort();
              return;
            }
            let rowCategory = '';
            if (categoryName === '未分类') rowCategory = '';
            else if (categoryName) {
              const key = categoryName.normalize('NFKC').toLowerCase();
              if (!ids.has(key)) {
                const id = Array.from(crypto.getRandomValues(new Uint32Array(2)), n => n.toString(16).padStart(8, '0')).join('');
                store.add({id, name: categoryName, categoryKey: key});
                ids.set(key, id);
              }
              rowCategory = ids.get(key);
            }
            const existing = records.get(product.sku);
            existing.onsuccess = () => {
              if (existing.result) updated++;
              records.put({
                ...Object.fromEntries(textFields.map(key => [key, ''])),
                ...Object.fromEntries(numberFields.map(key => [key, null])),
                ...Object.fromEntries(goodsFlags.map(([key]) => [key, '否'])),
                image: null, ...existing.result, ...product, categoryId: rowCategory,
              });
            };
          }
        };
      }
    });
  }

  const importFileInput = byId('product-import-file');
  const importButton = byId('product-import');
  importButton.addEventListener('click', () => {
    importForm.reset();
    setMessage('product-import-error');
    importDialog.showModal();
  });
  byId('product-template').addEventListener('click', () =>
    downloadProductTemplate().catch(error => setMessage('product-status', error.message)));
  importForm.addEventListener('submit', async event => {
    event.preventDefault();
    const file = importFileInput.files[0];
    const buttons = [...importForm.querySelectorAll('button')];
    if (!file || importForm.hasAttribute('aria-busy')) return;
    importForm.setAttribute('aria-busy', 'true');
    buttons.forEach(button => { button.disabled = true; });
    try {
      const { updated, added, images } = await importProductFile(file);
      categoryFilter.value = '';
      await refreshProducts();
      importDialog.close();
      showNotice(`产品表导入完成。新增 ${added} 条，更新 ${updated} 条。${images ? `已导入 ${images} 张 SKU 图片。` : ''}`);
    } catch (error) {
      setMessage('product-import-error', error.message);
    } finally {
      importForm.removeAttribute('aria-busy');
      buttons.forEach(button => { button.disabled = false; });
    }
  });
  importDialog.addEventListener('cancel', event => {
    if (importForm.hasAttribute('aria-busy')) event.preventDefault();
  });

  declarationDialog.addEventListener('cancel', (event) => {
    if (generatingDeclaration) event.preventDefault();
  });

  declarationForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (generatingDeclaration) return;
    if (!window.fflate) {
      setMessage('declaration-error', '报关单导出组件未加载，请刷新页面后重试。');
      return;
    }
    const fields = new FormData(declarationForm);
    const shipping = {
      provider: fields.get('provider'),
      platform: fields.get('platform'),
      store: fields.get('store').trim().toUpperCase(),
      trackingNo: fields.get('trackingNo').trim(),
    };
    const carrier = carrierDeclarations.carriers.get(shipping.provider);
    const createShipment = event.submitter?.value === 'create-shipment';
    if (!carrier) {
      setMessage('declaration-error', '请先选择商达或铁盒子，系统会使用对应的原始模板。');
      declarationForm.elements.provider.focus();
      return;
    }
    if (!/^[A-Z0-9][A-Z0-9_-]{0,29}$/.test(shipping.store)) {
      setMessage('declaration-error', '店铺编码请使用英文字母、数字、连字符或下划线，例如 BT3。');
      declarationForm.elements.store.focus();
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
      const incomplete = items.map((product) => ({
        sku: product.sku,
        fields: carrier.required.filter(([key]) => !product[key]).map(([, label]) => label),
      })).filter(({ fields }) => fields.length);
      if (incomplete.length) throw new Error(incomplete.map(({ sku, fields }) =>
        `请在产品信息表编辑 SKU ${sku}，补充：${fields.join('、')}`).join('。'));
      if (items.reduce((sum, item) => sum + item.cartons, 0) > 5000) {
        throw new Error('本次超过 5000 箱，请分批下载。');
      }
      const header = readCarrierHeader(carrier, fields, shipping.store);
      shipping.channel = header.service;
      const stored = await readStored('declarationTemplates', carrier.id);
      const example = exampleProfile(carrier);
      const usingExample = example && fields.get('savedAddress') === 'example' &&
        carrierDeclarations.addressFields.every(([key]) => textValue(header[key]) === textValue(example[key]));
      const usingDefault = fields.get('savedAddress') === 'warehouse-default' &&
        Object.entries(carrierDeclarations.defaultWarehouse).every(([key, value]) =>
          key === 'warehouseCode' || key === 'receiverState' || header[key] === value);
      if (!stored && !usingExample && !(example && (usingDefault || carrier.id === 'tiehezi'))) {
        throw new Error('使用自己的地址前，请先导入当前货代的原版模板。');
      }
      const template = stored?.bytes || await carrierDeclarations.loadTemplate(carrier);
      if (carrier.id === 'tiehezi') {
        const warehouse = carrierDeclarations.warehouseAddresses(template)
          .find((row) => row.warehouseCode === header.warehouseCode);
        if (!warehouse) throw new Error('请选择原模板中的收件人。');
        Object.assign(header, warehouse);
      }
      const date = businessDate();
      const orderNumbers = await allocateOrderNumbers(shipping.store, items.length, date);
      items.forEach((item, index) => { item.orderNo = orderNumbers[index]; });
      const files = [];
      for (const product of items) {
        const sku = Array.from(product.sku).slice(0, 64).join('')
          .replace(/[\\/:*?"<>|\x00-\x1F]/g, '_').replace(/[. ]+$/, '');
        files.push({
          name: `${shipping.provider}-${product.orderNo}-${sku || 'SKU'}.xlsx`,
          content: await carrierDeclarations.buildWorkbook(carrier, template, product, header),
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
          name: `${shipping.provider}-报关单-${items[0].orderNo}.zip`,
        };
      }
      if (createShipment && !linkedShipment) {
        linkedShipment = await createDeclarationShipment(items, shipping, `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`);
      }
      download(archive.content, archive.type, archive.name);
    } catch (error) {
      const message = error instanceof DOMException ? '无法生成报关单，请检查浏览器站点存储后重试。' : error.message;
      setMessage('declaration-error', linkedShipment ? `货件已创建。${message}` : message);
      return;
    } finally {
      generatingDeclaration = false;
      buttons.forEach((button) => { button.disabled = false; });
    }
    declarationDialog.close();
    const orderRange = items.length === 1 ? items[0].orderNo : `${items[0].orderNo} 至 ${items.at(-1).orderNo}`;
    const message = `已生成 ${items.length} 份报关单${linkedShipment ? '并创建 1 个货件' : ''}。客户单号 ${orderRange}。`;
    showNotice(message, linkedShipment);
    if (linkedShipment && !window.erpOpenShipment?.(linkedShipment.id, true)) {
      location.assign(byId('view-created-shipment').href);
    }
  });

  search.addEventListener('input', () => {page=1;renderProducts()});
  categoryFilter.addEventListener('change', () => {page=1;renderProducts()});
  selectAll.addEventListener('change', () => {
    const checked = selectAll.checked;
    for (const product of pageRows()) {
      if (checked) selectedSkus.add(product.sku);
      else selectedSkus.delete(product.sku);
    }
    renderProducts();
    selectAll.focus();
  });
  byId('product-add').addEventListener('click', () => openProductForm());
  deleteSelectedButton.addEventListener('click', () => deleteProducts([...selectedSkus]));
  openDeclarationButton.addEventListener('click', openDeclarationForm);
  declarationForm.addEventListener('input', () => setMessage('declaration-error'));
  declarationForm.elements.provider.addEventListener('change', updateCarrierForm);
  declarationForm.elements.savedAddress.addEventListener('change', () => {
    fillAddress();
    try {
      localStorage.setItem(lastAddressKey, JSON.stringify({
        ...lastAddresses(), [currentCarrier().id]: declarationForm.elements.savedAddress.value,
      }));
    } catch {
      setMessage('carrier-address-status', '无法记住所选地址，请检查浏览器的站点存储设置。');
    }
  });
  declarationForm.elements.store.addEventListener('input', showOrderNumber);
  document.querySelectorAll('.product-dialog [data-close-dialog]').forEach((button) => {
    button.addEventListener('click', () => button.closest('dialog').close());
  });
  window.addEventListener('focus', refreshProducts);
  window.addEventListener('erp-refresh-products', refreshProducts);
  byId('view-created-shipment').addEventListener('click', (event) => {
    if (linkedShipment && window.erpOpenShipment?.(linkedShipment.id, true)) event.preventDefault();
  });
  refreshProducts();
})();
