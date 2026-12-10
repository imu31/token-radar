// The token radar's model, fitted at run time from the snapshot itself.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a
// ceiling) and adds pre-token protocols below the floor: the early rows the
// radar exists to find. A protocol is pre-token when its index entry records
// no token (no market cap, no CoinGecko id, no symbol); the snapshot's
// live-token protocols are kept apart and shown as the market's own values,
// never mixed into the ranked board.
//
// Implied value is an expected value, fitted from the snapshot's own figures:
//
//   size curve  ln(mcap) ~ b0 + b1*ln(tvl) + b2*growth   (Huber, peers with a
//               market cap above zero; 128 of 758 protocols)
//   base        = exp(b0 + b1*ln(tvl)) * exp(sigma^2 / 2)
//               (lognormal smearing: the mean of a wide distribution, not
//               the median; a constant, so it never changes the ranking)
//   growthMult  = exp(b2 * growth)   (the fitted coefficient, used as-is:
//               shrinking it did not improve held-out RMSE, so v2 drops v1's
//               x0.5 shrink and scores exactly the model it validates)
//   token odds  = sigmoid(c0 + c1*ln(tvl) + c2*age + c3*(listed date unknown)
//               + c4*growth + c5*ln(chains) + chain dummies + c*ln(tvl vs its
//               category's median) + category dummies)   (ridge logistic,
//               lambda 2.0, peers = all 758; target = records a token,
//               gecko_id or symbol present)
//   implied     = round(base * growthMult * odds)
//
// Why age is NOT in the size curve: its coefficient flips sign across
// held-out splits (+1.52 on the time split's train, -0.79 on the TVL split's),
// so it wrecks the size curve out of sample (log-RMSE 3.79 / 3.77 with age,
// 2.22 / 2.89 without). Age still matters — through token odds, where it is
// stable and positive: older protocols are more likely to have launched.
// Both fits are validated held-out twice (a time split and a TVL split) plus
// a 5-fold stratified cross-validation, and the board's ranks carry bootstrap
// ranges (60 resamples, seeded). No protocol name is ever special-cased: one
// function scores every row.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** Fitted size-curve coefficients (Huber log-log regression on mcap>0 peers). */
export interface SizeFit {
  intercept: number;
  ln_tvl: number;
  growth: number;
  sigma: number;
  smear: number;
  peers: number;
}

/** Fitted token-odds coefficients (ridge logistic on all protocols). */
export interface OddsFit {
  intercept: number;
  ln_tvl: number;
  age: number;
  miss_listed: number;
  growth: number;
  ln_chains: number;
  chains: { name: string; coef: number }[];
  rel_tvl: number;
  categories: { name: string; coef: number }[];
  lambda: number;
}

/** One held-out validation: a time split and a TVL split. */
export interface HeldOut {
  split: string;
  train_n: number;
  test_n: number;
  size_rmse_log: number;
  size_test_peers: number;
  odds_auc: number;
  odds_brier: number;
  odds_brier_base: number;
}

/** 5-fold stratified cross-validation on the whole snapshot (seeded shuffle). */
export interface CrossValidation {
  folds: number;
  odds_auc: number;
  odds_brier: number;
  size_rmse_log: number;
  size_test_peers: number;
}

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-3-fitted';

/** How many pre-token protocols below the watchlist floor the early radar carries, by fitted value. */
export const EARLY_ROWS = 158;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** Bootstrap resamples for rank ranges (seeded, deterministic). */
export const BOOTSTRAP_DRAWS = 60;

