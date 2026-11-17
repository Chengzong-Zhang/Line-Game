# Relation arena independent static review — 2026-11-18

Scope: read-only source review and SHA-256 checks. No search, model, game, browser, recovery test or training was run for this review. No strength or product-admission conclusion follows. No blocking defect was found in the reviewed paths; this is not a proof of correctness.

## Reviewed bytes

| File | SHA-256 |
| --- | --- |
| `web/tools/run-ai-baseline-arena-20261117.mjs` | `4c670a68159c2af69cfedff2af9b4ad72213df686ee0d2e4ddd9ab478d5903f3` |
| `web/tools/verify-ai-baseline-screening-20261118.mjs` | `4e0618924d3f579f76be2d205a266c6d2346b7262f1058ee7169e7224de5ec72` |
| `web/tools/relation-arena-adapter-20261118.mjs` | `1f25a26f4c7760d599e22b905e9811421ae513a16353de752ad08f53410314f8` |
| `web/tools/relation-arena-worker-20261118.mjs` | `a029104482f54abf9b17ed4054d85e4fbabcbfcd5ee46c6a8d69ee5fc29e899d` |
| `web/tools/verify-relation-arena-adapter-20261118.mjs` | `c785e5549cfc7ccbf6ee6568bd1a8287f8f4e7543361ccbc816feb157215c51c` |
| `web/tools/verify-relation-arena-recovery-20261118.mjs` | `e108c0b3003d31381f22441af9ca3bda104b8699052e4252201b0ca9b2e63cc7` |
| `working/docs/verification/high-level-ai-20261117/RELATION-ARENA-DESIGN-20261118.md` | `8ff7d3a1582611a015372bdb0342184eedcbec5612a9001e13ad880026957cbd` |
| `web/tools/prepare-relation-arena-development-20261118.mjs` | `0a8a5d0154b6d1a37d99d4509cc2890a5280e4421b585c8039ce2788fdd030f4` |

## Observations and limits

- The adapter requires the qualified fit receipt, candidate and dataset hashes and identity to agree; compares the declared training-source set and sample hashes with current bytes; and invokes the Python candidate verifier for the canonical seal and tensor checks. These hashes detect drift, not a maliciously fabricated provenance chain.
- The worker reconstructs a native engine from serialized state, calculates current features and legal mask including PASS, and selects the greatest legal logit with lowest native index as tie break. The main process checks the returned identity, actor, state, mask and selected action against the live engine. The decision and replay checks compare captured live state before and after their read-only operations.
- Checkpoint replay verifies native state, legal mask, identity and action legality. It does not recompute logits or independently establish that a stored action was the argmax. A recorded logits hash alone does not establish this either.
- Runner source traversal starts from its own file for every schema, so its unconditional static import of the adapter and that adapter's relative imports are included in the source hashes. The relation worker is explicitly added for v5, where it is used. Existing v4 checkpoints are bound to their old runner and source hashes; resume or historical identity verification requires the original frozen source environment.
- The recovery regression source describes an intentional `--max-new-units` yield followed by resume on two truncated games and tamper checks. It does not by itself establish recovery after a killed process, supervisor restart, natural game completion, or playing strength. The synthetic adapter regression constructs local assets and does not establish qualified-fit provenance.
- The development preparation describes two fixed openings, seat swaps and four opponents, producing 16 planned games. These are development games, not a blind evaluation. Its draft state is `DRAFT_NOT_FROZEN`; no extra approval requirement is inferred from that name.
- Worker timeout and cancellation can wait for the current decision and guard grace; external job supervision remains relevant. Full native rules/history reconstruction is not a claim that the neural encoder itself represents all history. A local parity check on another board size is not evidence of g11 cross-runtime, browser, or device parity.
