import {
  PIECES, BOARDS, COLORS, IDS, DIRECTIONS, emptyPieces, geometry, flip,
  isHole, occupancy, placementError, restorePieces,
} from './puzzle.mjs';

const pick = (selector) => document.querySelector(selector);
const canvas = pick('#board');
const context = canvas.getContext('2d');
const tray = pick('#pieces');
const message = pick('#message');
const dialog = pick('#reset-dialog');
const rotateButton = pick('#rotate');
const flipButton = pick('#flip');
const returnButton = pick('#return');
const undoButton = pick('#undo');
const redoButton = pick('#redo');
const modeButtons = [...document.querySelectorAll('[data-mode]')];

const saveKey = 'octomino-ring:v1';
const startMessage = 'Tap a piece, then tap the board to place it.';
const copy = (pieces) => pieces.map((piece) => ({ ...piece }));
const samePose = (a, b) => a.turn === b.turn && a.flipped === b.flipped;

let saved = {};
try { saved = JSON.parse(localStorage.getItem(saveKey)) ?? {}; } catch {}
const games = Object.fromEntries(Object.entries(BOARDS).map(([key, board]) => [
  key, { pieces: restorePieces(board, saved[key]), past: [], future: [] },
]));
let mode = Object.hasOwn(BOARDS, saved.mode) ? saved.mode : 'challenge';
let selected = null;
let cursor = null;
let gesture = null;
let suppressClick = false;

const board = () => BOARDS[mode];
const state = () => games[mode];
const say = (text, tone = '') => {
  message.textContent = text;
  message.className = tone ? `message ${tone}` : 'message';
};

function save() {
  try {
    localStorage.setItem(saveKey, JSON.stringify({
      mode, challenge: games.challenge.pieces, warmup: games.warmup.pieces,
    }));
  } catch {}
}

function commit(pieces) {
  state().past.push(state().pieces);
  if (state().past.length > 150) state().past.shift();
  state().future.length = 0;
  state().pieces = pieces;
  save();
}

function select(index) {
  const { turn, flipped } = state().pieces[index];
  selected = { index, turn, flipped };
  cursor = null;
  say(`Piece ${IDS[index]} selected. Tap where its dot should go.`);
  render();
}

function getCandidate() {
  if (!cursor || !selected) return null;
  const target = board();
  const { index, turn, flipped } = selected;
  const shape = geometry(index, selected);
  const x = cursor.x - cursor.anchor[0];
  const y = cursor.y - cursor.anchor[1];
  const error = placementError(target, occupancy(target, state().pieces, index), shape, x, y);
  return { index, turn, flipped, x, y, shape, error };
}

function place() {
  const candidate = getCandidate();
  if (!candidate) return;
  const { index, turn, flipped, x, y, error } = candidate;
  if (error) {
    say(error, 'error');
    drawBoard();
    return;
  }
  const pieces = copy(state().pieces);
  const old = pieces[index];
  if (old.x !== x || old.y !== y || !samePose(old, candidate)) {
    pieces[index] = { turn, flipped, x, y };
    commit(pieces);
  }
  selected = null;
  cursor = null;
  const solved = pieces.every((piece) => piece.x !== null);
  say(solved ? 'Puzzle solved! All 20 pieces fit.' : `Piece ${IDS[index]} placed.`, solved ? 'success' : '');
  render();
}

function transform(type) {
  if (!selected) return;
  const { index, turn } = selected;
  Object.assign(selected, type === 'flip' ? flip(selected) : { turn: (turn + 1) % 4 });
  const pieces = copy(state().pieces);
  const old = pieces[index];
  const shape = geometry(index, selected);
  if (old.x === null) {
    pieces[index] = { ...old, turn: selected.turn, flipped: selected.flipped };
    commit(pieces);
    say(`Piece ${IDS[index]} ${type === 'flip' ? 'flipped' : 'rotated'}.`);
  } else {
    const oldShape = geometry(index, old);
    const x = old.x + oldShape.anchor[0] - shape.anchor[0];
    const y = old.y + oldShape.anchor[1] - shape.anchor[1];
    const error = placementError(board(), occupancy(board(), pieces, index), shape, x, y);
    if (error) {
      say('Tap another spot to place the piece in this orientation.');
    } else {
      pieces[index] = { x, y, turn: selected.turn, flipped: selected.flipped };
      commit(pieces);
      say(`Piece ${IDS[index]} ${type === 'flip' ? 'flipped' : 'rotated'} in place.`);
    }
  }
  if (cursor) cursor.anchor = shape.anchor;
  render();
}