/** Farmer share of implied value assumed for farm economics (an assumption, not data). */
export const FARMER_SHARE = 0.05;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    size_value_usd: number;
    growth_multiplier: number;
    token_odds: number;
    age_days: number | null;
  };
  rank_lo: number;
  rank_hi: number;
  implied_lo_usd: number;
  implied_hi_usd: number;
  verdict: 'FARM' | 'MARGINAL' | 'SKIP';
  net_per_hour_usd: number;
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with the farm plan from board.json. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  size_value_usd: number;
  growth_multiplier: number;
  token_odds: number;
  rank_lo: number;
  rank_hi: number;
  implied_lo_usd: number;
  implied_hi_usd: number;
  verdict: 'FARM' | 'MARGINAL' | 'SKIP';
  net_per_hour_usd: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  size_fit: SizeFit;
  odds_fit: OddsFit;
  validation: { insample: { auc: number; brier: number }; heldout: HeldOut[]; cv: CrossValidation };
  verdicts: { farm: number; marginal: number; skip: number; farm_cut_usd: number; marginal_cut_usd: number };
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const LOGIT_LAMBDA = 2.0;
/** How many of the most common chains get their own odds dummy. */
const TOP_CHAINS_N = 8;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol records a token (a CoinGecko id or a symbol). */
export function hasToken(p: SnapshotProtocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

// ---------------------------------------------------------------- fitting

/** Solve a small dense linear system by Gauss-Jordan with partial pivoting. */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    const tmp = M[c]!;
    M[c] = M[p]!;
    M[p] = tmp;
    const d = M[c]![c]!;
    if (Math.abs(d) < 1e-12) throw new SnapshotError('fit failed: singular system');
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]! / d;
      for (let k = c; k <= n; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  return M.map((row, i) => row[n]! / row[i]!);
}

/** Weighted least squares for a small design matrix. */
function wls(X: number[][], y: number[], w: number[]): number[] {
  const p = X[0]!.length;
  const A: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const b: number[] = new Array<number>(p).fill(0);
  for (let i = 0; i < X.length; i++) {
    for (let a = 0; a < p; a++) {
      b[a]! += w[i]! * X[i]![a]! * y[i]!;
      for (let c = 0; c < p; c++) A[a]![c]! += w[i]! * X[i]![a]! * X[i]![c]!;
    }
  }
  return solve(A, b);
}

/** Features shared by the size fit: [1, ln tvl, growth]. Age is deliberately NOT
 *  a size feature: its coefficient flips sign across held-out splits (+1.52 /
 *  -0.79), so it wrecks the size curve out of sample. Age acts through odds. */
function sizeFeatures(p: SnapshotProtocol): number[] {
  return [1, Math.log(p.tvl_usd), clamp(p.change_7d ?? 0, -60, 120) / 100];
}

/** Huber regression of ln(mcap) on [1, ln tvl, growth], IRLS with k=1.345 sigma. */
function huberFit(peers: SnapshotProtocol[]): { beta: number[]; sigma: number } {
  const X = peers.map((p) => sizeFeatures(p));
  const y = peers.map((p) => Math.log(p.mcap_usd!));
  let beta = wls(X, y, new Array<number>(peers.length).fill(1));
  for (let it = 0; it < 25; it++) {
    const res = X.map((x, i) => y[i]! - x.reduce((s, v, j) => s + v * beta[j]!, 0));
    const med = median(res);
    const mad = median(res.map((r) => Math.abs(r - med)));
    const sigma = Math.max(1.4826 * mad, 1e-6);
    const k = 1.345 * sigma;
    const w = res.map((r) => (Math.abs(r) <= k ? 1 : k / Math.abs(r)));
    beta = wls(X, y, w);
  }
  const res = X.map((x, i) => y[i]! - x.reduce((s, v, j) => s + v * beta[j]!, 0));
  const sigma = Math.sqrt(res.reduce((s, r) => s + r * r, 0) / res.length);
  return { beta, sigma };
}

