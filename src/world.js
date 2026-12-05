// The rules of Drop Smash, on top of a planck.js (Box2D) physics world. No
// rendering here: scene.js reads the pieces' positions and the events this
// produces, and tools/tune.mjs runs the same code in Node.
//
// The level lies in the (x, y) plane with y up. Structures stand on a stone
// base whose top is y = 0; the ground is lower down on both sides of it.

import { Box, Circle, Vec2, World as PhysicsWorld } from '../vendor/planck/planck.js';
import { BALL_R, BALL_Y, BASE_H, BASE_W, BREAK_DV, DENSITY, GRAVITY, GROUND_Y, PALETTE } from './config.js';

export const STEP = 1 / 60;
export const VASE = { w: 0.48, h: 0.64 };
export const JAR = { w: 0.5, h: 0.56 };

const CALM_SPEED = 0.15; // slower than this counts as resting
const CALM_SPIN = 0.3;
const CALM_TIME = 0.6; // with no balls left, everything rests this long: the level is lost
const RELOAD_TIME = 0.55; // after a drop, the next ball is ready this much later
const BALL_REST = 0.9; // a ball that has lain still this long goes away
const BALL_LIFE = 7; // and every ball goes after this long
const HIT_DV = 3; // a ball contact this hard is worth a sound
const OUT = { y: GROUND_Y - 4, x: 9 }; // pieces past this are gone

const MATERIAL = {
  stone: { density: DENSITY.stone, friction: 0.75, restitution: 0.02 },
  plank: { density: DENSITY.wood, friction: 0.6, restitution: 0.05 },
  vase: { density: DENSITY.target, friction: 0.55, restitution: 0.05 },
  jar: { density: DENSITY.target, friction: 0.55, restitution: 0.05 },
  ball: { density: DENSITY.ball, friction: 0.4, restitution: 0.12 },
};

export class World {
  constructor(level) {
    this.level = level;
    this.physics = new PhysicsWorld({ gravity: Vec2(0, GRAVITY) });
    this.pieces = []; // { id, kind, w, h, r, color, body, gone }
    this.events = []; // read and cleared by whoever drives the world
    this.ballsLeft = level.balls;
    this.targetsLeft = 0;
    this.state = 'playing'; // playing | won | lost
    this.reload = 0; // time until the next ball may drop
    this.calmTime = 0;
    this.time = 0;
    this.acc = 0;
    this.quiet = true; // no breaking while the level settles in
    this.pendingBreaks = new Map(); // piece id -> cause

    const base = this.physics.createBody({ type: 'static', position: Vec2(0, -BASE_H / 2) });
    base.createFixture({ shape: new Box(BASE_W / 2, BASE_H / 2), friction: 0.8 });
    base.setUserData({ kind: 'base' });
    const ground = this.physics.createBody({ type: 'static', position: Vec2(0, GROUND_Y - 1) });
    ground.createFixture({ shape: new Box(40, 1), friction: 0.8 });
    ground.setUserData({ kind: 'ground' });

    for (const [x, y, w, h] of level.stones) this.addBox('stone', x, y, w, h);
    for (const [x, y, w, h] of level.planks) this.addBox('plank', x, y, w, h);
    level.vases.forEach(([x, y], i) => this.addBox('vase', x, y, VASE.w, VASE.h, PALETTE.vase[i % PALETTE.vase.length]));
    level.jars.forEach(([x, y], i) => this.addBox('jar', x, y, JAR.w, JAR.h, PALETTE.gem[i % PALETTE.gem.length]));
    this.targetsLeft = this.pieces.filter((p) => p.target).length;

    this.physics.on('post-solve', (contact, impulse) => this.onContact(contact, impulse));
    this.physics.on('begin-contact', (contact) => this.onTouch(contact));

    // Let everything sit down onto what it stands on before play starts.
    for (let i = 0; i < 40; i++) this.physics.step(STEP, 8, 3);
    this.quiet = false;
    this.pendingBreaks.clear();
  }

  addBox(kind, x, bottom, w, h, color = null) {
    const body = this.physics.createBody({ type: 'dynamic', position: Vec2(x, bottom + h / 2) });
    // Targets are a little narrower in the physics than they look, so they
    // stand clear of each other and of the walls around them.
    const inset = kind === 'vase' || kind === 'jar' ? 0.03 : 0.004;
    body.createFixture({ shape: new Box(w / 2 - inset, h / 2 - 0.004), ...MATERIAL[kind] });
    return this.addPiece(kind, body, { w, h, color });
  }

  addPiece(kind, body, extra) {
    const piece = { id: this.pieces.length, kind, body, gone: false, target: kind === 'vase' || kind === 'jar', ...extra };
    body.setUserData(piece);
    this.pieces.push(piece);
    return piece;
  }

  // --------------------------------------------------------------- play ----

  canDrop() {
    return this.state === 'playing' && this.reload <= 0 && this.ballsLeft > 0;
  }

  // Balls drop one after another, a short reload apart; each lies around
  // until it has rested a moment.
  drop(x) {
    if (!this.canDrop()) return null;
    const body = this.physics.createBody({ type: 'dynamic', position: Vec2(x, BALL_Y), bullet: true, angularDamping: 4 });
    body.createFixture({ shape: new Circle(BALL_R), ...MATERIAL.ball });
    const ball = this.addPiece('ball', body, { r: BALL_R, rest: 0, life: 0 });
    this.ballsLeft -= 1;
    this.reload = RELOAD_TIME;
    this.calmTime = 0;
    return ball;
  }

  // Something is still going on: a ball is out or pieces are moving.
  busy() {
    return this.pieces.some((p) => p.kind === 'ball' && !p.gone) || this.calmTime < CALM_TIME;
  }

