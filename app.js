/* Weeks 周计划：左侧本周安排，右侧清单，拖拽互移，本机存储 + 可选云同步 */

// ---------- 状态 ----------
let doc = Store.loadLocal(); // {tasks: [{id,title,done,date,updatedAt}], updatedAt}
let weekStart = startOfWeek(new Date());
let syncTimer = null;
let pushTimer = null;
let lastSyncError = "";

const WEEKDAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

// ---------- 日期工具 ----------
function startOfWeek(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = (x.getDay() + 6) % 7; // 周一为一周开始
  x.setDate(x.getDate() - day);
  return x;
}
function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
function iso(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function fmtShort(d) { return `${d.getMonth() + 1}/${d.getDate()}`; }

// ---------- 数据操作 ----------
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

function touch() {
  doc.updatedAt = Date.now();
  Store.saveLocal(doc);
  schedulePush();
}

function addTask(title, date) {
  const t = title.trim();
  if (!t) return;
  doc.tasks.push({ id: uid(), title: t, done: false, date: date || null, notes: "", ddl: null, updatedAt: Date.now() });
  touch();
  render();
}

function deleteTask(id) {
  doc.tasks = doc.tasks.filter((t) => t.id !== id);
  touch();
  render();
}

function toggleTask(id) {
  const t = doc.tasks.find((t) => t.id === id);
  if (!t) return;
  t.done = !t.done;
  t.updatedAt = Date.now();
  touch();
  render();
}

function retitleTask(id, title) {
  const t = doc.tasks.find((t) => t.id === id);
  if (!t) return;
  const v = title.trim();
  if (v) { t.title = v; t.updatedAt = Date.now(); touch(); }
  render();
}

function tasksOf(container) {
  // container: "inbox" 或 "YYYY-MM-DD"；顺序即 tasks 数组顺序
  return doc.tasks.filter((t) => (container === "inbox" ? !t.date : t.date === container));
}

// 把任务移动到 container 的 index 位置（按全局数组重排实现）
function moveTask(id, container, index) {
  const task = doc.tasks.find((t) => t.id === id);
  if (!task) return;
  doc.tasks = doc.tasks.filter((t) => t.id !== id);
  task.date = container === "inbox" ? null : container;
  task.updatedAt = Date.now();

  const peers = tasksOf(container);
  if (index >= peers.length) {
    if (peers.length === 0) doc.tasks.push(task);
    else doc.tasks.splice(doc.tasks.indexOf(peers[peers.length - 1]) + 1, 0, task);
  } else {
    doc.tasks.splice(doc.tasks.indexOf(peers[index]), 0, task);
  }
  touch();
  render();
}

// ---------- 渲染 ----------
function render() {
  renderWeek();
  renderInbox();
  renderHeader();
}

function renderHeader() {
  const end = addDays(weekStart, 6);
  document.getElementById("weekRange").textContent =
    `${weekStart.getFullYear()}年 ${fmtShort(weekStart)} – ${fmtShort(end)}`;
  const btn = document.getElementById("syncBtn");
  btn.classList.toggle("synced", Store.remoteEnabled());
}

function renderWeek() {
  const panel = document.getElementById("weekPanel");
  panel.innerHTML = "";
  const todayIso = iso(new Date());

  for (let i = 0; i < 7; i++) {
    const d = addDays(weekStart, i);
    const dIso = iso(d);
    const row = document.createElement("div");
    row.className = "day-row" + (dIso === todayIso ? " today" : "");

    const head = document.createElement("div");
    head.className = "day-head";
    head.innerHTML = `<span class="day-name">${WEEKDAYS[i]}</span><span class="day-date">${fmtShort(d)}</span>`;
    const addBtn = document.createElement("button");
    addBtn.className = "day-add";
    addBtn.textContent = "+";
    addBtn.title = "添加任务";
    head.appendChild(addBtn);
    row.appendChild(head);

    const list = document.createElement("div");
    list.className = "task-list";
    list.dataset.container = dIso;
    tasksOf(dIso).forEach((t) => list.appendChild(taskEl(t)));
    row.appendChild(list);

    addBtn.addEventListener("click", () => showQuickAdd(list, dIso));
    panel.appendChild(row);
  }
}

function renderInbox() {
  const list = document.getElementById("inboxList");
  list.innerHTML = "";
  const items = tasksOf("inbox");
  items.forEach((t) => list.appendChild(taskEl(t)));
  if (items.length === 0) {
    const hint = document.createElement("div");
    hint.className = "empty-hint";
    hint.textContent = "清单是空的，先把要做的事记下来";
    list.appendChild(hint);
  }
  document.getElementById("inboxCount").textContent = items.length ? `· ${items.length}` : "";
}

const expandedTasks = new Set(); // 展开了详情的任务 id（仅本次会话）

function taskEl(t) {
  const el = document.createElement("div");
  el.className = "task" + (t.done ? " done" : "") + (expandedTasks.has(t.id) ? " open" : "");
  el.dataset.id = t.id;

  const main = document.createElement("div");
  main.className = "task-main";

  const check = document.createElement("button");
  check.className = "check";
  check.textContent = "✓";
  check.addEventListener("click", (e) => { e.stopPropagation(); toggleTask(t.id); });

  const title = document.createElement("span");
  title.className = "title";
  title.textContent = t.title;
  title.addEventListener("click", () => startEdit(el, t));

  main.append(check, title);

  if (t.ddl) {
    const badge = document.createElement("span");
    badge.className = "ddl-badge";
    const [, m, d] = t.ddl.split("-").map(Number);
    badge.textContent = `${m}/${d}止`;
    badge.title = "截止 " + t.ddl;
    if (!t.done && t.ddl < iso(new Date())) badge.classList.add("overdue");
    main.appendChild(badge);
  }

  const expand = document.createElement("button");
  expand.className = "expand" + ((t.notes || t.ddl) ? " has-detail" : "");
  expand.textContent = "▾";
  expand.title = "详情";
  expand.addEventListener("click", (e) => {
    e.stopPropagation();
    if (expandedTasks.has(t.id)) expandedTasks.delete(t.id);
    else expandedTasks.add(t.id);
    render();
  });

  const del = document.createElement("button");
  del.className = "del";
  del.textContent = "×";
  del.title = "删除";
  del.addEventListener("click", (e) => { e.stopPropagation(); deleteTask(t.id); });

  main.append(expand, del);
  el.appendChild(main);

  if (expandedTasks.has(t.id)) {
    const detail = document.createElement("div");
    detail.className = "task-detail";

    const notes = document.createElement("textarea");
    notes.placeholder = "任务详情、备注…";
    notes.rows = 3;
    notes.value = t.notes || "";
    notes.addEventListener("blur", () => {
      if ((t.notes || "") !== notes.value) {
        t.notes = notes.value;
        t.updatedAt = Date.now();
        touch();
        render();
      }
    });

    const ddlRow = document.createElement("div");
    ddlRow.className = "ddl-row";
    const lbl = document.createElement("span");
    lbl.className = "ddl-label";
    lbl.textContent = "截止日期";
    const date = document.createElement("input");
    date.type = "date";
    date.value = t.ddl || "";
    date.addEventListener("change", () => {
      t.ddl = date.value || null;
      t.updatedAt = Date.now();
      touch();
      render();
    });
    ddlRow.append(lbl, date);

    detail.append(notes, ddlRow);
    el.appendChild(detail);
  }

  el.addEventListener("pointerdown", (e) => onDragStart(e, el, t.id));
  return el;
}

function startEdit(taskNode, t) {
  if (dragState.active) return;
  const titleSpan = taskNode.querySelector(".title");
  const input = document.createElement("input");
  input.className = "title-input";
  input.value = t.title;
  titleSpan.replaceWith(input);
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
  const commit = () => retitleTask(t.id, input.value);
  input.addEventListener("blur", commit);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") input.blur();
    if (e.key === "Escape") { input.value = t.title; input.blur(); }
  });
  input.addEventListener("pointerdown", (e) => e.stopPropagation());
}