/** The big categories (25+ protocols) that get their own odds dummy; the rest are the baseline. */
function bigCategories(protocols: SnapshotProtocol[]): string[] {
  const counts = new Map<string, number>();
  for (const p of protocols) {
    const c = p.category ?? 'null';
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  return [...counts.entries()].filter(([, n]) => n >= 25).map(([c]) => c).sort();
}

/** The most common chains (by protocol count) that get their own odds dummy.
 *  A chain is a snapshot field, not a protocol name — the same rule scores
 *  every row. */
function topChains(protocols: SnapshotProtocol[], n: number): string[] {
  const counts = new Map<string, number>();
  for (const p of protocols) for (const ch of p.chains) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .slice(0, n)
    .map(([c]) => c);
}

/** Median ln(TVL) per category, for the relative-size odds feature. */
function categoryMedianTvl(protocols: SnapshotProtocol[]): Record<string, number> {
  const byCat = new Map<string, number[]>();
  for (const p of protocols) {
    const c = p.category ?? 'null';
    if (!byCat.has(c)) byCat.set(c, []);
    byCat.get(c)!.push(Math.log(p.tvl_usd));
  }
  const out: Record<string, number> = {};
  for (const [c, xs] of byCat) out[c] = median(xs);
  return out;
}

/** Odds features: [1, ln tvl, age, listed-date unknown, growth, ln chains,
 *  top-chain dummies, ln tvl vs its category's median, category dummies]. */
function oddsFeatures(p: SnapshotProtocol, asOf: string, medAgeDays: number, cats: string[], chains: string[], catMedTvl: Record<string, number>): number[] {
  const age = ageDays(asOf, p.listed_at) ?? medAgeDays;
  const f = [
    1,
    Math.log(p.tvl_usd),
    clamp(age / 365, 0, 3),
    p.listed_at === null ? 1 : 0,
    clamp(p.change_7d ?? 0, -60, 120) / 100,
    Math.log(1 + p.chains.length),
  ];
  for (const ch of chains) f.push(p.chains.includes(ch) ? 1 : 0);
  f.push(Math.log(p.tvl_usd) - (catMedTvl[p.category ?? 'null'] ?? Math.log(p.tvl_usd)));
  for (const c of cats) f.push((p.category ?? 'null') === c ? 1 : 0);
  return f;
}

function sigmoid(z: number): number {
  const c = clamp(z, -30, 30);
  return 1 / (1 + Math.exp(-c));
}

/** Ridge logistic regression by Newton steps (penalty applied once per step, not per row). */
function logisticFit(rows: SnapshotProtocol[], asOf: string, medAgeDays: number, cats: string[], chains: string[], catMedTvl: Record<string, number>): number[] {
  const X = rows.map((p) => oddsFeatures(p, asOf, medAgeDays, cats, chains, catMedTvl));
  const y = rows.map((p) => (hasToken(p) ? 1 : 0));
  const p = X[0]!.length;
  let beta = new Array<number>(p).fill(0);
  for (let it = 0; it < 80; it++) {
    const A: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
    const g: number[] = new Array<number>(p).fill(0);
    for (let i = 0; i < X.length; i++) {
      const pr = sigmoid(X[i]!.reduce((s, v, j) => s + v * beta[j]!, 0));
      const w = Math.max(pr * (1 - pr), 1e-6);
      for (let a = 0; a < p; a++) {
        g[a]! += X[i]![a]! * (y[i]! - pr);
        for (let c = 0; c < p; c++) A[a]![c]! += X[i]![a]! * X[i]![c]! * w;
      }
    }
    for (let a = 1; a < p; a++) {
      g[a]! -= LOGIT_LAMBDA * beta[a]!;
      A[a]![a]! += LOGIT_LAMBDA;
    }
    const step = solve(A, g);
    let maxStep = 0;
    for (let j = 0; j < p; j++) {
      beta[j]! += step[j]!;
      maxStep = Math.max(maxStep, Math.abs(step[j]!));
    }
    if (maxStep < 1e-7) break;
  }
  return beta;
}

/** AUC (Mann-Whitney) and Brier score of an odds model on a set of rows. */
function aucBrier(beta: number[], rows: SnapshotProtocol[], asOf: string, medAgeDays: number, cats: string[], chains: string[], catMedTvl: Record<string, number>): { auc: number; brier: number } {
  const scored = rows.map((p) => ({
    pr: sigmoid(oddsFeatures(p, asOf, medAgeDays, cats, chains, catMedTvl).reduce((s, v, j) => s + v * beta[j]!, 0)),
    y: hasToken(p) ? 1 : 0,
  }));
  return aucBrierScored(scored);
}

/** AUC (Mann-Whitney) and Brier score of already-scored rows. */
function aucBrierScored(scored: { pr: number; y: number }[]): { auc: number; brier: number } {
  const pos = scored.filter((s) => s.y === 1);
  const neg = scored.filter((s) => s.y === 0);
  let wins = 0;
  let ties = 0;
  for (const a of pos) {
    for (const b of neg) {
      if (a.pr > b.pr) wins++;
      else if (a.pr === b.pr) ties++;
    }
  }
  const auc = pos.length > 0 && neg.length > 0 ? (wins + 0.5 * ties) / (pos.length * neg.length) : 0.5;
  const brier = scored.reduce((s, r) => s + (r.pr - r.y) ** 2, 0) / scored.length;
  return { auc, brier };
}

/** A seeded PRNG (mulberry32) so bootstrap draws are identical on every run. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The fitted model, computed once from the snapshot and reused for every row. */
export interface FittedModel {
  asOf: string;
  size: SizeFit;
  odds: OddsFit;
  /** The odds coefficient vector, in the same order as oddsFeatures: scoring
   *  uses this array, so the board can never drift from the fitted model. */
  oddsBeta: number[];
  medAgeDays: number;
  cats: string[];
  top_chains: string[];
  cat_med_tvl: Record<string, number>;
  validation: { insample: { auc: number; brier: number }; heldout: HeldOut[]; cv: CrossValidation };
}

/** Fit both models on the snapshot and validate them held-out twice + 5-fold CV. */
export function fitModel(snapshot: Snapshot): FittedModel {
  const asOf = snapshot.as_of;
  const peers = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0);
  const peerAges = peers.map((p) => ageDays(asOf, p.listed_at)).filter((a): a is number => a !== null);
  const medAgeDays = median(peerAges);
  const cats = bigCategories(snapshot.protocols);
  const chains = topChains(snapshot.protocols, TOP_CHAINS_N);
  const catMedTvl = categoryMedianTvl(snapshot.protocols);

  const { beta, sigma } = huberFit(peers);
  const size: SizeFit = {
    intercept: beta[0]!,
    ln_tvl: beta[1]!,
    growth: beta[2]!,
    sigma,
    smear: Math.exp((sigma * sigma) / 2),
    peers: peers.length,
  };
  const lb = logisticFit(snapshot.protocols, asOf, medAgeDays, cats, chains, catMedTvl);
  const odds: OddsFit = {
    intercept: lb[0]!,
    ln_tvl: lb[1]!,
    age: lb[2]!,
    miss_listed: lb[3]!,
    growth: lb[4]!,
    ln_chains: lb[5]!,
    chains: chains.map((c, i) => ({ name: c, coef: lb[6 + i]! })),
    rel_tvl: lb[6 + chains.length]!,
    categories: cats.map((c, i) => ({ name: c, coef: lb[7 + chains.length + i]! })),
    lambda: LOGIT_LAMBDA,
  };

  const insample = aucBrier(lb, snapshot.protocols, asOf, medAgeDays, cats, chains, catMedTvl);
  const heldout: HeldOut[] = [];

  // Split 1 — time: train on protocols listed before the median listed date, test on the rest.
  const listedDates = snapshot.protocols.map((p) => p.listed_at).filter((d): d is string => d !== null).sort();
  const medDate = listedDates[listedDates.length >> 1]!;
  const trainA = snapshot.protocols.filter((p) => !p.listed_at || p.listed_at < medDate);
  const testA = snapshot.protocols.filter((p) => p.listed_at && p.listed_at >= medDate);
  heldout.push(evaluateSplit('time (listed before/after median date)', trainA, testA, asOf, medAgeDays, cats, chains, catMedTvl));

  // Split 2 — TVL: train below the median TVL, test at or above it.
  const medTvl = median(snapshot.protocols.map((p) => p.tvl_usd));
  const trainB = snapshot.protocols.filter((p) => p.tvl_usd < medTvl);
  const testB = snapshot.protocols.filter((p) => p.tvl_usd >= medTvl);
  heldout.push(evaluateSplit('TVL (below/above median TVL)', trainB, testB, asOf, medAgeDays, cats, chains, catMedTvl));

  // 5-fold stratified cross-validation (pooled out-of-fold predictions).
  const cv = crossValidate(snapshot, asOf, medAgeDays, cats, chains, catMedTvl);

  return { asOf, size, odds, oddsBeta: lb, medAgeDays, cats, top_chains: chains, cat_med_tvl: catMedTvl, validation: { insample, heldout, cv } };
}

