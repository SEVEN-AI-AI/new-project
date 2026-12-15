(function () {
  'use strict';

  const sheetNs = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const officeRelNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const packageRelNs = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const typesNs = 'http://schemas.openxmlformats.org/package/2006/content-types';
  const drawingNs = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
  const graphicNs = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const sharedDefaults = [
    'service', 'customsMethod', 'receiverName', 'receiverAddress', 'receiverCity', 'receiverPostcode', 'receiverCountry',
  ];
  const headerFields = [
    ['service', '服务类型'], ['customsMethod', '报关方式'],
    ['receiverName', '收件人姓名'], ['receiverCompany', '收件人公司'],
    ['receiverAddress', '收件人地址一'], ['receiverCity', '收件人城市'],
    ['receiverPostcode', '收件人邮编'], ['receiverCountry', '收件人国家二字代码'],
    ['warehouseCode', 'FBA / 平台仓库代码'], ['receiverState', '收件人省 / 州'],
    ['receiverPhone', '收件人电话'], ['poNumber', '本票 PO Number / Store ID'],
    ['dpid', 'DPID'], ['identification', '识别号'], ['storeId', '店铺编号'], ['remark', '备注'],
  ];
  const addressFields = headerFields.filter(([key]) =>
    key.startsWith('receiver') || key === 'warehouseCode' || key === 'dpid');
  const warehouseFields = [
    'warehouseCode', 'receiverName', 'receiverCompany', 'receiverAddress', 'receiverCity',
    'receiverState', 'receiverPostcode', 'receiverCountry', 'receiverPhone',
  ];
  const defaultWarehouse = {
    warehouseCode: 'MXRC03', receiverName: 'MXRC03', receiverCompany: 'MXRC03',
    receiverAddress: 'Vialidad Cola de Caballo S/N, Rancho Nuevo la Virgen, Cuautitlan, Estado De México. ZIP CODE: 54800',
    receiverCity: 'Cuautitlan', receiverState: 'Estado De México', receiverPostcode: '54800', receiverCountry: 'MX',
  };
  const requiredProducts = [
    ['englishName', '英文品名'], ['purposeZh', '中文用途'], ['purposeEn', '英文用途'],
    ['brand', '品牌'], ['model', '型号'], ['declaredUnitPrice', '单件申报单价'],
    ['cartonGrossWeight', '单箱毛重'], ['battery', '带电'], ['magnet', '带磁'], ['image', 'SKU 图片'],
  ];
  const carriers = new Map([
    ['商达', {
      id: 'shangda', firstRow: 14, pictureColumn: 16, pictureWidth: 78,
      sheetNames: ['模板', 'Sheet1'],
      requiredDefaults: [...sharedDefaults, 'dpid'],
      optionalDefaults: ['receiverCompany', 'identification', 'storeId', 'remark', 'clearanceMethod', 'taxMethod', 'insurance', 'insuranceCurrency'],
      required: [...requiredProducts, ['unitWeight', '单件重量'], ['liquid', '液体'], ['powder', '粉末'], ['dangerous', '危险品']],
      header: (item, form) => ({
        B1: item.orderNo, B2: form.dpid, B3: form.identification, B4: form.service,
        B6: form.receiverName, B7: form.receiverCompany, B8: form.receiverAddress,
        B9: form.receiverCity, B10: form.receiverPostcode, B11: form.receiverCountry, B12: item.cartons,
        F1: item.battery, F2: item.magnet, F3: item.liquid, F4: item.powder,
        F5: item.dangerous, F6: form.customsMethod, F7: form.clearanceMethod, F8: form.taxMethod,
        F9: form.insurance, F10: form.insuranceCurrency, F11: form.remark, K1: form.storeId,
      }),
      detail: (item, _form, box) => [
        `${box}--${box}`, item.cartonGrossWeight, item.lengthCm, item.widthCm, item.heightCm,
        item.englishName, item.name, item.skuCode || item.sku, item.declaredUnitPrice, item.unitsPerCarton,
        item.material, item.hsCode, `${item.purposeZh} / ${item.purposeEn}`, item.brand,
        item.model, item.unitWeight, null, item.battery,
      ],
    }],
    ['铁盒子', {
      id: 'tiehezi', firstRow: 21, pictureColumn: 17, pictureWidth: 105,
      sheetNames: ['出货信息表', '服务类型', '墨西哥平台仓库地址', '备注'],
      requiredDefaults: [...sharedDefaults, 'receiverCompany', 'warehouseCode', 'receiverState', 'poNumber', 'currency'],
      optionalDefaults: ['remark', 'receiverPhone'],
      required: [...requiredProducts, ['materialEn', '英文材质']],
      header: (item, form) => ({
        B2: item.orderNo, B3: form.service, B4: form.customsMethod, B5: item.battery,
        B6: item.magnet, B7: form.remark, B9: form.warehouseCode, B18: form.currency, B19: item.cartons,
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

  function loadTemplate(carrier) {
    if (!templates.has(carrier.id)) {
      templates.set(carrier.id, readAsset(`./declaration-templates/${carrier.id}.xlsx`, 'arrayBuffer').catch((error) => {
        templates.delete(carrier.id);
        throw error;
      }));
    }
    return templates.get(carrier.id);
  }

  function loadServices() {
    services ??= readAsset('./declaration-templates/services.json', 'json').catch((error) => {
      services = null;
      throw error;
    });
    return services;
  }

  function worksheet(parts, name) {
    const workbook = parse(parts['xl/workbook.xml']);
    const sheets = Array.from(workbook.getElementsByTagNameNS(sheetNs, 'sheet'));
    const rels = parse(parts['xl/_rels/workbook.xml.rels']);
    const sheet = name ? sheets.find((sheet) => sheet.getAttribute('name') === name) : sheets[0];
    const relationship = Array.from(rels.documentElement.children).find((rel) =>
      rel.getAttribute('Id') === sheet?.getAttributeNS(officeRelNs, 'id'));
    const target = relationship?.getAttribute('Target');
    const path = target?.startsWith('/') ? target.slice(1) : `xl/${target}`;
    if (!/^xl\/worksheets\/sheet\d+\.xml$/.test(path) || !parts[path]) throw new Error('无法读取申报主表。');
    return { path, sheets };
  }

  function warehouseAddresses(template) {
    const parts = window.fflate.unzipSync(new Uint8Array(template));
    const { path } = worksheet(parts, '墨西哥平台仓库地址');
    const strings = parts['xl/sharedStrings.xml']
      ? Array.from(parse(parts['xl/sharedStrings.xml']).getElementsByTagNameNS(sheetNs, 'si'), (item) => item.textContent)
      : [];
    const rows = parse(parts[path]).getElementsByTagNameNS(sheetNs, 'row');
    return Array.from(rows).slice(1).map((row) => {
      const cells = new Map(Array.from(row.children, (cell) => {
        const value = cell.getElementsByTagNameNS(sheetNs, 'v')[0]?.textContent;
        const type = cell.getAttribute('t');
        return [cell.getAttribute('r').replace(/\d+$/, ''),
          type === 's' ? strings[Number(value)] : type === 'inlineStr' ? cell.textContent : value];
      }));
      return Object.fromEntries(warehouseFields.map((key, index) =>
        [key, cells.get(String.fromCharCode(65 + index)) || '']));
    }).filter((row) => row.warehouseCode && row.receiverName);
  }

  function checkTemplate(carrier, template) {
    const parts = window.fflate.unzipSync(new Uint8Array(template));
    const { path, sheets } = worksheet(parts);
    const names = sheets.map((sheet) => sheet.getAttribute('name'));
    const sheet = parse(parts[path]);
    const detailRow = sheet.getElementsByTagNameNS(sheetNs, 'row');
    if (names.length < carrier.sheetNames.length ||
        carrier.sheetNames.some((name, index) => name !== names[index]) ||
        !Array.from(detailRow).some((row) => Number(row.getAttribute('r')) === carrier.firstRow) ||
        sheet.getElementsByTagNameNS(sheetNs, 'drawing').length) {
      throw new Error('请选择当前货代的 ERP 原版模板（XLSX）。');
    }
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

  function writePictureParts(parts, sheetPath, document, carrier, rowHeights, picture) {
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
    parts['xl/drawings/erp-product-drawing.xml'] = xml(drawing);
    parts['xl/media/erp-declaration-product.png'] = picture.bytes;
    const rels = document.implementation.createDocument(packageRelNs, 'Relationships');
    append(rels, rels.documentElement, packageRelNs, 'Relationship', {
      Id: 'rId1', Type: `${officeRelNs}/image`, Target: '../media/erp-declaration-product.png',
    });
    parts['xl/drawings/_rels/erp-product-drawing.xml.rels'] = xml(rels);
    const worksheetRelPath = sheetPath.replace(/\/([^/]+)$/, '/_rels/$1.rels');
    const worksheetRels = parts[worksheetRelPath]
      ? parse(parts[worksheetRelPath])
      : document.implementation.createDocument(packageRelNs, 'Relationships');
    append(worksheetRels, worksheetRels.documentElement, packageRelNs, 'Relationship', {
      Id: 'rIdProductDrawing', Type: `${officeRelNs}/drawing`, Target: '../drawings/erp-product-drawing.xml',
    });
    parts[worksheetRelPath] = xml(worksheetRels);

    const types = parse(parts['[Content_Types].xml']);
    if (![...types.documentElement.children].some((child) => child.getAttribute('Extension') === 'png')) {
      append(types, types.documentElement, typesNs, 'Default', { Extension: 'png', ContentType: 'image/png' });
    }
    append(types, types.documentElement, typesNs, 'Override', {
      PartName: '/xl/drawings/erp-product-drawing.xml',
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
    const { path: sheetPath } = worksheet(parts);
    const document = parse(parts[sheetPath]);
    const rowList = document.getElementsByTagNameNS(sheetNs, 'sheetData')[0];
    const rows = new Map([...rowList.children].map((row) => [Number(row.getAttribute('r')), row]));
    for (const [address, value] of Object.entries(carrier.header(item, form))) {
      writeCell(document, rows.get(Number(address.slice(1))), address, value);
    }
    if (carrier.id === 'tiehezi') {
      for (const [index, key] of warehouseFields.slice(1).entries()) {
        const number = 10 + index;
        const address = `B${number}`;
        const row = rows.get(number);
        let cell = [...row.children].find((element) => element.getAttribute('r') === address);
        if (!cell) {
          writeCell(document, row, address, ' ');
          cell = [...row.children].find((element) => element.getAttribute('r') === address);
        }
        const original = cell.getElementsByTagNameNS(sheetNs, 'f')[0]?.textContent;
        const formula = original || (number === 17
          ? 'IFERROR(VLOOKUP(B9,墨西哥平台仓库地址!A:I,9,0),",")'
          : `IFERROR(VLOOKUP($B$9,墨西哥平台仓库地址!$A$1:$I$20,${index + 2},FALSE),"")`);
        cell.replaceChildren();
        cell.setAttribute('t', 'str');
        append(document, cell, sheetNs, 'f', {}).textContent = formula;
        append(document, cell, sheetNs, 'v', {}).textContent = form[key] || (number === 17 ? '0' : '');
      }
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
    writePictureParts(parts, sheetPath, document, carrier, rowHeights, picture);
    parts[sheetPath] = xml(document);
    return window.fflate.zipSync(parts, { level: 6 });
  }

  window.carrierDeclarations = {
    carriers, headerFields, addressFields, defaultWarehouse, warehouseAddresses,
    loadTemplate, loadServices, checkTemplate, buildWorkbook,
  };
})();
