"""Publish ECB reference rates only. No business records or credentials."""
from datetime import date
from decimal import Decimal
from pathlib import Path
import json
import urllib.request
import xml.etree.ElementTree as ET

url = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml'
dest = Path('/var/lib/erp-fx/rates.json')
with urllib.request.urlopen(url, timeout=25) as response:
    tree = ET.fromstring(response.read(2000000))
history = json.loads(dest.read_text()) if dest.exists() else {}
latest = max(history, default='')
fresh = {}
for node in tree.iter():
    if 'time' not in node.attrib:
        continue
    day = date.fromisoformat(node.attrib['time']).isoformat()
    prices = {x.get('currency'): Decimal(x.get('rate')) for x in node}
    if not all(prices.get(k, 0) > 0 for k in ('CNY', 'MXN', 'USD')):
        continue
    fresh[day] = dict(cny=float(prices['MXN']/prices['CNY']), usd=float(prices['USD']/prices['MXN']))
if not fresh or max(fresh) < latest:
    raise ValueError('Incomplete ECB response')
history.update(fresh)
tmp = dest.with_suffix('.tmp')
tmp.write_text(json.dumps(history, sort_keys=True, allow_nan=False))
tmp.chmod(0o644)
tmp.replace(dest)
print(max(history), history[max(history)])
