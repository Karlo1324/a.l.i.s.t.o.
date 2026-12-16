# Lab 10 Answer — A.L.I.S.T.O.

## Part 1 — Prepare the testing environment

### Task 1.1 — Prepare the integrated application

**Workflow selected:** Resident report submission and staff verification. In an authorized test environment, sign in as a resident and a staff member assigned to the same barangay. Submit a test report, record its tracking reference, and confirm that the same report appears in the staff verification queue. Use synthetic data and test accounts. Seed reports before any repeated read-only verification-queue workload so test traffic does not create incidents unintentionally.

**Preparation completed:** The web production build, frontend TypeScript check, API typecheck, and evidence/profile-photo suite (40 passing tests) succeeded locally. The tests cover report submission and photo API/client behavior using fixtures. Grafana k6 v1.0.0 was also installed locally, and the k6 loopback smoke test passed both business checks with zero HTTP failures. These checks do not prove that deployed Supabase or Cloudinary works end to end.

**Before measuring performance:** Start `npm run dev:api` and `npm run dev` in separate terminals for a local smoke check, or use an approved staging deployment that matches the evaluation version. Verify the workflow above against the configured database, record the feature flags and dataset size, and confirm the exact revision. No live report submission or load test was performed for this answer.

### Task 1.2 — Testing environment

| Environment information | Group response |
|---|---|
| Application name | A.L.I.S.T.O. — Automated Local Incident & Spatial Tracking Operations |
| Application version / Git commit | `1.0.0`; base commit `b5307b7` with uncommitted working-tree changes. Record the exact evaluation revision before the final run. |
| Operating system | macOS 26.2 (build 25C56) |
| Processor | Apple M1 |
| RAM | 8 GiB |
| Web server | Vite 8.3.8 development server; `/api` is proxied to the local Node.js HTTP server at `127.0.0.1:8787`. |
| Programming language and runtime | TypeScript 5.9.3 / JavaScript; Node.js 24.16.0; npm 11.13.0. |
| Application framework | React 19.3.1 for the web interface, with Vite and Tailwind CSS 4.3.5. |
| Database management system | Supabase PostgreSQL. The hosted PostgreSQL engine version was not verified. |
| Database record count / dataset size | Not measured. Record the evaluation dataset's total reports, reports visible to the test barangay, and evidence count if media is included. The 40 automated test cases are not a database record count. |
| Testing tool and version | Grafana k6 v1.0.0 (Darwin arm64), verified and run from the local project cache. |
| Testing environment URL | The k6 fixture used `http://127.0.0.1` on a temporary port. The web app's default local URL is `http://localhost:8443`; the fixture did not test it. No live staging URL has been approved. |
| External dependency configuration | Supabase Auth and PostgreSQL are required for the live workflow. Record which evidence route is enabled (Supabase Storage or private Cloudinary via the backend). Keep Cloudinary and the Python ML duplicate service outside the baseline unless explicitly testing them. No live credentials or external integrations were verified. |
| Load generator location | The Apple M1 Mac ran both k6 and the local fixture. The planned staging run uses the Mac as the load generator and a remote Supabase target, so network conditions affect the timings. Fixture timings are not used as the application baseline. |
| Date and time of testing | Local preparation checks: December 9, 2026, around 22:26 UTC+05:30; local k6 fixture smoke passed the same day. Live staging smoke and load tests: not run. |

## Part 2 — Select a performance testing tool

### Task 2.1 — Tool selection and justification

| Selection factor | Explanation |
|---|---|
| Selected testing tool | **Grafana k6 v1.0.0**, a script-based HTTP load-testing tool. The Darwin arm64 runner was checksum-verified and used locally. |
| Compatibility with the application | k6 can send HTTPS/JSON requests with bearer tokens to the same Supabase REST/RPC and Node.js endpoints used by the application. Use authorized test sessions rather than recording credentials in scripts. |
| Supported testing capabilities | Run smoke, baseline, and ramp-up scenarios; validate response status and required fields; set pass/fail thresholds for latency and errors. |
| Ability to simulate workloads | Run a small number of virtual users first, then increase concurrency. Model repeated staff queue reads separately from resident submissions so writes are controlled and do not distort the read workload. |
| Available performance metrics | Request count and rate, `http_req_duration` percentiles (such as p50 and p95), `http_req_failed`, and check pass rates. Report results by operation rather than combining all endpoints into one average. |
| Reproducibility of tests | [`tests/performance/performance-test.js`](../../tests/performance/performance-test.js) defines the scenarios; [`tests/performance/lab-10-fixture.cjs`](../../tests/performance/lab-10-fixture.cjs) reproduces the local smoke check. Record the application revision, k6 version, target environment, dataset, scenario settings, and external service flags for each run. Supply credentials outside source control. |
| Advantages | Scriptable, easy to repeat, and supports separate scenarios and thresholds. Useful for comparing the same API workflow across revisions. |
| Limitations | Standard HTTP scenarios measure API responses, not React rendering or native Android responsiveness. A local generator competes with the application for resources. Network and external-service latency can affect results. |
| Final justification | k6 is a good fit because the selected workflow uses authenticated HTTP and database RPCs, and the lab needs repeatable workloads and measurable latency and failure rates. Verify the live workflow before treating k6 measurements as final project evidence. |

## Part 3 — Identify a meaningful integrated workflow

### Task 3.1 — Select the system under test

**Workflow: Submit a resident incident report and confirm that it reaches the barangay verification queue.** The resident web client submits a synthetic geotagged report. The system returns a tracking reference. A separately authenticated staff account assigned to the same barangay retrieves the incoming reports and verifies that the same reference appears as pending. The test ends at queue visibility; it does not approve, reject, or dispatch the incident.

This is a meaningful integration test because it checks that a write from the resident side becomes visible to the authorized staff side through the database and its access rules. For the baseline, use the standard Supabase route and a report without photos. Use one controlled submission for the end-to-end smoke check, then use seeded data for repeated queue reads. Run photo upload and ML duplicate checks as separate scenarios if enabled, so their network and processing costs do not obscure the baseline.

