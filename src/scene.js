// Three.js view of a World: the base, the ground, the crane with its ball and
// every piece of the structure. The World decides what happens (physics and
// rules); this file only shows it.
//
// The level lies in the (x, y) plane with y up, z comes toward the player.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { BALL_R, BALL_Y, BASE_H, BASE_W, BEAM_Y, CRANE_MAX_X, CRANE_MIN_X, GROUND_Y } from './config.js';
import {
  createBall,
  createBase,
  createCrane,
  createGround,
  createJar,
  createPlank,
  createStone,
  createVase,
  gemGeometry,
  gemMaterial,
  guideDot,
  guideRing,
  setEnvironmentMap,
  shardGeometry,
  shardMaterial,
} from './models.js';

const PITCH = THREE.MathUtils.degToRad(7); // the camera looks down on the level a little
const FOV = 26;
const GAME_BAND = { top: 0.16, bottom: 0.985 }; // share of the frame the level may use
const MENU_BAND = { top: 0.33, bottom: 0.66 };
const VIEW_X = BASE_W / 2 + 0.55;

const MAST_X = -VIEW_X + 0.25;
const ARM_FROM = MAST_X - 1.2;
const ARM_TO = CRANE_MAX_X + 0.75;
const PULLEY_Y = BEAM_Y - 0.72; // where the cable leaves the trolley
const HANG_TOP = BALL_Y + BALL_R + 0.25; // the hook while a ball hangs from it
const REST_TOP = PULLEY_Y - 0.45; // the hook with nothing on it
const TROLLEY_SPEED = 14; // units a second, at most
const GUIDE_STEP = 0.3;
const SHAKE_DECAY = 7;

