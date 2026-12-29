# ZeroGap — Construction Communication & Execution Control

iPhone-first PWA that stops instruction errors on construction sites: closed-loop read-back, relay verification,
critical-point checks (Poka-Yoke), execution verification and an error / near-miss log.

> Receive accurately. Understand clearly. Communicate precisely. Execute correctly. Verify objectively. Improve continuously.

- Live app: https://bcomebacksaleapp-web.github.io/ios-pwa-web/zerogap/
- Source: this folder (`zerogap-src/`). The build writes the static app into `../zerogap/`, which GitHub Pages serves.

## Status

**Phase 1 — Communication Control MVP: done.** Phase 2 and 3 are planned, not built.

| Area | Phase 1 (built) |
|---|---|
| Project Master | Projects (code, client, building, floor, area), stakeholders per project, archive |
| Quick Capture | Project, title, giver, heard, understood, read-back, reply, Matched / Mismatch / Partial / Pending, remark, next action. Auto-saved draft, Add Read Back Round, copy confirmation message (TH/EN), Convert to Professional Record, voice-to-text (Web Speech API where Safari supports it) |
| Incoming verification | Original requirement (verbatim, source type, verbal flag, language) kept apart from the translation; locked after the first read-back. Five separate remark fields (heard / understood / interpretation / unclear / clarification). Unlimited read-back rounds with mismatch details and attachments, append-only timeline, first-pass vs final status |
| Confirmed requirement | Versions v1, v2… with scope, spec, quantity, location, schedule, constraints, confirmed by, evidence. A new version supersedes (never overwrites) the old; reason = initial / client change / clarification / correction |
| Outgoing verification | Several recipients per record, each with its own round timeline and the version it relayed. Chain (Client → Engineer → Foreman → Subcontractor…) shows where information first breaks, with the round as evidence. Recipients who confirmed an older version are flagged to re-confirm |
| Critical points | 18 default parameters + custom; original → confirmed → relayed → actual; Matched is refused while values differ without an approved disposition, or a mandatory point has no confirmed value (or no evidence on high/critical risk) |
| Execution verification | Actual method/material/quantity/dimension/location/equipment/period/result, photos, side-by-side with the confirmed version and critical points. Matched is refused while critical points are open |
| Error log | 21 categories, stage, before/during/after, actual vs near miss (prevented), origin (engineer process / client change / third party / unknown), suspected vs confirmed root cause (evidence required), 5 Whys, CAPA, estimated / verified / potential-avoided cost kept apart |
| Basic analytics | Total, incoming & outgoing first-pass and final accuracy, average rounds, execution accuracy, caught-before-execution, repeated error rate, corrective completion, verified COPQ. Every KPI shows numerator / denominator / pending and "insufficient data" below 5. Weekly trend, incoming vs outgoing, error Pareto, stage distribution, rounds vs final accuracy. Filters: project, category, risk, date range |
| Basic risk checks | Number without unit, drawing without revision, date without time, material without spec, size without length, concrete strength without unit / specimen, translation number/unit mismatch, recipient not read back, changed but not relayed, relayed before confirmed, high-risk verbal instruction, missing mandatory parameters. Warnings only; the app never edits or approves anything |
| Data | IndexedDB (offline-first), audit trail of every change, JSON backup/restore (with photos), CSV export, printable record, persistent-storage request |
| App | PWA install, offline service worker, update banner, Thai/English UI, light/dark mode, safe areas, 16 px inputs, 44 px+ touch targets |

### Demo: clearing drawings
Home → **ตัวอย่างสถานการณ์: การเคลียร์แบบ** loads 16 sample records into a separate `DEMO` project (one tap to load, one tap to remove). Demo data is left out of Home, Verification, Analytics, Error Log, Settings counts and CSV unless you pick the DEMO project.