function showQuickAdd(listNode, dateIso) {
  if (listNode.querySelector(".quick-add-row")) {
    listNode.querySelector(".quick-add-row input").focus();
    return;
  }
  const row = document.createElement("div");
  row.className = "quick-add-row";
  const input = document.createElement("input");
  input.placeholder = "输入任务，回车确认";
  row.appendChild(input);
  listNode.appendChild(row);
  input.focus();
  let committed = false;
  const commit = () => {
    if (committed) return;
    committed = true;
    const v = input.value.trim();
    row.remove();
    if (v) addTask(v, dateIso);
  };
  input.addEventListener("blur", commit);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") commit();
    if (e.key === "Escape") { committed = true; row.remove(); }
  });
}

// ---------- 拖拽（Pointer Events，桌面即拖，手机长按后拖） ----------
const dragState = { active: false, id: null, ghost: null, source: null, pending: null };

function onDragStart(e, el, id) {
  if (e.button !== undefined && e.button !== 0) return;
  // 详情区（备注、日期）内的操作不触发拖拽
  if (e.target.closest("textarea, input, .task-detail")) return;
  const isTouch = e.pointerType === "touch";
  const startX = e.clientX, startY = e.clientY;

  const begin = () => {
    dragState.active = true;
    dragState.id = id;
    dragState.source = el;
    const rect = el.getBoundingClientRect();
    const ghost = el.cloneNode(true);
    ghost.classList.add("drag-ghost");
    ghost.style.width = rect.width + "px";
    ghost.style.left = rect.left + "px";
    ghost.style.top = rect.top + "px";
    document.body.appendChild(ghost);
    dragState.ghost = ghost;
    dragState.offsetX = startX - rect.left;
    dragState.offsetY = startY - rect.top;
    el.classList.add("dragging-source");
    document.body.style.overflow = "hidden";
  };

  const cleanupPending = () => {
    if (dragState.pending) { clearTimeout(dragState.pending); dragState.pending = null; }
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
  };

  const onMove = (ev) => {
    const dx = ev.clientX - startX, dy = ev.clientY - startY;
    if (!dragState.active) {
      if (isTouch) {
        // 长按前明显移动 → 视为滚动，放弃拖拽
        if (Math.hypot(dx, dy) > 10) cleanupPending();
        return;
      }
      if (Math.hypot(dx, dy) > 5) begin();
      else return;
    }
    ev.preventDefault();
    positionGhost(ev.clientX, ev.clientY);
    autoScroll(ev.clientY);
    placeAt(ev.clientX, ev.clientY);
  };

  const onUp = () => {
    cleanupPending();
    if (dragState.active) finishDrag();
  };
  const onCancel = () => {
    cleanupPending();
    if (dragState.active) abortDrag();
  };

  if (isTouch) {
    dragState.pending = setTimeout(() => { dragState.pending = null; begin(); }, 320);
  }
  window.addEventListener("pointermove", onMove, { passive: false });
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
}

