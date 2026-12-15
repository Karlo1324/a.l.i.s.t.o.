# Performance results

Live staging runs have not been completed. Save actual k6 console summaries here as `baseline-results.txt`, `load-results.txt`, `stress-results.txt`, and `recovery-results.txt`. Add `retest-results.txt` only if a comparable retest is performed. Keep raw JSON alongside the summaries and update `performance-summary.csv` from measured runs. Blank numeric fields mean no measurement, not zero. Keep fixture results separate from live results and remove credentials or personal data before sharing.

## Capture the `.txt` and `.json` reports together

After configuring the approved staging target and passing the live smoke test, run the commands below **one at a time** from the repository root in macOS zsh or bash. Review each result and follow the [test plan](../test-plan.md) before continuing. `tee` displays the output and saves it; `pipefail` makes the command return a failure if k6 fails.

```sh
set -o pipefail
LAB_PHASE=baseline .cache/k6-v1.0.0-macos-arm64/k6 run --out json=tests/performance/results/baseline-results.json tests/performance/performance-test.js 2>&1 | tee tests/performance/results/baseline-results.txt
LAB_PHASE=load .cache/k6-v1.0.0-macos-arm64/k6 run --out json=tests/performance/results/load-results.json tests/performance/performance-test.js 2>&1 | tee tests/performance/results/load-results.txt
LAB_PHASE=stress .cache/k6-v1.0.0-macos-arm64/k6 run --out json=tests/performance/results/stress-results.json tests/performance/performance-test.js 2>&1 | tee tests/performance/results/stress-results.txt
LAB_PHASE=recovery .cache/k6-v1.0.0-macos-arm64/k6 run --out json=tests/performance/results/recovery-results.json tests/performance/performance-test.js 2>&1 | tee tests/performance/results/recovery-results.txt
```

Archive existing reports before rerunning a phase so these commands do not overwrite earlier evidence.
