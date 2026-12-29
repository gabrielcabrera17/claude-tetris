# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Vanilla JS Tetris on HTML5 Canvas. No dependencies, no package.json, no build step, no test suite, no linter. UI text and README are in Spanish; keep new user-facing strings in Spanish.

## Running

Open `index.html` directly (`start index.html` on Windows), or serve the folder statically:

    python -m http.server 8000   # then http://localhost:8000

Verification is manual: play in the browser.

## Architecture

All logic lives in `game.js` as top-level functions sharing module-level mutable state (`board`, `current`, `next`, `score`, `lines`, `level`, `paused`, `gameOver`, `dropAccum`, `dropInterval`, `animId`). `index.html` only supplies DOM elements that `game.js` grabs by id at load time (`board`, `next-canvas`, `score`, `lines`, `level`, `combo`, `mode-name`, `goal`, `overlay`, `overlay-title`, `overlay-score`, `mode-menu`, `restart-btn`, `menu-btn`, `peek-canvas`, `hold-canvas`, `energy-bar`, `energy-fill`, `energy-label`, `skill-overlay`, `skill-menu`, `skill-cancel`, `records`, `records-list`, `records-stats`, `name-form`, `name-input`, `name-save`, `reset-records`, `skin-select`, `theme-toggle`) — renaming an id breaks the script.

- **Board model**: `ROWS × COLS` matrix; `0` = empty, `1–8` = piece type (`9–13` = specials (bomb, rayo, tinte, gravedad, congelar): 1×1 pieces never merged into the board, never in the random pool; one random `SPECIALS` entry spawned via `specialPending` every `SPECIAL_EVERY` lines, effect applied in `lockPiece()`; `14` = `WILD` board-only cell created by tinte, wiped on any line clear; congelar sets `freezeLeft` ms, which `loop()` drains instead of accumulating `dropAccum`). `15–17` = pentominoes (cruz, U, Y) drawn from the random pool with probability `PENTA_CHANCE`; `18` = `SINGLE` 1×1 normal piece (merges like any piece) queued via `singlePending` after clearing 4 lines at once, lower priority than specials). The same index keys into both `PIECES` and `COLORS`, and piece shape matrices store their type index as the cell value, so `merge()` copies color directly.
- **Rendering**: `draw()` repaints everything each frame (grid, locked cells, ghost at alpha 0.2, current piece). `drawNext()` is called only from `spawn()` and assumes a 4×4 grid at 30px (matches 120×120 `next-canvas`).
- **Loop**: `requestAnimationFrame` accumulates `dt` into `dropAccum`; gravity steps when it exceeds `dropInterval`. Pause/game over stop the loop via `cancelAnimationFrame(animId)`; resume calls `loop()` again after resetting `lastTime`.
- **Piece lifecycle**: `lockPiece()` → `merge()` → `clearLines()` (updates score/level/speed) → `spawn()` (game over if new piece collides immediately).
- **Rotation**: `rotateCW` (transpose + reverse) with simple horizontal kicks `[0,-1,1,-2,2]` in `tryRotate`; not SRS.
- **Scoring/speed**: `clearLines(tspin, isSpecial)` scores `(tspin ? TSPIN_SCORES : LINE_SCORES)[cleared] * level * min(combo, COMBO_MAX) * (B2B ? 1.5 : 1)` plus `PC_SCORES` on empty board. `combo` resets on a non-special lock with no clear; `b2b` set by Tetris/T-spin-with-lines, broken by 1–3 line normal clear. T-spin = type 3 + `lastRotate` + ≥3 corners filled (`isTSpin()`). Effects: `popups`, `flashRows/flashLeft`, `shakeLeft` drained in `loop()`; Web Audio `sfx()` (no files), `KeyM` mutes; soft drop +1/row, hard drop +2/row; level = `floor(lines/10)+1`; `dropInterval = max(100, 1000 - (level-1)*90)`.

- **Modos**: `CHALLENGES` (config declarativa) + `mode`; `showMenu()` al cargar, `init(mode)` arranca. Reglas: `timeLimit`/`survive` y `garbageEvery` (`tickChallenge()` en `loop()`), `fixedRows` (`placeFixed()`), `invisible` (`draw()` omite el tablero hasta `gameOver`), `reverseFrom` (`reverseOn` → `rotateCCW`), victorias en `checkGoals()` (llamada en `lockPiece()`). `19` = `FIXED` (bloque fijo/basura, solo tablero; tinte lo ignora). Fin de partida siempre vía `finish(won, title)`; `loop()` no se reprograma si `gameOver`.

- **Habilidades**: `energy` (0–`ENERGY_MAX`) sube `ENERGY_PER_LINE` por línea en `clearLines()`; con `KeyE` y barra llena `openSkillMenu()` detiene el loop (`choosing`) y teclas 1–4 / clic llaman `useSkill()`, que ejecuta `SKILL_FN[name]` (devuelve `false` = no gasta energía). Piezas vienen de `queue` (`refillQueue()`/`nextPiece()`; `next = queue[0]`; `peekLeft` alarga la cola). `saveUndo()` en `lockPiece()` guarda `lastLock` (tablero, cola, puntuación…); `addGarbage()` lo invalida. `holdType` = pieza reservada (mecánica libre, no habilidad: `KeyC`/Shift → `holdPiece()`, una vez por pieza vía `holdUsed`, liberado en `lockPiece()`; `drawHold()` atenúa si `holdUsed`); `slowLeft` multiplica el intervalo de caída por `SLOW_FACTOR`.
- **Récords**: `localStorage['tetris-records']` = `{top:[{name,score,mode}] (5), bestCombo, maxLines}`. `finish()` → `recordGame()` actualiza combo/líneas (`maxCombo` por partida) y, si la puntuación entra en el top, muestra `name-form`; `commitName()` inserta. `showMenu()` y game over llaman `renderRecords()`; `showOverlay()` oculta el panel. El input hace `stopPropagation` en keydown.

- **Skins**: `SKINS` (retro/neon/pastel/pixel) cada una con `base()` que pinta el fondo del bloque y `ink` (color de iconos); `drawBlock()` la llama y luego dibuja el icono de especiales. `applySkin()` pone `data-skin` en `<html>` (CSS cambia `--board-bg`/`--grid`), repinta y guarda en `localStorage('skin')`.

## Gotchas

- Changing `COLS`, `ROWS`, or `BLOCK` requires updating `<canvas id="board" width height>` in `index.html` to `COLS*BLOCK × ROWS*BLOCK`.
- `KeyX` also rotates but is not listed in the HTML controls panel.
