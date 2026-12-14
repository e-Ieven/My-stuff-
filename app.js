'use strict';

const CATEGORIES = [
  { id: 'meds',       label: '💊 Meds' },
  { id: 'foods',      label: '🥗 Foods' },
  { id: 'exercise',   label: '🏃 Exercise' },
  { id: 'activities', label: '🎯 Activities' },
  { id: 'chores',     label: '🧹 Chores' },
];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const store = {
  load() {
    try { return JSON.parse(localStorage.getItem('myday-state')) || null; } catch { return null; }
  },
  save(state) { localStorage.setItem('myday-state', JSON.stringify(state)); },
};

let state = store.load() || {
  masterNotif: true,
  items: [],        // {id, cat, name, done, repeat, time, day, notif, lastFired}
  shopping: [],     // strings
  lastResetDay: new Date().toDateString(),
};

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function persist() { store.save(state); }

/* ---------- rendering ---------- */

const $ = (id) => document.getElementById(id);

function metaText(it) {
  if (it.repeat === 'daily') return `Daily at ${it.time}`;
  if (it.repeat === 'weekly') return `${WEEKDAYS[it.day]} at ${it.time}`;
  return '';
}

function renderToday() {
  const page = $('page-today');
  page.innerHTML = '';
  for (const cat of CATEGORIES) {
    const items = state.items.filter(i => i.cat === cat.id);
    const sec = document.createElement('div');
    sec.className = 'category';
    sec.innerHTML = `
      <div class="category-head">
        <h2>${cat.label}</h2>
        <button class="add-btn" data-cat="${cat.id}">+ Add</button>
      </div>`;
    if (!items.length) {
      const e = document.createElement('div');
      e.className = 'empty';
      e.textContent = 'Nothing here yet';
      sec.appendChild(e);
    }
    for (const it of items) {
      const el = document.createElement('div');
      el.className = 'item' + (it.done ? ' done' : '');
      el.innerHTML = `
        <div class="check">✓</div>
        <div class="body">
          <div class="name">${escapeHtml(it.name)}</div>
          ${metaText(it) ? `<div class="meta">🔔 ${metaText(it)}${it.notif ? '' : ' (muted)'}</div>` : ''}
        </div>
        <button class="icon-btn del" title="Delete">✕</button>`;
      el.querySelector('.check').addEventListener('click', () => {
        it.done = !it.done; persist(); renderToday();
      });
      el.querySelector('.del').addEventListener('click', () => {
        removeItem(it.id);
      });
      sec.appendChild(el);
    }
    page.appendChild(sec);
  }
  page.querySelectorAll('.add-btn').forEach(b =>
    b.addEventListener('click', () => openSheet(b.dataset.cat)));
}

function renderShop() {
  const list = $('shop-list');
  list.innerHTML = '';
  if (!state.shopping.length) {
    list.innerHTML = '<div class="empty">List is empty — add items as the week goes on</div>';
    return;
  }
  for (const item of state.shopping) {
    const el = document.createElement('div');
    el.className = 'item';
    el.innerHTML = `<div class="body"><div class="name">${escapeHtml(item)}</div></div>
                    <button class="icon-btn del" title="Remove">✕</button>`;
    el.addEventListener('click', () => removeShopping(item));
    list.appendChild(el);
  }
}

function renderMaster() {
  $('master-notif').checked = state.masterNotif;
  updatePermBanner();
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

/* ---------- mutations ---------- */

let lastRemoved = null;
function removeItem(id) {
  const idx = state.items.findIndex(i => i.id === id);
  if (idx < 0) return;
  lastRemoved = { type: 'item', item: state.items[idx], idx };
  state.items.splice(idx, 1);
  persist(); renderToday();
  showToast(`Deleted "${lastRemoved.item.name}"`);
}

function removeShopping(name) {
  const idx = state.shopping.indexOf(name);
  if (idx < 0) return;
  lastRemoved = { type: 'shop', name, idx };
  state.shopping.splice(idx, 1);
  persist(); renderShop();
  showToast(`Removed "${name}"`);
}

let toastTimer = null;
function showToast(msg) {
  $('toast-msg').textContent = msg;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 4000);
}
$('toast-undo').addEventListener('click', () => {
  if (!lastRemoved) return;
  if (lastRemoved.type === 'item') state.items.splice(lastRemoved.idx, 0, lastRemoved.item);
  else state.shopping.splice(lastRemoved.idx, 0, lastRemoved.name);
  lastRemoved = null;
  persist(); renderToday(); renderShop();
  $('toast').classList.remove('show');
});

/* ---------- sheet (add item) ---------- */

