-- PACK-68 (07.14 / 30.10, D-817): Programme Gates record G5-G8 as well as G1-G4. SQLite cannot change a CHECK, so hr_gates is rebuilt with the
-- same columns, rows, ids and index; its criteria (hr_gate_criteria.gate_id) are set aside in a temporary table while the table is rebuilt and put back with
-- the same ids, so no criterion ever points at a missing gate (a deferred check would count the drop and fail at commit). The criteria of G5-G8 come from the gate catalogue in code when a company opens the gates with
-- ff.hr.pack68 on (src/server/modules/hr/gate-catalogue.json, derived from the roadmap's gates of docs/erp/PROGRESS.csv).
CREATE TEMP TABLE hr_gate_criteria_p68 AS SELECT * FROM hr_gate_criteria;
DELETE FROM hr_gate_criteria;
CREATE TABLE hr_gates_p68 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES org_companies (id),
  code TEXT NOT NULL CHECK (code IN ('G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8')),
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'SUBMITTED', 'PASSED', 'RETURNED')),
  catalogue_version TEXT NOT NULL,
  workflow_instance_id INTEGER,
  submitted_by TEXT,
  submitted_at TEXT,
  passed_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by TEXT,
  updated_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  deleted_at TEXT,
  deleted_by TEXT,
  source_type TEXT,
  source_id TEXT,
  remarks TEXT
);
INSERT INTO hr_gates_p68 SELECT * FROM hr_gates;
DROP TABLE hr_gates;
ALTER TABLE hr_gates_p68 RENAME TO hr_gates;
CREATE UNIQUE INDEX IF NOT EXISTS ux_hr_gates_company_code ON hr_gates (company_id, code);
INSERT INTO hr_gate_criteria SELECT * FROM hr_gate_criteria_p68;
DROP TABLE hr_gate_criteria_p68;

-- PACK-68: the UAT scripts in Telugu (and any other language) beside the English text of uat_scripts, one row a script and language.
CREATE TABLE IF NOT EXISTS uat_script_texts (
  script_id INTEGER NOT NULL REFERENCES uat_scripts (id) ON DELETE CASCADE,
  lang TEXT NOT NULL CHECK (lang IN ('hi', 'te')),
  title TEXT NOT NULL,
  steps_json TEXT NOT NULL,
  expected TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (script_id, lang)
);
