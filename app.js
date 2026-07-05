/* ===========================================================================
   AkshOS — a tiny operating system for the browser.

   Everything is vanilla JS. Big pieces:
     - WindowManager: create / drag / resize / focus / minimize / maximize / close
     - APPS registry: each app renders its own DOM into a window body
     - Taskbar + Start menu + live clock + theme (wallpaper) switcher
     - Persistence via localStorage (theme + notepad contents)
   =========================================================================== */

(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const el = (tag, props = {}, ...kids) => {
    const node = Object.assign(document.createElement(tag), props);
    for (const k of kids) node.append(k);
    return node;
  };
  const store = {
    get: (k, d) => { try { const v = localStorage.getItem("akshos:" + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem("akshos:" + k, JSON.stringify(v)); } catch {} },
  };

  // -------------------------------------------------------------------------
  // Window manager
  // -------------------------------------------------------------------------
  const WM = {
    windows: new Map(), // id -> { win, taskBtn, app, minimized, maximized, prevRect }
    z: 10,
    nextOffset: 0,

    open(appId) {
      const app = APPS[appId];
      if (!app) return;
      // single instance: focus if already open
      if (this.windows.has(appId)) {
        const w = this.windows.get(appId);
        if (w.minimized) this.toggleMinimize(appId);
        this.focus(appId);
        return;
      }

      const body = el("div", { className: "win-body" });
      const resize = el("div", { className: "resize-handle" });
      const head = el("div", { className: "win-head" });
      const lights = el("div", { className: "win-lights" });
      const closeBtn = el("button", { className: "light close", title: "close", textContent: "✕" });
      const minBtn = el("button", { className: "light min", title: "minimize", textContent: "–" });
      const maxBtn = el("button", { className: "light max", title: "maximize", textContent: "▢" });
      lights.append(minBtn, maxBtn, closeBtn);
      const title = el("div", { className: "win-title" },
        el("span", { className: "wt-ico", textContent: app.icon }),
        el("span", { textContent: app.title }));
      head.append(lights, title);

      const win = el("div", { className: "window" });
      win.append(head, body, resize);

      // starting size + cascading position
      const w = app.width || 420, h = app.height || 320;
      const area = $("#desktop").getBoundingClientRect();
      const off = (this.nextOffset % 6) * 28;
      this.nextOffset++;
      win.style.width = w + "px";
      win.style.height = h + "px";
      win.style.left = Math.max(10, Math.min((area.width - w) / 2 + off - 60, area.width - w - 10)) + "px";
      win.style.top = Math.max(10, 40 + off) + "px";

      $("#windows").append(win);

      const rec = { win, app: appId, minimized: false, maximized: false, prevRect: null };
      this.windows.set(appId, rec);

      // taskbar button
      const taskBtn = el("button", { className: "task-btn" },
        el("span", { textContent: app.icon }),
        el("span", { textContent: app.title }));
      taskBtn.addEventListener("click", () => {
        const r = this.windows.get(appId);
        if (!r) return;
        if (r.minimized) { this.toggleMinimize(appId); }
        else if (this.topWindow() === appId) { this.toggleMinimize(appId); }
        else { this.focus(appId); }
      });
      $("#task-buttons").append(taskBtn);
      rec.taskBtn = taskBtn;

      // interactions
      closeBtn.addEventListener("click", (e) => { e.stopPropagation(); this.close(appId); });
      minBtn.addEventListener("click", (e) => { e.stopPropagation(); this.toggleMinimize(appId); });
      maxBtn.addEventListener("click", (e) => { e.stopPropagation(); this.toggleMaximize(appId); });
      head.addEventListener("dblclick", () => this.toggleMaximize(appId));
      win.addEventListener("pointerdown", () => this.focus(appId));

      this.makeDraggable(win, head, appId);
      this.makeResizable(win, resize, appId);

      // mount the app
      try { app.render(body, { close: () => this.close(appId), appId }); }
      catch (err) { body.append(el("div", { className: "app-pad", textContent: "App failed to load: " + err.message })); }

      this.focus(appId);
    },

    focus(appId) {
      const rec = this.windows.get(appId);
      if (!rec) return;
      rec.win.style.zIndex = ++this.z;
      for (const [id, r] of this.windows) r.taskBtn?.classList.toggle("active", id === appId);
    },

    topWindow() {
      let top = null, max = -1;
      for (const [id, r] of this.windows) {
        if (r.minimized) continue;
        const z = +r.win.style.zIndex || 0;
        if (z > max) { max = z; top = id; }
      }
      return top;
    },

    toggleMinimize(appId) {
      const rec = this.windows.get(appId);
      if (!rec) return;
      rec.minimized = !rec.minimized;
      rec.win.style.display = rec.minimized ? "none" : "flex";
      rec.taskBtn.classList.toggle("active", !rec.minimized);
      if (!rec.minimized) this.focus(appId);
    },

    toggleMaximize(appId) {
      const rec = this.windows.get(appId);
      if (!rec) return;
      const area = $("#desktop").getBoundingClientRect();
      if (!rec.maximized) {
        rec.prevRect = { left: rec.win.style.left, top: rec.win.style.top, width: rec.win.style.width, height: rec.win.style.height };
        rec.win.classList.add("maximized");
        rec.win.style.left = "0px";
        rec.win.style.top = "0px";
        rec.win.style.width = area.width + "px";
        rec.win.style.height = (area.height - 48) + "px"; // leave taskbar
        rec.maximized = true;
      } else {
        rec.win.classList.remove("maximized");
        Object.assign(rec.win.style, rec.prevRect);
        rec.maximized = false;
      }
      this.focus(appId);
    },

    close(appId) {
      const rec = this.windows.get(appId);
      if (!rec) return;
      rec.win.remove();
      rec.taskBtn.remove();
      this.windows.delete(appId);
    },

    makeDraggable(win, handle, appId) {
      let sx, sy, ox, oy, dragging = false;
      handle.addEventListener("pointerdown", (e) => {
        if (e.target.classList.contains("light")) return;
        const rec = this.windows.get(appId);
        if (rec?.maximized) this.toggleMaximize(appId);
        dragging = true;
        sx = e.clientX; sy = e.clientY;
        ox = win.offsetLeft; oy = win.offsetTop;
        handle.setPointerCapture(e.pointerId);
      });
      handle.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        const area = $("#desktop").getBoundingClientRect();
        let nx = ox + (e.clientX - sx);
        let ny = oy + (e.clientY - sy);
        nx = Math.max(-win.offsetWidth + 60, Math.min(nx, area.width - 60));
        ny = Math.max(0, Math.min(ny, area.height - 48));
        win.style.left = nx + "px";
        win.style.top = ny + "px";
      });
      handle.addEventListener("pointerup", () => { dragging = false; });
    },

    makeResizable(win, handle, appId) {
      let sx, sy, ow, oh, resizing = false;
      handle.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        resizing = true;
        sx = e.clientX; sy = e.clientY;
        ow = win.offsetWidth; oh = win.offsetHeight;
        handle.setPointerCapture(e.pointerId);
      });
      handle.addEventListener("pointermove", (e) => {
        if (!resizing) return;
        win.style.width = Math.max(240, ow + (e.clientX - sx)) + "px";
        win.style.height = Math.max(140, oh + (e.clientY - sy)) + "px";
      });
      handle.addEventListener("pointerup", () => { resizing = false; });
    },
  };

  // -------------------------------------------------------------------------
  // Apps
  // -------------------------------------------------------------------------
  const APPS = {
    terminal: {
      title: "terminal", icon: "⌨️", width: 520, height: 340,
      render(body) {
        const term = el("div", { className: "terminal" });
        const output = el("div");
        term.append(output);
        const inputRow = el("div", { className: "term-input-row" });
        const promptEl = el("span", { className: "prompt", textContent: "akshaj@akshos:~$" });
        const input = el("input", { autofocus: true, spellcheck: false });
        inputRow.append(promptEl, input);
        term.append(inputRow);
        body.append(term);
        term.addEventListener("click", () => input.focus());

        const print = (text = "", cls = "") => {
          output.append(el("div", { className: "line " + cls, textContent: text }));
          term.scrollTop = term.scrollHeight;
        };
        print("akshOS terminal. type 'help' to get started.");
        print("");

        const history = [];
        let hIdx = 0;

        const commands = {
          help: () => "commands: help, about, whoami, date, echo <text>, ls, open <app>, apps, note, theme <name>, joke, sudo, clear",
          about: () => "akshOS 1.0 — a little web desktop made by akshaj.",
          whoami: () => "akshaj",
          date: () => new Date().toString(),
          echo: (args) => args.join(" "),
          ls: () => "documents  pictures  projects  readme.txt  todo.txt",
          apps: () => Object.keys(APPS).join("  "),
          note: () => { newSticky(); return "dropped a sticky note on the desktop."; },
          sudo: () => "nice try — you're already root around here 🙂",
          open: (args) => {
            const id = (args[0] || "").toLowerCase();
            if (APPS[id]) { WM.open(id); return "Opening " + id + "…"; }
            return "No such app: " + (args[0] || "(none)") + ". Try 'apps'.";
          },
          theme: (args) => {
            const name = (args[0] || "").toLowerCase();
            const ok = setTheme(name);
            return ok ? "Theme set to " + name : "Themes: " + THEMES.map(t => t.id).join(", ");
          },
          joke: () => JOKES[Math.floor(Math.random() * JOKES.length)],
          clear: () => { output.replaceChildren(); return null; },
        };

        const run = (raw) => {
          const line = raw.trim();
          print(promptEl.textContent + " " + raw, "prompt");
          if (!line) return;
          history.push(line); hIdx = history.length;
          const [cmd, ...args] = line.split(/\s+/);
          const fn = commands[cmd.toLowerCase()];
          if (!fn) { print("command not found: " + cmd + " (try 'help')"); return; }
          const out = fn(args);
          if (out !== null && out !== undefined) print(out);
        };

        input.addEventListener("keydown", (e) => {
          if (e.key === "Enter") { run(input.value); input.value = ""; }
          else if (e.key === "ArrowUp") { if (hIdx > 0) input.value = history[--hIdx] || ""; e.preventDefault(); }
          else if (e.key === "ArrowDown") { if (hIdx < history.length) input.value = history[++hIdx] || ""; e.preventDefault(); }
        });
        setTimeout(() => input.focus(), 30);
      },
    },

    notepad: {
      title: "notepad", icon: "📝", width: 460, height: 340,
      render(body) {
        const wrap = el("div", { className: "notepad" });
        const ta = el("textarea", { spellcheck: false, placeholder: "Start typing… your notes autosave to this browser." });
        ta.value = store.get("notepad", "");
        const bar = el("div", { className: "np-bar", textContent: "Saved" });
        let t;
        ta.addEventListener("input", () => {
          bar.textContent = "Saving…";
          clearTimeout(t);
          t = setTimeout(() => { store.set("notepad", ta.value); bar.textContent = "Saved ✓  ·  " + ta.value.length + " chars"; }, 300);
        });
        wrap.append(ta, bar);
        body.append(wrap);
        setTimeout(() => ta.focus(), 30);
      },
    },

    calculator: {
      title: "calculator", icon: "🧮", width: 260, height: 340,
      render(body) {
        const wrap = el("div", { className: "calc" });
        const screen = el("div", { className: "calc-screen", textContent: "0" });
        const grid = el("div", { className: "calc-grid" });
        wrap.append(screen, grid);
        body.append(wrap);

        let cur = "0", prev = null, op = null, fresh = true;
        const render = () => { screen.textContent = cur.length > 12 ? (+cur).toPrecision(9) : cur; };
        const calc = () => {
          const a = parseFloat(prev), b = parseFloat(cur);
          let r = b;
          if (op === "+") r = a + b; else if (op === "−") r = a - b;
          else if (op === "×") r = a * b; else if (op === "÷") r = b === 0 ? NaN : a / b;
          return isNaN(r) ? "Error" : String(Math.round(r * 1e10) / 1e10);
        };
        const keys = [
          ["AC", "clr"], ["±", "neg"], ["%", "pct"], ["÷", "op"],
          ["7", ""], ["8", ""], ["9", ""], ["×", "op"],
          ["4", ""], ["5", ""], ["6", ""], ["−", "op"],
          ["1", ""], ["2", ""], ["3", ""], ["+", "op"],
          ["0", "wide"], [".", ""], ["=", "op"],
        ];
        for (const [label, kind] of keys) {
          const b = el("button", { textContent: label });
          if (kind === "op") b.classList.add("op");
          if (kind === "wide") b.classList.add("wide");
          b.addEventListener("click", () => {
            if (/[0-9]/.test(label)) { cur = fresh ? label : (cur === "0" ? label : cur + label); fresh = false; }
            else if (label === ".") { if (!cur.includes(".")) cur += "."; fresh = false; }
            else if (label === "AC") { cur = "0"; prev = null; op = null; fresh = true; }
            else if (label === "±") { cur = String(-parseFloat(cur)); }
            else if (label === "%") { cur = String(parseFloat(cur) / 100); }
            else if (["+", "−", "×", "÷"].includes(label)) {
              if (op && !fresh) { cur = calc(); }
              prev = cur; op = label; fresh = true;
            } else if (label === "=") {
              if (op) { cur = calc(); op = null; prev = null; fresh = true; }
            }
            render();
          });
          grid.append(b);
        }
      },
    },

    files: {
      title: "files", icon: "📁", width: 460, height: 320,
      render(body) {
        const items = [
          { icon: "📁", name: "Documents", open: () => WM.open("notepad") },
          { icon: "📁", name: "Pictures" },
          { icon: "📁", name: "Projects", open: () => window.open("https://github.com/Downbeatfoil", "_blank") },
          { icon: "📄", name: "readme.txt", open: () => alert("AkshOS — welcome! Everything here runs in your browser. No installs, no accounts.") },
          { icon: "📄", name: "todo.txt", open: () => WM.open("notepad") },
          { icon: "🧮", name: "calc", open: () => WM.open("calculator") },
          { icon: "🐍", name: "snake", open: () => WM.open("snake") },
        ];
        const wrap = el("div", { className: "files" });
        wrap.append(el("div", { className: "path", textContent: "📂 /home/akshaj" }));
        const grid = el("div", { className: "file-grid" });
        for (const it of items) {
          const node = el("div", { className: "file-item" },
            el("div", { className: "fi", textContent: it.icon }),
            el("div", { className: "fn", textContent: it.name }));
          node.addEventListener("dblclick", () => it.open?.());
          grid.append(node);
        }
        wrap.append(grid);
        body.append(wrap);
      },
    },

    settings: {
      title: "settings", icon: "⚙️", width: 380, height: 340,
      render(body) {
        const wrap = el("div", { className: "settings" });
        const section = el("div");
        section.append(el("h3", { textContent: "Wallpaper" }));
        const grid = el("div", { className: "theme-grid" });
        const paint = () => {
          grid.replaceChildren();
          for (const t of THEMES) {
            const sw = el("div", { className: "theme-swatch", textContent: t.label });
            sw.style.background = t.css;
            if (document.body.dataset.theme === t.id || (!document.body.dataset.theme && t.id === "sand")) sw.classList.add("active");
            sw.addEventListener("click", () => { setTheme(t.id); paint(); });
            grid.append(sw);
          }
        };
        paint();
        section.append(grid);
        wrap.append(section);

        const info = el("div");
        info.append(el("h3", { textContent: "About you" }));
        info.append(el("div", { className: "app-pad", style: "padding:0;color:var(--text-dim);font-size:13px",
          textContent: "Signed in as Akshaj · AkshOS 1.0 · your notes & wallpaper are saved in this browser." }));
        wrap.append(info);
        body.append(wrap);
      },
    },

    clock: {
      title: "clock", icon: "🕐", width: 300, height: 200,
      render(body) {
        const wrap = el("div", { className: "clock-app" });
        const time = el("div", { className: "clock-time" });
        const date = el("div", { className: "clock-date" });
        wrap.append(time, date);
        body.append(wrap);
        const tick = () => {
          const d = new Date();
          time.textContent = d.toLocaleTimeString();
          date.textContent = d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
        };
        tick();
        const iv = setInterval(tick, 1000);
        // stop ticking when the window closes
        const obs = new MutationObserver(() => { if (!document.body.contains(wrap)) { clearInterval(iv); obs.disconnect(); } });
        obs.observe($("#windows"), { childList: true, subtree: true });
      },
    },

    snake: {
      title: "snake", icon: "🐍", width: 360, height: 420,
      render(body) {
        const wrap = el("div", { className: "snake-wrap" });
        const info = el("div", { className: "snake-info" });
        const canvas = el("canvas", { width: 300, height: 300 });
        const hint = el("div", { className: "snake-info", textContent: "Arrow keys / WASD to move · click board to (re)start" });
        wrap.append(info, canvas, hint);
        body.append(wrap);

        const ctx = canvas.getContext("2d");
        const N = 15, S = canvas.width / N;
        let snake, dir, food, score, dead, iv, best = store.get("snake-best", 0);

        const place = () => {
          while (true) {
            const f = { x: (Math.random() * N) | 0, y: (Math.random() * N) | 0 };
            if (!snake.some(s => s.x === f.x && s.y === f.y)) return f;
          }
        };
        const reset = () => {
          snake = [{ x: 7, y: 7 }]; dir = { x: 1, y: 0 }; score = 0; dead = false; food = place();
          info.innerHTML = "Score: <b>0</b> · Best: <b>" + best + "</b>";
        };
        const draw = () => {
          ctx.fillStyle = "#0b0e15"; ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.fillStyle = "#ff5e8a"; ctx.fillRect(food.x * S + 2, food.y * S + 2, S - 4, S - 4);
          snake.forEach((s, i) => {
            ctx.fillStyle = i === 0 ? "#3ddc84" : "#2fae6a";
            ctx.fillRect(s.x * S + 1, s.y * S + 1, S - 2, S - 2);
          });
          if (dead) {
            ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = "#fff"; ctx.font = "20px system-ui"; ctx.textAlign = "center";
            ctx.fillText("Game over — click to retry", canvas.width / 2, canvas.height / 2);
          }
        };
        const step = () => {
          if (dead) return;
          const head = { x: (snake[0].x + dir.x + N) % N, y: (snake[0].y + dir.y + N) % N };
          if (snake.some(s => s.x === head.x && s.y === head.y)) {
            dead = true; best = Math.max(best, score); store.set("snake-best", best);
            info.innerHTML = "Score: <b>" + score + "</b> · Best: <b>" + best + "</b>";
            draw(); return;
          }
          snake.unshift(head);
          if (head.x === food.x && head.y === food.y) {
            score++; food = place();
            info.innerHTML = "Score: <b>" + score + "</b> · Best: <b>" + Math.max(best, score) + "</b>";
          } else snake.pop();
          draw();
        };
        const start = () => { reset(); clearInterval(iv); iv = setInterval(step, 110); draw(); };

        const keymap = {
          ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 }, ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
          w: { x: 0, y: -1 }, s: { x: 0, y: 1 }, a: { x: -1, y: 0 }, d: { x: 1, y: 0 },
        };
        const onKey = (e) => {
          const nd = keymap[e.key];
          if (!nd) return;
          if (nd.x === -dir.x && nd.y === -dir.y) return; // no 180s
          dir = nd; e.preventDefault();
        };
        canvas.tabIndex = 0;
        canvas.addEventListener("keydown", onKey);
        canvas.addEventListener("click", () => { canvas.focus(); start(); });
        wrap.addEventListener("pointerdown", () => canvas.focus());

        start();
        const obs = new MutationObserver(() => { if (!document.body.contains(wrap)) { clearInterval(iv); obs.disconnect(); } });
        obs.observe($("#windows"), { childList: true, subtree: true });
      },
    },

    paint: {
      title: "paint", icon: "🎨", width: 440, height: 380,
      render(body) {
        const wrap = el("div", { className: "paint" });
        const tools = el("div", { className: "paint-tools" });
        const swatches = el("div", { className: "paint-swatches" });
        const colors = ["#201d1a", "#ff5a3c", "#ffd23f", "#12897a", "#2f6fd6", "#7d4bd1", "#e84a8a", "#fffdf5"];
        let color = colors[0];
        for (const c of colors) {
          const sw = el("button", { className: "paint-swatch" + (c === color ? " active" : "") });
          sw.style.background = c;
          sw.addEventListener("click", () => {
            color = c; erasing = false;
            [...swatches.children].forEach(x => x.classList.remove("active"));
            sw.classList.add("active");
          });
          swatches.append(sw);
        }
        const size = el("input", { type: "range", min: 1, max: 40, value: 6, title: "brush size" });
        const eraseBtn = el("button", { className: "paint-btn", textContent: "eraser" });
        const clearBtn = el("button", { className: "paint-btn", textContent: "clear" });
        const saveBtn = el("button", { className: "paint-btn", textContent: "save png" });
        tools.append(swatches, size, eraseBtn, clearBtn, saveBtn);
        const canvas = el("canvas", { width: 420, height: 300 });
        wrap.append(tools, canvas);
        body.append(wrap);

        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fffdf5"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.lineCap = "round"; ctx.lineJoin = "round";
        let drawing = false, erasing = false, last = null;

        // keep the drawing buffer sized to the element so strokes land under the cursor
        const fit = () => {
          const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const r = canvas.getBoundingClientRect();
          if (r.width && r.height && (canvas.width !== (r.width | 0) || canvas.height !== (r.height | 0))) {
            const tmp = document.createElement("canvas");
            tmp.width = canvas.width; tmp.height = canvas.height;
            tmp.getContext("2d").putImageData(snap, 0, 0);
            canvas.width = r.width | 0; canvas.height = r.height | 0;
            ctx.fillStyle = "#fffdf5"; ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(tmp, 0, 0);
            ctx.lineCap = "round"; ctx.lineJoin = "round";
          }
        };
        const pos = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
        canvas.addEventListener("pointerdown", (e) => { fit(); drawing = true; last = pos(e); canvas.setPointerCapture(e.pointerId); });
        canvas.addEventListener("pointermove", (e) => {
          if (!drawing) return;
          const p = pos(e);
          ctx.strokeStyle = erasing ? "#fffdf5" : color;
          ctx.lineWidth = +size.value * (erasing ? 2 : 1);
          ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
          last = p;
        });
        canvas.addEventListener("pointerup", () => { drawing = false; });
        eraseBtn.addEventListener("click", () => { erasing = !erasing; eraseBtn.textContent = erasing ? "drawing" : "eraser"; });
        clearBtn.addEventListener("click", () => { ctx.fillStyle = "#fffdf5"; ctx.fillRect(0, 0, canvas.width, canvas.height); });
        saveBtn.addEventListener("click", () => {
          const a = el("a", { href: canvas.toDataURL("image/png"), download: "akshos-doodle.png" });
          a.click();
        });
        setTimeout(fit, 40);
      },
    },

    about: {
      title: "about akshOS", icon: "ℹ️", width: 450, height: 360,
      render(body) {
        const wrap = el("div", { className: "about" });
        wrap.innerHTML = `
          <h2>🖥️ akshOS <span class="muted">1.0</span></h2>
          <div class="muted">a little desktop that lives in a browser tab. no installs, no logins.</div>
          <ul>
            <li>windows you can drag, resize, minimise and maximise</li>
            <li>a terminal that actually runs commands — try <code>help</code></li>
            <li>notepad, calculator, a file explorer and a clock</li>
            <li>🎨 paint and 🐍 snake to mess around with</li>
            <li>right-click the desktop to drop a sticky note anywhere</li>
            <li>six warm themes (⚙️ settings, or the 🎨 button in the tray)</li>
          </ul>
          <p style="margin-top:12px" class="muted">
            made by akshaj. living on <a href="https://downbeatfoil.github.io/webos/" target="_blank" rel="noopener">the web</a>,
            code on <a href="https://github.com/Downbeatfoil/webos" target="_blank" rel="noopener">github</a>.
          </p>`;
        body.append(wrap);
      },
    },
  };

  // -------------------------------------------------------------------------
  // Themes
  // -------------------------------------------------------------------------
  const THEMES = [
    { id: "sand", label: "sand", css: "#e7d3ad" },
    { id: "mint", label: "mint", css: "#bfe3cf" },
    { id: "tomato", label: "tomato", css: "#f4b4a3" },
    { id: "grape", label: "grape", css: "#d6c6ec" },
    { id: "sky", label: "sky", css: "#b9d6ef" },
    { id: "noir", label: "noir", css: "#cbc7bd" },
  ];
  function setTheme(id) {
    const t = THEMES.find(x => x.id === id);
    if (!t) return false;
    if (id === "sand") delete document.body.dataset.theme; else document.body.dataset.theme = id;
    store.set("theme", id);
    return true;
  }

  const JOKES = [
    "Why do programmers prefer dark mode? Because light attracts bugs.",
    "There are only 10 kinds of people: those who read binary and those who don't.",
    "A byte walks into a bar. The bartender asks, 'Are you okay?' 'No, I'm just feeling a bit off.'",
    "Why did the web developer leave the restaurant? Too much table markup.",
  ];

  // -------------------------------------------------------------------------
  // Desktop icons + start menu + taskbar
  // -------------------------------------------------------------------------
  const DESKTOP_APPS = ["terminal", "notepad", "calculator", "paint", "files", "snake", "settings"];

  function buildDesktopIcons() {
    const wrap = $("#desktop-icons");
    for (const id of DESKTOP_APPS) {
      const app = APPS[id];
      const icon = el("div", { className: "desk-icon", tabIndex: 0 },
        el("div", { className: "ico", textContent: app.icon }),
        el("div", { className: "lbl", textContent: app.title }));
      icon.addEventListener("dblclick", () => WM.open(id));
      icon.addEventListener("keydown", (e) => { if (e.key === "Enter") WM.open(id); });
      wrap.append(icon);
    }
  }

  function buildStartMenu() {
    const wrap = $("#start-apps");
    for (const id of Object.keys(APPS)) {
      if (id === "about") continue;
      const app = APPS[id];
      const b = el("button", { className: "start-app" },
        el("span", { className: "ico", textContent: app.icon }),
        el("span", { textContent: app.title }));
      b.addEventListener("click", () => { WM.open(id); toggleStart(false); });
      wrap.append(b);
    }
    $(".start-power").addEventListener("click", () => { WM.open("about"); toggleStart(false); });
  }

  let startOpen = false;
  function toggleStart(force) {
    startOpen = force === undefined ? !startOpen : force;
    $("#start-menu").hidden = !startOpen;
  }

  function wireChrome() {
    $("#start-btn").addEventListener("click", (e) => { e.stopPropagation(); toggleStart(); });
    document.addEventListener("click", (e) => {
      if (startOpen && !$("#start-menu").contains(e.target) && e.target !== $("#start-btn") && !$("#start-btn").contains(e.target)) {
        toggleStart(false);
      }
    });
    $("#tray-theme").addEventListener("click", () => {
      const cur = document.body.dataset.theme || "sand";
      const idx = THEMES.findIndex(t => t.id === cur);
      setTheme(THEMES[(idx + 1) % THEMES.length].id);
    });

    // live clock
    const clock = $("#clock");
    const tick = () => { clock.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); };
    tick(); setInterval(tick, 1000);
  }

  // -------------------------------------------------------------------------
  // Boot
  // -------------------------------------------------------------------------
  // -------------------------------------------------------------------------
  // Sticky notes — little draggable notes that live on the desktop and persist.
  // -------------------------------------------------------------------------
  const STICKY_COLORS = ["#fff7a8", "#b8f2c9", "#ffd0d6", "#cfe3ff", "#ffe1b0"];

  function saveStickies() {
    const notes = [...document.querySelectorAll(".sticky")].map((s) => ({
      x: parseInt(s.style.left, 10), y: parseInt(s.style.top, 10),
      color: s.style.background, text: s.querySelector("textarea").value,
    }));
    store.set("stickies", notes);
  }

  function renderSticky(data) {
    const note = el("div", { className: "sticky" });
    note.style.left = (data.x ?? 140) + "px";
    note.style.top = (data.y ?? 120) + "px";
    note.style.background = data.color || STICKY_COLORS[0];
    const head = el("div", { className: "sticky-head" });
    const x = el("button", { className: "sticky-x", textContent: "✕", title: "delete note" });
    head.append(x);
    const ta = el("textarea", { placeholder: "note to self…" });
    ta.value = data.text || "";
    note.append(head, ta);
    $("#desktop").append(note);

    let sx, sy, ox, oy, drag = false;
    head.addEventListener("pointerdown", (e) => {
      drag = true; sx = e.clientX; sy = e.clientY; ox = note.offsetLeft; oy = note.offsetTop;
      head.setPointerCapture(e.pointerId);
    });
    head.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const area = $("#desktop").getBoundingClientRect();
      note.style.left = Math.max(0, Math.min(ox + (e.clientX - sx), area.width - 60)) + "px";
      note.style.top = Math.max(0, Math.min(oy + (e.clientY - sy), area.height - 60)) + "px";
    });
    head.addEventListener("pointerup", () => { drag = false; saveStickies(); });
    let t;
    ta.addEventListener("input", () => { clearTimeout(t); t = setTimeout(saveStickies, 300); });
    x.addEventListener("click", () => { note.remove(); saveStickies(); });
    return note;
  }

  function newSticky(x, y) {
    renderSticky({ x, y, color: STICKY_COLORS[Math.floor(Math.random() * STICKY_COLORS.length)] });
    saveStickies();
  }

  function loadStickies() { store.get("stickies", []).forEach(renderSticky); }

  // -------------------------------------------------------------------------
  // Right-click context menu on the desktop
  // -------------------------------------------------------------------------
  function buildContextMenu() {
    const desktop = $("#desktop");
    let menu = null;
    const close = () => { if (menu) { menu.remove(); menu = null; } };

    desktop.addEventListener("contextmenu", (e) => {
      if (e.target.closest(".window, .sticky, #taskbar, #start-menu")) return;
      e.preventDefault();
      close();
      menu = el("div", { className: "context-menu" });
      const items = [
        ["🗒️", "new sticky note", () => newSticky(e.clientX - 20, e.clientY - 10)],
        ["🎨", "next wallpaper", () => $("#tray-theme").click()],
        ["sep"],
        ["⌨️", "open terminal", () => WM.open("terminal")],
        ["ℹ️", "about akshOS", () => WM.open("about")],
      ];
      for (const it of items) {
        if (it[0] === "sep") { menu.append(el("div", { className: "ctx-sep" })); continue; }
        const [ico, label, fn] = it;
        const row = el("div", { className: "ctx-item" },
          el("span", { textContent: ico }), el("span", { textContent: label }));
        row.addEventListener("click", () => { fn(); close(); });
        menu.append(row);
      }
      const area = desktop.getBoundingClientRect();
      menu.style.left = Math.min(e.clientX, area.width - 210) + "px";
      menu.style.top = Math.min(e.clientY, area.height - 220) + "px";
      desktop.append(menu);
    });

    document.addEventListener("pointerdown", (e) => { if (menu && !menu.contains(e.target)) close(); });
  }

  function showLock() {
    const lock = $("#lock");
    lock.hidden = false;
    const timeEl = $("#lock-time"), dateEl = $("#lock-date");
    const tick = () => {
      const d = new Date();
      timeEl.textContent = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      dateEl.textContent = d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
    };
    tick();
    const iv = setInterval(tick, 1000);

    const unlock = () => {
      clearInterval(iv);
      document.removeEventListener("keydown", onKey);
      lock.style.opacity = "0";
      lock.style.transition = "opacity .35s";
      setTimeout(() => { lock.hidden = true; $("#desktop").hidden = false; WM.open("about"); }, 350);
    };
    const onKey = (e) => { if (e.key === "Enter" || e.key === " ") unlock(); };
    $("#lock-enter").addEventListener("click", unlock);
    document.addEventListener("keydown", onKey);
  }

  function boot() {
    setTheme(store.get("theme", "sand"));
    buildDesktopIcons();
    buildStartMenu();
    buildContextMenu();
    loadStickies();
    wireChrome();
    setTimeout(() => {
      $("#boot").style.opacity = "0";
      $("#boot").style.transition = "opacity .4s";
      setTimeout(() => { $("#boot").hidden = true; showLock(); }, 400);
    }, 1900);
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
