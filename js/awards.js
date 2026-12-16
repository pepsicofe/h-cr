// H&CR AWARDS: номинации, вход через Telegram, предложения и голосование.
(() => {
  const API = window.AWARDS_API || 'https://62-217-178-219.sslip.io';
  const BOT = window.AWARDS_BOT || 'zhabka_ochkastaya_bot';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const day = iso => iso ? new Date(iso).toLocaleDateString('ru', { day: 'numeric', month: 'long' }) : '';
  let S = null, ME = null, token = null, busy = false;
  try { token = localStorage.getItem('aw_token'); } catch {}

  // клик по новости в боковой колонке ведёт на страницу новостей
  window.scrollToNews = id => { location.href = 'news?news=' + id; };

  async function call(path, body) {
    const r = await fetch(API + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && token) { token = null; ME = null; try { localStorage.removeItem('aw_token'); } catch {} }
    if (!r.ok) throw new Error(j.error || 'Сервер не ответил, попробуй позже');
    return j;
  }

  function say(text, ok) {
    const m = $('aw-msg');
    m.textContent = text;
    m.className = 'mx-4 sm:mx-8 mt-4 p-3 text-sm font-bold rounded border ' + (ok ? 'bg-green-50 border-green-200 text-green-800' : 'bg-red-50 border-red-200 text-red-800');
    clearTimeout(say.t); say.t = setTimeout(() => m.classList.add('hidden'), 5000);
  }

  window.onTelegramAuth = async user => {
    try {
      const r = await call('/api/login', user);
      token = r.token; try { localStorage.setItem('aw_token', token); } catch {}
      await loadMe(); render(); say('Готово, ты вошёл как ' + (user.username ? '@' + user.username : user.first_name), true);
    } catch (e) { say(e.message); }
  };

  function logout() { token = null; ME = null; try { localStorage.removeItem('aw_token'); } catch {} render(); }

  function steps() {
    const p = S.phase, order = ['suggest', 'vote', 'results'];
    const at = p === 'wait' ? 0.5 : p === 'closed' ? 1.5 : order.indexOf(p);
    const items = [
      ['Номинанты', 'Предлагай до ' + day(S.suggest_until)],
      ['Голосование', 'До ' + day(S.vote_until)],
      ['Итоги', day(S.results_at)]
    ];
    $('aw-steps').innerHTML = items.map(([b, t], i) => `<li class="${i === at ? 'now' : i < at ? 'done' : ''}"><b>${i + 1}. ${b}</b><span>${esc(t)}</span></li>`).join('');
  }

  function authBox() {
    const box = $('aw-auth');
    const text = {
      suggest: 'Сейчас идёт приём номинантов. Предложи до трёх вариантов в каждой номинации: в финал попадут самые частые.',
      wait: 'Приём номинантов закрыт. Скоро здесь появятся финалисты и откроется голосование.',
      vote: 'Голосование открыто. В каждой номинации один голос, передумать можно до конца голосования.',
      closed: 'Голосование закрыто, считаем голоса. Итоги ' + day(S.results_at) + '.',
      results: 'Итоги премии. Спасибо всем, кто голосовал!'
    }[S.phase] || '';
    const need = S.phase === 'suggest' || S.phase === 'vote';
    let right = '';
    if (need && ME) right = `<div class="flex items-center gap-3">${ME.user.photo ? `<img src="${esc(ME.user.photo)}" class="w-9 h-9 rounded-full" alt="">` : ''}<span class="text-sm font-bold">${esc(ME.user.username ? '@' + ME.user.username : ME.user.name)}</span><button id="aw-out" class="text-xs text-gray-500 underline">Выйти</button></div>`;
    else if (need) right = '<div id="aw-tg"></div>';
    const stat = S.phase === 'suggest' ? (S.authors ? `Уже предложили: ${S.authors}` : '') : S.voters ? `Проголосовали: ${S.voters}` : '';
    box.innerHTML = `<div class="flex flex-col md:flex-row md:items-center gap-4 justify-between"><div><p class="text-gray-800 font-bold">${esc(text)}</p>${need && !ME ? '<p class="text-sm text-gray-500 mt-1">Чтобы участвовать, войди через Telegram: так один человек голосует один раз. Подписка на канал не нужна.</p>' : ''}${stat ? `<p class="text-xs text-gray-400 font-bold uppercase mt-2">${stat}</p>` : ''}</div>${right}</div>`;
    if ($('aw-out')) $('aw-out').onclick = logout;
    if ($('aw-tg')) {
      const s = document.createElement('script');
      s.async = true; s.src = 'https://telegram.org/js/telegram-widget.js?22';
      s.setAttribute('data-telegram-login', BOT); s.setAttribute('data-size', 'large');
      s.setAttribute('data-userpic', 'false'); s.setAttribute('data-onauth', 'onTelegramAuth(user)');
      $('aw-tg').appendChild(s);
    }
  }

  function nomSuggest(n) {
    const mine = ME?.suggestions?.[n.id] || [];
    const chips = mine.map(x => `<span class="aw-chip">${esc(x.text)}<button title="Убрать" data-un="${x.id}">✕</button></span>`).join(' ');
    const form = !ME ? '<p class="text-sm text-gray-400">Войди через Telegram сверху, чтобы предложить номинанта.</p>'
      : mine.length >= 3 ? '<p class="text-sm text-gray-500">Ты предложил максимум: три варианта.</p>'
      : `<form class="flex flex-col sm:flex-row gap-2" data-nom="${n.id}"><input class="aw-input" name="text" maxlength="80" placeholder="Кого или что предлагаешь" required><input class="aw-input sm:max-w-[220px]" name="link" placeholder="Ссылка (необязательно)"><button class="aw-btn">Предложить</button></form>`;
    return `${chips ? `<div class="flex flex-wrap gap-2 mb-3">${chips}</div>` : ''}${form}`;
  }

  function nomVote(n) {
    if (!n.nominees?.length) return '<p class="text-sm text-gray-400">Финалисты появятся скоро.</p>';
    const mine = ME?.votes?.[n.id];
    const res = S.phase === 'results' ? Object.fromEntries((n.results || []).map(r => [r.id, r])) : null;
    const list = res ? [...n.nominees].sort((a, b) => (res[b.id]?.votes || 0) - (res[a.id]?.votes || 0)) : n.nominees;
    return `<div class="grid sm:grid-cols-2 gap-2">${list.map((x, i) => {
      const r = res?.[x.id], win = res && i === 0 && r?.votes;
      const img = x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ph'}))">` : '<span class="ph"></span>';
      const body = `<span class="min-w-0 flex-1"><b class="block truncate">${win ? '🏆 ' : ''}${esc(x.name)}</b>${x.desc ? `<span class="block text-xs text-gray-500 line-clamp-2">${esc(x.desc)}</span>` : ''}${r ? `<span class="block text-xs font-bold text-gray-700 mt-1">${r.pct}% · ${r.votes}</span><span class="aw-bar block"><i style="width:${r.pct}%"></i></span>` : ''}</span>`;
      const can = S.phase === 'vote';
      return `<button class="aw-opt" ${can ? `data-vote="${n.id}" data-id="${esc(x.id)}"` : 'disabled'} aria-pressed="${mine === x.id || !!win}">${img}${body}${can && mine === x.id ? '<span class="text-orange-600 font-black text-xs uppercase">Твой голос</span>' : ''}</button>`;
    }).join('')}</div>`;
  }

  function render() {
    if (!S) return;
    $('aw-title').textContent = S.title || 'H&CR AWARDS';
    if (S.subtitle) $('aw-sub').textContent = S.subtitle;
    steps(); authBox();
    const voteMode = ['vote', 'closed', 'results'].includes(S.phase);
    $('aw-list').innerHTML = S.nominations.map((n, i) => `<section class="aw-nom p-4 sm:p-5" id="nom-${n.id}">
      <div class="flex items-baseline gap-3 mb-1"><span class="text-orange-600 font-black">${String(i + 1).padStart(2, '0')}</span><h2>${esc(n.name)}</h2></div>
      <p class="text-sm text-gray-600 mb-4">${esc(n.desc)}</p>
      ${S.phase === 'suggest' ? nomSuggest(n) : voteMode ? nomVote(n) : '<p class="text-sm text-gray-400">Собираем финалистов из предложений зрителей.</p>'}
    </section>`).join('');
  }

  document.addEventListener('submit', async e => {
    const f = e.target.closest('form[data-nom]'); if (!f) return;
    e.preventDefault(); if (busy) return; busy = true;
    const b = f.querySelector('button'); b.disabled = true;
    try {
      await call('/api/suggest', { nom: f.dataset.nom, text: f.text.value, link: f.link.value });
      await loadMe(); render(); say('Принято! Спасибо', true);
    } catch (err) { say(err.message); b.disabled = false; }
    busy = false;
  });

  document.addEventListener('click', async e => {
    const un = e.target.closest('[data-un]'), v = e.target.closest('[data-vote]');
    if (!un && !v) return;
    if (busy) return; busy = true;
    try {
      if (un) { await call('/api/unsuggest', { id: +un.dataset.un }); await loadMe(); render(); }
      if (v) {
        if (!ME) { say('Сначала войди через Telegram вверху страницы'); $('aw-auth').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
        else { await call('/api/vote', { nom: v.dataset.vote, nominee: v.dataset.id }); ME.votes[v.dataset.vote] = v.dataset.id; render(); say('Голос учтён', true); }
      }
    } catch (err) { say(err.message); }
    busy = false;
  });

  async function loadMe() { if (!token) return; try { ME = await call('/api/me'); } catch { ME = null; } }

  async function init() {
    try { S = await call('/api/state'); }
    catch (e) { $('aw-auth').innerHTML = '<p class="text-red-700 font-bold">Не удалось загрузить премию. Обнови страницу чуть позже.</p>'; return; }
    await loadMe(); render();
    const h = location.hash.slice(1); if (h) setTimeout(() => document.getElementById(h)?.scrollIntoView({ behavior: 'smooth' }), 300);
  }
  init();
})();
