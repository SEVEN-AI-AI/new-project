(function () {
  'use strict';

  const storageKey = 'erp-product-catalog-v1';
  const byId = (id) => document.getElementById(id);
  const search = byId('product-search');
  const selectAll = byId('product-select-all');
  const openDeclarationButton = byId('declaration-open');
  const productDialog = byId('product-dialog');
  const productForm = byId('product-form');
  const declarationDialog = byId('declaration-dialog');
  const declarationForm = byId('declaration-form');
  const selectedSkus = new Set();
  const textFields = ['sku', 'name', 'englishName', 'material', 'hsCode'];
  const numberFields = ['unitsPerCarton', 'lengthCm', 'widthCm', 'heightCm'];
  let products = [];
  let editingSku = null;
  let declarationItems = [];

  function setMessage(id, message = '') {
    const element = byId(id);
    element.textContent = message;
    element.hidden = !message;
  }

  function loadProducts() {
    const stored = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (!Array.isArray(stored) || !stored.every((product) => product &&
      textFields.every((key) => typeof product[key] === 'string') &&
      numberFields.every((key) => Number.isFinite(product[key]) && product[key] > 0)
    )) throw new Error('无效的产品档案');
    return stored;
  }

  function refreshProducts() {
    try {
      products = loadProducts();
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
      [product.sku, product.name, product.englishName, product.hsCode]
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
      const size = [product.lengthCm, product.widthCm, product.heightCm].join(' × ');
      for (const value of [product.sku, product.name, product.material, product.hsCode, product.unitsPerCarton, size]) {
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
      cell.colSpan = 8;
      cell.className = 'product-empty';
      cell.textContent = products.length ? '没有匹配的产品' : '暂无产品，点击「新增产品」录入第一条档案。';
      rows.append(row);
    }
    byId('product-rows').replaceChildren(rows);
    renderSelection(visible);
  }

  function openProductForm(product) {
    editingSku = product?.sku ?? null;
    productForm.reset();
    byId('product-dialog-title').textContent = product ? '编辑产品' : '新增产品';
    if (product) {
      for (const name of [...textFields, ...numberFields]) {
        productForm.elements.namedItem(name).value = product[name];
      }
    }
    setMessage('product-form-error');
    productDialog.showModal();
  }

  productForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const fields = new FormData(productForm);
    const product = {};
    for (const key of textFields) product[key] = fields.get(key).trim();
    for (const key of numberFields) product[key] = Number(fields.get(key));
    if (!product.sku || !product.name || !product.material) {
      setMessage('product-form-error', 'SKU、中文品名和材质不能为空。');
      return;
    }

    try {
      const latest = loadProducts();
      const editingIndex = latest.findIndex((item) => item.sku === editingSku);
      if (editingSku !== null && editingIndex === -1) {
        setMessage('product-form-error', '这条产品记录已在其他页面修改，请关闭弹窗并刷新产品表。');
        return;
      }
      if (latest.some((item, index) => item.sku === product.sku && index !== editingIndex)) {
        setMessage('product-form-error', '该 SKU 已存在，请编辑原有产品记录。');
        return;
      }
      if (editingIndex === -1) latest.push(product);
      else latest[editingIndex] = product;
      localStorage.setItem(storageKey, JSON.stringify(latest));
      if (selectedSkus.delete(editingSku)) selectedSkus.add(product.sku);
    } catch {
      setMessage('product-form-error', '产品未保存，请检查浏览器是否允许保存站点数据。');
      return;
    }

    productDialog.close();
    refreshProducts();
    window.showToast?.('产品已保存', 'success');
  });

  function openDeclarationForm() {
    declarationItems = products.filter((product) => selectedSkus.has(product.sku));
    if (!declarationItems.length) return;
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

  function declarationWorkbook(xlsx, product, cartons) {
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
      ['发货箱数', cartons],
      ['总件数', cartons * product.unitsPerCarton],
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
    const cartons = new FormData(declarationForm).getAll('cartons').map(Number);
    try {
      const files = declarationItems.map((product, index) => {
        const sku = Array.from(product.sku).slice(0, 64).join('')
          .replace(/[\\/:*?"<>|\x00-\x1F]/g, '_').replace(/[. ]+$/, '');
        return {
          name: `货代报关单-${sku || 'SKU'}.xlsx`,
          content: declarationWorkbook(xlsx, product, cartons[index]),
        };
      });
      if (files.length === 1) {
        download(files[0].content, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', files[0].name);
      } else {
        const zipEntries = Object.fromEntries(files.map((file, index) => {
          const order = String(index + 1).padStart(3, '0');
          return [`${order}-${file.name}`, new Uint8Array(file.content)];
        }));
        const content = window.fflate.zipSync(zipEntries, { level: 0 });
        download(content, 'application/zip', '货代报关单-分SKU.zip');
      }
    } catch {
      setMessage('declaration-error', '生成报关单失败，请重试。已输入的箱数仍保留。');
      return;
    }
    declarationDialog.close();
    window.showToast?.(`已生成 ${declarationItems.length} 份报关单`, 'success');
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
  document.querySelectorAll('.product-dialog [data-close-dialog]').forEach((button) => {
    button.addEventListener('click', () => button.closest('dialog').close());
  });
  window.addEventListener('storage', (event) => {
    if (event.key === storageKey || event.key === null) refreshProducts();
  });
  window.addEventListener('erp:refresh-products', refreshProducts);
  refreshProducts();
})();
