const canvas = document.querySelector('#game-canvas');
const ctx = canvas.getContext('2d');
const overlay = document.querySelector('#overlay');
const overlayKicker = document.querySelector('#overlay-kicker');
const overlayTitle = document.querySelector('#overlay-title');
const overlayMessage = document.querySelector('#overlay-message');
const startButton = document.querySelector('#start-button');
const restartButton = document.querySelector('#restart-button');
const modeButtons = [...document.querySelectorAll('.mode-button')];
const modeStatus = document.querySelector('#mode-status');
const leftLabel = document.querySelector('#left-label');
const leftStatus = document.querySelector('#left-status');
const rightLabel = document.querySelector('#right-label');
const rightStatus = document.querySelector('#right-status');
const levelStatus = document.querySelector('#level-status');
const objectiveText = document.querySelector('#objective-text');

const WORLD = { width: canvas.width, height: canvas.height };
const keys = new Set();
let mode = 'solo';
let gameState = 'ready';
let level = 1;
let tanks = [];
let bullets = [];
let particles = [];
let obstacles = [];
let lastTime = 0;

const controls = {
  p1: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', shoot: 'Space' },
  p2: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', shoot: 'Enter' },
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const random = (min, max) => Math.random() * (max - min) + min;
const rectsOverlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

function createTank(options) {
  return {
    x: options.x,
    y: options.y,
    w: 38,
    h: 38,
    color: options.color,
    accent: options.accent,
    name: options.name,
    type: options.type,
    health: 100,
    maxHealth: 100,
    speed: options.speed ?? 145,
    direction: options.direction ?? 0,
    cooldown: 0,
    aiTimer: 0,
    aiTurn: 0,
    alive: true,
  };
}

function mapForLevel() {
  return [
    { x: 200, y: 110, w: 135, h: 35 }, { x: 535, y: 100, w: 140, h: 35 },
    { x: 400, y: 250, w: 42, h: 135 }, { x: 710, y: 275, w: 125, h: 38 },
    { x: 130, y: 425, w: 150, h: 35 }, { x: 520, y: 475, w: 150, h: 35 },
    { x: 760, y: 470, w: 36, h: 100 },
  ];
}

function resetGame() {
  level = 1;
  startLevel();
}

function startLevel() {
  obstacles = mapForLevel();
  bullets = [];
  particles = [];
  const playerOne = createTank({ x: 72, y: 310, color: '#64d7c3', accent: '#d9fff7', name: '玩家 1', type: 'p1', direction: 0 });

  if (mode === 'versus') {
    tanks = [
      playerOne,
      createTank({ x: 850, y: 310, color: '#ef9255', accent: '#ffe0bc', name: '玩家 2', type: 'p2', direction: Math.PI }),
    ];
  } else {
    const enemySpots = [
      [815, 65], [820, 375], [585, 570], [510, 55], [900, 560],
    ];
    tanks = [playerOne, ...enemySpots.slice(0, Math.min(2 + level, enemySpots.length)).map((spot, index) => createTank({
      x: spot[0], y: spot[1], color: '#e66f58', accent: '#ffd0b2', name: `敌军 ${index + 1}`, type: 'enemy', direction: Math.PI, speed: 95 + level * 10,
    }))];
  }
  gameState = 'running';
  hideOverlay();
  updateUi();
}

function showOverlay(kicker, title, message, buttonText) {
  overlayKicker.textContent = kicker;
  overlayTitle.textContent = title;
  overlayMessage.textContent = message;
  startButton.textContent = buttonText;
  overlay.classList.add('is-visible');
}

function hideOverlay() { overlay.classList.remove('is-visible'); }

function finishGame(title, message) {
  gameState = 'finished';
  keys.clear();
  showOverlay(mode === 'solo' ? `第 ${level} 关结束` : '对战结束', title, message, mode === 'solo' ? '重新开始' : '再来一局');
}

function tryMove(tank, dx, dy) {
  const oldX = tank.x;
  const oldY = tank.y;
  tank.x = clamp(tank.x + dx, 0, WORLD.width - tank.w);
  tank.y = clamp(tank.y + dy, 0, WORLD.height - tank.h);
  const blocked = obstacles.some((wall) => rectsOverlap(tank, wall)) || tanks.some((other) => other !== tank && other.alive && rectsOverlap(tank, other));
  if (blocked) {
    tank.x = oldX;
    tank.y = oldY;
    return false;
  }
  return true;
}

function fire(tank) {
  if (!tank.alive || tank.cooldown > 0) return;
  tank.cooldown = tank.type === 'enemy' ? 1.15 : .55;
  const speed = 380;
  const barrelLength = 28;
  bullets.push({
    x: tank.x + tank.w / 2 + Math.cos(tank.direction) * barrelLength,
    y: tank.y + tank.h / 2 + Math.sin(tank.direction) * barrelLength,
    vx: Math.cos(tank.direction) * speed,
    vy: Math.sin(tank.direction) * speed,
    owner: tank,
    radius: 5,
    life: 1.7,
  });
}

function updatePlayer(tank, keyset, dt) {
  let dx = 0;
  let dy = 0;
  if (keys.has(keyset.up)) dy -= 1;
  if (keys.has(keyset.down)) dy += 1;
  if (keys.has(keyset.left)) dx -= 1;
  if (keys.has(keyset.right)) dx += 1;
  if (dx || dy) {
    const length = Math.hypot(dx, dy);
    dx /= length;
    dy /= length;
    tank.direction = Math.atan2(dy, dx);
    tryMove(tank, dx * tank.speed * dt, dy * tank.speed * dt);
  }
  if (keys.has(keyset.shoot)) fire(tank);
}

function updateEnemy(enemy, target, dt) {
  const dx = target.x - enemy.x;
  const dy = target.y - enemy.y;
  const desired = Math.atan2(dy, dx);
  enemy.direction += Math.atan2(Math.sin(desired - enemy.direction), Math.cos(desired - enemy.direction)) * Math.min(1, dt * 2.4);
  enemy.aiTimer -= dt;
  const moved = tryMove(enemy, Math.cos(enemy.direction) * enemy.speed * dt, Math.sin(enemy.direction) * enemy.speed * dt);
  if (!moved || enemy.aiTimer <= 0) {
    enemy.aiTimer = random(.35, 1.1);
    enemy.direction += random(-1.25, 1.25);
  }
  if (Math.hypot(dx, dy) < 350 && Math.abs(Math.atan2(Math.sin(desired - enemy.direction), Math.cos(desired - enemy.direction))) < .28) fire(enemy);
}

function damageTank(tank) {
  tank.health = Math.max(0, tank.health - 25);
  explode(tank.x + tank.w / 2, tank.y + tank.h / 2, tank.color);
  if (tank.health === 0) {
    tank.alive = false;
    explode(tank.x + tank.w / 2, tank.y + tank.h / 2, '#ffd166', 24);
  }
}

function explode(x, y, color, amount = 9) {
  for (let index = 0; index < amount; index += 1) {
    particles.push({ x, y, vx: random(-120, 120), vy: random(-120, 120), life: random(.25, .65), size: random(2, 5), color });
  }
}

function updateBullets(dt) {
  bullets = bullets.filter((bullet) => {
    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;
    bullet.life -= dt;
    const wallHit = obstacles.some((wall) => bullet.x > wall.x && bullet.x < wall.x + wall.w && bullet.y > wall.y && bullet.y < wall.y + wall.h);
    if (wallHit) { explode(bullet.x, bullet.y, '#c6ba83', 5); return false; }
    const hit = tanks.find((tank) => tank.alive && tank !== bullet.owner && bullet.x > tank.x && bullet.x < tank.x + tank.w && bullet.y > tank.y && bullet.y < tank.y + tank.h);
    if (hit) { damageTank(hit); return false; }
    return bullet.life > 0 && bullet.x > 0 && bullet.x < WORLD.width && bullet.y > 0 && bullet.y < WORLD.height;
  });
}

function updateParticles(dt) {
  particles = particles.filter((particle) => {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vx *= .91;
    particle.vy *= .91;
    particle.life -= dt;
    return particle.life > 0;
  });
}

function update(dt) {
  if (gameState !== 'running') return;
  tanks.forEach((tank) => { tank.cooldown = Math.max(0, tank.cooldown - dt); });
  const p1 = tanks.find((tank) => tank.type === 'p1');
  const p2 = tanks.find((tank) => tank.type === 'p2');
  if (p1?.alive) updatePlayer(p1, controls.p1, dt);
  if (p2?.alive) updatePlayer(p2, controls.p2, dt);
  tanks.filter((tank) => tank.type === 'enemy' && tank.alive).forEach((enemy) => updateEnemy(enemy, p1, dt));
  updateBullets(dt);
  updateParticles(dt);
  checkWinCondition();
  updateUi();
}

function checkWinCondition() {
  const p1 = tanks.find((tank) => tank.type === 'p1');
  const p2 = tanks.find((tank) => tank.type === 'p2');
  if (mode === 'solo') {
    const enemies = tanks.filter((tank) => tank.type === 'enemy');
    if (!p1.alive) finishGame('战车已被摧毁', `你守到了第 ${level} 关。重新整备后再出击。`);
    else if (enemies.every((enemy) => !enemy.alive)) {
      if (level >= 3) finishGame('全线告捷', '三道防线已经清除，战场属于你。');
      else { level += 1; startLevel(); }
    }
  } else if (!p1.alive || !p2.alive) {
    const winner = p1.alive ? '玩家 1 获胜' : '玩家 2 获胜';
    finishGame(winner, '对方战车已被摧毁。');
  }
}

function drawGrid() {
  ctx.fillStyle = '#17332a';
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  ctx.strokeStyle = 'rgba(189, 230, 183, .06)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= WORLD.width; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, WORLD.height); ctx.stroke(); }
  for (let y = 0; y <= WORLD.height; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WORLD.width, y); ctx.stroke(); }
}

