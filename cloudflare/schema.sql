-- settings and the loaded schedule sheet, stored as JSON under a key
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
-- contact sheets (metadata; the cleaned CSV is in R2 under r2_key)
CREATE TABLE IF NOT EXISTS sheets (id TEXT PRIMARY KEY, name TEXT NOT NULL, uploaded TEXT NOT NULL, data TEXT NOT NULL);
-- scheduling runs; data = full job JSON with its items
CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, created TEXT NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS sheets_name ON sheets (name);
-- cleaned contact CSVs (deleted after a successful import, to keep the free D1 small)
CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, csv TEXT NOT NULL);
