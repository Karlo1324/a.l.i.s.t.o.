# Lab 10 — Screenshot checklist

Save your screenshots in this folder: `tests/performance/evidence/screenshots/`. Keep the original k6 output in [`results/`](../../results/) as well. A screenshot is supporting evidence, not a replacement for the raw report.

## 1. Take the screenshot you can do now: local k6 smoke

1. Open this project in Zed and open its terminal at the repository root (the folder containing `package.json`).
2. Run this command. It uses test data on your Mac and does **not** contact Supabase:

   ```sh
   node tests/performance/lab-10-fixture.cjs .cache/k6-v1.0.0-macos-arm64/k6
   ```

   If you installed k6 on your `PATH` instead, run `node tests/performance/lab-10-fixture.cjs`.
3. Wait until the run finishes. Scroll to **TOTAL RESULTS**. Make sure the two successful checks are visible: **submission returns the test report reference** and **staff feed includes the pending test reference**. If possible, include the `lab_http_failure` row and the final `smoke` status. If the run fails, capture the actual failure rather than calling it a pass.
4. On macOS, press **Shift + Command + 4**, drag a box around the relevant terminal output, and release. If the screenshot saves to your Desktop, move it into this folder and rename it `01-local-k6-smoke.png`.
5. Use this caption if it passed: *Local loopback fixture: the k6 smoke checks passed. This verifies the test script, not live A.L.I.S.T.O. performance.* Do not use these timings in the Part 7 application results table.

## 2. Take staging screenshots only after the target is approved

1. Get an approved staging target and two test accounts for the same test barangay: a resident and a staff reviewer. Configure the staging variables from [Part 5 of the lab report](../../../../docs/performance/lab-10-answer.md) privately. Do not run these commands against production or an unapproved project.
2. Run **smoke first** using the command in Part 6. Stop if it fails. If you capture the workflow in the app, show the resident's test tracking reference and the **same** reference listed as **Pending** in the staff verification queue. Open each view with the appropriate test account. Do not capture sign-in forms or credentials.
3. Run **baseline**, **expected load**, and **stress** separately using the Part 6 commands. After each run, save its raw k6 output and capture the run summary before moving to the next phase. Follow the Part 4 stopping conditions; if a phase aborts, keep the output and label it aborted. For stress, an aggregate terminal summary does not show each plateau; use the tagged raw output if you need a screenshot of per-stage results.
4. Run **recovery** after stress. Capture the low-load probe and the follow-up submit-to-queue verification. Check Part 4 before marking recovery as passed.
5. If you have permission to view monitoring, set it to the exact stress or recovery time window. Capture the CPU, memory, or database chart with its time range and units visible. If you cannot access the metric, mark it **Not Monitored** instead of guessing.

### What to capture and how to name it

| Filename | Screen to capture | What should be visible |
|---|---|---|
| `01-local-k6-smoke.png` | Terminal, local fixture | Both business checks and the final smoke status. Label it local fixture only. |
| `02-staging-resident-reference.png` | Resident report confirmation or report detail | Synthetic incident and its tracking reference. |
| `03-staging-staff-pending.png` | Staff verification queue | The same tracking reference and its pending status. |
| `04-baseline-k6-summary.png` | Terminal, baseline run | 1 VU, elapsed time, total requests, latency, failures, and correctness checks. |
| `05-expected-load-k6-summary.png` | Terminal, expected-load run | Reader/writer workload, response time, throughput, errors, and pass/fail thresholds. |
| `06-stress-k6-summary.png` | Terminal, controlled stress run | Run status, request count, latency, throughput, and failures. Add the 4/7/10-VU comparison from tagged output if available. |
| `07-recovery-k6-summary.png` | Terminal, recovery run | Low-load check and follow-up smoke results. |
| `08-staging-resource-monitoring.png` | Authorized monitoring dashboard, if available | Time range and resource units; use more than one image if needed. |
| `09-retest-summary.png` | Before/after run comparison, only if performed | Same operation and workload, measured values, and which revision is before or after. |

## 3. Before submitting

1. Open every image and zoom in. Make sure phase, units, and result are readable. Crop out JWTs, API keys, passwords, personal information, and private URLs. If a screenshot contains a secret, take it again after hiding the secret; do not submit the original.
2. Use one short caption per image, naming the environment (**local fixture** or **approved staging**), phase, and what the screenshot demonstrates. Record the date and tested revision with the run results.
3. Put the Part 7 comparison charts in [`evidence/graphs/`](../graphs/) only after measured staging results exist. If you have only the local screenshot, say so in Part 11 and leave the other images pending. Do not create placeholder screenshots or reuse the lab's fictional charts.
