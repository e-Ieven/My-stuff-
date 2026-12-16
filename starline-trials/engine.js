/* Starline Trials — offline PvE auto-battler engine.
 * Pure game logic, no DOM. Mechanics mirror a modern auto-battler set:
 * shop/economy, traits with breakpoints + prismatic tiers, unlock quests,
 * Hype, a Decibel mixer, headliner "songs", a random Collab-like trait,
 * components/items, instruments, augments, creep camps and a carousel.
 * All names are original.
 */
(function (root, factory) {
  const SL = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = SL;
  root.SL = SL;
})(typeof self !== 'undefined' ? self : globalThis, function () {
'use strict';

/* ---------------- RNG ---------------- */
function rnd(state) {
  state.rng = (Math.imul(state.rng, 1664525) + 1013904223) >>> 0;
  return state.rng / 4294967296;
}
function pick(state, arr) { return arr[Math.floor(rnd(state) * arr.length)]; }
function shuffle(state, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd(state) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* ---------------- Traits ---------------- */
/* kinds: hype, decibels, songs, resonance, dot, slow, chain, regen, dr,
   stackingAd, abilityAmp, shield, unique.
   Every trait carries its own prismatic `quest` baked in: the quest activates
   as soon as the trait is active on the board (count >= 1). */
const TRAITS = {
  pulse:     { name: 'Pulse',     icon: '📳', kind: 'hype',       bps: [2, 4, 6],        prismatic: 8,  hypePerSec: [0, 4, 8, 14, 24, 40],
               quest: { name: 'Feedback Loop', desc: 'Reach 1000 Hype', check: (s) => s.hype >= 1000 } },
  mixer:     { name: 'Mixer',     icon: '🎚️', kind: 'decibels',   bps: [2, 3, 4],        prismatic: 5,  db: [0, 0, 10, 16, 18, 26],
               quest: { name: 'Full Mix', desc: 'Allocate the full Decibel budget', check: (s) => { const f = computeEffects(s).effects; return f.db > 0 && (s.mixer.hp + s.mixer.ad + s.mixer.ap + s.mixer.gold) >= f.db; } } },
  headliner: { name: 'Headliner', icon: '🎤', kind: 'songs',      bps: [2, 3, 4],        prismatic: 6,  songs: [{ stars: 3, adPct: 8,  apPct: 8 }, { stars: 6, adPct: 16, apPct: 16, asPct: 10 }, { stars: 9, adPct: 30, apPct: 30, asPct: 20, shield: 300 }, { stars: 12, adPct: 45, apPct: 45, asPct: 30, shield: 600 }],
               quest: { name: 'Encore Encore', desc: 'Release a tier-2 Headliner song (6+ stars)', check: (s) => computeEffects(s).effects.hlStars >= 6 } },
  resonance: { name: 'Resonance', icon: '🌐', kind: 'resonance',  bps: [1, 2, 3],        prismatic: 4,  perTraitHpPct: 4, perTraitDmgPct: 3,
               quest: { name: 'Full Circle', desc: 'Field all 3 Resonance units at once', check: (s) => s.resonanceUnits.every(id => s.board.some(u => u.unitId === id)) } },
  ember:     { name: 'Ember',     icon: '🔥', kind: 'dot',        bps: [2, 4, 6],        prismatic: 8,  burnDps: [0, 12, 24, 40, 70],
               quest: { name: 'Crescendo', desc: 'Win a combat with 6+ active traits', check: (s) => s.lastCombatWon === true && s.lastCombatTraits >= 6 } },
  frost:     { name: 'Frostbite', icon: '❄️', kind: 'slow',       bps: [2, 4, 6],        prismatic: 8,  slowPct: [0, 20, 35, 50, 70], slowDur: 2,
               quest: { name: 'Deep Freeze', desc: 'Win 3 combats in a row', check: (s) => s.streak >= 3 } },
  volt:      { name: 'Voltaic',   icon: '⚡', kind: 'chain',      bps: [2, 4, 6],        prismatic: 8,  chainEvery: [0, 3, 3, 2, 2], chainPct: [0, 30, 45, 60, 90],
               quest: { name: 'High Voltage', desc: 'Field 4 unique Voltaic units', check: (s) => new Set(s.board.filter(u => unitTraits(s, u).includes('volt')).map(u => u.unitId)).size >= 4 } },
  grove:     { name: 'Grove',     icon: '🌿', kind: 'regen',      bps: [2, 4, 6],        prismatic: 8,  regenPct: [0, 1.0, 2.0, 3.5, 5.5],
               quest: { name: 'Circle of Life', desc: '3-star a unit while Grove 2+ is active', check: (s, c) => (c.grove || 0) >= 2 && (s.board.some(u => u.star === 3) || s.bench.some(u => u.star === 3)) } },
  iron:      { name: 'Ironclad',  icon: '🛡️', kind: 'dr',         bps: [2, 4, 6],        prismatic: 8,  drPct: [0, 12, 22, 34, 50], armor: [0, 20, 35, 55, 85],
               quest: { name: 'Unbreakable', desc: 'Reach level 10', check: (s) => s.level >= 10 } },
  blade:     { name: 'Bladedancer', icon: '🗡️', kind: 'stackingAd', bps: [2, 4, 6],      prismatic: 8,  adPerStack: [0, 3, 5, 8, 13], maxStacks: [0, 8, 12, 18, 30],
               quest: { name: 'Blade Storm', desc: 'Field 5 Bladedancer units', check: (s, c) => (c.blade || 0) >= 5 } },
  arcane:    { name: 'Arcane',    icon: '🔮', kind: 'abilityAmp', bps: [2, 4, 6],        prismatic: 8,  ampPct: [0, 15, 30, 50, 80], manaOnKill: [0, 10, 15, 25, 40],
               quest: { name: 'Full Band', desc: 'Have 5+ different non-unique traits active at once', check: (s) => countActiveTraits(s) >= 5 } },
  warden:    { name: 'Warden',    icon: '🏰', kind: 'shield',     bps: [2, 4, 6],        prismatic: 8,  shield: [0, 150, 300, 500, 900],
               quest: { name: 'Last Bastion', desc: 'Win a combat with Warden 4+ active', check: (s, c) => s.lastCombatWon === true && (c.warden || 0) >= 4 } },
};
const UNIQUE_TRAITS = {
  phoenix:   { name: 'Phoenix Song',   icon: '🔥', kind: 'unique', desc: 'Revives once at 40% HP and burns all enemies on revive.' },
  leviathan: { name: 'Leviathan Deep', icon: '🌊', kind: 'unique', desc: 'Massive HP; abilities also heal the lowest ally.' },
  tempest:   { name: 'Tempest Eye',    icon: '🌀', kind: 'unique', desc: 'Every 3rd attack strikes all enemies; team gains mana on kill.' },
  diva:      { name: 'Diva Encore',    icon: '👑', kind: 'unique', desc: 'Songs release twice; team gains gold on kill.' },
};

/* ---------------- Units ---------------- */
/* ability types: bolt, nova, slam, rain, heal, shieldAll, buff, summon, execute */
function U(id, name, cost, traits, glyph, color, hp, ad, ap, as, range, ability, extra) {
  return Object.assign({ id, name, cost, traits, glyph, color, hp, ad, ap, as, range, mana: 100, ability }, extra || {});
}
const UNITS = [
  // 1-cost
  U('cinder', 'Cinder', 1, ['ember'], '🕯️', '#ff8c42', 480, 9, 0, 0.85, 1, { type: 'bolt', mult: 2.2, apScale: 0.6 }),
  U('spark',  'Spark',  1, ['volt', 'pulse'], '✨', '#ffe066', 440, 8, 4, 0.9, 2, { type: 'bolt', mult: 1.8, apScale: 0.7 }),
  U('wisp',   'Wisp',   1, ['arcane', 'frost'], '🫧', '#9be7ff', 420, 7, 8, 0.85, 3, { type: 'bolt', mult: 2.0, apScale: 0.8 }),
  U('thorn',  'Thorn',  1, ['grove', 'iron'], '🌵', '#7bd88f', 560, 8, 0, 0.8, 1, { type: 'slam', mult: 1.6 }),
  U('dart',   'Dart',   1, ['blade', 'volt'], '🏹', '#c3a6ff', 400, 10, 2, 0.95, 3, { type: 'bolt', mult: 1.4, adScale: 1.2 }),
  U('pip',    'Pip',    1, ['headliner', 'mixer'], '🎵', '#ff9ff3', 430, 7, 5, 0.9, 2, { type: 'bolt', mult: 1.8, apScale: 0.7 }),
  U('rook',   'Rook',   1, ['iron', 'warden'], '🗿', '#b0b7c3', 620, 8, 0, 0.75, 1, { type: 'slam', mult: 1.8 }),
  U('mote',   'Mote',   1, ['frost', 'arcane'], '💠', '#a0e8ff', 410, 7, 9, 0.85, 3, { type: 'nova', mult: 1.6, radius: 1 }),
  // 2-cost
  U('blaze',  'Blaze',  2, ['ember', 'blade'], '🔥', '#ff6b35', 650, 14, 4, 0.9, 1, { type: 'nova', mult: 2.2, radius: 1 }),
  U('static', 'Static', 2, ['volt', 'pulse'], '⚡', '#fff35c', 600, 13, 8, 0.95, 3, { type: 'bolt', mult: 2.0, apScale: 0.9 }),
  U('reeds',  'Reeds',  2, ['grove', 'mixer'], '🎋', '#8ce99a', 700, 11, 6, 0.85, 2, { type: 'heal', healMult: 2.5, apScale: 1.0 }),
  U('guard',  'Guard',  2, ['iron', 'warden'], '🛡️', '#adb5bd', 780, 13, 0, 0.8, 1, { type: 'slam', mult: 2.2 }),
  U('swift',  'Swift',  2, ['blade', 'frost'], '💨', '#d0bfff', 580, 17, 3, 1.0, 2, { type: 'slam', mult: 1.7 }),
  U('chorus', 'Chorus', 2, ['headliner', 'arcane'], '🎶', '#ffa8dd', 600, 12, 14, 0.9, 3, { type: 'rain', mult: 1.2, apScale: 0.8 }),
  U('hex',    'Hex',    2, ['arcane', 'mixer'], '🕸️', '#b197fc', 620, 13, 16, 0.85, 3, { type: 'bolt', mult: 2.6, apScale: 1.0 }, { locked: true, quest: 'items3' }),
  // 3-cost
  U('wildfire', 'Wildfire', 3, ['ember', 'arcane'], '🌋', '#ff922b', 900, 20, 24, 0.9, 3, { type: 'rain', mult: 2.0, apScale: 1.0 }),
  U('frostmage', 'Frostmage', 3, ['frost', 'arcane'], '🧊', '#74c0fc', 850, 18, 30, 0.85, 4, { type: 'nova', mult: 3.0, radius: 2 }),
  U('voltan', 'Voltan', 3, ['volt', 'blade'], '🔋', '#ffd43b', 880, 26, 14, 1.0, 3, { type: 'bolt', mult: 2.4, apScale: 0.8 }),
  U('bastion', 'Bastion', 3, ['warden', 'iron'], '🏯', '#a9b4c2', 1050, 22, 0, 0.8, 1, { type: 'slam', mult: 2.6, aoe: 1 }),
  U('druid',  'Druid',  3, ['grove', 'headliner'], '🦌', '#69db7c', 950, 20, 18, 0.9, 3, { type: 'heal', healMult: 4.0, apScale: 1.2 }),
  U('duelist', 'Duelist', 3, ['blade', 'iron'], '⚔️', '#e8b4ff', 920, 30, 6, 1.0, 1, { type: 'execute', mult: 2.4, threshold: 0.35 }),
  U('zephyr', 'Zephyr', 3, ['frost', 'volt'], '🍃', '#a5f3fc', 860, 24, 20, 1.0, 3, { type: 'rain', mult: 1.8, apScale: 0.9 }, { locked: true, quest: 'traits6' }),
  // 4-cost
  U('inferno', 'Inferno', 4, ['ember', 'pulse'], '☄️', '#fa5252', 1250, 32, 30, 0.95, 3, { type: 'rain', mult: 3.2, apScale: 1.0 }, { locked: true, quest: 'ember4' }),
  U('glacier', 'Glacier', 4, ['frost', 'warden'], '🧊', '#66d9e8', 1300, 28, 24, 0.9, 2, { type: 'shieldAll', shieldMult: 5.0, apScale: 0.8 }),
  U('storm',  'Storm',  4, ['volt', 'arcane'], '🌩️', '#ffd43b', 1200, 34, 40, 1.0, 4, { type: 'rain', mult: 2.6, apScale: 1.1 }, { locked: true, quest: 'winstreak3' }),
  U('juggernaut', 'Juggernaut', 4, ['iron', 'grove'], '🦍', '#a08a6e', 1450, 36, 0, 0.85, 1, { type: 'slam', mult: 3.0, aoe: 1 }),
  U('maestro', 'Maestro', 4, ['headliner', 'mixer'], '🎼', '#f783ac', 1150, 28, 42, 0.95, 4, { type: 'buff', adPct: 25, asPct: 25, ap: 20 }, { locked: true, quest: 'headliner3' }),
  // 5-cost
  U('phoenix', 'Phoenix', 5, ['ember', 'phoenix'], '🐦‍🔥', '#ff8787', 1700, 45, 55, 0.95, 3, { type: 'rain', mult: 4.0, apScale: 1.0 }, { locked: true, quest: 'threestar' }),
  U('leviathan', 'Leviathan', 5, ['grove', 'leviathan'], '🐋', '#339af0', 2100, 40, 45, 0.85, 2, { type: 'nova', mult: 4.5, radius: 2, healMult: 2.0 }, { locked: true, quest: 'lv9' }),
  U('tempest', 'Tempest', 5, ['volt', 'tempest'], '🌀', '#63e6be', 1600, 52, 40, 1.05, 4, { type: 'bolt', mult: 3.4, apScale: 0.9 }, { locked: true, quest: 'rich' }),
  U('diva',   'Diva',   5, ['headliner', 'diva'], '👑', '#fcc2d7', 1650, 44, 60, 1.0, 4, { type: 'rain', mult: 3.0, apScale: 1.2 }, { locked: true, quest: 'songs' }),
];
const UNIT_BY_ID = Object.fromEntries(UNITS.map(u => [u.id, u]));
const POOL_COPIES = { 1: 29, 2: 22, 3: 18, 4: 12, 5: 10 };

/* ---------------- Unlock quests ---------------- */
const QUESTS = {
  lv9:         { text: 'Reach level 9',                       unit: 'leviathan' },
  threestar:   { text: '3-star any unit',                     unit: 'phoenix' },
  rich:        { text: 'Hold 40+ gold at once',               unit: 'tempest' },
  traits6:     { text: 'Have 6+ active traits on your board', unit: 'zephyr' },
  items3:      { text: 'Equip 3 full items on your board',    unit: 'hex' },
  ember4:      { text: 'Field 4 unique Ember units',          unit: 'inferno' },
  winstreak3:  { text: 'Win 3 combats in a row',             unit: 'storm' },
  headliner3:  { text: 'Field 3 Headliner units',             unit: 'maestro' },
  songs:       { text: 'Release a Headliner song (6+ stars)', unit: 'diva' },
};

/* ---------------- Items ---------------- */
const COMPONENTS = {
  sword: { name: 'Steel Edge',  icon: '🗡️', stats: { ad: 10 },            trait: 'blade' },
  rod:   { name: 'Focus Rod',   icon: '🔮', stats: { ap: 15 },            trait: 'arcane' },
  bow:   { name: 'String Bow',  icon: '🏹', stats: { asPct: 15 },        trait: 'volt' },
  armor: { name: 'Plate',       icon: '🛡️', stats: { armor: 20 },       trait: 'iron' },
  cloak: { name: 'Veil',        icon: '🧣', stats: { mr: 20 },           trait: 'warden' },
  belt:  { name: 'Vigor Belt',  icon: '💪', stats: { hp: 100 },         trait: 'grove' },
  tear:  { name: 'Spark Tear',  icon: '💧', stats: { mana: 20 },         trait: 'pulse' },
  charm: { name: 'Rune Charm',  icon: '📿', stats: { crit: 15 },         trait: null },
};
/* pair key "a+b" sorted -> item id */
const ITEMS = {
  duskblade:  { name: 'Duskblade',    icon: '🌑', stats: { ad: 20, crit: 25 }, effect: 'crit',      desc: '+25% crit; crits deal +40% damage' },
  crescendo:  { name: 'Crescendo',    icon: '🎵', stats: { ap: 30, crit: 25 }, effect: 'apcrit',    desc: 'Abilities can crit (+40% damage)' },
  twinstring: { name: 'Twinstring',   icon: '🏹', stats: { asPct: 40, ad: 10 }, effect: 'double', desc: '25% chance to attack twice' },
  bulwark:    { name: 'Bulwark',      icon: '🧱', stats: { armor: 50, hp: 150 }, effect: 'dr',   desc: 'Holder takes 15% less damage' },
  wardrobe:   { name: 'Wardrobe',     icon: '🧥', stats: { mr: 50, hp: 150 }, effect: 'shieldcast', desc: 'Shield self for 200 on cast' },
  heartroot:  { name: 'Heartroot',    icon: '❤️', stats: { hp: 400 },        effect: 'regen',       desc: 'Regenerate 2% max HP per second' },
  manafont:   { name: 'Manafont',     icon: '⛲', stats: { mana: 40, ap: 10 }, effect: 'manaonhit', desc: '+8 mana on hit' },
  fatespinner:{ name: 'Fatespinner',  icon: '🎰', stats: { crit: 40, ad: 10, ap: 10 }, effect: 'goldkill', desc: 'Kills have 25% chance to drop 1 gold' },
  hextech:    { name: 'Hextech',      icon: '⚙️', stats: { ad: 15, ap: 20 },  effect: 'omnivamp',    desc: 'Heal for 25% of damage dealt' },
  repeater:   { name: 'Repeater',     icon: '🔁', stats: { ad: 15, asPct: 30 }, effect: 'double', desc: '25% chance to attack twice' },
  skirmish:   { name: 'Skirmisher',   icon: '🐺', stats: { ad: 15, armor: 25 }, effect: 'lifesteal', desc: 'Heal for 30% of attack damage' },
  siphon:     { name: 'Siphon',       icon: '🧛', stats: { ad: 15, mr: 25 },  effect: 'healkill',    desc: 'Heal 150 on kill' },
  bruiser:    { name: 'Bruiser',      icon: '🥊', stats: { ad: 15, hp: 250 }, effect: null, desc: '' },
  manabane:   { name: 'Manabane',     icon: '🔥', stats: { ad: 15, mana: 20 }, effect: 'burnhit', desc: 'Attacks burn for 20 magic dmg/s (3s)' },
  amp:        { name: 'Amp (Instrument)', icon: '🎸', stats: { asPct: 20, ap: 10 }, effect: 'instrument', desc: 'Empowers adjacent allies: +2% HP regen / 3s, +10% AS' },
  aegis:      { name: 'Aegis',        icon: '🛡️', stats: { ap: 20, armor: 25 }, effect: null, desc: '' },
  hexward:    { name: 'Hexward',      icon: '🔰', stats: { ap: 20, mr: 25 },  effect: 'shieldcast', desc: 'Shield self for 200 on cast' },
  revenant:   { name: 'Revenant',     icon: '🧟', stats: { ap: 20, hp: 250 }, effect: 'heallow',   desc: 'On cast, heal lowest ally for 300' },
  mindwell:   { name: 'Mindwell',     icon: '🌀', stats: { ap: 25, mana: 30 }, effect: 'manaonhit', desc: '+8 mana on hit' },
  sentinel:   { name: 'Sentinel',     icon: '🦅', stats: { asPct: 25, armor: 25 }, effect: 'shieldkill', desc: 'Shield self for 150 on kill' },
  veilshot:   { name: 'Veilshot',     icon: '🏹', stats: { asPct: 25, mr: 25 }, effect: null, desc: '' },
  swiftplate: { name: 'Swiftplate',   icon: '👟', stats: { asPct: 25, hp: 200 }, effect: null, desc: '' },
  overdrive:  { name: 'Overdrive',    icon: '🏎️', stats: { asPct: 30, mana: 20 }, effect: 'askill',  desc: '+15% AS on kill (stacks)' },
  stoneplate: { name: 'Stoneplate',   icon: '🪨', stats: { armor: 30, mr: 30 }, effect: 'teamshield', desc: 'At combat start, shield team for 100' },
  titan:      { name: 'Titanplate',   icon: '🗿', stats: { armor: 25, hp: 300, ad: 10 }, effect: 'stacking', desc: 'Gain +5 AD and +5 armor every attack (stacks)' },
  sageplate:  { name: 'Sageplate',    icon: '📿', stats: { armor: 25, mana: 25 }, effect: null, desc: '' },
  druidic:    { name: 'Druidic',      icon: '🌰', stats: { mr: 25, hp: 300 }, effect: 'healcast', desc: 'Heal self for 10% max HP on cast' },
  oracle:     { name: 'Oracle',       icon: '👁️', stats: { mr: 25, mana: 25 }, effect: 'manaregen', desc: 'Team regenerates 5 mana per second' },
  fontplate:  { name: 'Fontplate',    icon: '⛲', stats: { hp: 300, mana: 25 }, effect: null, desc: '' },
};
const RECIPES = {
  'armor+armor': 'bulwark', 'armor+belt': 'titan', 'armor+cloak': 'stoneplate', 'armor+sword': 'skirmish', 'armor+tear': 'sageplate', 'armor+bow': 'sentinel', 'armor+rod': 'aegis',
  'belt+belt': 'heartroot', 'belt+cloak': 'druidic', 'belt+tear': 'fontplate',
  'bow+bow': 'twinstring', 'bow+rod': 'amp', 'bow+cloak': 'veilshot',
  'charm+charm': 'fatespinner',
  'cloak+cloak': 'wardrobe', 'cloak+rod': 'hexward', 'cloak+tear': 'oracle',
  'rod+rod': 'crescendo', 'rod+sword': 'hextech', 'rod+tear': 'mindwell',
  'sword+sword': 'duskblade', 'sword+bow': 'repeater', 'sword+cloak': 'siphon', 'sword+tear': 'manabane',
  'tear+tear': 'manafont',
};
function recipeFor(a, b) {
  const key = [a, b].sort().join('+');
  return RECIPES[key] || null;
}
function emblemFor(component) {
  const c = COMPONENTS[component];
  if (!c || !c.trait) return null;
  const t = TRAITS[c.trait];
  return { id: 'emblem_' + c.trait, name: t.name + ' Emblem', icon: t.icon, emblem: c.trait, stats: {}, desc: 'Holder gains the ' + t.name + ' trait' };
}

/* ---------------- Prismatic augments ---------------- */
/* Augment rounds offer ONLY prismatic (gold-tier) augments. Trait prismatic quests
 * are baked into the traits themselves and activate automatically. */
const PRISMATIC_AUGMENTS = [
  { id: 'golden_start',    name: 'Golden Start',      desc: '+20 gold', fx: s => { s.gold += 20; } },
  { id: 'crowd_champion',  name: 'Crowd Champion',    desc: 'Team gains +15% max HP and +15% AD', fx: s => { s.mods.teamHpPct += 15; s.mods.teamAdPct += 15; } },
  { id: 'mythic_ap',       name: 'Mythic Focus',      desc: 'Team gains +40 AP', fx: s => { s.mods.teamAp += 40; } },
  { id: 'overclocked',     name: 'Overclocked',       desc: 'Team gains +30% attack speed', fx: s => { s.mods.teamAsPct += 30; } },
  { id: 'bulwark_protocol', name: 'Bulwark Protocol', desc: 'Team takes 20% less damage', fx: s => { s.mods.teamDrPct += 20; } },
  { id: 'golden_ticket',   name: 'Golden Ticket',     desc: 'Gain a random 5-cost unit (or +15 gold if bench is full)', fx: s => { const fives = UNITS.filter(u => u.cost === 5 && s.pool[u.id] > 0); if (fives.length && s.bench.length < 9) { const id = pick(s, fives).id; s.pool[id] -= 1; addUnit(s, s.bench, id, 1); } else s.gold += 15; } },
  { id: 'hype_machine',    name: 'Hype Machine',      desc: '+400 Hype', fx: s => { addHype(s, 400); } },
  { id: 'encore_size',     name: 'Encore Seating',    desc: '+1 max team size for the rest of the game', fx: s => { s.mods.boardSize += 1; } },
  { id: 'treasure_chest',  name: 'Treasure Chest',    desc: 'Gain 2 full items and 2 components', fx: s => { s.inventory.push(randomFullItem(s), randomFullItem(s), pickComp(s), pickComp(s)); } },
  { id: 'prismatic_edge',  name: 'Prismatic Edge',    desc: 'All active traits count +1', fx: s => { s.mods.traitBonus += 1; } },
  { id: 'interest_king',   name: 'Interest King',     desc: 'Interest cap raised to 10', fx: s => { s.mods.interestCap = 10; } },
  { id: 'second_wind',     name: 'Second Wind',       desc: 'Restore 30 HP', fx: s => { s.hp = Math.min(100, s.hp + 30); } },
  { id: 'golden_egg',      name: 'Golden Egg',        desc: 'Hatches after 5 rounds into massive loot: 30 gold, 3 full items, a 5-cost, and a Prismatic trait', fx: s => { s.egg = { roundsLeft: 5 }; } },
  // --- added from the official prismatic archetypes (original names/effects) ---
  { id: 'spotlight_deal',  name: 'Spotlight Deal',    desc: 'Gain a random 5-cost holding a full item — it joins your bench at stage 6 and can\'t be fielded before', fx: s => { const fives = UNITS.filter(u => u.cost === 5); s.pendingDrop = { unitId: pick(s, fives).id, item: randomFullItem(s), stage: 6 }; } },
  { id: 'momentum',        name: 'Momentum',          desc: '+10 XP now; +2 XP every time you buy XP', fx: s => { gainXP(s, 10); s.mods.xpPerBuy += 2; } },
  { id: 'ascension',       name: 'Ascension',         desc: 'At level 6 gain a component; at level 9 gain a random 2-star 5-cost', fx: s => { s.mods.ascension = true; } },
  { id: 'intermission',    name: 'Intermission',      desc: 'Shop disabled for 3 rounds, then +32 XP', fx: s => { s.mods.shopDisabledUntil = s.round + 3; s.mods.pendingXp = { round: s.round + 3, xp: 32 }; } },
  { id: 'shapeshift',      name: 'Shapeshift',        desc: 'Board units become random units one cost tier higher (max 5-cost); items reforged; +1 full item', fx: s => {
      s.board.forEach(u => { const def = UNIT_BY_ID[u.unitId]; const nc = Math.min(5, def.cost + 1); const pool = UNITS.filter(x => x.cost === nc); u.unitId = pick(s, pool).id; });
      s.board.forEach(u => { u.items.forEach(it => s.inventory.push(it)); u.items = []; });
      s.inventory.push(randomFullItem(s));
    } },
  { id: 'star_parcel',     name: 'Star Parcel',       desc: 'Gain random units worth 26 gold (at least one 5-cost)', fx: s => { let v = 0; const fives = UNITS.filter(u => u.cost === 5 && s.pool[u.id] > 0); if (fives.length && s.bench.length < 9) { const id = pick(s, fives).id; s.pool[id] -= 1; addUnit(s, s.bench, id, 1); v += 5; } while (v < 26 && s.bench.length < 9) { const c = 1 + Math.floor(rnd(s) * 4); const pool = UNITS.filter(u => u.cost === c && s.pool[u.id] > 0 && s.unlocked.includes(u.id)); if (!pool.length) break; const id = pick(s, pool).id; s.pool[id] -= 1; addUnit(s, s.bench, id, 1); v += c; } } },
  { id: 'echo_chamber',    name: 'Echo Chamber',     desc: 'Gain 2 copies of champions you already own', fx: s => { const owned = [...new Set(s.board.concat(s.bench).map(u => u.unitId))].filter(id => s.pool[id] > 0); shuffle(s, owned); owned.slice(0, 2).forEach(id => { s.pool[id] -= 1; addUnit(s, s.bench, id, 1); }); } },
  { id: 'score_big',       name: 'Score Big',         desc: 'Gain 2 Fatespinners now and another after 5 combats', fx: s => { s.inventory.push('fatespinner', 'fatespinner'); s.pendingItems.push({ item: 'fatespinner', afterCombats: 5 }); } },
  { id: 'relic_cache',     name: 'Relic Cache',       desc: 'Gain 2 full items and a component', fx: s => { s.inventory.push(randomFullItem(s), randomFullItem(s), pickComp(s)); } },
  { id: 'scaling_stars',   name: 'Scaling Stars',     desc: 'Team gains +3.5% AD and AP per level', fx: s => { s.mods.adPctPerLevel += 3.5; } },
  { id: 'bloodline',       name: 'Bloodline',         desc: 'Team gains 12% omnivamp', fx: s => { s.mods.omnivamp += 12; } },
  { id: 'refund_rolls',    name: 'Refund Rolls',      desc: '45% chance each reroll refunds its cost', fx: s => { s.mods.rerollRefund += 0.45; } },
  { id: 'relic_anvil',     name: 'Relic Anvil',       desc: 'A full item now and after every 10 combats', fx: s => { s.inventory.push(randomFullItem(s)); s.pendingItems.push({ item: 'randomFull', afterCombats: 10 }); } },
  { id: 'daily_routine',   name: 'Daily Routine',     desc: 'At the start of each stage, gain a random bonus (gold, item or XP)', fx: s => { s.mods.stageBonus = true; } },
  { id: 'front_row',       name: 'Front Row',         desc: '+30 HP per unit in the front row', fx: s => { s.mods.frontRowHp = 30; } },
  { id: 'double_headliner', name: 'Double Headliner', desc: 'Gain two 5-costs; while you field a 5-cost, your 1-4 cost units take 8% less damage', fx: s => { for (let k = 0; k < 2; k++) { const fives = UNITS.filter(u => u.cost === 5 && s.pool[u.id] > 0); if (fives.length && s.bench.length < 9) { const id = pick(s, fives).id; s.pool[id] -= 1; addUnit(s, s.bench, id, 1); } } s.mods.lowCostDrIfFive = true; } },
  { id: 'aim_high',        name: 'Aim High',          desc: 'The first 2 times you buy a locked 5-cost, gain a full item', fx: s => { s.mods.unlockItemCharges += 2; } },
  { id: 'fan_club',        name: 'Fan Club',          desc: 'After each combat, 50% chance to gain a random champion', fx: s => { s.mods.fanClub = true; } },
  { id: 'lucky_cache',     name: 'Lucky Cache',       desc: 'At stage 5, gain a full item and 10 gold', fx: s => { s.mods.luckyChest = true; } },
];
function hatchEgg(s) {
  s.gold += 30;
  const items = [randomFullItem(s), randomFullItem(s), randomFullItem(s)];
  items.forEach(i => s.inventory.push(i));
  const fives = UNITS.filter(u => u.cost === 5 && s.pool[u.id] > 0);
  let unitTxt = '';
  if (fives.length && s.bench.length < 9) { const id = pick(s, fives).id; s.pool[id] -= 1; addUnit(s, s.bench, id, 1); unitTxt = ', ' + UNIT_BY_ID[id].glyph + ' ' + UNIT_BY_ID[id].name; }
  else s.gold += 15;
  const counts = traitCounts(s, s.board);
  const candidates = Object.keys(counts).filter(t => TRAITS[t] && !s.prismaticTraits[t]);
  let traitTxt = '';
  if (candidates.length) {
    const t = pick(s, candidates);
    s.prismaticTraits[t] = true;
    traitTxt = ', and ' + TRAITS[t].name + ' goes PRISMATIC';
  }
  logMsg(s, '🥚💥 The Golden Egg hatched! +30 gold, 3 full items' + unitTxt + traitTxt + '!');
}

/* ---------------- Economy / progression tables ---------------- */
const SHOP_ODDS = { // by level: [1,2,3,4,5 cost %]
  2: [75, 25, 0, 0, 0], 3: [60, 35, 5, 0, 0], 4: [45, 35, 18, 2, 0], 5: [25, 40, 30, 4, 1],
  6: [20, 30, 38, 10, 2], 7: [15, 25, 35, 18, 7], 8: [10, 20, 30, 25, 15], 9: [5, 15, 25, 30, 25], 10: [2, 8, 20, 35, 35],
};
const XP_NEXT = { 2: 2, 3: 6, 4: 10, 5: 20, 6: 36, 7: 56, 8: 80, 9: 110, 10: Infinity };
const STAGE_DMG = [0, 2, 2, 3, 3, 4, 4, 6]; // indexed by stage (1..)
const HYPE_REWARDS = [
  { at: 150, text: '8 gold', fx: s => { s.gold += 8; } },
  { at: 400, text: 'a component', fx: s => { s.inventory.push(pickComp(s)); } },
  { at: 800, text: '+10% team AD/AP', fx: s => { s.mods.teamAdPct += 10; s.mods.teamAp += 10; } },
  { at: 1400, text: 'a full item', fx: s => { s.inventory.push(randomFullItem(s)); } },
  { at: 2400, text: '+15% team damage amp', fx: s => { s.mods.teamDmgAmp += 15; } },
];
const TOTAL_ROUNDS = 24;
const CAMP_ROUNDS = [1, 8, 15, 22];
const CAROUSEL_ROUNDS = [6, 12, 18];
const AUGMENT_ROUNDS = [2, 5, 9, 13, 17, 21]; // one prismatic augment choice per stage, every stage
const ELITE_ROUNDS = [5, 10, 15, 20];

/* ---------------- Game state ---------------- */
/* opts.mode: 'trials' (default) or 'vault' (Choncc's-Treasure-style:
 * start with a random 5-cost, all units unlocked, boosted 5-cost shop odds,
 * loot orbs after carousels, comeback cache below 50 HP). */
function createGame(seed, opts) {
  const s = {
    mode: (opts && opts.mode) || 'trials',
    rng: (seed >>> 0) || 1,
    round: 1, stage: 1,
    hp: 100, gold: 10, level: 2, xp: 0,
    board: [],            // {uid, unitId, star, items:[itemId]}
    bench: [],            // same shape
    shop: [],
    pool: {},             // unitId -> copies left
    inventory: [],        // item ids (components, full items, emblems)
    unlocked: UNITS.filter(u => !u.locked).map(u => u.id),
    questsDone: {},
    hype: 0, hypeRewardsTaken: 0,
    prismaticTraits: {},  // traitId -> true (quest completed; quests are baked into traits)
    augmentsTaken: [],    // prismatic augment ids taken
    egg: null,            // {roundsLeft} when the Golden Egg augment is active
    pendingDrop: null,    // {unitId, item, stage} Spotlight Deal
    pendingItems: [],    // {item, afterCombats} delayed item grants
    lastBonusStage: 0,
    asc6: false, asc9: false, luckyChestDone: false,
    mixer: { hp: 0, ad: 0, ap: 0, gold: 0 },
    mods: { goldPerRound: 0, rerollCost: 2, shopSlots: 5, interestCap: 5, teamHpPct: 0, teamAdPct: 0, teamAp: 0, teamAsPct: 0, teamDrPct: 0, teamDmgAmp: 0, streakBonus: 0, boardSize: 0, traitBonus: 0, xpPerBuy: 0, shopDisabledUntil: 0, pendingXp: null, ascension: false, adPctPerLevel: 0, omnivamp: 0, rerollRefund: 0, frontRowHp: 0, lowCostDrIfFive: false, unlockItemCharges: 0, fanClub: false, stageBonus: false, luckyChest: false },
    streak: 0,            // +win / -loss
    wins: 0,
    phase: 'planning',    // planning | combat | over | victory
    combat: null,
    carouselOffers: null,
    augmentChoices: null,
    resonanceUnits: [],   // unit ids granted the Resonance trait this game
    lastCombatWon: null, lastCombatTraits: 0,
    log: [],
    stats: { kills: 0, threestars: 0, maxGold: 0, combatsWon: 0, combatsLost: 0 },
  };
  UNITS.forEach(u => { s.pool[u.id] = POOL_COPIES[u.cost]; });
  const candidates = shuffle(s, UNITS.map(u => u.id).filter(id => UNIT_BY_ID[id].cost >= 2 && UNIT_BY_ID[id].cost <= 4));
  s.resonanceUnits = candidates.slice(0, 3);
  if (s.mode === 'vault') {
    s.unlocked = UNITS.map(u => u.id);
    const fives = UNITS.filter(u => u.cost === 5);
    const id = pick(s, fives).id;
    s.pool[id] -= 1;
    s.board.push({ uid: 'u' + (++uidCounter), unitId: id, star: 1, items: [] });
    s.gold += 4;
    s.vaultComeback = false;
    logMsg(s, '🏺 Vault run: you start with ' + UNIT_BY_ID[id].glyph + ' ' + UNIT_BY_ID[id].name + ' (5-cost)!');
  }
  startRound(s);
  logMsg(s, (s.mode === 'vault' ? 'The Starline Vault — treasure run.' : 'The Starline Trials begin.') + ' Survive all ' + TOTAL_ROUNDS + ' rounds!');
  return s;
}
function logMsg(s, msg) { s.log.push({ round: s.round, msg }); if (s.log.length > 80) s.log.shift(); }
function pickComp(s) { return pick(s, Object.keys(COMPONENTS)); }
function randomFullItem(s) { return pick(s, Object.keys(ITEMS)); }

/* ---------------- Traits / board ---------------- */
function unitTraits(s, u) {
  const def = UNIT_BY_ID[u.unitId];
  const t = def.traits.slice();
  if (s.resonanceUnits.includes(u.unitId)) t.push('resonance');
  u.items.forEach(it => {
    const e = emblemOf(it);
    if (e) t.push(e.emblem);
  });
  return t;
}
function emblemOf(itemId) {
  if (typeof itemId === 'string' && itemId.startsWith('emblem_')) return { emblem: itemId.slice(7) };
  return null;
}
function traitCounts(s, units) {
  const counts = {};
  units.forEach(u => unitTraits(s, u).forEach(t => { counts[t] = (counts[t] || 0) + 1; }));
  return counts;
}
function countActiveTraits(s) {
  const counts = traitCounts(s, s.board);
  return Object.keys(counts).filter(t => !UNIQUE_TRAITS[t] && counts[t] >= 1).length;
}
function tierOf(count, trait) {
  const def = TRAITS[trait];
  if (!def) return 0;
  let tier = 0;
  def.bps.forEach((bp, i) => { if (count >= bp) tier = i + 1; });
  if (def.prismatic && count >= def.prismatic) tier = def.bps.length + 1;
  return tier;
}
function isPrismatic(s, trait, count) {
  const def = TRAITS[trait];
  if (!def || !def.prismatic) return false;
  return s.prismaticTraits[trait] === true || count >= def.prismatic;
}

/* compute all team effects from the board; returns {effects, counts} */
function boardSize(s) { return s.level + (s.mods.boardSize || 0); }
function computeEffects(s) {
  const counts = traitCounts(s, s.board);
  const effCounts = {};
  Object.keys(counts).forEach(t => { effCounts[t] = counts[t] + (s.mods.traitBonus || 0); });
  const fx = {
    teamHpPct: s.mods.teamHpPct, teamAdPct: s.mods.teamAdPct, teamAp: s.mods.teamAp,
    teamAsPct: s.mods.teamAsPct, teamDrPct: s.mods.teamDrPct, teamDmgAmp: s.mods.teamDmgAmp,
    burnDps: 0, slowPct: 0, chainEvery: Infinity, chainPct: 0, regenPct: 0, armor: 0,
    adPerStack: 0, maxStacks: 0, ampPct: 0, manaOnKill: 0, shield: 0, hypePerSec: 0, db: 0,
    omnivamp: s.mods.omnivamp || 0, teamHpFlat: 0,
  };
  fx.teamAdPct += (s.mods.adPctPerLevel || 0) * s.level;
  fx.teamAp += (s.mods.adPctPerLevel || 0) * s.level;
  if (s.mods.frontRowHp) fx.teamHpFlat = s.mods.frontRowHp * s.board.slice(0, 7).length; // front row = first 7 board slots
  if (s.mods.lowCostDrIfFive && s.board.some(u => UNIT_BY_ID[u.unitId].cost === 5)) fx.teamDrPct += 8;
  Object.keys(effCounts).forEach(t => {
    const def = TRAITS[t];
    if (!def) return;
    const c = effCounts[t];
    const prism = isPrismatic(s, t, c);
    const tier = prism ? def.bps.length + 1 : tierOf(c, t);
    if (tier <= 0) return;
    switch (def.kind) {
      case 'hype': fx.hypePerSec += def.hypePerSec[tier] || 0; break;
      case 'decibels': fx.db = Math.max(fx.db, def.db[tier] || 0); break;
      case 'dot': fx.burnDps += def.burnDps[tier] || 0; break;
      case 'slow': fx.slowPct = Math.max(fx.slowPct, def.slowPct[tier] || 0); break;
      case 'chain': fx.chainEvery = Math.min(fx.chainEvery, def.chainEvery[tier] || Infinity); fx.chainPct = Math.max(fx.chainPct, def.chainPct[tier] || 0); break;
      case 'regen': fx.regenPct += def.regenPct[tier] || 0; break;
      case 'dr': fx.teamDrPct += def.drPct[tier] || 0; fx.armor += def.armor[tier] || 0; break;
      case 'stackingAd': fx.adPerStack += def.adPerStack[tier] || 0; fx.maxStacks += def.maxStacks[tier] || 0; break;
      case 'abilityAmp': fx.ampPct += def.ampPct[tier] || 0; fx.manaOnKill += def.manaOnKill[tier] || 0; break;
      case 'shield': fx.shield += def.shield[tier] || 0; break;
      case 'resonance': {
        const active = Object.keys(counts).filter(k => !UNIQUE_TRAITS[k] && counts[k] >= 1).length;
        const mult = tier >= 1 ? tier : 0;
        fx.teamHpPct += def.perTraitHpPct * active * mult;
        fx.teamDmgAmp += def.perTraitDmgPct * active * mult;
        break;
      }
    }
  });
  // headliner songs
  fx.songTier = 0;
  const hlStars = s.board.filter(u => unitTraits(s, u).includes('headliner')).reduce((a, u) => a + u.star, 0);
  const hd = TRAITS.headliner;
  let songTier = 0;
  hd.songs.forEach((song, i) => { if (hlStars >= song.stars) songTier = i + 1; });
  if (isPrismatic(s, 'headliner', (effCounts.headliner || 0))) songTier = hd.songs.length;
  fx.songTier = songTier; fx.hlStars = hlStars;
  // mixer
  if (fx.db > 0) {
    const m = s.mixer;
    fx.mixHp = m.hp * 0.5; fx.mixAdPct = m.ad * 0.5; fx.mixAp = m.ap * 0.5; fx.mixGold = m.gold * 0.5;
  }
  return { effects: fx, counts };
}

/* ---------------- Shop / economy ---------------- */
function shopOddsFor(s) {
  const o = SHOP_ODDS[s.level].slice();
  if (s.mode === 'vault') { o[4] += 12; o[0] = Math.max(0, o[0] - 12); }
  return o;
}
function rollShop(s) {
  const slots = s.mods.shopSlots;
  if (s.round < (s.mods.shopDisabledUntil || 0)) return new Array(slots).fill(null);
  const odds = shopOddsFor(s);
  const out = [];
  for (let i = 0; i < slots; i++) {
    let r = rnd(s) * 100, cost = 1;
    for (let c = 1; c <= 5; c++) { if (r < odds[c - 1]) { cost = c; break; } cost = 5; }
    const avail = s.unlocked.filter(id => UNIT_BY_ID[id].cost === cost && s.pool[id] > 0);
    out.push(avail.length ? pick(s, avail) : (s.unlocked.find(id => UNIT_BY_ID[id].cost === cost && s.pool[id] > 0) || pick(s, s.unlocked.filter(id => UNIT_BY_ID[id].cost === cost))));
  }
  return out;
}
function buyShop(s, idx) {
  const id = s.shop[idx];
  if (!id) return { ok: false, msg: 'Empty slot' };
  const def = UNIT_BY_ID[id];
  if (s.gold < def.cost) return { ok: false, msg: 'Not enough gold' };
  if (s.bench.length >= 9) return { ok: false, msg: 'Bench is full' };
  s.gold -= def.cost;
  s.pool[id] -= 1;
  s.shop[idx] = null;
  addUnit(s, s.bench, id);
  if (def.cost === 5 && def.locked && s.mods.unlockItemCharges > 0) {
    s.mods.unlockItemCharges--;
    const it = randomFullItem(s);
    s.inventory.push(it);
    logMsg(s, '🎯 Aim High: bought a locked 5-cost — free ' + ITEMS[it].icon + ' ' + ITEMS[it].name + '!');
  }
  return { ok: true };
}
let uidCounter = 0;
function addUnit(s, arr, unitId, star) {
  star = star || 1;
  const all = s.board.concat(s.bench);
  const matching = all.filter(u => u.unitId === unitId && u.star === star);
  const need = star === 1 ? 3 : star === 2 ? 9 : Infinity;
  if (matching.length + 1 >= need && star < 3) {
    const newStar = star + 1;
    const items = matching.flatMap(u => u.items || []);
    s.board = s.board.filter(u => !(u.unitId === unitId && u.star === star));
    s.bench = s.bench.filter(u => !(u.unitId === unitId && u.star === star));
    const placed = addUnit(s, arr, unitId, newStar);
    if (placed && items.length) placed.items = items.slice(0, 3);
    if (newStar === 3) { s.stats.threestars++; logMsg(s, '⭐ ' + UNIT_BY_ID[unitId].name + ' reached 3 stars!'); }
    checkQuests(s);
    return placed;
  }
  const nu = { uid: 'u' + (++uidCounter), unitId, star, items: [] };
  arr.push(nu);
  checkQuests(s);
  return nu;
}
function rerollShop(s) {
  const cost = s.mods.rerollCost;
  if (s.gold < cost) return { ok: false, msg: 'Not enough gold' };
  s.gold -= cost;
  if (rnd(s) < (s.mods.rerollRefund || 0)) { s.gold += cost; logMsg(s, '♻️ Refund Rolls: reroll refunded!'); }
  s.shop = rollShop(s);
  return { ok: true };
}
function buyXP(s) {
  if (s.gold < 4) return { ok: false, msg: 'Not enough gold' };
  if (s.level >= 10) return { ok: false, msg: 'Max level' };
  s.gold -= 4;
  gainXP(s, 4 + (s.mods.xpPerBuy || 0));
  return { ok: true };
}
function gainXP(s, amount) {
  s.xp += amount;
  while (s.level < 10 && s.xp >= XP_NEXT[s.level]) {
    s.xp -= XP_NEXT[s.level];
    s.level++;
    logMsg(s, '⬆️ Level ' + s.level + '! Board size increased.');
    if (s.mods.ascension) {
      if (s.level === 6 && !s.asc6) { s.asc6 = true; const c = pickComp(s); s.inventory.push(c); logMsg(s, '🪜 Ascension: level 6 — ' + COMPONENTS[c].icon + ' ' + COMPONENTS[c].name + '!'); }
      if (s.level === 9 && !s.asc9) { s.asc9 = true; const fives = UNITS.filter(u => u.cost === 5 && s.pool[u.id] >= 3); if (fives.length && s.bench.length < 9) { const id = pick(s, fives).id; s.pool[id] -= 3; addUnit(s, s.bench, id, 2); logMsg(s, '🪜 Ascension: level 9 — 2-star ' + UNIT_BY_ID[id].name + '!'); } }
    }
    checkQuests(s);
  }
}
function placeUnit(s, from, to) { // from/to: {zone:'board'|'bench', index}
  const src = from.zone === 'board' ? s.board : s.bench;
  const dst = to.zone === 'board' ? s.board : s.bench;
  if (from.zone === to.zone && from.index === to.index) return { ok: true };
  if (to.zone === 'board' && from.zone !== 'board' && s.board.length >= boardSize(s)) {
    return { ok: false, msg: 'Board is full (' + boardSize(s) + ' units)' };
  }
  const [u] = src.splice(from.index, 1);
  if (!u) return { ok: false };
  if (from.zone === to.zone && to.index > from.index) to = { zone: to.zone, index: to.index - 1 };
  if (to.index >= dst.length) dst.push(u); else dst.splice(to.index, 0, u);
  checkQuests(s);
  return { ok: true };
}
function sellUnit(s, zone, index) {
  const arr = zone === 'board' ? s.board : s.bench;
  const u = arr[index];
  if (!u) return { ok: false };
  const def = UNIT_BY_ID[u.unitId];
  const refund = def.cost * u.star * u.star; // 1★=cost, 2★=4x, 3★=9x
  s.gold += refund;
  u.items.forEach(it => s.inventory.push(it));
  s.pool[u.unitId] += u.star === 1 ? 1 : u.star === 2 ? 3 : 9;
  arr.splice(index, 1);
  return { ok: true, refund };
}
function equipItem(s, invIndex, zone, unitIndex) {
  const itemId = s.inventory[invIndex];
  if (!itemId) return { ok: false };
  const arr = zone === 'board' ? s.board : s.bench;
  const u = arr[unitIndex];
  if (!u) return { ok: false };
  const comp = COMPONENTS[itemId];
  if (comp) {
    // component onto unit: combine with held component if recipe exists
    const heldComp = u.items.find(it => COMPONENTS[it]);
    if (heldComp) {
      const full = recipeFor(heldComp, itemId);
      if (full) {
        u.items = u.items.filter(it => it !== heldComp);
        u.items.push(full);
        s.inventory.splice(invIndex, 1);
        checkQuests(s);
        return { ok: true, combined: full };
      }
    }
    if (u.items.length >= 3) return { ok: false, msg: 'Unit already has 3 items' };
    u.items.push(itemId);
    s.inventory.splice(invIndex, 1);
    return { ok: true };
  }
  if (itemId.startsWith('emblem_')) {
    if (u.items.length >= 3) return { ok: false, msg: 'Unit already has 3 items' };
    u.items.push(itemId);
    s.inventory.splice(invIndex, 1);
    checkQuests(s);
    return { ok: true };
  }
  // full item
  if (u.items.filter(it => !COMPONENTS[it] && !it.startsWith('emblem_')).length >= 3) return { ok: false, msg: 'Unit already has 3 items' };
  u.items.push(itemId);
  s.inventory.splice(invIndex, 1);
  checkQuests(s);
  return { ok: true };
}
function combineInventory(s, i, j) {
  const a = s.inventory[i], b = s.inventory[j];
  if (!COMPONENTS[a] || !COMPONENTS[b]) return { ok: false };
  // charm + component → trait emblem
  if (a === 'charm' || b === 'charm') {
    const other = a === 'charm' ? b : a;
    const e = emblemFor(other);
    if (!e) return { ok: false, msg: 'No emblem for that component' };
    s.inventory.splice(Math.max(i, j), 1);
    s.inventory.splice(Math.min(i, j), 1);
    s.inventory.push(e.id);
    return { ok: true, item: e.id };
  }
  const full = recipeFor(a, b);
  if (!full) return { ok: false, msg: 'No combination' };
  s.inventory.splice(Math.max(i, j), 1);
  s.inventory.splice(Math.min(i, j), 1);
  s.inventory.push(full);
  return { ok: true, item: full };
}
function makeEmblem(s, compInvIndex) {
  const a = s.inventory[compInvIndex];
  if (!COMPONENTS[a]) return { ok: false };
  const e = emblemFor(a);
  if (!e) return { ok: false };
  s.inventory.splice(compInvIndex, 1);
  s.inventory.push(e.id);
  return { ok: true, item: e.id };
}
function setMixer(s, alloc) {
  const { effects } = computeEffects(s);
  const total = alloc.hp + alloc.ad + alloc.ap + alloc.gold;
  if (total > effects.db) return { ok: false, msg: 'Over the Decibel budget (' + effects.db + ')' };
  s.mixer = { hp: alloc.hp | 0, ad: alloc.ad | 0, ap: alloc.ap | 0, gold: alloc.gold | 0 };
  return { ok: true };
}

/* ---------------- Quests / unlocks ---------------- */
function checkQuests(s) {
  const counts = traitCounts(s, s.board);
  const fullItems = s.board.reduce((a, u) => a + u.items.filter(it => !COMPONENTS[it] && !it.startsWith('emblem_')).length, 0);
  const checks = {
    lv9: () => s.level >= 9,
    threestar: () => s.board.some(u => u.star === 3) || s.bench.some(u => u.star === 3),
    rich: () => s.gold >= 40,
    traits6: () => Object.keys(counts).filter(t => !UNIQUE_TRAITS[t] && counts[t] >= 1).length >= 6,
    items3: () => fullItems >= 3,
    ember4: () => new Set(s.board.filter(u => unitTraits(s, u).includes('ember')).map(u => u.unitId)).size >= 4,
    winstreak3: () => s.streak >= 3,
    headliner3: () => s.board.filter(u => unitTraits(s, u).includes('headliner')).length >= 3,
    songs: () => computeEffects(s).effects.hlStars >= 6,
  };
  Object.keys(QUESTS).forEach(qid => {
    if (s.questsDone[qid]) return;
    if (checks[qid] && checks[qid]()) {
      s.questsDone[qid] = true;
      const unitId = QUESTS[qid].unit;
      if (!s.unlocked.includes(unitId)) {
        s.unlocked.push(unitId);
        logMsg(s, '🔓 UNLOCKED: ' + UNIT_BY_ID[unitId].name + ' (' + QUESTS[qid].text + ') now appears in your shop!');
      }
    }
  });
  // prismatic quests are baked into traits: a trait's quest activates as soon as
  // the trait is active on the board (count >= 1)
  Object.keys(counts).forEach(trait => {
    const def = TRAITS[trait];
    if (!def || !def.quest || s.prismaticTraits[trait] || counts[trait] < 1) return;
    if (def.quest.check(s, counts)) {
      s.prismaticTraits[trait] = true;
      logMsg(s, '🌈 PRISMATIC: ' + def.name + ' quest "' + def.quest.name + '" completed — ' + def.name + ' is now Prismatic!');
    }
  });
}

/* ---------------- Hype ---------------- */
function addHype(s, amount) {
  const before = s.hype;
  s.hype += amount;
  while (s.hypeRewardsTaken < HYPE_REWARDS.length && s.hype >= HYPE_REWARDS[s.hypeRewardsTaken].at) {
    const r = HYPE_REWARDS[s.hypeRewardsTaken];
    r.fx(s);
    s.hypeRewardsTaken++;
    logMsg(s, '📈 Hype ' + r.at + ' reached — reward: ' + r.text + '!');
  }
}

/* ---------------- Round flow ---------------- */
function startRound(s) {
  s.stage = 1 + Math.floor((s.round - 1) / 4);
  // Spotlight Deal: the 5-cost + item arrives at its stage
  if (s.pendingDrop && s.stage >= s.pendingDrop.stage) {
    if (s.bench.length < 9 && s.pool[s.pendingDrop.unitId] > 0) {
      s.pool[s.pendingDrop.unitId] -= 1;
      const u = addUnit(s, s.bench, s.pendingDrop.unitId, 1);
      if (u) u.items.push(s.pendingDrop.item);
      logMsg(s, '🌟 Spotlight Deal: ' + UNIT_BY_ID[s.pendingDrop.unitId].glyph + ' ' + UNIT_BY_ID[s.pendingDrop.unitId].name + ' holding ' + itemName(s.pendingDrop.item) + ' arrived!');
    } else logMsg(s, '🌟 Spotlight Deal unit arrived but your bench was full (+15 gold instead).'), s.gold += 15;
    s.pendingDrop = null;
  }
  // Intermission: delayed XP
  if (s.mods.pendingXp && s.round >= s.mods.pendingXp.round) { gainXP(s, s.mods.pendingXp.xp); logMsg(s, '🎭 Intermission over: +' + s.mods.pendingXp.xp + ' XP!'); s.mods.pendingXp = null; }
  // Daily Routine: bonus at each new stage
  if (s.mods.stageBonus && s.stage > s.lastBonusStage) {
    s.lastBonusStage = s.stage;
    const r = rnd(s);
    if (r < 0.4) { s.gold += 8; logMsg(s, '🗓️ Daily Routine (stage ' + s.stage + '): +8 gold'); }
    else if (r < 0.7) { const c = pickComp(s); s.inventory.push(c); logMsg(s, '🗓️ Daily Routine (stage ' + s.stage + '): ' + COMPONENTS[c].icon + ' ' + COMPONENTS[c].name); }
    else { gainXP(s, 6); logMsg(s, '🗓️ Daily Routine (stage ' + s.stage + '): +6 XP'); }
  }
  // Lucky Cache
  if (s.mods.luckyChest && !s.luckyChestDone && s.stage >= 5) { s.luckyChestDone = true; s.inventory.push(randomFullItem(s)); s.gold += 10; logMsg(s, '🍀 Lucky Cache: a full item and +10 gold!'); }
  checkQuests(s);
  if (CAMP_ROUNDS.includes(s.round)) {
    s.phase = 'camp';
    const comps = [pickComp(s)];
    if (s.round >= 15) comps.push(pickComp(s));
    const ones = s.unlocked.filter(id => UNIT_BY_ID[id].cost === 1 && s.pool[id] > 0);
    const unit = ones.length ? pick(s, ones) : null;
    s.campReward = { gold: 4 + s.stage * 2, xp: 2, comps, unit };
    return { camp: s.campReward };
  }
  if (CAROUSEL_ROUNDS.includes(s.round)) {
    s.phase = 'carousel';
    s.carouselOffers = [0, 1, 2].map(() => {
      const cost = s.mode === 'vault' ? pick(s, [4, 5, 5]) : s.round >= 18 ? pick(s, [4, 5, 5]) : pick(s, [3, 4, 4]);
      const pool = UNITS.filter(u => u.cost === cost);
      return { unitId: pick(s, pool).id, item: rnd(s) < 0.6 ? randomFullItem(s) : pickComp(s) };
    });
    return { carousel: s.carouselOffers };
  }
  if (AUGMENT_ROUNDS.includes(s.round)) {
    const avail = PRISMATIC_AUGMENTS.filter(a => !s.augmentsTaken.includes(a.id));
    if (avail.length) {
      s.augmentChoices = shuffle(s, avail.slice()).slice(0, 3).map(a => a.id);
      s.phase = 'augment';
      return { augments: s.augmentChoices };
    }
  }
  s.phase = 'planning';
  s.shop = rollShop(s);
  return {};
}
function claimCamp(s) {
  if (s.phase !== 'camp' || !s.campReward) return { ok: false };
  const r = s.campReward;
  s.gold += r.gold;
  r.comps.forEach(c => s.inventory.push(c));
  gainXP(s, r.xp);
  if (r.unit && s.bench.length < 9) { s.pool[r.unit] -= 1; addUnit(s, s.bench, r.unit, 1); }
  logMsg(s, '🏕️ Camp cleared: +' + r.gold + ' gold, +' + r.xp + ' XP, component' + (r.comps.length > 1 ? 's' : '') + (r.unit ? ', and ' + UNIT_BY_ID[r.unit].glyph + ' ' + UNIT_BY_ID[r.unit].name : '') + '.');
  s.campReward = null;
  advance(s);
  return { ok: true };
}
function chooseCarousel(s, idx) {
  if (s.phase !== 'carousel' || !s.carouselOffers) return { ok: false };
  let offer = s.carouselOffers[idx] && s.pool[s.carouselOffers[idx].unitId] > 0 ? s.carouselOffers[idx] : null;
  if (!offer) offer = s.carouselOffers.find(o => o && s.pool[o.unitId] > 0) || s.carouselOffers[idx];
  if (!offer) return { ok: false };
  if (s.bench.length >= 9) {
    let wi = 0, wv = Infinity;
    s.bench.forEach((u, i) => { const v = UNIT_BY_ID[u.unitId].cost * u.star; if (v < wv) { wv = v; wi = i; } });
    sellUnit(s, 'bench', wi);
  }
  s.pool[offer.unitId] -= 1;
  const u = addUnit(s, s.bench, offer.unitId, 1);
  if (COMPONENTS[offer.item]) {
    const held = u.items.find(it => COMPONENTS[it]);
    const full = held ? recipeFor(held, offer.item) : null;
    if (full) { u.items = [full]; } else u.items.push(offer.item);
  } else u.items.push(offer.item);
  s.carouselOffers = null;
  logMsg(s, '🎠 Picked ' + UNIT_BY_ID[offer.unitId].name + ' holding ' + itemName(offer.item) + '.');
  if (s.mode === 'vault') {
    // loot orb after every carousel
    const g = 5 + s.stage * 2;
    s.gold += g;
    let extra = '+' + g + ' gold';
    if (rnd(s) < 0.6) { const c = pickComp(s); s.inventory.push(c); extra += ' + ' + COMPONENTS[c].icon + ' ' + COMPONENTS[c].name; }
    if (rnd(s) < 0.25) { const d = pickComp(s); s.inventory.push(d); extra += ' + ' + COMPONENTS[d].icon; }
    logMsg(s, '🏺 Loot orb: ' + extra + '!');
  }
  advance(s);
  return { ok: true };
}
function chooseAugment(s, idx) {
  if (s.phase !== 'augment' || !s.augmentChoices) return { ok: false };
  const id = s.augmentChoices[idx];
  const a = PRISMATIC_AUGMENTS.find(x => x.id === id);
  if (!a) return { ok: false };
  a.fx(s);
  s.augmentsTaken.push(id);
  logMsg(s, '🌈 Prismatic augment: ' + a.name + ' — ' + a.desc);
  s.augmentChoices = null;
  advance(s);
  return { ok: true };
}
function advance(s) {
  if (s.round >= TOTAL_ROUNDS) { s.phase = s.hp <= 0 ? 'over' : 'victory'; return; }
  s.round++;
  s.stage = 1 + Math.floor((s.round - 1) / 4);
  applyIncome(s);
  if (s.egg) {
    s.egg.roundsLeft--;
    if (s.egg.roundsLeft <= 0) { hatchEgg(s); s.egg = null; }
    else logMsg(s, '🥚 The Golden Egg stirs… ' + s.egg.roundsLeft + ' round(s) until it hatches.');
  }
  startRound(s);
}
function applyIncome(s) {
  let g = 6 + Math.floor((s.round - 1) / 6) + s.mods.goldPerRound;
  g += Math.min(s.mods.interestCap, Math.floor(s.gold / 10));
  const st = Math.abs(s.streak);
  if (st >= 2) g += 1 + (st >= 6 ? 2 : st >= 4 ? 1 : 0) + s.mods.streakBonus;
  s.gold += g;
  return g;
}
function itemName(id) {
  if (COMPONENTS[id]) return COMPONENTS[id].name;
  if (ITEMS[id]) return ITEMS[id].name;
  if (id.startsWith('emblem_')) { const t = TRAITS[id.slice(7)]; return t ? t.name + ' Emblem' : id; }
  return id;
}

/* ---------------- Enemy generation ---------------- */
function genEnemy(s) {
  const round = s.round;
  const elite = ELITE_ROUNDS.includes(round);
  let budget = 5 + round * 1.9 + (elite ? 7 : 0);
  const size = Math.min(10, Math.max(3, 2 + Math.floor(round / 3) + (elite ? 1 : 0)));
  const list = [];
  let guard = 0;
  while (list.length < size && guard++ < 200) {
    const maxCost = round < 4 ? 2 : round < 8 ? 3 : round < 14 ? 4 : 5;
    const cost = 1 + Math.floor(rnd(s) * maxCost);
    if (cost > budget) continue;
    budget -= cost;
    const pool = UNITS.filter(u => u.cost === cost);
    list.push({ unitId: pick(s, pool).id, star: 1, items: [] });
  }
  // merge into stars randomly
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rnd(s) * (i + 1));
    if (list[i].unitId === list[j].unitId && list[i].star === list[j].star && list[i].star < 3 && rnd(s) < 0.55) {
      list[j].star++;
      list.splice(i, 1);
    }
  }
  // items on top units
  const nItems = Math.min(3, Math.floor(round / 6) + (elite ? 1 : 0));
  const sorted = list.slice().sort((a, b) => b.cost - a.cost);
  for (let k = 0; k < nItems && k < sorted.length; k++) {
    const it = rnd(s) < 0.5 ? randomFullItem(s) : recipeFor(pickComp(s), pickComp(s)) || randomFullItem(s);
    sorted[k].items.push(it);
    if (rnd(s) < 0.4) sorted[k].items.push(pickComp(s));
  }
  return { units: list, elite };
}

/* ---------------- Combat ---------------- */
const COLS = 7, ROWS = 4;
function starMult(star) {
  return { hp: star === 1 ? 1 : star === 2 ? 1.8 : 3.24, ad: star === 1 ? 1 : star === 2 ? 1.6 : 2.56, ap: star === 1 ? 1 : star === 2 ? 1.6 : 2.56 };
}
const ZERO_FX = { teamHpPct: 0, teamAdPct: 0, teamAp: 0, teamAsPct: 0, teamDrPct: 0, teamDmgAmp: 0, armor: 0, mixAdPct: 0, mixAp: 0 };
function instantiate(s, bu, side, col, row) {
  const def = UNIT_BY_ID[bu.unitId];
  const m = starMult(bu.star);
  const effects = side === 'p' ? computeEffects(s).effects : ZERO_FX;
  const hp = Math.round((def.hp * m.hp + (effects.teamHpFlat || 0)) * (1 + effects.teamHpPct / 100));
  const ad = def.ad * m.ad * (1 + (effects.teamAdPct + (effects.mixAdPct || 0)) / 100);
  const ap = def.ap * m.ap + effects.teamAp + (effects.mixAp || 0);
  const traits = unitTraits(s, bu);
  return {
    uid: side + '_' + bu.uid, unitId: bu.unitId, def, name: def.name, glyph: def.glyph, color: def.color,
    side, col, row, star: bu.star, traits,
    maxHp: hp, hp, ad, ap,
    as: def.as * (1 + effects.teamAsPct / 100),
    range: def.range, mana: 0, maxMana: def.mana || 100,
    armor: 25 + (effects.armor || 0), mr: 25,
    crit: 5, attackCd: 0, slowUntil: 0, slowPct: 0, stacks: 0, attackCount: 0,
    alive: true, items: bu.items.slice(), ability: def.ability,
    unique: traits.find(t => UNIQUE_TRAITS[t]) || null,
    revived: false, drPct: effects.teamDrPct || 0,
  };
}
function beginCombat(s) {
  if (s.phase !== 'planning') return { ok: false };
  if (s.board.length === 0) return { ok: false, msg: 'Place at least one unit' };
  const enemy = genEnemy(s);
  const { effects, counts } = computeEffects(s);
  const units = [];
  s.board.forEach((bu, i) => {
    const col = i % COLS, row = ROWS - 1 - Math.floor(i / COLS);
    units.push(instantiate(s, bu, 'p', col, row));
  });
  enemy.units.forEach((bu, i) => {
    const col = i % COLS, row = Math.floor(i / COLS);
    units.push(instantiate(s, bu, 'e', col, row));
  });
  // warden shield & stoneplate at start
  const startShield = effects.shield;
  units.forEach(u => {
    if (u.side === 'p') {
      if (startShield) { u.shield = startShield; }
      u.items.forEach(it => { if (ITEMS[it] && ITEMS[it].effect === 'teamshield') u.shield = (u.shield || 0) + 100; });
    }
  });
  // songs
  const songTier = effects.songTier;
  let songBuff = null;
  if (songTier > 0) {
    const song = TRAITS.headliner.songs[songTier - 1];
    songBuff = song;
    units.forEach(u => {
      if (u.side === 'p') {
        u.ad *= 1 + song.adPct / 100; u.ap += song.apPct; u.as *= 1 + (song.asPct || 0) / 100;
        if (song.shield) u.shield = (u.shield || 0) + song.shield;
      }
    });
    if (effects.hlStars >= 6) checkQuests(s);
  }
  s.combat = {
    units, t: 0, over: false, winner: null, effects, counts,
    dots: [], summons: [], songTier, songBuff, elite: enemy.elite,
    events: [],
  };
  s.phase = 'combat';
  return { ok: true };
}
function hexDist(a, b) {
  return Math.max(Math.abs(a.col - b.col), Math.abs(a.row - b.row));
}
function nearestEnemy(c, u) {
  let best = null, bd = Infinity;
  c.units.forEach(e => {
    if (!e.alive || e.side === u.side) return;
    const d = hexDist(u, e);
    if (d < bd) { bd = d; best = e; }
  });
  return { target: best, dist: bd };
}
function dealDamage(c, src, target, raw, isMagic, isAbility) {
  if (!target.alive) return 0;
  let dmg = raw;
  if (src && src.side === 'p') dmg *= 1 + (c.effects.teamDmgAmp || 0) / 100;
  if (isAbility && c.effects.ampPct) dmg *= 1 + c.effects.ampPct / 100;
  const def = isMagic ? target.mr : target.armor;
  dmg *= 100 / (100 + def);
  if (target.side === 'p' && target.drPct) dmg *= 1 - Math.min(0.8, target.drPct / 100);
  if (target.shield && target.shield > 0) {
    const absorbed = Math.min(target.shield, dmg);
    target.shield -= absorbed;
    dmg -= absorbed;
  }
  target.hp -= dmg;
  if (src && src.side === 'p' && c.effects.omnivamp && dmg > 0) src.hp = Math.min(src.maxHp, src.hp + dmg * c.effects.omnivamp / 100);
  if (target.hp <= 0 && target.alive) {
    target.alive = false;
    c.events.push({ type: 'kill', target: target.uid, by: src ? src.uid : null });
    if (src && src.side === 'p') {
      if (c.effects.manaOnKill) src.mana = Math.min(src.maxMana, src.mana + c.effects.manaOnKill);
      src.items.forEach(it => {
        const e = ITEMS[it] && ITEMS[it].effect;
        if (e === 'goldkill' && Math.random() < 0.25) c.events.push({ type: 'gold', amount: 1 });
        if (e === 'healkill') healAlly(c, src, 150);
        if (e === 'shieldkill') src.shield = (src.shield || 0) + 150;
        if (e === 'askill') src.as *= 1.15;
      });
      if (target.unique === 'diva') c.events.push({ type: 'gold', amount: 2 });
    }
  }
  return dmg;
}
function healAlly(c, src, amount) {
  let lowest = null;
  c.units.forEach(u => { if (u.alive && u.side === 'p' && (!lowest || u.hp / u.maxHp < lowest.hp / lowest.maxHp)) lowest = u; });
  if (lowest) { lowest.hp = Math.min(lowest.maxHp, lowest.hp + amount); c.events.push({ type: 'heal', target: lowest.uid, amount }); }
}
function castAbility(c, u) {
  const ab = u.ability;
  const ap = u.ap, ad = u.ad;
  const foes = c.units.filter(e => e.alive && e.side !== u.side);
  if (!foes.length) return;
  switch (ab.type) {
    case 'bolt': {
      const t = nearestEnemy(c, u).target;
      dealDamage(c, u, t, ab.mult * ap + (ab.adScale ? ab.adScale * ad : 0), true, true);
      c.events.push({ type: 'cast', uid: u.uid, kind: 'bolt', target: t.uid });
      break;
    }
    case 'nova': {
      const r = ab.radius || 1;
      foes.forEach(t => { if (hexDist(u, t) <= r) dealDamage(c, u, t, ab.mult * ap, true, true); });
      c.events.push({ type: 'cast', uid: u.uid, kind: 'nova' });
      break;
    }
    case 'slam': {
      const t = nearestEnemy(c, u).target;
      dealDamage(c, u, t, ab.mult * ad * (ab.adScale || 1), false, false);
      if (ab.aoe) foes.forEach(e => { if (e !== t && hexDist(t, e) <= 1) dealDamage(c, u, e, ab.mult * ad * 0.5, false, false); });
      c.events.push({ type: 'cast', uid: u.uid, kind: 'slam', target: t.uid });
      break;
    }
    case 'rain': {
      foes.forEach(t => dealDamage(c, u, t, ab.mult * ap * (ab.apScale || 1), true, true));
      c.events.push({ type: 'cast', uid: u.uid, kind: 'rain' });
      break;
    }
    case 'heal': healAlly(c, u, ab.healMult * (ap + 100)); c.events.push({ type: 'cast', uid: u.uid, kind: 'heal' }); break;
    case 'shieldAll': {
      c.units.forEach(a => { if (a.alive && a.side === u.side) a.shield = (a.shield || 0) + ab.shieldMult * (ap * 0.5 + 100); });
      c.events.push({ type: 'cast', uid: u.uid, kind: 'shieldAll' });
      break;
    }
    case 'buff': {
      c.units.forEach(a => { if (a.alive && a.side === u.side) { a.ad *= 1 + ab.adPct / 100; a.as *= 1 + ab.asPct / 100; a.ap += ab.ap || 0; } });
      c.events.push({ type: 'cast', uid: u.uid, kind: 'buff' });
      break;
    }
    case 'summon': {
      const n = u.star;
      for (let k = 0; k < n && c.units.length < 40; k++) {
        const minion = Object.assign({}, u, { uid: u.uid + '_m' + k, side: u.side, alive: true, hp: u.maxHp * 0.5, maxHp: u.maxHp * 0.5, ad: u.ad * 0.6, summon: true });
        c.units.push(minion);
        c.events.push({ type: 'summon', uid: minion.uid });
      }
      break;
    }
    case 'execute': {
      const t = nearestEnemy(c, u).target;
      const bonus = t.hp / t.maxHp < ab.threshold ? 2.0 : 1.0;
      dealDamage(c, u, t, ab.mult * ad * bonus, false, false);
      c.events.push({ type: 'cast', uid: u.uid, kind: 'execute', target: t.uid });
      break;
    }
  }
  // item on-cast effects
  u.items.forEach(it => {
    const e = ITEMS[it] && ITEMS[it].effect;
    if (e === 'shieldcast') u.shield = (u.shield || 0) + 200;
    if (e === 'heallow') healAlly(c, u, 300);
    if (e === 'healcast') u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.1);
  });
  // unique effects
  if (u.unique === 'leviathan') healAlly(c, u, ab.mult ? 200 : 200);
}
function stepCombat(s, dt) {
  const c = s.combat;
  if (!c || c.over) return [];
  c.t += dt;
  const events = c.events;
  c.events = [];
  // hype ticks
  if (c.effects.hypePerSec > 0) addHype(s, c.effects.hypePerSec * dt);
  // dots
  for (let i = c.dots.length - 1; i >= 0; i--) {
    const d = c.dots[i];
    d.t -= dt;
    if (d.t <= 0) { c.dots.splice(i, 1); continue; }
    const t = c.units.find(u => u.uid === d.target);
    if (t && t.alive) { t.hp -= d.dps * dt; if (t.hp <= 0) { t.alive = false; events.push({ type: 'kill', target: t.uid, by: null }); } }
  }
  c.units.forEach(u => {
    if (!u.alive) return;
    // regen (grove)
    if (c.effects.regenPct > 0 && u.side === 'p') u.hp = Math.min(u.maxHp, u.hp + u.maxHp * c.effects.regenPct / 100 * dt);
    // item regen
    u.items.forEach(it => {
      const e = ITEMS[it] && ITEMS[it].effect;
      if (e === 'regen') u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.02 * dt);
      if (e === 'manaregen') u.mana = Math.min(u.maxMana, u.mana + 5 * dt);
      if (e === 'instrument') {
        // empower adjacent allies
        c.units.forEach(a => {
          if (a.alive && a.side === u.side && a !== u && hexDist(a, u) <= 1) {
            a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.02 / 3 * dt);
            if (!a._ampBuff) { a.as *= 1.1; a._ampBuff = true; }
          }
        });
      }
    });
    const { target, dist } = nearestEnemy(c, u);
    if (!target) return;
    u.attackCd -= dt;
    if (dist <= u.range) {
      if (u.attackCd <= 0) {
        const asEff = u.as * (c.t < u.slowUntil ? 1 - u.slowPct / 100 : 1);
        u.attackCd = 1 / asEff;
        u.attackCount++;
        // on-hit effects
        let dmg = u.ad;
        if (Math.random() * 100 < u.crit) dmg *= 1.6;
        const e = c.effects;
        if (e.burnDps > 0 && u.side === 'p') c.dots.push({ target: target.uid, dps: e.burnDps, t: 3 });
        if (e.slowPct > 0 && u.side === 'p') { target.slowUntil = c.t + 2; target.slowPct = e.slowPct; }
        if (e.chainEvery !== Infinity && u.side === 'p' && u.attackCount % e.chainEvery === 0) {
          const near = c.units.filter(x => x.alive && x.side !== u.side && x !== target && hexDist(target, x) <= 2);
          near.slice(0, 2).forEach(x => dealDamage(c, u, x, u.ad * e.chainPct / 100, false, false));
        }
        if (e.adPerStack > 0 && u.side === 'p' && u.stacks < e.maxStacks) { u.stacks++; u.ad += e.adPerStack; }
        dealDamage(c, u, target, dmg, false, false);
        u.items.forEach(it => {
          const eff = ITEMS[it] && ITEMS[it].effect;
          if (eff === 'double' && Math.random() < 0.25) dealDamage(c, u, target, dmg, false, false);
          if (eff === 'lifesteal') u.hp = Math.min(u.maxHp, u.hp + dmg * 0.3);
          if (eff === 'omnivamp') u.hp = Math.min(u.maxHp, u.hp + dmg * 0.25);
          if (eff === 'manaonhit') u.mana = Math.min(u.maxMana, u.mana + 8);
          if (eff === 'burnhit') c.dots.push({ target: target.uid, dps: 20, t: 3 });
          if (eff === 'stacking') { u.ad += 5; u.armor += 5; }
          if (eff === 'crit' && Math.random() * 100 < 10) dealDamage(c, u, target, dmg * 0.4, false, false);
        });
        u.mana = Math.min(u.maxMana, u.mana + 12);
        if (u.mana >= u.maxMana) { u.mana = 0; castAbility(c, u); }
        events.push({ type: 'hit', uid: u.uid, target: target.uid, dmg });
      }
    } else {
      // move one hex toward target
      const dc = Math.sign(target.col - u.col), dr = Math.sign(target.row - u.row);
      const ncol = u.col + (Math.abs(target.col - u.col) >= Math.abs(target.row - u.row) ? dc : 0);
      const nrow = u.row + (Math.abs(target.row - u.row) > Math.abs(target.col - u.col) ? dr : 0);
      const occupied = c.units.some(o => o.alive && o !== u && o.col === ncol && o.row === nrow);
      if (!occupied) { u.col = ncol; u.row = nrow; }
      else if (dc !== 0 && !c.units.some(o => o.alive && o !== u && o.col === u.col + dc && o.row === u.row)) u.col += dc;
      else if (dr !== 0 && !c.units.some(o => o.alive && o !== u && o.col === u.col && o.row === u.row + dr)) u.row += dr;
    }
  });
  // phoenix revive
  c.units.forEach(u => {
    if (!u.alive && u.unique === 'phoenix' && !u.revived && u.side === 'p') {
      u.revived = true; u.alive = true; u.hp = u.maxHp * 0.4;
      c.units.forEach(e => { if (e.alive && e.side !== u.side) c.dots.push({ target: e.uid, dps: 30, t: 3 }); });
      events.push({ type: 'revive', uid: u.uid });
    }
  });
  // end conditions
  const pAlive = c.units.some(u => u.alive && u.side === 'p');
  const eAlive = c.units.some(u => u.alive && u.side === 'e');
  if (!pAlive || !eAlive || c.t > 60) {
    c.over = true;
    const won = pAlive && !eAlive;
    c.winner = pAlive ? 'p' : 'e';
    if (pAlive && eAlive) c.winner = 'draw';
    events.push({ type: 'end', winner: c.winner });
    endCombat(s, won);
  }
  return events;
}
function endCombat(s, won) {
  const c = s.combat;
  const survivors = c.units.filter(u => u.alive && u.side === 'e').length;
  s.lastCombatWon = won;
  const counts = c.counts;
  s.lastCombatTraits = Object.keys(counts).filter(t => !UNIQUE_TRAITS[t] && counts[t] >= 1).length;
  if (won) {
    s.streak = Math.max(0, s.streak) + 1;
    s.stats.combatsWon++;
    s.gold += 1; // win bonus
    if (c.effects.hypePerSec > 0) addHype(s, 20 * (tierOf(counts.pulse || 0, 'pulse') || 1));
    if (rnd(s) < 0.25) { const comp = pickComp(s); s.inventory.push(comp); logMsg(s, '💰 Won the round — bonus component: ' + COMPONENTS[comp].name); }
  } else {
    s.streak = Math.min(0, s.streak) - 1;
    s.stats.combatsLost++;
    const base = STAGE_DMG[s.stage] || 8;
    const dmg = Math.min(15, base + survivors);
    s.hp = Math.max(0, s.hp - dmg);
    logMsg(s, '💔 Lost the round — took ' + dmg + ' damage (' + s.hp + ' HP left).');
  }
  checkQuests(s);
  s.stats.maxGold = Math.max(s.stats.maxGold, s.gold);
  checkQuests(s);
  if (s.mode === 'vault' && !s.vaultComeback && s.hp < 50 && s.hp > 0) {
    s.vaultComeback = true;
    const item = randomFullItem(s);
    s.inventory.push(item, pickComp(s));
    s.gold += 15;
    logMsg(s, '🏺 Comeback cache (below 50 HP): +15 gold, ' + ITEMS[item].icon + ' ' + ITEMS[item].name + ' + a component!');
  }
  // delayed item grants (Score Big / Relic Anvil)
  for (let i = s.pendingItems.length - 1; i >= 0; i--) {
    const p = s.pendingItems[i];
    if (--p.afterCombats <= 0) {
      const it = p.item === 'randomFull' ? randomFullItem(s) : p.item;
      s.inventory.push(it);
      logMsg(s, '📦 Delayed item arrived: ' + itemName(it) + '!');
      s.pendingItems.splice(i, 1);
    }
  }
  // Fan Club: random champion after combat
  if (s.mods.fanClub && rnd(s) < 0.5 && s.bench.length < 9) {
    const pool = s.unlocked.filter(id => s.pool[id] > 0);
    if (pool.length) { const id = pick(s, pool); s.pool[id] -= 1; addUnit(s, s.bench, id, 1); logMsg(s, '📣 Fan Club: a fan gifted you ' + UNIT_BY_ID[id].name + '!'); }
  }
  if (s.hp <= 0 || (s.round >= TOTAL_ROUNDS && !won)) { s.phase = 'over'; s.combat = null; return; }
  s.combat = null;
  advance(s);
}
function fastForwardCombat(s) {
  let guard = 0;
  while (s.phase === 'combat' && guard++ < 20000) stepCombat(s, 0.1);
  return guard;
}

/* ---------------- Public API ---------------- */
return {
  TRAITS, UNIQUE_TRAITS, UNITS, UNIT_BY_ID, QUESTS, PRISMATIC_AUGMENTS, COMPONENTS, ITEMS, RECIPES, boardSize,
  SHOP_ODDS, XP_NEXT, TOTAL_ROUNDS, CAMP_ROUNDS, CAROUSEL_ROUNDS, AUGMENT_ROUNDS, ELITE_ROUNDS, HYPE_REWARDS,
  createGame, startRound, buyShop, rerollShop, buyXP, placeUnit, sellUnit, equipItem, combineInventory, makeEmblem, setMixer,
  chooseAugment, chooseCarousel, claimCamp, beginCombat, stepCombat, fastForwardCombat,
  computeEffects, traitCounts, countActiveTraits, tierOf, isPrismatic, genEnemy, itemName, emblemFor, recipeFor,
  checkQuests, addHype, logMsg,
};
});
