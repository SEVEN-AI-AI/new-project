const baseShipments = [];
const costRows = [];
const storageKey = "new-project.preview.reset1.logistics.customShipments.v2";
const editedBaseKey = "new-project.preview.reset1.logistics.editedBaseShipments.v1";
const deletedBaseKey = "new-project.preview.reset1.logistics.deletedBaseShipments.v1";
const productCatalogDatabaseName = "new-project.preview.reset1.product-catalog";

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