| # | Situation | Shows |
|---|---|---|
| 1 | Consultant comment: base plate 20 mm heard as 25 mm | Mismatch round with correction → matched → confirmed v1 → fabricator read-back |
| 2 | Four comments on a duct shop drawing | 3 rounds: mismatch → partially confirmed → matched |
| 3 | Rev.03 approved, fabricator already cut to Rev.02 | Incoming matched, chain breaks at the fabricator |
| 4 | Installers used a superseded Rev.02 print | Revision point blocked from Matched, execution mismatch, suspected cause only |
| 5 | Owner moves an opening after approval | v1 superseded by client-change v2, recipient must re-confirm, not an engineer error |
| 6 | "Add 150 as per drawing" (no unit, no revision) | Risk warnings, still pending |
| 7 | Duct clashes with an existing beam before fabrication | Near miss with potential avoided cost |
| 8 | Relayed right, stiffener welded on the wrong side | Communication matched, execution mismatch |
| 9 | English comment Ø25 mm, Thai translation 25 cm | Translation unit warning |
| 10 | Architectural A-105 vs structural S-210 conflict | Unclear and clarification fields, partially confirmed, no confirmed requirement yet |
| 11 | MEP coordination: cable tray vs sprinkler pipe | Two recipients with separate timelines; chain breaks at the fire subcontractor |
| 12 | S-301 Rev.04 issued to 3 parties, one silent | "Recipient has not read back" warning, outgoing pending |
| 13 | Shop drawing rejected, resubmitted, approved as noted | v1 (Rev.00 rejected) superseded by v2 (Rev.01 approved as noted) |
| 14 | Drawing 3,500 mm vs site 3,460 mm | Difference accepted through an approved disposition; execution matched |
| 15 | Japanese comment 600mm, Thai translation 800 มม. | Japanese original kept, translation number warning |
| 16 | As-built check before handover | Everything matched: a fully green reference |

### Planned (not built)
- **Phase 2 — Construction QC:** construction templates (material, rebar, concrete, crane, excavator, generator, transport, drawing revision control, renovation, safety, quotation/BOQ, inspection & handover), Quality Gates 1–5 (incl. work-permit gate, spec test case 8), RFI, Change Instruction module, Firebase Auth + Firestore sync with per-user/per-project access, photo storage in the cloud.
- **Phase 3 — Engineering Intelligence:** advanced analytics, error pattern detection, PDCA, personal SOP & preventive action library, smart requirement parsing, Ho-Ren-So reports, integration adapters (CADCraft, DWG Viewer, structural calculator, check-in), LINE OA notifications.

## Acceptance tests (spec section 26)

`npm test` runs them against the real IndexedDB code (fake-indexeddb) plus a UI smoke test of the full flow.

| # | Case | Result |
|---|---|---|
| 1 | DB16 10 m heard as 12 m | Mismatch round recorded with correction, next round Matched |
| 2 | Crane 25 t right, supplier offers another size | Incoming Matched, outgoing Mismatch, chain breaks at the supplier, re-confirm round added |
| 3 | Rev.03 required, Rev.02 used | Critical point and execution cannot be Matched until corrected or an approved disposition is recorded |
| 4 | Client changes scope after start | New version, old one Superseded, recipients flagged, no engineer error created; client-change errors kept out of engineer KPIs |
| 5 | Three read-back rounds | All kept; first-pass 0/1 vs final 1/1; original locked |
| 6 | Correct instruction, wrong execution | Communication Matched, execution Mismatch; confirmed root cause refused without evidence |
| 7 | Concrete without strength unit | Critical warning "missing strength unit" |
| 8 | Critical work without permit | **Phase 2** (Quality Gates) |
| 9 | No internet | Records survive closing and reopening IndexedDB (unit test, and across reloads in a real browser). The service worker precaches every file; airplane-mode use on a real iPhone is not yet tested |
| 10 | Pending not counted as passed | Pending excluded from the denominator, shown separately |
| 11 | Caught before ordering | Logged as near miss, apart from actual rework; potential avoided cost shown apart |
| 12 | 25 mm vs 25 cm | Translation unit mismatch flagged |

## Develop

```bash
cd zerogap-src
npm install
npm run dev        # local dev server
npm test           # acceptance + UI tests
npm run lint
npm run build      # type-check + build into ../zerogap (also writes sw.js with a new VERSION)
```

Then commit `zerogap-src/` and `zerogap/` and push to `main`. GitHub Pages publishes in about a minute.
`vite.config.ts` uses `base: './'`, so the app works under `/ios-pwa-web/zerogap/`.

## Install on iPhone
1. Open the live link in **Safari**.
2. Share → **Add to Home Screen**.
3. Open from the icon. After the first visit it opens offline.

## Limitations and assumptions
- Data lives only on the device (IndexedDB). The Home Screen app keeps data apart from Safari; removing the icon removes the data. iOS may clear data of web apps left unused for a long time. Back up to Files / iCloud Drive from Settings.
- No login, no cloud sync and no access control yet (Phase 2). Nothing is sent anywhere; there is no AI service.
- Voice-to-text depends on the browser's speech recognition. Always check the transcript.
- Risk checks are simple text rules (regex). They will miss things and sometimes warn about harmless numbers.
- Value comparison for critical points ignores case, spaces, dots and dashes ("Rev.03" = "rev 03"); anything else counts as different.
- KPIs need at least 5 verified records before they are meaningful.
- Passing a check in ZeroGap is not an engineering certification or a permit to work. It never replaces engineering judgment, approved drawings, safety procedures or authorized approvals.