**Success checks:** The submission returns a nonempty tracking reference; the staff feed contains the matching reference with pending status. Track submission and queue-read latency separately. If measuring time from submission to visibility, also report how the feed was refreshed so the result is not mistaken for server processing time. The loopback fixture confirmed that the k6 script checks submission and queue visibility with separate test credentials. The live workflow and its timing are still unverified.

#### Task 3.1 workflow map — system under test

[Download the workflow graphic (SVG)](../../tests/performance/evidence/graphs/workflow.svg) for the PDF. This is a process map, not a performance chart.

```mermaid
flowchart TD
    A[Resident submits a synthetic geotagged report without photos]
    B[Supabase API calls submit_resident_report with the resident session]
    C[PostgreSQL saves the report as pending and returns a tracking reference]
    D[Barangay official opens the verification queue]
    E[Supabase API calls official_reports with a separate staff session]
    F[Staff confirms the same reference is pending in the barangay feed]
    A --> B --> C --> D --> E --> F
```

The arrow from the tracking reference to opening the queue shows the order of the test steps, not an automatic notification. k6 measures submission and queue retrieval separately. The smoke check also measures the full flow from submission to confirming the pending reference.

**Copy-paste prompt for Gemini or ChatGPT:**

```text
Create one PDF-ready flowchart titled “Task 3.1 — System Under Test: Resident Report to Verification Queue” for the A.L.I.S.T.O. Lab 10 report. You do not need repository access. Show these numbered steps in order: (1) Resident Web App submits a synthetic geotagged report with no photos; (2) Supabase HTTP API calls submit_resident_report with the resident's session; (3) Supabase PostgreSQL saves the pending report and returns a tracking reference; (4) a barangay official separately opens the verification queue; (5) the dashboard calls official_reports with the staff session; (6) staff confirms that the same reference is Pending in the authorized barangay feed. Mark the k6 timing points at submission and staff queue retrieval. Do not show automatic notifications, approval, assignment, photo upload, ML checks, or invented timings. Use short labels and a readable top-to-bottom layout. If a PDF is attached and editable, insert the map under Task 3.1, not Task 3.2; otherwise return a high-resolution SVG or PNG.
```

### Task 3.2 — Map the integration dependencies

| Component | Role in the workflow | Possible performance concern |
|---|---|---|
| Frontend / Client | React and TypeScript resident web form collects the incident details and coordinates. The officials dashboard retrieves and renders the queue. k6 exercises the HTTP requests, not the browser UI. | Client-side photo processing and queue rendering can affect perceived speed but are not measured by an HTTP-only test. |
| Application service | Supabase Auth supplies session JWTs. The Supabase HTTP API exposes `submit_resident_report` for the resident write and `official_reports` for the staff read. | Network latency, connection saturation, and token refresh can affect timings. Start the baseline with valid test sessions so login does not skew the measurement. |
| Custom API | Node.js/TypeScript routes `/api/evidence` for the private web evidence path and `/api/duplicates` for optional verification assistance. Neither is required for the selected baseline. | Upload size, extra network hops, and upstream timeouts can add latency. Measure these routes separately. |
| Middleware | Authentication and database authorization enforce resident identity and staff barangay access. Optional custom API routes check credentials before forwarding protected requests. | Authorization checks add work; expired tokens or incorrect scopes can produce access errors that should be distinguished from timeouts. |
| Operational database | Supabase PostgreSQL persists the report, returns the reference, and supplies the authorized staff feed. | Concurrent writes, lock waits, and larger report datasets or response payloads can make submission or retrieval slower. |
| External API | No separate third-party API is required for the baseline. Evidence can use Supabase Storage in the standard path or Cloudinary through the private web evidence API when configured. | Upload bandwidth, file size, storage response time, and rate limits can dominate media scenarios. |
| AI / analytics component | The Python/scikit-learn duplicate checker is optional during staff review. It scores report text and uses category, distance, and time; it does not compare photos. | Inference time and the upstream request can delay suggestions. If unavailable, the dashboard can show nearby-report suggestions. Neither path should be measured as part of baseline queue visibility. |

#### Copy-paste prompt for an AI diagram generator

```text
Create one valid Mermaid flowchart TD titled “A.L.I.S.T.O. Lab 10 — Resident Report to Barangay Verification Queue.” Use only the facts in this prompt; you have no repository access. Group the diagram into Web Clients, Application Services, and Data and Optional Dependencies.

Draw the baseline with solid arrows:
1. Resident → Resident Web App (React/TypeScript): enter a test report with category, description, and coordinates; no photo.
2. Resident Web App and Officials Dashboard → Supabase Auth: obtain or use separate resident and staff session JWTs.
3. Resident Web App → Supabase HTTP API: call submit_resident_report with the resident session.
4. Supabase HTTP API → Supabase PostgreSQL: enforce access, save the report as pending, and return the tracking reference to the resident client.
5. Barangay Official → Officials Dashboard (React/TypeScript): open the verification queue.
6. Officials Dashboard → Supabase HTTP API: call official_reports with the staff session. PostgreSQL applies staff access rules and returns the authorized feed. The dashboard confirms the matching reference is pending.

Draw optional dependencies with dashed arrows, separate from the baseline: Resident Web App → Supabase Storage for standard evidence upload, or → Node.js/TypeScript /api/evidence → private Cloudinary for the configured private web path. Draw Officials Dashboard → /api/duplicates → Python/scikit-learn as optional review assistance after the report appears. Note that the ML service checks text, category, distance, and time, not photos. Do not route baseline RPC calls through Node.js.

Label two k6 timing points: resident submission and staff queue read. Do not draw k6 as a browser, assume real-time push, or show approval, dispatch, or resolution. Return one concise Mermaid code block with short node labels and no invented measurements.
```

