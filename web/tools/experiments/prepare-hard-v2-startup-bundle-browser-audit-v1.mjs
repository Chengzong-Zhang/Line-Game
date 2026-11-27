// Derive the bundle audit while retaining every original native legality,
// fixed-pool coverage and creation-to-RESULT arithmetic check.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const original=resolve('web/tools/experiments/audit-hard-v2-startup-browser-v1.generated.mjs');
const output=resolve('web/tools/experiments/audit-hard-v2-startup-bundle-browser-v1.generated.mjs');
let source=await readFile(original,'utf8');
const change=(a,b)=>{assert.equal(source.split(a).length,2);source=source.replace(a,b);};
change('// Derived from audit-hard-v2-browser-v1.mjs: same independent native legality, plus explicit startup entry and lifecycle checks.',
 '// Derived from startup-browser-v1: same independent native legality, lifecycle, complete 40-case coverage and latency arithmetic, plus single-file bundle provenance.');
change('[rootName,outputName]=process.argv.slice(2);assert(rootName&&outputName);',
 '[rootName,outputName,nodeReportName]=process.argv.slice(2);assert(rootName&&outputName&&nodeReportName);');
change("assert.equal(sources['worker-original-bytes'],prep.originalWorkerRef.sha256);",
 `assert.equal(sources['worker-original-bytes'],prep.originalWorkerRef.sha256);
assert.equal(prep.bundle.parentIdentity,'69dfc6663a62cef96411c77cf2d4ec08c6d1e8499944795c930d2fb786da088f');
assert.equal(prep.bundle.algorithmAndBudgetChanged,false);assert.equal(prep.bundle.tool.version,'0.25.12');
assert.equal(prep.bundle.inputSources.length,19);
for(const row of prep.bundle.inputSources)assert.equal(await hash(row.path),row.sha256);
for(const row of[prep.bundle.tool.package,prep.bundle.tool.lock,prep.bundle.tool.binary,prep.bundle.metadataRef])assert.equal(await hash(row.path),row.sha256);
const nodeReportPath=resolve(nodeReportName),nodeReport=await plain(nodeReportPath);
assert.equal(nodeReport.schema,'lifeline-hard-v2-startup-bundle-node-v1');
assert.equal(nodeReport.status,'PASS_BUNDLE_SOURCE_MAP_RESOURCE_SPECS_AND_EARLY_MESSAGES');
assert.equal(nodeReport.preparationIdentity,identity);assert.equal(nodeReport.bundleSha256,sources['startup-bundle']);
assert.equal(nodeReport.sourceMapSha256,sources['startup-bundle-map']);assert.equal(nodeReport.contexts.length,20);
assert.equal(await hash(nodeReport.command[1]),nodeReport.verifierSha256);
const nodeVerification={path:nodeReportPath,sha256:await hash(nodeReportPath),status:nodeReport.status,checks:nodeReport.checks};`);
change("r.startupImplementation,'minimal-dependencies-explicit-queue-v1'",
 "r.startupImplementation,'single-file-canonical-module-graph-v1'");
change("schema:'lifeline-hard-v2-startup-browser-independent-audit-v1'",
 "schema:'lifeline-hard-v2-startup-bundle-browser-independent-audit-v1'");
change("startupBootstrapSha256:sources['startup-worker'],newWorkerEntry:true,",
 "startupBootstrapSha256:sources['startup-worker'],bundleSha256:sources['startup-bundle'],sourceMapSha256:sources['startup-bundle-map'],entrySha256:sources['startup-bundle-entry'],bundleTool:prep.bundle.tool,nodeVerification,newWorkerEntry:true,");
change('Real desktop browser with new startup bootstrap around unchanged AIWorker bytes and the reverse-derived Hard factory; not a production difficulty integration or full interactive game.',
 'Real desktop browser running one emitted static bundle from pinned original AIWorker input, minimal resource loader and reverse-derived Hard factory; not a production difficulty integration or full interactive game.');
await writeFile(output,source,{flag:'wx'});console.log(output);
