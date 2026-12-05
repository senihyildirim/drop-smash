// Drop Smash: boot and game flow (menu -> level -> win / fail).

import { Sfx } from './audio.js';
import { START_COINS, STORAGE_KEY } from './config.js';
import { Fx } from './fx.js';
import { Hud } from './hud.js';
import { LEVELS } from './levels.js';
import { GameScene } from './scene.js';
import { World } from './world.js';

const WIN_CARD_DELAY = 1.1; // seconds of falling pieces before the win card
const FAIL_CARD_DELAY = 0.7;

function loadSave() {
  const fallback = { coins: START_COINS, done: {}, sound: true };
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (data && typeof data.coins === 'number') return { ...fallback, ...data, done: { ...data.done } };
  } catch {
    // Private mode or corrupted data: start fresh.
  }
  return fallback;
}

function storeSave(save) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Storage unavailable; progress simply lasts for this visit.
  }
}

class Game {
  constructor() {
    this.frame = document.getElementById('frame');
    const glCanvas = document.getElementById('gl');

    this.save = loadSave();
    this.sfx = new Sfx();
    this.sfx.enabled = this.save.sound;
    this.scene = new GameScene(glCanvas);
    this.fx = new Fx(document.getElementById('fx'));
    this.levels = LEVELS.map((level) => ({ ...level, targets: level.vases.length + level.jars.length }));

    const withClick = (fn) => () => {
      this.sfx.click();
      fn();
    };
    this.hud = new Hud({
      pickLevel: (i) => {
        this.sfx.click();
        this.startLevel(i);
      },
      next: withClick(() => this.startLevel(this.levelIndex + 1)),
      replay: withClick(() => this.startLevel(this.levelIndex)),
      home: withClick(() => this.showMenu()),
      resume: withClick(() => this.setPaused(false)),
      openSettings: () => {
        // Only while a round is running; the end-of-level cards have their own buttons.
        if (this.state !== 'intro' && this.state !== 'playing') return;
        this.sfx.click();
        this.setPaused(true);
      },
      toggleSound: () => this.toggleSound(),
    });

    this.state = 'boot'; // menu | intro | playing | winning | losing | ended
    this.levelIndex = 0;
    this.world = null;
    this.paused = false;
    this.tutorial = false;
    this.pointer = null; // the pointer that is steering the crane
    this.pendingDrop = false;

    glCanvas.addEventListener('pointerdown', (e) => this.pointerDown(e));
    glCanvas.addEventListener('pointermove', (e) => this.pointerMove(e));
    glCanvas.addEventListener('pointerup', (e) => this.pointerUp(e));
    glCanvas.addEventListener('pointercancel', (e) => this.pointerUp(e, true));
    glCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('pointerdown', () => this.sfx.unlock(), { capture: true });
    new ResizeObserver(() => this.resize()).observe(this.frame);
    this.resize();

    this.hud.setCoins(this.save.coins);
    this.scene.onUpdate = (dt) => this.update(dt);
    this.scene.onFrame = (dt) => this.frameTick(dt);
    this.scene.start();
  }

  resize() {
    const rect = this.frame.getBoundingClientRect();
    const width = Math.round(rect.width);
    const height = Math.round(rect.height);
    if (!width || !height) return;
    this.frame.style.fontSize = `${width / 36}px`;
    this.scene.resize(width, height);
    this.fx.resize(width, height);
    if (this.tutorial && this.state === 'playing') this.showTutorial();
  }

  frameTick(dt) {
    this.fx.update(dt);
    this.hud.update(dt);
  }

  // ------------------------------------------------------------------ flow --

  setPaused(paused) {
    this.paused = paused;
    if (paused) {
      this.pointer = null;
      this.hud.showSettings(this.save.sound);
    } else {
      this.hud.hideSettings();
    }
  }

  resetRound() {
    this.paused = false;
    this.pointer = null;
    this.pendingDrop = false;
    this.fx.clear();
    this.hud.hideModals();
    this.hud.hideHint();
  }

  showMenu() {
    this.resetRound();
    this.state = 'menu';
    this.tutorial = false;
    this.world = new World(this.levels[0]);
    this.scene.loadLevel(this.world, { menu: true });
    this.hud.showMenu(this.levels, this.save.done);
  }

  startLevel(index) {
    this.resetRound();
    this.levelIndex = Math.max(0, Math.min(this.levels.length - 1, index));
    this.hud.hideMenu();

    const level = this.levels[this.levelIndex];
    this.world = new World(level);
    const introTime = this.scene.loadLevel(this.world);
    this.hud.setLevel(this.levelIndex + 1);
    this.hud.setTargets(this.world.targetsLeft, level.targets);
    this.hud.setBalls(this.world.ballsLeft);

    this.tutorial = this.levelIndex === 0;
    this.state = 'intro';
    this.scene.after(introTime, () => {
      if (this.state !== 'intro') return;
      this.state = 'playing';
      this.showTutorial();
    });
  }

  showTutorial() {
    if (!this.tutorial || this.state !== 'playing') return;
    this.hud.showHint('Drag to move the crane, let go to drop the ball!');
    // From the ball over to a spot above the first target, then let go there.
    const target = this.world.pieces.find((p) => p.target && !p.gone);
    const from = this.scene.toClient({ x: this.scene.craneX, y: this.scene.heldBall.position.y });
    const to = this.scene.toClient({ x: target ? target.body.getPosition().x + 0.45 : 1, y: this.scene.heldBall.position.y });
    this.hud.setHandPath([from, to]);
  }

