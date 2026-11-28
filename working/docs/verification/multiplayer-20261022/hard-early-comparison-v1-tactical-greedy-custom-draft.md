# Custom-start size8 complete greedy-failure draft

Status: **STATIC DRAFT; NOT EXECUTED; NOT ADMITTED**. The companion JSON is the complete hand-authored expected-state source. It is a synthetic custom-start tactical example, with no claim of natural reachability. It does not replace the fixed eight-state size15 screen, default-start long-teacher calibration, strength testing, timing evidence, training or adoption.

No game module, constructor, action, legal enumerator, scorer, search, rollout or geometry generator was invoked. Native hash strings were prepared only by JSON serialization of complete fixed literal tables. Existing size6/size9 evidence is unchanged.

## Input and complete root domain

The board is territory-v3, triangle size8 (36 points), with roots BLACK00, WHITE22 and PURPLE41. Here 20 means coordinate (2,0).

- BLACK NODE: 00,01,02,03,04,05,06,07,30,33,34.
- BLACK LINE: 10,20,31,32.
- WHITE NODE: 11,12,13,14,15,16,21,22,23,24,25.
- PURPLE NODE: 41,42,43,51,52,61,70.
- EMPTY: 40,50,60.

Every source same-color visible collinear pair has an explicit edge: BLACK32, WHITE35, PURPLE15. All stored segments have correct occupation and all pieces are root-connected. BLACK's x0 column contributes all 28 pair edges; its far x3 column contributes 3, and 00|30 connects them. WHITE has complete x1/x2 column pairs and both five-edge horizontal/diagonal sets. PURPLE has all 15 visible pairs. No missing-edge or incomplete-crawl construction is used.

BLACK's complete MOVE domain is **D20, G60**, plus legal PASS. The other two empty points40/50 are protected by P41, and lines31/32 are protected targets. Upgrading own line10 fails the adjacent-node rule. D20 is legal because its only adjacent B NODE30 has no existing adjacent B NODE; G60 connects along y0.

## Complete actual continuations

| Root | Actual MOVE continuation | Natural terminal areas B/W/P | BLACK result |
|---|---|---|---|
| D20 | W/P automatically skip; B60; W automatically skips; P40 | 15 / 11 / 10 | Win |
| D20, alternative P reply | Same prefix; P50 | 15 / 11 / 9 | Win |
| G60 | W20; P30 | 8 / 12 / 11 | Loss |
| PASS | W20; P30 | 8 / 12 / 11 | Loss |

The root action is followed by **two actual response actions** on each branch. Automatic skips are not rollout plies. At the last position all three complete MOVE domains are empty, so three native automatic skips finish the game. No scripted PASS suffix is used.

After D20, WHITE cannot cut the promoted NODE and PURPLE has no MOVE. BLACK is therefore next with unique60. After B60, WHITE again has no MOVE; PURPLE has exactly the enemy-line attacks40/50. Both attacks remove only BLACK's new extension, preserving the original 15 occupied points. P40 later crawls to70 and fills50/60; P50 crawls to70 and fills only60, leaving40 empty. That last empty point touches B/P, so gives neither player additional area.

After G or PASS, WHITE's unique20 severs BLACK's root bridge. Only BLACK's eight x0 NODEs survive. Current PURPLE has unique30, which connects to70 and fills40/50/60. A crucial noncurrent-domain detail is preserved: **WHITE still has MOVE60 immediately after W20**, but PURPLE's actual30 occupies its path before WHITE can play it. After P30, WHITE60 is blocked.

P's alternative empty candidates after W20 are exhausted by root protection and adjacency:10 is B protected;31/32 are W protected;33 has adjacent42/43;34 touches43, which already has adjacent P NODEs;40 touches41, which already has adjacent P NODEs;50 has adjacent41/51;60 has adjacent51/61/70.

## Complete h0 comparison, not a D/G subset

The heuristic uses S=15n+8c+20r and exponential multiplier25/4644 at N36. The only source empty component is40/50/60, touching B/P and no WHITE.

| Root | B (n,c,r) | W (n,c,r) | P (n,c,r) | S(B/W/P) |
|---|---|---|---|---|
| D | 12,15,18 | 11,11,11 | 7,7,10 | 660 / 473 / 361 |
| G | 12,18,18 | 11,11,11 | 7,7,7 | 684 / 473 / 301 |
| PASS | 11,15,18 | 11,11,11 | 7,7,10 | 645 / 473 / 361 |

All three h0 successors are nonterminal. The JSON contains the strict hand-derived rational/Taylor certificate:

- vD < 91/141.
- vG > 15/22.
- vG-vD > 113/3102 > 1/50.
- vPASS < vD.

Thus a completed full-root h0 comparison selects **G from any legal anchor** at minimumImprovement=.02. This is not a timed-selection observation or a deadline guarantee.

The actual rollout values are D=1, G=0, PASS=0. All actual terminal margins use the strongest opponent: D's two leaves both have (15-11)/36=1/9; G/PASS have (8-12)/36=-1/9. A completed h>=2 rollout therefore selects D from any legal anchor. The candidate h12/h24 phases reach these same natural terminals.

## Real default-policy P reply

Size8 takes the three-player-policy-v1 / interruptible-original-linear route; V4's supported sizes are5/7/9. The JSON records the complete 16 rational features for P40 and P50 and the three corresponding native-metric tables.

The V1 linear score difference is

    score(P40)-score(P50)
      = (w[1]+w[4]+w[5]+w[9]-w[14])/36
      > (.61+.91+1.31+.61-.20)/36 = .09 > 0.

Consequently the actual bound V1 response selects40. The50 branch is retained as a complete alternative and also wins for BLACK. This is an independent source-level feature/score proof, not an observed Runtime action trace.

## Literal state and history contract

The JSON holds 11 complete state records, each with full occupied triples, complete explicit edge arrays, all empty points, controls, complete MOVE domains for every player, areas, winners and a fixed hash reference. One dictionary stores the literal native hash strings; ordered history references avoid duplicating large strings.

MOVE history uses the next seat **before** auto-skips. D20 appends a WHITE hash even though the current actor returns to BLACK with skips2. The following B60 also appends a WHITE hash although the actual actor becomes PURPLE with skips1. Every terminal P action appends a BLACK hash while the terminal current player is PURPLE with skips3. PASS appends no hash and does not increase turnCount or territoryStateRevision.

The source has revision0/turn0. D/G terminal leaves have revision3/turn3 and four history entries. The PASS leaf has revision3/turn2 and three history entries. G/PASS losing leaves have identical physical grids and edges but different histories/counters.

## Remaining boundary

Independent hand review has closed geometry, protection, connectivity, complete domains, natural endpoints, h0 inequalities and the V1 P40 preference. Final literal-file review and any future native checker execution remain distinct. This draft alone authorizes no execution, timed screen, adoption, training, deployment or claim that the user's multiplayer AI request is complete.
