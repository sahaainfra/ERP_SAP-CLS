# P096 Consent Register

The route is `/admin/communication-consents`. Baseline `340ac9e6baf999507bfef792a7f61bcddcb5f95b` and implementation `80babd42eea92d9a8e9fa26218420354d3af8e50`. The browser used isolated company fixtures and synthetic addresses.

| Device | Viewport | Original | Updated |
| --- | --- | --- | --- |
| Desktop | 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet | 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone | 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

## Acceptance results

- ITADM opened the register through the menu and the direct link, recorded a consent and read the history. The dedicated case verified that an untouched form disables Save. An AUD could read the register with `comm.consent.view` and had no entry form. EMP was denied direct access and did not see the link. Disabling company flag `ff.eng.p0407` gated the route and removed the ITADM menu link.
- The phone filter sheet applied the search, and browser Back after opening history restored the selected search. A nonmatching search showed the empty state. The direct link to page 99 of 26 matching consents corrected to page two and disabled Next. The register uses the existing server order of most recently changed first.
- The import rejected an extra column and reported an invalid status by its original line number. The invalid batch wrote zero rows. A successful import accepted a quoted name containing a comma. After the browser lost the server response, the input remained available and retry returned the stored response under the original request key.
- At all three sizes, Chromium verified no horizontal page overflow, visible keyboard focus, a 44 CSS pixel field height and zero serious or critical findings in the scoped axe WCAG 2 and 2.1 A/AA scans.

The register supports consent entry, import and history. Reviewer approval applies to the visual reference. The brief, the part 04.07 module documentation and existing list floorplan evidence guided the work. The separately named prompt contract, M-ENG instructions and execution guide were unavailable.

## Verification

Production build, TypeScript, changed-file ESLint and Git patch checks passed. All 21 selected unit and API tests passed across documents, eng-pack37 and communication. Chromium passed 16 browser tests across communication, documents and engg. The suite skipped the two mobile-project repeats because their desktop-project scenarios cover all three viewport sizes. Visual approval remains pending.
