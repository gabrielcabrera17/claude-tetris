'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#64b5f6', // J - azul pálido
  '#ffb74d', // L - orange
  '#b0bec5', // N - tuerca (gris acero)
  '#ff5252', // B - bomba
  '#fff176', // R - rayo
  '#f06292', // T - tinte
  '#a1887f', // G - gravedad
  '#80deea', // C - congelar
  '#f5f5f5', // W - comodín (solo en el tablero)
  '#4db6ac', // + - pentominó cruz
  '#9575cd', // U - pentominó U
  '#aed581', // Y - pentominó Y
  '#ffcc80', // 1 - pieza simple 1×1 (recompensa)
  '#546e7a', // F - bloque fijo / basura (solo en el tablero)
];

const BOMB = 9;        // índice de la bomba (no sale en el sorteo aleatorio)
const RAYO = 10;
const TINTE = 11;
const GRAVEDAD = 12;
const CONGELAR = 13;
const WILD = 14;       // comodín: celda del tablero, nunca pieza
const PENTOMINOES = [15, 16, 17];  // cruz, U, Y: salen ocasionalmente
const PENTA_CHANCE = 0.1;          // probabilidad por pieza
const SINGLE = 18;                 // 1×1 de recompensa tras un Tetris
const FIXED = 19;                  // bloque fijo o basura: celda del tablero, nunca pieza
const SPECIALS = [BOMB, RAYO, TINTE, GRAVEDAD, CONGELAR];
const SPECIAL_EVERY = 3;   // cada cuántas líneas aparece una pieza especial
const FREEZE_MS = 5000;

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[8,8,8],[8,0,8],[8,8,8]],                  // N - tuerca (hueco central)
  [[9]],                                       // B - bomba (1×1)
  [[10]],                                      // R - rayo (1×1)
  [[11]],                                      // T - tinte (1×1)
  [[12]],                                      // G - gravedad (1×1)
  [[13]],                                      // C - congelar (1×1)
  null,                                        // W - comodín (solo tablero)
  [[0,15,0],[15,15,15],[0,15,0]],             // + - cruz
  [[16,0,16],[16,16,16],[0,0,0]],             // U
  [[0,0,0,0],[17,17,17,17],[0,17,0,0],[0,0,0,0]], // Y
  [[18]],                                      // 1×1 - simple
  null,                                        // F - fijo (solo tablero)
];

// Modos de juego: reglas declarativas (ver checkGoals / loop / draw)
const CHALLENGES = {
  classic:   { name: 'Clásico' },
  sprint:    { name: 'Sprint 40', timeLimit: 120000, goalLines: 40 },
  garbage:   { name: 'Basura', timeLimit: 120000, survive: true, garbageEvery: 10000 },
  fixed:     { name: 'Bloques fijos', fixedRows: 8 },
  invisible: { name: 'Invisible', invisible: true, goalLines: 20 },
  reverse:   { name: 'Rotación inversa', reverseFrom: 4, goalLevel: 8 },
};
const FIXED_DENSITY = 0.45;  // prob. de bloque fijo por celda al iniciar

const LINE_SCORES = [0, 100, 300, 500, 800];
const TSPIN_SCORES = [400, 800, 1200, 1600];  // T-spin con 0..3 líneas
const PC_SCORES = [0, 800, 1200, 1800, 2000]; // Perfect Clear según líneas
const COMBO_MAX = 10;   // tope del multiplicador de combo
const B2B_MULT = 1.5;   // multiplicador Back-to-Back
const POPUP_MS = 1200;
const FLASH_MS = 200;
const SHAKE_MS = 250;

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const comboEl = document.getElementById('combo');
const modeNameEl = document.getElementById('mode-name');
const goalEl = document.getElementById('goal');
const modeMenu = document.getElementById('mode-menu');
const menuBtn = document.getElementById('menu-btn');

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId, specialPending, singlePending, freezeLeft;
let combo, b2b, lastRotate, popups, flashRows, flashLeft, shakeLeft;
let mode = 'classic', timeLeft = 0, garbageAccum = 0, reverseOn = false;
let muted = false, audioCtx = null;

// ---- Sonido (Web Audio, sin archivos) ----
function getAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function tone(freq, dur, type = 'square', delay = 0, vol = 0.08) {
  if (muted) return;
  const ac = getAudio();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur);
}

