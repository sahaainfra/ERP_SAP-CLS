# Lighthouse, phone (PACK-66)

**Command:** `node scripts/lighthouse.mjs --base http://127.0.0.1:4791 --runs 1`.
- **Setup:** lighthouse@13.5.0, mobile, simulated Slow 4G, a 4x slower processor and a cold cache.
- **Machine:** one Linux container, Node 24.22.3, the Chromium of /opt/pw-browsers, on 2026-12-02, at the PACK-66 branch.
- **Single run:** one run per page, not a median. Run-to-run spread on this machine is about ±300 ms of LCP (`docs/erp/perf/pack45/lighthouse.md`).
- **Targets (166.4 T-02, D-683):** Performance ≥ 80, LCP ≤ 3,000 ms, CLS ≤ 0.1.

| Page | Performance | LCP | CLS | FCP | TBT | Transfer | Verdict |
|---|---|---|---|---|---|---|---|
| Home (/home, PM) | 88 | 3197 ms | 0 | 2136 ms | 181 ms | 512 KB | LCP over |
| Field Home (/field, SE) | 92 | 3012 ms | 0 | 2109 ms | 67 ms | 431 KB | LCP over by 12 ms |
| DPR entry (/site/dpr-entry, SE) | 84 | 3766 ms | 0.001 | 2255 ms | 169 ms | 439 KB | LCP over |
| GRN (/inv/grns, SK) | — | — | — | — | — | — | NOT MEASURED: Lighthouse failed to record the trace (NO_NAVSTART) |
| Approvals (/field/approvals, PM) | 84 | 3967 ms | 0.001 | 2159 ms | 144 ms | 462 KB | LCP over |
| GRN count, offline-capable (/inv/grn-new, SK) | 91 | 3169 ms | 0.013 | 2110 ms | 65 ms | 441 KB | LCP over |
| Crew punch, offline-capable (/att/crew-punch, WSUP) | 86 | 3716 ms | 0.027 | 2260 ms | 96 ms | 441 KB | LCP over |

**Reading the results**
- **Met on every page measured:** Performance and CLS.
- **Not met:** LCP is over 3 s on every page measured. Field Home is the closest, at 3,012 ms.
- **Why:** the first contentful paint alone is about 2.1 s, the first download on Slow 4G. The rest is the round trips after it: session, menu, then the page data. That is the architecture limit already named in D-683.
- **Offline:** once the page is open, the offline forms do not need the network at all. Their counts and punches are kept on the phone.
- **D-683 stays open.**
