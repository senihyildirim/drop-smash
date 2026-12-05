// The three demo levels, laid out by hand. Every piece is given by the x of
// its middle and the y of its bottom; the stone base's top is y = 0.
//
// stone / plank: [x, bottom, width, height]
// vase / jar: [x, bottom]
//
// balls: how many drops the level allows. `node tools/tune.mjs` shows how
// few balls a search needs and how often random drops win with these.

export const LEVELS = [
  {
    id: 'easy',
    name: 'EASY',
    balls: 10,
    reward: 50,
    // A table with pots on top and jars underneath.
    stones: [
      [-1.3, 0, 0.45, 1.4],
      [1.3, 0, 0.45, 1.4],
    ],
    planks: [[0, 1.4, 3.6, 0.24]],
    vases: [
      [-0.9, 1.64],
      [0.9, 1.64],
      [-2.6, 0],
      [2.6, 0],
    ],
    jars: [
      [0, 1.64],
      [-0.55, 0],
      [0.55, 0],
      [-1.95, 0],
    ],
  },
  {
    id: 'medium',
    name: 'MEDIUM',
    balls: 8,
    reward: 100,
    // Two shelves, each balanced on one post, with jars waiting under their arms.
    stones: [
      [-1.6, 0, 0.42, 1.3],
      [1.6, 0, 0.42, 1.3],
      [0, 0, 0.5, 0.8],
    ],
    planks: [
      [-1.6, 1.3, 2.6, 0.24],
      [1.6, 1.3, 2.6, 0.24],
    ],
    vases: [
      [-2.55, 1.54],
      [-1.6, 1.54],
      [-0.65, 1.54],
      [0.65, 1.54],
      [1.6, 1.54],
      [2.55, 1.54],
    ],
    jars: [
      [-2.55, 0],
      [-0.65, 0],
      [0.65, 0],
      [2.55, 0],
      [0, 0.8],
    ],
  },
  {
    id: 'hard',
    name: 'HARD',
    balls: 7,
    reward: 200,
    // A tall tower in the middle with a wide shelf, and a post on either side.
    stones: [
      [0, 0, 0.55, 1.05],
      [0, 1.05, 0.55, 1.05],
      [0, 2.34, 0.6, 0.6],
      [-2.75, 0, 0.45, 1.0],
      [2.75, 0, 0.45, 1.0],
    ],
    planks: [[0, 2.1, 3.4, 0.24]],
    vases: [
      [-1.4, 2.34],
      [-0.75, 2.34],
      [0.75, 2.34],
      [1.4, 2.34],
      [0, 2.94],
      [-1.75, 0],
      [1.75, 0],
    ],
    jars: [
      [-1.05, 0],
      [1.05, 0],
      [-2.75, 1.0],
      [2.75, 1.0],
    ],
  },
];
