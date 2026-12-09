# dApp Store listing (draft, NOT submitted)

Fields and limits are the ones I know of the Solana dApp Store publisher portal; check each against the form when you paste, I could not open the portal (it needs your sign-in).

**App name:** acervus
**Package:** app.ochinimus.acervus
**Category:** DeFi (or Finance, whichever the portal offers)

**Short description (one line):**
Stack SOL under your price, skip the rest.

**Long description:**
acervus is a price-aware stacker. You approve one plan once with your Seeker's Seed Vault: how much per period, for how long, and the highest price you will pay. A capped allowance on Solana lets our server buy for you, but only when the CoinGecko price is under your ceiling. Over the ceiling it skips and tells you why.

- One signature, a hard cap: the allowance is the plan's lifetime total, and the Solana program refuses more than one plan amount per period.
- A reason for every decision: BUY or SKIP, with the price and your ceiling.
- Your heap at a glance: how much you have stacked, your average cost, what was skipped.
- Revoke any time from the app.
- Holding a Seeker Genesis Token lets you run two plans.

Prices come from CoinGecko through our server. The app never holds an API key.

**What it does not do yet (say this in the listing, do not hide it):** this build runs on Solana devnet with a test token, pull only, no swap. Mainnet buys are written and the swap leg is simulated, but have not run with real money. SKR stacking works on devnet (price, pool depth, ceiling, chart); a mainnet SKR swap is not built yet.

**Privacy summary for the privacy page:** the app sends your wallet address (public) to the acervus server to read and run your plan. No account, no email, no analytics. Notifications are local to the device.

**Release notes v1.0:** First release. Plan, Heap, History, About. Home-screen widget. Local notifications.

**Release notes 1.0.5:** Attribution now reads "Data provided by CoinGecko" (linked to coingecko.com). No other change.

**Release notes 1.0.4:** Universal APK (arm64-v8a and x86_64), so it installs on the Seeker, on phones and on x86_64 emulators with the Fake Wallet. 1.0.3 added the Heap chart fix: the ceiling price label no longer overlaps its caption at any price length.

**Screenshots:** `docs/screens/second-pass/` (`seeker-dark-heap.png`, `seeker-dark-history.png`, `seeker-dark-plan.png`, `seeker-dark-about-open.png` are 1200x2670 from the Seeker; light versions alongside).

**Privacy and terms URLs:** https://acervus.ochinimus.app/privacy and https://acervus.ochinimus.app/terms (served by the server; they name no support contact, add one before you submit).

**Still needed before submit (yours):** the GitHub Pages site seekdaseek.github.io/acervus (the dApp Store checklist asks for it), the ochinimus.app studio card, the 512x512 icon and 1200x600 banner if the portal asks, and the sign-in on the portal.
