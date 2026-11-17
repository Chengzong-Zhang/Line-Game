// Isolated native browser Worker + real GameController witnesses. Not the Vue app.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { chromium } from "../../wechat/minigame/node_modules/playwright-core/index.mjs";
import { GameEngine } from "../web前端/GameEngine.js?v=20261029-unified-r1";
import { serializeEngineState } from "../web前端/AIStateProtocol.js?v=20261029-unified-r1";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const FRONT = path.join(ROOT, "web", "web前端");
const parsed = parseArgs({
  options: { output: { type: "string" }, screenshots: { type: "string" } },
});
const OUTPUT = path.resolve(
  parsed.values.output ??
    path.join(
      ROOT,
      "working/docs/verification/ai-root-cause-20261117/native-browser-results.json",
    ),
);
const SCREENSHOTS = path.resolve(
  parsed.values.screenshots ??
    path.join(
      ROOT,
      "working/tmp/ai-root-cause-20261117/browser",
      path.basename(OUTPUT, path.extname(OUTPUT)),
    ),
);
const deadline = Date.now() + 80_000,
  started = Date.now();
const hash = (x) => createHash("sha256").update(x).digest("hex");
const shaJson = (x) => hash(JSON.stringify(x));
const report = {
  task: "native-ai-pass-browser-witnesses",
  status: "RUNNING",
  scope:
    "isolated real Chrome page, native module Worker and GameController; not Vue scheduling or full-app acceptance",
  browserProfile:
    "isolated temporary context, no user browser profile or credentials",
  cases: [],
  servedHashes: {},
  errors: [],
};
try {
  await fs.access(OUTPUT);
  throw Error(`Refusing to overwrite ${OUTPUT}`);
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
let fixtures = [];
const critical = [
  "AIWorker.js",
  "ExactEndgame.js",
  "GameEngine.js",
  "AIEngine.js",
  "AIStateProtocol.js",
  "GameController.js",
  "LocalAIWorkerFactory.js",
  "MultiplayerHardWorkerEntry.js",
  "MultiplayerHardWorkerRuntime.js",
  "MultiplayerHardRuntime.js",
];
const mime = {
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};
const html =
  '<!doctype html><html lang="zh"><meta charset="utf-8"><title>AI native Worker acceptance</title><style>body{font-family:sans-serif}#frame{width:900px;height:650px}canvas{width:100%;height:100%}</style><h1>AI native Worker acceptance</h1><p id="status">等待测试</p><div id="frame"><canvas id="board"></canvas></div></html>';
function server() {
  return http.createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(
        new URL(req.url, "http://127.0.0.1").pathname,
      );
      if (pathname === "/__native_acceptance__") {
        res
          .writeHead(200, {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "no-store",
          })
          .end(html);
        return;
      }
      if (pathname === "/favicon.ico") {
        res.writeHead(204).end();
        return;
      }
      const target = path.resolve(FRONT, pathname.replace(/^\/+/, ""));
      if (!target.startsWith(FRONT + path.sep)) {
        res.writeHead(403).end();
        return;
      }
      const bytes = await fs.readFile(target),
        key = path.relative(FRONT, target).replaceAll("\\", "/"),
        h = hash(bytes);
      if (report.servedHashes[key] && report.servedHashes[key] !== h)
        report.errors.push(`asset changed while serving: ${key}`);
      report.servedHashes[key] = h;
      res
        .writeHead(200, {
          "content-type":
            mime[path.extname(target).toLowerCase()] ??
            "application/octet-stream",
          "cache-control": "no-store",
        })
        .end(bytes);
    } catch (e) {
      res.writeHead(404).end();
      report.errors.push(`HTTP ${req.url}: ${e.code ?? e.message}`);
    }
  });
}
async function bounded(promise, label, maxMs) {
  const ms = Math.min(maxMs, deadline - Date.now());
  if (ms <= 0) throw Error(`deadline before ${label}`);
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(Error(`${label} timed out at ${ms}ms`)),
        ms,
      );
    }),
  ]).finally(() => clearTimeout(timer));
}

