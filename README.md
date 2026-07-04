# AkshOS 🪟

A tiny **operating system that runs in your browser** — draggable windows, a real terminal, a notepad, a calculator, a file explorer, Snake, and a wallpaper switcher. No installs, no accounts, no build step. Just open `index.html`.

Built by Akshaj for the [Hack Club Stardance](https://stardance.hackclub.com) **WebOS** mission.

**▶ Live: https://downbeatfoil.github.io/webos/**

![AkshOS screenshot](webos-demo.png)

## Features

- **Draggable, resizable windows** with minimize / maximize / close and a taskbar
- **Terminal** with real commands: `help`, `about`, `whoami`, `date`, `echo`, `ls`, `apps`, `open <app>`, `theme <name>`, `joke`, `clear` (with command history via ↑/↓)
- **Notepad** that autosaves to your browser (`localStorage`)
- **Calculator** — full arithmetic with a keypad
- **File explorer** with a little home folder
- **Clock** app + a live taskbar clock
- **🐍 Snake** — a built-in game that saves your high score
- **Theme switcher** — 6 wallpapers, remembered between visits (⚙️ Settings, or the 🎨 tray icon)
- A **Start menu** and double-click desktop icons

Original features beyond a basic windowing guide: the working terminal, the Snake game, notepad persistence, and the theme system.

## How it's built

Plain HTML + CSS + JavaScript, no frameworks or dependencies.

```
index.html   # boot screen, desktop, taskbar, start menu
style.css    # wallpapers (CSS variables), window chrome, per-app styles
app.js       # window manager + every app + themes + persistence
```

The window manager (`WM` in `app.js`) handles creating windows, dragging by the title bar (pointer events), resizing from the corner, focus/z-index, minimize, maximize, and the taskbar. Each app is an entry in the `APPS` registry that renders its own DOM into a window body.

## Run locally

It's fully static — no server needed. Either open `index.html` directly, or:

```bash
python -m http.server 8000   # then visit http://localhost:8000
```

## License

MIT
