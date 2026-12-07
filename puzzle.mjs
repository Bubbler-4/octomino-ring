export const PIECES = [
  '####/.##./.##.', '####/####', '.###/.###/##..', '..##/..##/####',
  '#./#./##/##/##', '#.../####/.###', '##../####/##..', '.###./#####',
  '###/.##/.##/..#', '...#/####/.###', '###./####/.#..', '#../##./###/##.',
  '.#./###/###/..#', '###/###/#.#', '.#./###/###/.#.', '###./.##./.###',
  '.#./###/.##/.##', '##./###/###', '.#../.###/####', '.####/####.',
].map((pattern) => pattern.split('/').flatMap((row, y) =>
  Array.from(row, (cell, x) => cell === '#' ? [[x, y]] : []).flat()
));

export const BOARDS = {
  challenge: { cols: 15, rows: 13, hole: { x: 4, y: 4, width: 7, height: 5 } },
  warmup: { cols: 13, rows: 13, hole: { x: 5, y: 5, width: 3, height: 3 } },
};

export const COLORS = [
  '#8fdbc7', '#f8c97f', '#aebafe', '#f09694', '#86c6ed',
  '#d8abeb', '#e9df88', '#83afef', '#bad794', '#f0b5cc',
  '#eea17a', '#a3e0a7', '#c4b3fb', '#80d0dc', '#ebc396',
  '#e8a7af', '#b7daaa', '#8cb8cf', '#dad480', '#c0a3db',
];

export const IDS = 'ABCDEFGHIJKLMNOPQRST';
export const DIRECTIONS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export function emptyPieces() {
  return PIECES.map(() => ({ turn: 0, flipped: false, x: null, y: null }));
}

export function geometry(index, { turn, flipped }) {
  let cells = PIECES[index].map(([x, y]) => [flipped ? -x : x, y]);
  for (let i = 0; i < turn; i++) cells = cells.map(([x, y]) => [-y, x]);
  const minX = Math.min(...cells.map(([x]) => x));
  const minY = Math.min(...cells.map(([, y]) => y));
  cells = cells.map(([x, y]) => [x - minX, y - minY]);
  const width = Math.max(...cells.map(([x]) => x)) + 1;
  const height = Math.max(...cells.map(([, y]) => y)) + 1;
  cells.sort(([ax, ay], [bx, by]) => ay - by || ax - bx);

  // The marked cell is the occupied cell nearest the center of the bounding box.
  const distance = ([x, y]) => (2 * x + 1 - width) ** 2 + (2 * y + 1 - height) ** 2;
  const anchor = cells.reduce((best, cell) => distance(cell) < distance(best) ? cell : best);
  return { cells, width, height, anchor };
}

export function flip({ turn, flipped }) {
  // Flip left to right in the orientation currently on screen.
  return { turn: (4 - turn) % 4, flipped: !flipped };
}

export function isHole(board, x, y) {
  const h = board.hole;
  return x >= h.x && x < h.x + h.width && y >= h.y && y < h.y + h.height;
}

export function occupancy(board, pieces, skip = -1) {
  const owners = new Int8Array(board.cols * board.rows).fill(-1);
  pieces.forEach((piece, index) => {
    if (index === skip || piece.x === null) return;
    for (const [x, y] of geometry(index, piece).cells) {
      owners[(piece.y + y) * board.cols + piece.x + x] = index;
    }
  });
  return owners;
}

export function placementError(board, owners, shape, x, y) {
  if (x < 0 || y < 0 || x + shape.width > board.cols || y + shape.height > board.rows) {
    return 'That piece extends past the edge.';
  }
  if (shape.cells.some(([dx, dy]) => isHole(board, x + dx, y + dy))) {
    return 'Leave the center cutout empty.';
  }
  if (shape.cells.some(([dx, dy]) => owners[(y + dy) * board.cols + x + dx] !== -1)) {
    return 'That piece overlaps another tile.';
  }
  return '';
}

export function restorePieces(board, value) {
  const pieces = emptyPieces();
  if (!Array.isArray(value) || value.length !== pieces.length) return pieces;
  for (const [index, piece] of value.entries()) {
    if (!piece || !Number.isInteger(piece.turn) || piece.turn < 0 || piece.turn > 3
        || typeof piece.flipped !== 'boolean') continue;
    const { turn, flipped, x, y } = piece;
    pieces[index] = { turn, flipped, x: null, y: null };
    if (Number.isInteger(x) && Number.isInteger(y)
        && !placementError(board, occupancy(board, pieces), geometry(index, piece), x, y)) {
      pieces[index] = { turn, flipped, x, y };
    }
  }
  return pieces;
}
