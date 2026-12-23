// Retire only the previous production namespace. Never remove current V1.0 data.
(() => {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('erp.clean1.') || key.startsWith('erp-clean1-')) localStorage.removeItem(key);
  }
  for (const name of ['erp-clean1-product-catalog','erp.clean1.logistics.customShipments.v2.images']) {
    indexedDB.deleteDatabase(name);
  }
})();
