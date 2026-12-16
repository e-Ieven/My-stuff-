/* Starline Trials — UI layer. Requires engine.js (window.SL). */
'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const MODE = window.SL_MODE || 'trials';
  const S = SL.createGame((Date.now() % 2147483647) >>> 0, { mode: MODE });
  let sel = null;               // {type:'unit',zone,index} | {type:'item',invIndex}
  let floats = [];              // {text,x,y,color,ttl}
  let speed = 1;
  let combatTimer = null;

  /* ---------- helpers ---------- */
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.style.display = 'block';
    clearTimeout(t._h);
    t._h = setTimeout(() => { t.style.display = 'none'; }, 3200);
  }
  function unitDefOf(u) { return SL.UNIT_BY_ID[u.unitId]; }
  function starStr(n) { return '★'.repeat(n); }
  function traitsOf(u) { return SL.UNITS.find(x => x.id === u.unitId).traits.concat(S.resonanceUnits.includes(u.unitId) ? ['resonance'] : []); }
  function cellPos(col, row) { return centerXY(col, row); }

  /* ---------- header ---------- */
  function renderHeader() {
    $('hHp').textContent = S.hp;
    $('hGold').textContent = S.gold;
    $('hLevel').textContent = S.level;
    const need = SL.XP_NEXT[S.level];
    $('hXp').style.width = (need === Infinity ? 100 : Math.min(100, S.xp / need * 100)) + '%';
    $('hStreak').textContent = S.streak > 0 ? 'W' + S.streak : S.streak < 0 ? 'L' + (-S.streak) : '—';
    $('hStreak').style.color = S.streak > 0 ? 'var(--ok)' : S.streak < 0 ? 'var(--danger)' : 'var(--text-dim)';
    $('hHype').textContent = Math.floor(S.hype);
    $('hHypeBar').style.width = Math.min(100, S.hype / 2400 * 100) + '%';
    $('hRound').textContent = S.stage + '-' + (((S.round - 1) % 4) + 1) + (SL.ELITE_ROUNDS.includes(S.round) ? ' ⚡elite' : '');
    $('hEgg').style.display = S.egg ? '' : 'none';
    if (S.egg) $('eggN').textContent = S.egg.roundsLeft + 'r';
    const phaseTxt = { planning: 'Planning phase', combat: '⚔️ Combat!', camp: '🏕️ Camp', carousel: '🎠 Pick a reward', augment: '🎶 Choose an augment', over: '💀 Eliminated', victory: '🏆 Victory!' };
    $('hPhase').textContent = phaseTxt[S.phase] || S.phase;
    $('btnFight').style.display = S.phase === 'planning' ? '' : 'none';
    $('btnReroll').style.display = S.phase === 'planning' ? '' : 'none';
    $('btnXp').style.display = S.phase === 'planning' ? '' : 'none';
    $('btnSpeed').style.display = S.phase === 'combat' ? '' : 'none';
    $('btnReroll').textContent = '🎲 Reroll (' + S.mods.rerollCost + 'g)';
  }

  /* ---------- board ---------- */
  const unitEls = {}; // uid -> element (persistent layer for smooth movement)
  function cellXY(col, row) { return { x: col * 86 + 2, y: row * 76 + 2 }; }
  function centerXY(col, row) { const p = cellXY(col, row); return { x: p.x + 42, y: p.y + 34 }; }
  function renderBoard() {
    const board = $('board');
    board.innerHTML = '';
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 7; col++) {
        const cell = document.createElement('div');
        cell.className = 'hex' + (row < 2 ? ' enemyzone' : '');
        cell.dataset.col = col; cell.dataset.row = row;
        board.appendChild(cell);
      }
    }
    let layer = $('unitLayer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'unitLayer';
      $('boardWrap').appendChild(layer);
    }
    const inCombat = S.phase === 'combat' && S.combat;
    const desired = {};
    if (inCombat) {
      S.combat.units.forEach(u => { desired[u.uid] = u; });
    } else {
      S.board.forEach((u, i) => {
        const col = i % 7, row = 3 - Math.floor(i / 7);
        desired['b' + u.uid] = { ...u, col, row, live: false, zone: 'board', index: i };
      });
    }
    // remove stale elements
    Object.keys(unitEls).forEach(uid => {
      if (!desired[uid]) {
        const el = unitEls[uid];
        if (el && !el.classList.contains('dying')) el.classList.add('dying');
        setTimeout(() => { if (el.parentNode) el.remove(); }, 500);
        delete unitEls[uid];
      }
    });
    // create/update
    Object.entries(desired).forEach(([uid, u]) => {
      const def = u.def || unitDefOf(u);
      let el = unitEls[uid];
      if (!el) {
        el = document.createElement('div');
        el.innerHTML =
          '<div class="glyph"></div><div class="nm"></div><div class="stars"></div>' +
          '<div class="bar hpbar"><div></div></div><div class="bar manabar"><div></div></div>';
        el.querySelector('.glyph').textContent = def.glyph;
        el.querySelector('.glyph').style.color = def.color;
        el.querySelector('.nm').textContent = def.name;
        el.title = def.name + ' — ' + traitsOf(u).map(t => (SL.TRAITS[t] || SL.UNIQUE_TRAITS[t] || {}).name || t).join(', ');
        const zone = inCombat ? null : u.zone, index = inCombat ? null : u.index;
        el.onclick = (e) => { e.stopPropagation(); if (!inCombat) onUnitClick(zone, index, false); };
        layer.appendChild(el);
        unitEls[uid] = el;
      }
      const p = cellXY(u.col, u.row);
      el.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px)';
      el.classList.toggle('dead', inCombat && !u.alive);
      el.classList.toggle('selected', !inCombat && sel && sel.type === 'unit' && sel.zone === u.zone && sel.index === u.index);
      el.querySelector('.stars').textContent = starStr(u.star);
      el.querySelector('.hpbar div').style.width = Math.max(0, u.hp / u.maxHp * 100) + '%';
      el.querySelector('.manabar div').style.width = Math.min(100, (u.mana || 0) / u.maxMana * 100) + '%';
    });
    // floats
    const wrap = $('boardWrap');
    wrap.querySelectorAll('.float').forEach(f => f.remove());
    floats.forEach(f => {
      const d = document.createElement('div');
      d.className = 'float';
      d.textContent = f.text;
      d.style.left = f.x + 'px'; d.style.top = f.y + 'px';
      d.style.color = f.color;
      wrap.appendChild(d);
    });
  }
  function onUnitClick(zone, index, live) {
    if (live) return;
    if (sel && sel.type === 'item') {
      const r = SL.equipItem(S, sel.invIndex, zone, index);
      if (!r.ok) toast(r.msg || 'Cannot equip');
      else if (r.combined) toast('Forged ' + SL.ITEMS[r.combined].name + '!');
      sel = null;
      render();
      return;
    }
    if (sel && sel.type === 'unit') {
      const r = SL.placeUnit(S, { zone: sel.zone, index: sel.index }, { zone, index });
      if (!r.ok) toast(r.msg || '');
      sel = null;
      render();
      return;
    }
    sel = { type: 'unit', zone, index };
    $('btnSell').style.display = '';
    render();
  }

  /* ---------- bench / shop / inventory ---------- */
  function renderBench() {
    const b = $('bench');
    b.innerHTML = '';
    for (let i = 0; i < 9; i++) {
      const u = S.bench[i];
      const slot = document.createElement('div');
      slot.className = 'slot' + (sel && sel.type === 'unit' && sel.zone === 'bench' && sel.index === i ? ' selected' : '');
      if (u) {
        const def = unitDefOf(u);
        slot.innerHTML = '<div class="glyph" style="color:' + def.color + '">' + def.glyph + '</div><div class="nm">' + def.name + '</div><div class="stars">' + starStr(u.star) + '</div><div class="traits-line">' + traitsOf(u).map(t => (SL.TRAITS[t] || {}).icon || '🌐').join('') + '</div>';
        slot.title = def.name + ' — ' + traitsOf(u).map(t => (SL.TRAITS[t] || SL.UNIQUE_TRAITS[t] || {}).name || t).join(', ');
        slot.onclick = () => onUnitClick('bench', i, false);
      }
      b.appendChild(slot);
    }
  }
  function renderShop() {
    const sh = $('shop');
    sh.innerHTML = '';
    S.shop.forEach((id, i) => {
      const slot = document.createElement('div');
      if (!id) { slot.className = 'slot shopcard empty'; slot.innerHTML = '<div class="nm">—</div>'; }
      else {
        const def = SL.UNIT_BY_ID[id];
        slot.className = 'slot shopcard';
        slot.innerHTML = '<div class="cost">' + def.cost + 'g</div><div class="glyph" style="color:' + def.color + '">' + def.glyph + '</div><div class="nm">' + def.name + '</div><div class="traits-line">' + def.traits.map(t => (SL.TRAITS[t] || SL.UNIQUE_TRAITS[t] || {}).icon || t).join(' ') + '</div>';
        slot.title = def.name + ' (' + def.cost + ' cost) — ' + def.traits.map(t => (SL.TRAITS[t] || SL.UNIQUE_TRAITS[t] || {}).name || t).join(', ') + (def.locked ? ' [LOCKED]' : '');
        slot.onclick = () => { const r = SL.buyShop(S, i); if (!r.ok) toast(r.msg); sel = null; render(); };
      }
      sh.appendChild(slot);
    });
  }
  function renderInventory() {
    const inv = $('inventory');
    inv.innerHTML = '';
    S.inventory.forEach((id, i) => {
      const comp = SL.COMPONENTS[id];
      const item = SL.ITEMS[id];
      const emb = id.startsWith('emblem_');
      const name = comp ? comp.name : item ? item.name : (SL.TRAITS[id.slice(7)] ? SL.TRAITS[id.slice(7)].name + ' Emblem' : id);
      const icon = comp ? comp.icon : item ? item.icon : (SL.TRAITS[id.slice(7)] || {}).icon || '📿';
      const d = document.createElement('div');
      d.className = 'item' + (sel && sel.type === 'item' && sel.invIndex === i ? ' selected' : '');
      d.innerHTML = icon + '<small>' + name.split(' ')[0] + '</small>';
      d.title = name + (item && item.desc ? ' — ' + item.desc : comp ? ' — component' : ' — equip to gain trait');
      d.onclick = () => {
        if (sel && sel.type === 'item' && sel.invIndex !== i) {
          const r = SL.combineInventory(S, sel.invIndex, i);
          if (r.ok) toast('Combined into ' + SL.itemName(r.item) + '!');
          else toast(r.msg || 'No combination');
          sel = null;
        } else {
          sel = { type: 'item', invIndex: i };
          $('btnSell').style.display = 'none';
        }
        render();
      };
      inv.appendChild(d);
    });
  }

  /* ---------- sidebar ---------- */
  function renderTraits() {
    const { counts } = SL.computeEffects(S);
    const el = $('traits');
    el.innerHTML = '';
    const entries = Object.entries(counts).sort((a, b) => (SL.tierOf(b[1], b[0]) || 0) - (SL.tierOf(a[1], a[0]) || 0));
    if (!entries.length) el.innerHTML = '<div class="quest">No traits yet — place units.</div>';
    entries.forEach(([t, c]) => {
      const def = SL.TRAITS[t] || SL.UNIQUE_TRAITS[t];
      const row = document.createElement('div');
      row.className = 'traitrow';
      let pips = '';
      if (def.bps) {
        const prism = SL.isPrismatic(S, t, c);
        const tier = prism ? def.bps.length + 1 : SL.tierOf(c, t);
        def.bps.forEach((bp, i) => {
          const cls = i === def.bps.length - 1 ? 'g' : i === 0 ? 'b' : 's';
          pips += '<span class="pip' + (tier > i ? ' on ' + cls : '') + '"></span>';
        });
        pips += '<span class="pip' + (prism ? ' on p' : '') + '"></span>';
      }
      row.innerHTML = '<span class="ticon">' + def.icon + '</span><span>' + def.name + ' <b>' + c + '</b></span><span class="pips">' + pips + '</span>';
      row.title = (def.desc || def.kind) + (def.bps ? ' — breakpoints: ' + def.bps.join('/') + (def.prismatic ? '/' + def.prismatic + ' (prismatic)' : '') : '') + (def.quest ? ' | Quest "' + def.quest.name + '": ' + def.quest.desc + (S.prismaticTraits[t] ? ' ✅' : '') : '');
      el.appendChild(row);
    });
  }
  function renderQuests() {
    const el = $('quests');
    el.innerHTML = '';
    Object.entries(SL.QUESTS).forEach(([qid, q]) => {
      const d = document.createElement('div');
      const done = !!S.questsDone[qid];
      d.className = 'quest' + (done ? ' done' : '');
      d.textContent = (done ? '✅ ' : '🔒 ') + q.text + ' → ' + SL.UNIT_BY_ID[q.unit].glyph + ' ' + SL.UNIT_BY_ID[q.unit].name;
      el.appendChild(d);
    });
  }
  function renderMixer() {
    const { effects } = SL.computeEffects(S);
    const card = $('mixerCard');
    if (!effects.db || S.phase === 'combat') { card.style.display = 'none'; return; }
    card.style.display = '';
    const rows = [
      ['hp', '❤️ Health'], ['ad', '🗡️ AD %'], ['ap', '🔮 AP'], ['gold', '🪙 Gold/kill %'],
    ];
    $('mixer').innerHTML = '';
    rows.forEach(([k, lbl]) => {
      const r = document.createElement('div');
      r.className = 'mixrow';
      r.innerHTML = '<span class="lbl">' + lbl + '</span><button data-k="' + k + '" data-d="-1">−</button><span class="val">' + S.mixer[k] + '</span><button data-k="' + k + '" data-d="1">+</button>';
      r.querySelectorAll('button').forEach(b => b.onclick = () => {
        const alloc = Object.assign({}, S.mixer);
        alloc[b.dataset.k] = Math.max(0, alloc[b.dataset.k] + Number(b.dataset.d));
        const res = SL.setMixer(S, alloc);
        if (!res.ok) toast(res.msg);
        render();
      });
      $('mixer').appendChild(r);
    });
    const used = S.mixer.hp + S.mixer.ad + S.mixer.ap + S.mixer.gold;
    $('mixerBudget').textContent = 'Allocated ' + used + ' / ' + effects.db + ' dB. Your team gets half of the mix.';
  }
  function renderLog() {
    $('log').innerHTML = S.log.slice(-30).reverse().map(l => '<div>[' + l.round + '] ' + l.msg + '</div>').join('');
  }

  /* ---------- modals ---------- */
  function showModal(title, choices, extraHtml) {
    $('modalTitle').textContent = title;
    const c = $('modalChoices');
    c.innerHTML = '';
    (choices || []).forEach(ch => {
      const d = document.createElement('div');
      d.className = 'choice';
      d.innerHTML = '<div class="cicon">' + ch.icon + '</div><div class="cname">' + ch.name + '</div><div class="cdesc">' + ch.desc + '</div>';
      if (ch.onClick) d.onclick = ch.onClick;
      c.appendChild(d);
    });
    $('modalExtra').innerHTML = extraHtml || '';
    $('modal').classList.add('open');
  }
  function hideModal() { $('modal').classList.remove('open'); }

  function handlePhaseModals() {
    if (S.phase === 'camp' && S.campReward) {
      const r = S.campReward;
      showModal('🏕️ Camp — round ' + S.round, [{
        icon: '🎁', name: 'Claim reward',
        desc: '+' + r.gold + ' gold, +' + r.xp + ' XP, ' + r.comps.map(c => SL.COMPONENTS[c].icon).join(' ') + (r.unit ? ', ' + SL.UNIT_BY_ID[r.unit].glyph + ' ' + SL.UNIT_BY_ID[r.unit].name : ''),
        onClick: () => { SL.claimCamp(S); hideModal(); render(); },
      }]);
    } else if (S.phase === 'carousel') {
      showModal('🎠 Carousel — choose one', S.carouselOffers.map((o, i) => ({
        icon: SL.UNIT_BY_ID[o.unitId].glyph, name: SL.UNIT_BY_ID[o.unitId].name + ' + ' + SL.itemName(o.item),
        desc: SL.UNIT_BY_ID[o.unitId].cost + ' cost, holding ' + SL.itemName(o.item),
        onClick: () => { SL.chooseCarousel(S, i); hideModal(); render(); },
      })));
    } else if (S.phase === 'augment') {
      showModal('🌈 Choose a Prismatic Augment', S.augmentChoices.map((id, i) => {
        const a = SL.PRISMATIC_AUGMENTS.find(x => x.id === id);
        return { icon: '🌈', name: a.name, desc: a.desc, onClick: () => { SL.chooseAugment(S, i); hideModal(); render(); } };
      }));
    } else if (S.phase === 'over') {
      showModal('💀 Eliminated on round ' + S.round + ' (' + S.stage + '-' + (((S.round - 1) % 4) + 1) + ')',
        [{ icon: '🔄', name: 'Run it back', desc: 'Start a new game', onClick: () => location.reload() }],
        '<p class="hint">Wins: ' + S.stats.combatsWon + ' · Quests unlocked: ' + Object.keys(S.questsDone).length + ' · Max Hype: ' + Math.floor(S.hype) + '</p>');
    } else if (S.phase === 'victory') {
      showModal('🏆 You conquered the Starline Trials!',
        [{ icon: '🔄', name: 'Play again', desc: 'Start a new game', onClick: () => location.reload() }],
        '<p class="hint">HP left: ' + S.hp + ' · Wins: ' + S.stats.combatsWon + ' · Quests: ' + Object.keys(S.questsDone).length + ' · Hype: ' + Math.floor(S.hype) + '</p>');
    } else {
      hideModal();
    }
  }

  /* ---------- combat ---------- */
  function startCombatLoop() {
    stopCombatLoop();
    combatTimer = setInterval(() => {
      const evs = SL.stepCombat(S, 0.1 * speed);
      handleCombatEvents(evs);
      render();
      if (S.phase !== 'combat') stopCombatLoop();
    }, 100);
  }
  function stopCombatLoop() { if (combatTimer) { clearInterval(combatTimer); combatTimer = null; } }
  function spawnProj(from, to, color) {
    const wrap = $('boardWrap');
    const a = centerXY(from.col, from.row), b = centerXY(to.col, to.row);
    const d = document.createElement('div');
    d.className = 'proj';
    d.style.left = a.x + 'px'; d.style.top = a.y + 'px';
    d.style.background = color; d.style.color = color;
    wrap.appendChild(d);
    requestAnimationFrame(() => { d.style.transform = 'translate(' + (b.x - a.x) + 'px,' + (b.y - a.y) + 'px) scale(1.4)'; });
    setTimeout(() => d.remove(), 220);
  }
  function spawnRing(u, color) {
    const wrap = $('boardWrap');
    const p = cellXY(u.col, u.row);
    const d = document.createElement('div');
    d.className = 'castRing';
    d.style.left = p.x + 'px'; d.style.top = p.y + 'px';
    d.style.borderColor = color;
    wrap.appendChild(d);
    setTimeout(() => d.remove(), 600);
  }
  function hitFlash(uid) {
    const el = unitEls[uid];
    if (el) { el.classList.remove('hitflash'); void el.offsetWidth; el.classList.add('hitflash'); }
  }
  function handleCombatEvents(evs) {
    const c = S.combat;
    evs.forEach(e => {
      if (!c) return;
      const u = c.units.find(x => x.uid === e.uid) || c.units.find(x => x.uid === e.target);
      const t = c.units.find(x => x.uid === e.target);
      if (u) {
        const p = cellPos(u.col, u.row);
        if (e.type === 'hit' && e.dmg >= 25) floats.push({ text: Math.round(e.dmg), x: p.x, y: p.y, color: '#ffd43b', ttl: 1 });
        if (e.type === 'hit' && t) { spawnProj(u, t, u.side === 'p' ? '#ffd43b' : '#ff5c7a'); hitFlash(e.target); }
        if (e.type === 'cast') { floats.push({ text: '✨', x: p.x, y: p.y, color: '#7c6cff', ttl: 1 }); spawnRing(u, e.kind === 'nova' || e.kind === 'rain' ? '#ff7bff' : '#7c6cff'); }
        if (e.type === 'kill') { floats.push({ text: '💀', x: p.x, y: p.y, color: '#ff5c7a', ttl: 1 }); hitFlash(e.target); const w = $('boardWrap'); w.classList.remove('shake'); void w.offsetWidth; w.classList.add('shake'); }
        if (e.type === 'heal') floats.push({ text: '+' + Math.round(e.amount), x: p.x, y: p.y, color: '#4ade80', ttl: 1 });
        if (e.type === 'revive') floats.push({ text: '🔥REVIVE', x: p.x, y: p.y, color: '#ff8787', ttl: 1 });
        if (e.type === 'gold') { S.gold += e.amount; }
      }
      if (e.type === 'end') {
        floats = [];
        if (S.phase !== 'combat') toast(S.lastCombatWon ? '⚔️ Round won!' : '💔 Round lost…');
      }
    });
    floats = floats.filter(f => (f.ttl -= 0.1) > 0);
  }

  /* ---------- main render ---------- */
  function render() {
    renderHeader();
    renderBoard();
    renderBench();
    renderShop();
    renderInventory();
    renderTraits();
    renderQuests();
    renderMixer();
    renderLog();
    handlePhaseModals();
    $('oppLabel').textContent = (S.phase === 'combat' && S.combat)
      ? (S.combat.elite ? '⚡ ELITE opponent' : 'Opponent') + ' — round ' + S.round
      : 'Your board — drag units between bench and board. Board size = level (' + S.board.length + '/' + SL.boardSize(S) + ')';
    $('btnSell').style.display = (sel && sel.type === 'unit') ? '' : 'none';
  }

  /* ---------- controls ---------- */
  $('btnReroll').onclick = () => { const r = SL.rerollShop(S); if (!r.ok) toast(r.msg); render(); };
  $('btnXp').onclick = () => { const r = SL.buyXP(S); if (!r.ok) toast(r.msg); render(); };
  $('btnSell').onclick = () => {
    if (sel && sel.type === 'unit') {
      const r = SL.sellUnit(S, sel.zone, sel.index);
      if (r.ok) toast('Sold for ' + r.refund + 'g');
      sel = null; render();
    }
  };
  $('btnFight').onclick = () => {
    const r = SL.beginCombat(S);
    if (!r.ok) { toast(r.msg); return; }
    if (S.combat.songTier > 0) toast('🎤 Song released! Tier ' + S.combat.songTier);
    render();
    startCombatLoop();
  };
  $('btnSpeed').onclick = () => {
    speed = speed >= 4 ? 1 : speed * 2;
    $('btnSpeed').textContent = '▶ ' + speed + 'x';
  };
  $('board').onclick = (e) => {
    if (S.phase !== 'planning') return;
    const cell = e.target.closest('.hex');
    if (!cell) return;
    const col = Number(cell.dataset.col), row = Number(cell.dataset.row);
    const index = (3 - row) * 7 + col;
    if (sel && sel.type === 'unit') {
      const r = SL.placeUnit(S, { zone: sel.zone, index: sel.index }, { zone: 'board', index });
      if (!r.ok) toast(r.msg || '');
      sel = null; render();
    }
  };

  // watch for phase transitions to start combat loop automatically after Fight
  document.querySelector('header h1').textContent = MODE === 'vault' ? '🏺 Starline Vault' : '⭐ Starline Trials';
  render();
})();
