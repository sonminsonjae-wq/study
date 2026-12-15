const cloudEnabled = Boolean(supabaseConfig.url && supabaseConfig.publishableKey);
let database;
let syncing;

async function connectDatabase() {
  if (!database) {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm');
    database = createClient(supabaseConfig.url, supabaseConfig.publishableKey);
  }
  const { data, error } = await database.auth.getSession();
  if (error) throw error;
  if (!data.session) {
    const login = await database.auth.signInAnonymously();
    if (login.error) throw login.error;
  }
  return database.from('focus_sessions');
}

async function updateHistory() {
  const message = document.getElementById('syncStatus');
  message.hidden = false;
  message.textContent = '기록 동기화 중…';
  try {
    const table = await connectDatabase();
    const pending = state.history.filter(row => row.pending);
    if (pending.length) {
      const rows = pending.map(({ id, date, minutes, deposit, rate, loss, status }) =>
        ({ id, date, minutes, deposit, rate, loss, status }));
      const { error } = await table.upsert(rows, { ignoreDuplicates: true });
      if (error) throw error;
      const sent = new Set(rows.map(row => row.id));
      const history = state.history.map(row => sent.has(row.id) ? { ...row, pending: false } : row);
      if (!save({ ...state, history })) throw new Error('Local save failed');
    }
    const { data, error } = await table.select('id,date,minutes,status').order('created_at', { ascending: false });
    if (error) throw error;
    const ids = new Set(data.map(row => row.id));
    const local = state.history.filter(row => !ids.has(row.id));
    renderRows(document.getElementById('history'), [...local, ...data].sort((a,b) => b.date.localeCompare(a.date)));
    message.textContent = 'Supabase 동기화 완료';
    return true;
  } catch (error) {
    console.error('Supabase sync failed', error.message);
    const reasons = {
      anonymous_provider_disabled: 'Supabase에서 익명 로그인을 켜 주세요.',
      PGRST205: 'Supabase에 focus_sessions 테이블을 만들어 주세요.',
      '42501': 'focus_sessions 테이블의 접근 권한을 확인해 주세요.'
    };
    const reason = reasons[error.code] || '프로젝트 주소와 공개 키, 네트워크 연결을 확인해 주세요.';
    message.textContent = '기기에만 저장됨 · ' + reason;
    return false;
  }
}

function syncHistory() {
  if (!cloudEnabled || syncing) return;
  syncing = updateHistory().then(success => {
    syncing = null;
    if (success && state.history.some(row => row.pending)) syncHistory();
  });
}
