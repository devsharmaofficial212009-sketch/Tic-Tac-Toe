(() => {
'use strict';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const WINS = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const X_SVG = '<svg viewBox="0 0 100 100" class="mark x"><line x1="22" y1="22" x2="78" y2="78"/><line x1="78" y1="22" x2="22" y2="78"/></svg>';
const O_SVG = '<svg viewBox="0 0 100 100" class="mark o"><circle cx="50" cy="50" r="30"/></svg>';

const st = {
  mode: 'pvp', diff: 'medium', cfg: '',
  board: Array(9).fill(null), turn: 'X', over: false, busy: false,
  sound: true, scores: { X: 0, O: 0, D: 0 },
  theme: 'dark', history: [], win: null,
  pn: { X: '', O: '' }, names: { X: 'Player X', O: 'Player O' }
};
let aiTimer, modalTimer;

/* ---------- Storage (safe if blocked) ---------- */
function save() {
  try { localStorage.setItem('tttArena', JSON.stringify({ scores: st.scores, sound: st.sound, cfg: st.cfg, theme: st.theme, pn: st.pn, history: st.history })); } catch (e) {}
}
function load() {
  try {
    const d = JSON.parse(localStorage.getItem('tttArena'));
    if (d) { st.scores = d.scores || st.scores; st.sound = d.sound !== false; st.cfg = d.cfg || '';
      st.theme = d.theme === 'light' ? 'light' : 'dark';
      st.pn = { X: clean(d.pn && d.pn.X), O: clean(d.pn && d.pn.O) };
      st.history = Array.isArray(d.history) ? d.history.slice(0, 30) : []; }
  } catch (e) {}
}

/* ---------- Sound ---------- */
let ac;
function tone(freq, dur = .12, type = 'sine', delay = 0, vol = .07) {
  if (!st.sound) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + delay;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(t); o.stop(t + dur);
  } catch (e) {}
}
const sfx = {
  x: () => tone(540, .12, 'triangle'),
  o: () => tone(380, .12, 'triangle'),
  ui: () => tone(720, .06, 'sine', 0, .05),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .22, 'square', i * .11, .045)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, .26, 'sawtooth', i * .14, .04)),
  draw: () => { tone(330, .2); tone(330, .26, 'sine', .22); }
};
function renderSound() {
  const b = $('#soundBtn');
  b.textContent = st.sound ? '🔊' : '🔇';
  b.setAttribute('aria-pressed', st.sound);
  b.setAttribute('aria-label', st.sound ? 'Turn sound off' : 'Turn sound on');
}

/* ---------- Board ---------- */
const boardEl = $('#board');
for (let i = 0; i < 9; i++) {
  const b = document.createElement('button');
  b.className = 'cell';
  b.setAttribute('aria-label', 'Cell ' + (i + 1));
  b.addEventListener('click', () => { if (!st.busy && !st.over) play(i); });
  boardEl.appendChild(b);
}
const cells = [...boardEl.querySelectorAll('.cell')];

const winner = b => {
  for (const l of WINS) if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[0]] === b[l[2]]) return { p: b[l[0]], line: l };
  return null;
};
const full = b => b.every(Boolean);

/* ---------- Game flow ---------- */
function play(i) {
  if (st.over || st.board[i]) return;
  const p = st.turn;
  st.board[i] = p;
  const c = cells[i];
  c.innerHTML = p === 'X' ? X_SVG : O_SVG;
  c.classList.add(p.toLowerCase());
  c.disabled = true;
  c.setAttribute('aria-label', `Cell ${i + 1}, ${p}`);
  sfx[p.toLowerCase()]();

  const w = winner(st.board);
  if (w) return finish(w);
  if (full(st.board)) return finish(null);

  st.turn = p === 'X' ? 'O' : 'X';
  updateStatus();
  if (st.mode === 'cpu' && st.turn === 'O') {
    st.busy = true;
    aiTimer = setTimeout(() => { st.busy = false; if (!st.over) play(aiMove()); }, 450 + Math.random() * 300);
  }
}

