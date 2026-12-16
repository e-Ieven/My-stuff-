# 🏺 Starline Vault (treasure mode)

The treasure-mode version of **Starline Trials**, in the spirit of a "start with a
random high-cost" limited mode. Same engine and rules, different run:

- You **start with a random 5-cost unit** on your board and +4 gold.
- **All units are unlocked** from the start (no unlock quests needed for the pool).
- **Boosted 5-cost shop odds** (extra +12% at the cost of 1-cost odds).
- **Loot orbs after every carousel**: bonus gold and components.
- **Comeback cache**: the first time you drop below 50 HP you get +15 gold, a full item
  and a component.
- Augment rounds offer **only Prismatic Quests**, and **every trait has a baseline
  prismatic quest** — pick one of 3 each augment round and complete its condition to
  push that trait to its Prismatic tier.

## Play

Open `index.html` in any browser — fully offline, no server needed. It shares
`../starline-trials/engine.js` and `../starline-trials/ui.js` with `SL_MODE='vault'`.

## Test

From `../starline-trials`: `node test.js` (also covers vault mode).