## Part 4 — Design the performance test plan

### Task 4.1 — Establish performance requirements

These are proposed acceptance targets for an approved staging environment, not measured results or production capacity estimates. They apply at expected load; baseline measurements show the reference, and stress measurements show how the system degrades and recovers.

| Metric | Target at expected load | Justification |
|---|---|---|
| Average HTTP response time | Staff queue read <750 ms; resident submission <1,000 ms | Queue reads are frequent and should be quick. Submission can take longer because it writes a report and returns a tracking reference. |
| p95 HTTP response time | Staff queue read <1,500 ms; resident submission <2,000 ms | The tail matters: an unusually slow submission can make a resident unsure whether the report was received. |
| HTTP failure rate | <1% per operation, counting timeouts and unexpected HTTP responses | Separate rates prevent a large volume of successful reads from hiding failures on writes. |
| Business correctness | ≥99% of checks pass per operation. Every controlled smoke submission must return a nonempty reference that appears as pending in the authorized staff feed. | An HTTP success alone does not prove that the report reached the correct barangay. Any cross-barangay exposure is an immediate stop, regardless of aggregate pass rate. |
| Expected lab workload | 5 concurrent virtual users (VUs): 4 staff readers and 1 resident writer | Models a small read-heavy barangay workload. This is a lab assumption, not an estimate from production traffic. |
| Recovery after stress | Within 2 minutes after stopping stress traffic, resume a 1-VU queue probe for 1 minute. Require zero HTTP failures, p95 <1,500 ms, and one successful submit-to-queue smoke check. | Confirms that the API is responsive again and that the business workflow still works. |

### Task 4.2 — Define workload conditions

Use separate k6 scenarios for staff reads and resident writes. Staff readers wait at least 5 seconds between requests. The resident writer waits at least 15 seconds and is capped at 20 attempts per expected-load invocation. The operator enforces the 25-attempt budget across the full plan, including smoke and recovery. Use unique report IDs and do not automatically retry failed writes. Keep the stress condition read-only to limit test data growth and isolate queue behavior.

| Condition | Workload and duration | What to evaluate |
|---|---|---|
| 1 — Baseline | Run one controlled resident submission and check that its reference appears as pending in the same-barangay staff feed. Then run 1 staff reader for 2 minutes. | Record baseline queue latency and verify the end-to-end workflow before increasing demand. One smoke submission is a correctness check, not a reliable latency percentile. |
| 2 — Expected load | Ramp from 1 to 4 staff readers over 30 seconds, then hold 4 staff readers plus 1 resident writer for 5 minutes. Exclude ramp-up samples from steady-state threshold comparisons. | Compare per-operation latency, HTTP failures, and business checks with Task 4.1. Record sample counts; treat the write p95 as indicative if sample volume is low. |
| 3 — Controlled stress | Ramp 4 → 7 → 10 staff readers, allowing 30 seconds for each increase and holding each level for 1 minute. Pause resident writers. Ramp back down, then run the recovery check. | Record latency, throughput, and error rate for each level. Note where degradation begins; do not increase load simply to force a failure. |

#### Task 4.2 planned workload progression

![Bar chart: Baseline 1 VU, Expected load 5 VUs, Controlled stress 10 VUs peak](../../tests/performance/evidence/graphs/workload-progression.svg)

The chart shows the planned steady or peak VU count for each separate condition. The stress bar shows the peak, not a constant 10 VUs throughout the run. Smoke and recovery are checks and are not shown as separate workload bars.

**Copy-paste prompt for Gemini or ChatGPT:**

```text
Create a PDF-ready vertical bar chart titled “Planned test workload progression” for Task 4.2 of the A.L.I.S.T.O. Lab 10 report. Use three bars in this order: Baseline = 1 VU (1 staff reader); Expected load = 5 VUs (4 staff readers and 1 resident writer); Controlled stress = 10 VUs peak (read-only stages of 4, 7, and 10 staff readers). These are the project’s planned values; do not use the illustrative 1/10/20 example values.

Label the y-axis “Virtual users (VUs)” and start it at zero. Label the x-axis “Separate test conditions.” Put the VU count above each bar, mark stress as peak, and add a caption stating that these are planned workloads, not measured results. Do not plot smoke, recovery, latency, throughput, or errors. If the PDF is attached and editable, insert the chart under Task 4.2; otherwise return a high-resolution SVG or PNG.
```

### Task 4.3 — Complete the test plan

| Test plan component | Group response |
|---|---|
| Test objective | Measure authenticated report submission and queue retrieval at baseline and expected demand, then observe queue behavior and recovery above expected read demand. |
| Selected workflow | A resident submits a synthetic geotagged report without evidence photos. An authorized staff user in the same barangay confirms that its tracking reference appears as pending. |
| Target endpoint(s) | `POST /rest/v1/rpc/submit_resident_report` and `POST /rest/v1/rpc/official_reports` on the approved Supabase staging project. Use the appropriate resident or staff JWT and the staging project's public API key. Do not use a service-role key. |
| Expected business response | Submission returns a nonempty tracking reference. The staff RPC returns the authorized report feed, including the known pending report. During sustained queue reads, check for a known seeded reference; do not require the newest write to appear in every concurrent read. |
| Workload justification | Queue reads are expected to outnumber new report writes. The expected-load test mixes the two operations; the read-only stress test increases demand without creating a burst of synthetic reports. |
| Test data | Use a disposable test barangay with authorized resident and staff accounts, synthetic report text and coordinates, and a fixed seeded dataset. Record the starting and ending report counts. Cap test-created submissions at 25 attempts, including smoke checks; reserve one attempt for recovery. |
| External dependency mode | Use live Supabase Auth and PostgreSQL on approved staging. Obtain valid sessions before measurement. Exclude photo uploads, Cloudinary, and the ML duplicate service from these scenarios. |
| Performance acceptance criteria | Apply the per-operation thresholds in Task 4.1 to the steady-state expected-load phase. Record average, p95, error rate, correctness rate, throughput, and sample count for each condition. For stress, report degradation and verify recovery rather than treating expected-load latency targets as stress requirements. |
| Maximum approved workload | Proposed ceiling: 10 total concurrent VUs, at most 1 writer during expected load, no writers during stress, and 25 attempted writes across the full plan. Confirm approval and provider limits before running; use a lower ceiling if required. Never target production or a shared project without explicit authorization. |
| Stopping conditions | Stop immediately on cross-barangay data exposure, unexpected writes, provider rate limiting (`429`), or any indication that the environment is wrong. Stop a phase if the HTTP failure rate exceeds 5% or p95 exceeds 5 seconds over a 30-second window with at least 10 samples. If traffic is too sparse for that window, stop on three consecutive request failures or timeouts. |
| Recovery procedure | Stop generated traffic and preserve the k6 summary and relevant logs. Check staging API/database availability and allow in-flight requests to settle. Run the low-load probe and one controlled smoke submission declared in Task 4.1. If recovery fails, record the failure and investigate before rerunning. Clean up or archive only the tagged test reports using an authorized staging procedure. |

