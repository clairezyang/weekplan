# Weeks · 周计划

仿 GoalDay「Weeks」的周计划工具：左侧是本周安排（周一到周日），右侧是清单；没定时间的任务先放清单，想安排时拖进某一天。纯静态网页，手机、电脑浏览器都能用。

## 本地使用

用任意静态服务器打开 `index.html` 即可，例如：

```bash
python3 -m http.server 8632
```

然后访问 http://localhost:8632 。数据保存在浏览器 localStorage 里。

## 开启手机↔电脑云同步（约 5 分钟）

同步依赖一个免费的 Supabase 后端，需要你自己注册（我不能替你创建账号）：

1. 打开 https://supabase.com 注册并新建一个项目（Free 计划即可）。
2. 在项目的 **SQL Editor** 里执行：

```sql
create table weekplan_docs (
  code text primary key,
  data jsonb not null,
  updated_at timestamptz default now()
);
-- 简单起见关闭 RLS，靠随机同步码做隔离（个人使用足够）
alter table weekplan_docs disable row level security;
```

3. 在 **Project Settings → API** 里找到 `Project URL` 和 `anon public` key，填进本项目的 `config.js`：

```js
window.SYNC_CONFIG = {
  supabaseUrl: "https://xxxx.supabase.co",
  supabaseAnonKey: "eyJ...",
};
```

4. 打开应用，点右上角 ⟳，生成一个同步码并保存；在另一台设备上填同一个同步码即可互通（约 10 秒一次自动拉取）。

## 部署到公网（手机能访问的前提）

任选其一：

- **GitHub Pages**：把本目录推到 GitHub 仓库，开启 Pages。
- **Vercel / Netlify / Cloudflare Pages**：拖拽上传本目录即可。

部署后手机浏览器打开网址，可「添加到主屏幕」当 App 用。

## 文件说明

- `index.html` / `styles.css` — 页面与样式（GoalDay 风格奶油纸感）
- `app.js` — 全部交互逻辑（渲染、拖拽、周导航、同步循环）
- `storage.js` — 存储层（localStorage + Supabase REST）
- `config.js` — 云同步配置（默认为空 = 仅本机模式）
