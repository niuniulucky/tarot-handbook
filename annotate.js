/* 全站文字标注：加粗 / 下划线 / 波浪线 / 多色荧光笔 / 可拖动便签批注
 * 数据：localStorage tarot.annot.v1
 * 结构：{ "page|hash|dup": { marks: [{id,start,end,type,color}], notes: [{id,text,color,bg,x,y}] } }
 * 说明：按「段落纯文本哈希」定位段落，内容小改也能接上；段落找不到就跳过，不删数据。
 */
(function () {
  var KEY = "tarot.annot.v1";
  var PAGE = (document.body && document.body.getAttribute("data-page-id")) || "unknown";
  var MAIN = document.getElementById("main-content");
  if (!MAIN) return;

  var COLORS = [
    { id: "yellow", label: "黄", hex: "#f6e27a" },
    { id: "green", label: "绿", hex: "#bfe3a8" },
    { id: "blue", label: "蓝", hex: "#a9d3f2" },
    { id: "pink", label: "粉", hex: "#f5c0cb" },
    { id: "orange", label: "橙", hex: "#f8cfa0" }
  ];
  var NOTE_BG = [
    { id: "transparent", label: "透明", hex: "transparent" },
    { id: "paper", label: "米黄", hex: "#f7efd9" },
    { id: "green", label: "浅绿", hex: "#e6f1dd" },
    { id: "blue", label: "浅蓝", hex: "#e2edf7" },
    { id: "pink", label: "浅粉", hex: "#f7e6ea" }
  ];

  /* ---------- 存储 ---------- */
  function readAll() {
    try {
      var raw = localStorage.getItem(KEY);
      var o = raw ? JSON.parse(raw) : {};
      return o && typeof o === "object" ? o : {};
    } catch (e) { return {}; }
  }
  function writeAll(o) {
    try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {}
  }
  function bucket(key) {
    var all = readAll();
    if (!all[key]) all[key] = { marks: [], notes: [] };
    if (!all[key].marks) all[key].marks = [];
    if (!all[key].notes) all[key].notes = [];
    return { all: all, data: all[key] };
  }
  function commit(all) { writeAll(all); }

  /* ---------- 段落定位 ---------- */
  function norm(t) { return (t || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim(); }
  function hash(t) {
    var h = 5381, i = t.length;
    while (i) h = (h * 33) ^ t.charCodeAt(--i);
    return (h >>> 0).toString(36);
  }

  var SKIP_SEL = ".spread-board, .spread-draw, .spread-slot, .picker, .lightbox, .annot-bar, .annot-dialog, .annot-note, .card-thumb, .card-img, .card-float, .site-nav, .tabbar, .skip-link";
  var BLOCK_TAGS = { P: 1, LI: 1, DT: 1, DD: 1, H1: 1, H2: 1, H3: 1, H4: 1, TD: 1, TH: 1, FIGCAPTION: 1, SPAN: 1, CAPTION: 1, LABEL: 1 };

  function collectTargets() {
    var out = [];
    var nodes = MAIN.querySelectorAll("p, li, dt, dd, h1, h2, h3, h4, td, th, figcaption, caption, label, .chapter-hint, .stage-desc, .stage-mood, .stage-hint, .gi-note, .core-text, .watch-text, .scene-text, .read-text");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.closest(SKIP_SEL)) continue;
      if (!el.textContent || norm(el.textContent).length < 4) continue;
      if (el.querySelector("input, textarea, button, img")) continue;
      out.push(el);
    }
    return out;
  }

  var targetMap = {}; // "page|hash" -> [el, el...]
  function buildMap() {
    targetMap = {};
    var list = collectTargets();
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      var k = PAGE + "|" + hash(norm(el.textContent));
      if (!targetMap[k]) targetMap[k] = [];
      targetMap[k].push(el);
      el.setAttribute("data-annot-hash", k);
      el.setAttribute("data-annot-dup", String(targetMap[k].length - 1));
    }
    return list;
  }

  function keyOf(el) {
    return el.getAttribute("data-annot-hash") + "|" + el.getAttribute("data-annot-dup");
  }
  function resolve(key) {
    var parts = key.split("|");
    var list = targetMap[parts[0] + "|" + parts[1]];
    if (!list) return null;
    return list[parseInt(parts[2], 10)] || null;
  }

  /* ---------- 文本偏移 ---------- */
  function textNodesOf(el) {
    var arr = [];
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (!n.nodeValue) return NodeFilter.FILTER_REJECT;
        if (n.parentNode && n.parentNode.classList && n.parentNode.classList.contains("annot-mark")) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    while (walker.nextNode()) arr.push(walker.currentNode);
    return arr;
  }

  function offsetIn(el, node, offset) {
    try {
      var r = document.createRange();
      r.selectNodeContents(el);
      r.setEnd(node, offset);
      return r.toString().length;
    } catch (e) { return 0; }
  }

  function totalLen(el) { return norm(el.textContent).length; }

  /* ---------- 渲染 ---------- */
  function unwrap(el) {
    var spans = el.querySelectorAll(".annot-mark");
    for (var i = spans.length - 1; i >= 0; i--) {
      var s = spans[i];
      var p = s.parentNode;
      while (s.firstChild) p.insertBefore(s.firstChild, s);
      p.removeChild(s);
    }
    if (el.normalize) el.normalize();
  }

  function renderMarks(el, marks) {
    unwrap(el);
    if (!marks || !marks.length) return;
    var nodes = textNodesOf(el);
    if (!nodes.length) return;

    // 每个文本节点在段落里的起始偏移
    var starts = [], acc = 0;
    for (var i = 0; i < nodes.length; i++) { starts.push(acc); acc += nodes[i].nodeValue.length; }

    for (var j = nodes.length - 1; j >= 0; j--) {
      var node = nodes[j];
      var base = starts[j];
      var len = node.nodeValue.length;
      var text = node.nodeValue;

      // 本节点内被哪些标注覆盖（裁剪到节点范围）
      var pieces = [];
      for (var m = 0; m < marks.length; m++) {
        var a = Math.max(marks[m].start - base, 0);
        var b = Math.min(marks[m].end - base, len);
        if (b > a) pieces.push({ a: a, b: b, mark: marks[m] });
      }
      if (!pieces.length) continue;

      // 用所有端点切成互不重叠的小段；每段只输出一次文字，覆盖它的标注合并成同一层
      var cuts = [0, len];
      for (var k = 0; k < pieces.length; k++) cuts.push(pieces[k].a, pieces[k].b);
      cuts.sort(function (x, y) { return x - y; });
      var uniq = [cuts[0]];
      for (var u = 1; u < cuts.length; u++) if (cuts[u] !== uniq[uniq.length - 1]) uniq.push(cuts[u]);

      var frag = document.createDocumentFragment();
      for (var p = 0; p < uniq.length - 1; p++) {
        var s0 = uniq[p], s1 = uniq[p + 1];
        if (s1 <= s0) continue;
        var owners = [];
        for (var q = 0; q < pieces.length; q++) {
          if (pieces[q].a <= s0 && pieces[q].b >= s1) owners.push(pieces[q].mark);
        }
        if (!owners.length) {
          frag.appendChild(document.createTextNode(text.slice(s0, s1)));
        } else {
          var span = document.createElement("span");
          span.className = clsOfMany(owners);
          span.textContent = text.slice(s0, s1);
          frag.appendChild(span);
        }
      }
      node.parentNode.replaceChild(frag, node);
    }
  }

  // 同一段文字可能同时带加粗 + 荧光等，类名合并；同类只留一个（存储层已保证同类不重叠）
  function clsOfMany(marks) {
    var c = "annot-mark";
    var bold = false, ul = false, wavy = false, hl = null, note = false;
    for (var i = 0; i < marks.length; i++) {
      var t = marks[i].type;
      if (t === "bold") bold = true;
      else if (t === "underline") ul = true;
      else if (t === "wavy") wavy = true;
      else if (t === "note") note = true;
      else if (t === "hl") hl = marks[i].color || "yellow";
    }
    if (bold) c += " annot-bold";
    if (ul) c += " annot-underline";
    if (wavy) c += " annot-wavy";
    if (note) c += " annot-note-mark";
    if (hl) c += " annot-hl annot-hl-" + hl;
    return c;
  }

  function renderAll() {
    var all = readAll();
    for (var key in all) {
      if (!Object.prototype.hasOwnProperty.call(all, key)) continue;
      if (key.split("|")[0] !== PAGE) continue;
      var el = resolve(key);
      if (!el) continue;
      renderMarks(el, all[key].marks || []);
      renderNotes(key, all[key].notes || []);
    }
  }

  /* ---------- 便签 ---------- */
  var noteLayer = null;
  function ensureLayer() {
    if (noteLayer) return noteLayer;
    noteLayer = document.createElement("div");
    noteLayer.className = "annot-note-layer";
    document.body.appendChild(noteLayer);
    return noteLayer;
  }

  function renderNotes(key, notes) {
    var layer = ensureLayer();
    var old = layer.querySelectorAll('[data-annot-key="' + cssEsc(key) + '"]');
    for (var i = 0; i < old.length; i++) old[i].remove();
    for (var j = 0; j < notes.length; j++) makeNoteEl(key, notes[j]);
  }

  function cssEsc(s) { return s.replace(/["\\]/g, "\\$&"); }

  function makeNoteEl(key, note) {
    var layer = ensureLayer();
    var el = document.createElement("div");
    el.className = "annot-note";
    el.setAttribute("data-annot-key", key);
    el.setAttribute("data-note-id", note.id);
    el.style.left = note.x + "px";
    el.style.top = note.y + "px";
    // 绝对定位元素在 0 尺寸的 noteLayer 里会按「最小可断词宽度」收缩，中文就变成一行一个字，
    // 所以必须给显式宽度，宽度可拖右下角手柄调整并持久化
    el.style.width = (note.w || (isNarrow() ? 148 : 172)) + "px";
    var bg = note.bg && note.bg !== "transparent" ? note.bg : "transparent";
    el.style.background = bg;
    if (bg === "transparent") el.classList.add("is-transparent");
    el.textContent = note.text;
    var del = document.createElement("button");
    del.className = "annot-note-del";
    del.type = "button";
    del.setAttribute("aria-label", "删除这条批注");
    del.textContent = "×";
    del.addEventListener("click", function (e) {
      e.stopPropagation();
      removeNote(key, note.id);
    });
    el.appendChild(del);
    var grip = document.createElement("div");
    grip.className = "annot-note-resize";
    grip.setAttribute("aria-hidden", "true");
    el.appendChild(grip);
    layer.appendChild(el);
    bindDrag(el, key, note);
    bindResize(el, key, note, grip);
    return el;
  }

  function removeNote(key, id) {
    var b = bucket(key);
    var gone = null;
    b.data.notes = b.data.notes.filter(function (n) {
      if (n.id === id) { gone = n; return false; }
      return true;
    });
    // 便签删掉，对应的文字标记也要一起消失，否则会留下没有归属的下划线
    if (gone && gone.markId) {
      b.data.marks = b.data.marks.filter(function (m) { return m.id !== gone.markId; });
    }
    if (!b.data.notes.length && !b.data.marks.length) delete b.all[key];
    commit(b.all);
    var target = resolve(key);
    if (target) renderMarks(target, b.data.marks);
    var el = noteLayer && noteLayer.querySelector('[data-note-id="' + id + '"]');
    if (el) el.remove();
  }

  function clampX(v, el) {
    var w = (el && el.offsetWidth) || 140;
    var docW = Math.max(document.documentElement.scrollWidth || 0, window.innerWidth || 0);
    return Math.max(4, Math.min(docW - w - 4, v));
  }
  function clampY(v, el) {
    var h = (el && el.offsetHeight) || 34;
    var docH = Math.max(document.documentElement.scrollHeight || 0, window.innerHeight || 0);
    return Math.max(4, Math.min(docH - h - 4, v));
  }

  function bindDrag(el, key, note) {
    var sx = 0, sy = 0, ox = 0, oy = 0, dragging = false, moved = false;
    el.addEventListener("pointerdown", function (e) {
      if (e.target.classList.contains("annot-note-del")) return;
      dragging = true; moved = false;
      sx = e.clientX; sy = e.clientY;
      ox = parseFloat(el.style.left) || 0; oy = parseFloat(el.style.top) || 0;
      el.setPointerCapture && el.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    el.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
      el.style.left = clampX(ox + dx, el) + "px";
      el.style.top = clampY(oy + dy, el) + "px";
    });
    el.addEventListener("pointerup", function (e) {
      if (!dragging) return;
      dragging = false;
      if (!moved) return;
      var nx = clampX(ox + (e.clientX - sx), el);
      var ny = clampY(oy + (e.clientY - sy), el);
      var b = bucket(key);
      for (var i = 0; i < b.data.notes.length; i++) {
        if (b.data.notes[i].id === note.id) { b.data.notes[i].x = nx; b.data.notes[i].y = ny; }
      }
      commit(b.all);
    });
  }

  function bindResize(el, key, note, grip) {
    var sx = 0, w0 = 0, resizing = false;
    function widthAt(clientX) {
      return Math.max(110, Math.min(340, w0 + (clientX - sx)));
    }
    grip.addEventListener("pointerdown", function (e) {
      e.stopPropagation();
      if (e.preventDefault) e.preventDefault();
      resizing = true;
      sx = e.clientX;
      w0 = el.offsetWidth || note.w || 168;
      grip.setPointerCapture && grip.setPointerCapture(e.pointerId);
    });
    grip.addEventListener("pointermove", function (e) {
      if (!resizing) return;
      el.style.width = widthAt(e.clientX) + "px";
    });
    grip.addEventListener("pointerup", function (e) {
      if (!resizing) return;
      resizing = false;
      var w = widthAt(e.clientX);
      note.w = w;
      el.style.width = w + "px";
      var b = bucket(key);
      for (var i = 0; i < b.data.notes.length; i++) {
        if (b.data.notes[i].id === note.id) b.data.notes[i].w = w;
      }
      commit(b.all);
    });
  }

  /* ---------- 工具条 ---------- */
  var bar = null, dialog = null;
  var pending = null; // { el, start, end, key }
  var pendingRect = null; // 选区矩形，对话框打开后选区可能失效，这里留一份
  var barBusyUntil = 0; // 在工具条上操作的缓冲期，避免选区被系统清掉时工具条跟着消失
  function isNarrow() { return window.innerWidth < 900; }

  function ensureBar() {
    if (bar) return bar;
    bar = document.createElement("div");
    bar.className = "annot-bar";
    bar.hidden = true;
    bar.innerHTML =
      '<button type="button" data-act="bold" title="加粗">B</button>' +
      '<button type="button" data-act="underline" title="下划线"><span class="u-mark">U</span></button>' +
      '<button type="button" data-act="wavy" title="波浪线"><span class="w-mark">W</span></button>' +
      '<button type="button" data-act="hl" title="荧光笔">荧光</button>' +
      '<button type="button" data-act="note" title="写批注">批注</button>' +
      '<button type="button" data-act="clear" title="清除标注">清除</button>';
    document.body.appendChild(bar);

    ensureColors();

    // 手机端选区会被系统选择菜单抢走，click 经常落空；统一在 pointerdown 里直接执行
    bar.addEventListener("pointerdown", function (e) {
      if (typeof e.button === "number" && e.button !== 0) return;
      var t = e.target.closest && e.target.closest("button");
      if (!t) return;
      if (e.preventDefault) e.preventDefault();
      barBusyUntil = Date.now() + 700;
      handleAct(t);
    });
    bar.addEventListener("click", function (e) {
      if (Date.now() < barBusyUntil) return;
      var t = e.target.closest && e.target.closest("button");
      if (!t) return;
      handleAct(t);
    });
    bar.addEventListener("touchstart", function (e) {
      if (e.target.closest && e.target.closest("button")) barBusyUntil = Date.now() + 700;
    }, { passive: true });
    return bar;
  }

  function handleAct(t) {
    if (t.classList.contains("annot-color")) {
      applyMark("hl", t.getAttribute("data-color"));
      hideColors();
      return;
    }
    var act = t.getAttribute("data-act");
    if (act === "hl") {
      var c = ensureColors();
      if (c.hidden) showColors(); else hideColors();
      return;
    }
    if (act === "note") { openDialog(); return; }
    if (act === "clear") { clearSelectionMarks(); return; }
    if (act) applyMark(act, null);
  }

  var colorPop = null;
  function ensureColors() {
    if (colorPop) return colorPop;
    colorPop = document.createElement("div");
    colorPop.className = "annot-colors";
    colorPop.hidden = true;
    colorPop.innerHTML = COLORS.map(function (c) {
      return '<button type="button" class="annot-color" data-color="' + c.id + '" style="--sw:' + c.hex + '" title="' + c.label + '色"></button>';
    }).join("");
    colorPop.addEventListener("pointerdown", function (e) {
      if (typeof e.button === "number" && e.button !== 0) return;
      var t = e.target.closest && e.target.closest("button");
      if (!t) return;
      if (e.preventDefault) e.preventDefault();
      barBusyUntil = Date.now() + 700;
      handleAct(t);
    });
    colorPop.addEventListener("click", function (e) {
      if (Date.now() < barBusyUntil) return;
      var t = e.target.closest && e.target.closest("button");
      if (!t) return;
      handleAct(t);
    });
    document.body.appendChild(colorPop);
    return colorPop;
  }
  function showColors() {
    var c = ensureColors();
    c.hidden = false;
    var br = bar ? bar.getBoundingClientRect() : { left: 0, right: 0, width: 0, top: 0, bottom: 0 };
    var w = c.offsetWidth || 220, h = c.offsetHeight || 38;
    var left = Math.max(8, Math.min(window.innerWidth - w - 8, (br.left + br.width / 2) - w / 2));
    var top;
    if (isNarrow()) {
      top = br.top - h - 8;              // 手机：工具条贴在底部，色板浮在它上方
      if (top < 8) top = br.bottom + 8;
    } else {
      top = br.bottom + 8;               // 桌面：工具条在选区上方，色板放在它下面
      if (top + h > window.innerHeight - 8) top = br.top - h - 8;
    }
    c.style.left = left + "px";
    c.style.top = Math.max(8, top) + "px";
  }
  function hideColors() {
    if (colorPop) colorPop.hidden = true;
  }

  function showBar(rect) {
    ensureBar();
    bar.hidden = false;
    if (isNarrow()) {
      // 手机上固定在底部 Tab Bar 上方，不跟随选区，绝不压住选中的字
      bar.classList.add("is-docked");
      bar.style.left = "";
      bar.style.top = "";
      return;
    }
    bar.classList.remove("is-docked");
    var w = bar.offsetWidth || 280;
    var h = bar.offsetHeight || 44;
    var left = Math.max(8, Math.min(window.innerWidth - w - 8, rect.left + rect.width / 2 - w / 2));
    var top = rect.top - h - 10;
    if (top < 8) top = 8; // 上方放不下就贴到视口顶部，不要盖住已选文字
    bar.style.left = left + "px";
    bar.style.top = top + "px";
  }
  function hideBar() {
    if (bar) bar.hidden = true;
  }

  /* ---------- 选区 ---------- */
  function currentSelection() {
    var sel = window.getSelection && window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
    var range = sel.getRangeAt(0);
    var startNode = range.startContainer, endNode = range.endContainer;
    if (!MAIN.contains(startNode) || !MAIN.contains(endNode)) return null;

    var el = startNode.nodeType === 3 ? startNode.parentNode : startNode;
    el = el.closest("p, li, dt, dd, h1, h2, h3, h4, td, th, figcaption, caption, label, .chapter-hint, .stage-desc, .stage-mood, .stage-hint, .gi-note, .core-text, .watch-text, .scene-text, .read-text");
    if (!el || el.closest(SKIP_SEL)) return null;
    if (!el.getAttribute("data-annot-hash")) return null;

    // 只支持同一段落内的选择
    if (!el.contains(endNode)) return null;

    var start = offsetIn(el, startNode, range.startOffset);
    var end = offsetIn(el, endNode, range.endOffset);
    if (end <= start) return null;
    if (norm(range.toString()).length < 1) return null;

    return { el: el, key: keyOf(el), start: start, end: end, range: range };
  }

  function dialogOpen() { return !!(dialog && !dialog.hidden); }

  function refreshBar() {
    // 对话框打开期间不动 pending：用户点输入框、点底色、点保存都会产生 mouseup/touchend，
    // 若此时按「选区已塌陷」清掉 pending，保存就会静默失败、便签永远不出现
    if (dialogOpen()) return;
    var info = currentSelection();
    if (!info) { hideBar(); pending = null; return; }
    pending = info;
    var rect = info.range.getBoundingClientRect();
    pendingRect = rect;
    showBar(rect);
  }

  function applyMark(type, color) {
    if (!pending) return;
    var b = bucket(pending.key);
    var id = "m" + Date.now() + "-" + Math.floor(Math.random() * 1000);
    // 同类（不管颜色）重叠时以最新为准：把旧标记的重叠部分切掉，非重叠部分保留
    var kept = [];
    for (var i = 0; i < b.data.marks.length; i++) {
      var m = b.data.marks[i];
      var overlap = m.type === type && m.start < pending.end && m.end > pending.start;
      if (!overlap) { kept.push(m); continue; }
      if (m.start < pending.start) kept.push({ id: m.id + "L", start: m.start, end: pending.start, type: m.type, color: m.color || null });
      if (m.end > pending.end) kept.push({ id: m.id + "R", start: pending.end, end: m.end, type: m.type, color: m.color || null });
    }
    b.data.marks = kept;
    b.data.marks.push({ id: id, start: pending.start, end: pending.end, type: type, color: color || null });
    b.data.marks.sort(function (x, y) { return x.start - y.start; });
    commit(b.all);
    renderMarks(pending.el, b.data.marks);
    hideBar();
    var sel = window.getSelection && window.getSelection();
    if (sel) sel.removeAllRanges();
    pending = null;
  }

  function clearSelectionMarks() {
    if (!pending) return;
    var b = bucket(pending.key);
    b.data.marks = b.data.marks.filter(function (m) {
      if (m.type === "note") return true; // 批注标记跟着便签走，不随「清除格式」消失
      return !(m.start < pending.end && m.end > pending.start);
    });
    if (!b.data.marks.length && !b.data.notes.length) delete b.all[pending.key];
    commit(b.all);
    renderMarks(pending.el, b.data.marks);
    hideBar();
    pending = null;
  }

  /* ---------- 批注对话框 ---------- */
  function ensureDialog() {
    if (dialog) return dialog;
    dialog = document.createElement("div");
    dialog.className = "annot-dialog";
    dialog.hidden = true;
    dialog.innerHTML =
      '<label class="annot-dialog-label" for="annot-text">写一条短批注</label>' +
      '<textarea id="annot-text" rows="3" maxlength="120" placeholder="比如：这张牌我抽到过三次，都跟换工作有关"></textarea>' +
      '<div class="annot-dialog-row"><span class="annot-dialog-hint">底色</span><div class="annot-bgs">' +
      NOTE_BG.map(function (b) {
        return '<button type="button" class="annot-bg" data-bg="' + b.hex + '" data-bgid="' + b.id + '" title="' + b.label + '"><span style="background:' + (b.hex === "transparent" ? "transparent" : b.hex) + '"></span></button>';
      }).join("") +
      '</div></div>' +
      '<div class="annot-dialog-actions"><button type="button" class="annot-cancel">取消</button><button type="button" class="annot-save">保存</button></div>';
    document.body.appendChild(dialog);

    dialog.querySelector(".annot-cancel").addEventListener("click", function () { dialog.hidden = true; });
    var bgBtns = dialog.querySelectorAll(".annot-bg");
    for (var i = 0; i < bgBtns.length; i++) {
      bgBtns[i].addEventListener("click", function () {
        for (var j = 0; j < bgBtns.length; j++) bgBtns[j].classList.remove("is-on");
        this.classList.add("is-on");
      });
    }
    dialog.querySelector(".annot-save").addEventListener("click", saveNote);
    return dialog;
  }

  function openDialog() {
    if (!pending) return;
    ensureDialog();
    dialog.hidden = false;
    dialog.querySelector("#annot-text").value = "";
    var btns = dialog.querySelectorAll(".annot-bg");
    for (var i = 0; i < btns.length; i++) btns[i].classList.remove("is-on");
    btns[1] && btns[1].classList.add("is-on"); // 默认米黄
    setTimeout(function () { dialog.querySelector("#annot-text").focus(); }, 30);
    hideBar();
  }

  function saveNote() {
    if (!pending) { dialog.hidden = true; return; }
    var text = dialog.querySelector("#annot-text").value.replace(/\s+/g, " ").trim();
    if (!text) { dialog.hidden = true; return; }
    var on = dialog.querySelector(".annot-bg.is-on");
    var bg = on ? on.getAttribute("data-bg") : "#f7efd9";

    // 选区矩形优先用唤起工具条时缓存的那份：手机键盘弹出、系统菜单都会把选区清掉
    var rect = pendingRect || (pending.range && pending.range.getBoundingClientRect());
    var hasRect = rect && (rect.width > 0 || rect.height > 0);
    var x, y;
    if (hasRect) {
      x = Math.min(window.scrollX + rect.right + 10, window.scrollX + window.innerWidth - 150);
      y = window.scrollY + rect.top - 4;
    } else {
      x = window.scrollX + Math.max(12, window.innerWidth / 2 - 70);
      y = window.scrollY + Math.max(90, window.innerHeight / 3);
    }

    var b = bucket(pending.key);
    var note = {
      id: "n" + Date.now() + "-" + Math.floor(Math.random() * 1000),
      text: text, bg: bg, x: clampX(x), y: clampY(y)
    };
    var key = pending.key, segEl = pending.el, s0 = pending.start, e0 = pending.end;
    // 给被批注的这段文字打一个标记，让人一眼看到批注对应哪几句
    var markId = "nm" + Date.now() + "-" + Math.floor(Math.random() * 1000);
    b.data.marks.push({ id: markId, start: s0, end: e0, type: "note", color: null });
    b.data.marks.sort(function (x, y) { return x.start - y.start; });
    note.markId = markId;
    b.data.notes.push(note);
    commit(b.all);
    renderMarks(segEl, b.data.marks);
    dialog.hidden = true;
    pending = null;
    var el = makeNoteEl(key, note);
    el.classList.add("is-new");
    setTimeout(function () { el.classList.remove("is-new"); }, 1600);
    // 便签落在视口外时滚过去，保证保存完能立刻看到
    var r = el.getBoundingClientRect();
    if (r.top < 0 || r.top > window.innerHeight - 60) {
      window.scrollTo({ top: Math.max(0, note.y - 80), behavior: "smooth" });
    }
  }

  /* ---------- 初始化 ---------- */
  function init() {
    buildMap();
    renderAll();

    var selTimer = null;

    document.addEventListener("mouseup", function () { setTimeout(refreshBar, 0); });
    document.addEventListener("touchend", function () { setTimeout(refreshBar, 80); });
    document.addEventListener("selectionchange", function () {
      if (Date.now() < barBusyUntil) return;
      var sel = window.getSelection && window.getSelection();
      if (sel && !sel.isCollapsed) {
        // 手机上长按选字、拖动选择手柄时只发 selectionchange，这里兜住
        if (selTimer) clearTimeout(selTimer);
        selTimer = setTimeout(function () { selTimer = null; refreshBar(); }, 200);
        return;
      }
      // 选区被系统清掉时留一点缓冲，避免手指刚落到按钮上工具条就没了
      setTimeout(function () {
        if (Date.now() < barBusyUntil || dialogOpen()) return;
        var s2 = window.getSelection && window.getSelection();
        if (!s2 || s2.isCollapsed) hideBar();
      }, 300);
    });
    document.addEventListener("pointerdown", function (e) {
      var inBar = bar && !bar.hidden && bar.contains(e.target);
      var inPop = colorPop && !colorPop.hidden && colorPop.contains(e.target);
      var inDialog = dialog && !dialog.hidden && dialog.contains(e.target);
      if (inBar || inPop || inDialog) return;
      if (bar && !bar.hidden) { hideBar(); pending = null; }
      hideColors();
    }, true);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { hideBar(); hideColors(); pending = null; if (dialog) dialog.hidden = true; }
    });
    window.addEventListener("resize", function () { hideBar(); hideColors(); });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  // 供其他脚本（如动态渲染的牌解页）在内容变化后重新挂载
  window.TAROT_ANNOT = { refresh: function () { buildMap(); renderAll(); } };
})();