**Execution status:** k6 v1.0.0 is available locally; `tests/performance/performance-test.js` implements the `smoke`, `baseline`, `load`, `stress`, and `recovery` modes. Only the `smoke` mode has been run, against a local fixture. Confirm the staging target and workload approval, then pass the live smoke test before running any measured scenario. See Part 5 for commands and prerequisites.

## Part 5 — Execute the performance tests

### Task 5.1 — Smoke test

**Status: local preflight and k6 fixture smoke passed; live smoke test blocked pending staging approval.** On December 9, 2026, around 22:36 UTC+05:30, `npm run test:evidence` passed all 40 tests on the working tree based on `b5307b7`. The suite verifies, with fixtures or test doubles, authenticated API behavior, report submission response handling, resident/staff feed calls, and photo service failure handling. It does not validate real staging credentials, database access, or queue visibility.

| Smoke requirement | Verified result |
|---|---|
| Target application is accessible | Not verified: no approved staging target was supplied. |
| API responses and business result are correct | Local automated checks passed. The live check must submit one synthetic no-photo incident, confirm a nonempty tracking reference, and retrieve that exact reference as pending with a separate same-barangay staff session. |
| Authentication works | Local authorization tests passed. Valid live resident and staff sessions with the intended scope were not verified. |
| Required dependencies are available or mocked | Test fixtures were used locally. Live Supabase Auth and PostgreSQL were not verified. Photo storage and ML are outside the baseline. |
| Testing script or configuration works | k6 v1.0.0 completed one smoke iteration against a loopback fixture: 2 requests, 2 passing business checks, and zero HTTP failures. This validates runner wiring, not the deployed application. |
| No unexpected errors during initial testing | No failures in the local automated suite; live smoke outcome is unknown. |

Reproduce the local fixture smoke with `node tests/performance/lab-10-fixture.cjs .cache/k6-v1.0.0-macos-arm64/k6` (or pass the path to another installed k6 binary). Fixture latencies are not application performance measurements.

For live testing, use `tests/performance/performance-test.js`. Provide `LAB_ORIGIN` and `LAB_APPROVED_ORIGIN` as the same explicitly approved staging HTTPS origin, `LAB_API_KEY` as the public project key, separate test sessions through `LAB_RESIDENT_TOKEN` and `LAB_STAFF_TOKEN`, and staging coordinates through `LAB_LAT` and `LAB_LNG`. Set `LAB_SEEDED_REF` to a known pending test reference for queue probes. Use `LAB_PHASE` values `smoke`, `baseline`, `load`, `stress`, and `recovery`, in that order. With those variables supplied outside source control, run:

```sh
.cache/k6-v1.0.0-macos-arm64/k6 run tests/performance/performance-test.js
```

Run each phase once unless a rerun is approved. The runner caps expected-load writes at 20 attempts per invocation and aborts on rate limiting, authentication failures, or three consecutive RPC failures in one VU. An operator must monitor the rolling-window and data-scope stopping conditions in Part 4. For stress stage analysis, collect k6 JSON metrics (`--out json=tests/performance/results/<local-file>`), using the `stage` and `operation` tags. Do not start measured tests until the live smoke passes. Record the tested revision, k6 version, dataset size, and run timestamp, and keep credentials out of the evidence.

### Tasks 5.2–5.5 — Execution results

| Task | Planned run | Status and evidence to capture |
|---|---|---|
| 5.2 — Baseline | One controlled submit-to-queue check, then 1 staff reader for 2 minutes. | **Not run.** Save the k6 summary, average and p95, requests/sec, HTTP failure and business-check rates, and resource observations. Keep the single write result separate from queue percentiles. |
| 5.3 — Expected load | 4 staff readers and 1 resident writer for 5 minutes after ramp-up. | **Not run.** Compare the steady-state queue read metrics with the baseline, and compare each operation with its own Part 4 thresholds. Record sample counts and whether each threshold passed. |
| 5.4 — Controlled stress | Read-only stages at 4, 7, and 10 VUs, within the approved cap. | **Not run.** Record latency and throughput at each stage and note any plateau, HTTP errors, timeouts, or incorrect results. Where monitoring is available, correlate the timestamps with CPU, memory, database connections, middleware timings, and dependency errors. Record unavailable telemetry as such, not as zero. |
| 5.5 — Recovery | Stop stress traffic; run the 1-VU queue probe and one controlled submit-to-queue smoke check. | **Not run.** Record time to recovery, queue p95, HTTP failures, reference visibility, and whether observed resources stabilize. Compare with Part 4 before marking recovery as passed. |

Record each measured operation separately using the row below. Attach the matching k6 summary and any available, sanitized resource telemetry. Local test-suite duration is not API latency or throughput.

