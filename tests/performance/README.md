# A.L.I.S.T.O. performance tests

- [`test-plan.md`](test-plan.md): run order, workload, and safety limits.
- [`performance-test.js`](performance-test.js): Grafana k6 scenarios for smoke, baseline, expected load, stress, and recovery.
- [`lab-10-fixture.cjs`](lab-10-fixture.cjs): local loopback smoke fixture. It does not forward traffic to Supabase.
- [`results/`](results/): measured run output and a CSV summary template. Live runs are pending.
- [Step-by-step screenshot checklist](evidence/screenshots/README.md) and [copy-paste graphics prompts](evidence/graphs/README.md): what to capture, suggested filenames, and how to generate the charts for the PDF.
- [`docs/performance/performance-analysis.md`](../../docs/performance/performance-analysis.md): evidence, limitations, and recommendations.
- [`lab-10-answer.md`](../../docs/performance/lab-10-answer.md): full report, staging inputs, and phase commands.

From the repository root, run `node tests/performance/lab-10-fixture.cjs` with k6 on your `PATH`, or provide the executable path as the first argument. For live tests, configure the approved staging target and environment variables from Part 5 of the lab report, then follow the Part 6 commands one phase at a time. Do not store credentials or personal data in artifacts.
