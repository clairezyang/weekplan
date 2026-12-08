// 存储层：本机 localStorage 永远可用；配置了 Supabase 后叠加云同步。
// 同步策略：整份数据 last-write-wins（按 updatedAt），单人多设备场景足够。

const LOCAL_KEY = "weekplan.doc.v1";
const SYNC_CODE_KEY = "weekplan.syncCode";

const Store = {
  loadLocal() {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* 数据损坏则重置 */ }
    return { tasks: [], updatedAt: 0 };
  },

  saveLocal(doc) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(doc));
  },

  getSyncCode() { return localStorage.getItem(SYNC_CODE_KEY) || ""; },
  setSyncCode(code) {
    if (code) localStorage.setItem(SYNC_CODE_KEY, code);
    else localStorage.removeItem(SYNC_CODE_KEY);
  },

  remoteEnabled() {
    const c = window.SYNC_CONFIG || {};
    return Boolean(c.supabaseUrl && c.supabaseAnonKey && this.getSyncCode());
  },

  remoteConfigured() {
    const c = window.SYNC_CONFIG || {};
    return Boolean(c.supabaseUrl && c.supabaseAnonKey);
  },

  _endpoint(code) {
    const c = window.SYNC_CONFIG;
    return `${c.supabaseUrl}/rest/v1/weekplan_docs?code=eq.${encodeURIComponent(code)}`;
  },

  _headers() {
    const c = window.SYNC_CONFIG;
    return {
      apikey: c.supabaseAnonKey,
      Authorization: `Bearer ${c.supabaseAnonKey}`,
      "Content-Type": "application/json",
    };
  },

  // 只取远端文档的 updatedAt（约 50 字节），避免每次轮询都拉全量数据
  async pullRemoteMeta() {
    const code = this.getSyncCode();
    const c = window.SYNC_CONFIG;
    const res = await fetch(
      `${c.supabaseUrl}/rest/v1/weekplan_docs?code=eq.${encodeURIComponent(code)}&select=data->updatedAt`,
      { headers: this._headers() }
    );
    if (!res.ok) throw new Error(`meta ${res.status}`);
    const rows = await res.json();
    return rows.length ? (rows[0].updatedAt || 0) : null; // null = 远端还没有这份文档
  },

  async pullRemote() {
    const code = this.getSyncCode();
    const res = await fetch(this._endpoint(code), { headers: this._headers() });
    if (!res.ok) throw new Error(`pull ${res.status}`);
    const rows = await res.json();
    return rows.length ? rows[0].data : null; // data = {tasks, updatedAt}
  },

  async pushRemote(doc) {
    const code = this.getSyncCode();
    const c = window.SYNC_CONFIG;
    const res = await fetch(`${c.supabaseUrl}/rest/v1/weekplan_docs`, {
      method: "POST",
      headers: { ...this._headers(), Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({ code, data: doc }),
    });
    if (!res.ok) throw new Error(`push ${res.status}`);
  },
};