| Condition / operation | Requests | Avg (ms) | p95 (ms) | Requests/sec | HTTP failures (%) | Business checks passed (%) | Resource observations |
|---|---:|---:|---:|---:|---:|---:|---|
| No measured run yet | — | — | — | — | — | — | Not collected |

## Part 6 — Implementation using Grafana k6

**Filename:** [`tests/performance/performance-test.js`](../../tests/performance/performance-test.js). The implementation replaces the sample's generic `GET` with the two authenticated `POST` requests used by the selected workflow:

| Operation | Request and business check |
|---|---|
| Resident report submission | `POST /rest/v1/rpc/submit_resident_report` with the resident JWT, a unique report ID, synthetic incident details, coordinates, and `paths: []`. Expects HTTP 200 and a JSON string matching the generated `ALI-…` tracking reference. |
| Staff verification queue | `POST /rest/v1/rpc/official_reports` with a separate same-barangay staff JWT. Expects HTTP 200 and a JSON array containing the pending report reference. Sustained reads check a known seeded entry. |

Both requests use the Supabase public API key. The script tags RPC timings, HTTP failures, and correctness checks by operation. During smoke and recovery it also records `lab_submit_to_queue_ms`: client-observed time from starting the submission to confirming the matching pending report in the first staff feed response. Do not treat a single smoke sample as a percentile or a server-only timing. The expected-load thresholds are applied separately to sustained submissions and queue reads.

### Run the phases separately

First configure the approved staging origin and test-account variables from Part 5 outside source control. Start with smoke; use its pending test reference (or a different confirmed pending fixture) as `LAB_SEEDED_REF` for the read scenarios. If using an installed k6 on your `PATH`, replace the cached executable path below with `k6`. Each `--out` file stores raw metrics for analysis by operation or stress stage; review the terminal summary after each run.

```sh
LAB_PHASE=smoke .cache/k6-v1.0.0-macos-arm64/k6 run --out json=tests/performance/results/smoke-results.json tests/performance/performance-test.js
LAB_PHASE=baseline .cache/k6-v1.0.0-macos-arm64/k6 run --out json=tests/performance/results/baseline-results.json tests/performance/performance-test.js
LAB_PHASE=load .cache/k6-v1.0.0-macos-arm64/k6 run --out json=tests/performance/results/load-results.json tests/performance/performance-test.js
LAB_PHASE=stress .cache/k6-v1.0.0-macos-arm64/k6 run --out json=tests/performance/results/stress-results.json tests/performance/performance-test.js
LAB_PHASE=recovery .cache/k6-v1.0.0-macos-arm64/k6 run --out json=tests/performance/results/recovery-results.json tests/performance/performance-test.js
```

Do not paste these commands as one batch. Proceed only after reviewing the previous run and checking the Part 4 stop conditions. Only loopback HTTP or an explicitly configured HTTPS staging origin is accepted, redirects are disabled, and stress is capped at 10 read-only VUs. These guardrails do not grant permission to test an external service. The local fixture does not forward traffic to Supabase; live workloads remain pending staging approval.

## Part 7 — Record and analyze performance metrics

### Task 7.1 — Record the results

**Status:** Baseline, expected load, and controlled stress have not been run against the application. The VU row shows planned settings only. The local fixture smoke is evidence that the script runs, not a source of application performance measurements. “Not Available” means no run produced that metric; “Not Monitored” means no resource telemetry was collected.

| Performance metric | Baseline | Expected Load | Stress |
|---|---|---|---|
| Virtual users | Planned: 1 staff reader | Planned: 4 staff readers + 1 resident writer | Planned: 4 → 7 → 10 staff readers |
| Actual test duration | Not Available | Not Available | Not Available |
| Total HTTP requests | Not Available | Not Available | Not Available |
| Successful requests | Not Available | Not Available | Not Available |
| Failed requests | Not Available | Not Available | Not Available |
| Average response time (ms) | Not Available | Not Available | Not Available |
| Minimum response time (ms) | Not Available | Not Available | Not Available |
| Maximum response time (ms) | Not Available | Not Available | Not Available |
| p50 response time (ms) | Not Available | Not Available | Not Available |
| p95 response time (ms) | Not Available | Not Available | Not Available |
| p99 response time (ms) | Not Available | Not Available | Not Available |
| Throughput (requests/sec) | Not Available | Not Available | Not Available |
| HTTP error rate | Not Available | Not Available | Not Available |
| Business correctness checks | Not Available | Not Available | Not Available |
| CPU utilization observations | Not Monitored | Not Monitored | Not Monitored |
| Memory utilization observations | Not Monitored | Not Monitored | Not Monitored |
| Database observations | Not Monitored | Not Monitored | Not Monitored |
| Threshold status | Not Available — no baseline run | Not Available — thresholds not evaluated | Not Available — no stress run |

**How to record and compare results after execution:**

- Use the k6 run summary and raw JSON from Part 6. Record actual elapsed time and `http_reqs` count/rate; for comparisons within the expected-load steady phase or a stress plateau, count only requests in that window and divide by that window's observed duration.
- Use `lab_rpc_ms` for response times (`med` is p50), `lab_http_failure` for successful/failed counts and error rate (this script expects HTTP 200), and `lab_business_ok` for passed business checks. An HTTP 200 can still fail the business check. Report request counts beside percentiles; p99 is especially unstable with small samples.
- Compare staff queue reads across conditions and stress plateaus using the `operation` and `stage` tags. Report expected-load submissions separately and use the Part 4 thresholds for that phase. Baseline and stress are observational, not expected-load threshold verdicts. Keep smoke/recovery workflow timing separate from RPC percentiles.
- Collect CPU and memory separately for the load generator and application host where available. Use authorized Supabase monitoring for database observations, and leave unavailable telemetry marked “Not Monitored.” No latency comparison, throughput conclusion, or pass/fail judgment is supported until the staging runs are complete.

### Task 7.2 — Visualize performance results

