// Уровень как ASCII-массив. Одна буква = один тайл (config.tile).
export const legend = {
  '#': { tile: 'wall' },
  '.': { tile: 'floor' },
  'O': { tile: 'pit' },
  'B': { tile: 'bridge' },   // хрупкий мост
  'h': { tile: 'hole' },     // лаз: только стадия S
  'd': { tile: 'door' },     // узкая дверь: S и M
  'X': { tile: 'exit' },
  '@': { start: true },
  'c': { loot: 'coins' },
  'r': { loot: 'ruby' },
  'i': { loot: 'ingot' },
  'k': { loot: 'crown' },
  'v': { loot: 'vase' },
  'b': { loot: 'cage' },
  '1': { bonus: 'puddle' },
  '2': { bonus: 'slow' },
  '3': { bonus: 'strength' },
  '4': { bonus: 'speed' },
};

// Компактный уровень на ~1.5 экрана. Слева зал со стартом и хранилище за лазом. В середине пропасть: мост сверху,
// обход снизу. Справа комната за узкой дверью, коридор к выходу и ниша за ямой для рывка.
export const rows = [
  '############################################',
  '#b..#..........OOOO.........#.............k#',
  '#.r.h..c.......OOOO.....3...d.........v....#',
  '#i..#..........OOOO..c......#..............#',
  '#####..........BBBB.........################',
  '#..............OOOO.......................X#',
  '#........c.....OOOO.......c......1........X#',
  '#..............OOOO....i..............c....#',
  '#..@...........OOOO..........###############',
  '#....c.......###############.......OO..r...#',
  '#.......................c..........OO.....v#',
  '#..........c.....c.............c...OO...r..#',
  '############################################',
];

// Маршруты патруля: точки [колонка, строка], обходятся по кругу.
export const enemies = [
  { type: 'guard', route: [[2, 6], [11, 6], [11, 10], [2, 10]] },     // стартовый зал
  { type: 'guard', route: [[13, 10], [27, 10]] },                     // обход под пропастью
  { type: 'guard', route: [[20, 2], [26, 2], [26, 7], [20, 7]] },     // за мостом
  { type: 'runner', route: [[29, 6], [40, 6]] },                      // коридор к выходу
  { type: 'runner', route: [[29, 10], [34, 10]] },                    // у ямы
];

export function parseLevel() {
  const level = { cols: rows[0].length, rows: rows.length, grid: [], start: null, loot: [], bonuses: [], enemies };
  rows.forEach((line, row) => {
    if (line.length !== level.cols) throw new Error(`level: строка ${row} длиной ${line.length}, нужно ${level.cols}`);
    level.grid.push([...line].map((ch, col) => {
      const def = legend[ch];
      if (!def) throw new Error(`level: неизвестный символ "${ch}" в ${col},${row}`);
      if (def.start) level.start = [col, row];
      if (def.loot) level.loot.push({ type: def.loot, col, row });
      if (def.bonus) level.bonuses.push({ type: def.bonus, col, row });
      return def.tile ?? 'floor';
    }));
  });
  return level;
}
