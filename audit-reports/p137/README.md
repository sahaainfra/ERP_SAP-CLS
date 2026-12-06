# P137 My Policies

The registered route is `/collab/my-policies`. It declares no permission: the server reads only the signed-in person's acknowledgements. The flag is `ff.msg.p0505`. The floorplan is Report.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p137-before-1280.png) | [After](p137-after-1280.png) |
| Tablet 768 × 1024 | [Before](p137-before-768.png) | [After](p137-after-768.png) |
| Phone 360 × 740 | [Before](p137-before-360.png) | [After](p137-after-360.png) |

The baseline is `1edf5ba2`. The after captures show an employee with two policies to acknowledge and one acknowledged.

## Hooks and services traced

- `GET /pol/my` → `{ rows, history, counts { toAcknowledge, overdue, acknowledged } }` for the session's user.
- `POST /pol/versions/:vid/read` (opening records the read; 404 "does not apply to you" for anyone else's policy).
- `POST /pol/acknowledge` (`versionId`, `answers`); an acknowledged version replays as passed. The page now sends a key made from the version and the answers.

## Baseline findings

- The tab lived in memory; tab chips 32 px and Read buttons 28 px; tabs had no panels.
- The counts were a sentence only; there was no as-of time, and any refresh error replaced the page.
- Acknowledge had no progress state and a fresh key per press; the reader did not take focus and had no Close.

## Changes

- Tab and open policy (`v=`) in the address; opening is a step of Back; tabs with a panel and arrow keys.
- Totals as a description list (to acknowledge, overdue, acknowledged, earlier versions) with "As of … IST", offline and failed-refresh states that keep the table, and **Try again**. A scope line says only the person's policies are shown. "Due (IST date)".
- Reader: heading focused, **Close**, "x of y questions answered", busy label, stable key, "No answer arrived…" for a lost answer; radios 1.5 rem in 44 px labels.
- The page stays a Report (no form markup).

## Acceptance checks (`e2e/policy-pages.spec.js`, "P137")

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Menu entry, three sizes | EMP `p137-e1` | on | Totals 2 / 0 / 1 equal `/pol/my`; as-of IST; another role's policy not listed; no overflow, 44 px, zero axe | Pass |
| Tab in the address | EMP | on | `tab=done` survives reload; arrow keys move between tabs | Pass |
| Open, Back | EMP | on | `v=` in the address, heading focused; Back closes | Pass |
| Lost answer, failed refresh | EMP | on | Error, answers kept; again → acknowledged at 100 %; failed refresh keeps the rows; retry shows 2 acknowledged; server has one acknowledgement with one attempt | Pass |
| Cross-scope link | EMP | on | A policy for engineers is refused "does not apply to you"; Close returns | Pass |

`e2e/policies.spec.js` (read, quiz, acknowledge) passes unchanged.

## For the module owner

- No export: an employee's own acknowledgement history has no CSV endpoint.
