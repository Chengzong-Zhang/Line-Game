# Second runtime screen: original gate passes; hard tier still needs improvement

The frozen v2 rollout candidate completed all 32 size-5 games naturally.
Independent canonical replay passed all 2,246 actions, including 35 PASS
actions, model/seat identities and final territory outcomes. There were no
truncated games. `runtime-pilot-v2.json` contains the complete per-count,
per-seat and per-game results; its manifest SHA-256 is
`cb079f4d15219a92fac27e6b6e5ca0acadee701b557bd457dcb9c77427c68548`.

| Challenger / opponents | Games | Total winning share | Mean share |
| --- | ---: | ---: | ---: |
| Easy / medium | 8 | 0.5 | 6.25% |
| Hard / medium | 8 | 1.5 | 18.75% |
| Ultimate / medium | 8 | 4 | 50.00% |
| Ultimate / hard | 8 | 2.5 | 31.25% |

Tied winners split a point. The schedule's reference mean is 23.75%. The
preconfigured `four-tier-development-screen-v1` gate passes: ultimate exceeds
the reference against medium, is not below hard against medium, and exceeds
the reference against hard. This remains a development screen with eight
games per matchup, not proof of mature strength or a monotone four-tier
ranking.

Hard's 18.75% is below the reference. Therefore the larger held-out-size run
remains unstarted by the parent task's decision. The next candidate has a new,
prospectively stricter gate requiring hard against medium to exceed its
reference as well. This does not retroactively change v2's registered gate or
overwrite the failed first-round evidence.

Every measured response was below one second. Maximum times were 16.23 ms
(easy), 92.84 ms (medium), 716.41 ms (hard) and 704.07 ms (ultimate). These are
Node production-runtime decisions on this machine, including simultaneous
browser validation load; they are not an every-position or every-device bound.
The detached supervisor completed in one attempt without recovery.