function evaluateSplit(split: string, train: SnapshotProtocol[], test: SnapshotProtocol[], asOf: string, medAgeDays: number, cats: string[], chains: string[], catMedTvl: Record<string, number>): HeldOut {
  const trainPeers = train.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0);
  const { beta } = huberFit(trainPeers);
  const testPeers = test.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0);
  const errs = testPeers.map((p) => {
    const x = sizeFeatures(p);
    return Math.log(p.mcap_usd!) - x.reduce((s, v, j) => s + v * beta[j]!, 0);
  });
  const rmse = Math.sqrt(errs.reduce((s, e) => s + e * e, 0) / Math.max(1, errs.length));
  const lb = logisticFit(train, asOf, medAgeDays, cats, chains, catMedTvl);
  const { auc, brier } = aucBrier(lb, test, asOf, medAgeDays, cats, chains, catMedTvl);
  const baseRate = train.filter(hasToken).length / train.length;
  const brierBase = test.reduce((s, p) => s + (baseRate - (hasToken(p) ? 1 : 0)) ** 2, 0) / test.length;
  return { split, train_n: train.length, test_n: test.length, size_rmse_log: rmse, size_test_peers: testPeers.length, odds_auc: auc, odds_brier: brier, odds_brier_base: brierBase };
}

/**
 * 5-fold stratified cross-validation with pooled out-of-fold predictions.
 * The shuffle is seeded, so the folds are identical on every run.
 */
