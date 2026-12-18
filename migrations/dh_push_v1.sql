CREATE TABLE IF NOT EXISTS dh_push_device_v1 (
 slot INTEGER PRIMARY KEY CHECK(slot=1), signing TEXT NOT NULL, device TEXT, digest TEXT,
 tested INTEGER, enabled INTEGER, last_test INTEGER
);
CREATE TABLE IF NOT EXISTS dh_push_log_v1 (
 request_id TEXT PRIMARY KEY, stamp INTEGER NOT NULL DEFAULT(unixepoch()), state TEXT NOT NULL DEFAULT 'reserved'
);
