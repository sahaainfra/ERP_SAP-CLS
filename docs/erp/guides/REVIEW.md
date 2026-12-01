# Owner review list — site role guides (PACK-51)

Tick each item, name the reviewer and the date. A guide goes to site staff only when every item of its role is ticked.

| # | Item | Who | Done |
|---|---|---|---|
| 1 | **Role mapping.** The role templates have no "Supervisor" or "Foreman". The guides use the Civil Supervisor (CSUP) for Supervisor and the Workforce Supervisor (WSUP) for Foreman. Confirm, or name the roles to use. | Project director / HR manager | [ ] |
| 2 | **Steps against the screens.** The steps were written from the page names, permissions and module behaviour, not by watching a person on site. Walk each task on the UAT build at 360 px and correct any step that does not match what the screen shows (field names, button labels, the order). Fix the source `src/shared/guides/site-roles.js`, then run `node scripts/build_guides.mjs`. | Site engineer, storekeeper and a supervisor, one each | [ ] |
| 3 | **Hindi.** Read every Hindi task and step (`*.hi.md`, `video-scripts.hi.md`, Help › Guides in Hindi) for correct, plain site language; terms such as DPR, GRN, RFI, WA stay as used on site. | A native Hindi reader from site staff | [ ] |
| 4 | **Telugu.** As item 3 for Telugu (`*.te.md`, `video-scripts.te.md`). | A native Telugu reader from site staff | [ ] |
| 5 | **Company practice.** Cut-off time of the DPR, who approves overtime and regularisation, whether a selfie is asked at punch, the count plan: the guides describe the application's defaults; adjust them to the company's settings. | HR manager, stores manager | [ ] |
| 6 | **Video scripts.** Choose the tasks to film (eight scripts are ready), the person who presents, the site; consent of every worker who appears; screens from the test environment only. | Training lead | [ ] |
| 7 | **Help links.** On the UAT build, open Help on each page of the guides and on two pages without a guide; "Guide for this page" opens the right task and "Manual for this page" finds the module's guide in the Documentation Library (needs `ff.qa.p3009` and the generated manuals). | IT administrator | [ ] |
| 8 | **Quick reference cards.** The generated cards of 30.09 (Documentation Library) are in English and Hindi only (D-913); decide whether a Telugu card is needed or these guides take its place. | Training lead | [ ] |