function returnPiece() {
  if (!selected || state().pieces[selected.index].x === null) return;
  const { index, turn, flipped } = selected;
  const pieces = copy(state().pieces);
  pieces[index] = { turn, flipped, x: null, y: null };
  commit(pieces);
  selected = null;
  cursor = null;
  say(`Piece ${IDS[index]} returned to the tray.`);
  render();
}

function travel(from, to) {
  const game = state();
  if (!game[from].length) return;
  game[to].push(game.pieces);
  game.pieces = game[from].pop();
  selected = null;
  cursor = null;
  save();
  say(game.pieces.every((piece) => piece.x !== null) ? 'Puzzle solved! All 20 pieces fit.' : 'Board updated.');
  render();
}

function fitCanvas(element, width, height) {
  const scale = Math.min(window.devicePixelRatio || 1, 3);
  const targetWidth = Math.max(1, Math.round(element.clientWidth * scale));
  const targetHeight = Math.max(1, Math.round(element.clientHeight * scale));
  if (element.width !== targetWidth) element.width = targetWidth;
  if (element.height !== targetHeight) element.height = targetHeight;
  const ctx = element.getContext('2d');
  ctx.setTransform(targetWidth / width, 0, 0, targetHeight / height, 0, 0);
  return ctx;
}

function paintPiece(ctx, shape, x, y, color, { dot = false, border = '#151f2b', alpha = 1 } = {}) {
  const coords = new Set(shape.cells.map((cell) => cell.join(',')));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (const [dx, dy] of shape.cells) ctx.fillRect(x + dx, y + dy, 1.012, 1.012);

  ctx.beginPath();
  ctx.strokeStyle = '#111c29';
  ctx.globalAlpha = alpha * 0.15;
  ctx.lineWidth = 0.03;
  for (const [dx, dy] of shape.cells) {
    const px = x + dx;
    const py = y + dy;
    if (coords.has(`${dx + 1},${dy}`)) {
      ctx.moveTo(px + 1, py);
      ctx.lineTo(px + 1, py + 1);
    }
    if (coords.has(`${dx},${dy + 1}`)) {
      ctx.moveTo(px, py + 1);
      ctx.lineTo(px + 1, py + 1);
    }
  }
  ctx.stroke();

  ctx.beginPath();
  ctx.strokeStyle = border;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = 0.076;
  ctx.lineJoin = 'round';
  const sides = [[0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0]];
  for (const [dx, dy] of shape.cells) {
    DIRECTIONS.forEach(([nx, ny], side) => {
      if (coords.has(`${dx + nx},${dy + ny}`)) return;
      const [ax, ay, bx, by] = sides[side];
      ctx.moveTo(x + dx + ax, y + dy + ay);
      ctx.lineTo(x + dx + bx, y + dy + by);
    });
  }
  ctx.stroke();
  if (dot) {
    ctx.beginPath();
    ctx.fillStyle = '#182b35';
    ctx.arc(x + shape.anchor[0] + 0.5, y + shape.anchor[1] + 0.5, 0.17, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBoard() {
  const target = board();
  const { cols, rows, hole } = target;
  fitCanvas(canvas, cols, rows);
  const ctx = context;
  ctx.fillStyle = '#2a3e52';
  ctx.fillRect(0, 0, cols, rows);
  ctx.fillStyle = '#243649';
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if ((x + y) % 2 === 0) ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.beginPath();
  for (let x = 1; x < cols; x++) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, rows);
  }
  for (let y = 1; y < rows; y++) {
    ctx.moveTo(0, y);
    ctx.lineTo(cols, y);
  }
  ctx.lineWidth = 0.038;
  ctx.strokeStyle = '#597185';
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.rect(hole.x, hole.y, hole.width, hole.height);
  ctx.clip();
  ctx.fillStyle = '#142131';
  ctx.fillRect(hole.x, hole.y, hole.width, hole.height);
  ctx.strokeStyle = '#233448';
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  for (let offset = -hole.height; offset < hole.width; offset += 0.36) {
    ctx.moveTo(hole.x + offset, hole.y);
    ctx.lineTo(hole.x + offset + hole.height, hole.y + hole.height);
  }
  ctx.stroke();
  ctx.restore();
  ctx.lineWidth = 0.075;
  ctx.strokeStyle = '#6d8797';
  ctx.strokeRect(hole.x, hole.y, hole.width, hole.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#b8c9d7';
  ctx.font = '600 0.47px system-ui';
  ctx.fillText(`${hole.width} × ${hole.height} CUTOUT`, hole.x + hole.width / 2, hole.y + hole.height / 2);

  const focus = selected?.index;
  const candidate = getCandidate();
  state().pieces.forEach((piece, index) => {
    if (piece.x === null) return;
    const active = focus === index;
    const shape = geometry(index, piece);
    paintPiece(ctx, shape, piece.x, piece.y, COLORS[index], {
      dot: active, alpha: active && (candidate || !samePose(selected, piece)) ? 0.36 : 1,
      border: active ? '#f8f6ea' : '#151f2b',
    });
    if (!active) {
      ctx.fillStyle = '#172734';
      ctx.font = '700 0.51px system-ui';
      ctx.fillText(IDS[index], piece.x + shape.anchor[0] + 0.5, piece.y + shape.anchor[1] + 0.52);
    }
  });

  if (candidate) {
    const { shape, x, y, index, error } = candidate;
    paintPiece(ctx, shape, x, y, error ? '#f69e94' : COLORS[index], {
      dot: true, alpha: error ? 0.49 : 0.85, border: error ? '#ffe0d8' : '#f5fff5',
    });
  } else if (cursor?.keyboard) {
    ctx.strokeStyle = '#f1cb89';
    ctx.lineWidth = 0.09;
    ctx.strokeRect(cursor.x + 0.06, cursor.y + 0.06, 0.88, 0.88);
  }
}

const tiles = PIECES.map((_, index) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'piece';
  button.style.setProperty('--piece-color', COLORS[index]);
  const preview = document.createElement('canvas');
  preview.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.className = 'piece-id';
  label.setAttribute('aria-hidden', 'true');
  label.textContent = IDS[index];
  button.append(preview, label);
  tray.append(button);
  button.addEventListener('pointerdown', (event) => beginGesture(event, index));
  button.addEventListener('click', (event) => {
    if (event.detail && suppressClick) return;
    select(index);
    if (!event.detail) canvas.focus({ preventScroll: true });
  });
  return { button, preview };
});

function drawTray() {
  state().pieces.forEach((piece, index) => {
    const { button, preview } = tiles[index];
    const active = selected?.index === index;
    const placed = piece.x !== null;
    const shape = geometry(index, active ? selected : piece);
    button.setAttribute('aria-pressed', active);
    button.setAttribute('aria-label', `Piece ${IDS[index]}, ${placed ? 'on board' : 'available'}`);
    button.classList.toggle('on-board', placed);
    const width = Math.max(1, preview.clientWidth);
    const height = Math.max(1, preview.clientHeight);
    const ctx = fitCanvas(preview, width, height);
    ctx.clearRect(0, 0, width, height);
    const size = Math.min((width - 20) / shape.width, (height - 12) / shape.height, 12);
    if (size <= 0) return;
    ctx.translate((width - shape.width * size) / 2 + 4, (height - shape.height * size) / 2);
    ctx.scale(size, size);
    paintPiece(ctx, shape, 0, 0, COLORS[index], { dot: active });
  });
}

function render() {
  const { cols, rows } = board();
  canvas.style.aspectRatio = `${cols} / ${rows}`;
  pick('#dimensions').textContent = `${cols} × ${rows}`;
  modeButtons.forEach((button) => button.setAttribute('aria-pressed', button.dataset.mode === mode));
  const placed = state().pieces.filter((piece) => piece.x !== null).length;
  pick('#progress-text strong').textContent = `${placed} / 20`;
  pick('#progress-bar').setAttribute('aria-valuenow', placed);
  pick('#progress-bar span').style.width = `${5 * placed}%`;
  pick('#tray-count').textContent = `${20 - placed} available`;
  const badge = pick('#selection');
  badge.textContent = selected ? IDS[selected.index] : '·';
  badge.classList.toggle('active', Boolean(selected));
  if (selected) badge.style.setProperty('--piece-color', COLORS[selected.index]);
  rotateButton.disabled = flipButton.disabled = !selected;
  returnButton.disabled = !selected || state().pieces[selected.index].x === null;
  undoButton.disabled = !state().past.length;
  redoButton.disabled = !state().future.length;
  drawBoard();
  drawTray();
}

function pointAt(clientX, clientY, lift = 0) {
  const { left, top, width, height } = canvas.getBoundingClientRect();
  const { cols, rows } = board();
  const x = Math.floor((clientX - left) * cols / width);
  const y = Math.floor((clientY - lift - top) * rows / height);
  return x >= 0 && x < cols && y >= 0 && y < rows ? { x, y } : null;
}

function boardTap(point) {
  if (!point) return;
  const target = board();
  const owner = occupancy(target, state().pieces)[point.y * target.cols + point.x];
  if (owner !== -1 && (!selected || state().pieces[selected.index].x !== null)) {
    if (!selected || selected.index !== owner) {
      select(owner);
      return;
    }
    const placed = state().pieces[owner];
    if (samePose(selected, placed)) {
      selected = null;
      cursor = null;
      say(startMessage);
      render();
      return;
    }
  }
  if (!selected) {
    say('Select a piece from the tray to start placing it.');
    return;
  }
  cursor = { ...point, anchor: geometry(selected.index, selected).anchor };
  place();
}

function beginGesture(event, index = null) {
  if (event.button !== 0 || !event.isPrimary || gesture) return;
  const onBoard = index === null;
  const point = onBoard ? pointAt(event.clientX, event.clientY) : null;
  const target = board();
  const owners = onBoard ? occupancy(target, state().pieces) : null;
  const source = onBoard && point ? owners[point.y * target.cols + point.x] : index;
  suppressClick = false;
  gesture = {
    id: event.pointerId, startX: event.clientX, startY: event.clientY,
    target: event.currentTarget, source, onBoard, point, active: false,
    touch: event.pointerType === 'touch',
  };
  if (onBoard) {
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
  }
}

function updateGesture(event) {
  if (!gesture || event.pointerId !== gesture.id) return;
  if (!gesture.active) {
    if (gesture.source === null || gesture.source < 0
        || Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) < 7) return;
    gesture.active = true;
    if (!gesture.onBoard) gesture.target.setPointerCapture(event.pointerId);
    select(gesture.source);
    const piece = state().pieces[gesture.source];
    gesture.anchor = gesture.onBoard
      ? [gesture.point.x - piece.x, gesture.point.y - piece.y]
      : geometry(selected.index, selected).anchor;
  }
  const lift = gesture.touch && !gesture.onBoard ? Math.min(32, canvas.clientWidth / board().cols * 0.9) : 0;
  const point = pointAt(event.clientX, event.clientY, lift);
  cursor = point ? { ...point, anchor: gesture.anchor } : null;
  drawBoard();
}

