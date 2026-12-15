(function () {
  'use strict';

  const decoder = new TextDecoder();
  const parser = new DOMParser();
  const elements = (node, name) => Array.from(node?.getElementsByTagNameNS('*', name) || []);
  const child = (node, name) => [...(node?.children || [])].find(element => element.localName === name);
  const attr = (node, name) => node?.getAttribute(name);
  const linkedId = (node, name = 'id') => [...(node?.attributes || [])]
    .find(attribute => attribute.localName === name && attribute.namespaceURI?.endsWith('/relationships'))?.value;

  function findProductImages(workbook, sheetName, imageColumn, dataRows) {
    let size = 0;
    const files = window.fflate.unzipSync(new Uint8Array(workbook), {
      filter({ name, originalSize }) {
        if (!/^xl\/.+\.(xml|rels|png|jpe?g|webp|gif|bmp)$/i.test(name)) return false;
        size += originalSize;
        if (size > 96 * 1024 * 1024) throw new Error('Excel 解压后太大，请将产品表分成几批导入。');
        return true;
      },
    });
    const part = path => files[path] && parser.parseFromString(decoder.decode(files[path]), 'application/xml');
    const pathNamed = pattern => Object.keys(files).find(path => pattern.test(path));
    function relations(path) {
      if (!path) return new Map();
      const rels = part(path.replace(/([^/]+)$/, '_rels/$1.rels'));
      return new Map(elements(rels, 'Relationship').filter(rel => attr(rel, 'TargetMode') !== 'External')
        .map(rel => {
          const target = new URL(attr(rel, 'Target'), `https://xlsx.invalid/${path}`);
          return [attr(rel, 'Id'), target.origin === 'https://xlsx.invalid' ? decodeURIComponent(target.pathname.slice(1)) : ''];
        }));
    }

    const sheet = elements(part('xl/workbook.xml'), 'sheet').find(node => attr(node, 'name') === sheetName);
    const sheetPath = relations('xl/workbook.xml').get(linkedId(sheet));
    const sheetXml = part(sheetPath);
    const sheetLinks = relations(sheetPath);
    const images = new Map();
    function add(row, column, path) {
      if (!dataRows.has(row) || !path) return;
      const image = files[path];
      if (!image || !/\.(png|jpe?g|webp|gif|bmp)$/i.test(path)) throw new Error(`第 ${row} 行的图片格式无法导入，请使用 PNG 或 JPG。`);
      if (!images.has(row) || (column === imageColumn && images.get(row).column !== imageColumn)) {
        images.set(row, { column, image });
      }
    }

    for (const drawing of elements(sheetXml, 'drawing')) {
      const path = sheetLinks.get(linkedId(drawing));
      const links = relations(path);
      for (const anchor of part(path)?.documentElement.children || []) {
        const from = child(anchor, 'from');
        const picture = child(anchor, 'pic');
        if (!from || !picture) continue;
        const row = Number(child(from, 'row')?.textContent) + 1;
        const column = Number(child(from, 'col')?.textContent);
        add(row, column, links.get(linkedId(elements(picture, 'blip')[0], 'embed')));
      }
    }

    const cellImagesPath = pathNamed(/^xl\/cellimages\.xml$/i);
    const wpsLinks = relations(cellImagesPath);
    const wpsImages = new Map(elements(part(cellImagesPath), 'pic').map(picture => [
      attr(elements(picture, 'cNvPr')[0], 'name'),
      wpsLinks.get(linkedId(elements(picture, 'blip')[0], 'embed')),
    ]));
    const metadata = part('xl/metadata.xml');
    const valueBlocks = elements(elements(metadata, 'valueMetadata')[0], 'bk');
    const richBlocks = elements(elements(metadata, 'futureMetadata').find(node => attr(node, 'name') === 'XLRICHVALUE'), 'bk');
    const richValues = elements(part(pathNamed(/^xl\/richData\/(?:rd)?richvalue\.xml$/i)), 'rv');
    const structures = elements(part(pathNamed(/^xl\/richData\/(?:rd)?richvaluestructure\.xml$/i)), 's');
    const richLinksPath = pathNamed(/^xl\/richData\/richvaluerel\.xml$/i);
    const richLinks = relations(richLinksPath);
    const slots = elements(part(richLinksPath), 'rel');
    for (const cell of elements(sheetXml, 'c')) {
      const address = attr(cell, 'r')?.match(/^([A-Z]+)(\d+)$/);
      if (!address || !dataRows.has(Number(address[2]))) continue;
      const formula = child(cell, 'f')?.textContent.match(/\bDISPIMG\s*\(\s*"([^"]+)"/i);
      let image = formula && wpsImages.get(formula[1]);
      if (cell.hasAttribute('vm') && !image) {
        const record = child(valueBlocks[Number(attr(cell, 'vm')) - 1], 'rc');
        const block = record && richBlocks[Number(attr(record, 'v'))];
        const binding = elements(block, 'rvb')[0];
        const value = binding && richValues[Number(attr(binding, 'i'))];
        const structure = value && structures[Number(attr(value, 's'))];
        const position = elements(structure, 'k').findIndex(key => attr(key, 'n') === '_rvRel:LocalImageIdentifier');
        const slot = elements(value, 'v')[position]?.textContent;
        if (slot != null) image = richLinks.get(linkedId(slots[Number(slot)]));
      }
      const column = [...address[1]].reduce((number, letter) => number * 26 + letter.charCodeAt(0) - 64, 0) - 1;
      add(Number(address[2]), column, image);
    }
    return images;
  }

  window.findProductImages = findProductImages;
})();
