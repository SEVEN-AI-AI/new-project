"""Private product selection databases, separate from ERP static assets."""
from daily_clock import collect
import hashlib
import hmac
import json
import math
import re
import sqlite3
import time
from contextlib import closing
from pathlib import Path
from flask import Blueprint, request, jsonify, abort

selection = Blueprint("selection", __name__)
ROOT = Path("/var/lib/erp-selection")
LIVE = "https://123.57.145.157"
TEST = "http://127.0.0.1:4877"
FIELDS = set("price peer qty buy first refund commission tax shop last other storage ads vat goal l w z kg pack rate cny usd".split())


@selection.after_request
def headers(response):
    response.headers["Cache-Control"] = "no-store"
    if request.headers.get("Origin") == TEST:
        response.headers.update({
            "Access-Control-Allow-Origin": TEST,
            "Access-Control-Allow-Methods": "POST, OPTIONS",
            "Access-Control-Allow-Headers": "Authorization, Content-Type",
            "Vary": "Origin"
        })
    return response


def validate(row):
    v, photo = row.get("v"), row.get("photo", "")
    if not isinstance(v, dict) or not (FIELDS | {"name"} <= set(v) <= FIELDS | {"name", "monthly", "adPct"}):
        abort(400)
    if not isinstance(v["name"], str) or not 0 < len(v["name"].strip()) <= 120:
        abort(400)
    for k in set(v) - {"name"}:
        x = v[k]
        if x is None and k not in ("price", "cny", "usd", "buy"):
            continue
        if type(x) not in (int, float) or not 0 <= x <= 1e12 or not math.isfinite(x):
            abort(400)
        if k in ("price", "usd", "cny", "qty", "pack") and x == 0:
            abort(400)
    if not isinstance(photo, str) or not isinstance(row.get("id"), str):
        abort(400)
    if photo and not re.fullmatch(r"data:image/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+=*,?", photo):
        abort(400)
    return json.dumps(dict(v=v, photo=photo), allow_nan=False)


@selection.route("/api/v1/selection", methods=["POST", "OPTIONS"])
def pool():
    origin = request.headers.get("Origin")
    if request.remote_addr != "127.0.0.1" or origin not in (LIVE, TEST):
        abort(403)
    if request.method == "OPTIONS":
        return "", 204
    env = "live" if origin == LIVE else "test"
    digest = (ROOT / (env + ".sha256")).read_text().strip()
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer ") or not hmac.compare_digest(hashlib.sha256(auth[7:].encode()).hexdigest(), digest):
        abort(401)
    if not request.content_length or request.content_length > 4 * 1024 * 1024:
        abort(413)
    data = request.get_json()
    if not isinstance(data, dict):
        abort(400)
    op, row = data.get("op"), data.get("row")
    if op == "clock":
        rows = data.get("rows")
        if env != "live":
            abort(403)
        if not isinstance(rows, list) or len(rows) > 10000:
            abort(400)
        for pair in rows:
            if (not isinstance(pair, list) or len(pair) != 2 or not isinstance(pair[0], str)
                    or not 0 < len(pair[0]) <= 256 or type(pair[1]) not in (int, float)
                    or not -1e14 <= pair[1] <= 1e14):
                abort(400)
        if len(set(pair[0] for pair in rows)) != len(rows):
            abort(400)
        return jsonify(collect(rows))
    with closing(sqlite3.connect(ROOT / (env + ".sqlite3"))) as db, db:
        db.execute("CREATE TABLE IF NOT EXISTS pool(id TEXT PRIMARY KEY, rev INTEGER NOT NULL, updated INTEGER NOT NULL, payload TEXT NOT NULL)")
        if op == "getAll":
            return jsonify([dict(json.loads(body), id=i, rev=r, time=t) for i, r, t, body in
                            db.execute("SELECT id,rev,updated,payload FROM pool ORDER BY updated DESC")])
        if not isinstance(row, dict) or not re.fullmatch("[0-9a-f-]{36}", str(row.get("id"))):
            abort(400)
        i, rev = row["id"], row.get("rev", 0)
        if type(rev) is not int or not 0 <= rev < 2**53:
            abort(400)
        now = time.time_ns() // 1000000
        if op == "delete":
            cur = db.execute("DELETE FROM pool WHERE id=? AND rev=?", (i, rev))
        elif op == "put":
            body = validate(row)
            if rev:
                cur = db.execute("UPDATE pool SET payload=?,updated=?,rev=rev+1 WHERE id=? AND rev=?", (body, now, i, rev))
            else:
                cur = db.execute("INSERT OR IGNORE INTO pool VALUES (?,1,?,?)", (i, now, body))
        else:
            abort(400)
        if cur.rowcount != 1:
            abort(409)
        return jsonify(ok=True, rev=rev + 1)