function finishGesture(event) {
  if (!gesture || event.pointerId !== gesture.id) return;
  if (gesture.active) updateGesture(event);
  const { active, onBoard } = gesture;
  gesture = null;
  suppressClick = active;
  if (active && cursor) {
    place();
  } else if (active) {
    say('Piece selected. Tap a spot on the board to place it.');
    render();
  } else if (onBoard) {
    boardTap(pointAt(event.clientX, event.clientY));
  }
}

canvas.addEventListener('pointerdown', (event) => beginGesture(event));
canvas.addEventListener('pointermove', (event) => {
  if (gesture || event.pointerType === 'touch' || !selected) return;
  const point = pointAt(event.clientX, event.clientY);
  cursor = point ? { ...point, anchor: geometry(selected.index, selected).anchor } : null;
  drawBoard();
});
canvas.addEventListener('pointerleave', () => {
  if (gesture || !cursor || cursor.keyboard) return;
  cursor = null;
  drawBoard();
});
window.addEventListener('pointermove', updateGesture);
window.addEventListener('pointerup', finishGesture);
window.addEventListener('pointercancel', (event) => {
  if (gesture?.id !== event.pointerId) return;
  suppressClick = gesture.active;
  gesture = null;
  cursor = null;
  drawBoard();
});

const keyMoves = { ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0] };
canvas.addEventListener('keydown', (event) => {
  if (keyMoves[event.key]) {
    event.preventDefault();
    const target = board();
    const [dx, dy] = keyMoves[event.key];
    const current = cursor ?? { x: dx < 0 ? target.cols : Math.min(0, -dx), y: dy < 0 ? target.rows : Math.min(0, -dy) };
    const x = Math.max(0, Math.min(target.cols - 1, current.x + dx));
    const y = Math.max(0, Math.min(target.rows - 1, current.y + dy));
    const anchor = selected ? geometry(selected.index, selected).anchor : null;
    cursor = { x, y, anchor, keyboard: true };
    const owner = occupancy(target, state().pieces)[y * target.cols + x];
    const detail = isHole(target, x, y) ? ' Cutout.' : owner >= 0 ? ` Piece ${IDS[owner]}.` : '';
    const error = getCandidate()?.error;
    say(`Column ${x + 1}, row ${y + 1}.${detail}${error ? ' ' + error : ''}`, error ? 'error' : '');
    drawBoard();
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    boardTap(cursor ?? { x: 0, y: 0 });
  }
});

