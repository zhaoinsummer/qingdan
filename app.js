/* =========================================================
   轻单 · LIGHT TASKS
   Local-first, zero dependencies.
   ========================================================= */

(function () {
  "use strict";

  const STORAGE_KEY = "qingdan.local.v1";
  const DAY_MS = 24 * 60 * 60 * 1000;
  const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
  const FILTER_LABELS = { all: "全部任务", active: "进行中", done: "已完成" };
  const DEMO_PARAM = new URLSearchParams(window.location.search).has("demo");

  const el = {
    body: document.body,
    dateLabel: document.getElementById("date-label"),
    quickAdd: document.getElementById("quick-add"),
    quickInput: document.getElementById("quick-input"),
    searchBox: document.getElementById("search-box"),
    searchInput: document.getElementById("search-input"),
    searchClear: document.getElementById("search-clear"),
    taskList: document.getElementById("task-list"),
    listTitle: document.getElementById("list-title"),
    listCount: document.getElementById("list-count"),
    listSummary: document.getElementById("list-summary"),
    navCounts: {
      all: document.getElementById("nav-all-count"),
      active: document.getElementById("nav-active-count"),
      done: document.getElementById("nav-done-count")
    },
    navItems: Array.from(document.querySelectorAll(".nav-item")),
    todayCount: document.getElementById("today-count"),
    overallFill: document.getElementById("overall-fill"),
    overallPct: document.getElementById("overall-pct"),
    overallFraction: document.getElementById("overall-fraction"),
    timeline: document.getElementById("timeline"),
    railSub: document.getElementById("rail-sub"),
    railToggle: document.getElementById("rail-toggle"),
    railClose: document.getElementById("rail-close"),
    sidebarClose: document.getElementById("sidebar-close"),
    mobileMenu: document.getElementById("mobile-menu"),
    scrim: document.getElementById("scrim"),
    toast: document.getElementById("toast"),
    toastMessage: document.getElementById("toast-message"),
    toastAction: document.getElementById("toast-action"),
    confirmDialog: document.getElementById("confirm-dialog"),
    confirmKicker: document.getElementById("confirm-kicker"),
    confirmTitle: document.getElementById("confirm-title"),
    confirmMessage: document.getElementById("confirm-message"),
    confirmOk: document.getElementById("confirm-ok"),
    dataDialog: document.getElementById("data-dialog"),
    dataStats: document.getElementById("data-stats"),
    openData: document.getElementById("open-data"),
    closeData: document.getElementById("close-data"),
    doneData: document.getElementById("done-data"),
    exportData: document.getElementById("export-data"),
    importData: document.getElementById("import-data"),
    clearData: document.getElementById("clear-data"),
    importInput: document.getElementById("import-input")
  };

  const state = {
    data: { version: 1, tasks: [] },
    filter: "all",
    query: "",
    collapsed: new Set(),
    addingTo: null,
    editingTaskId: null,
    editingItem: null,
    freshTaskId: null,
    freshItemId: null,
    storageAvailable: true,
    dayKey: "",
    toastTimer: null,
    toastAction: null,
    menuTrigger: null
  };

  /* -------------------------------------------------------
     Small utilities
     ------------------------------------------------------- */

  function uid(prefix) {
    const random = Math.random().toString(36).slice(2, 9);
    return `${prefix}_${Date.now().toString(36)}_${random}`;
  }

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function clampText(value, max) {
    return String(value == null ? "" : value).trim().slice(0, max);
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[character];
    });
  }

  function truncate(value, length) {
    const text = String(value || "");
    return text.length > length ? text.slice(0, length) + "…" : text;
  }

  function isToday(timestamp) {
    return localDayKey(timestamp) === localDayKey(Date.now());
  }

  function isYesterday(timestamp) {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return localDayKey(timestamp) === localDayKey(yesterday.getTime());
  }

  function localDayKey(timestamp) {
    const date = new Date(timestamp);
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  function formatTime(timestamp) {
    const date = new Date(timestamp);
    return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }

  function formatDateLine() {
    const date = new Date();
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 · 周${WEEKDAYS[date.getDay()]}`;
  }

  function formatItemTime(timestamp) {
    if (!timestamp) return "";
    if (isToday(timestamp)) return formatTime(timestamp);
    if (isYesterday(timestamp)) return "昨天";
    const date = new Date(timestamp);
    return `${date.getMonth() + 1}/${date.getDate()}`;
  }

  function formatFullStamp(timestamp) {
    const date = new Date(timestamp);
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${formatTime(timestamp)}`;
  }

  function formatRecentCompletion(timestamp) {
    if (!timestamp) return "";
    if (isToday(timestamp)) return `最近完成 ${formatTime(timestamp)}`;
    if (isYesterday(timestamp)) return `昨天 ${formatTime(timestamp)} 完成`;
    const date = new Date(timestamp);
    return `${date.getMonth() + 1}/${date.getDate()} 完成`;
  }

  function formatDayPrimary(timestamp) {
    if (isToday(timestamp)) return "今天";
    if (isYesterday(timestamp)) return "昨天";
    const date = new Date(timestamp);
    if (date.getFullYear() !== new Date().getFullYear()) {
      return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
    }
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }

  function formatDaySecondary(timestamp) {
    const date = new Date(timestamp);
    const weekday = `周${WEEKDAYS[date.getDay()]}`;
    if (isToday(timestamp) || isYesterday(timestamp)) {
      return `${date.getMonth() + 1}月${date.getDate()}日 · ${weekday}`;
    }
    return weekday;
  }

  function highlight(text, query) {
    const needle = query.trim();
    if (!needle) return escapeHtml(text);
    const index = String(text).toLocaleLowerCase().indexOf(needle.toLocaleLowerCase());
    if (index < 0) return escapeHtml(text);
    return (
      escapeHtml(String(text).slice(0, index)) +
      "<mark>" +
      escapeHtml(String(text).slice(index, index + needle.length)) +
      "</mark>" +
      escapeHtml(String(text).slice(index + needle.length))
    );
  }

  function focusAfter(selector, selectAll) {
    window.setTimeout(function () {
      const target = document.querySelector(selector);
      if (!target) return;
      target.focus({ preventScroll: false });
      if (selectAll && typeof target.select === "function") target.select();
    }, 35);
  }

  /* -------------------------------------------------------
     Data
     ------------------------------------------------------- */

  function emptyData() {
    return { version: 1, tasks: [] };
  }

  function normalizeTimestamp(value, fallback) {
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) {
      return Math.min(number, Date.now());
    }
    return fallback;
  }

  function normalizeData(input) {
    let rawTasks;
    if (Array.isArray(input)) {
      rawTasks = input;
    } else if (input && typeof input === "object" && Array.isArray(input.tasks)) {
      rawTasks = input.tasks;
    } else {
      throw new Error("invalid data shape");
    }

    const taskIds = new Set();
    const itemIds = new Set();
    const tasks = [];

    rawTasks.slice(0, 2000).forEach(function (rawTask) {
      if (!rawTask || typeof rawTask !== "object") return;
      const title = clampText(rawTask.title, 120);
      if (!title) return;

      let taskId = uid("t");
      while (taskIds.has(taskId)) taskId = uid("t");
      taskIds.add(taskId);

      const rawItems = Array.isArray(rawTask.items) ? rawTask.items.slice(0, 500) : [];
      const items = [];
      rawItems.forEach(function (rawItem) {
        if (!rawItem || typeof rawItem !== "object") return;
        const itemTitle = clampText(rawItem.title, 140);
        if (!itemTitle) return;

        let itemId = uid("i");
        while (itemIds.has(itemId)) itemId = uid("i");
        itemIds.add(itemId);

        const done = Boolean(rawItem.done);
        const completedAt = done
          ? normalizeTimestamp(rawItem.completedAt, Date.now())
          : null;

        items.push({
          id: itemId,
          title: itemTitle,
          createdAt: normalizeTimestamp(rawItem.createdAt, Date.now()),
          done: done,
          completedAt: completedAt
        });
      });

      tasks.push({
        id: taskId,
        title: title,
        createdAt: normalizeTimestamp(rawTask.createdAt, Date.now()),
        items: items
      });
    });

    if (rawTasks.length > 0 && tasks.length === 0) {
      throw new Error("no valid tasks");
    }

    return { version: 1, tasks: tasks };
  }

  function loadData() {
    let raw = null;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      return { data: emptyData(), storageAvailable: false, notice: "浏览器禁止了本地存储，本次修改不会被保存。" };
    }

    if (raw === null) {
      if (DEMO_PARAM) {
        const demo = makeDemoData();
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(demo));
          removeDemoParam();
        } catch (error) {
          return { data: demo, storageAvailable: false, notice: "示例已载入，但浏览器禁止了本地存储。" };
        }
        return { data: demo, storageAvailable: true, notice: "已载入一份示例清单，可以直接修改或清空。", demo: true };
      }
      return { data: emptyData(), storageAvailable: true };
    }

    try {
      return { data: normalizeData(JSON.parse(raw)), storageAvailable: true };
    } catch (error) {
      try {
        window.localStorage.setItem(STORAGE_KEY + ".corrupt", raw);
        window.localStorage.removeItem(STORAGE_KEY);
      } catch (ignored) {
        /* noop */
      }
      return {
        data: emptyData(),
        storageAvailable: true,
        notice: "本地数据读取失败，已为你打开空白清单。原数据已尝试保留。"
      };
    }
  }

  function removeDemoParam() {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("demo");
      window.history.replaceState({}, "", url.pathname + (url.search ? url.search : "") + url.hash);
    } catch (error) {
      /* file:// can reject history updates in some browsers. */
    }
  }

  function persist() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
      state.storageAvailable = true;
      return true;
    } catch (error) {
      state.storageAvailable = false;
      showToast("无法保存到浏览器，请先导出备份。", null, null, 8000);
      return false;
    }
  }

  function makeDemoData() {
    const now = Date.now();
    const minutesAgo = function (minutes) {
      return now - minutes * 60 * 1000;
    };

    return {
      version: 1,
      tasks: [
        {
          id: uid("t"),
          title: "发布个人网站 1.0",
          createdAt: now - 2 * DAY_MS,
          items: [
            { id: uid("i"), title: "整理项目结构与文案", createdAt: now - 2 * DAY_MS, done: true, completedAt: minutesAgo(188) },
            { id: uid("i"), title: "适配移动端布局", createdAt: now - 2 * DAY_MS, done: true, completedAt: minutesAgo(96) },
            { id: uid("i"), title: "替换首页封面图", createdAt: now - 2 * DAY_MS, done: true, completedAt: minutesAgo(29) },
            { id: uid("i"), title: "完成上线检查清单", createdAt: now - 2 * DAY_MS, done: false, completedAt: null }
          ]
        },
        {
          id: uid("t"),
          title: "准备周五读书会分享",
          createdAt: now - 10 * 60 * 60 * 1000,
          items: [
            { id: uid("i"), title: "选定分享章节", createdAt: now - 10 * 60 * 60 * 1000, done: true, completedAt: minutesAgo(246) },
            { id: uid("i"), title: "整理三个讨论问题", createdAt: now - 10 * 60 * 60 * 1000, done: false, completedAt: null },
            { id: uid("i"), title: "制作八页幻灯片", createdAt: now - 10 * 60 * 60 * 1000, done: false, completedAt: null }
          ]
        },
        {
          id: uid("t"),
          title: "生活杂事",
          createdAt: now - 4 * DAY_MS,
          items: [
            { id: uid("i"), title: "预约周末体检", createdAt: now - 4 * DAY_MS, done: false, completedAt: null },
            { id: uid("i"), title: "给绿植换盆", createdAt: now - 4 * DAY_MS, done: false, completedAt: null },
            { id: uid("i"), title: "取回干洗衣物", createdAt: now - 4 * DAY_MS, done: true, completedAt: now - 26 * 60 * 60 * 1000 }
          ]
        }
      ]
    };
  }

  function findTask(taskId) {
    return state.data.tasks.find(function (task) {
      return task.id === taskId;
    }) || null;
  }

  function findItem(task, itemId) {
    return task.items.find(function (item) {
      return item.id === itemId;
    }) || null;
  }

  function doneCount(task) {
    return task.items.reduce(function (count, item) {
      return count + (item.done ? 1 : 0);
    }, 0);
  }

  function isTaskComplete(task) {
    return task.items.length > 0 && task.items.every(function (item) {
      return item.done;
    });
  }

  function taskPercent(task) {
    if (!task.items.length) return 0;
    return Math.round((doneCount(task) / task.items.length) * 100);
  }

  function lastCompletion(task) {
    let latest = null;
    task.items.forEach(function (item) {
      if (item.done && item.completedAt) {
        if (!latest || item.completedAt > latest) latest = item.completedAt;
      }
    });
    return latest;
  }

  function matchesQuery(task, query) {
    if (!query) return true;
    const needle = query.toLocaleLowerCase();
    if (task.title.toLocaleLowerCase().includes(needle)) return true;
    return task.items.some(function (item) {
      return item.title.toLocaleLowerCase().includes(needle);
    });
  }

  function visibleTasks() {
    const query = state.query.trim();
    return state.data.tasks.filter(function (task) {
      if (state.filter === "active" && isTaskComplete(task)) return false;
      if (state.filter === "done" && !isTaskComplete(task)) return false;
      return matchesQuery(task, query);
    });
  }

  function taskIsVisible(task) {
    if (state.filter === "active" && isTaskComplete(task)) return false;
    if (state.filter === "done" && !isTaskComplete(task)) return false;
    return matchesQuery(task, state.query.trim());
  }

  function aggregate(tasks) {
    return tasks.reduce(function (summary, task) {
      summary.items += task.items.length;
      summary.done += doneCount(task);
      return summary;
    }, { items: 0, done: 0 });
  }

  /* -------------------------------------------------------
     Render: sidebar and headings
     ------------------------------------------------------- */

  function renderNav() {
    const counts = { all: 0, active: 0, done: 0 };
    state.data.tasks.forEach(function (task) {
      counts.all += 1;
      if (isTaskComplete(task)) counts.done += 1;
      else counts.active += 1;
    });

    Object.keys(counts).forEach(function (key) {
      el.navCounts[key].textContent = counts[key];
    });

    el.navItems.forEach(function (button) {
      const active = button.dataset.filter === state.filter;
      button.classList.toggle("is-active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
  }

  function renderSidebarStats() {
    const summary = aggregate(state.data.tasks);
    const todayEvents = [];
    state.data.tasks.forEach(function (task) {
      task.items.forEach(function (item) {
        if (item.done && item.completedAt && isToday(item.completedAt)) todayEvents.push(item);
      });
    });

    el.todayCount.textContent = todayEvents.length;

    const percent = summary.items ? Math.round((summary.done / summary.items) * 100) : 0;
    el.overallFill.style.width = percent + "%";
    el.overallPct.textContent = percent + "%";
    el.overallFraction.textContent = `${summary.done} / ${summary.items}`;
  }

  function updateListHead() {
    const tasks = visibleTasks();
    const summary = aggregate(tasks);
    const hasQuery = Boolean(state.query.trim());

    el.listTitle.textContent = hasQuery ? "搜索结果" : FILTER_LABELS[state.filter];
    el.listCount.textContent = tasks.length;

    if (!tasks.length) {
      el.listSummary.textContent = hasQuery ? "没有匹配的事项" : "暂无事项";
      return;
    }

    el.listSummary.textContent = `${summary.items} 项事项 · 已完成 ${summary.done} 项`;
  }

  function updateDateLine() {
    el.dateLabel.textContent = formatDateLine();
  }

  function syncSearchUI() {
    el.searchClear.hidden = !state.query;
    if (el.searchInput.value !== state.query) el.searchInput.value = state.query;
  }

  /* -------------------------------------------------------
     Render: task cards
     ------------------------------------------------------- */

  function taskMenuMarkup(task) {
    return (
      '<div class="menu task-menu" data-menu="task" role="group" aria-label="任务操作" hidden>' +
        '<button type="button" data-action="rename-task" data-task-id="' + escapeHtml(task.id) + '">' +
          '<svg aria-hidden="true"><use href="#i-pencil"></use></svg>重命名' +
        '</button>' +
        '<button type="button" data-action="start-add-item" data-task-id="' + escapeHtml(task.id) + '">' +
          '<svg aria-hidden="true"><use href="#i-plus"></use></svg>添加事项' +
        '</button>' +
        '<div class="menu-sep"></div>' +
        '<button class="danger" type="button" data-action="delete-task" data-task-id="' + escapeHtml(task.id) + '">' +
          '<svg aria-hidden="true"><use href="#i-trash"></use></svg>删除任务' +
        '</button>' +
      '</div>'
    );
  }

  function itemMenuMarkup(task, item) {
    return (
      '<div class="menu item-menu" data-menu="item" role="group" aria-label="事项操作" hidden>' +
        '<button type="button" data-action="rename-item" data-task-id="' + escapeHtml(task.id) + '" data-item-id="' + escapeHtml(item.id) + '">' +
          '<svg aria-hidden="true"><use href="#i-pencil"></use></svg>重命名' +
        '</button>' +
        '<div class="menu-sep"></div>' +
        '<button class="danger" type="button" data-action="delete-item" data-task-id="' + escapeHtml(task.id) + '" data-item-id="' + escapeHtml(item.id) + '">' +
          '<svg aria-hidden="true"><use href="#i-trash"></use></svg>删除事项' +
        '</button>' +
      '</div>'
    );
  }

  function itemMarkup(task, item) {
    const query = state.query.trim();
    const checkboxId = "cb_" + item.id;
    const isEditing = state.editingItem &&
      state.editingItem.taskId === task.id &&
      state.editingItem.itemId === item.id;

    const titleMarkup = isEditing
      ? '<input class="item-title-input" type="text" maxlength="140" data-edit-item="' + escapeHtml(item.id) + '" data-task-id="' + escapeHtml(task.id) + '" value="' + escapeHtml(item.title) + '" aria-label="编辑事项名称">'
      : '<label class="item-title" for="' + escapeHtml(checkboxId) + '">' + highlight(item.title, query) + '</label>';

    const timeText = item.done && item.completedAt ? formatItemTime(item.completedAt) : "";
    const timeTitle = item.done && item.completedAt ? formatFullStamp(item.completedAt) : "";
    const timeDatetime = item.done && item.completedAt ? new Date(item.completedAt).toISOString() : "";

    return (
      '<div class="item' + (item.done ? " is-done" : "") + (state.freshItemId === item.id ? " is-new" : "") + '" data-task-id="' + escapeHtml(task.id) + '" data-item-id="' + escapeHtml(item.id) + '">' +
        '<input class="item-checkbox" id="' + escapeHtml(checkboxId) + '" type="checkbox" data-task-id="' + escapeHtml(task.id) + '" data-item-id="' + escapeHtml(item.id) + '"' + (item.done ? " checked" : "") + ' aria-label="' + (item.done ? "取消完成：" : "标记完成：") + escapeHtml(item.title) + '">' +
        '<label class="checkbox" for="' + escapeHtml(checkboxId) + '" aria-hidden="true">' +
          '<svg><use href="#i-check"></use></svg>' +
        '</label>' +
        titleMarkup +
        '<button class="item-menu-btn" type="button" data-action="item-menu" aria-label="事项操作" aria-expanded="false">' +
          '<svg aria-hidden="true"><use href="#i-more"></use></svg>' +
        '</button>' +
        '<time class="item-time" data-role="item-time"' + (timeDatetime ? ' datetime="' + escapeHtml(timeDatetime) + '"' : "") + (timeTitle ? ' title="' + escapeHtml(timeTitle) + '"' : "") + '>' + escapeHtml(timeText) + '</time>' +
        itemMenuMarkup(task, item) +
      '</div>'
    );
  }

  function taskCardMarkup(task) {
    const total = task.items.length;
    const done = doneCount(task);
    const percent = taskPercent(task);
    const complete = isTaskComplete(task);
    const collapsed = state.collapsed.has(task.id);
    const isEditing = state.editingTaskId === task.id;
    const isAdding = state.addingTo === task.id;
    const latest = lastCompletion(task);
    const query = state.query.trim();

    const titleMarkup = isEditing
      ? '<input class="title-input" type="text" maxlength="120" data-edit-task="' + escapeHtml(task.id) + '" value="' + escapeHtml(task.title) + '" aria-label="编辑任务名称">'
      : '<h2 class="task-title">' + highlight(task.title, query) + '</h2>';

    const itemsMarkup = task.items.length
      ? task.items.map(function (item) { return itemMarkup(task, item); }).join("")
      : '<p class="items-empty">还没有具体事项，把它拆成可以勾选的小步骤。</p>';

    const composerMarkup = isAdding
      ? '<form class="add-item-form" data-task-id="' + escapeHtml(task.id) + '" autocomplete="off">' +
          '<span class="plus-slot" aria-hidden="true"><svg><use href="#i-plus"></use></svg></span>' +
          '<input type="text" maxlength="140" placeholder="添加一个具体事项…" aria-label="新事项名称">' +
          '<span class="composer-hint">Enter 添加 · Esc 收起</span>' +
        '</form>'
      : '<button class="add-item-btn" type="button" data-action="start-add-item" data-task-id="' + escapeHtml(task.id) + '">' +
          '<span class="plus-slot" aria-hidden="true"><svg><use href="#i-plus"></use></svg></span>' +
          '<span>添加事项</span>' +
        '</button>';

    const metaLeft = total ? `${done} / ${total} 项已完成` : "还没有事项";
    const metaRight = latest ? formatRecentCompletion(latest) : "";

    return (
      '<article class="task-card' + (complete ? " is-complete" : "") + (collapsed ? " is-collapsed" : "") + (state.freshTaskId === task.id ? " is-new" : "") + '" data-task-id="' + escapeHtml(task.id) + '">' +
        '<header class="task-head">' +
          '<button class="collapse-btn" type="button" data-action="toggle-collapse" aria-expanded="' + (!collapsed) + '" aria-label="' + (collapsed ? "展开任务" : "收起任务") + '">' +
            '<svg aria-hidden="true"><use href="#i-chevron"></use></svg>' +
          '</button>' +
          '<div class="task-title-wrap">' +
            titleMarkup +
            '<span class="task-badge" data-role="done-badge"' + (complete ? "" : " hidden") + '>' +
              '<svg aria-hidden="true"><use href="#i-check"></use></svg>已完成' +
            '</span>' +
          '</div>' +
          '<div class="task-side">' +
            '<span class="task-percent" data-role="percent">' + percent + '%</span>' +
            '<button class="icon-btn more-btn" type="button" data-action="task-menu" aria-label="任务操作" aria-expanded="false">' +
              '<svg aria-hidden="true"><use href="#i-more"></use></svg>' +
            '</button>' +
          '</div>' +
        '</header>' +
        '<div class="progress-line" role="progressbar" data-role="progress" aria-label="' + escapeHtml(task.title) + '的进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + percent + '">' +
          '<span class="progress-fill" data-role="progress-fill" style="width:' + percent + '%"></span>' +
        '</div>' +
        '<div class="task-meta">' +
          '<span data-role="meta-left">' + escapeHtml(metaLeft) + '</span>' +
          '<span class="task-meta-right" data-role="meta-right">' + escapeHtml(metaRight) + '</span>' +
        '</div>' +
        '<div class="task-body" data-role="task-body"' + (collapsed ? " hidden" : "") + '>' +
          '<div class="items">' + itemsMarkup + '</div>' +
          '<div class="task-foot">' + composerMarkup + '</div>' +
        '</div>' +
        taskMenuMarkup(task) +
      '</article>'
    );
  }

  function emptyArtMarkup() {
    return (
      '<div class="empty-art" aria-hidden="true">' +
        '<svg viewBox="0 0 74 74" fill="none" xmlns="http://www.w3.org/2000/svg">' +
          '<rect x="18" y="12" width="40" height="50" rx="9" fill="#fffefa" stroke="#d8d4c7" stroke-width="1.2" transform="rotate(-3 38 37)"/>' +
          '<path d="M27 25h21M27 32h13" stroke="#cbc7bb" stroke-width="1.4" stroke-linecap="round"/>' +
          '<rect x="26" y="41" width="9" height="9" rx="2.6" fill="#e9eee1" stroke="#a8b598" stroke-width="1.2"/>' +
          '<path d="m28.2 45.5 1.8 1.8 3.1-3.6" stroke="#697b58" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>' +
          '<path d="M40 45.5h9" stroke="#cbc7bb" stroke-width="1.4" stroke-linecap="round"/>' +
          '<circle cx="57" cy="19" r="8" fill="#e9eee1"/>' +
          '<path d="m53.8 19 2.1 2.1 4.3-4.5" stroke="#697b58" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '</svg>' +
      '</div>'
    );
  }

  function emptyStateMarkup() {
    const hasTasks = state.data.tasks.length > 0;
    const hasQuery = Boolean(state.query.trim());

    if (!hasTasks) {
      return (
        '<div class="empty-state">' +
          emptyArtMarkup() +
          '<p class="empty-kicker">START SMALL</p>' +
          '<h2>清单还空着</h2>' +
          '<p>从上方添加第一个任务，再把它拆成可以勾选的小事项。完成的每一步，都会记录下时间。</p>' +
          '<button class="btn-ghost" type="button" data-action="load-demo">' +
            '<svg aria-hidden="true"><use href="#i-arrow"></use></svg>载入一份示例清单' +
          '</button>' +
        '</div>'
      );
    }

    if (hasQuery) {
      return (
        '<div class="empty-state">' +
          emptyArtMarkup() +
          '<p class="empty-kicker">NO MATCH</p>' +
          '<h2>没有找到相关任务</h2>' +
          '<p>试试更短的关键词，或者清除搜索，回到全部清单。</p>' +
          '<button class="btn-ghost" type="button" data-action="clear-search">' +
            '<svg aria-hidden="true"><use href="#i-x"></use></svg>清除搜索' +
          '</button>' +
        '</div>'
      );
    }

    return (
      '<div class="empty-state">' +
        emptyArtMarkup() +
        '<p class="empty-kicker">ALL CLEAR</p>' +
        '<h2>' + (state.filter === "done" ? "还没有完成的任务" : "没有进行中的任务") + '</h2>' +
        '<p>' + (state.filter === "done" ? "勾选事项后，任务会出现在这里。" : "当前清单都已收尾，可以开始一件新的事了。") + '</p>' +
        '<button class="btn-ghost" type="button" data-action="show-all">' +
          '<svg aria-hidden="true"><use href="#i-arrow"></use></svg>查看全部任务' +
        '</button>' +
      '</div>'
    );
  }

  function renderTaskList() {
    const tasks = visibleTasks();

    if (!tasks.length) {
      el.taskList.innerHTML = emptyStateMarkup();
      return;
    }

    el.taskList.innerHTML = tasks.map(taskCardMarkup).join("");

    if (state.freshTaskId) {
      const freshId = state.freshTaskId;
      window.setTimeout(function () {
        if (state.freshTaskId === freshId) state.freshTaskId = null;
      }, 520);
    }
    if (state.freshItemId) {
      const freshId = state.freshItemId;
      window.setTimeout(function () {
        if (state.freshItemId === freshId) state.freshItemId = null;
      }, 520);
    }
  }

  function renderListArea() {
    updateListHead();
    renderTaskList();
  }

  /* -------------------------------------------------------
     Render: timeline
     ------------------------------------------------------- */

  function collectTimelineEvents() {
    const events = [];

    state.data.tasks.forEach(function (task) {
      const completed = task.items.filter(function (item) {
        return item.done && item.completedAt;
      });
      if (!completed.length) return;

      let finalItemId = null;
      if (isTaskComplete(task)) {
        let latest = -Infinity;
        completed.forEach(function (item) {
          if (item.completedAt >= latest) {
            latest = item.completedAt;
            finalItemId = item.id;
          }
        });
      }

      completed.forEach(function (item) {
        events.push({
          taskId: task.id,
          taskTitle: task.title,
          itemId: item.id,
          itemTitle: item.title,
          completedAt: item.completedAt,
          isFinal: item.id === finalItemId
        });
      });
    });

    events.sort(function (left, right) {
      if (right.completedAt !== left.completedAt) return right.completedAt - left.completedAt;
      return left.itemTitle.localeCompare(right.itemTitle, "zh-CN");
    });

    return events;
  }

  function renderTimeline() {
    const allEvents = collectTimelineEvents();
    const todayCount = allEvents.filter(function (event) {
      return isToday(event.completedAt);
    }).length;

    if (!allEvents.length) {
      el.railSub.textContent = "还没有记录";
    } else if (todayCount) {
      el.railSub.textContent = `今天完成 ${todayCount} 项`;
    } else {
      el.railSub.textContent = "今天还没有勾选";
    }

    if (!allEvents.length) {
      el.timeline.innerHTML =
        '<div class="timeline-empty">' +
          '<span class="timeline-empty-mark"><svg aria-hidden="true"><use href="#i-check"></use></svg></span>' +
          '<strong>每一次完成，都值得留下</strong>' +
          '<span>勾选一个事项后，完成的时间会在这里安静地排好。</span>' +
        '</div>';
      return;
    }

    const events = allEvents.slice(0, 80);
    let html = "";
    let currentDay = null;
    let listOpen = false;

    events.forEach(function (event) {
      const dayKey = localDayKey(event.completedAt);
      if (dayKey !== currentDay) {
        if (listOpen) html += "</ol></section>";
        currentDay = dayKey;
        listOpen = true;
        html +=
          '<section class="timeline-group">' +
            '<h3 class="timeline-day">' +
              '<strong>' + escapeHtml(formatDayPrimary(event.completedAt)) + '</strong>' +
              '<span>' + escapeHtml(formatDaySecondary(event.completedAt)) + '</span>' +
            '</h3>' +
            '<ol class="timeline-list">';
      }

      html +=
        '<li class="timeline-event">' +
          '<time datetime="' + escapeHtml(new Date(event.completedAt).toISOString()) + '">' + escapeHtml(formatTime(event.completedAt)) + '</time>' +
          '<span class="timeline-node' + (event.isFinal ? " is-final" : "") + '" aria-hidden="true"></span>' +
          '<div class="timeline-copy">' +
            '<p class="timeline-title">' + highlight(event.itemTitle, state.query.trim()) + '</p>' +
            '<p class="timeline-task">' + highlight(event.taskTitle, state.query.trim()) +
              (event.isFinal ? '<span class="final-badge">任务完成</span>' : "") +
            '</p>' +
          '</div>' +
        '</li>';
    });

    if (listOpen) html += "</ol></section>";
    if (allEvents.length > events.length) {
      html += '<p class="timeline-more">仅显示最近 80 条记录</p>';
    }

    el.timeline.innerHTML = html;
  }

  /* -------------------------------------------------------
     Render: all
     ------------------------------------------------------- */

  function renderAll() {
    updateDateLine();
    renderNav();
    renderListArea();
    renderSidebarStats();
    renderTimeline();
    syncSearchUI();
    state.dayKey = localDayKey(Date.now());
  }

  function updateChrome() {
    renderNav();
    updateListHead();
    renderSidebarStats();
    renderTimeline();
  }

  /* -------------------------------------------------------
     Toast
     ------------------------------------------------------- */

  function hideToast() {
    if (state.toastTimer) {
      window.clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    el.toast.classList.remove("is-visible");
    el.toastAction.hidden = true;
    state.toastAction = null;
  }

  function showToast(message, actionLabel, action, duration) {
    if (state.toastTimer) window.clearTimeout(state.toastTimer);

    el.toastMessage.textContent = message;
    state.toastAction = typeof action === "function" ? action : null;

    if (actionLabel && state.toastAction) {
      el.toastAction.textContent = actionLabel;
      el.toastAction.hidden = false;
    } else {
      el.toastAction.hidden = true;
    }

    el.toast.classList.add("is-visible");
    state.toastTimer = window.setTimeout(hideToast, duration || 6500);
  }

  el.toastAction.addEventListener("click", function () {
    const action = state.toastAction;
    hideToast();
    if (action) action();
  });

  /* -------------------------------------------------------
     Confirm dialog
     ------------------------------------------------------- */

  function askConfirm(options) {
    const settings = Object.assign({
      kicker: "请确认",
      title: "确认操作",
      message: "",
      okLabel: "删除",
      danger: true
    }, options || {});

    if (el.confirmDialog.open) el.confirmDialog.close("cancel");

    el.confirmKicker.textContent = settings.kicker;
    el.confirmTitle.textContent = settings.title;
    el.confirmMessage.textContent = settings.message;
    el.confirmOk.textContent = settings.okLabel;
    el.confirmOk.className = settings.danger ? "btn btn-danger" : "btn btn-quiet";
    el.confirmDialog.returnValue = "";

    return new Promise(function (resolve) {
      function onClose() {
        el.confirmDialog.removeEventListener("close", onClose);
        resolve(el.confirmDialog.returnValue === "confirm");
      }
      el.confirmDialog.addEventListener("close", onClose);
      el.confirmDialog.showModal();
    });
  }

  el.confirmDialog.addEventListener("click", function (event) {
    if (event.target === el.confirmDialog) el.confirmDialog.close("cancel");
  });

  /* -------------------------------------------------------
     Menus
     ------------------------------------------------------- */

  function closeMenus(restoreFocus) {
    const openItems = document.querySelectorAll(".menu-open");
    openItems.forEach(function (node) {
      node.classList.remove("menu-open");
    });

    document.querySelectorAll(".menu").forEach(function (menu) {
      menu.hidden = true;
    });

    document.querySelectorAll('[data-action="task-menu"], [data-action="item-menu"]').forEach(function (button) {
      button.setAttribute("aria-expanded", "false");
    });

    if (restoreFocus && state.menuTrigger && document.contains(state.menuTrigger)) {
      state.menuTrigger.focus({ preventScroll: true });
    }
    state.menuTrigger = null;
  }

  function openMenu(trigger, menu, focusFirst) {
    closeMenus(false);
    const card = trigger.closest(".task-card");
    const item = trigger.closest(".item");

    if (card) card.classList.add("menu-open");
    if (item) item.classList.add("menu-open");
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    state.menuTrigger = trigger;

    if (focusFirst) {
      const first = menu.querySelector("button");
      if (first) first.focus({ preventScroll: true });
    }
  }

  /* -------------------------------------------------------
     Task list interactions
     ------------------------------------------------------- */

  function flashQuickAdd() {
    el.quickAdd.classList.remove("is-invalid");
    void el.quickAdd.offsetWidth;
    el.quickAdd.classList.add("is-invalid");
    window.setTimeout(function () {
      el.quickAdd.classList.remove("is-invalid");
    }, 400);
  }

  function resetBrowsingState() {
    state.filter = "all";
    state.query = "";
    syncSearchUI();
    closeOverlays();
  }

  function ensureVisible(task) {
    if (!taskIsVisible(task)) {
      state.filter = "all";
      state.query = "";
      syncSearchUI();
    }
    state.collapsed.delete(task.id);
  }

  function addTask(title) {
    const clean = clampText(title, 120);
    if (!clean) {
      flashQuickAdd();
      el.quickInput.focus();
      return;
    }

    const task = {
      id: uid("t"),
      title: clean,
      createdAt: Date.now(),
      items: []
    };

    state.data.tasks.unshift(task);
    state.filter = "all";
    state.query = "";
    state.editingTaskId = null;
    state.editingItem = null;
    state.collapsed.delete(task.id);
    state.addingTo = task.id;
    state.freshTaskId = task.id;
    state.freshItemId = null;

    persist();
    renderAll();
    el.quickInput.value = "";
    focusAfter('.add-item-form[data-task-id="' + task.id + '"] input');
  }

  function addItemToTask(taskId, title) {
    const task = findTask(taskId);
    if (!task) return;
    const clean = clampText(title, 140);
    if (!clean) return;

    const item = {
      id: uid("i"),
      title: clean,
      createdAt: Date.now(),
      done: false,
      completedAt: null
    };

    task.items.push(item);
    state.freshItemId = item.id;
    ensureVisible(task);
    state.addingTo = task.id;
    state.collapsed.delete(task.id);

    persist();
    renderAll();
    focusAfter('.add-item-form[data-task-id="' + task.id + '"] input');
  }

  function finishTaskEdit(commit) {
    const taskId = state.editingTaskId;
    if (!taskId) return;
    const task = findTask(taskId);
    const input = document.querySelector('.title-input[data-edit-task="' + taskId + '"]');
    const value = input ? clampText(input.value, 120) : "";

    state.editingTaskId = null;
    if (task && commit && value && value !== task.title) {
      task.title = value;
      persist();
    }
    renderAll();
  }

  function beginTaskEdit(taskId) {
    const task = findTask(taskId);
    if (!task) return;
    closeMenus(false);
    state.editingTaskId = taskId;
    state.editingItem = null;
    state.addingTo = null;
    state.freshTaskId = null;
    renderListArea();
    focusAfter('.title-input[data-edit-task="' + taskId + '"]', true);
  }

  function finishItemEdit(commit) {
    if (!state.editingItem) return;
    const taskId = state.editingItem.taskId;
    const itemId = state.editingItem.itemId;
    const task = findTask(taskId);
    const item = task ? findItem(task, itemId) : null;
    const input = document.querySelector('.item-title-input[data-edit-item="' + itemId + '"]');
    const value = input ? clampText(input.value, 140) : "";

    state.editingItem = null;
    if (item && commit && value && value !== item.title) {
      item.title = value;
      persist();
    }
    renderAll();
  }

  function beginItemEdit(taskId, itemId) {
    const task = findTask(taskId);
    const item = task ? findItem(task, itemId) : null;
    if (!item) return;
    closeMenus(false);
    state.editingItem = { taskId: taskId, itemId: itemId };
    state.editingTaskId = null;
    state.addingTo = null;
    state.freshItemId = null;
    renderListArea();
    focusAfter('.item-title-input[data-edit-item="' + itemId + '"]', true);
  }

  function startAddItem(taskId) {
    const task = findTask(taskId);
    if (!task) return;
    closeMenus(false);
    state.addingTo = taskId;
    state.collapsed.delete(taskId);
    state.editingTaskId = null;
    state.editingItem = null;
    renderListArea();
    focusAfter('.add-item-form[data-task-id="' + taskId + '"] input');
  }

  function stopAddItem(taskId) {
    if (state.addingTo !== taskId) return;
    state.addingTo = null;
    renderListArea();
  }

  function syncTaskCard(taskId) {
    const task = findTask(taskId);
    if (!task) return;
    const card = document.querySelector('.task-card[data-task-id="' + taskId + '"]');
    if (!card) return;

    const total = task.items.length;
    const done = doneCount(task);
    const percent = taskPercent(task);
    const complete = isTaskComplete(task);
    const latest = lastCompletion(task);

    card.classList.toggle("is-complete", complete);
    const percentNode = card.querySelector('[data-role="percent"]');
    if (percentNode) percentNode.textContent = percent + "%";

    const fill = card.querySelector('[data-role="progress-fill"]');
    if (fill) fill.style.width = percent + "%";

    const progress = card.querySelector('[data-role="progress"]');
    if (progress) progress.setAttribute("aria-valuenow", String(percent));

    const badge = card.querySelector('[data-role="done-badge"]');
    if (badge) badge.hidden = !complete;

    const metaLeft = card.querySelector('[data-role="meta-left"]');
    if (metaLeft) metaLeft.textContent = total ? `${done} / ${total} 项已完成` : "还没有事项";

    const metaRight = card.querySelector('[data-role="meta-right"]');
    if (metaRight) metaRight.textContent = latest ? formatRecentCompletion(latest) : "";

    task.items.forEach(function (item) {
      const row = card.querySelector('.item[data-item-id="' + item.id + '"]');
      if (!row) return;
      row.classList.toggle("is-done", item.done);

      const checkbox = row.querySelector(".item-checkbox");
      if (checkbox) {
        checkbox.setAttribute("aria-label", (item.done ? "取消完成：" : "标记完成：") + item.title);
      }

      const time = row.querySelector(".item-time");
      if (!time) return;
      if (item.done && item.completedAt) {
        time.textContent = formatItemTime(item.completedAt);
        time.setAttribute("datetime", new Date(item.completedAt).toISOString());
        time.setAttribute("title", formatFullStamp(item.completedAt));
      } else {
        time.textContent = "";
        time.removeAttribute("datetime");
        time.removeAttribute("title");
      }
    });
  }

  function handleItemToggle(checkbox) {
    const task = findTask(checkbox.dataset.taskId);
    if (!task) return;
    const item = findItem(task, checkbox.dataset.itemId);
    if (!item) return;

    const wasComplete = isTaskComplete(task);
    item.done = checkbox.checked;
    item.completedAt = item.done ? Date.now() : null;
    persist();

    const nowComplete = isTaskComplete(task);
    syncTaskCard(task.id);
    updateChrome();

    const leavesActive = state.filter === "active" && nowComplete;
    const leavesDone = state.filter === "done" && !nowComplete;
    if (leavesActive || leavesDone) {
      const card = checkbox.closest(".task-card");
      if (card) {
        card.classList.add("is-leaving");
        window.setTimeout(function () {
          renderListArea();
          renderSidebarStats();
        }, 240);
      }
    } else if (wasComplete !== nowComplete && state.addingTo === task.id) {
      /* Keep the composer visible; the card stays in place. */
    }
  }

  function deleteItem(taskId, itemId) {
    const task = findTask(taskId);
    if (!task) return;
    const index = task.items.findIndex(function (item) {
      return item.id === itemId;
    });
    if (index < 0) return;

    const removed = task.items[index];
    task.items.splice(index, 1);
    if (state.addingTo !== taskId) state.addingTo = null;
    if (state.editingItem && state.editingItem.itemId === itemId) state.editingItem = null;
    state.freshItemId = null;

    persist();
    renderAll();
    showToast(`已删除事项「${truncate(removed.title, 18)}」`, "撤销", function () {
      const target = findTask(taskId);
      if (!target) return;
      const insertAt = Math.min(index, target.items.length);
      target.items.splice(insertAt, 0, removed);
      persist();
      renderAll();
      showToast("事项已恢复");
    });
  }

  async function deleteTask(taskId) {
    const task = findTask(taskId);
    if (!task) return;
    closeMenus(false);

    const ok = await askConfirm({
      kicker: "删除任务",
      title: "确定删除这个任务？",
      message: `“${truncate(task.title, 32)}”以及其中 ${task.items.length} 个事项、相关的时间记录都会被删除。`,
      okLabel: "删除任务"
    });
    if (!ok) return;

    const index = state.data.tasks.findIndex(function (entry) {
      return entry.id === taskId;
    });
    if (index < 0) return;

    state.data.tasks.splice(index, 1);
    if (state.addingTo === taskId) state.addingTo = null;
    if (state.editingTaskId === taskId) state.editingTaskId = null;
    if (state.editingItem && state.editingItem.taskId === taskId) state.editingItem = null;
    state.collapsed.delete(taskId);
    state.freshTaskId = null;

    persist();
    renderAll();
    showToast("任务已删除");
  }

  function toggleCollapse(taskId) {
    const task = findTask(taskId);
    if (!task) return;
    const card = document.querySelector('.task-card[data-task-id="' + taskId + '"]');
    if (!card) return;

    const willCollapse = !state.collapsed.has(taskId);
    if (willCollapse) state.collapsed.add(taskId);
    else state.collapsed.delete(taskId);

    card.classList.toggle("is-collapsed", willCollapse);
    const body = card.querySelector('[data-role="task-body"]');
    if (body) body.hidden = willCollapse;

    const button = card.querySelector('[data-action="toggle-collapse"]');
    if (button) {
      button.setAttribute("aria-expanded", String(!willCollapse));
      button.setAttribute("aria-label", willCollapse ? "展开任务" : "收起任务");
    }
    closeMenus(false);
  }

  el.taskList.addEventListener("submit", function (event) {
    const form = event.target.closest(".add-item-form");
    if (!form) return;
    event.preventDefault();
    const input = form.querySelector("input");
    const value = input ? input.value : "";
    if (!clampText(value, 140)) {
      if (input) input.focus();
      return;
    }
    addItemToTask(form.dataset.taskId, value);
  });

  el.taskList.addEventListener("change", function (event) {
    const checkbox = event.target.closest(".item-checkbox");
    if (!checkbox) return;
    handleItemToggle(checkbox);
  });

  el.taskList.addEventListener("keydown", function (event) {
    if (event.isComposing || event.keyCode === 229) return;
    const target = event.target;

    if (target.classList.contains("title-input")) {
      if (event.key === "Enter") {
        event.preventDefault();
        finishTaskEdit(true);
      } else if (event.key === "Escape") {
        event.preventDefault();
        finishTaskEdit(false);
      }
      return;
    }

    if (target.classList.contains("item-title-input")) {
      if (event.key === "Enter") {
        event.preventDefault();
        finishItemEdit(true);
      } else if (event.key === "Escape") {
        event.preventDefault();
        finishItemEdit(false);
      }
      return;
    }

    if (target.matches(".add-item-form input") && event.key === "Escape") {
      event.preventDefault();
      stopAddItem(target.closest(".add-item-form").dataset.taskId);
    }
  });

  el.taskList.addEventListener("focusout", function (event) {
    const target = event.target;

    if (target.classList.contains("title-input") && state.editingTaskId) {
      window.setTimeout(function () {
        if (state.editingTaskId && document.activeElement !== target) finishTaskEdit(true);
      }, 0);
    }

    if (target.classList.contains("item-title-input") && state.editingItem) {
      window.setTimeout(function () {
        if (state.editingItem && document.activeElement !== target) finishItemEdit(true);
      }, 0);
    }
  });

  el.taskList.addEventListener("click", function (event) {
    const actionButton = event.target.closest("[data-action]");
    if (!actionButton) return;
    const action = actionButton.dataset.action;

    if (action === "task-menu" || action === "item-menu") {
      event.preventDefault();
      const card = actionButton.closest(".task-card");
      if (!card) return;
      const item = actionButton.closest(".item");

      let menu;
      if (action === "task-menu") {
        menu = card.querySelector(".task-menu");
      } else if (item) {
        menu = item.querySelector(".item-menu");
      }

      if (!menu) return;
      if (!menu.hidden) {
        closeMenus(true);
        return;
      }

      const focusFirst = event.detail === 0;
      openMenu(actionButton, menu, focusFirst);
      return;
    }

    if (!actionButton.closest(".menu")) {
      closeMenus(false);
    }

    if (action === "toggle-collapse") {
      toggleCollapse(actionButton.closest(".task-card").dataset.taskId);
      return;
    }

    if (action === "rename-task") {
      beginTaskEdit(actionButton.dataset.taskId);
      return;
    }

    if (action === "start-add-item") {
      startAddItem(actionButton.dataset.taskId);
      return;
    }

    if (action === "delete-task") {
      deleteTask(actionButton.dataset.taskId);
      return;
    }

    if (action === "rename-item") {
      beginItemEdit(actionButton.dataset.taskId, actionButton.dataset.itemId);
      return;
    }

    if (action === "delete-item") {
      deleteItem(actionButton.dataset.taskId, actionButton.dataset.itemId);
      return;
    }

    if (action === "load-demo") {
      loadDemo();
      return;
    }

    if (action === "clear-search") {
      clearSearch();
      return;
    }

    if (action === "show-all") {
      state.filter = "all";
      state.query = "";
      syncSearchUI();
      renderAll();
      return;
    }
  });

  /* -------------------------------------------------------
     Quick add / search / filters
     ------------------------------------------------------- */

  el.quickAdd.addEventListener("submit", function (event) {
    event.preventDefault();
    addTask(el.quickInput.value);
  });

  el.quickInput.addEventListener("keydown", function (event) {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") {
      el.quickInput.value = "";
      el.quickInput.blur();
    }
  });

  el.searchInput.addEventListener("input", function () {
    state.query = el.searchInput.value;
    syncSearchUI();
    renderListArea();
    renderTimeline();
  });

  el.searchBox.addEventListener("click", function (event) {
    if (!event.target.closest("button")) el.searchInput.focus();
  });

  el.searchInput.addEventListener("keydown", function (event) {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") {
      if (state.query) {
        event.preventDefault();
        clearSearch();
      } else {
        el.searchInput.blur();
      }
    }
  });

  function clearSearch() {
    state.query = "";
    syncSearchUI();
    renderListArea();
    renderTimeline();
    el.searchInput.focus();
  }

  el.searchClear.addEventListener("click", function () {
    clearSearch();
  });

  el.navItems.forEach(function (button) {
    button.addEventListener("click", function () {
      state.filter = button.dataset.filter;
      state.addingTo = null;
      state.editingTaskId = null;
      state.editingItem = null;
      closeMenus(false);
      renderAll();
      closeMobileNav(!isWideNav());
    });
  });

  /* -------------------------------------------------------
     Demo
     ------------------------------------------------------- */

  function loadDemo() {
    state.data = makeDemoData();
    state.filter = "all";
    state.query = "";
    state.collapsed.clear();
    state.addingTo = null;
    state.editingTaskId = null;
    state.editingItem = null;
    state.freshTaskId = null;
    state.freshItemId = null;
    persist();
    renderAll();
    showToast("示例清单已载入，可以直接修改它。");
  }

  /* -------------------------------------------------------
     Data dialog / import / export / clear
     ------------------------------------------------------- */

  function dataSummary() {
    const summary = aggregate(state.data.tasks);
    return {
      tasks: state.data.tasks.length,
      items: summary.items,
      done: summary.done
    };
  }

  function renderDataStats() {
    const summary = dataSummary();
    el.dataStats.innerHTML =
      '<div class="data-stat"><strong>' + summary.tasks + '</strong><span>个任务</span></div>' +
      '<div class="data-stat"><strong>' + summary.items + '</strong><span>项事项</span></div>' +
      '<div class="data-stat"><strong>' + summary.done + '</strong><span>项完成</span></div>';
  }

  function openDataDialog() {
    closeMenus(false);
    renderDataStats();
    if (!el.dataDialog.open) el.dataDialog.showModal();
  }

  el.openData.addEventListener("click", openDataDialog);
  el.closeData.addEventListener("click", function () { el.dataDialog.close(); });
  el.doneData.addEventListener("click", function () { el.dataDialog.close(); });

  el.dataDialog.addEventListener("click", function (event) {
    if (event.target === el.dataDialog) el.dataDialog.close();
  });

  el.exportData.addEventListener("click", function () {
    const payload = {
      app: "轻单",
      version: 1,
      exportedAt: new Date().toISOString(),
      tasks: state.data.tasks
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const date = new Date();
    anchor.href = url;
    anchor.download = `轻单备份-${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    if (el.dataDialog.open) el.dataDialog.close();
    showToast("备份已导出。");
  });

  el.importData.addEventListener("click", function () {
    el.importInput.value = "";
    el.importInput.click();
  });

  el.importInput.addEventListener("change", async function () {
    const file = el.importInput.files && el.importInput.files[0];
    el.importInput.value = "";
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      showToast("文件太大了，请选择 5MB 以内的备份文件。");
      return;
    }

    let parsed;
    try {
      parsed = normalizeData(JSON.parse(await file.text()));
    } catch (error) {
      showToast("导入失败：这不是一份有效的轻单备份。");
      return;
    }

    if (el.dataDialog.open) el.dataDialog.close();

    const summary = aggregate(parsed.tasks);
    const ok = await askConfirm({
      kicker: "导入备份",
      title: "用这份备份替换当前清单？",
      message: `备份中有 ${parsed.tasks.length} 个任务、${summary.items} 项事项。当前清单会被覆盖，建议先导出备份。`,
      okLabel: "导入并覆盖"
    });
    if (!ok) return;

    state.data = parsed;
    state.filter = "all";
    state.query = "";
    state.collapsed.clear();
    state.addingTo = null;
    state.editingTaskId = null;
    state.editingItem = null;
    state.freshTaskId = null;
    state.freshItemId = null;
    persist();
    renderAll();
    showToast(`已导入 ${parsed.tasks.length} 个任务。`);
  });

  el.clearData.addEventListener("click", async function () {
    const summary = dataSummary();
    const ok = await askConfirm({
      kicker: "清空数据",
      title: "清空整个清单？",
      message: `当前 ${summary.tasks} 个任务、${summary.items} 项事项以及所有时间记录都会被删除。此操作无法撤销。`,
      okLabel: "确认清空"
    });
    if (!ok) return;

    state.data = emptyData();
    state.filter = "all";
    state.query = "";
    state.collapsed.clear();
    state.addingTo = null;
    state.editingTaskId = null;
    state.editingItem = null;
    state.freshTaskId = null;
    state.freshItemId = null;
    persist();
    renderAll();
    if (el.dataDialog.open) el.dataDialog.close();
    showToast("所有数据已清空。");
  });

  /* -------------------------------------------------------
     Overlays
     ------------------------------------------------------- */

  function isWideRail() {
    return window.matchMedia("(min-width: 1181px)").matches;
  }

  function isWideNav() {
    return window.matchMedia("(min-width: 901px)").matches;
  }

  function closeMobileNav(returnFocus) {
    const wasOpen = el.body.classList.contains("nav-open");
    el.body.classList.remove("nav-open");
    el.mobileMenu.setAttribute("aria-expanded", "false");
    if (wasOpen && returnFocus) el.mobileMenu.focus({ preventScroll: true });
  }

  function closeRail(returnFocus) {
    const wasOpen = el.body.classList.contains("rail-open");
    el.body.classList.remove("rail-open");
    el.railToggle.setAttribute("aria-expanded", "false");
    if (wasOpen && returnFocus) el.railToggle.focus({ preventScroll: true });
  }

  function closeOverlays(returnFocus) {
    closeMobileNav(returnFocus);
    closeRail(returnFocus);
  }

  el.mobileMenu.addEventListener("click", function () {
    const willOpen = !el.body.classList.contains("nav-open");
    closeRail(false);
    el.body.classList.toggle("nav-open", willOpen);
    el.mobileMenu.setAttribute("aria-expanded", String(willOpen));
    if (willOpen) {
      const first = document.querySelector(".nav-item.is-active") || document.querySelector(".nav-item");
      if (first) first.focus({ preventScroll: true });
    }
  });

  el.railToggle.addEventListener("click", function () {
    closeMobileNav(false);
    el.body.classList.add("rail-open");
    el.railToggle.setAttribute("aria-expanded", "true");
    el.railClose.focus({ preventScroll: true });
  });

  el.railClose.addEventListener("click", function () { closeRail(true); });
  el.sidebarClose.addEventListener("click", function () { closeMobileNav(true); });

  el.scrim.addEventListener("click", function () { closeOverlays(true); });

  window.addEventListener("resize", function () {
    if (isWideNav()) closeMobileNav(false);
    if (isWideRail()) closeRail(false);
  });

  /* -------------------------------------------------------
     Global keyboard
     ------------------------------------------------------- */

  function isTypingTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
  }

  document.addEventListener("keydown", function (event) {
    if (event.isComposing || event.keyCode === 229) return;

    if (event.key === "Escape") {
      if (document.querySelector("dialog[open]")) return;

      if (state.editingTaskId) {
        finishTaskEdit(false);
        event.preventDefault();
        return;
      }
      if (state.editingItem) {
        finishItemEdit(false);
        event.preventDefault();
        return;
      }
      if (document.querySelector(".menu:not([hidden])")) {
        closeMenus(true);
        event.preventDefault();
        return;
      }
      if (el.body.classList.contains("rail-open") || el.body.classList.contains("nav-open")) {
        closeOverlays(true);
        event.preventDefault();
        return;
      }
      if (state.addingTo) {
        state.addingTo = null;
        renderListArea();
        event.preventDefault();
        return;
      }
    }

    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (isTypingTarget(event.target)) return;
    if (document.querySelector("dialog[open]")) return;

    if (event.key === "n" || event.key === "N") {
      event.preventDefault();
      closeMenus(false);
      el.quickInput.focus();
      return;
    }

    if (event.key === "/") {
      event.preventDefault();
      closeMenus(false);
      el.searchInput.focus();
      el.searchInput.select();
    }
  });

  document.addEventListener("click", function (event) {
    if (
      !event.target.closest(".menu") &&
      !event.target.closest('[data-action="task-menu"]') &&
      !event.target.closest('[data-action="item-menu"]')
    ) {
      closeMenus(false);
    }
  });

  /* -------------------------------------------------------
     Boot
     ------------------------------------------------------- */

  function boot() {
    const loaded = loadData();
    state.data = loaded.data;
    state.storageAvailable = loaded.storageAvailable;

    renderAll();

    window.setTimeout(function () {
      el.body.classList.remove("is-booting");
    }, 620);

    if (loaded.notice) {
      window.setTimeout(function () {
        showToast(loaded.notice, null, null, 7500);
      }, 350);
    }
  }

  window.setInterval(function () {
    const todayKey = localDayKey(Date.now());
    updateDateLine();
    if (todayKey !== state.dayKey) {
      renderAll();
    }
  }, 30000);

  if ("serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {
        /* Offline support is optional; the app still works online. */
      });
    });
  }

  if (typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(boot);
  } else {
    boot();
  }
})();
