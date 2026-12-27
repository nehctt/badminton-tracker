import { esc, uid, todayStr, nowHM, weekday, minutesBetween, fmtDuration, MAX_PLAYERS } from './util.js';
import { load, save, roster, exportJSON, importJSON } from './store.js';
import { deal, roundSize, resting } from './scheduler.js';
import { isComplete, hasDuplicate, computeStats, groupEvents, orderEvents, defaultAfterId, validPoints } from './stats.js';
import { computeTitles } from './titles.js';
import { PETS, MOODS, petHTML, moodFromResults, moodFromRate, pickPetId } from './pets.js';

const db = load();
const app = document.getElementById('app');
const $ = (id) => document.getElementById(id);
const persist = () => save(db);
const getSession = (id) => db.sessions.find((s) => s.id === id);
const findMatch = (s, id) => s.matches.find((m) => m.id === id);
const currentMatch = (s) => s.matches.find((m) => !isComplete(m));
const sid = () => (location.hash.match(/^#\/s\/([^/]+)/) || [])[1];
const go = (hash) => { location.hash = hash; };

let draft = null;
let petTarget = null;
let sortKey = 'wins';
let summaryTab = 0;
let summaryFor = null;
let lastRoute = '';
let focusNext = false;
let board = null;
let boardFrom = null;
let wakeLock = null;
const scrollMemo = {};
const moodMemo = {};

const EVENTS = ['抽筋了,下場休息', '挑釁對手結果自己馬上失誤', '殺球打到自己的腳', '球拍飛出去了', '絆到腳跌倒', '成功擊殺隊友'];
const TABS = [['titles', '稱號與事件'], ['ranking', '戰績排行'], ['records', '對戰紀錄']];
const TCOLORS = ['#0f9d7a', '#3b82f6', '#8b5cf6', '#ec4899', '#06b6d4'];

const toast = (msg) => {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('show'), 1800);
};
const dateLabel = (s) => `${s.date.replace(/-/g, '/')}(${weekday(s.date)})`;
const doneCount = (s) => s.matches.filter(isComplete).length;
const pct = (n) => Math.round(n * 100) + '%';
const evText = (e) => {
  const missing = (e.players || []).filter((p) => !e.text.includes(p));
  return `${missing.length ? `<b>${esc(missing.join('、'))}</b> ` : ''}${esc(e.text)}`;
};
const settledLabel = (s) => {
  const d = s.endedAt && new Date(s.endedAt);
  return d ? `${todayStr(d).replace(/-/g, '/')} ${nowHM(d)}` : s.endTime ? `${s.date.replace(/-/g, '/')} ${s.endTime}` : '';
};
const download = (name, text) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

function viewHome() {
  const list = [...db.sessions].sort((a, b) => (b.date + b.startTime).localeCompare(a.date + a.startTime));
  return `
    <div class="home-head"><h1>🏸 羽球紀錄</h1></div>
    <button class="btn primary block" data-act="new">＋ 新增對戰</button>
    ${list.length ? `<div class="sec"><h2>歷史紀錄</h2><span>${list.length} 筆</span></div>` : '<div class="empty">還沒有紀錄,按上面的按鈕開始吧</div>'}
    ${list.map((s) => `
      <div class="list-item" data-act="open" data-id="${s.id}">
        <div class="main">
          <div class="t">${esc(dateLabel(s))} <span class="tag ${s.status === 'playing' ? 'live' : ''}">${s.status === 'playing' ? '進行中' : '已結算'}</span></div>
          <div class="muted">${s.players.length} 人 · ${doneCount(s)} 場 · ${esc(s.players.slice(0, 4).join('、'))}${s.players.length > 4 ? '…' : ''}</div>
        </div>
        <button class="icon-btn" data-act="del-session" data-id="${s.id}" aria-label="刪除">🗑</button>
      </div>`).join('')}
    <div class="footer-actions">
      <button class="btn small" data-act="export">匯出備份</button>
      <button class="btn small" data-act="import">匯入備份</button>
    </div>
    <p class="muted" style="text-align:center;margin-top:16px">資料只存在這支手機的瀏覽器,記得偶爾匯出備份</p>`;
}

const petGrid = (selected, act) => `<div class="pet-grid">${PETS.map((p) => `<button type="button" class="pet-opt ${p.id === selected ? 'on' : ''}" data-act="${act}" data-id="${p.id}">${petHTML(p.id, p.id === selected ? 3 : 2, 38, p.name)}<span>${p.name}</span></button>`).join('')}</div>`;

function viewNew(d) {
  const common = roster(db).filter((n) => !d.players.includes(n));
  const full = d.players.length >= MAX_PLAYERS;
  return `
    <div class="top"><button class="icon-btn" data-act="home" aria-label="返回">←</button><div class="tt"><h1>新增對戰</h1></div></div>
    <div class="sec" style="margin-top:8px"><h2>參加人員</h2><span>${d.players.length} / ${MAX_PLAYERS} 人(至少 4 人)</span></div>
    <div class="panel">
      <div class="row">
        <input type="text" id="pname" data-f="input" placeholder="${full ? `已達上限 ${MAX_PLAYERS} 人` : '輸入名字'}" maxlength="10" enterkeyhint="done" value="${esc(d.input)}" style="flex:1" ${full ? 'disabled' : ''}>
        <button class="btn" data-act="add-player" style="flex:none" ${full ? 'disabled' : ''}>新增</button>
      </div>
      ${full ? '' : `<div class="lbl">替這位選一隻寵物</div>${petGrid(d.pet, 'pick-pet')}`}
      ${d.players.length ? '<div class="lbl" style="margin-top:16px">已加入(點寵物可更換)</div>' : ''}
      <div class="chips" style="${d.players.length ? '' : 'margin-top:12px'}">${d.players.map((p) => `<span class="chip on static"><span class="chip-pet" data-act="change-pet" data-n="${esc(p)}">${petHTML(d.pets[p], 2, 26, '更換寵物')}</span>${esc(p)}<span class="x" data-act="rm-player" data-n="${esc(p)}" aria-label="移除">✕</span></span>`).join('') || '<span class="muted">尚未加入任何人</span>'}</div>
    </div>
    ${common.length ? `<div class="sec"><h2>常用名單</h2><span>點一下加入</span></div><div class="chips">${common.map((p) => `<span class="chip" data-act="add-roster" data-n="${esc(p)}">＋ ${esc(p)}</span>`).join('')}</div>` : ''}
    <div style="height:24px"></div>
    <button class="btn primary block" data-act="start" ${d.players.length < 4 ? 'disabled' : ''}>開始對戰</button>
    <dialog id="petDlg"><h3>換一隻寵物</h3>${petGrid(null, 'set-pet')}<div class="actions"><button class="btn" data-act="pet-cancel">取消</button></div></dialog>`;
}

function matchHTML(s, m, no) {
  const slot = s.pets ? '<span class="pet-slot" data-k=""></span>' : '';
  const sel = (team, i) => `<div class="pcell">${slot}<select data-act="pick" data-mid="${m.id}" data-t="${team}" data-i="${i}" aria-label="選手">${s.players.map((p) => `<option value="${esc(p)}" ${m[team][i] === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></div>`;
  const score = (side) => `<input class="score" type="number" inputmode="numeric" min="0" max="99" placeholder="–" aria-label="${side === 'A' ? '上' : '下'}方比分" data-act="score" data-mid="${m.id}" data-side="${side}" value="${m['score' + side] ?? ''}">`;
  const team = (side) => `<div class="team" data-side="${side}"><div class="pls">${sel('team' + side, 0)}${sel('team' + side, 1)}</div>${score(side)}</div>`;
  const rest = resting(s.players, m);
  const isCur = currentMatch(s)?.id === m.id;
  const live = !isComplete(m) && m.draft && (m.draft.seq.length || m.draft.baseA || m.draft.baseB);
  return `
    <section class="match ${hasDuplicate(m) ? 'bad' : ''} ${isCur ? 'current' : ''}" data-mid="${m.id}">
      <div class="m-head"><span class="m-no">第 ${no} 場</span><button class="btn small go ${live || isCur ? 'live' : ''}" data-act="open-board" data-mid="${m.id}">${live ? `計分中 ${draftScore(m.draft, 'A')}:${draftScore(m.draft, 'B')}` : '▶ 計分'}</button><span class="m-rest">${rest.length ? '休息 ' + esc(rest.join('、')) : ''}</span><button class="x" data-act="del-match" data-mid="${m.id}" aria-label="刪除此場">✕</button></div>
      ${team('A')}<div class="vs"><span>VS</span></div>${team('B')}
      ${hasDuplicate(m) ? '<div class="warn">同一場有重複的人,請調整</div>' : ''}
    </section>`;
}

const evRow = (e) => `
  <div class="evt"><span class="ic">🎭</span><div class="main"><div class="tx">${evText(e)}</div><span class="tm">${esc(e.time)}</span></div>
  <button class="x" data-act="del-event" data-id="${e.id}" aria-label="刪除事件">✕</button></div>`;

const fabMain = (s) => {
  const cur = currentMatch(s);
  return cur ? `<button class="btn primary" id="nextBtn" data-act="open-board" data-mid="${cur.id}">▶ 計分</button>` : '<button class="btn primary" id="nextBtn" data-act="add-match">➕ 加一場</button>';
};

function viewPlay(s) {
  const g = groupEvents(s);
  return `
    <div class="top">
      <button class="icon-btn" data-act="home" aria-label="返回">←</button>
      <div class="tt"><h1>${esc(dateLabel(s))}</h1><span class="sub" id="subline">${esc(s.startTime)} 開始 · ${s.players.length} 人 · 已完成 ${doneCount(s)} 場</span></div>
      <details class="menu"><summary class="icon-btn" aria-label="選單">⋯</summary>
        <div class="pop">
          <button data-act="add-member">＋ 新增成員</button>
          <button data-act="export-one">匯出此場</button>
          <button data-act="del-session" data-id="${s.id}" style="color:var(--danger)">刪除此紀錄</button>
        </div></details>
    </div>
    ${g.head.map(evRow).join('')}
    <div class="match-list">${s.matches.map((m, i) => matchHTML(s, m, i + 1) + (g.by[m.id] || []).map(evRow).join('')).join('')}</div>
    <button class="add-match" data-act="add-match">＋ 加一場</button>
    <div class="fab" role="toolbar" aria-label="操作">
      <button class="btn" data-act="open-event">🎭 事件</button>
      ${fabMain(s)}
      <button class="btn" data-act="finish">🏁 結算</button>
    </div>
    <dialog id="evDlg">
      <h3 id="evTitle" tabindex="-1">記錄特殊事件</h3>
      <div class="dlg-cols"><div>
        <div class="lbl" style="margin-top:0">相關的人(可複選,可不選)</div>
        <div class="chips" id="evPlayers">${s.players.map((p) => `<span class="chip" data-act="ev-toggle" data-n="${esc(p)}">${esc(p)}</span>`).join('')}</div>
        <div class="lbl">快速選擇</div>
        <div class="chips">${EVENTS.map((t) => `<span class="chip" data-act="ev-tpl" data-t="${esc(t)}">${esc(t)}</span>`).join('')}</div>
      </div><div>
        <div class="lbl" style="margin-top:0">內容</div>
        <textarea id="evText" placeholder="發生了什麼好笑的事?"></textarea>
        <div class="lbl">插入位置</div>
        <select id="evAfter"><option value="">最前面(第一場之前)</option>${s.matches.map((m, i) => `<option value="${m.id}">第 ${i + 1} 場 之後</option>`).join('')}</select>
      </div></div>
      <div class="actions"><button class="btn" data-act="ev-cancel">取消</button><button class="btn primary" data-act="ev-save">記錄</button></div>
    </dialog>`;
}

function viewSummary(s) {
  if (summaryFor !== s.id) { summaryFor = s.id; summaryTab = 0; }
  const st = computeStats(s);
  const dur = s.endTime ? minutesBetween(s.startTime, s.endTime) : null;
  const body = [pageTitles, pageRanking, pageRecords][summaryTab](s, st);
  return `
    <div class="sticky-head">
      <div class="top"><button class="icon-btn" data-act="home" aria-label="回首頁">←</button><div class="tt"><h1>今日結算</h1></div></div>
      <div class="tabs" role="tablist">${TABS.map(([, label], i) => `<button class="tab ${i === summaryTab ? 'on' : ''}" role="tab" data-act="tab" data-i="${i}">${label}</button>`).join('')}</div>
    </div>
    <div id="shot" class="shot">
      <h2 class="date-h">🏸 ${esc(dateLabel(s))}</h2>
      <div class="stats">
        <div><b>${s.players.length}</b><span>人</span></div>
        <div><b>${st.matches.length}</b><span>場</span></div>
        <div><b>${dur == null ? '–' : esc(fmtDuration(dur))}</b><span>時長</span></div>
      </div>
      <div class="when">${esc(s.startTime)} 開始${s.endTime ? ` · ${esc(settledLabel(s))} 結算` : ''}</div>
      <div class="page-tag"><span>${TABS[summaryTab][1]}</span></div>
      ${body}
      <div class="shot-foot">🏸 羽球紀錄 · ${summaryTab + 1}/${TABS.length}</div>
    </div>
    <div class="footer-actions" style="margin-bottom:10px">
      <button class="btn primary" data-act="save-img">🖼 儲存這一頁</button>
      <button class="btn" data-act="copy">📋 複製文字</button>
    </div>
    <div class="footer-actions" style="margin-top:0">
      ${s.status === 'finished' ? '<button class="btn" data-act="reopen">繼續記錄</button>' : ''}
      <button class="btn" data-act="home">回首頁</button>
    </div>`;
}

function titleCols(titles) {
  const cols = [[], []];
  const h = [0, 0];
  titles.forEach((t, i) => {
    const k = h[0] <= h[1] ? 0 : 1;
    cols[k].push(`
      <div class="tcard" style="--c:${TCOLORS[i % TCOLORS.length]}">
        <div class="hd"><span class="ic">${t.icon}</span><span class="nm">${esc(t.name)}</span></div>
        ${t.items.map((x) => `<div class="who"><span>${esc(x.label)}</span><i>${esc(x.note)}</i></div>`).join('')}
      </div>`);
    h[k] += 1.7 + t.items.length * 1.1;
  });
  return cols.map((c) => `<div class="tcol">${c.join('')}</div>`).join('');
}

function pageTitles(s) {
  const titles = computeTitles(s);
  const events = orderEvents(s);
  return `
    <div class="sec"><h2>今日稱號</h2><span>${titles.length} 項</span></div>
    ${titles.length ? `<div class="tlist">${titleCols(titles)}</div>` : '<div class="panel empty">還沒有完成的比賽,沒有稱號可以頒發</div>'}
    <div class="sec"><h2>今日特殊事件</h2><span>${events.length} 則</span></div>
    ${events.length ? `<div class="evlist">${events.map((e) => `<div class="e"><span class="tm">${esc(e.time)}</span><span>${evText(e)}</span></div>`).join('')}</div>` : '<div class="panel empty">今天風平浪靜,沒有特殊事件</div>'}`;
}

function pageRanking(s, st) {
  const mood = (p) => moodFromRate(p.winRate, p.games);
  const pet = (p, size) => (s.pets?.[p.name] ? petHTML(s.pets[p.name], mood(p), size, `${p.name}・${MOODS[mood(p)]}`) : '');
  const ranked = st.players.filter((p) => p.games > 0).sort((a, b) => b.wins - a.wins || b.winRate - a.winRate || b.diff - a.diff);
  const podium = ranked.length >= 3 ? [[ranked[1], 2], [ranked[0], 1], [ranked[2], 3]] : [];
  const sorts = { wins: ['wins', 'winRate'], games: ['games', 'winRate'], losses: ['losses'], winRate: ['winRate', 'games'] };
  const rows = [...st.players].sort((a, b) => [...sorts[sortKey], 'diff'].map((k) => b[k] - a[k]).find(Boolean) || 0);
  const th = (key, label) => `<th class="${sortKey === key ? 'on' : ''}" data-act="sort" data-k="${key}">${label}${sortKey === key ? ' ▾' : ''}</th>`;
  return `
    ${podium.length ? `<div class="podium">${podium.map(([p, n]) => `
      <div class="pod pod${n}">
        <div class="pod-pet">${pet(p, n === 1 ? 68 : 54) || `<span class="pod-medal">${['', '🥇', '🥈', '🥉'][n]}</span>`}</div>
        <div class="pod-name">${esc(p.name)}</div>
        <div class="pod-stat">${p.wins} 勝 ${p.losses} 敗</div>
        <div class="pod-base"><b>${n}</b><span>${pct(p.winRate)}</span></div>
      </div>`).join('')}</div>` : ''}
    <div class="sec"><h2>完整戰績</h2><span>點標題可排序</span></div>
    <table><thead><tr><th>名字</th>${th('games', '場數')}${th('wins', '勝')}${th('losses', '敗')}${th('winRate', '勝率')}</tr></thead>
    <tbody>${rows.map((p) => `<tr><td><div class="nm-cell">${pet(p, 34)}<span>${esc(p.name)}</span></div></td><td>${p.games}</td><td>${p.wins}</td><td>${p.losses}</td>
      <td>${p.games ? pct(p.winRate) : '–'}<div class="bar-w"><i style="width:${Math.round(p.winRate * 100)}%"></i></div></td></tr>`).join('')}</tbody></table>
    ${s.pets ? '<div class="muted" style="margin-top:8px;text-align:center;font-size:12px">寵物心情依今日勝率:80%↑ 超快樂 · 60% 快樂 · 40% 正常 · 20% 難過 · 其餘 超難過</div>' : ''}`;
}

function pageRecords(s) {
  if (!s.matches.length) return '<div class="panel empty">沒有對戰紀錄</div>';
  const team = (names, score, win) => `<div class="rec-team ${win ? 'win' : ''}"><span class="n">${esc(names.join(' ＆ '))}</span><b class="sc">${score ?? '–'}</b></div>`;
  return `
    <div class="sec"><h2>全部場次</h2><span>${doneCount(s)} / ${s.matches.length} 場完成</span></div>
    <div class="rec-grid">${s.matches.map((m, i) => {
      const ok = isComplete(m);
      const rest = resting(s.players, m);
      return `
        <div class="rec ${ok ? '' : 'pending'}" data-act="open-board" data-mid="${m.id}">
          <div class="rec-head"><span>第 ${i + 1} 場</span>${ok ? '' : '<span class="tag">未完成</span>'}${m.points && ok ? '<span class="tag seq" title="有得分順序">⏱</span>' : ''}${rest.length ? `<span class="rec-rest">休息 ${esc(rest.join('、'))}</span>` : ''}<span class="rec-go">計分 ›</span></div>
          ${team(m.teamA, m.scoreA, ok && m.scoreA > m.scoreB)}${team(m.teamB, m.scoreB, ok && m.scoreB > m.scoreA)}
        </div>`;
    }).join('')}</div>`;
}

function summaryText(s) {
  const st = computeStats(s);
  const evs = orderEvents(s);
  return [
    `🏸 ${dateLabel(s)} 羽球結算`, `${s.players.length} 人 · ${st.matches.length} 場`, `${s.startTime} 開始 · ${settledLabel(s)} 結算`, '', '【今日稱號】',
    ...computeTitles(s).map((t) => `${t.icon} ${t.name}:${t.items.map((i) => `${i.label}(${i.note})`).join('、')}`),
    '', '【特殊事件】',
    ...(evs.length ? evs.map((e) => `・${(e.players || []).filter((p) => !e.text.includes(p)).join('、')}${e.text}`) : ['(無)']),
    '', '【對戰紀錄】',
    ...s.matches.map((m, i) => `${i + 1}. ${m.teamA.join('＆')} ${m.scoreA ?? '–'} : ${m.scoreB ?? '–'} ${m.teamB.join('＆')}`),
    '', '【今日戰績】 名字 場/勝/敗/勝率',
    ...[...st.players].sort((a, b) => b.wins - a.wins || b.winRate - a.winRate).map((p) => `${p.name} ${p.games}/${p.wins}/${p.losses}/${p.games ? pct(p.winRate) : '–'}`),
  ].join('\n');
}

function render() {
  const hash = location.hash || '#/';
  const m = hash.match(/^#\/s\/([^/]+)(\/summary)?$/);
  const bm = hash.match(/^#\/s\/([^/]+)\/m\/([^/]+)$/);
  const bs = bm && getSession(bm[1]);
  const bmatch = bs && findMatch(bs, bm[2]);
  const s = m && getSession(m[1]);
  if (lastRoute) scrollMemo[lastRoute] = window.scrollY;
  let html;
  if (bmatch) {
    if (board?.mid !== bmatch.id) loadBoard(bs, bmatch);
    html = viewBoard(bmatch);
  } else if (hash === '#/new') html = viewNew(draft ||= newDraft());
  else if (s) html = m[2] ? viewSummary(s) : viewPlay(s);
  else if (hash !== '#/') return location.replace('#/');
  else html = viewHome();
  const y = lastRoute === hash ? window.scrollY : lastRoute.includes('/m/') ? scrollMemo[hash] ?? 0 : 0;
  if (!bmatch && board) leaveBoard();
  app.innerHTML = html;
  document.documentElement.classList.toggle('lock', !!bmatch);
  keepAwake(!!bmatch);
  window.scrollTo(0, bmatch ? 0 : y);
  lastRoute = hash;
  if (bmatch) patchBoard();
  else if (s && !m[2]) {
    patchLive(s);
    if (focusNext) {
      focusNext = false;
      app.querySelector(`.match[data-mid="${currentMatch(s)?.id}"]`)?.scrollIntoView({ block: 'center' });
    }
  }
}

function patchLive(s) {
  for (const m of s.matches) {
    const el = app.querySelector(`.match[data-mid="${m.id}"]`);
    if (!el) continue;
    const ok = isComplete(m);
    el.querySelector('.team[data-side="A"]').classList.toggle('win', ok && m.scoreA > m.scoreB);
    el.querySelector('.team[data-side="B"]').classList.toggle('win', ok && m.scoreB > m.scoreA);
  }
  const nb = $('nextBtn');
  if (nb) {
    const cur = currentMatch(s);
    nb.dataset.act = cur ? 'open-board' : 'add-match';
    cur ? (nb.dataset.mid = cur.id) : delete nb.dataset.mid;
    nb.textContent = cur ? '▶ 計分' : '➕ 加一場';
  }
  patchPets(s);
  $('subline').textContent = `${s.startTime} 開始 · ${s.players.length} 人 · 已完成 ${doneCount(s)} 場`;
}

const draftScore = (d, side) => (side === 'A' ? d.baseA : d.baseB) + d.seq.filter((x) => x === side).length;

function loadBoard(s, m) {
  const wasComplete = isComplete(m);
  let baseA = 0, baseB = 0, seq = [];
  if (!wasComplete && m.draft) ({ baseA, baseB, seq } = { ...m.draft, seq: [...m.draft.seq] });
  else if (validPoints(m)) seq = [...m.points];
  else if (Number.isInteger(m.scoreA) && Number.isInteger(m.scoreB)) ({ scoreA: baseA, scoreB: baseB } = m);
  board = { sid: s.id, mid: m.id, baseA, baseB, seq, flip: false, wasComplete, dirty: false };
}

function viewBoard(m) {
  const side = (k) => `
    <div class="b-side b-${k.toLowerCase()}" data-act="b-plus" data-side="${k}">
      <div class="b-pets" data-pets="${k}"></div>
      <div class="b-names">${esc(m['team' + k].join(' ＆ '))}</div>
      <div class="b-score" data-score="${k}">0</div>
      <div class="b-streak" data-streak="${k}"></div>
      <button class="b-minus" data-act="b-minus" data-side="${k}" aria-label="扣一分">−1</button>
    </div>`;
  return `<div class="board ${board.flip ? 'flip' : ''}" id="board">
    ${side('A')}
    <div class="b-mid">
      <button class="b-btn" data-act="b-back" aria-label="返回">←</button>
      <span class="b-vs">VS</span>
      <button class="b-btn" id="bUndo" data-act="b-undo" aria-label="復原上一分">↶</button>
      <button class="b-btn" data-act="b-flip" aria-label="換邊">⇄</button>
      <button class="b-btn done" id="bDone" data-act="b-done">✓ 完成</button>
    </div>
    ${side('B')}
  </div>`;
}

function patchBoard() {
  const el = $('board');
  const s = board && getSession(board.sid);
  const m = s && findMatch(s, board.mid);
  if (!el || !m) return;
  const last = board.seq[board.seq.length - 1];
  let run = 0;
  while (run < board.seq.length && board.seq[board.seq.length - 1 - run] === last) run++;
  for (const k of ['A', 'B']) {
    const score = draftScore(board, k);
    const sc = el.querySelector(`[data-score="${k}"]`);
    if (sc.textContent !== String(score)) {
      sc.textContent = score;
      sc.classList.remove('pop'); void sc.offsetWidth; sc.classList.add('pop');
    }
    const st = el.querySelector(`[data-streak="${k}"]`);
    st.textContent = run >= 3 ? (last === k ? `🔥 連續得分 ×${run}` : `💧 連續失分 ×${run}`) : '';
    st.classList.toggle('loss', run >= 3 && last !== k);
    if (!s.pets) continue;
    const names = m['team' + k];
    const mood = moodFromResults(board.seq.map((x) => (x === k ? 'W' : 'L')));
    const want = `${names.map((n) => s.pets[n]).join(',')}|${mood}`;
    const slot = el.querySelector(`[data-pets="${k}"]`);
    if (slot.dataset.k === want) continue;
    const prev = slot.dataset.k ? +slot.dataset.k.split('|')[1] : mood;
    slot.dataset.k = want;
    slot.innerHTML = names.map((n) => (s.pets[n] ? petHTML(s.pets[n], mood, 72, `${n}・${MOODS[mood]}`) : '')).join('');
    if (prev !== mood) {
      slot.classList.remove('fx-up', 'fx-down'); void slot.offsetWidth; slot.classList.add(mood > prev ? 'fx-up' : 'fx-down');
    }
  }
  $('bUndo').disabled = !board.seq.length;
  $('bDone').disabled = draftScore(board, 'A') === draftScore(board, 'B');
}

function saveDraft() {
  const m = board && !board.wasComplete && findMatch(getSession(board.sid), board.mid);
  if (!m) return;
  if (!board.seq.length && !board.baseA && !board.baseB) delete m.draft;
  else m.draft = { baseA: board.baseA, baseB: board.baseB, seq: [...board.seq] };
  persist();
}

const leaveBoard = () => { saveDraft(); board = null; };

const afterPoint = (buzz) => {
  board.dirty = true;
  saveDraft();
  patchBoard();
  if (buzz) navigator.vibrate?.(12);
};

async function keepAwake(on) {
  try {
    if (on && !wakeLock) wakeLock = await navigator.wakeLock?.request('screen');
    else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && board) { wakeLock = null; keepAwake(true); } });

function patchPets(s) {
  if (!s.pets) return;
  const cur = currentMatch(s);
  const moods = Object.fromEntries(computeStats(s).players.map((p) => [p.name, moodFromResults(p.results)]));
  for (const m of s.matches) {
    app.querySelectorAll(`.match[data-mid="${m.id}"] .pcell`).forEach((cell) => {
      const sel = cell.querySelector('select');
      const slot = cell.querySelector('.pet-slot');
      const name = m[sel.dataset.t][+sel.dataset.i];
      const mood = moods[name] ?? 2;
      const want = cur?.id === m.id && s.pets[name] ? `${s.pets[name]}|${mood}` : '';
      if (slot.dataset.k === want) return;
      slot.dataset.k = want;
      slot.className = 'pet-slot';
      slot.innerHTML = want ? petHTML(s.pets[name], mood, 34, `${name}・${MOODS[mood]}`) : '';
      if (!want) return;
      const key = `${s.id}:${name}`;
      const prev = moodMemo[key];
      moodMemo[key] = mood;
      if (prev !== undefined && prev !== mood) {
        const cls = mood > prev ? 'fx-up' : 'fx-down';
        slot.classList.add(cls);
        setTimeout(() => slot.classList.remove(cls), 1600);
      }
    });
  }
}

const newDraft = () => ({ players: [], pets: {}, pet: pickPetId([]), input: '' });

function addPlayer(raw, fromRoster = false) {
  const name = (raw || '').trim();
  if (!name) return;
  if (draft.players.length >= MAX_PLAYERS) return toast(`最多 ${MAX_PLAYERS} 位參加者`);
  if (draft.players.includes(name)) return toast('名字重複了');
  const remembered = db.petMap?.[name];
  draft.players.push(name);
  draft.pets[name] = fromRoster && remembered && !Object.values(draft.pets).includes(remembered) ? remembered : draft.pet;
  draft.pet = pickPetId(Object.values(draft.pets));
  draft.input = '';
  render();
  $('pname')?.focus();
}

const loadScript = (src) => new Promise((ok, fail) => {
  const t = document.createElement('script');
  t.src = src;
  t.onload = ok;
  t.onerror = () => fail(new Error('無法載入 ' + src));
  document.head.appendChild(t);
});

async function saveImage(el) {
  const s = getSession(sid());
  const label = el.textContent;
  el.disabled = true;
  el.textContent = '產生中…';
  try {
    if (!window.html2canvas) await loadScript('js/vendor/html2canvas.min.js');
    const canvas = await window.html2canvas($('shot'), {
      scale: 2, backgroundColor: getComputedStyle(document.body).backgroundColor, windowWidth: 520,
      onclone: (doc) => {
        const st = doc.createElement('style');
        st.textContent = '.pet,.pet *{animation:none!important}.shot{padding:18px 16px 10px!important}.rec-go{display:none!important}';
        doc.head.appendChild(st);
      },
    });
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    const file = new File([blob], `badminton-${s.date}-${TABS[summaryTab][0]}.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try { return await navigator.share({ files: [file], title: '羽球結算' }); } catch (err) { if (err.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('圖片已儲存');
  } catch (err) {
    alert('產生圖片失敗:' + err.message);
  } finally {
    el.disabled = false;
    el.textContent = label;
  }
}

const actions = {
  home: () => go('#/'),
  new: () => { draft = newDraft(); go('#/new'); },
  open: (el) => { const s = getSession(el.dataset.id); go(`#/s/${s.id}${s.status === 'finished' ? '/summary' : ''}`); },
  'del-session': (el, e) => {
    e.stopPropagation();
    if (!confirm('確定刪除這筆紀錄?無法復原。')) return;
    db.sessions = db.sessions.filter((s) => s.id !== el.dataset.id);
    persist();
    go('#/');
    render();
  },
  export: () => download(`badminton-${todayStr()}.json`, exportJSON(db)),
  'export-one': () => { const s = getSession(sid()); download(`badminton-${s.date}.json`, exportJSON({ sessions: [s] })); },
  import: () => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'application/json,.json';
    inp.onchange = async () => {
      try {
        const n = importJSON(await inp.files[0].text(), db);
        persist(); render(); toast(`已匯入 ${n} 筆`);
      } catch (err) { alert('匯入失敗:' + err.message); }
    };
    inp.click();
  },

  'add-player': () => addPlayer(draft.input),
  'add-roster': (el) => addPlayer(el.dataset.n, true),
  'rm-player': (el) => { draft.players = draft.players.filter((p) => p !== el.dataset.n); delete draft.pets[el.dataset.n]; render(); },
  'pick-pet': (el) => { draft.pet = el.dataset.id; render(); },
  'change-pet': (el) => { petTarget = el.dataset.n; $('petDlg').showModal(); },
  'set-pet': (el) => { if (petTarget) draft.pets[petTarget] = el.dataset.id; petTarget = null; $('petDlg').close(); render(); },
  'pet-cancel': () => $('petDlg').close(),
  start: () => {
    if (draft.players.length < 4) return;
    const s = { id: uid(), date: todayStr(), startTime: nowHM(), endTime: null, players: [...draft.players], matches: [], queue: [], events: [], status: 'playing', pets: {} };
    for (const n of s.players) s.pets[n] = draft.pets[n] || pickPetId(Object.values(s.pets));
    db.petMap = { ...db.petMap, ...s.pets };
    deal(s, roundSize(s.players.length));
    db.sessions.push(s);
    persist();
    draft = null;
    go(`#/s/${s.id}`);
  },

  'add-match': () => {
    const s = getSession(sid());
    if (!deal(s)) return toast('參加人數需為 4 到 10 人');
    persist();
    render();
    const all = app.querySelectorAll('.match');
    all[all.length - 1]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    toast(`已加入第 ${all.length} 場`);
  },
  'del-match': (el) => {
    const s = getSession(sid());
    const i = s.matches.findIndex((m) => m.id === el.dataset.mid);
    const m = s.matches[i];
    if ((m.scoreA != null || m.scoreB != null) && !confirm('這場已有比分,確定刪除?')) return;
    for (const e of s.events || []) if (e.afterMatchId === m.id) e.afterMatchId = s.matches[i - 1]?.id ?? null;
    s.matches.splice(i, 1);
    persist();
    render();
  },
  'add-member': () => {
    document.querySelector('.menu')?.removeAttribute('open');
    const s = getSession(sid());
    if (s.players.length >= MAX_PLAYERS) return toast(`最多 ${MAX_PLAYERS} 位參加者`);
    const name = (prompt('新成員名字') || '').trim();
    if (!name) return;
    if (s.players.includes(name)) return toast('名字已存在');
    s.players.push(name);
    s.queue = [];
    const old = db.petMap?.[name];
    if (s.pets) s.pets[name] = old && !Object.values(s.pets).includes(old) ? old : pickPetId(Object.values(s.pets));
    persist();
    render();
    toast(`已加入 ${name}`);
  },
  finish: () => {
    const s = getSession(sid());
    const open = s.matches.length - doneCount(s);
    if (open && !confirm(`還有 ${open} 場沒填完整比分,這些場次不會計入。確定結算?`)) return;
    Object.assign(s, { status: 'finished', endTime: nowHM(), endedAt: new Date().toISOString() });
    persist();
    go(`#/s/${s.id}/summary`);
  },

  'open-event': () => {
    document.querySelectorAll('#evPlayers .chip').forEach((c) => c.classList.remove('on'));
    $('evText').value = '';
    $('evAfter').value = defaultAfterId(getSession(sid())) ?? '';
    $('evDlg').showModal();
    $('evTitle').focus();
  },
  'ev-toggle': (el) => el.classList.toggle('on'),
  'ev-tpl': (el) => { $('evText').value = el.dataset.t; $('evText').focus(); },
  'ev-cancel': () => $('evDlg').close(),
  'ev-save': () => {
    const text = $('evText').value.trim();
    if (!text) return toast('請輸入事件內容');
    const players = [...document.querySelectorAll('#evPlayers .chip.on')].map((c) => c.dataset.n);
    (getSession(sid()).events ||= []).push({ id: uid(), time: nowHM(), text, players, afterMatchId: $('evAfter').value || null });
    persist();
    $('evDlg').close();
    render();
    toast('已記錄 😆');
  },
  'del-event': (el) => { const s = getSession(sid()); s.events = s.events.filter((e) => e.id !== el.dataset.id); persist(); render(); },

  'open-board': (el) => { boardFrom = location.hash; go(`#/s/${sid()}/m/${el.dataset.mid}`); },
  'b-plus': (el) => { board.seq.push(el.dataset.side); afterPoint(true); },
  'b-minus': (el) => {
    const k = el.dataset.side;
    const i = board.seq.lastIndexOf(k);
    if (i >= 0) board.seq.splice(i, 1);
    else if (board['base' + k] > 0) board['base' + k]--;
    else return;
    afterPoint(false);
  },
  'b-undo': () => { if (board.seq.length) { board.seq.pop(); afterPoint(false); } },
  'b-flip': () => { board.flip = !board.flip; $('board').classList.toggle('flip', board.flip); },
  'b-back': () => {
    if (board.wasComplete && board.dirty && !confirm('放棄這次的修改?')) return;
    const back = boardFrom || `#/s/${board.sid}`;
    leaveBoard();
    go(back);
  },
  'b-done': () => {
    const A = draftScore(board, 'A');
    const B = draftScore(board, 'B');
    if (A === B) return toast('比分相同,還不能完成');
    const m = findMatch(getSession(board.sid), board.mid);
    Object.assign(m, { scoreA: A, scoreB: B, points: !board.baseA && !board.baseB && board.seq.length ? [...board.seq] : null });
    delete m.draft;
    persist();
    const back = boardFrom || `#/s/${board.sid}`;
    board = null;
    focusNext = !back.endsWith('/summary');
    go(back);
    toast(`已記錄 ${A} : ${B}`);
  },

  sort: (el) => { sortKey = el.dataset.k; render(); },
  tab: (el) => { summaryTab = +el.dataset.i; render(); window.scrollTo(0, 0); },
  copy: async () => {
    const text = summaryText(getSession(sid()));
    try { await navigator.clipboard.writeText(text); toast('已複製,可貼到群組'); } catch { prompt('請手動複製:', text); }
  },
  'save-img': (el) => saveImage(el),
  reopen: () => { const s = getSession(sid()); Object.assign(s, { status: 'playing', endTime: null, endedAt: null }); persist(); go(`#/s/${s.id}`); },
};

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && !['SELECT', 'INPUT'].includes(el.tagName)) actions[el.dataset.act]?.(el, e);
});

