-- PACK-68 down: the Telugu texts go; hr_gates is rebuilt for G1-G4 only, and the gates G5-G8 of every company are removed with their criteria.
DROP TABLE IF EXISTS uat_script_texts;
DELETE FROM hr_gate_criteria WHERE gate_id IN (SELECT id FROM hr_gates WHERE code NOT IN ('G1', 'G2', 'G3', 'G4'));
DELETE FROM hr_gates WHERE code NOT IN ('G1', 'G2', 'G3', 'G4');
CREATE TEMP TABLE hr_gate_criteria_p68 AS SELECT * FROM hr_gate_criteria;
DELETE FROM hr_gate_criteria;
CREATE TABLE hr_gates_p68 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES org_companies (id),
  code TEXT NOT NULL CHECK (code IN ('G1', 'G2', 'G3', 'G4')),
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