function positionGhost(x, y) {
  dragState.ghost.style.left = x - dragState.offsetX + "px";
  dragState.ghost.style.top = y - dragState.offsetY + "px";
}

function autoScroll(y) {
  const margin = 70, speed = 14;
  if (y < margin) window.scrollBy(0, -speed);
  else if (y > window.innerHeight - margin) window.scrollBy(0, speed);
}

function placeAt(x, y) {
  const under = document.elementFromPoint(x, y);
  if (!under) return;
  let listNode = under.closest("[data-container]");
  if (!listNode) {
    // 拖到日期行或清单面板的任意位置也算数
    const zone = under.closest(".day-row, .inbox-panel");
    if (zone) listNode = zone.querySelector("[data-container]");
  }
  if (!listNode) return;
  const siblings = [...listNode.querySelectorAll(".task")].filter((n) => n !== dragState.source);
  let inserted = false;
  for (const sib of siblings) {
    const r = sib.getBoundingClientRect();
    if (y < r.top + r.height / 2) {
      listNode.insertBefore(dragState.source, sib);
      inserted = true;
      break;
    }
  }
  if (!inserted) listNode.appendChild(dragState.source);
}

function finishDrag() {
  const listNode = dragState.source.closest("[data-container]");
  const container = listNode ? listNode.dataset.container : null;
  let index = 0;
  if (listNode) {
    index = [...listNode.querySelectorAll(".task")].indexOf(dragState.source);
  }
  const id = dragState.id;
  abortDrag();
  if (container) moveTask(id, container, index);
}

function abortDrag() {
  if (dragState.ghost) dragState.ghost.remove();
  if (dragState.source) dragState.source.classList.remove("dragging-source");
  document.body.style.overflow = "";
  dragState.active = false;
  dragState.id = null;
  dragState.ghost = null;
  dragState.source = null;
}

