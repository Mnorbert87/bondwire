// Agent Passport score, shared by /agent-passport/, /app/ and /ledger/. No build step, no dependency.
// ==== passport score: start ====
// This block exists twice, byte for byte: in agent-passport/score.js, which the pages import, and
// in sdk/bondwire.js, which has to stay a single file people can copy. Edit both together.
// sdk/test.passport.mjs fails if they differ.
//
// What it can and cannot tell you: it reads what happened to an address's bond on chain. It ignores
// deals an address made with itself, but it cannot see that two addresses belong to one owner.

/** CommitStakeV2 deployments. AgentBond records the escrow contract as the enforcer AND the creditor
 *  of these obligations, so the people behind the deal have to be read from the escrow itself. */
export const PASSPORT_ESCROWS = [
  "0x548532aa4B59598188D49b3e74Fdf27aaE127bb6", // current
  "0xf3457ABfd042Ef41bC22Ab20714D4D49cAaf1474", // 2026-07-31 to 2026-08-10
];
const PASSPORT_ABI = [
  "function nextObligationId() view returns (uint256)",
  "function getObligation(uint256 id) view returns (tuple(address agent, address enforcer, address creditor, uint256 amount, uint64 deadline, uint64 allowanceEpoch, uint8 status))",
  "function nextId() view returns (uint256)",
  "function get(uint256 id) view returns (tuple(address staker,address verifier,address beneficiary,address arbiter,uint256 amount,uint256 verifierSlice,uint256 bondObligationId,uint256 challengeBond,uint256 challengeBondPaid,uint256 arbiterFee,uint256 feeStreamId,uint64 deadline,uint64 challengeWindow,uint64 arbiterDeadline,uint64 resolvedAt,uint64 challengedAt,bool resolvedPass,uint8 status,uint8 outcome))",
];
/** Completed volume with one counterparty that makes it count in full, in USDC. */
export const PASSPORT_FULL_VOLUME = 5;
/** Full counterparties needed before the reliability points count in full. */
export const PASSPORT_MIN_COUNTERPARTIES = 3;

/**
 * Read AgentBond obligations, newest first, and name the counterparty of each one.
 * `eth` is the ethers namespace, `multicall` a Multicall3 contract. Calls run one after the other
 * because the public Arc RPC refuses concurrent ones. Any failed read throws: a score computed
 * from half the history would look like a real one.
 */
export async function readObligations(eth, multicall, agentBond,
  { escrows = PASSPORT_ESCROWS, limit = 5000, run = (fn) => fn() } = {}) {
  const iface = new eth.Interface(PASSPORT_ABI);
  const read = async (calls) => {
    const res = await run(() => multicall.aggregate3(calls.map(([target, fn, args]) =>
      ({ target, allowFailure: false, callData: iface.encodeFunctionData(fn, args) }))));
    // Empty data means there is no contract at that address, which only an escrow may be.
    return res.map((r, i) => r.returnData === "0x" ? null : iface.decodeFunctionResult(calls[i][1], r.returnData)[0]);
  };
  const range = async (target, fn, next) => {
    const out = [], first = Math.max(1, next - limit), CHUNK = 200;
    for (let hi = next - 1; hi >= first; hi -= CHUNK) {
      const ids = [];
      for (let id = hi; id >= Math.max(first, hi - CHUNK + 1); id--) ids.push(id);
      const rows = await read(ids.map((id) => [target, fn, [id]]));
      rows.forEach((row, i) => out.push([ids[i], row]));
    }
    return out;
  };

  const nexts = await read([[agentBond, "nextObligationId", []], ...escrows.map((e) => [e, "nextId", []])]);
  if (nexts[0] === null) throw new Error("no AgentBond contract at " + agentBond);
  const deals = new Map(); // "escrow:obligation id" -> commitment
  for (let i = 0; i < escrows.length; i++) {
    for (const [, c] of await range(escrows[i], "get", Number(nexts[i + 1] ?? 1n)))
      deals.set(escrows[i].toLowerCase() + ":" + c.bondObligationId, c);
  }
  const next = Number(nexts[0]);
  const obligations = (await range(agentBond, "getObligation", next)).map(([id, o]) => {
    const deal = deals.get(o.enforcer.toLowerCase() + ":" + id);
    return {
      id, agent: o.agent, amount: o.amount, status: Number(o.status),
      counterparty: deal ? deal.staker : o.enforcer,
      payee: deal ? deal.beneficiary : o.creditor,
    };
  });
  return { obligations, truncated: next - 1 > limit };
}

/**
 * Score one agent from its bond and the rows of readObligations. Pure, no network.
 *   ignored       obligations where the agent is its own counterparty or its own payee
 *   breadth       sum over counterparties of min(completed USDC / 5, 1)
 *   reliability   the lower of completed / (completed + slashed) by number and by amount
 *   score         reliability * 55 * min(breadth / 3, 1)
 *                 + min(bond / 500, 1) * 30 + min(breadth / 10, 1) * 15
 *   tier          Flagged: slashed and reliability under 75%. Trusted: 80 or more and never slashed.
 *                 Established: 55 or more. New: everything else.
 */
export function scorePassport(agent, bondRaw, obligations) {
  const me = agent.toLowerCase();
  let taken = 0, done = 0, slashed = 0, active = 0, ignored = 0, doneRaw = 0n, slashedRaw = 0n;
  const completed = new Map(); // counterparty -> completed amount
  for (const o of obligations) {
    if (o.agent.toLowerCase() !== me) continue;
    const cp = o.counterparty.toLowerCase();
    if (cp === me || o.payee.toLowerCase() === me) { ignored++; continue; }
    taken++;
    if (o.status === 1) active++;
    else if (o.status === 2) { done++; doneRaw += o.amount; completed.set(cp, (completed.get(cp) ?? 0n) + o.amount); }
    else if (o.status === 3) { slashed++; slashedRaw += o.amount; }
  }
  const usdc = (raw) => Number(raw) / 1e6;
  let breadth = 0;
  for (const raw of completed.values()) breadth += Math.min(usdc(raw) / PASSPORT_FULL_VOLUME, 1);
  const reliability = done + slashed === 0 ? null
    : Math.min(done / (done + slashed), usdc(doneRaw) / usdc(doneRaw + slashedRaw));
  const points = {
    reliability: (reliability ?? 0) * 55 * Math.min(breadth / PASSPORT_MIN_COUNTERPARTIES, 1),
    bond: Math.min(usdc(bondRaw) / 500, 1) * 30,
    track: Math.min(breadth / 10, 1) * 15,
  };
  const score = Math.round(points.reliability + points.bond + points.track);
  const tier = slashed > 0 && reliability < 0.75 ? "Flagged"
    : score >= 80 && slashed === 0 ? "Trusted"
    : score >= 55 ? "Established" : "New";
  return { score, tier, reliability, points, taken, done, slashed, active, ignored, slashedRaw, counterparties: completed.size };
}
// ==== passport score: end ====

/** Page colour of each tier. */
export const TIER_COLOR = { Flagged: "var(--bad)", Trusted: "var(--good)", Established: "var(--c2)", New: "var(--warn)" };