After the staging tests are complete, attach the lab PDF and the measured Task 7.1 table or k6 results to Gemini or ChatGPT, then paste this prompt:

```text
Add two comparative bar charts and one line graph under “Task 7.2 — Visualize performance results” in the attached A.L.I.S.T.O. Lab 10 PDF. Use only measured application results from Task 7.1 or the attached k6 output. Preserve the rest of the report.

1. Response Time by Workload: grouped bars for average and p95 response times, in milliseconds. Include a legend.
2. Throughput by Workload: one bar per workload, in requests per second.
3. HTTP Error Rate by Workload: a line graph with a marker at each measured workload. Use HTTP error rate (%) on the y-axis and convert ratios to percentages if needed (0.01 = 1%). Connect adjacent measured points only. If the error rate rises under stress, describe it as a possible reliability or capacity issue, not proof of a specific cause. If it does not rise, describe the observed trend instead.

For every chart, order the x-axis Baseline, Expected Load, Controlled Stress. Start the y-axis at zero. Label measured bars and line markers with their values and add a one-sentence caption describing what the data shows. Use readable fonts and contrasting colors suitable for print. For a like-for-like comparison, use only staff queue reads across all three conditions, excluding warm-up ramps, and identify which stress plateau is shown. Do not mix resident submissions into only one workload's bars.

Never use fictional examples, fixture smoke timings, or planned workload settings as measured performance. Do not plot missing data as zero. If some values are missing, mark those positions “Not Available” and leave a gap in the line rather than interpolating. If no staging measurements are available, insert the note “Charts pending: staging performance tests not yet run” instead of drawing charts.

Return the updated PDF with charts embedded. If you cannot edit the PDF, provide high-resolution PNG or SVG charts, their captions, and insertion locations, or the pending note if no measurements exist. Do not return charting code alone.
```

## Part 8 — Identify performance bottlenecks

### Task 8.1 — Investigate potential causes

**No application bottleneck has been confirmed.** The local fixture smoke passed, but it did not exercise Supabase, render the browser UI, or call Cloudinary or the ML service. Use the following signals to investigate once the staging runs produce data. These signals have not been observed in a staging test.

| Observation to look for | Possible cause | Additional evidence needed |
|---|---|---|
| Queue-read p95 rises and response bodies grow as the barangay's report history grows. | More rows to read, sort, serialize, and transfer. | k6 timing by operation; response bytes and row counts; Supabase query timings and a staging execution plan for the feed query. |
| Staff-read throughput plateaus between stress stages while p95 or errors rise. | Database connection pressure, compute saturation, or provider limits. The test's 5-second think time also limits requests per VU, so throughput alone does not establish saturation. | Compare only steady plateaus. Check per-VU request rates, HTTP status codes, database connection activity, CPU and memory where available, and load-generator utilization. |
| Submission slows while queue-read time stays stable. | Contention or extra processing on the write path rather than a general API slowdown. | Submission timings, database wait or lock information, and concurrent write counts. |
| Queue RPC is fast but the dashboard still appears slowly. | Additional evidence-link requests, photo loading, or browser rendering rather than RPC execution. | Browser Network waterfall and Performance trace. Compare a queue with and without evidence photos using the same report count. |
| Photo loading or duplicate suggestions are slow while baseline RPCs remain healthy. | Storage bandwidth, upstream service latency, or ML computation. | Run separate scenarios for media and duplicate checks; compare request timings, dependency logs, and timeout or fallback events. |

### Task 8.2 — Bottleneck analysis

| Identified issue | Supporting evidence | Suspected cause | Affected component | Proposed improvement |
|---|---|---|---|---|
| **Candidate:** Staff feed may grow more expensive with report history. | `official_reports()` returns barangay-scoped rows ordered by submission time, including related staff and evidence metadata. The client calls it without pagination. This is code evidence, not a measured slowdown. | Reading, sorting, or transferring more rows than the verification screen needs. | Supabase PostgreSQL, HTTP API, and dashboard. | Measure response size, row count, and execution time first. If confirmed, paginate or narrow the queue response and check whether the query plan justifies an index. Preserve barangay access rules. |
| **Candidate:** Evidence photos may delay the ready-to-review screen. | The report mapper can request signed links for reports with evidence, and the private flow can request additional links. k6's `official_reports` call does not measure those browser requests. | Extra storage round trips, photo transfer, or rendering work after the feed arrives. | Client, photo-link API, and storage. | Profile the browser waterfall. If link or image work dominates, defer evidence loading until a report is opened, or batch where the API supports it. Verify image sizing and remeasure queue and detail load separately. |
| **Candidate:** Duplicate suggestions may delay review without slowing the queue itself. | The dashboard requests `/api/duplicates`; the backend calls a separate service and falls back to nearby suggestions when the ML request fails. This path is outside the baseline. | Upstream network latency or scoring time on eligible candidates. | Node.js API, Python ML service, and verification UI. | Measure the proxy and ML time separately using a controlled candidate set. If confirmed, reduce repeated checks for unchanged inputs or tune candidate filtering without bypassing staff review. |

Do not report these candidates as confirmed issues. Prioritize them only after staging evidence identifies where time is spent, then repeat the same workload on the same dataset to verify any improvement.

## Part 9 — Improve and retest the application

### Task 9.1 — Identify appropriate improvements

| Area | Potential improvement | When to pursue it |
|---|---|---|
| Database | Inspect the staff feed query plan under a representative report dataset. Add or adjust an index only if the plan shows that filtering or ordering is expensive. | Queue latency rises with dataset size and database execution accounts for a meaningful share of it. |
| API communication and application logic | Add a paginated, verification-specific feed with only the fields needed for list rows. Keep the report-detail view available separately. | The queue returns substantially more rows or fields than the screen needs. |
| Frontend and external dependencies | Defer evidence link and image loading until staff open a report; batch requests where supported and respect private link expiration. | The browser waterfall shows photo or link requests delaying queue usability after the feed returns. |
| Middleware and reliability | Track duplicate-proxy and upstream timings separately. Preserve timeouts and the nearby-suggestion fallback; avoid retrying requests after the review context changes. | Logs show slow upstream calls or repeated requests during report review. |
| AI processing | Avoid evaluating identical report and candidate inputs repeatedly within the same authorized review context. | Traces confirm repeated scoring requests; verify that edits and candidate changes invalidate previous results. |

