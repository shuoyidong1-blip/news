// デスクトップを歩く猫。画面下端に置いた透明な帯ウィンドウの中で動き、猫の上以外はクリックを透過する。
const T = window.__TAURI__;
const win = T ? T.window.getCurrentWindow() : null;
const $ = (id) => document.getElementById(id);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const rnd = (a, b) => a + Math.random() * (b - a);
const CW = 100, STRIP_H = 190;

const el = $("cat"), bubble = $("bubble"), menu = $("menu");
let scale = 1, strip = { x: 0, y: 0 }, W = innerWidth;
const cat = { x: 0, y: 0, vy: 0, dir: 1, state: "sit", until: 0, target: 0, onArrive: null, mood: "" };
let talkUntil = 0, menuOpen = false, petCool = 0, hoverSince = 0;
const nowMs = () => performance.now();

// ---- 見た目 ----
function applyLook() {
  const img = load("cfg", {}).buddyImg;
  el.classList.toggle("custom", !!img);
  $("custom").hidden = !img;
  if (img) $("custom").src = img;
}
function draw() {
  el.style.transform = `translate(${cat.x}px, ${cat.y}px)`;
  el.classList.toggle("left", cat.dir < 0);
}
function setState(s, ms = 0) {
  el.classList.remove(cat.state);
  cat.state = s; cat.until = nowMs() + ms;
  el.classList.add(s);
}

// ---- 行動 ----
function nextIdle() {
  const r = Math.random();
  if (r < 0.35) walkTo(rnd(10, W - CW - 10), "walk");
  else if (r < 0.6) setState("sit", rnd(4000, 10000));
  else if (r < 0.72) setState("groom", rnd(2500, 5000));
  else if (r < 0.84) setState("stretch", 2400);
  else setState("sleep", rnd(20000, 60000));
}
function walkTo(x, mode = "walk", onArrive = null) {
  cat.target = Math.max(0, Math.min(W - CW, x));
  cat.dir = cat.target >= cat.x ? 1 : -1;
  cat.onArrive = onArrive;
  setState(mode);
}
let last = nowMs();
function tick() {
  const t = nowMs(), dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  const s = cat.state;
  if (s === "walk" || s === "run") {
    const sp = s === "run" ? 320 : 45, d = cat.target - cat.x;
    if (Math.abs(d) <= sp * dt) {
      cat.x = cat.target;
      const f = cat.onArrive; cat.onArrive = null;
      f ? f() : setState("sit", rnd(3000, 8000));
    } else cat.x += Math.sign(d) * sp * dt;
  } else if (s === "fall") {
    cat.vy += 1800 * dt; cat.y += cat.vy * dt;
    if (cat.y >= 0) { cat.y = 0; cat.vy = 0; setState("land", 400); }
  } else if (s !== "held" && t > cat.until) {
    if (s === "land") setState("sit", rnd(2000, 4000));
    else if (s === "talk" || s === "sad" || s === "happy" || s === "pet") setState("sit", rnd(3000, 6000));
    else nextIdle();
  }
  if (talkUntil && t > talkUntil) { bubble.hidden = true; talkUntil = 0; }
  draw();
  requestAnimationFrame(tick);
}

// まばたき
(function blink() {
  setTimeout(() => {
    if (!["sleep", "groom", "held"].includes(cat.state)) { el.classList.add("blink"); setTimeout(() => el.classList.remove("blink"), 140); }
    blink();
  }, rnd(2500, 6000));
})();

// ---- 話す ----
function showBubble(text, ms) {
  draw();
  bubble.textContent = text;
  bubble.hidden = false;
  bubble.style.left = "50%"; bubble.style.setProperty("--tail", "50%");
  // 画面端ではみ出さないよう寄せる
  const r = bubble.getBoundingClientRect();
  let shift = 0;
  if (r.left < 6) shift = 6 - r.left; else if (r.right > W - 6) shift = W - 6 - r.right;
  if (shift) { bubble.style.left = `calc(50% + ${shift}px)`; bubble.style.setProperty("--tail", `calc(50% - ${shift}px)`); }
  talkUntil = nowMs() + ms;
}
function react(mood, ms) {
  if (mood === "happy") setState("happy", 1600);
  else if (mood === "sad") setState("sad", ms);
  else setState("talk", Math.min(ms, 4000));
}
function onMsg(m) {
  if (!m || resting()) return;
  const ms = m.ms || 8000;
  const speakNow = () => { showBubble(m.text, ms); react(m.mood, ms); };
  let tx = null;
  if (m.x != null) tx = (m.x - strip.x) / scale - CW / 2;
  if (cat.state === "held" || cat.state === "fall") { speakNow(); return; }
  if (tx != null && Math.abs(tx - cat.x) > 30) {
    walkTo(tx, "run", () => { cat.dir = tx >= cat.x ? 1 : -1; speakNow(); });
  } else speakNow();
}
window.addEventListener("storage", (e) => {
  if (e.key === "catMsg") onMsg(load("catMsg", null));
  if (e.key === "cfg") applyLook();
});

