// Node thread adapter for the actual browser Worker module. Only transport and
// local-file fetch are supplied here; inference uses the production handler.
import { parentPort } from "node:worker_threads";
import { readFile } from "node:fs/promises";

let mode = "bad-hash", fetches = 0;
const assetRoot = new URL("../../assets/research-ai/", import.meta.url);
globalThis.fetch = async input => {
  const url = new URL(String(input));
  if (url.protocol !== "file:" || !url.pathname.startsWith(assetRoot.pathname)
      || !["hex-player-policy-v1.json", "hex-player-search-v5.json"].includes(url.pathname.split("/").at(-1))) {
    throw new Error("Unexpected asset URL in isolated Worker test");
  }
  fetches++;
  let bytes = await readFile(url);
  if (mode === "bad-hash" && url.pathname.endsWith("hex-player-search-v5.json")) bytes = Buffer.concat([bytes, Buffer.from(" ")]);
  return new Response(bytes, { status: 200 });
};
globalThis.self = { postMessage: message => parentPort.postMessage(message) };
await import("../../AIWorker.js");
parentPort.on("message", async data => {
  if (data?.fixtureControl === "valid-assets") {
    mode = "valid"; parentPort.postMessage({ fixtureControl: "ready", fetches }); return;
  }
  if (data?.fixtureControl === "fetch-count") {
    parentPort.postMessage({ fixtureControl: "fetch-count", fetches }); return;
  }
  await self.onmessage({ data });
});
parentPort.postMessage({ fixtureControl: "ready" });