app.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.act === 'score') {
    const s = getSession(sid());
    const m = findMatch(s, el.dataset.mid);
    const v = parseInt(el.value, 10);
    m['score' + el.dataset.side] = Number.isNaN(v) ? null : Math.max(0, Math.min(99, v));
    if (m.points && !validPoints(m)) m.points = null;
    delete m.draft;
    persist();
    patchLive(s);
  } else if (el.dataset.f && draft) draft[el.dataset.f] = el.value;
});

app.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'pname') { e.preventDefault(); addPlayer(draft.input); }
});

app.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.act !== 'pick') return;
  const m = findMatch(getSession(sid()), el.dataset.mid);
  const t = el.dataset.t, i = +el.dataset.i, old = m[t][i];
  for (const tt of ['teamA', 'teamB']) for (let k = 0; k < 2; k++) if (m[tt][k] === el.value && !(tt === t && k === i)) m[tt][k] = old;
  m[t][i] = el.value;
  persist();
  render();
});

let lastY = 0;
window.addEventListener('scroll', () => {
  const fab = document.querySelector('.fab');
  if (!fab) return;
  const y = window.scrollY;
  const nearBottom = window.innerHeight + y >= document.body.scrollHeight - 160;
  if (y > lastY + 6 && y > 80 && !nearBottom) fab.classList.add('hide');
  else if (y < lastY - 6 || nearBottom || y <= 80) fab.classList.remove('hide');
  lastY = y;
}, { passive: true });

window.addEventListener('hashchange', render);
render();
