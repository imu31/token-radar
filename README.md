# token-radar

[![Token Radar](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/imu31/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/imu31/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for make.fun's token-radar-01. It reads a frozen DefiLlama snapshot (758 protocols, as of 2026-11-14), fits a Huber log-size curve and a peer token-odds logistic model on the snapshot's own protocols, and ranks 198 pre-token protocols by fitted implied value — the 40 watchlist rows plus 158 early rows below the $50M floor, chosen by fitted value, not by TVL. Each row carries a costed farm plan and an honest FARM / MARGINAL / SKIP verdict, and the dashboard adds a sortable board, a per-protocol detail view, a separate live-token view (24 protocols by market cap), and a model panel that shows the fitted formula, its constants, and its held-out validation. Nothing is hardcoded by protocol name: one function scores every row.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input input/snapshot.json
```

`input/snapshot.json` is the kit's sealed snapshot; it is not committed here. The run needs Node 22 (standard library only, no network) and writes `out/board.json`, `out/data.js`, `out/dashboard/`, `out/screenshots/`, and `out/dossier.json` in about 2 seconds. The output is deterministic: two runs produce byte-identical files.

<sub>Entered on [make.fun](https://make.fun/?ref=t4wzz705&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
