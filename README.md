# akshOS

a little desktop that runs in a browser tab. open the link, drag some windows around, scribble in paint, lose at snake. no installs, no login, nothing to sign up for.

![akshOS with the terminal, paint and snake open](screenshot.png)

**▶ [open akshOS](https://downbeatfoil.github.io/webos/)**

## what's inside

- windows you can drag, resize, minimise, maximise and stack, with a taskbar and a start menu
- a terminal that runs real commands — `help`, `open snake`, `theme mint`, `note`, and a couple of easter eggs worth finding
- paint, with a colour palette, brush sizes, an eraser and a save-to-png button
- sticky notes you drop anywhere by right-clicking the desktop, and they stay put between visits
- the usual desk stuff too: notepad, calculator, a file explorer and a clock
- snake, with a high score that sticks around
- six warm themes, and it remembers the one you picked

## quick start

it's just static files, so any web server does the job:

```bash
git clone https://github.com/Downbeatfoil/webos.git
cd webos
python -m http.server 8000
```

then open `http://localhost:8000`. no build step, no dependencies, no keys.

## how it works

the whole thing is one `index.html`, one `style.css` and one `app.js` in plain javascript. no framework, no bundler.

a small window manager keeps every open app in a map and hands out z-index on click, so the window you touched jumps to the front. dragging and resizing run on pointer events instead of mouse events, so a trackpad and a touchscreen both feel right. each app renders its own little chunk of dom into a window body, which is why adding paint was mostly writing paint and not fighting the plumbing.

anything worth keeping goes into localStorage: your notes, your sticky notes, the theme, the snake high score. close the tab, come back, and the desktop looks the way you left it.

the look is on purpose. flat panels, thick borders and hard drop shadows instead of the usual glassy blur, because i wanted it to feel like something a person drew rather than a default.

## credits

made by akshaj. the two typefaces are space grotesk and space mono from google fonts. everything else is hand-written html, css and vanilla js.
