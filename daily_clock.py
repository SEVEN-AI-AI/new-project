"""Capture cross-border shop one's production pricing once per UTC day at 06:00."""
from datetime import datetime, timezone
from contextlib import closing
from pathlib import Path
import sqlite3

DATABASE = Path("/var/lib/erp-selection/live-clock.sqlite3")

def collect(rows=None):
    if rows is None and not DATABASE.exists():
        return []
    with closing(sqlite3.connect(DATABASE)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute("BEGIN IMMEDIATE")
        db.execute("CREATE TABLE IF NOT EXISTS plan(sku TEXT PRIMARY KEY, unit REAL NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS locks(day TEXT, sku TEXT, unit REAL, captured TEXT, PRIMARY KEY(day,sku))")
        now = datetime.now(timezone.utc)
        def capture():
            if now.hour >= 6:
                db.execute("INSERT OR IGNORE INTO locks SELECT ?,sku,unit,? FROM plan",
                           (now.date().isoformat(), now.isoformat()))
        capture()
        if rows is None:
            return []
        db.execute("DELETE FROM plan")
        db.executemany("INSERT INTO plan VALUES (?,?)", rows)
        capture()
        return [dict(row) for row in db.execute("SELECT * FROM locks ORDER BY day,sku")]

if __name__ == "__main__":
    collect()
