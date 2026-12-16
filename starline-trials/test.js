/* Headless smoke test for the Starline Trials engine.
 * Run with: node test.js   (from this folder)
 * Simulates full games with a simple bot policy and checks invariants.
 */
'use strict';
const SL = require('./engine.js');

function botPlay(seed, verbose, opts) {
  const s = SL.createGame(seed, opts);
  let guard = 0;
  while (s.phase !== 'over' && s.phase !== 'victory' && guard++ < 500) {
    if (s.phase === 'camp') { SL.claimCamp(s); continue; }
    if (s.phase === 'carousel') {
      let idx = -1;
      for (let k = 0; k < 3; k++) if (s.carouselOffers[k] && s.pool[s.carouselOffers[k].unitId] > 0 && s.bench.length < 9) { idx = k; break; }
      if (idx < 0 && s.bench.length) { SL.sellUnit(s, 'bench', 0); for (let k = 0; k < 3; k++) if (s.carouselOffers[k] && s.pool[s.carouselOffers[k].unitId] > 0) { idx = k; break; } }
      if (idx < 0) idx = 0;
      SL.chooseCarousel(s, idx);
      continue;
    }
    if (s.phase === 'augment') {
      s.augmentChoices.forEach(id => { if (!SL.PRISMATIC_AUGMENTS.some(a => a.id === id)) throw new Error('non-prismatic augment offered: ' + id); });
      SL.chooseAugment(s, seed % s.augmentChoices.length);
      continue;
    }
    if (s.phase === 'planning') {
      // equip any items onto board units
      for (let i = s.inventory.length - 1; i >= 0 && s.board.length; i--) {
        SL.equipItem(s, i, 'board', i % s.board.length);
      }
      // buy shop units while affordable
      for (let i = 0; i < s.shop.length; i++) {
        if (s.shop[i]) {
          const def = SL.UNIT_BY_ID[s.shop[i]];
          if (s.gold >= def.cost && s.bench.length < 9) SL.buyShop(s, i);
        }
      }
      // move bench to board
      let gi = 0;
      while (s.bench.length && s.board.length < s.level && gi < 50) {
        SL.placeUnit(s, { zone: 'bench', index: 0 }, { zone: 'board', index: s.board.length });
        gi++;
      }
      // spend gold on xp / rerolls
      let inner = 0;
      while (s.gold >= 8 && inner++ < 30) {
        if (s.level < 9 && s.gold >= 12) SL.buyXP(s);
        else if (s.gold >= 10) { SL.rerollShop(s); for (let i = 0; i < s.shop.length; i++) { if (s.shop[i] && s.gold >= SL.UNIT_BY_ID[s.shop[i]].cost && s.bench.length < 9) SL.buyShop(s, i); } }
        else break;
      }
      if (s.board.length === 0) {
        // test-only nudge: make sure we can afford something
        s.gold = Math.max(s.gold, 5);
        let cheapest = -1, cv = 99;
        for (let i = 0; i < s.shop.length; i++) if (s.shop[i] && SL.UNIT_BY_ID[s.shop[i]].cost < cv) { cv = SL.UNIT_BY_ID[s.shop[i]].cost; cheapest = i; }
        if (cheapest >= 0) SL.buyShop(s, cheapest);
        SL.placeUnit(s, { zone: 'bench', index: 0 }, { zone: 'board', index: 0 });
      }
      const r = SL.beginCombat(s);
      if (!r.ok) { throw new Error('beginCombat failed: ' + r.msg); }
      SL.fastForwardCombat(s);
      continue;
    }
    if (s.phase === 'combat') { SL.fastForwardCombat(s); continue; }
    throw new Error('unexpected phase ' + s.phase);
  }
  if (verbose) {
    console.log(`seed=${seed} end=${s.phase} round=${s.round} hp=${s.hp} gold=${s.gold} level=${s.level} wins=${s.stats.combatsWon} losses=${s.stats.combatsLost} unlocked=${Object.keys(s.questsDone).length} hype=${Math.round(s.hype)} prismatic=${Object.keys(s.prismaticTraits).join(',') || 'none'}`);
  }
  return s;
}

let failures = 0;
function assert(cond, msg) { if (!cond) { failures++; console.error('FAIL: ' + msg); } }

// invariant checks on many seeds
const results = [];
for (let seed = 1; seed <= 30; seed++) {
  try {
    const s = botPlay(seed * 7919, seed <= 5);
    results.push(s);
    assert(['over', 'victory'].includes(s.phase), `seed ${seed}: ended in phase ${s.phase}`);
    assert(s.hp >= 0, `seed ${seed}: negative hp`);
    assert(s.round >= 1 && s.round <= SL.TOTAL_ROUNDS + 1, `seed ${seed}: round out of range ${s.round}`);
    assert(s.board.length + s.bench.length <= 19, `seed ${seed}: too many units`);
  } catch (e) {
    failures++;
    console.error('FAIL seed ' + seed + ': ' + e.message);
  }
}
const victories = results.filter(s => s.phase === 'victory').length;
const avgRound = results.reduce((a, s) => a + s.round, 0) / results.length;
const unlocks = results.reduce((a, s) => a + Object.keys(s.questsDone).length, 0);
console.log(`\n30 games simulated. victories=${victories} avgRoundReached=${avgRound.toFixed(1)} totalQuestUnlocks=${unlocks} failures=${failures}`);

