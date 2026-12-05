// Level check for Drop Smash: runs the real physics in Node.
//
//   node tools/tune.mjs
//
// For every level it reports how many balls a small beam search needs to
// clear it (dropping on a grid of crane positions), and how often a bot that
// drops at random positions clears it within the level's balls.

import { CRANE_MAX_X, CRANE_MIN_X } from '../src/config.js';
import { LEVELS } from '../src/levels.js';
import { World, simulateDrop } from '../src/world.js';

const GRID = [];
for (let x = CRANE_MIN_X; x <= CRANE_MAX_X + 1e-6; x += 0.2) GRID.push(Math.round(x * 100) / 100);

function play(level, drops) {
  const world = new World(level);
  for (const x of drops) {
    world.ballsLeft = Math.max(world.ballsLeft, 1); // the search may use more balls than the level has
    world.state = world.state === 'lost' ? 'playing' : world.state;
    simulateDrop(world, x);
  }
  return world;
}

function search(level, width = 5, maxDepth = 7) {
  let beam = [{ drops: [], left: play(level, []).targetsLeft }];
  for (let depth = 1; depth <= maxDepth; depth++) {
    const next = [];
    for (const node of beam) {
      for (const x of GRID) {
        const drops = [...node.drops, x];
        const left = play(level, drops).targetsLeft;
        if (left === 0) return { balls: depth, drops };
        next.push({ drops, left });
      }
    }
    next.sort((a, b) => a.left - b.left);
    beam = next.slice(0, width);
  }
  return { balls: Infinity, drops: beam[0].drops };
}

function randomBot(level, runs = 40) {
  let wins = 0;
  let seed = 1;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let r = 0; r < runs; r++) {
    const world = new World(level);
    while (world.ballsLeft > 0 && world.state === 'playing') simulateDrop(world, CRANE_MIN_X + rand() * (CRANE_MAX_X - CRANE_MIN_X));
    for (let t = 0; t < 600 && world.state === 'playing'; t++) world.tick();
    if (world.state === 'won') wins++;
  }
  return wins / runs;
}

for (const level of LEVELS) {
  const t0 = Date.now();
  const best = search(level);
  const rnd = randomBot(level);
  console.log(
    `${level.name.padEnd(7)} balls ${level.balls}  best ${best.balls} [${best.drops.join(', ')}]  random wins ${(rnd * 100).toFixed(0)}%  (${((Date.now() - t0) / 1000).toFixed(1)}s)`,
  );
}
