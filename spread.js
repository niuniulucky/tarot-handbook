/* 牌阵抽牌与记录 —— 纯前端，数据只存在本机浏览器 */
(function () {
  "use strict";

  var T = window.TAROT || { cards: [], spreads: [] };
  var LOG_KEY = "tarot.spreadlog.v1";
  var PLAY_KEY = "tarot.spreadplay.v1";
  var BACK_KEY = "tarot.spreadback.v1";

  var CARDS = {};
  for (var ci = 0; ci < T.cards.length; ci++) { CARDS[T.cards[ci].id] = T.cards[ci]; }

  /* ---------------- 存储 ---------------- */
  // 本地双击 html、无痕窗口等场景下 localStorage 可能写不进去。
  // 写之前先落内存、读的时候内存优先，保证「点 + 没反应」这类问题不会出现；
  // 跨页面/跨刷新仍靠 localStorage，不可写时页面会给出明确提示。
  var memStore = {};
  var memPlay = null;
  function readJSON(key, fallback) {
    if (Object.prototype.hasOwnProperty.call(memStore, key)) { return memStore[key]; }
    try {
      var v = JSON.parse(localStorage.getItem(key) || "null");
      return v === null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function storageWritable() {
    try {
      localStorage.setItem("tarot.__probe", "1");
      localStorage.removeItem("tarot.__probe");
      return true;
    } catch (e) { return false; }
  }
  function writeJSON(key, val) {
    memStore[key] = val;
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { return false; }
  }
  function loadLog() { var a = readJSON(LOG_KEY, []); return Object.prototype.toString.call(a) === "[object Array]" ? a : []; }
  function saveLog(list) { return writeJSON(LOG_KEY, list); }

  function fmt(ts) {
    var d = new Date(ts);
    var p = function (n) { return n < 10 ? "0" + n : "" + n; };
    return (d.getMonth() + 1) + "月" + d.getDate() + "日 " + p(d.getHours()) + ":" + p(d.getMinutes());
  }
  function spreadById(id) {
    for (var i = 0; i < T.spreads.length; i++) { if (T.spreads[i].id === id) return T.spreads[i]; }
    return null;
  }

  /* ---------------- 自定义牌阵：问题列表 ---------------- */
  // 问题定义存 localStorage，长期保留，且会被备份页的 extras 一起带走；
  // 抽到的牌仍只在 sessionStorage 的练习局里，与其他牌阵一致。
  var CUSTOM_KEY = "tarot.customspread.v1";
  var CUSTOM_MAX_Q = 12;   // 最多 12 个问题
  var CUSTOM_MAX_N = 10;   // 每个问题最多 10 张

  function loadCustomQ() {
    var q = readJSON(CUSTOM_KEY, null);
    var out = [];
    if (Object.prototype.toString.call(q) === "[object Array]") {
      for (var i = 0; i < q.length && out.length < CUSTOM_MAX_Q; i++) {
        var it = q[i] || {};
        var cnt = parseInt(it.count, 10);
        if (!(cnt >= 1)) { cnt = 1; }
        out.push({
          qid: String(it.qid || ("q" + i)),
          text: String(it.text || ""),
          count: Math.max(1, Math.min(CUSTOM_MAX_N, cnt))
        });
      }
    }
    if (!out.length) {
      // 默认问题必须立刻落一份：否则每次读取都重新生成 qid，
      // 用户第一次点 + 时找不到对应问题，看起来就是「按钮没反应」
      out = [
        { qid: "qa", text: "", count: 1 },
        { qid: "qb", text: "", count: 1 }
      ];
      writeJSON(CUSTOM_KEY, out);
    }
    return out;
  }
  function saveCustomQ(list) { writeJSON(CUSTOM_KEY, list); }

  function customSpread() {
    var qs = loadCustomQ();
    var positions = [], keys = [];
    for (var i = 0; i < qs.length; i++) {
      var q = qs[i];
      var text = (q.text || "").trim();
      var name = text || ("问题 " + (i + 1));
      for (var p = 0; p < q.count; p++) {
        positions.push([
          q.count > 1 ? name + " · 第" + (p + 1) + "张" : name,
          text || "先在上方写下这个问题在问什么"
        ]);
        // 牌位用问题稳定 id 定位：删中间的问题、改问题文字，都不会让其它问题的牌错位
        keys.push("q" + q.qid + "p" + p);
      }
    }
    return { id: "custom", name: "自定义牌阵", positions: positions, keys: keys };
  }

  function shortPos(s) {
    s = String(s || "");
    return s.length > 14 ? s.slice(0, 13) + "…" : s;
  }

  // 自定义牌阵的全局控件：添加问题按钮、合计行、本地存储提示
  // 每条问题自己的输入框/张数/删除都在卡片内，由 buildCustomGroups 渲染
  function setupCustomControls(container, onStructure) {
    var addBtn = container.querySelector('[data-act="add-q"]');
    var total = container.querySelector('[data-role="custom-total"]');
    var hint = container.querySelector('[data-role="custom-hint"]');
    if (!addBtn) { return { sync: function () {} }; }

    function sync() {
      var qs = loadCustomQ();
      var s = 0;
      for (var i = 0; i < qs.length; i++) { s += qs[i].count; }
      if (total) {
        total.textContent = "共 " + qs.length + " 个问题 · " + s + " 张牌" + (s > 78 ? "（一副牌只有 78 张，请减少问题或张数）" : "");
      }
      addBtn.disabled = qs.length >= CUSTOM_MAX_Q;
      addBtn.textContent = qs.length >= CUSTOM_MAX_Q ? "最多 " + CUSTOM_MAX_Q + " 个问题" : "+ 添加问题";
      if (hint) {
        hint.textContent = storageWritable()
          ? "问题和解读都会保存在本机：问题长期保留，抽牌和解读刷新后也在。从牌解返回牌阵时会接着上次的练习。"
          : "当前浏览器不允许本地保存（直接双击打开文件或无痕模式都可能这样）：本次改动只在当前页面有效，换页或刷新会丢。建议用电脑版 Chrome 或 Edge 打开，或等上线后访问网址。";
      }
    }

    addBtn.addEventListener("click", function () {
      var qs = loadCustomQ();
      if (qs.length >= CUSTOM_MAX_Q) { return; }
      qs.push({ qid: "q" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), text: "", count: 1 });
      saveCustomQ(qs);
      onStructure();
      var inputs = document.querySelectorAll('[data-spread="custom"] .custom-q-text');
      if (inputs.length) { inputs[inputs.length - 1].focus(); }
    });

    sync();
    return { sync: sync };
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (m) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m];
    });
  }
  function rememberBack(spreadId) {
    try {
      sessionStorage.setItem(BACK_KEY, JSON.stringify({
        sp: spreadId,
        y: window.scrollY || window.pageYOffset || 0
      }));
    } catch (e) {}
  }

  /* ---------------- 整体观察规则 ---------------- */
  var SUIT_NAME = { wands: "权杖", cups: "圣杯", swords: "宝剑", pentacles: "星币" };
  var SUIT_FIELD = {
    wands: "行动与意愿",
    cups: "情感与关系",
    swords: "思考与言语",
    pentacles: "现实与资源"
  };
  var COURT = { "侍": 1, "骑": 1, "后": 1, "王": 1 };

  function observe(entries) {
    var out = [];
    var n = entries.length;
    if (n < 2) { return out; }

    var suits = { major: 0, wands: 0, cups: 0, swords: 0, pentacles: 0 };
    var revs = 0, court = 0, nums = {};
    for (var i = 0; i < entries.length; i++) {
      var c = CARDS[entries[i].id];
      if (!c) { continue; }
      suits[c.suit] = (suits[c.suit] || 0) + 1;
      if (entries[i].rev) { revs++; }
      if (c.suit !== "major") {
        if (COURT[c.num]) { court++; }
        else if (/^[0-9]+$/.test(c.num)) { nums[c.num] = (nums[c.num] || 0) + 1; }
      }
    }

    var best = null, bestN = 0;
    ["wands", "cups", "swords", "pentacles"].forEach(function (s) {
      if (suits[s] > bestN) { bestN = suits[s]; best = s; }
    });
    if (best && bestN >= 2 && bestN * 2 > n) {
      out.push("<strong>" + SUIT_NAME[best] + "占多数</strong>：" + bestN + " 张。这件事主要落在" + SUIT_FIELD[best] + "这一层。");
    }

    if (suits.major >= 2 && suits.major * 2 >= n) {
      out.push("<strong>大阿卡纳 " + suits.major + " 张</strong>：分量偏重，牵扯的不只是当下的选择，背后有更大的转折在推。");
    } else if (suits.major === 0 && n >= 3) {
      out.push("<strong>全是小阿卡纳</strong>：问题落在具体的日常层面，不是人生级的大转折。");
    }

    if (revs * 2 > n) {
      out.push("<strong>逆位 " + revs + " 张</strong>：过半。阻力偏大，或者真正的议题还没被摆到台面上。");
    } else if (revs === 0 && n >= 3) {
      out.push("<strong>全正位</strong>：能量是顺的。也要留意，是不是看得太顺了。");
    }

    var dup = [];
    Object.keys(nums).forEach(function (k) { if (nums[k] >= 2) { dup.push(k); } });
    if (dup.length) {
      out.push("<strong>数字 " + dup.join("、") + " 重复</strong>：同一个阶段在反复敲门。");
    }

    if (court >= 2) {
      out.push("<strong>宫廷牌 " + court + " 张</strong>：这件事里有具体的人在起作用，不只是抽象的趋势。");
    }

    if (n >= 4) {
      var missing = [];
      ["cups", "pentacles", "swords", "wands"].forEach(function (s) { if (!suits[s]) { missing.push(s); } });
      if (missing.length === 1) {
        out.push("<strong>缺" + SUIT_NAME[missing[0]] + "</strong>：" + SUIT_FIELD[missing[0]] + "这一层暂时不在场。");
      }
    }

    return out.slice(0, 4);
  }

  /* ---------------- 选牌浮层 ---------------- */
  var pickerEl = null;
  var pickerCb = null;
  var pickerRev = false;
  var pickerUsed = {};

  function ensurePicker() {
    if (pickerEl) { return pickerEl; }
    var el = document.createElement("div");
    el.className = "picker";
    el.id = "card-picker";
    el.hidden = true;
    el.innerHTML =
      '<div class="picker-panel" role="dialog" aria-modal="true" aria-labelledby="picker-title">' +
        '<div class="picker-head">' +
          '<span class="picker-title" id="picker-title">选牌</span>' +
          '<button class="picker-close" type="button" aria-label="关闭选牌">×</button>' +
        '</div>' +
        '<div class="picker-tools">' +
          '<input class="picker-search" id="picker-search" type="search" placeholder="搜索牌名或关键词" autocomplete="off" />' +
          '<div class="picker-orient" role="group" aria-label="选择正逆位">' +
            '<button type="button" data-orient="up" aria-pressed="true">正位</button>' +
            '<button type="button" data-orient="rev" aria-pressed="false">逆位</button>' +
          '</div>' +
        '</div>' +
        '<div class="picker-grid" id="picker-grid"></div>' +
      '</div>';
    document.body.appendChild(el);

    el.querySelector(".picker-close").addEventListener("click", closePicker);
    el.addEventListener("click", function (e) { if (e.target === el) { closePicker(); } });
    el.querySelector("#picker-search").addEventListener("input", function () {
      renderPickerGrid(this.value);
    });
    var orientBtns = el.querySelectorAll("[data-orient]");
    for (var i = 0; i < orientBtns.length; i++) {
      orientBtns[i].addEventListener("click", function () {
        pickerRev = this.getAttribute("data-orient") === "rev";
        for (var j = 0; j < orientBtns.length; j++) {
          orientBtns[j].setAttribute("aria-pressed", orientBtns[j] === this ? "true" : "false");
        }
      });
    }
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && pickerEl && !pickerEl.hidden) { closePicker(); }
    });
    pickerEl = el;
    return el;
  }

  function renderPickerGrid(q) {
    var grid = pickerEl.querySelector("#picker-grid");
    var kw = String(q || "").trim().toLowerCase();
    var html = "";
    for (var i = 0; i < T.cards.length; i++) {
      var c = T.cards[i];
      if (kw) {
        var hay = (c.name + " " + c.en + " " + c.keys.join(" ")).toLowerCase();
        if (hay.indexOf(kw) < 0) { continue; }
      }
      html += '<button class="picker-card suit-' + c.suit + (pickerUsed[c.id] ? " is-used" : "") + '"' +
        ' type="button" data-id="' + c.id + '"' + (pickerUsed[c.id] ? " disabled" : "") + '>' +
        '<img src="' + c.img + '" alt="' + esc(c.name) + '" loading="lazy">' +
        '<span class="picker-name">' + esc(c.name) + '</span>' +
        '</button>';
    }
    grid.innerHTML = html || '<p class="picker-empty">没有匹配的牌</p>';
  }

  function openPicker(spread, posIndex, used, cb) {
    ensurePicker();
    pickerCb = cb;
    pickerRev = false;
    pickerUsed = used || {};
    pickerEl.querySelector("#picker-title").textContent = "选「" + spread.positions[posIndex][0] + "」的牌";
    pickerEl.querySelector("#picker-search").value = "";
    var ob = pickerEl.querySelectorAll("[data-orient]");
    for (var i = 0; i < ob.length; i++) {
      ob[i].setAttribute("aria-pressed", ob[i].getAttribute("data-orient") === "up" ? "true" : "false");
    }
    renderPickerGrid("");
    pickerEl.hidden = false;
    pickerEl.querySelector("#picker-search").focus({ preventScroll: true });
  }

  function closePicker() {
    if (!pickerEl) { return; }
    pickerEl.hidden = true;
    pickerCb = null;
  }

  document.addEventListener("click", function (e) {
    var btn = e.target && e.target.closest ? e.target.closest(".picker-card") : null;
    if (!btn || btn.disabled) { return; }
    var id = btn.getAttribute("data-id");
    var cb = pickerCb;
    var rev = pickerRev;
    closePicker();
    if (cb) { cb(id, rev); }
  });

  /* ---------------- 牌阵页 ---------------- */
  function initSpreads() {
    var roots = document.querySelectorAll(".spread-draw");
    for (var i = 0; i < roots.length; i++) { initOneSpread(roots[i]); }
    restoreBack();
  }

  function initOneSpread(root) {
    /* 牌阵真实摆位：行/列坐标与「怎么摆」文字一一对应。
       r/c 从 1 开始；cross:true 表示横放，叠加在同格牌上并旋转 90°。 */
    var BOARD_LAYOUT = {
      single: { cols: 3, rows: 5, cells: [
        { r: 3, c: 2 }
      ]},
      "three-time": { cols: 3, rows: 5, cells: [
        { r: 3, c: 1 }, { r: 3, c: 2 }, { r: 3, c: 3 }
      ]},
      "two-path": { cols: 4, rows: 5, cells: [
        { r: 3, c: 1 }, { r: 3, c: 2 }, { r: 3, c: 3 }, { r: 3, c: 4 }
      ]},
      "celtic-cross": { cols: 6, rows: 5, cells: [
        { r: 3, c: 2 }, { r: 3, c: 2, cross: true },
        { r: 4, c: 2 }, { r: 3, c: 1 }, { r: 2, c: 2 }, { r: 3, c: 3 },
        { r: 5, c: 5 }, { r: 4, c: 5 }, { r: 3, c: 5 }, { r: 2, c: 5 }
      ]},
      relation: { cols: 4, rows: 5, cells: [
        { r: 3, c: 1 }, { r: 3, c: 2 }, { r: 3, c: 3 }, { r: 3, c: 4 }
      ]}
    };

    var spreadId = root.getAttribute("data-spread");
    var isCustom = spreadId === "custom";
    if (!isCustom && !spreadById(spreadId)) { return; }
    var spread = null;
    var n = 0;
    var board = root.querySelector('[data-role="board"]');
    var reading = root.querySelector('[data-role="reading"]');
    var observeBox = root.querySelector('[data-role="observe"]');
    var statusEl = root.querySelector('[data-role="status"]');
    var manualBtn = root.querySelector('[data-act="manual"]');
    var layout = null;

    // 练习局只活在当前会话：返回牌阵/刷新都还在，关掉浏览器或换设备即清空；
    // 只有点「存入笔记」才写进 localStorage 的正式记录。
    function loadPlay() {
      if (memPlay) { return memPlay; }
      try {
        var v = JSON.parse(sessionStorage.getItem(PLAY_KEY) || "null");
        return v && typeof v === "object" ? v : {};
      } catch (e) { return {}; }
    }
    function savePlay(o) {
      memPlay = o;
      try { sessionStorage.setItem(PLAY_KEY, JSON.stringify(o)); return true; }
      catch (e) { return false; }
    }

    var st = null;
    var manual = false;
    var slots = [];
    var slotNotes = {};
    var customCtl = null;

    function newPlayId() { return "sp" + Date.now() + "-" + Math.floor(Math.random() * 1e6); }

    function makeSlot(p, label) {
      var cell = layout ? layout.cells[p] : null;
      var isCenter = spread.id === "celtic-cross" && p === 0;
      var b = document.createElement("button");
      b.type = "button";
      b.className = "spread-slot" + (cell && cell.cross ? " is-cross" : "") + (isCenter ? " is-center" : "");
      b.setAttribute("data-pos", String(p));
      if (cell) {
        b.style.gridRow = cell.r + " / span 1";
        b.style.gridColumn = cell.c + " / span 1";
      }
      b.innerHTML =
        '<span class="slot-num">' + (p + 1) + '</span>' +
        '<span class="slot-frame"><img class="slot-img" alt="" hidden></span>' +
        '<span class="slot-pos">' + esc(label != null ? label : spread.positions[p][0]) + '</span>';
      b.addEventListener("click", function () { onSlot(p); });
      slots.push(b);
      return b;
    }

    // 自定义牌阵：一条问题一张卡。卡内从上到下依次是
    // 问题输入框 + 张数加减 + 删除 → 该题的牌 → 我的解读，不再把问题列表和牌面分开两处
    function buildCustomGroups() {
      var qs = loadCustomQ();
      var idx = 0;
      for (var qi = 0; qi < qs.length; qi++) {
        (function (q, qIndex) {
          var group = document.createElement("div");
          group.className = "custom-qgroup";

          var head = document.createElement("div");
          head.className = "custom-q";
          head.innerHTML =
            '<span class="custom-q-index">' + (qIndex + 1) + '</span>' +
            '<input class="custom-q-text" type="text" maxlength="60" placeholder="写下这个问题，例如：这段关系现在卡在哪里" />' +
            '<span class="custom-q-stepper">' +
              '<button type="button" class="custom-q-step" data-step="-1" aria-label="减少张数">−</button>' +
              '<span class="custom-q-n">' + q.count + '</span><span class="custom-q-unit">张</span>' +
              '<button type="button" class="custom-q-step" data-step="1" aria-label="增加张数">+</button>' +
            '</span>' +
            '<button type="button" class="custom-q-del" aria-label="删除这个问题">×</button>';
          group.appendChild(head);

          var input = head.querySelector(".custom-q-text");
          input.value = q.text;
          input.addEventListener("input", function () {
            // 只更新数据与解读区，不重建卡片，输入框才不会打着打着失焦
            var cur = loadCustomQ();
            for (var k = 0; k < cur.length; k++) { if (cur[k].qid === q.qid) { cur[k].text = input.value; } }
            saveCustomQ(cur);
            customChanged(false);
          });
          var steps = head.querySelectorAll(".custom-q-step");
          for (var s = 0; s < steps.length; s++) {
            steps[s].addEventListener("click", function () {
              var delta = parseInt(this.getAttribute("data-step"), 10) || 0;
              var cur = loadCustomQ();
              for (var k = 0; k < cur.length; k++) {
                if (cur[k].qid === q.qid) { cur[k].count = Math.max(1, Math.min(CUSTOM_MAX_N, cur[k].count + delta)); }
              }
              saveCustomQ(cur);
              customChanged(true);
            });
          }
          var del = head.querySelector(".custom-q-del");
          del.disabled = qs.length <= 1;
          del.addEventListener("click", function () {
            var cur = loadCustomQ();
            if (cur.length <= 1) { return; }
            var out = [];
            for (var k = 0; k < cur.length; k++) { if (cur[k].qid !== q.qid) { out.push(cur[k]); } }
            saveCustomQ(out);
            customChanged(true);
          });

          var row = document.createElement("div");
          row.className = "custom-qcards";
          for (var pi = 0; pi < q.count; pi++) {
            row.appendChild(makeSlot(idx, q.count > 1 ? "第 " + (pi + 1) + " 张" : "本题牌"));
            idx++;
          }
          group.appendChild(row);

          var ta = document.createElement("textarea");
          ta.className = "custom-qnote";
          ta.rows = 3;
          ta.placeholder = "我的解读：这几张牌放在一起，怎样回答这个问题？";
          ta.value = (st.qnotes && st.qnotes[q.qid]) || "";
          ta.addEventListener("input", function () {
            st.qnotes = st.qnotes || {};
            st.qnotes[q.qid] = ta.value;
            persistPlay();
            renderStatus();
          });
          group.appendChild(ta);
          slotNotes[q.qid] = ta;
          board.appendChild(group);
        })(qs[qi], qi);
      }
      refreshCustomLabels();
    }

    // 改问题文字时只刷新解读用的牌位定义，不动卡片
    function refreshCustomLabels() {
      if (!isCustom) { return; }
      spread = customSpread();
      n = spread.positions.length;
    }

    // structureChanged=true 重排卡片；false 只更新文字。两者都会保存并刷新解读区
    function customChanged(structureChanged) {
      if (structureChanged) { buildSlots(); } else { refreshCustomLabels(); }
      if (customCtl) { customCtl.sync(); }
      persistPlay();
      render();
      renderStatus();
    }

    function buildSlots() {
      var prev = st;
      spread = isCustom ? customSpread() : spreadById(spreadId);
      if (!spread) { return; }
      n = spread.positions.length;
      layout = BOARD_LAYOUT[spread.id] || null;
      var keys = spread.keys ? spread.keys.slice() : [];
      if (!keys.length) { for (var d = 0; d < n; d++) { keys.push("i" + d); } }

      var carried = {};
      if (prev && prev.cards) {
        for (var oi = 0; oi < prev.cards.length; oi++) {
          // 老练习局没有 keys 字段：固定牌阵按位置序号保留，不能因此丢牌
          var key = prev.keys && prev.keys.length ? prev.keys[oi] : (isCustom ? null : "i" + oi);
          if (key) { carried[key] = prev.cards[oi]; }
        }
      }
      st = { id: prev ? prev.id : newPlayId(), cards: [], logId: prev ? (prev.logId || "") : "", keys: keys, qnotes: prev && prev.qnotes ? prev.qnotes : {}, title: prev && prev.title ? prev.title : "" };
      for (var c = 0; c < n; c++) { st.cards.push(carried[keys[c]] || null); }

      board.innerHTML = "";
      board.className = "spread-board";
      board.style.gridTemplateColumns = "";
      board.style.gridTemplateRows = "";
      slots = [];
      slotNotes = {};
      if (isCustom) {
        board.classList.add("board-custom");
        buildCustomGroups();
      } else {
        if (layout) {
          board.classList.add("board-" + spread.id);
          board.style.gridTemplateColumns = "repeat(" + layout.cols + ", var(--slot-w, 54px))";
          board.style.gridTemplateRows = "repeat(" + layout.rows + ", auto)";
        }
        for (var p = 0; p < n; p++) { board.appendChild(makeSlot(p)); }
      }
    }

    // 「存入笔记 / 更新记录」按钮
    var saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "btn btn-primary spread-save";
    saveBtn.hidden = true;
    root.querySelector(".spread-actions").appendChild(saveBtn);

    function persistPlay() {
      var d = loadPlay();
      d[spread.id] = st;
      savePlay(d);
    }
    function isFull() {
      for (var i = 0; i < n; i++) { if (!st.cards[i]) { return false; } }
      return true;
    }

    function onSlot(pos) {
      var entry = st.cards[pos];
      if (entry && !manual) {
        rememberBack(spread.id);
        location.href = "./card.html?card=" + entry.id + "&from=spread";
        return;
      }
      var used = {};
      for (var i = 0; i < n; i++) {
        if (st.cards[i] && i !== pos) { used[st.cards[i].id] = true; }
      }
      openPicker(spread, pos, used, function (id, rev) {
        st.cards[pos] = { id: id, rev: rev };
        commit();
      });
    }

    function commit() {
      persistPlay();
      render();
      renderStatus();
    }

    function buildRecord() {
      var entries = [], rows = [];
      for (var j = 0; j < n; j++) {
        var e = st.cards[j];
        var c = CARDS[e.id];
        if (!c) { continue; }
        entries.push({ id: e.id, rev: !!e.rev });
        var row = {
          pos: spread.positions[j][0],
          posDesc: spread.positions[j][1],
          id: c.id,
          name: c.name,
          rev: !!e.rev,
          text: e.rev ? c.rev : c.up
        };
        if (isCustom) {
          // 每个问题的「我的解读」挂在该题最后一张牌上，笔记页按原样展示
          var mk = /^q(.+)p(\d+)$/.exec(st.keys[j] || "");
          var nk = /^q(.+)p(\d+)$/.exec(st.keys[j + 1] || "");
          if (mk) { row.qid = mk[1]; }
          if (mk && (!nk || nk[1] !== mk[1])) {
            var qtext = st.qnotes && st.qnotes[mk[1]] ? String(st.qnotes[mk[1]]).trim() : "";
            if (qtext) { row.qnote = qtext; }
          }
        }
        rows.push(row);
      }
      return { entries: entries, rows: rows, observe: observe(entries) };
    }

    saveBtn.addEventListener("click", function () {
      var list = loadLog();
      var rec = null;
      for (var i = 0; i < list.length; i++) { if (list[i].id === st.id) { rec = list[i]; break; } }
      var built = buildRecord();
      var now = Date.now();
      var title = isCustom ? String(st.title || "").trim() : "";
      if (rec) {
        rec.cards = built.entries;
        rec.reading = built.rows;
        rec.observe = built.observe;
        rec.title = title;
        rec.updated = now;
      } else {
        list.push({
          id: st.id,
          spreadId: spread.id,
          spreadName: spread.name,
          title: title,
          at: now,
          updated: now,
          cards: built.entries,
          reading: built.rows,
          observe: built.observe,
          note: ""
        });
      }
      var ok = saveLog(list);
      if (ok) { st.logId = st.id; persistPlay(); renderStatus("已存入笔记 · " + fmt(now)); }
      else { renderStatus("保存失败，可能是存储空间已满"); }
    });

    function renderStatus(msg) {
      saveBtn.hidden = !isFull();
      var exists = false;
      if (st.logId) {
        var list0 = loadLog();
        for (var q = 0; q < list0.length; q++) { if (list0[q].id === st.logId) { exists = true; break; } }
        if (!exists) { st.logId = ""; }
      }
      saveBtn.textContent = exists ? "更新这条记录" : "存入笔记";
      if (msg) { statusEl.textContent = msg; }
      else if (!isFull()) { statusEl.textContent = "再抽 " + (n - st.cards.filter(Boolean).length) + " 张"; }
      else if (!exists) { statusEl.textContent = "抽好了，点「存入笔记」才会记下来"; }
      else { statusEl.textContent = "已存入笔记 · 改牌后点「更新这条记录」"; }
    }

    function render() {
      for (var i = 0; i < n; i++) {
        var btn = slots[i];
        var e = st.cards[i];
        var img = btn.querySelector(".slot-img");
        var cross = layout && layout.cells[i] && layout.cells[i].cross;
        var center = spread.id === "celtic-cross" && i === 0;
        if (e && CARDS[e.id]) {
          var c = CARDS[e.id];
          img.src = c.img;
          img.alt = c.name + (e.rev ? "逆位" : "正位");
          img.hidden = false;
          img.className = "slot-img" + (e.rev ? " is-rev" : "");
          btn.className = "spread-slot is-filled" + (cross ? " is-cross" : "") + (center ? " is-center" : "");
        } else {
          img.hidden = true;
          img.removeAttribute("src");
          btn.className = "spread-slot" + (cross ? " is-cross" : "") + (center ? " is-center" : "");
        }
      }

      var filled = 0;
      var html = "";
      for (var j = 0; j < n; j++) {
        var ee = st.cards[j];
        if (!ee || !CARDS[ee.id]) { continue; }
        filled++;
        var cc = CARDS[ee.id];
        var pp = spread.positions[j];
        html += '<div class="read-item">' +
          '<div class="read-head">' +
            '<span class="read-pos">' + esc(pp[0]) + '</span>' +
            '<a class="read-card" href="./card.html?card=' + cc.id + '&from=spread" data-jump="' + spread.id + '">' +
              esc(cc.name) + ' · ' + (ee.rev ? "逆位" : "正位") +
            '</a>' +
          '</div>' +
          '<p class="read-what">这个位置在看：' + esc(pp[1]) + '</p>' +
          '<p class="read-text">' + esc(ee.rev ? cc.rev : cc.up) + '</p>' +
        '</div>';
      }

      if (!filled) {
        reading.hidden = true;
        reading.innerHTML = "";
        observeBox.hidden = true;
        observeBox.innerHTML = "";
        return;
      }

      reading.innerHTML = html;
      reading.hidden = false;
      var links = reading.querySelectorAll("[data-jump]");
      for (var k = 0; k < links.length; k++) {
        links[k].addEventListener("click", function () { rememberBack(spread.id); });
      }

      var entries2 = [];
      for (var m = 0; m < n; m++) {
        if (st.cards[m]) { entries2.push(st.cards[m]); }
      }
      var obs = observe(entries2);
      if (obs.length) {
        var listHtml = "";
        for (var q = 0; q < obs.length; q++) { listHtml += "<li>" + obs[q] + "</li>"; }
        observeBox.innerHTML = '<h3 class="observe-title">整体观察</h3><ul class="observe-list">' + listHtml + '</ul>';
        observeBox.hidden = false;
      } else {
        observeBox.hidden = true;
        observeBox.innerHTML = "";
      }
    }

    root.querySelector('[data-act="random"]').addEventListener("click", function () {
      var pool = T.cards.slice();
      if (n > pool.length) {
        // 牌不重复，牌位比一副牌还多时直接提示，不能抽出 undefined
        statusEl.textContent = "这个牌阵要 " + n + " 张牌，一副牌只有 " + pool.length + " 张，请减少问题或每题的张数。";
        return;
      }
      for (var i = pool.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = pool[i]; pool[i] = pool[j]; pool[j] = t;
      }
      st = { id: newPlayId(), cards: [], logId: "", keys: st.keys || [], qnotes: {}, title: st.title || "" };
      for (var k = 0; k < n; k++) {
        st.cards.push({ id: pool[k].id, rev: Math.random() < 0.5 });
      }
      // 换一局牌，解读文本框跟着清空
      for (var qid in slotNotes) { if (slotNotes.hasOwnProperty(qid)) { slotNotes[qid].value = ""; } }
      commit();
    });

    if (manualBtn) {
      manualBtn.addEventListener("click", function () {
        manual = !manual;
        manualBtn.setAttribute("aria-pressed", manual ? "true" : "false");
        manualBtn.textContent = manual ? "退出选牌" : "手动选牌";
        root.classList.toggle("is-manual", manual);
        if (!manual) { renderStatus(); }
      });
    }

    root.querySelector('[data-act="reset"]').addEventListener("click", function () {
      if (!confirm("清空这个牌阵？已经存进笔记的记录不会被删除。")) { return; }
      st = { id: newPlayId(), cards: [], logId: "", keys: st.keys || [], qnotes: {}, title: st.title || "" };
      for (var i = 0; i < n; i++) { st.cards.push(null); }
      for (var qid in slotNotes) { if (slotNotes.hasOwnProperty(qid)) { slotNotes[qid].value = ""; } }
      persistPlay();
      render();
      renderStatus();
      if (manual) {
        manual = false;
        manualBtn.setAttribute("aria-pressed", "false");
        manualBtn.textContent = "手动选牌";
        root.classList.remove("is-manual");
      }
    });

    // 先读回上次未完成的练习局，再建牌位（刷新、从牌解返回都靠它恢复）
    var savedPlay = loadPlay()[spreadId];
    if (savedPlay && savedPlay.cards) { st = savedPlay; }
    if (isCustom) {
      customCtl = setupCustomControls(root.closest(".spread-body") || root, function () { customChanged(true); });
    }
    buildSlots();
    if (isCustom) {
      // 牌组标题：属于这一局练习，跟着练习局走，存笔记时作为记录标题
      var titleInput = (root.closest(".spread-body") || root).querySelector('[data-role="custom-title"]');
      if (titleInput) {
        titleInput.value = st.title || "";
        titleInput.addEventListener("input", function () {
          st.title = titleInput.value;
          persistPlay();
        });
      }
    }
    render();
    renderStatus();
  }

  function restoreBack() {
    var raw = null;
    try { raw = sessionStorage.getItem(BACK_KEY); } catch (e) { return; }
    if (!raw) { return; }
    try { sessionStorage.removeItem(BACK_KEY); } catch (e) {}
    var b;
    try { b = JSON.parse(raw); } catch (e) { return; }
    if (!b || !b.sp) { return; }
    var root = document.querySelector('.spread-draw[data-spread="' + b.sp + '"]');
    if (!root) { return; }
    var d = root.closest ? root.closest("details") : null;
    if (d) { d.open = true; }
    var y = typeof b.y === "number" ? b.y : 0;
    var apply = function () {
      try { window.scrollTo(0, y); } catch (e) {}
    };
    var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
    raf(apply);
    setTimeout(apply, 120);
    setTimeout(apply, 320);
  }

  /* ---------------- 笔记页：牌阵记录 ---------------- */
  function initLogPage() {
    var listEl = document.getElementById("spread-log-list");
    var emptyEl = document.getElementById("spread-log-empty");
    if (!listEl) { return; }

    var timer = null;
    var managing = false;
    var manageBtn = document.getElementById("log-manage");
    var bulkBar = document.getElementById("log-bulk-bar");
    var pickAll = document.getElementById("log-pick-all");
    var bulkDel = document.getElementById("log-bulk-del");
    var bulkCancel = document.getElementById("log-bulk-cancel");

    function setManaging(on) {
      managing = on;
      listEl.classList.toggle("is-managing", on);
      if (bulkBar) { bulkBar.hidden = !on; }
      if (manageBtn) { manageBtn.textContent = on ? "完成管理" : "管理"; }
      if (pickAll) { pickAll.checked = false; }
      var boxes = listEl.querySelectorAll(".log-pick");
      for (var i = 0; i < boxes.length; i++) { boxes[i].checked = false; }
    }

    if (manageBtn) {
      manageBtn.addEventListener("click", function () { setManaging(!managing); });
    }
    if (bulkCancel) {
      bulkCancel.addEventListener("click", function () { setManaging(false); });
    }
    if (pickAll) {
      pickAll.addEventListener("change", function () {
        var boxes = listEl.querySelectorAll(".log-pick");
        for (var i = 0; i < boxes.length; i++) { boxes[i].checked = pickAll.checked; }
      });
    }
    if (bulkDel) {
      bulkDel.addEventListener("click", function () {
        var picked = [];
        var boxes = listEl.querySelectorAll(".log-pick:checked");
        for (var i = 0; i < boxes.length; i++) { picked.push(boxes[i].value); }
        if (!picked.length) { return; }
        if (!confirm("删除选中的 " + picked.length + " 条记录？删除后无法恢复。")) { return; }
        var keep = loadLog().filter(function (x) { return picked.indexOf(x.id) === -1; });
        saveLog(keep);
        render();
        if (manageBtn && !keep.length) { setManaging(false); }
      });
    }

    function render() {
      var data = loadLog().slice().sort(function (a, b) { return b.at - a.at; });
      listEl.innerHTML = "";
      if (!data.length) {
        emptyEl.hidden = false;
        return;
      }
      emptyEl.hidden = true;
      for (var i = 0; i < data.length; i++) {
        listEl.appendChild(buildItem(data[i]));
      }
    }

    function buildItem(rec) {
      var li = document.createElement("li");
      li.className = "log-item";
      li.id = "log-" + rec.id;
      li.setAttribute("data-id", rec.id);

      var head = document.createElement("button");
      head.type = "button";
      head.className = "log-head";
      head.setAttribute("aria-expanded", "false");

      var thumbs = "";
      var cards = rec.cards || [];
      for (var i = 0; i < cards.length; i++) {
        var c = CARDS[cards[i].id];
        if (!c) { continue; }
        thumbs += '<img class="log-thumb' + (cards[i].rev ? " is-rev" : "") + '" src="' + c.img +
          '" alt="' + esc(c.name) + (cards[i].rev ? "逆位" : "正位") + '" loading="lazy">';
      }
      var isCustomRec = rec.spreadId === "custom";
      var recTitle = String(rec.title || "").trim();
      head.innerHTML =
        '<span class="log-check"><input type="checkbox" class="log-pick" value="' + esc(rec.id) + '" aria-label="选择这条记录"></span>' +
        '<span class="log-main">' +
          '<span class="log-name">' + esc(recTitle || rec.spreadName || "牌阵") + '</span>' +
          (recTitle && isCustomRec ? '<span class="log-spread">自定义牌阵</span>' : "") +
          '<span class="log-time">' + fmt(rec.at) + '</span>' +
        '</span>' +
        '<span class="log-thumbs">' + thumbs + '</span>';

      var body = document.createElement("div");
      body.className = "log-body";
      body.hidden = true;

      var html = "";
      var rows = rec.reading || [];

      // 参考解读：牌位说明 + 手册牌义，自定义牌阵里统一放到最后，不抢自己写的解读
      function refRow(r) {
        return '<div class="read-item">' +
          '<div class="read-head">' +
            '<span class="read-pos">' + esc(r.pos) + '</span>' +
            '<a class="read-card" href="./card.html?card=' + r.id + '&from=notes&log=' + rec.id + '">' +
              esc(r.name) + ' · ' + (r.rev ? "逆位" : "正位") +
            '</a>' +
          '</div>' +
          '<p class="read-what">这个位置在看：' + esc(r.posDesc) + '</p>' +
          '<p class="read-text">' + esc(r.text) + '</p>' +
        '</div>';
      }
      function observeHtml() {
        if (!rec.observe || !rec.observe.length) { return ""; }
        var ol = "";
        for (var k = 0; k < rec.observe.length; k++) { ol += "<li>" + rec.observe[k] + "</li>"; }
        return '<div class="observe-box"><h4 class="observe-title">整体观察</h4><ul class="observe-list">' + ol + '</ul></div>';
      }

      if (isCustomRec) {
        // 顺序：标题 → 每个问题 + 抽到的牌 + 我的解读 → 补充记录 → 参考解读
        if (recTitle) { html += '<h3 class="log-title">' + esc(recTitle) + '</h3>'; }
        var groups = [], gmap = {};
        for (var gi = 0; gi < rows.length; gi++) {
          var gr = rows[gi];
          var gname = String(gr.pos || "").replace(/ · 第\d+张$/, "");
          var gk = gr.qid || gname || ("g" + gi);
          if (!gmap[gk]) {
            gmap[gk] = { name: gname || ("问题 " + (groups.length + 1)), cards: [], qnote: "" };
            groups.push(gmap[gk]);
          }
          gmap[gk].cards.push(gr);
          if (gr.qnote) { gmap[gk].qnote = gr.qnote; }
        }
        for (var gj = 0; gj < groups.length; gj++) {
          var g = groups[gj];
          html += '<div class="read-mine-item">' +
            '<div class="read-mine-q">' + esc(g.name) + '</div>' +
            '<div class="read-mine-cards">';
          for (var gc = 0; gc < g.cards.length; gc++) {
            var rc = g.cards[gc];
            html += '<a class="read-card" href="./card.html?card=' + rc.id + '&from=notes&log=' + rec.id + '">' +
              esc(rc.name) + ' · ' + (rc.rev ? "逆位" : "正位") + '</a>';
          }
          html += '</div>';
          if (g.qnote) {
            html += '<div class="read-qnote"><span class="read-qnote-label">我的解读</span><p>' + esc(g.qnote) + '</p></div>';
          }
          html += '</div>';
        }
        html += '<label class="log-note-label" for="ln-' + rec.id + '">补充记录</label>' +
          '<textarea class="log-note" id="ln-' + rec.id + '" placeholder="当时的心境、后续验证…"></textarea>';
        html += '<div class="read-ref"><h4 class="read-ref-title">参考解读</h4>';
        for (var j = 0; j < rows.length; j++) { html += refRow(rows[j]); }
        html += observeHtml() + '</div>';
      } else {
        for (var j2 = 0; j2 < rows.length; j2++) {
          var r = rows[j2];
          html += '<div class="read-item">' +
            '<div class="read-head">' +
              '<span class="read-pos">' + esc(r.pos) + '</span>' +
              '<a class="read-card" href="./card.html?card=' + r.id + '&from=notes&log=' + rec.id + '">' +
                esc(r.name) + ' · ' + (r.rev ? "逆位" : "正位") +
              '</a>' +
            '</div>' +
            '<p class="read-what">这个位置在看：' + esc(r.posDesc) + '</p>' +
            '<p class="read-text">' + esc(r.text) + '</p>';
          if (r.qnote) {
            html += '<div class="read-qnote"><span class="read-qnote-label">我的解读</span><p>' + esc(r.qnote) + '</p></div>';
          }
          html += '</div>';
        }
        html += observeHtml();
        html += '<label class="log-note-label" for="ln-' + rec.id + '">补充记录</label>' +
          '<textarea class="log-note" id="ln-' + rec.id + '" placeholder="当时的心境、后续验证…"></textarea>';
      }
      html += '<div class="btn-row"><button class="btn" type="button" data-act="del">删除这条记录</button></div>';
      body.innerHTML = html;
      body.querySelector(".log-note").value = rec.note || "";

      body.querySelector(".log-note").addEventListener("input", function () {
        var val = this.value;
        clearTimeout(timer);
        timer = setTimeout(function () {
          var list = loadLog();
          for (var i = 0; i < list.length; i++) {
            if (list[i].id === rec.id) {
              list[i].note = val;
              list[i].updated = Date.now();
            }
          }
          saveLog(list);
        }, 400);
      });

      body.querySelector('[data-act="del"]').addEventListener("click", function () {
        if (!confirm("删除这条牌阵记录？删除后无法恢复。")) { return; }
        saveLog(loadLog().filter(function (x) { return x.id !== rec.id; }));
        render();
      });

      var check = head.querySelector(".log-pick");
      if (check) {
        check.addEventListener("click", function (e) { e.stopPropagation(); });
      }
      head.addEventListener("click", function () {
        if (managing) {
          if (check) { check.checked = !check.checked; }
          return;
        }
        body.hidden = !body.hidden;
        head.setAttribute("aria-expanded", body.hidden ? "false" : "true");
      });

      li.appendChild(head);
      li.appendChild(body);
      return li;
    }

    render();

    // 从单牌详情「返回笔记」时，按 hash 自动展开对应记录并回到该位置
    (function () {
      var m = location.hash && location.hash.match(/^#log-(.+)$/);
      if (!m) { return; }
      var item = listEl.querySelector('[data-id="' + m[1] + '"]');
      if (!item) { return; }
      var body = item.querySelector(".log-body");
      var head = item.querySelector(".log-head");
      if (body) { body.hidden = false; }
      if (head) { head.setAttribute("aria-expanded", "true"); }
      setTimeout(function () { item.scrollIntoView({ block: "start" }); }, 60);
    })();
  }

  /* ---------------- 启动 ---------------- */
  var pageId = document.body.getAttribute("data-page-id");
  if (pageId === "spreads") { initSpreads(); }
  if (pageId === "notes") { initLogPage(); }
})();
