# P134 New conversation

The registered route is `/collab/messages/new`. It declares no permission in the registry; the server checks each kind (a channel needs `msg.channel.manage`, a record conversation needs access to the record). The flag is `ff.msg.p0501`. The floorplan is Form.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p134-before-1280.png) | [After](p134-after-1280.png) |
| Tablet 768 × 1024 | [Before](p134-before-768.png) | [After](p134-after-768.png) |
| Phone 360 × 740 | [Before](p134-before-360.png) | [After](p134-after-360.png) |

The baseline is `1edf5ba2`. The after captures show a group with a chosen person, after a refused start.

## Hooks and services traced

- `useCreateConversation` → `POST /msg/conversations` (`parseConvCreate`: `type`, `title`, `members`, `projectId`, `siteId`, `departmentId`, `entity`, `entityId`). It now takes `{ body, key }` and sends the key as `idempotency-key`.
- `usePeople(q)` → `GET /msg/people?q=`.
- Secure conversations: `ensureDevice` then `secApi.create`.
- Server rules (`src/server/modules/msg/messages.js`): a direct conversation is with exactly one other person and an existing one is returned (200, `created: false`); a group needs a name and someone; a channel needs its place and `msg.channel.manage`, and an existing channel is returned.

## Baseline findings

- No axe violations, no overflow and no small targets.
- Errors were a single line; nothing linked to the field, and the server's field names (`siteId`) had no matching field.
- Each press of Start sent a new key, so a lost answer pressed again could make a second group.
- The people search ran on every key press, and an empty result said nothing.
- Leaving with choices made asked nothing.

## Changes

- An error summary, focused, with links to the fields. The page checks what the server would refuse first (one person for direct, a name and someone for a group, the place of a channel, a site number, a record number). The server's `projectId`/`siteId`/`departmentId` are linked to the one place field.
- Everything chosen stays after a refusal. Start shows "Starting…" and sends a key made from what is sent, so a lost answer pressed again opens the one conversation the server made.
- The people search waits 300 ms; results are a labelled region with "No one matches …"; the chosen people show their names with a labelled remove button.
- Leaving with changes asks first (the shared unsaved guard); an untouched form leaves at once. Cancel added.
- Kind labels and all new text are in English and Hindi.

## Acceptance checks (`e2e/policy-pages.spec.js`, "P134")

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from Messages (New) at three sizes | PM `p134-pm` | on | No overflow, 44 px targets, zero axe violations | Pass |
| Untouched draft | PM | on | Cancel leaves without a question | Pass |
| Negative validation | PM | on | Summary focused, its link focuses the people search; a group without a name keeps the chosen person | Pass |
| Changed draft | PM | on | Cancel asks; staying keeps the values | Pass |
| Lost answer | PM | on | "No answer arrived…", values kept; pressing again opens one group (server count 1) | Pass |
| Server refusal | PM | on | Site 0 refused on the page; an unknown site refused by the server, linked to the site field, value kept | Pass |
| Duplicate action | PM | on | A second direct conversation with the same person opens the same conversation | Pass |

## For the module owner

- The route has no registry permission; a person without `msg.channel.manage` still sees the channel kinds and is refused by the server. Hiding them needs the permission in the session (no role access was added here).
