// Remove the previous preview dataset when this browser opens the new preview.
(() => {
  const prefix = "new-project.preview.";
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(prefix) && !key.startsWith(prefix + "reset1.")) localStorage.removeItem(key);
  }
  for (const name of ["product-catalog", "logistics.customShipments.v2.images"]) {
    indexedDB.deleteDatabase(prefix + name);
  }
})();
