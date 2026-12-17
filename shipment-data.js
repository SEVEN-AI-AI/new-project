const baseShipments = [
  { id: "base-1", orderDate: "2026-01-22", platform: "美客多", store: "跨境1店", provider: "墨航", trackingNo: "MH26030216802", warehouseDate: "2026-01-22", departureDate: "2026-01-30", portArrivalDate: "2026-02-15", truckDate: "", overseasArrivalDate: "", promisedDays: 40, platformShipmentNo: "62495798", channel: "美转墨经济线 II类", pieces: 78, quantity: null, volume: 5.45, weight: 5.45, fee: null, remark: "" },
  { id: "base-2", orderDate: "2026-01-30", platform: "沃尔玛", store: "沃尔玛1店", provider: "纽酷国际", trackingNo: "20260130001", warehouseDate: "2026-01-31", departureDate: "", portArrivalDate: "2026-02-22", truckDate: "", overseasArrivalDate: "", promisedDays: 28, platformShipmentNo: "", channel: "全美25日达海派", pieces: 42, quantity: 504, volume: null, weight: null, fee: null, remark: "" },
  { id: "base-3", orderDate: "2026-01-22", platform: "美客多", store: "本土2店", provider: "铁盒子", trackingNo: "THZ26012169554", warehouseDate: "2026-01-22", departureDate: "2026-01-30", portArrivalDate: "2026-02-27", truckDate: "2026-02-28", overseasArrivalDate: "2026-03-09", promisedDays: 40, platformShipmentNo: "/", channel: "美转墨-普线S2", pieces: 84, volume: 5.45, weight: 1358.06, fee: 17985, remark: "" },
  { id: "base-4", orderDate: "2026-01-21", platform: "美客多", store: "本土2店", provider: "墨航", trackingNo: "MH26012067270", warehouseDate: "2026-01-21", departureDate: "2026-02-06", portArrivalDate: "2026-02-23", truckDate: "2026-03-09", overseasArrivalDate: "", promisedDays: 45, platformShipmentNo: "/", channel: "美转墨经济线 II类", pieces: 87, volume: 5.53, weight: 1462.99, fee: null, remark: "更换船司，晚一周开船，海运时效16-18天，整体时效不变" },
  { id: "base-5", orderDate: "2025-12-24", platform: "沃尔玛", store: "沃尔玛1店", provider: "皓鹏", trackingNo: "4447418WFA", warehouseDate: "2025-12-24", departureDate: "2026-01-01", portArrivalDate: "2026-01-15", truckDate: "2026-01-17", overseasArrivalDate: "2026-01-23", promisedDays: 27, platformShipmentNo: "/", channel: "合德海派限时达", pieces: 38, volume: 3.324, weight: 449.21, fee: 7270.5, remark: "" },
  { id: "base-6", orderDate: "2025-12-05", platform: "美客多", store: "/", provider: "铁盒子", trackingNo: "20251205001", warehouseDate: "2025-12-05", departureDate: "2025-12-11", portArrivalDate: "2025-12-27", truckDate: "2026-01-07", overseasArrivalDate: "2026-02-10", promisedDays: 40, platformShipmentNo: "/", channel: "美转墨-普线S2", pieces: 40, volume: 2.289, weight: 702.6, fee: 7488, remark: "圣诞节放假，时效延误7天\n转关后尾程派送预计15天到仓" },
  { id: "base-7", orderDate: "2025-11-25", platform: "美客多", store: "/", provider: "铁盒子", trackingNo: "55794052", warehouseDate: "2025-11-25", departureDate: "2025-12-06", portArrivalDate: "2025-12-26", truckDate: "2025-12-29", overseasArrivalDate: "2026-01-26", promisedDays: 40, platformShipmentNo: "/", channel: "美转墨-普线S2", pieces: 11, volume: 0.8, weight: 172.43, fee: 2680, remark: "圣诞节放假，时效延误7天\n转关后尾程派送预计15天到仓\n到仓时间预计2026/1/22已延误" },
  { id: "base-8", orderDate: "2025-10-16", platform: "沃尔玛", store: "沃尔玛1店", provider: "皓鹏", trackingNo: "2563903WFA", warehouseDate: "2025-10-16", departureDate: "2025-10-22", portArrivalDate: "2025-11-06", truckDate: "2025-11-12", overseasArrivalDate: "2025-11-18", promisedDays: 25, platformShipmentNo: "/", channel: "以星海派限时达", pieces: 9, volume: 1.135, weight: 161.88, fee: 2703, remark: "" },
  { id: "base-9", orderDate: "2025-10-15", platform: "美客多", store: "/", provider: "铁盒子", trackingNo: "53093833", warehouseDate: "2025-10-15", departureDate: "2025-10-24", portArrivalDate: "2025-11-04", truckDate: "2025-11-05", overseasArrivalDate: "2025-11-11", promisedDays: 18, platformShipmentNo: "/", channel: "美转墨-限时达S2", pieces: 10, volume: 0.66, weight: 154.69, fee: null, remark: "" },
  { id: "base-10", orderDate: "2025-10-03", platform: "沃尔玛", store: "/", provider: "皓鹏", trackingNo: "2248754WFA", warehouseDate: "2025-10-03", departureDate: "2025-10-08", portArrivalDate: "2025-10-21", truckDate: "2025-10-24", overseasArrivalDate: "2025-10-30", promisedDays: 31, platformShipmentNo: "/", channel: "COSCO海派经济线", pieces: 10, volume: 1.14, weight: 119.53, fee: 2392, remark: "" },
  { id: "base-11", orderDate: "2025-09-30", platform: "沃尔玛", store: "/", provider: "皓鹏", trackingNo: "2177626WFA", warehouseDate: "2025-09-30", departureDate: "2025-10-05", portArrivalDate: "2025-10-06", truckDate: "2025-10-09", overseasArrivalDate: "2025-10-11", promisedDays: null, platformShipmentNo: "/", channel: "美国空运带电/敏感-UPS派", pieces: 5, volume: 0.621, weight: 66.4, fee: 4720, remark: "" },
  { id: "base-12", orderDate: "2025-09-21", platform: "美客多", store: "/", provider: "墨航", trackingNo: "51783544", warehouseDate: "2025-09-21", departureDate: "2025-09-30", portArrivalDate: "2025-10-13", truckDate: "2025-10-23", overseasArrivalDate: "2025-11-14", promisedDays: 45, platformShipmentNo: "/", channel: "海派-美转墨", pieces: 42, volume: 2.2, weight: 570.7, fee: null, remark: "9月受台风影响，大船晚靠盐田\n11月墨西哥示威游行" },
  { id: "base-13", orderDate: "2025-09-12", platform: "美客多", store: "/", provider: "墨航", trackingNo: "51207489", warehouseDate: "2025-09-12", departureDate: "2025-09-26", portArrivalDate: "2025-10-14", truckDate: "2025-10-20", overseasArrivalDate: "2025-12-02", promisedDays: 45, platformShipmentNo: "/", channel: "海派-美转墨", pieces: 20, volume: 1.006, weight: 23, fee: null, remark: "9月受台风影响，大船晚靠盐田\n11月墨西哥示威游行" }
];