function crossValidate(snapshot: Snapshot, asOf: string, medAgeDays: number, cats: string[], chains: string[], catMedTvl: Record<string, number>): CrossValidation {
  const folds = 5;
  const rand = mulberry32(20261114);
  const shuffle = (xs: SnapshotProtocol[]): SnapshotProtocol[] => {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const pos = shuffle(snapshot.protocols.filter(hasToken));
  const neg = shuffle(snapshot.protocols.filter((p) => !hasToken(p)));
  const foldOf = new Map<string, number>();
  pos.forEach((p, i) => foldOf.set(p.slug, i % folds));
  neg.forEach((p, i) => foldOf.set(p.slug, i % folds));
  const scored: { pr: number; y: number }[] = [];
  const errs: number[] = [];
  for (let k = 0; k < folds; k++) {
    const tr = snapshot.protocols.filter((p) => foldOf.get(p.slug) !== k);
    const te = snapshot.protocols.filter((p) => foldOf.get(p.slug) === k);
    const lb = logisticFit(tr, asOf, medAgeDays, cats, chains, catMedTvl);
    for (const p of te) {
      scored.push({
        pr: sigmoid(oddsFeatures(p, asOf, medAgeDays, cats, chains, catMedTvl).reduce((s, v, j) => s + v * lb[j]!, 0)),
        y: hasToken(p) ? 1 : 0,
      });
    }
    const trainPeers = tr.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0);
    const { beta } = huberFit(trainPeers);
    const testPeers = te.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0);
    for (const p of testPeers) {
      const x = sizeFeatures(p);
      errs.push(Math.log(p.mcap_usd!) - x.reduce((s, v, j) => s + v * beta[j]!, 0));
    }
  }
  const { auc, brier } = aucBrierScored(scored);
  return {
    folds,
    odds_auc: auc,
    odds_brier: brier,
    size_rmse_log: Math.sqrt(errs.reduce((s, e) => s + e * e, 0) / Math.max(1, errs.length)),
    size_test_peers: errs.length,
  };
}

/** One protocol's fitted value, decomposed so the dashboard can show the arithmetic. */
export function scoreProtocol(p: SnapshotProtocol, m: FittedModel): {
  sizeValue: number;
  growthMult: number;
  odds: number;
  implied: number;
  age: number | null;
} {
  const age = ageDays(m.asOf, p.listed_at);
  const growthX = clamp(p.change_7d ?? 0, -60, 120) / 100;
  const sizeValue = Math.exp(m.size.intercept + m.size.ln_tvl * Math.log(p.tvl_usd)) * m.size.smear;
  const growthMult = Math.exp(m.size.growth * growthX);
  const z = oddsFeatures(p, m.asOf, m.medAgeDays, m.cats, m.top_chains, m.cat_med_tvl).reduce(
    (s, v, j) => s + v * m.oddsBeta[j]!,
    0,
  );
  const odds = clamp(sigmoid(z), 0.01, 0.99);
  const implied = Math.max(1, Math.round(sizeValue * growthMult * odds));
  return { sizeValue, growthMult, odds, implied, age };
}

