# Late-data v1 launch addendum, 2026-10-23

The parent reviewed the 73.392-second / 448-action bounded calibration and
approved the original fixed 24-trajectory schedule with a 60-minute immutable
absolute budget, conditional on canonical replay and calibration exclusions.
The calibration's 448 transitions and twelve samples passed complete canonical
replay; all four trajectories reached the 112-action cap without natural end.
The unchanged v1 protocol remains the experiment definition. This addendum
records satisfaction of its prelaunch conditions rather than rewriting it.

The final config includes all four calibration episode files as blind negative
filters. This excludes their twelve sampled model observations and, more
conservatively, their four final states. Calibration seeds use base 2026102391;
the new collection uses base 2026102301 and replicas 0-5. The resulting seed
sets are disjoint. Calibration trajectories are neither resumed nor replayed
as new collection episodes. Calibration samples have split `calibration` and
are not approved training inputs or teacher-cost inputs under the current
teacher protocol, which instead reserves designated later train samples.

The v1 launch failure with zero actions, repaired v2 calibration and all old
competitive failures remain preserved. The measured 6.104 actions/second
suggests 16.78 minutes for 6,144 actions only under a linear assumption;
actions 113-256 were unmeasured, so the reviewed 60-minute bound is unchanged.
No extra seeds or silent extension are authorized. A deliberate pause consumes
the same original wall budget. Worker, guard and supervisor independently
enforce bounded execution; the canonical audit also has a separate bounded,
resumable supervisor and per-trajectory durable checkpoints.

Final source/config/index/asset identities and deadline are recorded in the
append-only launch receipt. Later performance experiments may pause collection
at a durable action boundary, and only the dedicated launcher may resume it.
No training labels, fitting, strength promotion or release follow merely from
successful collection.