function finish(w) {
  st.over = true; st.busy = false;
  if (w) {
    st.scores[w.p]++;
    cells.forEach((c, i) => c.classList.add(w.line.includes(i) ? 'win' : 'dim'));
  } else st.scores.D++;
  cells.forEach(c => c.disabled = true);
  addHistory(w);
  $('#modal').dataset.res = w ? w.p : 'D';
  if (w) { st.win = w; drawStrike(w); confetti(); }
  save(); renderScores();

  let title, text, icon;
  if (!w) { title = "It's a Draw!"; text = 'Nobody wins this round.'; icon = '🤝'; sfx.draw(); }
  else if (st.mode === 'cpu') {
    if (w.p === 'X') { title = st.names.X === 'You' ? 'You Win!' : st.names.X + ' Wins!'; text = 'Great move, champion.'; icon = '🏆'; sfx.win(); }
    else { title = 'Computer Wins'; text = 'Better luck next round.'; icon = '🤖'; sfx.lose(); }
  } else { title = `${st.names[w.p]} Wins!`; text = 'Victory is yours.'; icon = '🏆'; sfx.win(); }

  $('#status').textContent = title;
  modalTimer = setTimeout(() => {
    $('#modalIcon').textContent = icon;
    $('#modalTitle').textContent = title;
    $('#modalText').textContent = text;
    $('#modalStats').textContent = `${st.names.X} ${st.scores.X} – ${st.scores.O} ${st.names.O}, ${st.scores.D} draw${st.scores.D === 1 ? '' : 's'}`;
    $('#modal').classList.add('show');
    $('#modal').setAttribute('aria-hidden', 'false');
    $('#againBtn').focus();
  }, 900);
}

function newRound() {
  clearTimeout(aiTimer); clearTimeout(modalTimer);
  hideModal(); clearStrike(); stopConfetti();
  st.board = Array(9).fill(null);
  st.turn = 'X'; st.over = false; st.busy = false;
  cells.forEach((c, i) => {
    c.innerHTML = ''; c.className = 'cell'; c.disabled = false;
    c.setAttribute('aria-label', 'Cell ' + (i + 1));
  });
  updateStatus();
}

function hideModal() {
  $('#modal').classList.remove('show');
  $('#modal').setAttribute('aria-hidden', 'true');
}

/* ---------- Status & scores ---------- */
function updateStatus() {
  const cpu = st.mode === 'cpu';
  $('#status').textContent = cpu
    ? (st.turn === 'X' ? `${st.names.X}, your turn` : 'Computer is thinking…')
    : `${st.names[st.turn]}'s turn`;
  $('#scoreX').classList.toggle('active', st.turn === 'X' && !st.over);
  $('#scoreO').classList.toggle('active', st.turn === 'O' && !st.over);
}
function renderScores() {
  $('#numX').textContent = st.scores.X;
  $('#numO').textContent = st.scores.O;
  $('#numD').textContent = st.scores.D;
}
function renderLabels() {
  $('#lblX').textContent = st.names.X + ' (X)';
  $('#lblO').textContent = st.names.O + ' (O)';
}

/* ---------- AI ---------- */
function aiMove() {
  const b = st.board;
  const empty = b.map((v, i) => v ? null : i).filter(v => v !== null);
  const rnd = a => a[Math.floor(Math.random() * a.length)];

  if (st.diff === 'easy') return rnd(empty);

  if (st.diff === 'medium') {
    if (Math.random() < .25) return rnd(empty);           // occasional slip
    const find = p => empty.find(i => { const t = b.slice(); t[i] = p; return winner(t); });
    const m = find('O') ?? find('X');
    if (m !== undefined) return m;
    if (!b[4]) return 4;
    const corners = [0, 2, 6, 8].filter(i => !b[i]);
    return corners.length ? rnd(corners) : rnd(empty);
  }

  // Hard: full minimax with alpha-beta pruning (unbeatable)
  let best = -Infinity, moves = [];
  for (const i of empty) {
    const t = b.slice(); t[i] = 'O';
    const s = minimax(t, 'X', 1, -Infinity, Infinity);
    if (s > best) { best = s; moves = [i]; } else if (s === best) moves.push(i);
  }
  return rnd(moves);
}

function minimax(b, turn, depth, alpha, beta) {
  const w = winner(b);
  if (w) return w.p === 'O' ? 10 - depth : depth - 10;
  if (full(b)) return 0;
  let best = turn === 'O' ? -Infinity : Infinity;
  for (let i = 0; i < 9; i++) {
    if (b[i]) continue;
    b[i] = turn;
    const s = minimax(b, turn === 'O' ? 'X' : 'O', depth + 1, alpha, beta);
    b[i] = null;
    if (turn === 'O') { best = Math.max(best, s); alpha = Math.max(alpha, s); }
    else { best = Math.min(best, s); beta = Math.min(beta, s); }
    if (beta <= alpha) break;
  }
  return best;
}

