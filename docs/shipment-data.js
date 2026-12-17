const baseShipments = [
  {
    "id": "base-1",
    "trackingNo": "TEST-FREIGHT-1",
    "provider": "测试货代 A",
    "platform": "美客多",
    "store": "测试店铺",
    "channel": "测试线路",
    "shipmentStatus": "在途",
    "pieces": 2,
    "quantity": 24,
    "remark": "示例货件，仅供验收。"
  },
  {
    "id": "base-2",
    "trackingNo": "TEST-FREIGHT-2",
    "provider": "测试货代 B",
    "platform": "沃尔玛",
    "store": "测试店铺",
    "channel": "测试线路",
    "shipmentStatus": "在途",
    "pieces": 2,
    "quantity": 24,
    "remark": "示例货件，仅供验收。"
  },
  {
    "id": "demo-cost-1",
    "trackingNo": "TEST-COST-1",
    "provider": "测试货代 A",
    "platform": "美客多",
    "store": "测试店铺",
    "orderDate": "2026-12-08",
    "customerOrderNo": "DEMO-20261210001",
    "channel": "测试线路",
    "shipmentStatus": "在途",
    "pieces": 2,
    "quantity": 60,
    "volume": 0.12,
    "fee": 480,
    "billedVolume": 0.12,
    "quotedCbmRate": 3200,
    "declarationItems": [
      {
        "sku": "TEST-A",
        "name": "示例产品",
        "cartons": 2,
        "unitsPerCarton": 24,
        "quantity": 48,
        "orderNo": "DEMO-20261210001",
        "lengthCm": 50,
        "widthCm": 40,
        "heightCm": 30
      },
      {
        "sku": "TEST-B",
        "name": "示例产品 B",
        "cartons": 1,
        "unitsPerCarton": 12,
        "quantity": 12,
        "orderNo": "DEMO-20261210004",
        "lengthCm": 30,
        "widthCm": 25,
        "heightCm": 20
      }
    ]
  },
  {
    "id": "demo-cost-2",
    "trackingNo": "TEST-COST-2",
    "provider": "测试货代 A",
    "platform": "美客多",
    "store": "测试店铺",
    "orderDate": "2026-12-09",
    "customerOrderNo": "DEMO-20261210002",
    "channel": "测试线路",
    "shipmentStatus": "在途",
    "pieces": 3,
    "quantity": 72,
    "volume": 0.18,
    "fee": 720,
    "billedVolume": 0.21,
    "quotedCbmRate": 3200,
    "declarationItems": [
      {
        "sku": "TEST-A",
        "name": "示例产品",
        "cartons": 3,
        "unitsPerCarton": 24,
        "quantity": 72,
        "orderNo": "DEMO-20261210002",
        "lengthCm": 50,
        "widthCm": 40,
        "heightCm": 30
      }
    ]
  },
  {
    "id": "demo-cost-3",
    "trackingNo": "TEST-COST-3",
    "provider": "测试货代 A",
    "platform": "美客多",
    "store": "测试分店",
    "orderDate": "2026-12-10",
    "customerOrderNo": "DEMO-20261210003",
    "channel": "测试线路",
    "shipmentStatus": "在途",
    "pieces": 1,
    "quantity": 24,
    "volume": 0.06,
    "fee": 192,
    "billedVolume": 0.06,
    "quotedCbmRate": 3200,
    "declarationItems": [
      {
        "sku": "TEST-B",
        "name": "示例产品",
        "cartons": 1,
        "unitsPerCarton": 24,
        "quantity": 24,
        "orderNo": "DEMO-20261210003",
        "lengthCm": 50,
        "widthCm": 40,
        "heightCm": 30
      }
    ]
  }
];
const costRows = [];
const storageKey = "new-project.preview.logistics.customShipments.v2";
const editedBaseKey = "new-project.preview.logistics.editedBaseShipments.v1";
const deletedBaseKey = "new-project.preview.logistics.deletedBaseShipments.v1";
const productCatalogDatabaseName = "new-project.preview.product-catalog";

function readShipmentList(key) {
  return JSON.parse(localStorage.getItem(key) || "[]");
}

function mergeShipmentRecords(custom, edited, deleted) {
  const deletedIds = new Set(deleted);
  const baseIds = new Set(baseShipments.map(row => row.id));
  const editedById = new Map([...custom.filter(row => baseIds.has(row.id)), ...edited].map((row) => [row.id, row]));
  const originals = baseShipments.filter((row) => !deletedIds.has(row.id))
    .map((row) => editedById.get(row.id) || row);
  return [...originals, ...custom.filter(row => !baseIds.has(row.id))];
}

function writeShipmentRecord(record) {
  const key = baseShipments.some(row => row.id === record.id) ? editedBaseKey : storageKey;
  const latest = readShipmentList(key);
  const index = latest.findIndex((row) => row.id === record.id);
  if (index < 0) latest.unshift(record);
  else latest[index] = record;
  localStorage.setItem(key, JSON.stringify(latest));
  return latest;
}

function shipmentImageStore(shipmentId, images) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(`${storageKey}.images`, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("images");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction("images", images === undefined ? "readonly" : "readwrite");
      const store = transaction.objectStore("images");
      const operation = images === undefined ? store.get(shipmentId)
        : images === null ? store.delete(shipmentId) : store.put(images, shipmentId);
      transaction.oncomplete = () => { db.close(); resolve(operation.result); };
      transaction.onabort = () => { db.close(); reject(transaction.error); };
    };
  });
}

function readCatalogImages(skus) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(productCatalogDatabaseName);
    request.onupgradeneeded = () => request.transaction.abort();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("products")) { db.close(); resolve({}); return; }
      const transaction = db.transaction("products");
      const store = transaction.objectStore("products");
      const images = Object.create(null);
      for (const sku of skus) {
        const product = store.get(sku);
        product.onsuccess = () => { images[sku] = product.result?.image; };
      }
      transaction.oncomplete = () => { db.close(); resolve(images); };
      transaction.onabort = () => { db.close(); reject(transaction.error); };
    };
  });
}