document.addEventListener('keydown', (event) => {
  if (dialog.open || event.altKey || event.target.matches('input, textarea, [contenteditable]')) return;
  const key = event.key.toLowerCase();
  if (event.ctrlKey || event.metaKey) {
    if (key === 'z' || key === 'y') {
      event.preventDefault();
      if (key === 'y' || event.shiftKey) travel('future', 'past');
      else travel('past', 'future');
    }
    return;
  }
  const actions = {
    r: () => transform('rotate'),
    f: () => transform('flip'),
    delete: returnPiece,
    escape: () => {
      selected = null;
      cursor = null;
      say(startMessage);
      render();
    },
  };
  if (Object.hasOwn(actions, key)) {
    event.preventDefault();
    actions[key]();
  }
});

for (const button of modeButtons) {
  button.addEventListener('click', () => {
    if (mode === button.dataset.mode) return;
    mode = button.dataset.mode;
    selected = null;
    cursor = null;
    save();
    say(state().pieces.every((piece) => piece.x !== null) ? 'Puzzle solved! All 20 pieces fit.' : startMessage);
    render();
  });
}

rotateButton.addEventListener('click', () => transform('rotate'));
flipButton.addEventListener('click', () => transform('flip'));
returnButton.addEventListener('click', returnPiece);
undoButton.addEventListener('click', () => travel('past', 'future'));
redoButton.addEventListener('click', () => travel('future', 'past'));
pick('#reset').addEventListener('click', () => {
  dialog.returnValue = 'cancel';
  dialog.showModal();
});
dialog.addEventListener('close', () => {
  if (dialog.returnValue !== 'reset') return;
  commit(emptyPieces());
  selected = null;
  cursor = null;
  say('Board reset. Choose any piece to start again.');
  render();
});

if (state().pieces.every((piece) => piece.x !== null)) say('Puzzle solved! All 20 pieces fit.', 'success');
const observer = new ResizeObserver(() => {
  drawBoard();
  drawTray();
});
observer.observe(canvas);
observer.observe(tray);
render();