// targeted unit checks
function skipToPlanning(s) { // advance through camp/carousel/augment phases
  let g = 0;
  while (s.phase !== 'planning' && s.phase !== 'combat' && g++ < 10) {
    if (s.phase === 'camp') SL.claimCamp(s);
    else if (s.phase === 'carousel') SL.chooseCarousel(s, 0);
    else if (s.phase === 'augment') SL.chooseAugment(s, 0);
  }
}
const s0 = SL.createGame(42);
assert(s0.phase === 'camp' && s0.round === 1, 'game should start on camp round');
assert(s0.resonanceUnits.length === 3, 'resonance assigned to 3 units');
assert(s0.unlocked.length === SL.UNITS.filter(u => !u.locked).length, 'locked units excluded from shop pool');
SL.claimCamp(s0);
if (s0.phase === 'augment') { s0.augmentChoices = ['golden_start', 'hype_machine', 'second_wind']; SL.chooseAugment(s0, 0); }
assert(s0.phase === 'planning' && s0.shop.length === 5, 'planning phase with 5 shop slots');
// buy first affordable shop unit
let bought = false;
for (let i = 0; i < s0.shop.length; i++) { const r = SL.buyShop(s0, i); if (r.ok) { bought = true; break; } }
assert(bought && s0.bench.length === 2, 'bought a unit to bench (camp unit + bought unit)');
// mixer budget validation
const s1 = SL.createGame(7);
const bad = SL.setMixer(s1, { hp: 999, ad: 0, ap: 0, gold: 0 });
assert(!bad.ok, 'mixer rejects over-budget allocation');
// combat resolves
const s2 = SL.createGame(99);
SL.claimCamp(s2);
if (s2.phase === 'augment') { s2.augmentChoices = ['golden_start', 'hype_machine', 'second_wind']; SL.chooseAugment(s2, 0); }
for (let i = 0; i < s2.shop.length; i++) if (s2.shop[i]) SL.buyShop(s2, i);
let pg = 0;
while (s2.bench.length && s2.board.length < s2.level && pg++ < 20) SL.placeUnit(s2, { zone: 'bench', index: 0 }, { zone: 'board', index: s2.board.length });
const r2 = SL.beginCombat(s2);
assert(r2.ok, 'combat starts with units on board');
SL.fastForwardCombat(s2);
assert(s2.phase !== 'combat', 'combat resolves');
assert(s2.lastCombatWon === true || s2.lastCombatWon === false, 'combat outcome recorded');

// vault mode checks
const sv = SL.createGame(555, { mode: 'vault' });
assert(sv.mode === 'vault', 'vault mode set');
assert(sv.board.length === 1 && SL.UNIT_BY_ID[sv.board[0].unitId].cost === 5, 'vault starts with a random 5-cost on board');
assert(sv.unlocked.length === SL.UNITS.length, 'vault unlocks all units');
// vault bot games
for (let seed = 1; seed <= 10; seed++) {
  try {
    const s = botPlay(seed * 104729, false, { mode: 'vault' });
    assert(['over', 'victory'].includes(s.phase), `vault seed ${seed}: ended in ${s.phase}`);
  } catch (e) { failures++; console.error('FAIL vault seed ' + seed + ': ' + e.message); }
}
// prismatic quests are baked into traits: activating the trait activates the quest
const sp = SL.createGame(777);
sp.phase = 'planning';
sp.board.push({ uid: 'q1', unitId: 'spark', star: 1, items: [] }); // spark has pulse
SL.checkQuests(sp);
assert(!sp.prismaticTraits.pulse, 'pulse not prismatic before quest condition');
SL.addHype(sp, 1000);
SL.checkQuests(sp);
assert(sp.prismaticTraits.pulse === true, 'pulse went prismatic at 1000 hype with quest auto-active');
// every trait has a quest baked in
Object.keys(SL.TRAITS).forEach(t => {
  assert(SL.TRAITS[t].quest && typeof SL.TRAITS[t].quest.check === 'function', 'trait ' + t + ' has a baked-in prismatic quest');
});
// prismatic augments are offered and apply
const sa = SL.createGame(778);
sa.phase = 'augment'; sa.augmentChoices = ['golden_start', 'hype_machine', 'second_wind'];
const g0 = sa.gold;
SL.chooseAugment(sa, 0);
assert(sa.gold >= g0 + 20 && sa.augmentsTaken.includes('golden_start'), 'prismatic augment applied once');
// golden egg: in pool, ticks over rounds, hatches with massive loot
assert(SL.PRISMATIC_AUGMENTS.some(a => a.id === 'golden_egg'), 'golden egg is in the prismatic augment pool');
assert(SL.PRISMATIC_AUGMENTS.some(a => a.id === 'spotlight_deal'), 'delayed 5-cost+item augment (Spotlight Deal) is in the pool');
assert(SL.PRISMATIC_AUGMENTS.length >= 25, 'pool covers the official prismatic archetypes (' + SL.PRISMATIC_AUGMENTS.length + ' augments)');
const se = SL.createGame(779);
se.phase = 'augment'; se.augmentChoices = ['golden_egg', 'golden_start', 'second_wind'];
SL.chooseAugment(se, 0);
assert(se.egg && se.egg.roundsLeft === 4, 'egg active (picked on round 1, 5 rounds to hatch)');
se.board.push({ uid: 'e1', unitId: 'spark', star: 1, items: [] }); // ensure combats can run
const inv0 = se.inventory.length, gold0 = se.gold;
let ticks = 0;
while (se.egg && ticks++ < 10) {
  if (se.phase === 'camp') SL.claimCamp(se);
  else if (se.phase === 'carousel') SL.chooseCarousel(se, 0);
  else if (se.phase === 'augment') SL.chooseAugment(se, 0);
  else { SL.beginCombat(se); SL.fastForwardCombat(se); }
}
assert(!se.egg, 'egg hatched after 5 rounds');
assert(se.inventory.length >= inv0 + 3, 'egg granted 3 full items');
assert(se.gold >= gold0, 'egg granted gold');

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