### Task 9.2 — Evidence-based improvement and retest procedure

**Status: proposed, not implemented or retested.** Part 8 found an unpaginated staff-feed path in source code, but no staging run has measured its impact. The fixture smoke does not justify changing a production query or reporting a performance gain.

**Selected proposal:** If baseline evidence confirms that feed size is a material cost, add a dedicated paginated RPC for the staff verification queue. Return a compact first page of reviewable reports, ordered by submission timestamp and report ID for stable paging, with a way to load subsequent pages. Keep staff authorization and barangay scope intact. Keep the existing `official_reports` behavior for other consumers unless those screens are deliberately migrated and verified.

**Expected benefit:** A smaller response and fewer rows to render could reduce initial queue latency and browser work on larger datasets. Additional pages require extra requests, so measure both first-page speed and the cost of finding a report beyond the first page. No improvement percentage is claimed.

**Validation procedure:**

1. Capture the original queue-read baseline, expected-load and controlled-stress results on approved staging. Record response bytes, rows returned, average and p95 latency, throughput, HTTP failures, and business checks. If permitted, inspect the query plan to distinguish database time from transfer and rendering time.
2. If the data supports the proposal, implement the dedicated RPC and queue changes on a separate evaluation revision. Adapt the k6 queue check to the paginated response. Use the same seeded recent reference for the first-page comparison, and test an older reference separately to verify pagination. Do not compare a full-feed scan to a first-page fetch as if they completed the same amount of work; report them as different operations.
3. Repeat the same Part 4 workloads using the same starting dataset, staff/resident roles, device, environment, pacing, and monitoring. Record both revisions and rerun the smoke and recovery checks. Confirm that a new resident report reaches the staff queue, paging has no gaps or duplicates on the fixed test dataset, and staff cannot access another barangay's records.
4. Compare the application-level time to a usable verification queue, response bytes, and per-operation timings before and after. Report whether the improvement reduced the relevant cost while meeting the Part 4 thresholds and preserving correctness. If the results are inconclusive, report that outcome rather than claiming a win.

### Task 9.3 — Conduct a comparable retest

**Status: not run.** Neither the original staging test nor the proposed queue improvement has been completed. The fictional example values in the lab instructions are not A.L.I.S.T.O. results.

When an improvement is ready, repeat each original workload on the before and after revisions using the same VU counts, duration, ramp and steady-state windows, think time, staging environment, starting dataset, role permissions, and metric definitions. Record the exact revisions and reset the test dataset between runs. For the pagination proposal, compare the same user-visible result (for example, time until the first page of the queue is usable) and report old and new RPC timings separately. Do not treat a smaller page response as equivalent to retrieving the entire feed.

#### Actual retest results

| Performance metric | Before improvement | After improvement | Observed change |
|---|---|---|---|
| Average response time (ms) | Not Available | Not Available | Not calculated |
| p95 response time (ms) | Not Available | Not Available | Not calculated |
| Throughput (requests/sec) | Not Available | Not Available | Not calculated |
| Error rate (%) | Not Available | Not Available | Not calculated |
| Business correctness checks (% and count) | Not Available | Not Available | Not calculated |
| Resource utilization (CPU, memory, database) | Not Monitored | Not Monitored | Not calculated |

Once both runs are available, fill in a separate table for each workload or operation being compared. For response times, calculate **reduction (%) = (before − after) ÷ before × 100**. A positive result is a reduction; a negative result is a slowdown. For throughput, use **change (%) = (after − before) ÷ before × 100**. If the before value is zero, report the absolute change instead. For error and correctness rates, report percentage-point differences and include the underlying request or check counts.

#### Before-and-after chart prompt for the PDF

```text
Under “Task 9.3 — Conduct a comparable retest” in the A.L.I.S.T.O. Lab 10 PDF, create a horizontal bar chart titled “Before and After — p95 Response Time.” Use only measured before and after p95 values for the same operation and workload. Draw two bars on a shared axis starting at zero, labeled Before and After, with both values in milliseconds. Show the observed percentage reduction using (before − after) ÷ before × 100 when the before value is greater than zero. If the result is negative, label it as a slowdown. Do not use the fictional example values or local fixture results. If either measured value is missing, insert “Retest comparison pending: measured before-and-after results are not available” instead of drawing bars. Return the updated PDF or a high-resolution chart with its caption and insertion location.
```

## Part 10 — Analyze and interpret your findings

**Evidence available:** The 40 local automated tests passed. The k6 loopback fixture passed two business checks with zero HTTP failures. Neither result measures live application performance. No approved staging baseline, expected-load, stress, recovery, or before-and-after retest has been run.

### A. Testing environment and design

1. **Why did we select Grafana k6?** It can reproduce the two authenticated Supabase RPC calls, apply separate resident and staff workloads, and measure latency, throughput, HTTP failures, and business correctness. The test is versioned in `tests/performance/performance-test.js`.
2. **How did we determine expected workload?** We chose five virtual users: four staff queue readers and one resident writer. This models a small, read-heavy deployment for the lab; it is a planning assumption, not a demand forecast from real traffic.
3. **What makes the third condition a stress test?** It steps past expected queue demand, from four to seven and then ten staff readers, to look for degradation while respecting a proposed cap. It is read-only, so it stresses staff retrieval, not the write path or the whole application equally.
4. **What are the environment limitations?** The fixture runs on the same Mac as k6 and does not call live Supabase or render a browser UI. An approved staging origin and representative dataset have not been verified. The planned HTTP baseline excludes storage and ML, so it cannot represent those paths or end-user rendering time.

