const byId = id => document.getElementById(id);
const form = byId('settings');
const fields = ['deposit', 'minutes', 'rate'];
const settingsKey = 'focus-deposit-settings';
const sessionKey = 'focus-sessions';
const money = value => value.toLocaleString('ko-KR') + '원';

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

let goal = read(settingsKey);
let state = read(sessionKey) || { active: null, history: [] };
let screen;
const tabId = crypto.randomUUID();
const ownerKey = 'focus-active-tab';
let blurTimer;
let blurredAt;

function claimFocus() {
  localStorage.setItem(ownerKey, tabId);
}

function ownsFocus() {
  return localStorage.getItem(ownerKey) === tabId;
}

function save(next) {
  try {
    localStorage.setItem(sessionKey, JSON.stringify(next));
    state = next;
    return true;
  } catch {
    alert('기록을 저장할 수 없어요. 브라우저 저장 공간을 확인해 주세요.');
    return false;
  }
}

function clock(seconds) {
  return [Math.floor(seconds / 60), seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}

function renderRows(container, rows) {
  container.replaceChildren();
  for (const { date, minutes, status } of rows) {
    const row = document.createElement('li');
    const label = document.createElement('span');
    const result = document.createElement('strong');
    label.textContent = date + ' · ' + minutes + '분';
    result.textContent = status;
    row.append(label, result);
    container.append(row);
  }
}

function charges(session, now) {
  const away = session.away;
  const elapsed = away ? Math.max(0, Math.min(now, session.end) - away.freeUntil) : 0;
  const billable = (session.billable || 0) + elapsed;
  const loss = Math.min(session.deposit, Math.floor(Math.floor(billable / 1000) * session.rate / 60));
  return { billable, loss };
}

// Only the last focused tab may start an absence. Storage events only update the UI.
function trackFocus() {
  clearTimeout(blurTimer);
  if (document.hidden || !document.hasFocus()) {
    if (!state.active || !ownsFocus()) return;
    blurredAt ??= Date.now();
    if (document.hidden) confirmAbsence();
    else blurTimer = setTimeout(confirmAbsence, 300);
    return;
  }
  blurredAt = null;
  if (!state.active) return;
  claimFocus();
  updateAbsence(false, Date.now());
}

function confirmAbsence() {
  if (!ownsFocus() || (!document.hidden && document.hasFocus())) return;
  updateAbsence(true, blurredAt);
}

function updateAbsence(absent, now) {
  const active = state.active;
  if (!active) return;

  if (now < active.end && absent !== Boolean(active.away)) {
    const next = { ...active };
    if (absent) {
      const freeUntil = active.passEnd > now ? active.passEnd : now + 30000;
      next.away = { start: now, freeUntil };
    } else {
      const { billable, loss } = charges(active, now);
      next.billable = billable;
      const deducted = loss - charges(active, active.away.start).loss;
      next.breaks = [...(active.breaks || []), { ...active.away, returned: now, deducted }];
      delete next.away;
    }
    save({ ...state, active: next });
  }
  tick(true);
}

function renderFocusAlert() {
  const active = state.active;
  const last = active?.breaks?.at(-1);
  const away = active?.away;
  const now = Date.now();
  const free = away ? Math.ceil((away.freeUntil - now) / 1000) : 0;
  let mode = '';
  let title = '';
  let detail = '';
  if (away) {
    mode = free > 0 ? 'away' : 'charging';
    title = '집중 끊김 감지';
    const loss = charges(active, now).loss;
    if (free > 0) detail = '차감까지 ' + clock(free);
    else if (loss >= active.deposit) detail = '남은 보증금 0원';
    else detail = '차감 중 · 잔액 ' + money(active.deposit - loss);
  } else if (last) {
    mode = 'returned';
    title = '집중 재개 · 이탈 ' + active.breaks.length + '회';
    detail = '최근 이탈 ' + clock(Math.floor((last.returned - last.start) / 1000));
    if (last.deducted != null) detail += ' · ' + money(last.deducted) + ' 차감';
  }
  document.body.dataset.focus = mode;
  document.title = away ? title + ' | ' + detail : '집중 보증금';
  byId('focusAlert').hidden = !mode;
  if (byId('focusState').textContent !== title) byId('focusState').textContent = title;
  byId('focusDetail').textContent = detail;
  if (active && screen === 'home') byId('status').textContent = away ? '이탈 중' : '집중 중';
}

function displayTime(element, seconds) {
  const text = seconds ? clock(seconds) : '--:--';
  element.textContent = text;
  element.style.setProperty('--digits', text.length);
}

function previewGoal() {
  const minutes = byId('minutes');
  displayTime(byId('preview'), minutes.validity.valid ? minutes.valueAsNumber * 60 : 0);
}

byId('minutes').addEventListener('input', previewGoal);

function renderHome() {
  const active = state.active;
  const current = active || goal;
  if (!current) {
    byId('home-title').textContent = '목표 집중 시간';
    byId('time').textContent = '--:--';
    byId('balance').textContent = byId('rateDisplay').textContent = '미설정';
    byId('notice').textContent = '먼저 집중 목표를 설정해 주세요.';
    byId('start').textContent = '집중 목표 설정';
    byId('stop').hidden = byId('pass').hidden = true;
    return;
  }
  byId('start').textContent = '집중 시작';
  const now = Date.now();
  const total = current.minutes * 60;
  const seconds = active ? Math.max(0, Math.ceil((active.end - now) / 1000)) : total;
  byId('home-title').textContent = active ? '남은 집중 시간' : '목표 집중 시간';
  displayTime(byId('time'), seconds);
  byId('duration').textContent = '목표 ' + current.minutes + '분';
  document.querySelector('.timer').style.setProperty('--progress', (1 - seconds / total) * 100 + '%');
  const { loss } = charges(current, now);
  const balance = money(current.deposit - loss);
  if (byId('balance').textContent !== balance) {
    byId('balance').textContent = balance;
    if (active?.away && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      byId('balance').animate([{ transform: 'translateY(-4px)' }, { transform: 'none' }], 260);
    }
  }
  byId('deducted').textContent = money(loss);
  const perSecond = (current.rate / 60).toLocaleString('ko-KR', { maximumFractionDigits: 2 });
  byId('rateDisplay').textContent = money(current.rate);
  byId('start').hidden = !!active;
  byId('stop').hidden = byId('pass').hidden = !active;
  byId('pass').disabled = !!active?.passEnd;
  byId('pass').textContent = active?.passEnd ? '이탈권 사용 완료' : '긴급 이탈권 · 1회';
  const grace = Math.ceil(((active?.passEnd || 0) - now) / 1000);
  let notice = '등록에서 집중 목표를 변경할 수 있어요.';
  if (active?.away) {
    notice = '이 창을 클릭하면 집중이 재개돼요.';
  } else if (active) {
    notice = grace > 0 ? '긴급 이탈 가능 시간  ' + clock(grace)
      : '화면을 떠나면 30초 후부터 초당 ' + perSecond + '원씩 차감돼요.';
  }
  byId('notice').textContent = notice;
}

function show(name) {
  screen = name;
  if (name === 'register') previewGoal();
  document.body.classList.toggle('success', name === 'result' && state.history[0]?.status === '성공');
  const titles = { home: state.active ? '집중 중' : '준비', register: '설정', list: '기록', result: state.history[0]?.status };
  for (const section of document.querySelectorAll('section')) section.hidden = section.id !== name;
  for (const tab of document.querySelectorAll('nav button')) {
    tab.disabled = tab.dataset.screen === 'register' && !!state.active;
    if (tab.dataset.screen === name) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  byId('status').textContent = titles[name];
  renderFocusAlert();
  if (name === 'home') renderHome();
  if (name === 'list') {
    renderRows(byId('history'), state.history);
    syncHistory();
  }
  const heading = byId(name + '-title');
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function start() {
  if (state.active) return;
  if (!goal) return show('register');
  const active = { ...goal, end: Date.now() + goal.minutes * 60000 };
  if (save({ ...state, active })) {
    claimFocus();
    blurredAt = null;
    show('home');
  }
}

function finish(status) {
  const active = state.active;
  if (!active) return;
  const date = new Date().toLocaleDateString('sv-SE');
  const { loss } = charges(active, Date.now());
  const record = { ...active, status, date, loss, balance: active.deposit - loss };
  if (cloudEnabled) Object.assign(record, { id: crypto.randomUUID(), pending: true });
  if (!save({ active: null, history: [record, ...state.history] })) return;
  const messages = {
    성공: ['✓', '집중 성공', '목표 시간을 채웠어요.'],
    실패: ['×', '집중을 중단했어요', '종료 전에 집중을 멈췄어요.'],
    미확인: ['?', '완료 여부 미확인', '종료 시점에 집중 여부를 확인할 수 없었어요.']
  };
  const [symbol, title, summary] = messages[status];
  byId('symbol').textContent = symbol;
  byId('result-title').textContent = title;
  byId('summary').textContent = summary;
  byId('goal').textContent = active.minutes + '분';
  byId('totalLoss').textContent = money(loss);
  byId('amount').textContent = money(record.balance);
  show('result');
  syncHistory();
}

function tick(restored = false) {
  const active = state.active;
  if (!active) return;
  if (Date.now() >= active.end) {
    if (!ownsFocus()) return;
    finish(restored || document.hidden || active.away || !document.hasFocus() ? '미확인' : '성공');
  } else {
    renderFocusAlert();
    if (screen === 'home') renderHome();
  }
}

for (const button of document.querySelectorAll('[data-screen]')) {
  button.onclick = () => show(button.dataset.screen);
}
for (const field of fields) form.elements[field].value = goal?.[field] ?? '';
form.onsubmit = event => {
  event.preventDefault();
  if (state.active) return;
  const values = Object.fromEntries(fields.map(field => [field, form.elements[field].valueAsNumber]));
  if (!fields.every(field => Number.isSafeInteger(values[field])) ||
      !Number.isSafeInteger(Date.now() + values.minutes * 60000)) {
    alert('입력한 숫자가 너무 커요. 값을 줄여 주세요.');
    return;
  }
  try {
    localStorage.setItem(settingsKey, JSON.stringify(values));
  } catch {
    alert('브라우저에 설정을 저장할 수 없어요.');
    return;
  }
  goal = values;
  start();
};
byId('again').onclick = byId('start').onclick = start;
byId('stop').onclick = () => finish(Date.now() >= state.active.end ? '성공' : '실패');
byId('pass').onclick = () => {
  if (!state.active || state.active.passEnd) return;
  save({ ...state, active: { ...state.active, passEnd: Date.now() + 180000 } });
  tick();
};
renderRows(byId('records'), sampleSessions);
show(goal || state.active ? 'home' : 'register');
if (!document.hidden && document.hasFocus()) trackFocus();
setInterval(tick, 500);
document.addEventListener('visibilitychange', trackFocus);
window.addEventListener('blur', trackFocus);
window.addEventListener('focus', trackFocus);
window.addEventListener('storage', event => {
  if (event.key === settingsKey) {
    goal = read(settingsKey);
    for (const field of fields) form.elements[field].value = goal?.[field] ?? '';
    previewGoal();
    if (screen === 'home') renderHome();
  }
  if (event.key !== sessionKey) return;
  const previous = state.active;
  state = read(sessionKey) || { active: null, history: [] };
  if (previous?.end !== state.active?.end) {
    clearTimeout(blurTimer);
    blurredAt = null;
    show('home');
    return;
  }
  renderFocusAlert();
  if (screen === 'home') renderHome();
  if (screen === 'list') renderRows(byId('history'), state.history);
});
