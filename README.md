[![make.fun · u-bryanphan-solana-1h-bar-paper-8d67937f](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-8d67937f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-8d67937f)
[![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f/eager-otter-56/u-bryanphan-solana-1h-bar-paper-8d67937f/rank.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-8d67937f/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-8d67937f)
[![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f/eager-otter-56/u-bryanphan-solana-1h-bar-paper-8d67937f/reward.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-8d67937f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-8d67937f)

# Solana 1H Bar Paper Sprint (Dec 22)

This paper‑trading bot runs on the **make.fun** SDK and implements a deterministic momentum‑based strategy for a set of Solana‑based symbols.

**Strategy highlights**
- Keeps a rolling history of closing prices per symbol (max 100 entries).
- Every 6th hour bar after the 5th bar the bot rebalances.
- Scores symbols by 6‑hour and 25‑hour momentum, selects the top 4.
- Exposure (88 % / 55 % / 28 %) is chosen based on the best score.
- Targets up to 24 % of equity per pick, respects weight limits and a minimum notional of 2 000 000 quote‑units.
- Stops losses at a 8 % draw‑down, sells positions not in the picks, and trims overweight holdings.
- Buys are limited by cash, weight room, impact‑bps (< 150), and a 5 % cash buffer.
- All orders are capped by `max_orders_per_bar`.

**Running the bot**
```bash
node main.ts   # reads bars from stdin, writes orders to stdout via the SDK
```
The SDK expects a stream of hourly bar data (JSON) on **stdin** and outputs order JSON on **stdout**. The bot can be used with the `agent-fun/bars-replay/v1` tool for replaying historic data.
