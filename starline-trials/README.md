# ⭐ Starline Trials

An **offline, single-player PvE auto-battler** for Linux (and any OS with a browser).
It plays like the current auto-battler set format — shop, traits, items, augments,
PvE rounds — with a trials-style run of 24 escalating rounds, but every name, unit and
art style is original.

## Play

Open `index.html` in any modern browser (double-click works — no server, no network,
no dependencies). To host it, serve this folder statically (e.g. GitHub Pages).

## Test

```
node test.js
```

simulates 30 full games headlessly against the engine and checks invariants.

## How a run works

- You have **100 HP**. Each round you get gold (base + interest + streaks), then fight
  an AI-controlled board. Losses cost HP based on stage and surviving enemies.
- Win all **24 rounds** (round 24 is the finale) to win the Trials.
- Every few rounds: a **camp** (gold/XP/components + a free 1-cost unit), a **carousel**
  (pick 1 of 3 unit+item), and elite fights every 5th round.
- **One prismatic augment choice every stage** (rounds 2, 5, 9, 13, 17, 21 — 1 of 3 each).
- Combat starts only when you press **Fight** — no planning timer, Tocker's-Trials style.
- Balance is tuned so most runs reach the late game (stage 5-6) with a maxed board:
  100 HP, generous income/interest, +1 gold per win, gentler stage damage, and AI
  boards that scale moderately.

## Set mechanics included (all original names)

- **Traits with breakpoints and a Prismatic tier** beyond the top breakpoint
  (12 synergies + unique 5-cost traits).
- **Unlock quests**: 9 powerful units start locked; completing their quest
  (3-star a unit, reach level 9, field 4 unique Ember units…) adds them to your shop.
- **Prismatic augments only**: augment rounds offer nothing but gold-tier Prismatic
  Augments — 32 of them, covering the official prismatic archetypes (delayed 5-cost
  with an item, egg that hatches, level-scaling stats, omnivamp, duplicators,
  delayed items, stage bonuses, shop-lock XP, and more).
- **Trait quests baked into traits**: every trait carries its own prismatic quest —
  the quest activates the moment the trait is active on your board, and completing its
  condition pushes that trait to its Prismatic tier.
- **Hype**: Pulse units generate Hype in combat; thresholds grant gold, items, stats.
- **Mixer (Decibels)**: allocate dB between Health / AD / AP / Gold-on-kill; your team
  gets half the mix.
- **Headliner songs**: total Headliner stars release songs that buff your team.
- **Resonance**: a random Collab-like trait assigned to 3 different units each game;
  your team gains HP and damage amp for every active non-unique trait.
- **Items**: 8 components from camps/carousel combine into full items; Charm + component
  crafts a trait Emblem; the **Amp** is a placeable-style instrument empowering adjacent allies.

## Files

- `index.html` — page and styles
- `engine.js` — pure game logic (no DOM), also loadable in Node
- `ui.js` — rendering and input (mode via `window.SL_MODE`)
- `test.js` — headless simulation tests (`node test.js`)

A second version, **Starline Vault** (treasure mode: random 5-cost start, loot orbs,
comeback cache), lives in [`../starline-vault/`](../starline-vault/) and shares this engine.
