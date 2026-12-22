// Agent Passport score, offline. No network, no key. Run: node --test sdk/test.passport.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { ethers } from "ethers";
import * as page from "../agent-passport/score.js";
import * as sdk from "./bondwire.js";

const addr = (n) => ethers.getAddress("0x" + n.toString(16).padStart(40, "0"));
const ME = addr(0xa9e27), [A, B, C, D] = [1, 2, 3, 4].map((n) => addr(0xc0 + n));
const usdc = (n) => ethers.parseUnits(String(n), 6);
const RELEASED = 2, SLASHED = 3;
const deal = (counterparty, amount, status = RELEASED, payee = counterparty) =>
  ({ agent: ME, counterparty, payee, amount: usdc(amount), status });
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// The formula every copy used until 2026-12-22, kept only to show the before column.
function oldScore(bondRaw, rows) {
  const done = rows.filter((o) => o.status === RELEASED).length, slashed = rows.filter((o) => o.status === SLASHED).length;
  const rel = done + slashed ? done / (done + slashed) : null;
  const score = Math.round((rel ?? 0) * 55 + Math.min(Number(bondRaw) / 1e6 / 500, 1) * 30 + Math.min(rows.length / 10, 1) * 15);
  const tier = slashed && rel < 0.75 ? "Flagged" : score >= 80 && !slashed ? "Trusted" : score >= 55 ? "Established" : "New";
  return [score, tier];
}

const nineGood = [...times(3, () => deal(A, 5)), ...times(3, () => deal(B, 5)), ...times(3, () => deal(C, 5))];
const CASES = [
  // name, bond, obligations, before, after
  ["one wallet, 10 deals of 0.000001 USDC with itself", 0, times(10, () => deal(ME, "0.000001")), [70, "Established"], [0, "New"]],
  ["same wallet with 167 USDC parked", 167, times(10, () => deal(ME, "0.000001")), [80, "Trusted"], [10, "New"]],
  ["dust with 10 different counterparties", 0, times(10, (i) => deal(addr(0xd00 + i), "0.000001")), [70, "Established"], [0, "New"]],
  ["one large counterparty only", 50, times(10, () => deal(A, 100)), [73, "Established"], [23, "New"]],
  ["normal, 3 counterparties, 6 deals of 5 USDC", 50, [A, A, B, B, C, C].map((x) => deal(x, 5)), [67, "Established"], [63, "Established"]],
  ["9 completed with 3 counterparties, 1 slashed", 50, [...nineGood, deal(D, 5, SLASHED)], [68, "Established"], [57, "Established"]],
  ["same, but the slash was 50 USDC", 50, [...nineGood, deal(D, 50, SLASHED)], [68, "Established"], [34, "Flagged"]],
  ["empty wallet", 0, [], [0, "New"], [0, "New"]],
  // Not fixed, and not fixable from chain data. The pages say so.
  ["KNOWN LIMIT: one owner, 3 helper wallets, 5 USDC each", 0, [A, B, C].map((x) => deal(x, 5)), [60, "Established"], [60, "Established"]],
];

for (const [name, bond, rows, before, after] of CASES) {
  test(`score: ${name}: ${before.join(" ")} -> ${after.join(" ")}`, () => {
    assert.deepEqual(oldScore(usdc(bond), rows), before, "before");
    for (const m of [page, sdk]) {
      const p = m.scorePassport(ME, usdc(bond), rows);
      assert.deepEqual([p.score, p.tier], after, "after");
    }
  });
}

test("ignored: payee equal to the agent, and other agents' rows", () => {
  const p = page.scorePassport(ME, 0n, [deal(A, 5, RELEASED, ME), { ...deal(A, 5), agent: B }]);
  assert.equal(p.ignored, 1);
  assert.equal(p.taken, 0);
});

test("the page copy and the SDK copy are identical", () => {
  const cut = (f) => {
    const s = readFileSync(new URL(f, import.meta.url), "utf8");
    const m = s.match(/\/\/ ==== passport score: start ====[\s\S]*\/\/ ==== passport score: end ====/);
    assert.ok(m, f + " has the marked block");
    return m[0];
  };
  assert.equal(cut("../agent-passport/score.js"), cut("./bondwire.js"));
  for (const f of ["../agent-passport/index.html", "../app/index.html", "../ledger/index.html"]) {
    const s = readFileSync(new URL(f, import.meta.url), "utf8");
    assert.match(s, /import \{ readObligations, scorePassport, TIER_COLOR \} from "[^"]*score\.js"/, f + " imports it");
    assert.doesNotMatch(s, /\* 55|\/ 500/, f + " has no formula of its own");
  }
});

// A fake chain behind Multicall3, so the escrow lookup is tested without the network.
function fakeMulticall({ obligations, escrow, commitments }) {
  const abi = ethers.AbiCoder.defaultAbiCoder();
  const O = "tuple(address,address,address,uint256,uint64,uint64,uint8)";
  const K = "tuple(address,address,address,address,uint256,uint256,uint256,uint256,uint256,uint256,uint256,uint64,uint64,uint64,uint64,uint64,bool,uint8,uint8)";
  const sig = (s) => ethers.id(s).slice(0, 10);
  return { aggregate3: async (calls) => calls.map(({ target, callData }) => {
    const id = callData.length > 10 ? Number(BigInt("0x" + callData.slice(10))) : 0;
    const f = callData.slice(0, 10);
    let returnData = "0x"; // no contract there
    if (f === sig("nextObligationId()")) returnData = abi.encode(["uint256"], [obligations.length + 1]);
    else if (f === sig("getObligation(uint256)")) returnData = abi.encode([O], [obligations[id - 1]]);
    else if (target === escrow && f === sig("nextId()")) returnData = abi.encode(["uint256"], [commitments.length + 1]);
    else if (target === escrow && f === sig("get(uint256)")) returnData = abi.encode([K], [commitments[id - 1]]);
    return { success: true, returnData };
  }) };
}

test("self dealing through CommitStakeV2 is seen, a real staker counts", async () => {
  const E = page.PASSPORT_ESCROWS[0];
  const ob = [ME, E, E, usdc(5), 0, 0, RELEASED];
  const com = (staker, obligation) => [staker, ME, staker, D, usdc(3), usdc(5), obligation, 0, 0, 0, 0, 0, 0, 0, 0, 0, true, 4, 1];
  // 250 rows, so the read spans two chunks. Obligation 250 has a real staker, the rest are self dealt.
  const mc = fakeMulticall({ obligations: times(250, () => ob), escrow: E, commitments: times(250, (i) => com(i === 249 ? A : ME, i + 1)) });
  const { obligations, truncated } = await page.readObligations(ethers, mc, addr(0xab));
  assert.equal(obligations.length, 250);
  assert.equal(new Set(obligations.map((o) => o.id)).size, 250);
  assert.equal(truncated, false);
  const p = page.scorePassport(ME, 0n, obligations);
  assert.equal(p.ignored, 249);
  assert.equal(p.done, 1);
  assert.equal(p.counterparties, 1);

  const cut = await page.readObligations(ethers, mc, addr(0xab), { limit: 10 });
  assert.equal(cut.truncated, true);
  assert.deepEqual(cut.obligations.map((o) => o.id), times(10, (i) => 250 - i), "newest are kept");
});
