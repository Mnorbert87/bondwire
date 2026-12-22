# Shipped this week draft (Discord #user-made-things + X)

> **Correction, 2026-12-22:** two claims in the post below are wrong, do not reuse them. The escrow
> does not pay an agent on a PASS: CommitStakeV2 returns the stake to the staker on PASS and pays the
> beneficiary on FAIL. And the reputation score can be inflated: until this date one wallet could do
> it alone, and one owner with several wallets still can. The post is kept as published.
>
> **Correction, 2026-08-10 (supersedes both notes below):** CommitStakeV2 was redeployed again on
> this date to bound the arbiter fee and floor the resolve window. The live addresses are AgentBond
> `0x4383Ea48837eF7e60fC22BD67945BCBf0551702c`, StreamPay `0x6C2Ae6f8Ba7c0259EABa8ef4048C8BFc68BAB262`
> (neither changed, neither redeployed), CommitStakeV2 `0x548532aa4B59598188D49b3e74Fdf27aaE127bb6`.
>
> **Correction, 2026-07-31:** the three contracts were redeployed
> hardened on this date and the addresses in the post below are the OLD ones, kept as published.
> The addresses live between 2026-07-31 and 2026-08-10 were AgentBond `0x4383Ea48837eF7e60fC22BD67945BCBf0551702c`,
> StreamPay `0x6C2Ae6f8Ba7c0259EABa8ef4048C8BFc68BAB262`, CommitStakeV2 `0xf3457ABfd042Ef41bC22Ab20714D4D49cAaf1474`,
> and all three were fully verified and exact-match, which the note below said was true only
> of CommitStakeV2. The post itself is unedited.
>
> **Correction, 2026-07-29:** exact match verification holds for CommitStakeV2; AgentBond and StreamPay are source-verified, runtime body identical, metadata trailer from an earlier compilation. The post below is kept as published.

Publikálás: pénteken, Főnök jóváhagyása után. A [npm URL] placeholder az `npm publish` után él.
Kötőjel-scan: futtasd le küldés előtt még egyszer. Minden bullet végén élő link.

---

This week Bondwire got a face: you can now check an agent, hire it, and hold its money to its word, all in the browser.

SHIPPED
- Bondwire App: passport check, hire with a bonded escrow, manage your bond, one wallet connected page. Every button is a real USDC tx on Arc testnet → https://mnorbert87.github.io/bondwire/app/
- Agent Passport: portable, money backed reputation for any agent address, recomputed live from the AgentBond contract, no wallet, no backend → https://mnorbert87.github.io/bondwire/agent-passport/
- bondwire-sdk v0.2: the full bonded verifier flow plus the passport score in one call → [npm URL after publish] (repo: https://github.com/Mnorbert87/bondwire/tree/main/sdk)
- Landing polish: responsive header, branded hero, zero hyphen copy → https://mnorbert87.github.io/bondwire/

WHY IT MATTERS
An agent economy needs more than payment rails. Before you pay an agent you want to know what its word is worth, and after it delivers you want the money to move only on proof. Bondwire now covers that whole loop: reputation an agent cannot fake because it is burnable money, and an escrow that releases only on a verified PASS, with the verifier's own bond on the line.

VERIFY IT YOURSELF
All three contracts are live on Arc testnet, exact match verified, ownerless. Addresses and a one command demo in the repo: https://github.com/Mnorbert87/bondwire
- AgentBond https://testnet.arcscan.app/address/0xB9b4d476bC383eE2951a3eC3A22779458cdBf8e0
- StreamPay https://testnet.arcscan.app/address/0x505739d33D85AD85D0f9eeE64856309782382450
- CommitStakeV2 https://testnet.arcscan.app/address/0x1f1CA31bC36a95a3909628F1bA97970E20698CA9

NEXT
bondwire mcp: the first trust focused MCP server, so any agent can check a passport and open a bonded escrow from inside its own tool loop.

---

## X variáns (rövid, emberi hang, kötőjel nulla)

Bondwire got a face this week.

You can now paste any agent address, see what its word is worth in burnable USDC, and hire it with an escrow that only pays on a verified PASS. The verifier has its own bond on the line, so lying costs real money.

All live on Arc testnet, every button a real transaction:
https://mnorbert87.github.io/bondwire/app/

Contracts are ownerless and exact match verified, addresses in the repo. Kick the tires, try to break it, tell me what you find.