let sheetCat = null;
function openSheet(cat) {
  sheetCat = cat;
  $('sheet-title').textContent = `New ${CATEGORIES.find(c => c.id === cat).label.replace(/^\S+ /, '')} item`;
  $('f-name').value = '';
  $('f-cat').value = cat;
  $('f-repeat').value = 'none';
  $('f-time').value = '09:00';
  $('f-day').value = String(new Date().getDay());
  $('f-notif').checked = true;
  syncSheet();
  $('sheet-backdrop').classList.add('open');
  setTimeout(() => $('f-name').focus(), 50);
}
function closeSheet() { $('sheet-backdrop').classList.remove('open'); }

function syncSheet() {
  const r = $('f-repeat').value;
  $('f-time-row').style.display = r === 'none' ? 'none' : 'block';
  $('f-day-row').style.display = r === 'weekly' ? 'block' : 'none';
  $('f-notif-row').style.display = r === 'none' ? 'none' : 'flex';
}
$('f-repeat').addEventListener('change', syncSheet);
$('sheet-cancel').addEventListener('click', closeSheet);
$('sheet-backdrop').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeSheet(); });

const catSel = $('f-cat');
for (const c of CATEGORIES) {
  const o = document.createElement('option');
  o.value = c.id; o.textContent = c.label;
  catSel.appendChild(o);
}

$('sheet-save').addEventListener('click', () => {
  const name = $('f-name').value.trim();
  if (!name) { $('f-name').focus(); return; }
  state.items.push({
    id: uid(),
    cat: $('f-cat').value,
    name,
    done: false,
    repeat: $('f-repeat').value,
    time: $('f-time').value || '09:00',
    day: parseInt($('f-day').value, 10),
    notif: $('f-notif').checked,
    lastFired: null,
  });
  persist(); renderToday(); closeSheet();
});

/* ---------- tabs ---------- */

$('tab-today').addEventListener('click', () => switchTab('today'));
$('tab-shop').addEventListener('click', () => switchTab('shop'));
function switchTab(t) {
  $('tab-today').classList.toggle('active', t === 'today');
  $('tab-shop').classList.toggle('active', t === 'shop');
  $('page-today').classList.toggle('active', t === 'today');
  $('page-shop').classList.toggle('active', t === 'shop');
  $('fab').style.display = t === 'today' ? 'block' : 'none';
}
$('fab').addEventListener('click', () => openSheet('activities'));

/* ---------- shopping ---------- */

function addShop() {
  const v = $('shop-input').value.trim();
  if (!v) return;
  state.shopping.push(v);
  $('shop-input').value = '';
  persist(); renderShop(); $('shop-input').focus();
}
$('shop-add').addEventListener('click', addShop);
$('shop-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') addShop(); });

/* ---------- notifications ---------- */

async function ensurePermission() {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  const p = await Notification.requestPermission();
  return p === 'granted';
}

function updatePermBanner() {
  const unsupported = !('Notification' in window);
  const denied = 'Notification' in window && Notification.permission === 'denied';
  $('perm-banner').style.display = (unsupported || (state.masterNotif && denied)) ? 'block' : 'none';
  if (unsupported) $('perm-banner').firstChild.textContent = 'This browser does not support notifications. ';
}

$('perm-btn').addEventListener('click', async () => {
  await ensurePermission();
  updatePermBanner();
});

$('master-notif').addEventListener('change', async (e) => {
  state.masterNotif = e.target.checked;
  persist();
  if (state.masterNotif) await ensurePermission();
  updatePermBanner();
});

async function fireNotification(title, body) {
  if (!state.masterNotif) return;
  const ok = await ensurePermission();
  if (!ok) return;
  if (navigator.serviceWorker && navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage({ type: 'notify', title, body });
  } else {
    new Notification(title, { body });
  }
}

/* ---------- reminder engine ---------- */

function checkReminders() {
  const now = new Date();
  const dayKey = now.toDateString();
  if (state.lastResetDay !== dayKey) {
    state.lastResetDay = dayKey;
    state.items.forEach(i => { if (i.repeat === 'daily') i.done = false; i.lastFired = null; });
    persist(); renderToday();
  }
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const cur = `${hh}:${mm}`;
  for (const it of state.items) {
    if (it.repeat === 'none' || !it.time) continue;
    if (it.repeat === 'weekly' && it.day !== now.getDay()) continue;
    if (it.time === cur && it.lastFired !== cur + dayKey) {
      it.lastFired = cur + dayKey;
      persist();
      if (it.notif) fireNotification('My Day', `${it.name} — ${metaText(it)}`);
    }
  }
}
setInterval(checkReminders, 15000);
checkReminders();

/* ---------- PWA install ---------- */

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

/* ---------- init ---------- */

renderToday();
renderShop();
renderMaster();