// ---- 休ませる ----
const resting = () => Number(localStorage.getItem("catRestUntil") || 0) > Date.now();
async function rest(min) {
  localStorage.setItem("catRestUntil", String(Date.now() + min * 60000));
  closeMenu(); bubble.hidden = true;
  setState("sleep", 999999);
  if (win) { await win.setIgnoreCursorEvents(true).catch(() => {}); await win.hide().catch(() => {}); }
}
setInterval(async () => {
  if (!win || resting()) return;
  try { if (!(await win.isVisible())) { await win.show(); setState("stretch", 2400); } } catch {}
}, 20000);

// ---- マウス操作 ----
let drag = null;
el.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || e.target.closest("#menu")) return;
  el.setPointerCapture(e.pointerId);
  drag = { sx: e.clientX, sy: e.clientY, ox: cat.x, oy: cat.y, moved: false };
});
el.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
  if (!drag.moved && Math.hypot(dx, dy) < 5) return;
  if (!drag.moved) { drag.moved = true; bubble.hidden = true; closeMenu(); setState("held"); }
  cat.x = Math.max(0, Math.min(W - CW, drag.ox + dx));
  cat.y = Math.max(-(STRIP_H - 90), Math.min(0, drag.oy + dy));
});
el.addEventListener("pointerup", () => {
  if (!drag) return;
  const moved = drag.moved; drag = null;
  if (moved) { cat.vy = 0; setState(cat.y < -2 ? "fall" : "land", 400); return; }
  // クリック: 本体ウィンドウに「話して」と伝える
  localStorage.setItem("catPoke", String(Date.now()));
  if (cat.state === "sleep") setState("stretch", 2400);
});
el.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  bubble.hidden = true; menu.hidden = false; menuOpen = true;
  menu.classList.toggle("toLeft", cat.x + CW + 170 > W);
  clearTimeout(menu._t); menu._t = setTimeout(closeMenu, 6000);
});
function closeMenu() { menu.hidden = true; menuOpen = false; }
menu.addEventListener("click", (e) => {
  const a = e.target.dataset.act;
  if (!a) return;
  if (a === "talk") { closeMenu(); localStorage.setItem("catPoke", String(Date.now())); }
  else rest(Number(a.replace("rest", "")));
});

// ---- カーソル追従・クリック透過の切替(猫の上だけクリックを受ける) ----
let passThrough = null;
const eyes = el.querySelector(".eyes.open");
function onCursor(lx, ly) {
  const r = el.getBoundingClientRect();
  const m = menuOpen ? menu.getBoundingClientRect() : null;
  const inside = (lx >= r.left && lx <= r.right && ly >= r.top && ly <= r.bottom) ||
    (m && lx >= m.left - 4 && lx <= m.right + 4 && ly >= m.top - 4 && ly <= m.bottom + 4);
  if (win && passThrough !== !(inside || drag)) { passThrough = !(inside || drag); win.setIgnoreCursorEvents(passThrough).catch(() => {}); }
  // 目で追う
  const hx = r.left + (cat.dir > 0 ? 75 : 25), hy = r.top + 36;
  const dx = lx - hx, dy = ly - hy, d = Math.hypot(dx, dy) || 1;
  eyes.setAttribute("transform", `translate(${(dx / d) * 1.6 * cat.dir},${(dy / d) * 1.4})`);
  // 反応: 寝ていたら起きる / 歩いていたら止まって振り向く / なでると喜ぶ
  const t = nowMs();
  if (inside && !drag) {
    if (!hoverSince) hoverSince = t;
    if (cat.state === "sleep") setState("stretch", 2400);
    else if (cat.state === "walk") { cat.dir = dx >= 0 ? 1 : -1; setState("sit", 4000); }
    else if (t - hoverSince > 900 && t > petCool && ["sit", "groom"].includes(cat.state)) { setState("pet", 2200); petCool = t + 8000; }
  } else hoverSince = 0;
}
async function pollCursor() {
  if (win) {
    try { const p = await T.window.cursorPosition(); onCursor((p.x - strip.x) / scale, (p.y - strip.y) / scale); } catch {}
  }
  setTimeout(pollCursor, 80);
}
if (!win) document.addEventListener("mousemove", (e) => onCursor(e.clientX, e.clientY));

// ---- 配置: 主モニターの作業領域(タスクバーを除く)の下端に帯を置く ----
async function place() {
  if (!win) { W = innerWidth; return; }
  const m = await T.window.primaryMonitor();
  scale = m.scaleFactor;
  const wa = m.workArea || { position: m.position, size: { width: m.size.width, height: m.size.height - Math.round(48 * scale) } };
  const h = Math.round(STRIP_H * scale);
  strip = { x: wa.position.x, y: wa.position.y + wa.size.height - h };
  await win.setSize(new T.dpi.PhysicalSize(wa.size.width, h));
  await win.setPosition(new T.dpi.PhysicalPosition(strip.x, strip.y));
  W = wa.size.width / scale;
  passThrough = true;
  await win.setIgnoreCursorEvents(true);
  if (!resting()) await win.show();
}

(async () => {
  try { await place(); } catch (e) { console.error(e); W = innerWidth; }
  applyLook();
  cat.x = rnd(W * 0.3, W * 0.7);
  setState("stretch", 2400);
  requestAnimationFrame(tick);
  pollCursor();
})();
