// Solana 1H Bar Paper Sprint (Dec 22)
// Strategy:
// • Keep a rolling history of closes per symbol (max 100 entries).
// • Every 6th bar after the 5th bar we rebalance.
// • Score symbols by recent momentum (6‑bar and 25‑bar) and pick the top 4.
// • Exposure is chosen based on the best score (88 % / 55 % / 28 %).
// • Target per pick is the lesser of exposure/picks of equity or 24 % of equity.
// • Sell any position not in the picks or that exceeds 125 % of its target.
// • Buy up to the target using available cash, respecting weight room, budget, min notional, and impact limits.
// • Orders are limited to max_orders_per_bar and never contain zero amounts.
// • All logic is deterministic – no random or date calls.

import { runBars } from "./vendor/makefun-bars.ts";

// Persistent history of closes per symbol (price = c / 10**price_scale)
const history = new Map<string, number[]>();

interface Order {
  side: "buy" | "sell";
  symbol: string;
  notional_quote_units?: bigint; // for buys
  qty?: bigint; // for sells
  max_slippage_bps: number;
}

runBars({
  async onBatch(state, batch) {
try {
        // helper to find price scale for a symbol
        const priceScale = (sym: string): number => {
          const info = state.hello.symbols.find((s) => s.symbol === sym);
          return info ? info.price_scale : 0;
        };

        // update history with current closes
        for (const bar of batch.bars) {
          const scale = priceScale(bar.symbol);
          const close = Number(bar.c) / 10 ** scale;
          const arr = history.get(bar.symbol) ?? [];
          arr.push(close);
          if (arr.length > 100) arr.shift();
          history.set(bar.symbol, arr);
        }

        if (state.warmingUp) return [] as Order[];

        // ----- Stop‑loss check (applies every batch) -----
        const slOrders: Order[] = [];
        for (const [sym, pos] of state.positions.entries()) {
          const curValue = state.value(sym, pos.qty);
          if (curValue * 100n < pos.cost * 92n) {
            slOrders.push({ side: "sell", symbol: sym, qty: pos.qty, max_slippage_bps: 500 });
          }
        }
        if (slOrders.length > 0) {
          const maxOrders = state.hello.caps.max_orders_per_bar;
          return slOrders.slice(0, maxOrders) as Order[];
        }

        // Only rebalance on specific bars
        if (state.seq < 5 || (state.seq - 5) % 6 !== 0) return [] as Order[];


      // ----- Scoring -----
      const scores: { symbol: string; score: number }[] = [];
      for (const [sym, closes] of history.entries()) {
        if (closes.length < 7) continue;
        const latest = closes[closes.length - 1];
        const mom6 = latest / closes[closes.length - 7] - 1;
        const momLong = closes.length >= 25 ? latest / closes[closes.length - 25] - 1 : mom6;
        const score = 0.7 * mom6 + 0.3 * momLong;
        scores.push({ symbol: sym, score });
      }
      scores.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.symbol < b.symbol ? -1 : 1;
      });
      const picks = scores.slice(0, 4).map((s) => s.symbol);
      const bestScore = scores.length > 0 ? scores[0].score : 0;

      // ----- Exposure -----
      let exposurePct: bigint;
      if (bestScore > 0.005) exposurePct = 88n; // 88%
      else if (bestScore > -0.01) exposurePct = 55n; // 55%
      else exposurePct = 28n; // 28%

      const equity = state.equity; // bigint
      const picksCount = BigInt(picks.length || 1);
      const maxPerPick = (equity * 24n) / 100n; // 24%
      const targetPerPick = minBigInt(
        (equity * exposurePct) / (100n * picksCount),
        maxPerPick,
      );

      const orders: Order[] = [];

      // ----- Sells -----
      for (const [sym, pos] of state.positions.entries()) {
        const qty = pos.qty;
        const curValue = state.value(sym, qty);
        // stop‑loss: value * 100 < cost * 92
        if (curValue * 100n < pos.cost * 92n) {
          orders.push({ side: "sell", symbol: sym, qty, max_slippage_bps: 500 });
          continue;
        }
        // not in picks -> liquidate
        if (!picks.includes(sym)) {
          orders.push({ side: "sell", symbol: sym, qty, max_slippage_bps: 500 });
          continue;
        }
        // overweight -> trim
        if (curValue > (targetPerPick * 5n) / 4n) {
          const excess = curValue - targetPerPick;
          // proportion of qty to sell
          const sellQty = (qty * excess) / curValue;
          if (sellQty > 0n) {
            const sellValue = state.value(sym, sellQty);
            if (sellValue >= 2000000n) {
              orders.push({ side: "sell", symbol: sym, qty: sellQty, max_slippage_bps: 500 });
            }
          }
        }
      }

      // ----- Buys -----
      let budget = (state.cash * 95n) / 100n; // keep 5% buffer
      const minNotional = maxBigInt(2000000n, equity / 200n);
      for (const sym of picks) {
        const pos = state.positions.get(sym);
        const curQty = pos ? pos.qty : 0n;
        const curValue = state.value(sym, curQty);
        let need = targetPerPick - curValue;
        if (need <= 0n) continue;
        // respect weight room
        const room = state.weightRoom(sym);
        if (room < need) need = room;
        // respect remaining budget
        if (budget < need) need = budget;
        if (need < minNotional) continue;
        const impact = state.impactBps(sym, need);
        if (impact !== null && impact > 150n) {
          need = need / 2n;
          if (need < minNotional) continue;
        }
        orders.push({
          side: "buy",
          symbol: sym,
          notional_quote_units: need,
          max_slippage_bps: 500,
        });
        budget -= need;
      }

      // limit to max orders per bar
      const maxOrders = state.hello.caps.max_orders_per_bar;
      return orders.slice(0, maxOrders) as Order[];
    } catch (e) {
      // on any error, emit no orders
      return [] as Order[];
    }
  },
});

// Helper bigint utilities
function minBigInt(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}
function maxBigInt(a: bigint, b: bigint): bigint {
  return a > b ? a : b;
}
