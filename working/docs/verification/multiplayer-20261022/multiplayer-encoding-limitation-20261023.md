# Current multiplayer encoding limitation

The frozen multiplayer GNN uses 11 channels inherited from the two-player
representation. `encodeMultiplayerPosition` distinguishes the current player's
nodes, lines and home, but merges the corresponding attributes of all other
players. Its opponent topology relation is the union of all opponent edges.

Consequently, the representation may alias states with different opponent
identities and future turn ownership. As a representational thought experiment,
keep the current player fixed and exchange two opponents' complete ownership
labels, initial-position assignments and edge dictionaries. Own-versus-opponent
occupied cells and the union of opponent edges remain the same; the physical
territory belonging to the next opponent may change. Raw ownership labels are
different. This is an explanation of an information-loss risk, not a verified
pair of reachable game trajectories or a measured strength failure. No artificial
reordering of `activePlayers` is used as evidence of a reachable state.

The current training contract, feature channels, frozen data and model lineage
remain unchanged. Any future identity-aware representation would require a new
versioned data/model contract and separate numerical and playing-strength
evaluation. The present limitation does not establish that this training run
must fail, nor that a larger representation would necessarily improve strength.