function drawObstacle(wall) {
  ctx.fillStyle = '#817356';
  ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
  ctx.fillStyle = '#9e8a63';
  for (let y = wall.y + 5; y < wall.y + wall.h; y += 14) {
    for (let x = wall.x + ((Math.floor((y - wall.y) / 14) % 2) * 12); x < wall.x + wall.w; x += 26) ctx.fillRect(x, y, 21, 9);
  }
  ctx.strokeStyle = '#554b39';
  ctx.strokeRect(wall.x, wall.y, wall.w, wall.h);
}

function drawTank(tank) {
  if (!tank.alive) return;
  const cx = tank.x + tank.w / 2;
  const cy = tank.y + tank.h / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tank.direction);
  ctx.fillStyle = '#0b1517';
  ctx.fillRect(-20, -17, 40, 34);
  ctx.fillStyle = tank.color;
  ctx.fillRect(-17, -14, 34, 28);
  ctx.fillStyle = tank.accent;
  ctx.fillRect(-2, -9, 15, 18);
  ctx.fillStyle = '#17262a';
  ctx.fillRect(10, -4, 24, 8);
  ctx.restore();
  ctx.fillStyle = 'rgba(6, 12, 13, .7)';
  ctx.fillRect(tank.x, tank.y - 10, tank.w, 5);
  ctx.fillStyle = tank.type === 'enemy' ? '#ee7056' : '#69d7be';
  ctx.fillRect(tank.x, tank.y - 10, tank.w * (tank.health / tank.maxHealth), 5);
}