// ---------------------------------------------------------------- farm plans

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** Format a dollar figure the way the farm steps show it. */
function fmtUsd(n: number): string {
  if (Math.abs(n) >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (Math.abs(n) >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time,
 * derived from the protocol's own record (category, chains, TVL, age) and its
 * fitted value — never from a hand-written list of names. The last step states
 * the verdict and the expected value per hour of attention; the 5% farmer
 * share behind it is an assumption, stated in the step itself.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, implied: number, verdict: 'FARM' | 'MARGINAL' | 'SKIP', netPerHour: number): FarmStep[] {
  const chain = p.chains.length > 0 ? p.chains[0]! : 'its main chain';
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = 8 + 2 * (hold / 7) + 3;
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
    {
      text: `Verdict: ${verdict}. Expected ${fmtUsd(netPerHour)} per hour of attention if 5% of the ${fmtUsd(implied)} implied value reaches farmers; the $${capital} capital stays locked and about $${Math.round(gas)} of gas is spent in total. That 5% is an assumption, not a promise.`,
      cost: `about $${Math.round(gas)} of gas in total`,
      time: `${hold} days of holding`,
    },
  ];
}

/** Farm economics for one row: gas, hours, expected share, net per hour. */
export function farmEconomics(p: SnapshotProtocol, age: number | null, implied: number): { gas: number; hours: number; netPerHour: number } {
  const hold = holdDaysFor(age);
  const gas = 8 + 2 * (hold / 7) + 3;
  const hours = 0.25 + (hold / 7) * 0.17 + 0.33;
  const net = implied * FARMER_SHARE - gas;
  return { gas, hours, netPerHour: net / hours };
}

// ---------------------------------------------------------------- board

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, m: FittedModel): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by FITTED
  // value — not by TVL. Never a replacement for a watchlist row.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .map((p) => ({ p, s: scoreProtocol(p, m) }))
    .sort((a, b) => b.s.implied - a.s.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const e of early) chosen.set(e.p.slug, e.p);

  const scored = [...chosen.values()].map((p) => ({ p, s: scoreProtocol(p, m) }));
  scored.sort((a, b) => b.s.implied - a.s.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  // Verdicts are relative to this board: FARM is the top decile of expected
  // value per hour, SKIP the bottom quartile, MARGINAL the rest.
  const nets = scored.map(({ p, s }) => farmEconomics(p, s.age, s.implied).netPerHour).sort((a, b) => a - b);
  const farmCut = nets[Math.floor(0.9 * (nets.length - 1))]!;
  const marginalCut = nets[Math.floor(0.25 * (nets.length - 1))]!;
  const verdictOf = (net: number): 'FARM' | 'MARGINAL' | 'SKIP' => (net >= farmCut ? 'FARM' : net >= marginalCut ? 'MARGINAL' : 'SKIP');

  // Bootstrap rank ranges: refit both models on resampled peers, 60 draws.
  const boot = bootstrapRanges(snapshot, m, scored.map((s) => s.p.slug));

  const rows = scored.map((s, i) => {
    const econ = farmEconomics(s.p, s.s.age, s.s.implied);
    const verdict = verdictOf(econ.netPerHour);
    const range = boot.get(s.p.slug)!;
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token' as const,
      age_days: s.s.age,
      implied_value_usd: s.s.implied,
      model: {
        size_value_usd: Math.round(s.s.sizeValue),
        growth_multiplier: round4(s.s.growthMult),
        token_odds: round4(s.s.odds),
        age_days: s.age,
      },
      rank_lo: range.rankLo,
      rank_hi: range.rankHi,
      implied_lo_usd: range.impliedLo,
      implied_hi_usd: range.impliedHi,
      verdict,
      net_per_hour_usd: Math.round(econ.netPerHour),
      farm_steps: farmSteps(s.p, s.s.age, s.s.implied, verdict, econ.netPerHour).map(stepText),
    };
  });
  return rows;
}

/**
 * Bootstrap rank ranges. Each draw resamples the size peers and all protocols
 * with replacement (seeded), refits both models, and re-ranks the board's
 * slugs. The 5th/95th percentiles of each slug's rank and implied value are
 * the range the dashboard shows.
 */