### B. Performance analysis

5. **How did response time change with workload?** Not measured. Compare staff queue latency across baseline, steady expected load, and each stress plateau after running them.
6. **What differences were observed between average and p95?** None can be reported for the live workflow. Average summarizes the typical cost across requests, while p95 shows the threshold within which about 95% of requests finished; report both with sample counts.
7. **How did throughput change across conditions?** Not measured. Compare queue requests per second under matched pacing and exclude ramps from steady comparisons. A plateau alone would not prove saturation because the think-time setting limits request rates.
8. **Were performance requirements met?** Not evaluated. The fixture's passing correctness checks do not establish that the staging application met Part 4's latency, error rate, or correctness requirements.
9. **What happened to the error rate under stress?** Not measured. Record failed and total requests by plateau and distinguish HTTP errors or timeouts from business-check failures.
10. **Did the application recover after stress?** Not tested. Run the post-stress low-load queue probe and one controlled submission, then check latency, errors, and whether the reference appears as pending.

### C. Systems integration analysis

11. **Which integrated components contributed most to performance behavior?** No measured attribution is possible. For the baseline, the main candidates are the client-to-Supabase network path and PostgreSQL feed or submission work. The fixture did not exercise either remote path.
12. **How did middleware and external dependencies affect performance?** Their overhead was not measured. The baseline uses the authenticated Supabase RPC path; the optional evidence and duplicate-check proxy paths add different network hops and should be tested separately rather than attributed to baseline timing.
13. **What evidence supports the suspected bottlenecks?** Source inspection found an unpaginated staff feed and separate calls for evidence links and duplicate suggestions. These explain where extra work could occur, not how much time it costs. Confirm with response sizes, database query plans, and browser or upstream timing traces.
14. **How did the application handle service failures or unexpected responses?** Local automated tests verified that private photo-link failures can leave the report feed available with a warning, and that submission API errors do not silently fall back. The verification UI also has a nearby-suggestions fallback when ML is unavailable, confirmed by code inspection. No live dependency-failure behavior was measured.
15. **Could another technology or integration approach help?** A paginated, verification-specific feed and deferred media loading could reduce data transfer and extra requests without replacing Supabase. Measure the current path first and check that the new path preserves access scope and usability before recommending a technology change.

### D. Continuous improvement

16. **What improvement did we implement or propose?** We proposed a dedicated paginated staff verification feed with a compact list response. The k6 harness was implemented, but it is test tooling, not an application performance optimization. No application optimization was implemented for this lab.
17. **What evidence demonstrates that the improvement was effective?** None yet. A comparable before-and-after retest must show the observed change in queue latency, response bytes, and business checks without weakening permissions or dropping reports.
18. **What additional testing is needed before deployment?** Run the live smoke, baseline, expected load, stress, and recovery tests on authorized staging with representative data. Add a sustained-load test, browser and Android testing under realistic network conditions, dependency failure and recovery checks, and cross-barangay authorization checks. Verify that monitoring can distinguish client load, database activity, and upstream errors.

## Part 11 — Required deliverables

Keep the lab report, executable configuration, and sanitized evidence together in the A.L.I.S.T.O. repository. See the [performance testing directory](../../tests/performance/README.md), [test plan](../../tests/performance/test-plan.md), and [technical analysis](performance-analysis.md). Include the relevant sections and charts in the consolidated technical documentation. The following inventory distinguishes completed documentation and tooling from deliverables that still require live test evidence.

| Deliverable | Required content and repository location | Status |
|---|---|---|
| Performance test plan | Parts 1–4 of this document: environment, workflow, objectives, workload, thresholds, and safety and recovery conditions. | Documented; staging target and workload approval pending. |
| Testing configuration | [`tests/performance/performance-test.js`](../../tests/performance/performance-test.js), [`tests/performance/lab-10-fixture.cjs`](../../tests/performance/lab-10-fixture.cjs), and the run commands in Parts 5–6. | Executable; local smoke validated with Grafana k6 v1.0.0. |
| Raw test evidence | Preserve the actual k6 summaries and raw JSON from Part 6, plus relevant sanitized logs or monitoring screenshots. Identify the phase, tested revision, date, and environment for each artifact. | Local smoke result summarized in Part 5. Live k6 reports and application telemetry have not been collected. |
| Performance results | Task 7.1: baseline, expected-load, and controlled-stress results, with recovery recorded separately in Part 5. | Table prepared; application measurements pending. |
| Performance graphs | Task 7.2: response-time and throughput bar charts, and an HTTP error-rate line graph for the three conditions. | Chart prompt prepared; graphs pending measured data. |
| Bottleneck analysis | Part 8: suspected causes, available code evidence, and measurements needed to confirm each one. | Documented as hypotheses; no confirmed bottleneck. |
| Improvement evaluation | Part 9: paginated staff queue proposal, validation procedure, and before-and-after results table. | Proposal and retest procedure documented; implementation and retest pending. |
| Technical conclusion | Part 10 and the conclusion below: findings, limitations, and recommendations. | Documented based on currently available evidence. |

Use the [step-by-step screenshot checklist](../../tests/performance/evidence/screenshots/README.md) to capture the local fixture now and the staging evidence after approval. It lists the exact screens, filenames, and what to hide. Before submission, check that the final report references the exact tested revision and links to the corresponding evidence. Remove credentials, authorization headers, and real user data from any shared artifacts. Do not substitute loopback fixture metrics for staging results.

**Technical conclusion:** The local automated suite and k6 fixture show that the test tooling can exercise submission and queue visibility with separate resident and staff credentials. They do not establish live latency, throughput, error rate, bottlenecks, or recovery. The next step is to run the approved staging smoke, all three workload conditions, and recovery with a representative dataset. Use those results to decide whether pagination is warranted and, if implemented, verify it with a comparable retest.