  toggleSound() {
    this.save.sound = !this.save.sound;
    this.sfx.enabled = this.save.sound;
    storeSave(this.save);
    this.hud.setSoundLabel(this.save.sound);
    this.sfx.click();
  }

  // ----------------------------------------------------------------- input --

  canSteer() {
    return this.state === 'playing' && !this.paused && this.world.ballsLeft > 0;
  }

  pointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    if (!this.canSteer() || this.pointer !== null) return;
    this.pointer = e.pointerId;
    e.target.setPointerCapture?.(e.pointerId);
    this.scene.aimAt(this.scene.worldX(e.clientX, e.clientY));
    if (this.tutorial) this.hud.setHandPath(null);
  }

  pointerMove(e) {
    if (e.pointerId !== this.pointer || !this.canSteer()) return;
    this.scene.aimAt(this.scene.worldX(e.clientX, e.clientY));
  }

  pointerUp(e, cancelled = false) {
    if (e.pointerId !== this.pointer) return;
    this.pointer = null;
    if (cancelled || !this.canSteer()) return;
    // The ball drops as soon as the trolley has arrived where the finger left
    // and a ball hangs ready.
    this.pendingDrop = true;
  }

  // Drops at a world x straight away (debug and tests).
  dropAt(x) {
    if (!this.canSteer()) return false;
    this.scene.aimAt(x);
    this.pendingDrop = true;
    return true;
  }

  // ------------------------------------------------------------------ play --

  update(dt) {
    if (!this.world || this.paused || this.state === 'menu') return;
    if (this.pendingDrop && this.state === 'playing' && this.scene.armed && this.scene.atTarget() && this.world.canDrop()) this.drop();
    this.world.update(dt);
    for (const event of this.world.takeEvents()) this.handle(event);
    // The dotted drop line shows whenever a ball hangs on the hook.
    this.scene.setGuide(this.state === 'playing' && this.scene.holding);
  }

  drop() {
    this.pendingDrop = false;
    const piece = this.world.drop(this.scene.ballX());
    if (!piece) return;
    this.scene.release(piece);
    this.sfx.drop();
    this.hud.setBalls(this.world.ballsLeft);
    if (this.world.ballsLeft === 2) this.sfx.warn();
    if (this.tutorial) {
      this.tutorial = false;
      this.hud.hideHint();
    }
  }

  handle(event) {
    const world = this.world;
    if (event.type === 'break') {
      const piece = world.pieces[event.id];
      this.scene.breakView(event);
      const at = this.scene.toClient({ x: event.x, y: event.y });
      this.fx.burst(at.x, at.y, piece.color, 3);
      this.sfx.smash(piece.kind === 'jar');
      this.hud.setTargets(world.targetsLeft, world.level.vases.length + world.level.jars.length);
    } else if (event.type === 'hit') {
      this.sfx.thud(event.strength);
      this.scene.kick(Math.min(0.22, event.strength * 0.012));
      if (event.strength > 7) {
        const at = this.scene.toClient({ x: event.x, y: event.y - 0.35 });
        this.fx.spark(at.x, at.y, '#fff3dc');
      }
    } else if (event.type === 'remove') {
      this.scene.removeView(event);
    } else if (event.type === 'won') {
      if (this.state !== 'playing') return;
      this.state = 'winning';
      this.pendingDrop = false;
      this.pointer = null;
      this.hud.hideHint();
      this.scene.after(WIN_CARD_DELAY, () => this.win());
    } else if (event.type === 'reload') {
      if (this.state !== 'playing') return;
      this.scene.reload();
      this.sfx.reload();
    } else if (event.type === 'lost') {
      if (this.state !== 'playing') return;
      this.state = 'losing';
      this.pendingDrop = false;
      this.scene.after(FAIL_CARD_DELAY, () => this.lose());
    }
  }

  win() {
    if (this.state !== 'winning') return;
    this.state = 'ended';
    const level = this.levels[this.levelIndex];
    this.save.done[level.id] = true;
    this.save.coins += level.reward;
    storeSave(this.save);
    this.fx.confetti();
    this.sfx.win();
    this.hud.setCoins(this.save.coins, true);
    this.scene.after(0.75, () => {
      this.hud.showWin({
        reward: level.reward,
        spare: this.world.ballsLeft,
        hasNext: this.levelIndex < this.levels.length - 1,
      });
    });
  }

  lose() {
    if (this.state !== 'losing') return;
    this.state = 'ended';
    this.sfx.lose();
    this.hud.showFail({ targetsLeft: this.world.targetsLeft });
  }
}

async function boot() {
  const params = new URLSearchParams(location.search);
  const loading = document.getElementById('loading');

  try {
    await Promise.race([document.fonts.load("700 80px 'Fredoka'"), new Promise((resolve) => setTimeout(resolve, 1500))]);
  } catch {
    // The HUD falls back to the system font.
  }

  let game;
  try {
    game = new Game();
  } catch (error) {
    console.error(error);
    loading.textContent = 'This device could not start WebGL.';
    return;
  }
  window.DS = game;

  const level = Number.parseInt(params.get('level') ?? '', 10);
  if (Number.isInteger(level) && level >= 1 && level <= game.levels.length) game.startLevel(level - 1);
  else game.showMenu();
  requestAnimationFrame(() => game.hud.hideLoading());
}

boot();
