# Stage 5: client financial source (C&A)

## Design

- The client row remains canonical. New financial edits use the dedicated transactional RPC and existing row versions; the two historic withdrawal aliases update together. No amount backfill and no change to existing tariffs.
- Empty contractual or operational amounts are not fabricated. Stored zero is not empty. An automatic reference remains labelled separately from a recorded amount.
- Authorized advisors see their own records; operational and technical administration remain in their tenant. The collaborator portal has no new financial scope. Archived, discarded, returned and paid snapshots aren't editable with this editor.
- An authenticated ordinary update cannot reverse or overwrite verified paid data. A deliberately separate authorized correction process is required for established payments. SQL records actor, timestamp, before/after amounts and reason; previous contracts and PDFs are preserved.
- Conversion offers copying an existing comparison only after a deliberate confirmation. Prospect comparisons remain estimates; a quote does not post a payment.
- Check financial edits from the client profile/Comparison and from Finance, plus templates, new document amounts and export. Do not enable new contract terms here.
- Stage 1's advertising pilot uses a verified reporting cut and must retain its original privacy, coverage and paid evidence. It must not silently relabel the historical cut with unaudited current projections.

## Validation and rollout

1. Apply migration with the private tenant switch **off** by default; no client row data migration. Publish tested UI before the tenant switch is changed.
2. Test using isolated records, then verify aggregate counts and a hash of the 268 paid snapshots before and after enabling (take a fresh count during rollout). Do not write to any real record to test the editor.
3. Follow up on parity at all surfaces: estimations/eligibility, conversions, existing and new documents, collaborator distribution where visible, and the private paid-versus-estimated report. Continue reviewing legacy indirect financial write paths before closing the stage.
4. Reversal is disabling the tenant switch and restoring the UI; never delete a financial audit entry or rewrite a paid snapshot.