export const ease = {
  linear: (t) => t,
  outCubic: (t) => 1 - (1 - t) ** 3,
  inCubic: (t) => t * t * t,
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outBack: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
};

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export class GameScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.NoToneMapping; // keeps the toy colours fully saturated
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envMap = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    setEnvironmentMap(this.envMap);

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#f3dcc0', 1.25));
    this.keyLight = new THREE.DirectionalLight('#ffffff', 1.7);
    this.keyLight.position.set(-5, 14, 10);
    this.keyLight.target.position.set(0, 2, 0);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.03;
    this.keyLight.shadow.radius = 3;
    const shadowCam = this.keyLight.shadow.camera;
    shadowCam.near = 1;
    shadowCam.far = 50;
    shadowCam.left = shadowCam.bottom = -9;
    shadowCam.right = shadowCam.top = 9;
    this.scene.add(this.keyLight, this.keyLight.target);

    this.camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 2, 300);
    this.cameraBase = new THREE.Vector3();

    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.levelGroup = new THREE.Group();
    this.root.add(this.levelGroup);

    // The set, built once: base, ground and crane.
    this.root.add(createBase(BASE_W, BASE_H));
    this.root.add(createGround(GROUND_Y));
    this.crane = createCrane({ armFrom: ARM_FROM, armTo: ARM_TO, armY: BEAM_Y, mastX: MAST_X, groundY: GROUND_Y });
    this.root.add(this.crane.group);
    this.heldBall = createBall();
    this.root.add(this.heldBall);

    this.guide = new THREE.InstancedMesh(guideDot().geometry, guideDot().material, 40);
    this.guide.count = 0;
    this.guideRing = guideRing();
    this.root.add(this.guide, this.guideRing);

    this.world = null;
    this.menu = false;
    this.views = []; // piece views, by piece id
    this.shards = [];
    this.shardGeo = shardGeometry();
    this.gemGeo = gemGeometry();
    this.materials = new Map();

    this.craneX = 0; // where the trolley is
    this.craneTarget = 0; // where it is heading
    this.craneVel = 0;
    this.swing = 0;
    this.swingVel = 0;
    this.hookTop = HANG_TOP;
    this.holding = true; // a ball hangs from the hook
    this.armed = true; // ...and is all the way down, ready to drop
    this.guideOn = false;
    this.guideFade = 0;
    this.shake = 0;

    // Hooks for sound and effects; main.js fills these in.
    this.on = { landed: null };

    this.tweens = [];
    this.time = 0;
    this.width = 360;
    this.height = 640;
    this.onUpdate = null;
    this.onFrame = null;
    this.raf = 0;

    this.v3 = new THREE.Vector3();
    this.m4 = new THREE.Matrix4();
    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  }

  // ------------------------------------------------------------ sizing ----

  resize(width, height) {
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.fitCamera();
  }

  // Backs the camera off until the level fits its band of the frame, then
  // slides the picture to centre it there.
  fitCamera() {
    const band = this.menu ? MENU_BAND : GAME_BAND;
    const points = [];
    for (const x of [-VIEW_X, VIEW_X]) points.push([x, GROUND_Y - 0.3, 1.0], [x, BEAM_Y + 0.75, 0]);
    const ys = points.map((p) => p[1]);
    const target = new THREE.Vector3(0, (Math.min(...ys) + Math.max(...ys)) / 2, 0);
    const back = new THREE.Vector3(0, Math.sin(PITCH), Math.cos(PITCH));
    const camera = this.camera;
    camera.aspect = this.width / this.height;
    camera.clearViewOffset();

    const probe = new THREE.Vector3();
    const measure = (distance) => {
      camera.position.copy(target).addScaledVector(back, distance);
      camera.up.set(0, 1, 0);
      camera.lookAt(target);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      let maxX = 0;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const [x, y, z] of points) {
        probe.set(x, y, z).project(camera);
        maxX = Math.max(maxX, Math.abs(probe.x));
        minY = Math.min(minY, probe.y);
        maxY = Math.max(maxY, probe.y);
      }
      return { maxX, minY, maxY };
    };

    let lo = 4;
    let hi = 250;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      const m = measure(mid);
      if (m.maxX <= 1.0 && m.maxY - m.minY <= 2 * (band.bottom - band.top)) hi = mid;
      else lo = mid;
    }
    const m = measure(hi);
    const wanted = 1 - (band.top + band.bottom); // where the middle of the band is, in NDC
    const shift = (((m.maxY + m.minY) / 2 - wanted) / 2) * this.height;
    camera.setViewOffset(this.width, this.height, 0, -shift, this.width, this.height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    this.cameraBase.copy(camera.position);
  }

  // ------------------------------------------------------------- level ----

  clearLevel() {
    this.tweens = [];
    for (const shard of this.shards) this.root.remove(shard.mesh);
    this.shards = [];
    this.levelGroup.clear();
    this.views = [];
  }

  material(kind, color) {
    const key = `${kind}:${color}`;
    if (!this.materials.has(key)) this.materials.set(key, kind === 'gem' ? gemMaterial(color) : shardMaterial(color));
    return this.materials.get(key);
  }

  // Shows a fresh world. Returns how long the intro takes.
  loadLevel(world, { menu = false } = {}) {
    this.clearLevel();
    this.world = world;
    this.menu = menu;
    this.fitCamera();

    for (const piece of world.pieces) this.addView(piece);
    this.sync();

    // The pieces pop in from the bottom up.
    const order = [...this.views].filter(Boolean).sort((a, b) => a.piece.body.getPosition().y - b.piece.body.getPosition().y);
    order.forEach((view, i) => {
      view.group.scale.setScalar(0.001);
      this.tween({ delay: 0.05 + i * 0.04, dur: 0.32, ease: ease.outBack, update: (k) => view.group.scale.setScalar(Math.max(0.001, k)) });
    });
    const intro = 0.05 + order.length * 0.04 + 0.3;

    // The crane rolls in from the mast with a ball on.
    this.craneX = CRANE_MIN_X;
    this.craneTarget = menu ? -0.6 : 0;
    this.craneVel = 0;
    this.swing = 0;
    this.swingVel = 0;
    this.holding = world.ballsLeft > 0;
    this.armed = this.holding;
    this.heldBall.visible = this.holding;
    this.hookTop = this.holding ? HANG_TOP : REST_TOP;
    this.guideOn = false;
    this.guideFade = 0;
    return intro;
  }

  addView(piece) {
    let group;
    if (piece.kind === 'stone') group = createStone(piece.w, piece.h, piece.id);
    else if (piece.kind === 'plank') group = createPlank(piece.w, piece.h);
    else if (piece.kind === 'vase') group = createVase(piece.color, piece.w, piece.h);
    else if (piece.kind === 'jar') group = createJar(piece.color, piece.w, piece.h);
    else if (piece.kind === 'ball') group = createBall();
    else return null;
    const holder = new THREE.Group();
    holder.add(group);
    this.levelGroup.add(holder);
    const view = { piece, group: holder };
    this.views[piece.id] = view;
    return view;
  }

  sync() {
    for (const view of this.views) {
      if (!view || view.piece.gone) continue;
      const p = view.piece.body.getPosition();
      view.group.position.set(p.x, p.y, 0);
      view.group.rotation.z = view.piece.body.getAngle();
    }
  }

  // ---------------------------------------------------------- the crane ----

  aimAt(x) {
    this.craneTarget = clamp(x, CRANE_MIN_X, CRANE_MAX_X);
  }

  // Where the ball under the hook is now (it may swing a little).
  ballX() {
    return this.craneX + Math.sin(this.swing) * (this.hookTop - BALL_Y + 0.2);
  }

  atTarget() {
    return Math.abs(this.craneX - this.craneTarget) < 0.03 && Math.abs(this.craneVel) < 0.5;
  }

  setGuide(on) {
    this.guideOn = on;
  }

  // The ball comes off the hook; the world piece takes over from here.
  release(piece) {
    this.holding = false;
    this.armed = false;
    this.heldBall.visible = false;
    this.addView(piece);
    this.sync();
    this.guideOn = false;
    this.swingVel += this.swing * -2;
    this.tween({ key: 'hook', dur: 0.25, ease: ease.outCubic, update: (k) => (this.hookTop = lerp(HANG_TOP, REST_TOP, k)) });
  }

  // A new ball is lowered onto the hook. Returns how long it takes.
  reload() {
    if (this.holding) return 0;
    this.holding = true;
    this.heldBall.visible = true;
    this.heldBall.scale.setScalar(0.001);
    const from = this.hookTop;
    this.tween({
      key: 'hook',
      dur: 0.3,
      ease: ease.outBack,
      update: (k) => {
        this.hookTop = lerp(from, HANG_TOP, k);
        this.heldBall.scale.setScalar(Math.max(0.001, Math.min(1, k * 1.2)));
      },
      done: () => (this.armed = true),
    });
    return 0.3;
  }

  stepCrane(dt) {
    const prev = this.craneX;
    const diff = this.craneTarget - this.craneX;
    // Critically damped follow, capped in speed.
    const want = clamp(diff * 14, -TROLLEY_SPEED, TROLLEY_SPEED);
    this.craneVel = lerp(this.craneVel, want, 1 - Math.exp(-dt * 18));
    this.craneX += this.craneVel * dt;
    if (Math.abs(this.craneTarget - this.craneX) < 0.002) this.craneX = this.craneTarget;
    const accel = (this.craneX - prev) / Math.max(dt, 1e-4);

    // The ball swings a little behind the trolley.
    this.swingVel += (-this.swing * 40 - this.swingVel * 5 - accel * 0.06) * dt;
    this.swing = clamp(this.swing + this.swingVel * dt, -0.3, 0.3);

    const { trolley, cable, hook } = this.crane;
    trolley.position.x = this.craneX;
    const length = PULLEY_Y - this.hookTop;
    cable.scale.y = Math.max(0.01, length);
    cable.rotation.z = this.swing;
    hook.position.set(Math.sin(this.swing) * length, -0.2 - Math.cos(this.swing) * length, 0);
    hook.rotation.z = this.swing;

    if (this.holding) {
      const drop = this.hookTop - BALL_Y;
      this.heldBall.position.set(this.craneX + Math.sin(this.swing) * (length + drop), BEAM_Y - 0.72 - Math.cos(this.swing) * (length + drop), 0);
      this.heldBall.rotation.z = this.swing;
    }
  }

  stepGuide(dt) {
    const want = this.guideOn && this.holding && this.world && !this.menu ? 1 : 0;
    this.guideFade = clamp(this.guideFade + (want ? dt * 6 : -dt * 8), 0, 1);
    if (this.guideFade <= 0) {
      this.guide.count = 0;
      this.guideRing.visible = false;
      return;
    }
    const x = this.heldBall.position.x;
    const top = this.heldBall.position.y - BALL_R - 0.15;
    const land = this.world.landingY(x);
    const bottom = land - BALL_R;
    const offset = (this.time * 0.9) % GUIDE_STEP;
    let n = 0;
    for (let y = top - offset; y > bottom + 0.05 && n < 40; y -= GUIDE_STEP) {
      const fade = Math.min(1, (top - y) / 0.4);
      this.m4.makeScale(fade * this.guideFade, fade * this.guideFade, fade * this.guideFade).setPosition(x, y, 0.5);
      this.guide.setMatrixAt(n++, this.m4);
    }
    this.guide.count = n;
    this.guide.instanceMatrix.needsUpdate = true;
    this.guideRing.visible = true;
    this.guideRing.position.set(x, bottom + 0.02, 0.4);
    this.guideRing.rotation.x = -Math.PI / 2 + 0.25;
    this.guideRing.scale.setScalar(this.guideFade * (1 + Math.sin(this.time * 6) * 0.08));
  }

  // ------------------------------------------------------------ events ----

  // A target breaks: its view goes and pieces of it fly apart.
  breakView(event) {
    const view = this.views[event.id];
    if (!view) return;
    this.levelGroup.remove(view.group);
    const piece = view.piece;
    const center = new THREE.Vector3(event.x, event.y, 0);
    const pieces = piece.kind === 'vase' ? [piece.color, piece.color, '#fff3dc'] : ['#dff4ff', piece.color];
    const count = piece.kind === 'vase' ? 14 : 12;
    for (let i = 0; i < count; i++) {
      const color = pieces[i % pieces.length];
      const gem = piece.kind === 'jar' && color === piece.color;
      const mesh = new THREE.Mesh(gem ? this.gemGeo : this.shardGeo, this.material(gem ? 'gem' : 'shard', color));
      mesh.castShadow = true;
      const a = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 4;
      mesh.position.copy(center).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.3));
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      mesh.scale.setScalar(0.7 + Math.random() * 0.8);
      this.root.add(mesh);
      this.shards.push({
        mesh,
        v: new THREE.Vector3(Math.cos(a) * speed * 0.8 + event.vx * 0.3, Math.abs(Math.sin(a)) * speed + 2.5 + (gem ? 2 : 0), (Math.random() - 0.3) * speed * 0.6),
        spin: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
        life: 0,
        ttl: 0.9 + Math.random() * 0.5,
        size: mesh.scale.x,
      });
    }
    this.kick(0.12);
  }

  // A spent ball (or a piece that fell away) shrinks away.
  removeView(event) {
    const view = this.views[event.id];
    if (!view) return;
    this.views[event.id] = null;
    const group = view.group;
    if (event.cause === 'lost') {
      this.levelGroup.remove(group);
      return;
    }
    this.tween({
      dur: 0.3,
      ease: ease.inCubic,
      update: (k) => group.scale.setScalar(Math.max(0.001, 1 - k)),
      done: () => this.levelGroup.remove(group),
    });
  }

  kick(amount) {
    this.shake = Math.min(0.35, this.shake + amount);
  }

  stepShards(dt) {
    if (!this.shards.length) return;
    const floor = GROUND_Y + 0.05;
    this.shards = this.shards.filter((s) => {
      s.life += dt;
      s.v.y -= 22 * dt;
      s.mesh.position.addScaledVector(s.v, dt);
      const p = s.mesh.position;
      const onBase = Math.abs(p.x) < BASE_W / 2 && p.z < 0.9 && p.z > -0.9;
      const surface = onBase ? 0.05 : floor;
      if (p.y < surface && s.v.y < 0) {
        p.y = surface;
        s.v.y *= -0.3;
        s.v.x *= 0.6;
        s.v.z *= 0.6;
        s.spin.multiplyScalar(0.5);
      }
      s.mesh.rotation.x += s.spin.x * dt;
      s.mesh.rotation.y += s.spin.y * dt;
      s.mesh.rotation.z += s.spin.z * dt;
      const k = s.life / s.ttl;
      s.mesh.scale.setScalar(s.size * (k < 0.7 ? 1 : Math.max(0.001, 1 - (k - 0.7) / 0.3)));
      if (k >= 1) {
        this.root.remove(s.mesh);
        return false;
      }
      return true;
    });
  }

  // --------------------------------------------------------- projection ----

  toClient(world) {
    const rect = this.canvas.getBoundingClientRect();
    const v = this.v3.set(world.x, world.y, world.z ?? 0).project(this.camera);
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }

  // The world x under a client position, on the plane of the level.
  worldX(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, 1 - ((clientY - rect.top) / rect.height) * 2);
    this.ray.setFromCamera(ndc, this.camera);
    const hit = this.ray.ray.intersectPlane(this.plane, this.v3);
    return hit ? hit.x : this.craneTarget;
  }

  // ---------------------------------------------------------- animation ----

  tween({ key = null, delay = 0, dur = 0.3, ease: fn = ease.linear, update, done }) {
    if (key) this.cancel(key);
    this.tweens.push({ key, t: -delay, dur, fn, update, done });
  }

  cancel(key) {
    this.tweens = this.tweens.filter((tw) => tw.key !== key);
  }

  after(seconds, done) {
    this.tween({ delay: Math.max(0, seconds), dur: 0.0001, update: () => {}, done });
  }

  step(dt) {
    this.time += dt;
    const active = this.tweens;
    this.tweens = [];
    const finished = [];
    for (const tw of active) {
      tw.t += dt;
      if (tw.t < 0) {
        this.tweens.push(tw);
        continue;
      }
      const k = Math.min(1, tw.t / tw.dur);
      tw.update(tw.fn(k), k);
      if (k < 1) this.tweens.push(tw);
      else if (tw.done) finished.push(tw.done);
    }
    for (const done of finished) done();

    this.stepCrane(dt);
    this.sync();
    this.stepGuide(dt);
    this.stepShards(dt);

    // Camera shake after hard hits.
    this.shake = Math.max(0, this.shake - this.shake * SHAKE_DECAY * dt - dt * 0.05);
    const s = this.shake;
    this.camera.position.set(
      this.cameraBase.x + (Math.random() - 0.5) * s * 0.6,
      this.cameraBase.y + (Math.random() - 0.5) * s * 0.6,
      this.cameraBase.z,
    );
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  start() {
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.frame(dt);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  // One frame: game logic (physics), then the view, then overlays.
  frame(dt) {
    if (this.onUpdate) this.onUpdate(dt);
    this.step(dt);
    this.render();
    if (this.onFrame) this.onFrame(dt);
  }
}