function sfx(kind, n = 1) {
  switch (kind) {
    case 'line':  tone(440, 0.12, 'square'); break;
    case 'combo': tone(440 * Math.pow(2, n / 12), 0.14, 'triangle'); tone(660 * Math.pow(2, n / 12), 0.14, 'triangle', 0.07); break;
    case 'tspin': tone(523, 0.1, 'sawtooth'); tone(784, 0.18, 'sawtooth', 0.09); break;
    case 'b2b':   tone(587, 0.1, 'triangle'); tone(880, 0.2, 'triangle', 0.09); break;
    case 'pc':    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', i * 0.09, 0.1)); break;
  }
}

function addPopup(text, color) {
  popups.push({ text, color, t: POPUP_MS });
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function makeSpecial() {
  const type = SPECIALS[Math.floor(Math.random() * SPECIALS.length)];
  return { type, shape: [[type]], x: Math.floor(COLS / 2), y: 0 };
}

function randomPiece() {
  const type = Math.random() < PENTA_CHANCE
    ? PENTOMINOES[Math.floor(Math.random() * PENTOMINOES.length)]
    : Math.floor(Math.random() * (BOMB - 1)) + 1;
  return makePiece(type);
}

function makePiece(type) {
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function rotateCCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[cols - 1 - c][r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = (reverseOn ? rotateCCW : rotateCW)(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      lastRotate = true;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

// T-spin: pieza T, último movimiento fue rotación y ≥3 esquinas del 3×3 ocupadas
function isTSpin() {
  if (current.type !== 3 || !lastRotate) return false;
  let filled = 0;
  for (const [dx, dy] of [[0, 0], [2, 0], [0, 2], [2, 2]]) {
    const nx = current.x + dx, ny = current.y + dy;
    if (nx < 0 || nx >= COLS || ny >= ROWS || (ny >= 0 && board[ny][nx])) filled++;
  }
  return filled >= 3;
}

function clearLines(tspin, isSpecial) {
  let cleared = 0;
  const rows = [];
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      rows.push(r - cleared);
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (!cleared) {
    if (tspin) {
      score += TSPIN_SCORES[0] * level;
      addPopup('T-SPIN', '#ba68c8');
      sfx('tspin');
    }
    if (!isSpecial) combo = 0;
    updateHUD();
    return;
  }
  if (cleared) {
    combo++;
    const difficult = cleared === 4 || tspin;
    const b2bActive = difficult && b2b;
    b2b = difficult;
    const mult = Math.min(combo, COMBO_MAX);
    const base = tspin ? TSPIN_SCORES[Math.min(cleared, 3)] : LINE_SCORES[cleared];
    score += Math.floor(base * level * mult * (b2bActive ? B2B_MULT : 1));
    flashRows = rows;
    flashLeft = FLASH_MS;

    if (tspin) addPopup(['', 'T-SPIN SIMPLE', 'T-SPIN DOBLE', 'T-SPIN TRIPLE'][Math.min(cleared, 3)], '#ba68c8');
    else if (cleared === 4) addPopup('¡TETRIS!', '#4dd0e1');
    if (b2bActive) addPopup('BACK-TO-BACK x1.5', '#ffd54f');
    if (combo >= 2) addPopup(`COMBO x${mult}`, '#ff8a65');

    sfx(combo >= 2 ? 'combo' : 'line', combo);
    if (tspin) sfx('tspin');
    if (b2bActive) sfx('b2b');
    if (combo >= 3) shakeLeft = SHAKE_MS;

    if (cleared === 4) singlePending = true;
    if (Math.floor((lines + cleared) / SPECIAL_EVERY) > Math.floor(lines / SPECIAL_EVERY)) specialPending = true;
    // los comodines desaparecen con cualquier línea
    let wilds = 0;
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++)
        if (board[r][c] === WILD) { board[r][c] = 0; wilds++; }
    score += wilds * 10 * level;
    lines += cleared;
    if (board.every(row => row.every(v => v === 0))) {
      score += PC_SCORES[cleared] * level;
      addPopup('PERFECT CLEAR', '#ffffff');
      sfx('pc');
      shakeLeft = SHAKE_MS;
    }
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  if (gy > current.y) lastRotate = false;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    lastRotate = false;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function clearCell(r, c) {
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS || !board[r][c]) return 0;
  board[r][c] = 0;
  return 1;
}

function explode(cx, cy) {
  let destroyed = 0;
  for (let r = cy - 1; r <= cy + 1; r++)
    for (let c = cx - 1; c <= cx + 1; c++)
      destroyed += clearCell(r, c);
  score += destroyed * 10 * level;
  updateHUD();
}

// Rayo: limpia la fila y la columna donde aterriza
function lightning(cx, cy) {
  let destroyed = 0;
  for (let c = 0; c < COLS; c++) destroyed += clearCell(cy, c);
  for (let r = 0; r < ROWS; r++) destroyed += clearCell(r, cx);
  score += destroyed * 10 * level;
  updateHUD();
}

// Tinte: el color del bloque bajo la pieza pasa a comodín
function tint(cx, cy) {
  const target = cy + 1 < ROWS ? board[cy + 1][cx] : 0;
  if (!target || target === WILD || target === FIXED) return;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      if (board[r][c] === target) board[r][c] = WILD;
}

// Gravedad: cada columna cae al fondo sin huecos
function compact() {
  for (let c = 0; c < COLS; c++) {
    const col = [];
    for (let r = ROWS - 1; r >= 0; r--) if (board[r][c]) col.push(board[r][c]);
    for (let r = ROWS - 1, i = 0; r >= 0; r--, i++) board[r][c] = i < col.length ? col[i] : 0;
  }
}

function lockPiece() {
  const tspin = isTSpin();
  const isSpecial = SPECIALS.includes(current.type);
  switch (current.type) {
    case BOMB:     explode(current.x, current.y); break;
    case RAYO:     lightning(current.x, current.y); break;
    case TINTE:    tint(current.x, current.y); break;
    case GRAVEDAD: compact(); break;
    case CONGELAR: freezeLeft = FREEZE_MS; break;
    default:       merge();
  }
  clearLines(tspin, isSpecial);
  lastRotate = false;
  checkGoals();
  if (!gameOver) spawn();
}

function spawn() {
  current = next;
  if (specialPending) { next = makeSpecial(); specialPending = false; }
  else if (singlePending) { next = makePiece(SINGLE); singlePending = false; }
  else next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    finish(false);
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
  comboEl.textContent = combo >= 2 ? `x${Math.min(combo, COMBO_MAX)}${b2b ? ' B2B' : ''}` : (b2b ? 'B2B' : '-');
  const glow = combo >= 6 ? '#ff5252' : combo >= 4 ? '#ff8a65' : combo >= 2 ? '#ffd54f' : null;
  canvas.style.boxShadow = glow ? `0 0 ${10 + Math.min(combo, COMBO_MAX) * 3}px ${glow}` : '';
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  const cx = x * size + size / 2, cy = y * size + size / 2, u = size / 30;
  context.fillStyle = context.strokeStyle = '#222';
  context.lineWidth = 2 * u;
  context.lineCap = context.lineJoin = 'round';
  switch (colorIndex) {
    case BOMB:
      context.beginPath();
      context.arc(cx, cy + 1, size * 0.3, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#ffd54f';
      context.fillRect(cx - 1, cy - size * 0.38, 3, size * 0.14);
      break;
    case RAYO:
      context.beginPath();
      context.moveTo(cx + 3 * u, cy - 11 * u);
      context.lineTo(cx - 5 * u, cy + 2 * u);
      context.lineTo(cx + 1 * u, cy + 2 * u);
      context.lineTo(cx - 3 * u, cy + 11 * u);
      context.lineTo(cx + 6 * u, cy - 3 * u);
      context.lineTo(cx, cy - 3 * u);
      context.closePath();
      context.fill();
      break;
    case TINTE:
      context.beginPath();
      context.moveTo(cx, cy - 10 * u);
      context.quadraticCurveTo(cx + 10 * u, cy + 2 * u, cx, cy + 10 * u);
      context.quadraticCurveTo(cx - 10 * u, cy + 2 * u, cx, cy - 10 * u);
      context.fill();
      break;
    case GRAVEDAD:
      context.beginPath();
      context.moveTo(cx, cy - 9 * u);
      context.lineTo(cx, cy + 8 * u);
      context.moveTo(cx - 7 * u, cy + 1 * u);
      context.lineTo(cx, cy + 9 * u);
      context.lineTo(cx + 7 * u, cy + 1 * u);
      context.stroke();
      break;
    case CONGELAR:
      context.beginPath();
      for (let a = 0; a < 3; a++) {
        const ang = a * Math.PI / 3;
        context.moveTo(cx - Math.cos(ang) * 10 * u, cy - Math.sin(ang) * 10 * u);
        context.lineTo(cx + Math.cos(ang) * 10 * u, cy + Math.sin(ang) * 10 * u);
      }
      context.stroke();
      break;
    case FIXED:
      context.beginPath();
      context.moveTo(cx - 8 * u, cy - 8 * u);
      context.lineTo(cx + 8 * u, cy + 8 * u);
      context.moveTo(cx + 8 * u, cy - 8 * u);
      context.lineTo(cx - 8 * u, cy + 8 * u);
      context.stroke();
      break;
    case WILD: {
      const g = context.createLinearGradient(x * size, y * size, (x + 1) * size, (y + 1) * size);
      ['#ff5252', '#ffd54f', '#81c784', '#64b5f6', '#ba68c8'].forEach((col, i) => g.addColorStop(i / 4, col));
      context.fillStyle = g;
      context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
      context.fillStyle = '#222';
      context.font = `bold ${Math.round(18 * u)}px sans-serif`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('★', cx, cy + 1);
      break;
    }
  }
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--grid').trim() || '#22222e';
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  if (shakeLeft > 0) {
    const k = 3 * (shakeLeft / SHAKE_MS);
    ctx.translate((Math.random() * 2 - 1) * k, (Math.random() * 2 - 1) * k);
  }
  drawGrid();

  // tablero (en modo invisible las celdas fijadas no se ven hasta terminar)
  if (!(CHALLENGES[mode].invisible && !gameOver))
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++)
        drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);

  // destello de líneas limpiadas
  if (flashLeft > 0) {
    ctx.fillStyle = `rgba(255,255,255,${0.7 * flashLeft / FLASH_MS})`;
    for (const r of flashRows) ctx.fillRect(0, r * BLOCK, canvas.width, BLOCK);
  }
  ctx.restore();

  // textos flotantes
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 22px sans-serif';
  popups.forEach((p, i) => {
    const prog = 1 - p.t / POPUP_MS;
    ctx.globalAlpha = Math.min(1, p.t / 400);
    ctx.fillStyle = '#000';
    ctx.fillText(p.text, canvas.width / 2 + 1, canvas.height / 2 - 40 * i - prog * 40 + 1);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, canvas.width / 2, canvas.height / 2 - 40 * i - prog * 40);
  });
  ctx.globalAlpha = 1;

  if (freezeLeft > 0) {
    ctx.fillStyle = 'rgba(128,222,234,0.18)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#80deea';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`CONGELADO ${Math.ceil(freezeLeft / 1000)}s`, canvas.width / 2, 6);
  }
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function fmtTime(ms) {
  const t = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

function goalText() {
  const cfg = CHALLENGES[mode];
  const parts = [];
  if (cfg.goalLines) parts.push(`Líneas ${lines}/${cfg.goalLines}`);
  if (cfg.goalLevel) parts.push(`Nivel ${level}/${cfg.goalLevel}${reverseOn ? ' ↺' : ''}`);
  if (cfg.fixedRows) parts.push(`Fijos: ${board.reduce((n, row) => n + row.filter(v => v === FIXED).length, 0)}`);
  if (cfg.timeLimit) parts.push(`${cfg.survive ? 'Sobrevive ' : ''}${fmtTime(timeLeft)}`);
  return parts.join(' · ') || '-';
}

function updateGoal() {
  const text = goalText();
  if (goalEl.textContent !== text) goalEl.textContent = text;
}

function showOverlay(title, text, menu, win) {
  overlayTitle.textContent = title;
  overlayTitle.classList.toggle('win', !!win);
  overlayScore.textContent = text;
  modeMenu.classList.toggle('hidden', !menu);
  restartBtn.classList.toggle('hidden', menu);
  menuBtn.classList.toggle('hidden', menu);
  overlay.classList.remove('hidden');
}

function showMenu() {
  gameOver = true;
  paused = false;
  cancelAnimationFrame(animId);
  showOverlay('TETRIS', 'Elige un modo', true, true);
}

function finish(won, title) {
  if (gameOver) return;
  gameOver = true;
  cancelAnimationFrame(animId);
  const cfg = CHALLENGES[mode];
  let text = `Puntuación: ${score.toLocaleString()}`;
  if (cfg.timeLimit) text += ` · Tiempo ${fmtTime(cfg.timeLimit - Math.max(0, timeLeft))}`;
  showOverlay(title ?? (won ? '¡DESAFÍO SUPERADO!' : 'GAME OVER'), text, false, won);
  updateGoal();
  draw();
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    overlay.classList.add('hidden');
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    showOverlay('PAUSA', '', false, false);
  }
}

// Condiciones de victoria y cambios de regla; se llama tras cada pieza fijada
function checkGoals() {
  const cfg = CHALLENGES[mode];
  if (cfg.reverseFrom && !reverseOn && level >= cfg.reverseFrom) {
    reverseOn = true;
    addPopup('¡ROTACIÓN INVERSA!', '#ff8a65');
  }
  updateGoal();
  if (cfg.goalLines && lines >= cfg.goalLines) finish(true);
  else if (cfg.goalLevel && level >= cfg.goalLevel) finish(true);
  else if (cfg.fixedRows && !board.some(row => row.includes(FIXED))) finish(true);
}

// Fila de basura desde abajo con un hueco; la pieza en caída se levanta si hace falta
function addGarbage() {
  if (board[0].some(v => v)) { finish(false); return; }
  const hole = Math.floor(Math.random() * COLS);
  board.shift();
  board.push(Array.from({ length: COLS }, (_, c) => (c === hole ? 0 : FIXED)));
  if (collide(current.shape, current.x, current.y)) {
    current.y--;
    if (collide(current.shape, current.x, current.y)) { finish(false); return; }
  }
  shakeLeft = SHAKE_MS;
}

// Bloques fijos aleatorios en las filas inferiores, nunca una fila completa
function placeFixed(rows) {
  for (let r = ROWS - rows; r < ROWS; r++) {
    const hole = Math.floor(Math.random() * COLS);
    for (let c = 0; c < COLS; c++)
      if (c !== hole && Math.random() < FIXED_DENSITY) board[r][c] = FIXED;
  }
}

function tickChallenge(dt) {
  const cfg = CHALLENGES[mode];
  if (cfg.timeLimit) {
    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      if (cfg.survive) finish(true); else finish(false, 'TIEMPO AGOTADO');
      return;
    }
  }
  if (cfg.garbageEvery) {
    garbageAccum += dt;
    if (garbageAccum >= cfg.garbageEvery) {
      garbageAccum -= cfg.garbageEvery;
      addGarbage();
    }
  }
  updateGoal();
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  tickChallenge(dt);
  if (!gameOver) {
    if (freezeLeft > 0) freezeLeft = Math.max(0, freezeLeft - dt);
    else dropAccum += dt;
    flashLeft = Math.max(0, flashLeft - dt);
    shakeLeft = Math.max(0, shakeLeft - dt);
    popups.forEach(p => { p.t -= dt; });
    popups = popups.filter(p => p.t > 0);
    if (dropAccum >= dropInterval) {
      dropAccum = 0;
      if (!collide(current.shape, current.x, current.y + 1)) {
        current.y++;
        lastRotate = false;
      } else {
        lockPiece();
      }
    }
  }
  draw();
  if (gameOver) return;
  animId = requestAnimationFrame(loop);
}

function init(newMode) {
  if (typeof newMode === 'string') mode = newMode;
  const cfg = CHALLENGES[mode];
  board = createBoard();
  score = 0;
  lines = 0;
  level = 1;
  paused = false;
  gameOver = false;
  specialPending = false;
  singlePending = false;
  freezeLeft = 0;
  combo = 0;
  b2b = false;
  lastRotate = false;
  popups = [];
  flashRows = [];
  flashLeft = 0;
  shakeLeft = 0;
  dropInterval = 1000;
  dropAccum = 0;
  timeLeft = cfg.timeLimit || 0;
  garbageAccum = 0;
  reverseOn = false;
  if (cfg.fixedRows) placeFixed(cfg.fixedRows);
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  modeNameEl.textContent = cfg.name;
  updateGoal();
  updateHUD();
  overlay.classList.add('hidden');
  canvas.style.boxShadow = '';
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.code === 'KeyM') { muted = !muted; return; }
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
  getAudio(); // el navegador exige un gesto del usuario antes de sonar
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) { current.x--; lastRotate = false; }
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) { current.x++; lastRotate = false; }
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', () => { restartBtn.blur(); init(); });
menuBtn.addEventListener('click', () => { menuBtn.blur(); showMenu(); });
modeMenu.addEventListener('click', e => {
  const btn = e.target.closest('[data-mode]');
  if (!btn) return;
  btn.blur();
  init(btn.dataset.mode);
});

// ---- Tema claro / oscuro (oscuro por defecto) ----
const themeToggle = document.getElementById('theme-toggle');

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeToggle.textContent = theme === 'light' ? 'Modo oscuro' : 'Modo claro';
  // repintar al instante (el loop está detenido en pausa / game over)
  if (current) draw();
  if (next) drawNext();
}

function loadTheme() {
  try {
    return localStorage.getItem('theme') === 'light' ? 'light' : 'dark';
  } catch (e) {
    return 'dark';
  }
}

themeToggle.addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  try { localStorage.setItem('theme', theme); } catch (e) { /* almacenamiento no disponible */ }
  applyTheme(theme);
  themeToggle.blur(); // evita que Space/Enter vuelvan a activar el botón
});

applyTheme(loadTheme());

showMenu();
