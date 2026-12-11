# Prospect Desk Contextual Assist 0.5.0-rc.1

## Install and roll back

1. In 0.4.0 Settings, record the displayed data folder. Quit from the tray. Retain the 0.4.0 program folder and copy the **entire closed data folder** to a private backup, including evidence, workspace.json, pending receipts, credentials and the usage ledger. Protect that backup under the same Windows account.
2. Check the downloaded ZIP against the SHA-256 supplied with that particular build. In PowerShell run `Get-FileHash "PATH-TO-ZIP" -Algorithm SHA256`. Extract All into a separate folder. Launch **Prospect Desk.exe**. The unsigned x64 ZIP runs without Node or an installer. Follow your organization's existing software policy.
3. Check existing drafts, evidence, pending review target and settings before testing. Use synthetic records and the existing approved connection only. No enrollment is required for local framing.
4. For rollback, quit the RC from its tray, copy its full current data folder as a second backup, then launch the retained 0.4.0 executable against the same current data. Both builds use workspace version 1. Check the latest thread, its screenshot and the pending receipt before further processing. Keep the newer backup if anything differs. Restoring an older backup over newer records can lose work and rewind the spending ledger. Never replay an uncertain approval as a new write.

## Quick laptop acceptance

- Put a synthetic quote beside unrelated text. On each display press Ctrl+Shift+Space, drag a small region, then repeat and press Escape. Test negative display origin, taskbar edge, mixed scaling, maximized and tray-hidden starts. Only selected pixels should appear. Check the floating window is movable, stays inside the usable display, and excludes itself on recapture.
- Start from a prospect-specific workspace. A fresh shortcut must say **Independent**. Choose a different thread by name, inspect its prospect and policy, then discard the preview. Confirm the first customer's thread stays untouched. On a shared thread, open **Prospect 360** and explicitly select the policy.
- Use **Keep capture**, then **Add capture**. Type an instruction across two lines with Shift+Enter. Enter once and double-click Submit during processing. Check one user instruction, one completed answer, two distinct sources and correct context. Copy the answer, ask a follow-up and use **Open workspace**. The same conversation, draft and sources must appear. Restart and resume it.
- Disconnect networking after keeping a synthetic capture. Submit once, reconnect and retry the saved instruction. Check the saved source and user message occur once. Close a freshly framed preview without submitting. Confirm no processing or shared update. A preview is transient until kept, submitted, expanded or kept by Add capture.
- Test the original Capture button and the full-workspace shortcut preference. Check the tray, window close and Quit. Verify a pending review still requires selected approval and an uncertain receipt still blocks edits. Use offline fixtures for budget exhaustion and uncertain receipts. Record any real shared-write test separately in an authorized test workspace.
- Record Windows version, display layout/scales, RC checksum, and pass/fail for each item. A privacy failure, wrong prospect, incorrect source or unapproved write blocks acceptance.

## Paired operational comparison

Run each row once in **0.4.0** and once in the RC using identical permitted synthetic inputs, prompt, model and confirmed target. Alternate which version goes first. Start at mouse-up on the final region and stop when the producer judges the response usable, including any corrections. Count clicks and focus transitions to the full workspace separately. Record one row per version and task with seconds, clicks, transitions, corrections, answer accurate (Y/N), correct customer/policy (Y/N), source IDs intact (Y/N), unauthorized writes, and actual provider cost from the existing billing/usage records. Mark unavailable costs unknown. Conservative budget reservations are not actual charges. Run paid calls only within an already authorized budget.

| Task | Acceptance evidence |
|---|---|
| Home quote | Dwelling limit matches the selected page |
| Auto comparison | Six-month and annual premiums distinguished |
| Deductible interpretation | Percentage and dollar basis accurately distinguished |
| Property photograph | Visible feature separated from unverified age/material |
| Underwriting requirement | Requested document identified without inventing approval |
| Renewal or nonrenewal | Effective date and response deadline distinguished |
| Competing proposals | Policy periods, premiums and coverage differences traceable |
| Customer text/email | Editable draft with accurate figures and no transmission |
| Lender request | Requested document and missing loan detail identified |
| Quote gap and callback | Missing mileage separated from agreed callback timing |

Compute 1 − median(RC seconds) / median(0.4.0 seconds). Target ≥30%, with zero incorrect associations or unapproved writes and intact provenance. Retain failed or corrected cases in the results. Report incomplete cases separately.

## Engineering evidence and limits

- Main baseline 43588dcf066b24adbed53302d4962ba216358687. Existing desktop tests 24/24. The desktop copilot preview branch is a separate earlier application. The shared-profile and owner-release work are already ancestors of main. The Agency Operations Plan sections on Prospect Desk and reviewed agency learning informed reuse of the existing profile/receipt flow.
- Compact mode resizes the same local sandboxed BrowserWindow and uses the same renderer, thread ID, review and budget pipeline. The native title bar supplies move, minimize and close. Fresh invocation starts independent. Add capture explicitly continues the active conversation. The profile toggle exposes the existing review and policy selector.
- A frame carries creation time, global display coordinates in device-independent pixels and inward-rounded crop coordinates in source-image pixels. Keeping it allocates the existing capture ID. Selection runs only on the display under the pointer. Resized/disconnected display sessions fail closed. Unsupported or protected screens remain restricted.
- Only a selected crop reaches the conversation. The local selection overlay displays a transient monitor image. Explicit processing can include all retained screenshots, messages and authorized prospect context of that thread. Clipboard reads are user initiated. Credentials retain existing OS-backed protection. Conversations, evidence files and exports remain locally unencrypted, with no automatic expiry or secure-erasure guarantee.
- Browser demo: `node test/assist-ui.cjs` with Playwright Chromium installed, or set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH. Both full and compact paths run ten fixtures, verify independent context and zero shared writes. Compact additionally checks two image sources in one request. Every provider answer is scripted. The legacy path requires the destination choice after mouse-up; the default compact path accepts an instruction directly. Operator time, real accuracy, real charges, native focus and Windows behavior are pending.
- Native owner acceptance and review precede the UI Automation compatibility spike. No accessibility helper is included.
