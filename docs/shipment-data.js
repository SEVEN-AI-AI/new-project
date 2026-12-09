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
  }
];
const costRows = [];
const storageKey = "new-project.preview.logistics.customShipments.v2";
const editedBaseKey = "new-project.preview.logistics.editedBaseShipments.v1";
const deletedBaseKey = "new-project.preview.logistics.deletedBaseShipments.v1";

function readShipmentList(key) {
  return JSON.parse(localStorage.getItem(key) || "[]");
}

function mergeShipmentRecords(custom, edited, deleted) {
  const deletedIds = new Set(deleted);
  const editedById = new Map(edited.map((row) => [row.id, row]));
  const originals = baseShipments.filter((row) => !deletedIds.has(row.id))
    .map((row) => editedById.get(row.id) || row);
  return [...originals, ...custom];
}

function writeShipmentRecord(record) {
  const key = record.id.startsWith("base-") ? editedBaseKey : storageKey;
  const latest = readShipmentList(key);
  const index = latest.findIndex((row) => row.id === record.id);
  if (index < 0) latest.unshift(record);
  else latest[index] = record;
  localStorage.setItem(key, JSON.stringify(latest));
  return latest;
}