const costRows = [
  { platform: "沃尔玛", provider: "纽酷国际", channel: "全美25日达海派", no: "20260130001", boxes: 42, chargeWeight: 920, qty: 504, totalCost: 9146, avgCost: 18.1468253968254, usd: 2.59240362811791, status: "在途" },
  { platform: "沃尔玛", provider: "皓鹏", channel: "合德海派限时达", no: "HPT11718880", boxes: 38, chargeWeight: 555, qty: 304, totalCost: 7270.5, avgCost: 23.9161184210526, usd: 3.41658834586466, status: "完成" },
  { platform: "沃尔玛", provider: "皓鹏", channel: "以星海派限时达", no: "HPT11609979", boxes: 9, chargeWeight: 190, qty: 125, totalCost: 2703, avgCost: 21.624, usd: 3.08914285714286, status: "完成" },
  { platform: "沃尔玛", provider: "皓鹏", channel: "COSCO海派经济线", no: "HPT11594356", boxes: 10, chargeWeight: 191, qty: 90, totalCost: 2392, avgCost: 26.5777777777778, usd: 3.7968253968254, status: "完成" },
  { platform: "沃尔玛", provider: "皓鹏", channel: "美国空运带电/敏感-UPS派", no: "2177626WFA", boxes: 5, chargeWeight: 100, qty: 70, totalCost: 4720, avgCost: 67.4285714285714, usd: 9.63265306122449, status: "完成" },
  { platform: "美客多", provider: "邑通达", channel: "墨西哥-空运", no: "K2025090902", boxes: 22, chargeWeight: 22, qty: 70, totalCost: 2306, avgCost: 32.9428571428571, usd: 4.70612244897959, status: "完成" },
  { platform: "美客多", provider: "墨航", channel: "墨西哥-空运", no: "51207489", boxes: 23, chargeWeight: 23, qty: 77, totalCost: 2415.9, avgCost: 31.3753246753247, usd: 4.4821892393321, status: "完成" },
  { platform: "美客多", provider: "墨航", channel: "普线", no: "MH25091365466", boxes: 20, chargeWeight: 1.06, qty: 150, totalCost: 3606, avgCost: 24.04, usd: 3.43428571428571, status: "完成" },
  { platform: "美客多", provider: "墨航", channel: "普线", no: "MH25092281016", boxes: 42, chargeWeight: 2.26, qty: 244, totalCost: 7708, avgCost: 31.5901639344262, usd: 4.51288056206089, status: "完成" },
  { platform: "美客多", provider: "墨航", channel: "普线", no: "MH26012067270", boxes: 87, chargeWeight: 5.53, qty: 1030, totalCost: 18802, avgCost: 18.2543689320388, usd: 2.60776699029126, status: "在途" },
  { platform: "美客多", provider: "铁盒子", channel: "普线", no: "THZ26012169554", boxes: 84, chargeWeight: 5.45, qty: 638, totalCost: 17985, avgCost: 28.1896551724138, usd: 4.02709359605911, status: "在途" },
  { platform: "美客多", provider: "铁盒子", channel: "普线", no: "THZ25112598159", boxes: 11, chargeWeight: 0.8, qty: 816, totalCost: 2640, avgCost: 3.23529411764706, usd: 0.46218487394958, status: "在途" },
  { platform: "美客多", provider: "铁盒子", channel: "普线", no: "THZ25120553209", boxes: 40, chargeWeight: 2.34, qty: 532, totalCost: 7722, avgCost: 14.515037593985, usd: 2.07357679914071, status: "在途" },
  { platform: "美客多", provider: "铁盒子", channel: "限时达", no: "THZ25101529287", boxes: 10, chargeWeight: 0.66, qty: 520, totalCost: 3300, avgCost: 6.34615384615385, usd: 0.906593406593407, status: "完成" }
];

const storageKey = "logistics.customShipments.v2";
const editedBaseKey = "logistics.editedBaseShipments.v1";
const deletedBaseKey = "logistics.deletedBaseShipments.v1";
const productCatalogDatabaseName = "erp-product-catalog";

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
