# Browser startup timing diagnostic v2

The unchanged v5 original browser harness completed 112 requests below one
second (maximum 665.8 ms). Its 24 fresh-Worker requests completed, but two
exceeded one second, so `browser-cold-runtime-v5-r1.json` is a **FAIL**.

The slow Hard request reported 650.2 ms inside the search but 871.5 ms between
client receipt of READY and RESULT. That 221.3 ms residual is not evidence that
the search itself ignored its deadline; the original harness cannot locate it.
The slow Ultimate request took 629.7 ms to READY and about 652.2 ms afterward.
Neither failure is cancelled by a later passing run.

`tests/multiplayer-browser-timing.html` is a separate diagnostic page using
`tests/multiplayer-timed-worker.mjs`. The wrapper imports the unchanged real
production Worker, preserves requests that arrive during import, and adds
timestamps to its real READY/RESULT/ERROR messages. It records wrapper startup,
module loading, request dispatch, engine/model setup, search-side elapsed time,
message delivery estimates, resource timing, page visibility and main-thread
long tasks. It changes neither model, rule state, candidates nor search budget.

The wrapper correctness check verifies pre-import and warm requests, exact
single delivery, identity-bound READY ordering, real deterministic legal moves,
finite ordered timestamps and unchanged caller state. Receipt:
`browser-timed-worker-correctness-v1.json`.

```powershell
node web/web前端/tests/verify-multiplayer-timed-worker.mjs <new-receipt.json>
node web/tools/summarize-multiplayer-browser-timing.mjs <raw-browser-report.json> <new-compact-receipt.json>
```

This page adds diagnostic wrapper overhead. Within-Worker durations share one
clock; delivery estimates use `performance.timeOrigin` across contexts and may
include clock precision error. Browser caches are retained. This diagnostic
does not replace the original 112/24 gate, prove universal latency, or establish
playing strength. Production changes require their own verification.

## First observation

`browser-timing-v2-observation-r1.json` completed 24 requests and preserved
seven over-one-second observations (maximum 2236.3 ms). Module import median
was 137.6 ms, with a 1553.5 ms maximum. The largest import delay had individual
resource durations below 51 ms; these timestamps alone do not distinguish
module evaluation, scheduling or other startup delays.

There were also real search-side overruns: Ultimate inference took 782.9 ms and
711.1 ms on two terminal-threat fixtures. Hard's slow request took 1195.1 ms
inside search, with 656.9 ms spent obtaining the fallback; its subsequent full
ranking revalidation has no deadline poll. The pending RootContext experiment
reuses unchanged source nodes and hash order while retaining every native
validation. It is separate from any proposal to change deadline scheduling.
Production Worker wrapping overhead was at most 3.4 ms in these observations;
result delivery estimates reached 82 ms. These findings target optimization,
and do not establish a universal cause for earlier failures.
