# Performance graphs

Save exported charts in this folder. The [Lab 10 report](../../../../docs/performance/lab-10-answer.md) includes the same visualization requirements in Tasks 7.2 and 9.3. For the system dependency diagram, use the separate copy-paste prompt in Task 3.2.

## Graphics already available

- [`workflow.svg`](workflow.svg): the system-under-test workflow map for Task 3.1. The full lab report also includes a Task 3.1 copy-paste prompt.
- [`performance-charts-pending.svg`](performance-charts-pending.svg): an optional status graphic for Task 7.2 while staging results are missing. It contains no measurements and is not a substitute for the final charts.

## 1. Prepare the inputs

1. After the approved staging tests, fill in Task 7.1 with measured results. Use the **staff queue read** for comparisons across all three workload conditions. Record which stress plateau you selected.
2. Export the report as a PDF and attach it along with the sanitized results table to Gemini or ChatGPT. Do not upload credentials, private URLs, or real user data. The tool does not need repository access.
3. Paste the matching prompt below. If you only have local fixture results, keep the charts pending. The fixture timings and the assignment's example numbers are not application measurements.

## 2. Copy-paste prompt: Task 7.2 performance comparison

```text
Add three graphics to Task 7.2 of my attached A.L.I.S.T.O. Lab 10 PDF. Use only the attached measured staging results. You do not have access to my repository. Keep the rest of the PDF unchanged.

1. Response Time Comparison: grouped BAR CHART. Show average and p95 staff queue response times in milliseconds, with a legend.
2. Throughput Comparison: BAR CHART. Show staff queue requests per second, one bar per workload.
3. HTTP Error Rate Comparison: LINE GRAPH with markers. Show staff queue HTTP failures as a percentage. Convert decimal ratios to percentages, for example 0.01 = 1%. Leave a gap where a measurement is missing. Do not substitute zero.

Use the x-axis order Baseline, Expected Load, Controlled Stress. Start the y-axis at zero, label measured bars and markers, and name the stress plateau used. Compare the same staff queue operation across all three workloads; exclude ramp-up samples, resident writes, and fixture smoke results. Add a one-sentence caption per chart describing the actual trend without asserting an unproven cause.

If all measured values are missing, insert “Charts pending: staging performance tests not yet run” instead. Do not invent values or use the lab's fictional examples. Return the updated PDF with embedded graphics. If PDF editing is unavailable, return high-resolution PNG or SVG exports named response-time-comparison, throughput-comparison, and http-error-rate-comparison, with their captions and insertion locations. Do not return plotting code alone.
```

## 3. Copy-paste prompt: Task 9.3 before-and-after comparison

```text
In Task 9.3 of my attached A.L.I.S.T.O. Lab 10 PDF, create a horizontal bar chart titled “Before and After — p95 Response Time.” Use two bars on the same zero-based axis, Before and After, in milliseconds. Use only the attached measured p95 results from the same operation and workload. Label both values and identify the workload.

If the Before value is greater than zero, show (Before − After) ÷ Before × 100. Label a positive result as a reduction, a negative result as a slowdown, and zero as no change. If either measurement is missing, insert “Retest comparison pending: measured before-and-after results are not available” instead of creating bars. Do not reuse fictional example values or fixture metrics.

Return the updated PDF, or a high-resolution PNG or SVG named p95-before-after with a caption and the insertion location if you cannot edit the PDF.
```

## 4. Check the output

Confirm that the labels and numbers match the source table and that **only Example 3, the error-rate comparison, is a line graph** in Task 7.2. Save the final graphics here and insert them under their corresponding tasks in the PDF.