// ---------- 云同步 ----------
function schedulePush() {
  if (!Store.remoteEnabled()) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(async () => {
    try {
      await Store.pushRemote(doc);
      lastSyncError = "";
    } catch (e) { lastSyncError = String(e.message || e); }
  }, 1200);
}

async function pullAndMerge() {
  if (!Store.remoteEnabled()) return;
  try {
    // 先用约 50 字节的元数据请求判断远端是否有更新，省流量
    const remoteUpdatedAt = await Store.pullRemoteMeta();
    lastSyncError = "";
    if (remoteUpdatedAt === null || remoteUpdatedAt < doc.updatedAt) {
      await Store.pushRemote(doc);
    } else if (remoteUpdatedAt > doc.updatedAt) {
      const remote = await Store.pullRemote();
      if (remote && remote.updatedAt > doc.updatedAt) {
        doc = remote;
        Store.saveLocal(doc);
        render();
      }
    }
  } catch (e) { lastSyncError = String(e.message || e); }
}

function startSyncLoop() {
  clearInterval(syncTimer);
  if (!Store.remoteEnabled()) return;
  pullAndMerge();
  // 页面在后台时跳过轮询；切回前台时由 visibilitychange 立即补一次
  syncTimer = setInterval(() => {
    if (!document.hidden) pullAndMerge();
  }, 15000);
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && Store.remoteEnabled()) pullAndMerge();
});

// ---------- 同步设置弹窗 ----------
function openSyncModal() {
  const body = document.getElementById("syncModalBody");
  if (!Store.remoteConfigured()) {
    body.innerHTML = `
      <p>云同步尚未配置。需要一个免费的 Supabase 后端来在手机和电脑之间同步数据。</p>
      <p class="hint">配置方法见项目里的 README.md，配置好 config.js 后这里会出现同步码设置。当前数据保存在本机浏览器中，不影响使用。</p>`;
  } else {
    const code = Store.getSyncCode();
    const status = !code
      ? ""
      : lastSyncError
        ? `<div class="sync-status-line err">同步异常：${lastSyncError}</div>`
        : `<div class="sync-status-line ok">云同步运行中</div>`;
    body.innerHTML = `
      ${status}
      <p>同一个「同步码」的设备共享同一份数据。在手机和电脑上填入相同的同步码即可互通。</p>
      <input class="sync-code-input" id="syncCodeInput" placeholder="输入或生成同步码" value="${code}">
      <div class="modal-actions" style="justify-content:flex-start">
        <button class="btn" id="saveSyncCode">保存</button>
        <button class="btn ghost" id="genSyncCode">随机生成</button>
      </div>
      <p class="hint">同步码相当于这份数据的钥匙，请用别人猜不到的字符串。</p>`;
    document.getElementById("genSyncCode").onclick = () => {
      document.getElementById("syncCodeInput").value =
        "wk-" + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
    };
    document.getElementById("saveSyncCode").onclick = () => {
      Store.setSyncCode(document.getElementById("syncCodeInput").value.trim());
      startSyncLoop();
      render();
      closeSyncModal();
    };
  }
  document.getElementById("syncModal").hidden = false;
}
function closeSyncModal() { document.getElementById("syncModal").hidden = true; }

// ---------- 事件绑定 ----------
document.getElementById("prevWeek").addEventListener("click", () => {
  weekStart = addDays(weekStart, -7); render();
});
document.getElementById("nextWeek").addEventListener("click", () => {
  weekStart = addDays(weekStart, 7); render();
});
document.getElementById("todayBtn").addEventListener("click", () => {
  weekStart = startOfWeek(new Date()); render();
});
document.getElementById("newTaskInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { addTask(e.target.value, null); e.target.value = ""; }
});
document.getElementById("syncBtn").addEventListener("click", openSyncModal);
document.getElementById("syncCloseBtn").addEventListener("click", closeSyncModal);
document.getElementById("syncModal").addEventListener("click", (e) => {
  if (e.target.id === "syncModal") closeSyncModal();
});
document.getElementById("inboxHead").addEventListener("click", (e) => {
  if (window.innerWidth <= 760) {
    document.getElementById("inboxPanel").classList.toggle("collapsed");
  }
});

// ---------- 启动 ----------
render();
startSyncLoop();