function bootstrapRanges(
  snapshot: Snapshot,
  m: FittedModel,
  slugs: string[],
): Map<string, { rankLo: number; rankHi: number; impliedLo: number; impliedHi: number }> {
  const rand = mulberry32(20261114);
  const peers = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0);
  const bySlugMap = bySlug(snapshot.protocols);
  const ranks = new Map<string, number[]>();
  const values = new Map<string, number[]>();
  for (const s of slugs) {
    ranks.set(s, []);
    values.set(s, []);
  }
  for (let d = 0; d < BOOTSTRAP_DRAWS; d++) {
    const resamplePeers = Array.from({ length: peers.length }, () => peers[Math.floor(rand() * peers.length)]!);
    const resampleAll = Array.from({ length: snapshot.protocols.length }, () => snapshot.protocols[Math.floor(rand() * snapshot.protocols.length)]!);
    const { beta, sigma } = huberFit(resamplePeers);
    const lb = logisticFit(resampleAll, m.asOf, m.medAgeDays, m.cats, m.top_chains, m.cat_med_tvl);
    const drawModel: FittedModel = {
      asOf: m.asOf,
      size: { ...m.size, intercept: beta[0]!, ln_tvl: beta[1]!, growth: beta[2]!, sigma, smear: Math.exp((sigma * sigma) / 2), peers: resamplePeers.length },
      odds: {
        ...m.odds,
        intercept: lb[0]!,
        ln_tvl: lb[1]!,
        age: lb[2]!,
        miss_listed: lb[3]!,
        growth: lb[4]!,
        ln_chains: lb[5]!,
        chains: m.top_chains.map((c, i) => ({ name: c, coef: lb[6 + i]! })),
        rel_tvl: lb[6 + m.top_chains.length]!,
        categories: m.cats.map((c, i) => ({ name: c, coef: lb[7 + m.top_chains.length + i]! })),
      },
      oddsBeta: lb,
      medAgeDays: m.medAgeDays,
      cats: m.cats,
      top_chains: m.top_chains,
      cat_med_tvl: m.cat_med_tvl,
      validation: m.validation,
    };
    const scored = slugs
      .map((slug) => ({ slug, s: scoreProtocol(bySlugMap.get(slug)!, drawModel) }))
      .sort((a, b) => b.s.implied - a.s.implied || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
    scored.forEach((r, i) => {
      ranks.get(r.slug)!.push(i + 1);
      values.get(r.slug)!.push(r.s.implied);
    });
  }
  const out = new Map<string, { rankLo: number; rankHi: number; impliedLo: number; impliedHi: number }>();
  for (const s of slugs) {
    const r = [...ranks.get(s)!].sort((a, b) => a - b);
    const v = [...values.get(s)!].sort((a, b) => a - b);
    const q = (xs: number[], f: number): number => xs[Math.min(xs.length - 1, Math.floor(f * (xs.length - 1)))]!;
    out.set(s, { rankLo: q(r, 0.05), rankHi: q(r, 0.95), impliedLo: Math.round(q(v, 0.05)), impliedHi: Math.round(q(v, 0.95)) });
  }
  return out;
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan from board.json. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    size_value_usd: row.model.size_value_usd,
    growth_multiplier: row.model.growth_multiplier,
    token_odds: row.model.token_odds,
    rank_lo: row.rank_lo,
    rank_hi: row.rank_hi,
    implied_lo_usd: row.implied_lo_usd,
    implied_hi_usd: row.implied_hi_usd,
    verdict: row.verdict,
    net_per_hour_usd: row.net_per_hour_usd,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot and the fitted model. */
export function buildRadar(snapshot: Snapshot, m: FittedModel): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, m);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const nets = board.map((r) => r.net_per_hour_usd).sort((a, b) => a - b);
  const farmCut = nets[Math.floor(0.9 * (nets.length - 1))]!;
  const marginalCut = nets[Math.floor(0.25 * (nets.length - 1))]!;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    size_fit: m.size,
    odds_fit: m.odds,
    validation: m.validation,
    verdicts: {
      farm: board.filter((r) => r.verdict === 'FARM').length,
      marginal: board.filter((r) => r.verdict === 'MARGINAL').length,
      skip: board.filter((r) => r.verdict === 'SKIP').length,
      farm_cut_usd: farmCut,
      marginal_cut_usd: marginalCut,
    },
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
