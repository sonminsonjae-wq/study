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
  byId('time').textContent = clock(seconds);
  byId('time').style.setProperty('--size', Math.min(46, 235 / clock(seconds).length) + 'px');
  document.querySelector('.timer').style.setProperty('--progress', (1 - seconds / total) * 100 + '%');
  byId('balance').textContent = money(current.deposit);
  byId('rateDisplay').textContent = money(current.rate);
  byId('start').hidden = !!active;
  byId('stop').hidden = byId('pass').hidden = !active;
  byId('pass').disabled = !!active?.passEnd;
  byId('pass').textContent = active?.passEnd ? '긴급 이탈권 사용 완료 · 0회 남음' : '긴급 이탈권 사용 · 1회 남음';
  const grace = Math.ceil(((active?.passEnd || 0) - now) / 1000);
  byId('notice').textContent = grace > 0 ? '긴급 이탈 가능 시간  ' + clock(grace)
    : active ? '집중 시간이 끝날 때까지 이 화면을 열어 두세요.' : '등록에서 집중 목표를 변경할 수 있어요.';
}

function show(name) {
  screen = name;
  const titles = { home: state.active ? '집중 중' : '준비', register: '설정', list: '기록', result: state.history[0]?.status };
  for (const section of document.querySelectorAll('section')) section.hidden = section.id !== name;
  for (const tab of document.querySelectorAll('nav button')) {
    tab.disabled = tab.dataset.screen === 'register' && !!state.active;
    if (tab.dataset.screen === name) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  byId('status').textContent = titles[name];
  if (name === 'home') renderHome();
  if (name === 'list') renderRows(byId('history'), state.history);
  const heading = byId(name + '-title');
  heading.tabIndex = -1;
  heading.focus();
  window.scrollTo(0, 0);
}

function start() {
  if (state.active) return;
  if (!goal) return show('register');
  const active = { ...goal, end: Date.now() + goal.minutes * 60000 };
  if (save({ ...state, active })) show('home');
}

function finish(status) {
  const active = state.active;
  if (!active) return;
  const date = new Date().toLocaleDateString('sv-SE');
  const record = { ...active, status, date };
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
  byId('amount').textContent = money(active.deposit);
  show('result');
}

function tick(restored = false) {
  const active = state.active;
  if (!active) return;
  if (Date.now() >= active.end) {
    finish(restored || document.hidden ? '미확인' : '성공');
  } else if (screen === 'home') renderHome();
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
tick(true);
setInterval(tick, 500);
document.addEventListener('visibilitychange', () => tick(true));
window.addEventListener('storage', event => {
  if (event.key === sessionKey || event.key === settingsKey) location.reload();
});
