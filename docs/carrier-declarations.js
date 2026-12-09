(function () {
  'use strict';

  const sheetNs = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const officeRelNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const packageRelNs = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const typesNs = 'http://schemas.openxmlformats.org/package/2006/content-types';
  const drawingNs = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
  const graphicNs = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const sharedFields = [
    { name: 'service', label: '服务类型', required: true },
    { name: 'customsMethod', label: '报关方式', required: true, options: ['买单报关', '报关退税'] },
    { name: 'receiverName', label: '收件人姓名', required: true },
    { name: 'receiverCompany', label: '收件人公司' },
    { name: 'receiverAddress', label: '收件人地址一', required: true, wide: true },
    { name: 'receiverCity', label: '收件人城市', required: true },
    { name: 'receiverPostcode', label: '收件人邮编', required: true },
    { name: 'receiverCountry', label: '收件人国家二字代码', required: true, country: true },
  ];
  const requiredProducts = [
    ['englishName', '英文品名'], ['purposeZh', '中文用途'], ['purposeEn', '英文用途'],
    ['brand', '品牌'], ['model', '型号'], ['declaredUnitPrice', '单件申报单价'],
    ['cartonGrossWeight', '单箱毛重'], ['battery', '带电'], ['magnet', '带磁'], ['image', 'SKU 图片'],
  ];
  const carriers = new Map([
    ['商达', {
      id: 'shangda', firstRow: 14, pictureColumn: 16, pictureWidth: 78,
      fields: [
        ...sharedFields,
        { name: 'dpid', label: 'DPID', required: true },
        { name: 'identification', label: '识别号', once: true },
        { name: 'storeId', label: '店铺编号' },
        { name: 'remark', label: '备注', once: true, wide: true },
      ],
      required: [...requiredProducts, ['unitWeight', '单件重量'], ['liquid', '液体'], ['powder', '粉末'], ['dangerous', '危险品']],
      header: (item, form) => ({
        B1: item.orderNo, B2: form.dpid, B3: form.identification, B4: form.service,
        B6: form.receiverName, B7: form.receiverCompany, B8: form.receiverAddress,
        B9: form.receiverCity, B10: form.receiverPostcode, B11: form.receiverCountry, B12: item.cartons,
        F1: item.battery, F2: item.magnet, F3: item.liquid, F4: item.powder,
        F5: item.dangerous, F6: form.customsMethod, F11: form.remark, K1: form.storeId,
      }),
      detail: (item, _form, box) => [
        `${box}--${box}`, item.cartonGrossWeight, item.lengthCm, item.widthCm, item.heightCm,
        item.englishName, item.name, item.sku, item.declaredUnitPrice, item.unitsPerCarton,
        item.material, item.hsCode, `${item.purposeZh} / ${item.purposeEn}`, item.brand,
        item.model, item.unitWeight, null, item.battery,
      ],
    }],
    ['铁盒子', {
      id: 'tiehezi', firstRow: 21, pictureColumn: 17, pictureWidth: 105, warehouseLookup: true,
      fields: [
        ...sharedFields.map((field) => field.name === 'receiverCompany' ? { ...field, required: true } : field),
        { name: 'warehouseCode', label: 'FBA / 平台仓库代码', required: true },
        { name: 'receiverState', label: '收件人省 / 州', required: true },
        { name: 'receiverPhone', label: '收件人电话', required: true },
        { name: 'poNumber', label: '本票 PO Number / Store ID', required: true, once: true },
        { name: 'remark', label: '备注', once: true, wide: true },
      ],
      required: [...requiredProducts, ['materialEn', '英文材质']],
      header: (item, form) => ({
        B2: item.orderNo, B3: form.service, B4: form.customsMethod, B5: item.battery,
        B6: item.magnet, B7: form.remark, B9: form.warehouseCode, B10: form.receiverName,
        B11: form.receiverCompany, B12: form.receiverAddress, B13: form.receiverCity,
        B14: form.receiverState, B15: form.receiverPostcode, B16: form.receiverCountry,
        B17: form.receiverPhone, B18: 'USD', B19: item.cartons,
      }),
      detail: (item, form, box) => [
        box, form.poNumber, item.englishName, item.name, item.hsCode, item.materialEn, item.material,
        `${item.purposeZh} / ${item.purposeEn}`, item.unitsPerCarton, item.declaredUnitPrice,
        Math.round(item.declaredUnitPrice * 100) * item.unitsPerCarton / 100,
        item.cartonGrossWeight, item.lengthCm, item.widthCm, item.heightCm, item.brand, item.model, null,
      ],
    }],
  ]);

  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const templates = new Map();
  let services;

  function readAsset(path, method) {
    return fetch(path).then((response) => {
      if (!response.ok) throw new Error('货代模板加载失败，请刷新后重试。');
      return response[method]();
    });
  }

  function loadServices() {
    services ??= readAsset('./declaration-templates/services.json', 'json').catch((error) => {
      services = null;
      throw error;
    });
    return services;
  }

  function loadTemplate(carrier) {
    if (!templates.has(carrier.id)) {
      templates.set(carrier.id, readAsset(`./declaration-templates/${carrier.id}.xlsx`, 'arrayBuffer').catch((error) => {
        templates.delete(carrier.id);
        throw error;
      }));
    }
    return templates.get(carrier.id);
  }

  function parse(bytes) {
    return new DOMParser().parseFromString(decoder.decode(bytes), 'application/xml');
  }

  function xml(document) {
    return encoder.encode(new XMLSerializer().serializeToString(document));
  }

  function append(document, parent, namespace, name, attributes) {
    const element = document.createElementNS(namespace, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    parent.append(element);
    return element;
  }

  function writeCell(document, row, address, value) {
    if (value == null || value === '') return;
    let cell = [...row.children].find((child) => child.getAttribute('r') === address);
    if (!cell) {
      cell = document.createElementNS(sheetNs, 'c');
      cell.setAttribute('r', address);
      const column = (reference) => Array.from(reference.match(/^[A-Z]+/)[0])
        .reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0);
      const next = [...row.children].find((child) => column(child.getAttribute('r')) > column(address));
      row.insertBefore(cell, next || null);
    }
    cell.replaceChildren();
    if (typeof value === 'number') {
      cell.removeAttribute('t');
      append(document, cell, sheetNs, 'v', {}).textContent = value;
    } else {
      cell.setAttribute('t', 'inlineStr');
      const inline = append(document, cell, sheetNs, 'is', {});
      append(document, inline, sheetNs, 't', { 'xml:space': 'preserve' }).textContent = value;
    }
  }

  function excelPicture(image, targetWidth) {
    return createImageBitmap(image).then(async (bitmap) => {
      try {
        const ratio = Math.min(1, targetWidth / bitmap.width, 78 / bitmap.height);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
        canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (!png) throw new Error('无法将 SKU 图片写入报关单。');
        return { bytes: new Uint8Array(await png.arrayBuffer()), width: canvas.width, height: canvas.height };
      } finally {
        bitmap.close();
      }
    });
  }

  function writePictureParts(parts, document, carrier, rowHeights, picture) {
    const drawing = document.implementation.createDocument(drawingNs, 'xdr:wsDr');
    drawing.documentElement.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns:a', graphicNs);
    drawing.documentElement.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns:r', officeRelNs);
    for (const [i, rowHeight] of rowHeights.entries()) {
      const ratio = Math.min(1, (rowHeight * 4 / 3 - 8) / picture.height);
      const size = { cx: Math.round(picture.width * ratio * 9525), cy: Math.round(picture.height * ratio * 9525) };
      const anchor = append(drawing, drawing.documentElement, drawingNs, 'xdr:oneCellAnchor', {});
      const origin = append(drawing, anchor, drawingNs, 'xdr:from', {});
      for (const [name, value] of Object.entries({
        col: carrier.pictureColumn, colOff: 38100, row: carrier.firstRow + i - 1, rowOff: 38100,
      })) append(drawing, origin, drawingNs, `xdr:${name}`, {}).textContent = value;
      append(drawing, anchor, drawingNs, 'xdr:ext', size);
      const pic = append(drawing, anchor, drawingNs, 'xdr:pic', {});
      const identity = append(drawing, pic, drawingNs, 'xdr:nvPicPr', {});
      append(drawing, identity, drawingNs, 'xdr:cNvPr', { id: i + 1, name: `SKU 图片 ${i + 1}` });
      append(drawing, identity, drawingNs, 'xdr:cNvPicPr', {});
      const fill = append(drawing, pic, drawingNs, 'xdr:blipFill', {});
      append(drawing, fill, graphicNs, 'a:blip', {}).setAttributeNS(officeRelNs, 'r:embed', 'rId1');
      const stretch = append(drawing, fill, graphicNs, 'a:stretch', {});
      append(drawing, stretch, graphicNs, 'a:fillRect', {});
      const shape = append(drawing, pic, drawingNs, 'xdr:spPr', {});
      const transform = append(drawing, shape, graphicNs, 'a:xfrm', {});
      append(drawing, transform, graphicNs, 'a:off', { x: 0, y: 0 });
      append(drawing, transform, graphicNs, 'a:ext', size);
      append(drawing, append(drawing, shape, graphicNs, 'a:prstGeom', { prst: 'rect' }), graphicNs, 'a:avLst', {});
      append(drawing, anchor, drawingNs, 'xdr:clientData', {});
    }
    parts['xl/drawings/drawing1.xml'] = xml(drawing);
    parts['xl/media/product.png'] = picture.bytes;
    const rels = document.implementation.createDocument(packageRelNs, 'Relationships');
    append(rels, rels.documentElement, packageRelNs, 'Relationship', {
      Id: 'rId1', Type: `${officeRelNs}/image`, Target: '../media/product.png',
    });
    parts['xl/drawings/_rels/drawing1.xml.rels'] = xml(rels);
    const worksheetRelPath = 'xl/worksheets/_rels/sheet1.xml.rels';
    const worksheetRels = parts[worksheetRelPath]
      ? parse(parts[worksheetRelPath])
      : document.implementation.createDocument(packageRelNs, 'Relationships');
    append(worksheetRels, worksheetRels.documentElement, packageRelNs, 'Relationship', {
      Id: 'rIdProductDrawing', Type: `${officeRelNs}/drawing`, Target: '../drawings/drawing1.xml',
    });
    parts[worksheetRelPath] = xml(worksheetRels);

    const types = parse(parts['[Content_Types].xml']);
    if (![...types.documentElement.children].some((child) => child.getAttribute('Extension') === 'png')) {
      append(types, types.documentElement, typesNs, 'Default', { Extension: 'png', ContentType: 'image/png' });
    }
    append(types, types.documentElement, typesNs, 'Override', {
      PartName: '/xl/drawings/drawing1.xml',
      ContentType: 'application/vnd.openxmlformats-officedocument.drawing+xml',
    });
    parts['[Content_Types].xml'] = xml(types);
    const attachment = document.createElementNS(sheetNs, 'drawing');
    attachment.setAttributeNS(officeRelNs, 'r:id', 'rIdProductDrawing');
    const next = Array.from(document.documentElement.children).find((element) =>
      ['legacyDrawing', 'legacyDrawingHF', 'picture', 'oleObjects', 'controls', 'extLst'].includes(element.localName)
    );
    document.documentElement.insertBefore(attachment, next || null);
  }

  async function buildWorkbook(carrier, template, item, form) {
    const parts = window.fflate.unzipSync(new Uint8Array(template));
    const sheetPath = 'xl/worksheets/sheet1.xml';
    const document = parse(parts[sheetPath]);
    const rowList = document.getElementsByTagNameNS(sheetNs, 'sheetData')[0];
    const rows = new Map([...rowList.children].map((row) => [Number(row.getAttribute('r')), row]));
    for (const [address, value] of Object.entries(carrier.header(item, form))) {
      writeCell(document, rows.get(Number(address.slice(1))), address, value);
    }
    const styleRows = [...rows].filter(([number]) => number >= carrier.firstRow).map(([, row]) => row);
    for (const row of styleRows) row.remove();
    const rowHeights = [];
    for (let i = 0; i < item.cartons; i += 1) {
      const rowNumber = carrier.firstRow + i;
      const row = styleRows[Math.min(i, styleRows.length - 1)].cloneNode(true);
      const height = Number(row.getAttribute('ht')) || 15;
      rowHeights.push(height);
      row.setAttribute('r', rowNumber);
      for (const cell of row.children) cell.setAttribute('r', cell.getAttribute('r').replace(/\d+$/, rowNumber));
      const values = carrier.detail(item, form, i + 1);
      values.forEach((value, col) => writeCell(document, row, `${String.fromCharCode(65 + col)}${rowNumber}`, value));
      rowList.append(row);
    }
    const dimension = document.getElementsByTagNameNS(sheetNs, 'dimension')[0];
    dimension.setAttribute('ref', dimension.getAttribute('ref').replace(/\d+$/, carrier.firstRow + item.cartons - 1));
    const picture = await excelPicture(item.image, carrier.pictureWidth);
    writePictureParts(parts, document, carrier, rowHeights, picture);
    parts[sheetPath] = xml(document);
    if (carrier.warehouseLookup) {
      const lookupPath = 'xl/worksheets/sheet3.xml';
      const lookup = parse(parts[lookupPath]);
      const data = lookup.getElementsByTagNameNS(sheetNs, 'sheetData')[0];
      let row = [...data.children].find((element) => element.getAttribute('r') === '2');
      if (!row) {
        row = lookup.createElementNS(sheetNs, 'row');
        row.setAttribute('r', '2');
        data.insertBefore(row, data.children[1] || null);
      }
      const values = [
        form.warehouseCode, form.receiverName, form.receiverCompany, form.receiverAddress, form.receiverCity,
        form.receiverState, form.receiverPostcode, form.receiverCountry, form.receiverPhone,
      ];
      values.forEach((value, col) => writeCell(lookup, row, `${String.fromCharCode(65 + col)}2`, value));
      parts[lookupPath] = xml(lookup);
    }
    return window.fflate.zipSync(parts, { level: 6 });
  }

  window.carrierDeclarations = { carriers, loadServices, loadTemplate, buildWorkbook };
})();
