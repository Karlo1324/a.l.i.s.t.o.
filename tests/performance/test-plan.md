# A.L.I.S.T.O. performance test plan

**Objective:** Measure the resident incident submission and barangay staff queue retrieval workflow. Confirm that a synthetic submission returns a tracking reference and appears as pending in the authorized staff feed.

**Environment:** Run k6 against an explicitly approved staging Supabase project with separate same-barangay test accounts and a fixed seeded dataset. Use the direct `submit_resident_report` and `official_reports` RPC paths without media or ML in the baseline. Record the revision, dataset size, environment, and k6 version.

| Phase | Planned workload |
|---|---|
| Smoke | One controlled submission and a staff queue check for its reference. |
| Baseline | One staff reader for two minutes after smoke passes. |
| Expected load | Ramp queue readers for 30 seconds, then hold four staff readers and one resident writer for five minutes. |
| Stress | Read-only plateaus at 4, 7, and 10 staff readers with 30-second transitions. |
| Recovery | One-minute, one-reader probe and one controlled submit-to-queue check. |

At expected load, target average/p95 below 750/1,500 ms for queue reads and 1,000/2,000 ms for submissions, with HTTP failures below 1% and business correctness at least 99% per operation. Confirm the proposed 10-VU ceiling and 25 total write attempts before proceeding. The script caps expected-load writes at 20 per run; the operator enforces the budget across runs. Stop on wrong scope, unexpected writes, rate limiting, or the failure conditions in Part 4.

See [Parts 1–6 of the full lab report](../../docs/performance/lab-10-answer.md) for prerequisites, detailed safety and recovery criteria, and execution commands. No live staging runs have been completed.