async function runCase(browser, url, fixture) {
  const row = { id: fixture.id, status: "RUNNING", scope: report.scope };
  report.cases.push(row);
  const context = await bounded(
    browser.newContext({
      viewport: { width: 1200, height: 850 },
      locale: "zh-CN",
    }),
    "create context",
    10000,
  );
  const page = await context.newPage();
  row.pageErrors = [];
  row.consoleErrors = [];
  row.failedRequests = [];
  page.on("pageerror", (e) => row.pageErrors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") row.consoleErrors.push(m.text());
  });
  page.on("requestfailed", (r) =>
    row.failedRequests.push({ url: r.url(), error: r.failure()?.errorText }),
  );
  try {
    await bounded(
      page.goto(url, { waitUntil: "load" }),
      "open isolated fixture",
      10000,
    );
    row.execution = await bounded(
      page.evaluate(async (fixture) => {
        const { GameController } = await import(
          "/GameController.js?v=20261029-unified-r1"
        );
        const protocol = await import(
          "/AIStateProtocol.js?v=20261029-unified-r1"
        );
        const factory = await import(
          "/LocalAIWorkerFactory.js?v=20261029-unified-r1"
        );
        const expected = fixture.state,
          s = fixture.state;
        const settings = {
          gridSize: s.gridSize,
          playerCount: s.playerCount,
          boardShape: s.boardShape,
          rulesVersion: s.rulesVersion,
          startPlayer: s.startPlayer,
          protectionRule: s.protectionRule ?? "symmetric-v1",
          rootMode: s.rootMode,
          rootRulesVersion: s.rootRulesVersion,
          initialRoots: s.initialRoots,
          ...(s.initialPositions
            ? { initialPositions: s.initialPositions }
            : {}),
          ...(s.turnOrder ? { turnOrder: s.turnOrder } : {}),
          deferTerritoryUpdates: true,
        };
        const feedback = [];
        const controller = new GameController(
          document.querySelector("#board"),
          { engine: settings, onActionFeedback: (a) => feedback.push(a) },
        );
        const g = controller.engine;
        g._isReplayingBatch = true;
        let replayed = 0;
        const ensure = (cond, msg) => {
          if (!cond) throw Error(msg);
        };
        try {
          for (const step of fixture.prefix) {
            ensure(
              !step.actor || g.currentPlayer === step.actor,
              `prefix ${replayed}: wrong actor ${g.currentPlayer}`,
            );
            const result =
              step.point === null ? g.skipTurn() : g.playMove(step.point);
            ensure(result.success, `prefix ${replayed}: ${result.reason}`);
            replayed++;
          }
          g._isReplayingBatch = false;
          controller.init();
          const input = protocol.serializeEngineState(g);
          ensure(
            JSON.stringify(input) === JSON.stringify(expected),
            "replay full serialized state differs from frozen input",
          );
          const requestBefore = JSON.stringify(input),
            engineBefore = JSON.stringify(protocol.serializeEngineState(g));
          const profile =
            fixture.id === "004-duel"
              ? { strategy: "minimax", depth: 2 }
              : { strategy: "multiplayer", modelId: "multiplayer-hard-v1" };
          const route = factory.localAIWorkerRoute(g, [profile]);
          const expectedRoute =
            fixture.id === "004-duel"
              ? "ordinary"
              : fixture.id === "02-hard-explicit"
                ? "native-hard-source-turn-order"
                : "native-hard-source";
          const expectedWorker =
            fixture.id === "004-duel"
              ? "/AIWorker.js"
              : "/MultiplayerHardWorkerEntry.js";
          ensure(
            route.kind === expectedRoute,
            `unexpected route ${route.kind}`,
          );
          ensure(
            new URL(route.url.href).pathname.endsWith(expectedWorker),
            `unexpected worker entry ${route.url.href}`,
          );
          const requestId = `native-browser-${fixture.id}`,
            identity = protocol.captureWorkerRequest(g, requestId);
          const request = {
            type: "COMPUTE",
            requestId,
            serializedState: input,
            aiPlayer: g.currentPlayer,
            ...profile,
            topN: 5,
            timeLimitMs: 3000,
            enableProgress: true,
            seed: 20261117,
          };
          const events = [],
            worker = factory.createLocalAIWorker(g, [profile]);
          let final;
          window.__nativePartial = {
            stage: "worker-dispatched",
            route: route.kind,
            workerUrl: route.url.href,
            request,
            replayed,
            events,
          };
          try {
            final = await new Promise((resolve, reject) => {
              const timer = setTimeout(
                () =>
                  reject(Error("Worker final RESULT timeout after 12000ms")),
                12000,
              );
              worker.addEventListener("message", (event) => {
                const data = event.data;
                if (data?.requestId !== requestId) return;
                events.push(data);
                if (data.type === "RESULT") {
                  clearTimeout(timer);
                  resolve(data);
                } else if (data.type === "ERROR") {
                  clearTimeout(timer);
                  reject(Error(`Worker ERROR: ${data.message}`));
                }
              });
              worker.addEventListener("error", (event) => {
                clearTimeout(timer);
                reject(Error(`Worker error: ${event.message}`));
              });
              worker.postMessage(request);
            });
          } finally {
            worker.terminate();
          }
          window.__nativePartial.stage = "final-received";
          window.__nativePartial.final = final;
          ensure(
            JSON.stringify(input) === requestBefore,
            "Worker mutated request object",
          );
          ensure(
            JSON.stringify(protocol.serializeEngineState(g)) === engineBefore,
            "Worker mutated caller complete state",
          );
          ensure(
            protocol.isWorkerResultForRequest(g, identity, final),
            "final RESULT identity rejected",
          );
          ensure(
            final.type === "RESULT" &&
              final.moves?.[0]?.type === "pass" &&
              final.moves[0].point === null,
            "final RESULT did not select explicit PASS",
          );
          const before = {
            state: input,
            requestUnchanged: true,
            engineUnchanged: true,
            resultIdentity: true,
          };
          const applied = controller.skipTurn();
          ensure(
            applied.success,
            `GameController rejected PASS: ${applied.reason}`,
          );
          const after = protocol.serializeEngineState(g),
            outcome = {
              gameOver: g.gameOver,
              currentPlayer: g.currentPlayer,
              consecutiveSkips: g.consecutiveSkips,
              positionRevision: g.positionRevision,
              controllerAction: controller.lastAction,
              feedback: feedback.at(-1) ?? null,
            };
          if (fixture.id !== "004-duel") {
            ensure(g.gameOver, "three-player PASS must terminate");
            outcome.winner = g.getWinner();
            outcome.areas = Object.fromEntries(
              g.activePlayers.map((p) => [p, g.cachedTerritories[p].area]),
            );
            ensure(
              outcome.winner === "BLACK" &&
                JSON.stringify(outcome.areas) ===
                  JSON.stringify({ BLACK: 21, WHITE: 11, PURPLE: 1 }),
              `unexpected terminal ${JSON.stringify(outcome)}`,
            );
          } else {
            ensure(
              !g.gameOver &&
                g.consecutiveSkips === 1 &&
                g.currentPlayer === "WHITE",
              "004 PASS transition did not preserve nonterminal reference",
            );
            ensure(
              final.searchStats?.exactEndgame?.status === "complete" &&
                final.searchStats.exactEndgame.selectedOutcome === 1,
              "missing completed exact winning reference",
            );
            ensure(
              fixture.oracle.actions.find((a) => a.type === "pass")?.outcome ===
                1,
              "missing independent native PASS reference",
            );
          }
          document.querySelector("#status").textContent =
            `${fixture.id}: final PASS accepted`;
          window.__nativePartial.stage = "controller-applied";
          return {
            replayed,
            route: route.kind,
            workerUrl: route.url.href,
            request,
            events,
            final,
            before,
            after,
            outcome,
          };
        } finally {
          controller.destroy();
        }
      }, fixture),
      `${fixture.id} native Worker and controller`,
      22000,
    );
    assert.equal(row.pageErrors.length, 0, JSON.stringify(row.pageErrors));
    assert.equal(
      row.consoleErrors.length,
      0,
      JSON.stringify(row.consoleErrors),
    );
    assert.equal(
      row.failedRequests.length,
      0,
      JSON.stringify(row.failedRequests),
    );
    row.status = "PASS";
  } catch (e) {
    row.status = "FAIL";
    row.error = e?.stack ?? String(e);
    row.partial = await page
      .evaluate(() => window.__nativePartial ?? null)
      .catch(() => null);
    throw e;
  } finally {
    await fs.mkdir(SCREENSHOTS, { recursive: true });
    row.screenshot = path.join(SCREENSHOTS, `${fixture.id}.png`);
    await page.screenshot({ path: row.screenshot }).catch(() => {});
    await context.close();
  }
}
let web, browser;
try {
  const raw02 = JSON.parse(
    await fs.readFile(
      path.join(
        ROOT,
        "working/tmp/ai-root-cause-20261117/native-tactics/02.json",
      ),
      "utf8",
    ),
  );
  const raw004 = JSON.parse(
    await fs.readFile(
      path.join(
        ROOT,
        "working/tmp/ai-root-cause-20261117/oracle/seed-20261117-a/004.json",
      ),
      "utf8",
    ),
  );
  assert.equal(shaJson(raw02.state), raw02.stateHash);
  assert.equal(raw004.result.status, "solved");
  const s = raw02.state,
    implicit = new GameEngine({
      gridSize: s.gridSize,
      playerCount: s.playerCount,
      boardShape: s.boardShape,
      rulesVersion: s.rulesVersion,
      startPlayer: s.startPlayer,
      initialPositions: s.initialPositions,
      initialRoots: s.initialRoots,
      rootMode: s.rootMode,
      rootRulesVersion: s.rootRulesVersion,
      protectionRule: s.protectionRule ?? "symmetric-v1",
      deferTerritoryUpdates: true,
    });
  implicit._isReplayingBatch = true;
  for (const action of raw02.prefix) {
    assert.equal(implicit.currentPlayer, action.actor);
    const r =
      action.point === null
        ? implicit.skipTurn()
        : implicit.playMove(action.point);
    assert.equal(r.success, true, JSON.stringify(r));
  }
  implicit._isReplayingBatch = false;
  const implicitState = serializeEngineState(implicit);
  assert.equal(implicit.explicitTurnOrder, false);
  for (const k of [
    "gridEntries",
    "edges",
    "currentPlayer",
    "consecutiveSkips",
    "roots",
  ])
    assert.deepEqual(
      implicitState[k],
      s[k],
      `implicit legal replay differs in ${k}`,
    );
  assert.notEqual(
    shaJson(implicitState),
    raw02.stateHash,
    "implicit and explicit complete states must have distinct identities",
  );
  fixtures = [
    {
      id: "004-duel",
      state: raw004.state,
      prefix: raw004.prefix,
      oracle: raw004.result,
      expectedHash: shaJson(raw004.state),
    },
    {
      id: "02-hard-explicit",
      state: raw02.state,
      prefix: raw02.prefix,
      expectedHash: raw02.stateHash,
    },
    {
      id: "02-hard-implicit",
      state: implicitState,
      prefix: raw02.prefix,
      expectedHash: shaJson(implicitState),
    },
  ];
  report.inputs = fixtures.map((x) => ({
    id: x.id,
    stateSha256: x.expectedHash,
    prefix: x.prefix,
    oracle: x.oracle ?? null,
  }));
  report.scriptSha256 = hash(await fs.readFile(fileURLToPath(import.meta.url)));
  report.preflightSourceHashes = Object.fromEntries(
    await Promise.all(
      critical.map(async (n) => [
        n,
        hash(await fs.readFile(path.join(FRONT, n))),
      ]),
    ),
  );
  await fs.mkdir(path.dirname(OUTPUT), { recursive: true });
  web = server();
  await bounded(
    new Promise((resolve, reject) => {
      web.once("error", reject);
      web.listen(0, "127.0.0.1", resolve);
    }),
    "listen",
    5000,
  );
  const executablePath =
    process.env.LIFELINE_TEST_BROWSER_EXECUTABLE ||
    "C:/Program Files/Google/Chrome/Application/chrome.exe";
  browser = await bounded(
    chromium.launch({
      executablePath,
      headless: true,
      args: ["--no-proxy-server"],
    }),
    "launch Chrome",
    15000,
  );
  report.browser = browser.version();
  report.executablePath = executablePath;
  const url = `http://127.0.0.1:${web.address().port}/__native_acceptance__`;
  for (const f of fixtures) {
    try {
      await runCase(browser, url, f);
    } catch (e) {
      report.errors.push(`${f.id}: ${e?.message ?? String(e)}`);
    }
  }
  for (const name of critical) {
    const finalHash = hash(await fs.readFile(path.join(FRONT, name)));
    if (finalHash !== report.preflightSourceHashes[name])
      report.errors.push(`source changed during run: ${name}`);
  }
  assert.deepEqual(report.errors, []);
  report.status = "PASS";
} catch (e) {
  report.status = "FAIL";
  report.failure = e?.stack ?? String(e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (web?.listening) await new Promise((resolve) => web.close(resolve));
  report.elapsedMs = Date.now() - started;
  await fs.mkdir(path.dirname(OUTPUT), { recursive: true });
  await fs.writeFile(OUTPUT, JSON.stringify(report, null, 2) + "\n", {
    encoding: "utf8",
    flag: "wx",
  });
}
console.log(
  JSON.stringify({
    status: report.status,
    cases: report.cases.map((c) => ({ id: c.id, status: c.status })),
    elapsedMs: report.elapsedMs,
    output: OUTPUT,
  }),
);
