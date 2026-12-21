const $ = selector => document.querySelector(selector);
const dialog = $('#entry-dialog'), form = $('#entry-form');
const bookingsEnabled = window.PARTY_CONFIG?.bookingsEnabled !== false;
const apiBase = window.PARTY_CONFIG?.apiBase || '';
let remoteGuest = '';
function apiHeaders() {
  if (!apiBase) return {};
  if (!remoteGuest) {
    try { remoteGuest = localStorage.getItem('party-guest-key') || ''; } catch {}
    if (!/^[0-9a-f-]{36}\.[0-9a-f-]{36}$/.test(remoteGuest)) {
      remoteGuest = crypto.randomUUID() + '.' + crypto.randomUUID();
      try { localStorage.setItem('party-guest-key', remoteGuest); } catch {}
    }
  }
  return { 'x-party-guest': remoteGuest, ...(window.PARTY_CONFIG.apiKey ? { apikey: window.PARTY_CONFIG.apiKey } : {}) };
}
let entries = [], current = {}, busy = false, toastTimer;
let guestName = '';
try { guestName = localStorage.getItem('party-name') || ''; } catch {}
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const canonical = value => value.toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
const presetSalads = ['Оливье', 'Крабовый', 'Селёдка под шубой'].map((title, i) => ({
  title, image: `salad-${i + 1}.png`, hint: 'Классика новогоднего стола',
}));
const presetDrinks = [
  { title: 'Шампанское', image: 'drink-champagne.png', hint: 'Чтобы было что открыть под куранты' },
  { title: 'Вино', image: 'drink-wine.png', hint: 'Красное или белое — на твой вкус' },
  { title: 'Сок', image: 'drink-juice.png', hint: 'За компанию и просто так' },
];
function toast(message) { $('#toast').textContent = message; $('#toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 3500); }
function editButton(entry) { return entry.mine ? `<button class="edit-link" data-edit="${entry.id}" aria-label="Изменить: ${escape(entry.title)}">Изменить</button>` : ''; }
const bottleForms = { one: 'бутылка', few: 'бутылки', many: 'бутылок' };
const plural = new Intl.PluralRules('ru');
function drinkAmount(note) {
  return /^\d{1,6}$/.test(note) ? `${note} ${bottleForms[plural.select(Number(note))]}` : escape(note);
}
function menuCard(kind, preset, entry) {
  const { title, image, hint } = preset ?? { title: entry.title, image: `${kind}-guest.webp` };
  const salad = kind === 'salad';
  let status = hint;
  let action;
  if (entry) {
    const name = escape(entry.name);
    if (salad) status = preset ? `${name} принесёт` : `Готовит ${name}`;
    else status = `Принесёт ${name}${entry.note ? ' · ' + drinkAmount(entry.note) : ''}`;
    action = entry.mine
      ? `<button class="button ${salad ? 'green' : 'red'}" data-edit="${escape(entry.id)}">Изменить своё</button>`
      : '<button class="button" disabled>Уже забили</button>';
  } else {
    action = `<button class="button red" data-${kind}="${escape(title)}">Забить ${salad ? 'салат' : 'напиток'}</button>`;
  }
  return `<article class="${kind}-card">
    <span class="eyebrow">${entry ? '✓ УЖЕ В МЕНЮ' : 'ПОКА СВОБОДЕН'}</span>
    <img src="/assets/${image}" alt="" loading="lazy">
    <h3>${escape(title)}</h3>
    <p class="status">${status}</p>
    ${action}
  </article>`;
}
function menuCards(kind, presets) {
  const bookings = new Map(entries.filter(e => e.kind === kind).map(e => [canonical(e.title), e]));
  const cards = presets.map(preset => {
    const key = canonical(preset.title);
    const entry = bookings.get(key);
    bookings.delete(key);
    return menuCard(kind, preset, entry);
  });
  for (const entry of bookings.values()) {
    cards.push(menuCard(kind, null, entry));
  }
  return cards.join('');
}
function render() {
  $('#salads').innerHTML = menuCards('salad', presetSalads) + '<article class="salad-card custom"><div class="custom-mark" aria-hidden="true">+</div><h3>Свой фирменный</h3><p class="status">Тот самый, по твоему рецепту</p><button class="button green" data-add="salad">Вписать свой</button></article>';
  $('#drinks').innerHTML = menuCards('drink', presetDrinks) + '<article class="drink-card custom"><span class="custom-mark" aria-hidden="true">+</span><h3>Свой напиток</h3><p class="status">Что-нибудь ещё на общий стол</p><button class="button red" data-add="drink">Вписать свой</button></article>';
  $('#activity-list').innerHTML = '<article class="activity-card host"><span class="eyebrow">★ УЖЕ В ПРОГРАММЕ</span><h3>Новогодний супер-мега-гипер-секси-квиз</h3><p>Для друзей. С подарками.<br>Всё серьёзно, готовьтесь!</p><div class="activity-by">ОТ НАСТИ ♥</div></article>' + entries.filter(e => e.kind === 'activity').map(e => `<article class="activity-card"><span class="eyebrow">ЕЩЁ ОДИН ПЛАН НА ВЕЧЕР</span><h3>${escape(e.title)}</h3>${e.note ? `<p>${escape(e.note)}</p>` : ''}<div class="activity-by"><span>${escape(e.name)}</span>${editButton(e)}</div></article>`).join('') + '<button class="activity-card add" data-add="activity"><b>Записать свой движ</b></button>';
  if (!bookingsEnabled) {
    document.querySelectorAll('[data-salad],[data-drink],[data-add]').forEach(button => { button.disabled = true; button.title = 'Общая запись скоро появится'; });
    $('#connection').textContent = 'Запись пока не подключена. Скоро можно будет забить салат, напиток и движ.';
    $('.shared-note').hidden = true;
  }
}
async function load() {
  if (!bookingsEnabled) return;
  try {
    const response = await fetch(apiBase + '/api/entries', { credentials: apiBase ? 'omit' : 'include', headers: apiHeaders() });
    if (!response.ok) throw new Error();
    const next = await response.json();
    if (JSON.stringify(next) !== JSON.stringify(entries) || !$('#salads').children.length) { entries = next; render(); }
    $('#connection').textContent = '● Общий список · обновляется автоматически'; $('#connection').classList.remove('error');
  } catch { $('#connection').textContent = 'Не удалось обновить список. Проверяем соединение…'; $('#connection').classList.add('error'); }
}
function openEntry(kind, title = '', entry = null) {
  if (!bookingsEnabled) { toast('Общая запись скоро появится.'); return; }
  current = { kind, id: entry?.id };
  const ownSalad = entries.find(e => e.kind === 'salad' && e.mine);
  if (kind === 'salad' && !entry && ownSalad) { current.id = ownSalad.id; }
  const heading = { salad: 'Забить салат', drink: 'Забить напиток', activity: 'Забить движ' };
  $('#form-heading').textContent = entry ? 'Изменить запись' : heading[kind];
  $('#form-hint').textContent = kind === 'salad' && ownSalad && !entry ? `Сейчас за тобой «${ownSalad.title}». После сохранения он освободится.` : { salad: 'Вписывай имя — и салат за тобой.', drink: 'Запишем, что ты принесёшь на общий стол.', activity: 'Чем займём нашу великолепную шестёрку?' }[kind];
  form.elements.name.value = entry?.name || guestName;
  form.elements.title.value = entry?.title || title;
  form.elements.title.readOnly = !!title && !entry;
  $('#title-label-text').textContent = { salad: 'Какой салат?', drink: 'Что принесёшь?', activity: 'Что за движ?' }[kind];
  form.elements.title.placeholder = { salad: 'Твой фирменный салат', drink: 'Сок, шампанское, что-нибудь ещё…', activity: 'Например, музыкальное лото' }[kind];
  form.elements.note.value = entry?.note || '';
  $('#note-label').hidden = kind === 'salad';
  form.elements.note.placeholder = kind === 'drink' ? 'Например, 2 бутылки по 0,5 л' : 'Пара слов';
  $('#note-label-text').textContent = kind === 'drink' ? 'Сколько бутылок? Или другие подробности' : 'Пара слов о затее, если хочется';
  $('#form-error').textContent = ''; $('#save-entry').textContent = entry || current.id ? 'Сохранить' : 'Забить!';
  $('#delete-entry').hidden = !entry; dialog.showModal();
}
document.addEventListener('click', event => {
  const edit = event.target.closest('[data-edit]'), add = event.target.closest('[data-add]'), salad = event.target.closest('[data-salad]'), drink = event.target.closest('[data-drink]'), photo = event.target.closest('[data-photo]');
  if (edit) { const entry = entries.find(e => e.id === edit.dataset.edit); if (entry?.mine) openEntry(entry.kind, '', entry); }
  else if (add) openEntry(add.dataset.add);
  else if (salad) openEntry('salad', salad.dataset.salad);
  else if (drink) openEntry('drink', drink.dataset.drink);
  else if (photo) { $('#large-photo').src = `/assets/photo-${photo.dataset.photo}.png`; $('#large-photo').alt = photo.querySelector('img').alt; $('#photo-dialog').showModal(); }
});
document.querySelectorAll('dialog').forEach(element => {
  element.querySelector('.close-dialog').addEventListener('click', () => { if (!busy) element.close(); });
  element.addEventListener('click', e => { if (e.target === element) { const rect = element.getBoundingClientRect(); if (!busy && (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)) element.close(); } });
  element.addEventListener('cancel', e => { if (busy) e.preventDefault(); });
});
async function mutate(method, payload) {
  if (busy) return;
  busy = true; $('#save-entry').disabled = true; $('#delete-entry').disabled = true; $('#form-error').textContent = '';
  try {
    const response = await fetch(apiBase + '/api/entries', { method, credentials: apiBase ? 'omit' : 'include', headers: { ...apiHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Не получилось сохранить');
    if (method === 'POST') { guestName = payload.name; try { localStorage.setItem('party-name', guestName); } catch {} }
    dialog.close(); await load(); toast(method === 'DELETE' ? 'Запись удалена. Место свободно!' : 'Записали! Теперь все в курсе.');
  } catch (error) { $('#form-error').textContent = error.message === 'Failed to fetch' ? 'Нет связи с сервером. Запись не сохранена. Попробуй ещё раз.' : error.message; await load(); }
  finally { busy = false; $('#save-entry').disabled = false; $('#delete-entry').disabled = false; }
}
form.addEventListener('submit', event => {
  event.preventDefault();
  const name = form.elements.name.value.trim(), title = form.elements.title.value.trim();
  if (!name || !title) { $('#form-error').textContent = 'Нужны имя и название.'; return; }
  mutate('POST', { ...current, name, title, note: form.elements.note.value.trim() });
});
$('#delete-entry').addEventListener('click', () => { if (confirm('Удалить свою запись?')) mutate('DELETE', { id: current.id }); });
const channels = [['Голубой<br>огонёк', 'лучшее из нулевых'], ['Новогодний<br>мюзикл', 'подпеваем с дивана'], ['Движ<br>от друзей', 'каждый — массовик-затейник'], ['Дискотека<br>века!', 'танцуем до последнего трека'], ['Новогоднее<br>караоке', 'поём до последнего припева']];
let channel = 0;
$('#channel-button').addEventListener('click', () => { channel = (channel + 1) % channels.length; $('#tv-title').innerHTML = channels[channel][0]; $('#tv-caption').textContent = channels[channel][1]; $('#tv-screen').dataset.channel = channel; });
$('#copy-address').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText('Санкт-Петербург, Институтский проспект, дом 27, кв. 6'); toast('Адрес скопирован. До встречи!'); }
  catch { toast('Санкт-Петербург, Институтский проспект, дом 27, кв. 6'); }
});
render();
const initialContentReady = Promise.all([load(), document.fonts.ready]);
const santaHashes = new Set(['#santa-title', '#secret-ded-moroz']);
async function revealSanta(behavior = 'instant') {
  await initialContentReady;
  if (!santaHashes.has(location.hash)) return;
  if (location.hash !== '#santa-title') history.replaceState(null, '', '#santa-title');
  $('#santa-title').scrollIntoView({ block: 'start', behavior });
}
document.querySelector('header a[href="#santa-title"]').addEventListener('click', event => {
  event.preventDefault();
  if (location.hash !== '#santa-title') history.pushState(null, '', '#santa-title');
  revealSanta(matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth');
});
if (santaHashes.has(location.hash)) revealSanta();
window.addEventListener('hashchange', () => { if (santaHashes.has(location.hash)) revealSanta(); });
setInterval(() => { if (!document.hidden && !busy) load(); }, 4000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