/* ---------- Screens & controls ---------- */
function show(id) {
  $$('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  window.scrollTo(0, 0);
}
function toMenu() {
  clearTimeout(aiTimer); clearTimeout(modalTimer);
  hideModal(); stopConfetti(); show('home');
}

$$('.mode-card').forEach(b => b.addEventListener('click', () => {
  st.mode = b.dataset.mode;
  $$('.mode-card').forEach(x => x.classList.toggle('selected', x === b));
  $('#diffBox').classList.toggle('hidden', st.mode !== 'cpu');
  syncNameUI();
  sfx.ui();
}));

$$('.seg button').forEach(b => b.addEventListener('click', () => {
  st.diff = b.dataset.diff; renderHint();
  $$('.seg button').forEach(x => x.classList.toggle('on', x === b));
  sfx.ui();
}));

$('#startBtn').addEventListener('click', () => {
  applyNames();
  const cfg = st.mode + (st.mode === 'cpu' ? ':' + st.diff : '') + '|' + st.names.X + '|' + st.names.O;
  if (cfg !== st.cfg) st.scores = { X: 0, O: 0, D: 0 };   // new setup = fresh scoreboard
  st.cfg = cfg;
  save(); renderLabels(); renderScores(); newRound(); show('game'); sfx.ui();
});

$('#restartBtn').addEventListener('click', () => { newRound(); sfx.ui(); });
$('#againBtn').addEventListener('click', () => { newRound(); sfx.ui(); });
$('#resetBtn').addEventListener('click', () => {
  st.scores = { X: 0, O: 0, D: 0 };
  save(); renderScores(); newRound(); sfx.ui();
});
$('#menuBtn').addEventListener('click', toMenu);
$('#modalMenuBtn').addEventListener('click', toMenu);
$('#brand').addEventListener('click', e => { e.preventDefault(); toMenu(); });
$('#soundBtn').addEventListener('click', () => {
  st.sound = !st.sound; save(); renderSound(); sfx.ui();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (histModal.classList.contains('show')) closeHistory(); else hideModal(); } });

/* ---------- Player names ---------- */
const clean = s => String(s || '').replace(/[<>]/g, '').trim().slice(0, 14);
const HINTS = {
  easy: 'Easy: random moves. Good for warming up.',
  medium: 'Medium: blocks and attacks, but slips now and then.',
  hard: 'Hard: minimax AI. It cannot be beaten, only drawn.'
};
function applyNames() {
  const cpu = st.mode === 'cpu';
  st.pn.X = clean($('#nameX').value); st.pn.O = clean($('#nameO').value);
  st.names.X = st.pn.X || (cpu ? 'You' : 'Player X');
  st.names.O = cpu ? 'Computer' : (st.pn.O || 'Player O');
}
function syncNameUI() {
  const cpu = st.mode === 'cpu';
  $('#nameOWrap').classList.toggle('hidden', cpu);
  $('.names').classList.toggle('solo', cpu);
  $('#diffHint').classList.toggle('hidden', !cpu);
  $('#labX').textContent = cpu ? 'Your name' : 'Player X name';
}
function renderHint() { $('#diffHint').textContent = HINTS[st.diff]; }
$$('.names input').forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') $('#startBtn').click(); }));

