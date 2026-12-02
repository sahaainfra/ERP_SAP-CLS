# Offline forms: conflict rules (PACK-66, ADR-820)

**The engine.** The offline engine (part 04.15, `src/server/modules/eng/offline.js`) replays each command made on a phone with its client-made id:
- **Replays:** the same id twice is one record.
- **Old commands:** a command older than the configured age waits for a supervisor.
- **Conflicts:** what happens when a command meets a record the server changed meanwhile is the form's conflict rule. The rule is declared in `CONFLICT_RULES`. The engine refuses at start-up a form without one, and the phone sees the rule in the forms list (`conflictRule`).

| Rule | Meaning |
|---|---|
| **APPEND_ONLY** | The command only creates. The record is never edited from a phone, so there is nothing to merge. A replay is the record already there: the server wins. |
| **FIELD_MERGE** | An edit carries the version it was based on. Fields that only one side changed are merged. Fields both changed are a field-level conflict the person resolves on **Sync conflicts**: keep mine, keep the server's, or choose field by field. A record no longer editable (submitted, approved) refuses the edit: the server wins. |
| **SERVER_WINS** | Once the record reached the server, an edit made offline is refused. The person edits it on its page. |

| Form | Module | Rule | Details |
|---|---|---|---|
| `attendance_punch` | 07.05 | APPEND_ONLY | A punch is reviewed, never edited. The same person, kind and minutes is one punch (BR-02). The server decides fence, deployment and time (BR-01). |
| `crew_punch` (PACK-66) | 07.05 | APPEND_ONLY | Each member's punch is keyed by the command id, so it is never recorded twice. The server checks the crew, its supervisor and its members on the day. The group photo follows as an attachment, and the punches are FLAGGED `SELFIE_PENDING` until it arrives. |
| `grn_count` (PACK-66) | 16.03 | FIELD_MERGE | A count becomes a DRAFT receipt with every rule of 16.03 (order balance, tolerance). A second count of the same gate entry is refused (server wins). An edit of the draft merges the challan and the lines field by field. Once the receipt is submitted, the edit is refused. |
| `dpr` | 14.02 | FIELD_MERGE | The report of a site and day is one record; an edit merges by section. |
| `inspection_checklist` | 18.01 | FIELD_MERGE | Results merge item by item; a closed inspection refuses the edit. |
| `bill_mb_entry` | 22.01 | FIELD_MERGE | A measurement edit carries its version (409 if stale); a certified entry refuses it. |
| `imprest_voucher` | 23.06 | SERVER_WINS | A voucher is changed on its page once it reached the server. |
| `sample_doc` | 04.01 | FIELD_MERGE | The reference form of the engine. |

Planned forms (`material_request`, `hse_observation`, `log_book_entry`) declare their rule when their parts register them.