function draw() {
  drawGrid();
  obstacles.forEach(drawObstacle);
  bullets.forEach((bullet) => { ctx.fillStyle = bullet.owner.type === 'enemy' ? '#ff946f' : '#fff1ad'; ctx.beginPath(); ctx.arc(bullet.x, bullet.y, bullet.radius, 0, Math.PI * 2); ctx.fill(); });
  tanks.forEach(drawTank);
  particles.forEach((particle) => { ctx.globalAlpha = Math.min(1, particle.life * 2.2); ctx.fillStyle = particle.color; ctx.fillRect(particle.x, particle.y, particle.size, particle.size); });
  ctx.globalAlpha = 1;
}

function updateUi() {
  const p1 = tanks.find((tank) => tank.type === 'p1');
  const p2 = tanks.find((tank) => tank.type === 'p2');
  modeStatus.textContent = mode === 'solo' ? '单人闯关' : '双人对战';
  leftLabel.textContent = mode === 'solo' ? '玩家生命' : '玩家 1 生命';
  leftStatus.textContent = p1 ? p1.health : '100';
  rightLabel.textContent = mode === 'solo' ? '敌军剩余' : '玩家 2 生命';
  rightStatus.textContent = mode === 'solo' ? tanks.filter((tank) => tank.type === 'enemy' && tank.alive).length : (p2 ? p2.health : '100');
  levelStatus.textContent = mode === 'solo' ? level : 'VS';
  objectiveText.textContent = mode === 'solo' ? '清除敌军，进入下一关。' : '击毁对方战车，赢下对战。';
}

function loop(time) {
  const dt = Math.min(.034, (time - lastTime) / 1000 || 0);
  lastTime = time;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

function selectMode(nextMode) {
  mode = nextMode;
  modeButtons.forEach((button) => button.classList.toggle('is-active', button.dataset.mode === mode));
  document.querySelector('.two-player-controls').style.display = mode === 'versus' ? '' : '';
  gameState = 'ready';
  tanks = [];
  bullets = [];
  particles = [];
  obstacles = mapForLevel();
  updateUi();
  showOverlay(mode === 'solo' ? '准备出击' : '本地对战', mode === 'solo' ? '清除敌军，夺回阵地' : '两辆战车，一座战场', mode === 'solo' ? '使用 WASD 移动，空格射击。' : '玩家 1：WASD + 空格。玩家 2：方向键 + Enter。', '开始游戏');
}

window.addEventListener('keydown', (event) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(event.code)) event.preventDefault();
  keys.add(event.code);
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());
modeButtons.forEach((button) => button.addEventListener('click', () => selectMode(button.dataset.mode)));
startButton.addEventListener('click', () => resetGame());
restartButton.addEventListener('click', () => { resetGame(); });

obstacles = mapForLevel();
updateUi();
requestAnimationFrame(loop);