/* ---------- Match history ---------- */
const histModal = $('#histModal');
function addHistory(w) {
  st.history.unshift({ t: Date.now(), mode: st.mode, diff: st.diff, x: st.names.X, o: st.names.O,
    res: w ? w.p : 'D', moves: st.board.filter(Boolean).length });
  st.history.length = Math.min(st.history.length, 30);
}
function renderHistory() {
  const ul = $('#histList'); ul.innerHTML = '';
  if (!st.history.length) {
    const li = document.createElement('li');
    li.className = 'hist-empty';
    li.textContent = 'No matches yet. Finish a game and it will show up here.';
    ul.appendChild(li); return;
  }
  st.history.forEach(h => {
    const li = document.createElement('li'), a = document.createElement('div'), b = document.createElement('div');
    li.className = h.res.toLowerCase(); a.className = 'h-main'; b.className = 'h-meta';
    a.textContent = h.res === 'D' ? `${h.x} and ${h.o} drew`
      : `${h.res === 'X' ? h.x : h.o} beat ${h.res === 'X' ? h.o : h.x}`;
    const when = new Date(h.t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const who = h.mode === 'cpu' ? 'vs Computer (' + h.diff + ')' : 'Two players';
    b.textContent = `${who}, ${h.moves} moves, ${when}`;
    li.append(a, b); ul.appendChild(li);
  });
}
function openHistory() {
  renderHistory(); histModal.classList.add('show'); histModal.setAttribute('aria-hidden', 'false'); $('#closeHist').focus();
}
function closeHistory() { histModal.classList.remove('show'); histModal.setAttribute('aria-hidden', 'true'); }
$$('.js-history').forEach(b => b.addEventListener('click', () => { sfx.ui(); openHistory(); }));
$('#closeHist').addEventListener('click', closeHistory);
histModal.addEventListener('click', e => { if (e.target === histModal) closeHistory(); });
$('#clearHist').addEventListener('click', () => { st.history = []; save(); renderHistory(); });

/* ---------- Theme ---------- */
function applyTheme() {
  document.documentElement.dataset.theme = st.theme;
  const b = $('#themeBtn'), dark = st.theme === 'dark';
  b.textContent = dark ? '🌙' : '☀️';
  b.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
}
$('#themeBtn').addEventListener('click', () => { st.theme = st.theme === 'dark' ? 'light' : 'dark'; save(); applyTheme(); sfx.ui(); });

/* ---------- Winning line ---------- */
function drawStrike(w) {
  const s = $('#strike'), a = cells[w.line[0]], b = cells[w.line[2]];
  const pt = c => [c.offsetLeft + c.offsetWidth / 2, c.offsetTop + c.offsetHeight / 2];
  const [x1, y1] = pt(a), [x2, y2] = pt(b);
  const len = Math.hypot(x2 - x1, y2 - y1), ex = (x2 - x1) / len * 26, ey = (y2 - y1) / len * 26;
  s.setAttribute('viewBox', `0 0 ${boardEl.clientWidth} ${boardEl.clientHeight}`);
  s.setAttribute('class', 'strike ' + w.p.toLowerCase());
  s.innerHTML = `<line pathLength="1" x1="${x1 - ex}" y1="${y1 - ey}" x2="${x2 + ex}" y2="${y2 + ey}"/>`;
  boardEl.classList.add('won');
}
function clearStrike() { st.win = null; $('#strike').innerHTML = ''; boardEl.classList.remove('won'); }
window.addEventListener('resize', () => { if (st.over && st.win) drawStrike(st.win); });

/* ---------- Confetti ---------- */
const cv = $('#confetti'), cx = cv.getContext('2d');
let parts = [], raf = 0;
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  cv.width = innerWidth; cv.height = innerHeight;
  const cols = ['#00d4ff', '#b05cff', '#ff4fd8', '#ffffff', '#ffd84f'];
  for (const ox of [.3, .7]) for (let i = 0; i < 90; i++) parts.push({
    x: innerWidth * ox, y: innerHeight * .5, vx: (Math.random() - .5) * 18, vy: -Math.random() * 17 - 4,
    s: 6 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: cols[i % cols.length], life: 0
  });
  if (!raf) raf = requestAnimationFrame(tick);
}
function tick() {
  cx.clearRect(0, 0, cv.width, cv.height);
  parts = parts.filter(p => p.life < 230 && p.y < cv.height + 30);
  for (const p of parts) {
    p.vy += .35; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life++;
    cx.save(); cx.translate(p.x, p.y); cx.rotate(p.r);
    cx.globalAlpha = Math.min(1, (230 - p.life) / 60); cx.fillStyle = p.c;
    cx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); cx.restore();
  }
  raf = parts.length ? requestAnimationFrame(tick) : 0;
  if (!raf) cx.clearRect(0, 0, cv.width, cv.height);
}
function stopConfetti() { parts = []; cancelAnimationFrame(raf); raf = 0; cx.clearRect(0, 0, cv.width, cv.height); }

/* ---------- Init ---------- */
load();
$('#nameX').value = st.pn.X; $('#nameO').value = st.pn.O;
applyTheme(); renderSound(); renderScores(); renderLabels(); syncNameUI(); renderHint();
})();