  // The centre height a ball dropped at x first touches something at.
  landingY(x) {
    let best = GROUND_Y + BALL_R;
    for (const off of [-0.8, -0.4, 0, 0.4, 0.8]) {
      const rx = x + off * BALL_R;
      const lift = Math.sqrt(1 - off * off) * BALL_R;
      this.physics.rayCast(Vec2(rx, BALL_Y), Vec2(rx, GROUND_Y - 2), (fixture, point, normal, fraction) => {
        const piece = fixture.getBody().getUserData();
        if (piece && piece.kind === 'ball') return -1;
        best = Math.max(best, point.y + lift);
        return fraction;
      });
    }
    return best;
  }

  // Advances the simulation by dt seconds in fixed steps.
  update(dt) {
    this.acc = Math.min(this.acc + dt, STEP * 6);
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.tick();
    }
  }

  tick() {
    this.time += STEP;
    this.physics.step(STEP, 8, 3);
    this.flushBreaks();

    for (const piece of this.pieces) {
      if (piece.gone) continue;
      const p = piece.body.getPosition();
      if (p.y < OUT.y || Math.abs(p.x) > OUT.x) {
        if (piece.target) this.breakPiece(piece, 'lost');
        else this.removePiece(piece, 'lost');
      }
    }

    for (const ball of this.pieces) {
      if (ball.kind !== 'ball' || ball.gone) continue;
      ball.life += STEP;
      ball.rest = ball.body.getLinearVelocity().length() < CALM_SPEED * 2 ? ball.rest + STEP : 0;
      if (ball.rest >= BALL_REST || ball.life >= BALL_LIFE) this.removePiece(ball, 'spent');
    }

    if (this.reload > 0) {
      this.reload -= STEP;
      if (this.reload <= 0 && this.ballsLeft > 0 && this.state === 'playing') this.events.push({ type: 'reload' });
    }

    this.calmTime = this.moving() ? 0 : this.calmTime + STEP;
    if (this.state === 'playing' && this.ballsLeft <= 0 && !this.busy()) {
      this.state = 'lost';
      this.events.push({ type: 'lost' });
    }
  }

  moving() {
    for (const piece of this.pieces) {
      if (piece.gone || !piece.body.isAwake()) continue;
      if (piece.body.getLinearVelocity().length() > CALM_SPEED) return true;
      if (Math.abs(piece.body.getAngularVelocity()) > CALM_SPIN) return true;
    }
    return false;
  }

  // ------------------------------------------------------------ contacts ----

  onContact(contact, impulse) {
    if (this.quiet) return;
    const a = contact.getFixtureA().getBody();
    const b = contact.getFixtureB().getBody();
    const count = contact.getManifold().pointCount;
    let total = 0;
    for (let i = 0; i < count; i++) total += impulse.normalImpulses[i];
    for (const [body, other] of [
      [a, b],
      [b, a],
    ]) {
      const piece = body.getUserData();
      if (!piece || piece.gone || piece.kind === 'base' || piece.kind === 'ground') continue;
      const dv = total / body.getMass();
      if (piece.target && dv > BREAK_DV) this.pendingBreaks.set(piece.id, other.getUserData()?.kind === 'ball' ? 'ball' : 'crash');
      if (piece.kind === 'ball' && dv > HIT_DV) {
        const p = body.getPosition();
        this.events.push({ type: 'hit', x: p.x, y: p.y, strength: dv, on: other.getUserData()?.kind ?? 'base' });
      }
    }
  }

  // A target that reaches the ground beside the base breaks there.
  onTouch(contact) {
    if (this.quiet) return;
    const a = contact.getFixtureA().getBody().getUserData();
    const b = contact.getFixtureB().getBody().getUserData();
    if (a?.kind === 'ground' && b?.target) this.pendingBreaks.set(b.id, 'ground');
    if (b?.kind === 'ground' && a?.target) this.pendingBreaks.set(a.id, 'ground');
  }

  flushBreaks() {
    if (!this.pendingBreaks.size) return;
    for (const [id, cause] of this.pendingBreaks) {
      const piece = this.pieces[id];
      if (!piece.gone) this.breakPiece(piece, cause);
    }
    this.pendingBreaks.clear();
  }

  breakPiece(piece, cause) {
    const p = piece.body.getPosition();
    const v = piece.body.getLinearVelocity();
    this.events.push({ type: 'break', id: piece.id, x: p.x, y: p.y, vx: v.x, vy: v.y, angle: piece.body.getAngle(), cause });
    this.destroy(piece);
    this.targetsLeft -= 1;
    if (this.targetsLeft <= 0 && this.state === 'playing') {
      this.state = 'won';
      this.events.push({ type: 'won' });
    }
  }

  removePiece(piece, cause) {
    const p = piece.body.getPosition();
    this.events.push({ type: 'remove', id: piece.id, x: p.x, y: p.y, cause });
    this.destroy(piece);
  }

  destroy(piece) {
    piece.gone = true;
    // Bodies resting on this one must notice it is gone.
    for (let edge = piece.body.getContactList(); edge; edge = edge.next) edge.other.setAwake(true);
    this.physics.destroyBody(piece.body);
  }

  takeEvents() {
    const events = this.events;
    this.events = [];
    return events;
  }
}

// Runs one drop at x until everything rests again, without anything drawn
// (for the tuner).
export function simulateDrop(world, x) {
  while (world.reload > 0) world.tick();
  if (!world.drop(x)) return false;
  for (let t = 0; t < 600 && world.busy() && world.state === 'playing'; t++) world.tick();
  world.takeEvents();
  return true;
}
