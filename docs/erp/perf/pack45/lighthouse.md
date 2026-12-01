# Lighthouse, phone — PACK-45, before and after on the same machine

`node scripts/lighthouse.mjs --runs 3` (lighthouse@13.5.0, mobile, simulated Slow 4G, 4x slower CPU, cold cache), median of 3, on one Linux container
(4 CPUs, Node 24.22.3, Chromium of /opt/pw-browsers), 2026-12-01. Before: the baseline `aba0ecd3` (main). After: this branch at the PACK-45 commit.
Run-to-run spread on this machine is large (Home LCP 3,126-3,649 ms in three runs of the same build); a difference under about 300 ms is noise.

| Page | Before perf / LCP / TBT | After perf / LCP / TBT |
|---|---|---|
| Home (/home, PM) | 83 / 3367 ms / 322 ms | 78 / 3394 ms / 445 ms (runs: 78/3394/445, 86/3388/215, one run failed to record) |
| Field Home (/field, SE) | 83 / 3471 ms / 295 ms | 89 / 3066 ms / 194 ms |
| DPR entry (/site/dpr-entry, SE) | 83 / 3777 ms / 224 ms | 82 / 3692 ms / 267 ms |
| GRN (/inv/grns, SK) | 75 / 4007 ms / 369 ms | 79 / 4088 ms / 217 ms |
| Approvals (/field/approvals, PM) | 81 / 4071 ms / 216 ms | 81 / 4147 ms / 197 ms |

What happened in between (all measured on the same machine):
1. The branch as first built (every screen's text in the catalogue, the shared-component text bundled): Home 68 / 3561 / **872** ms TBT, DPR entry 76 / 3341 / 528 ms.
   Cause: an English text area arriving made every translated component draw again and the whole merged catalogue be rebuilt; after the first screen
   about 80 areas arrive, now much larger. Fixed: an area arriving re-renders only the components that read it, and the text is merged per area.
2. Home's largest paint (the launchpad subtitle) waited for the `uix` text chunk after the page chunk: Home LCP about 4.3-4.5 s. Fixed: a route's module
   text is fetched with its code (`preloadModuleText`), and the Home page's own texts are in the bundled `shell` area.
3. The remaining English areas were fetched all at once in the idle time after the first screen: long tasks raised Home's TBT on some runs (~600 ms).
   Fixed: one area per idle moment.

The targets of D-683 (Performance >= 80, LCP <= 3 s) are still not met on four of five pages, before as after; the remaining cost is the three round
trips (session, menu, page data) after the first download, as D-683 says.
