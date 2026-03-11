// ==========================================
// CONFIGURATION & BALANCE
// ==========================================
const CONFIG = {
    PLAYER_BASE_SPEED: 3.0,
    PLAYER_BASE_HP: 100,
    PLAYER_FIRE_RATE: 0.3, // seconds between shots
    PROJECTILE_SPEED: 8.0,
    RELIC_CAPTURE_TIME: 45, // roughly 3-5 mins total stage duration including fights
};

// Speed strict tiers relative to Player (3.0)
const ENEMY_TYPES = {
    // Basic (Always slower, simple chase/support)
    'Forest Sprite': { tier: 'basic', speed: 2.2, maxHp: 30, color: '#88ff88', behave: 'chase', r: 12, dmg: 5 },
    'Stone Golem':   { tier: 'basic', speed: 1.5, maxHp: 80, color: '#999999', behave: 'chase', r: 18, dmg: 15 },
    'Bloom Priest':  { tier: 'basic', speed: 2.0, maxHp: 40, color: '#ff88ff', behave: 'support', r: 14, dmg: 0 },
    
    // Mid-tier (Roughly equal speed)
    'Spirit Archer': { tier: 'mid', speed: 2.8, maxHp: 35, color: '#88ffff', behave: 'ranged', r: 14, dmg: 8 },
    'Relic Guardian':{ tier: 'mid', speed: 3.0, maxHp: 50, color: '#ffff88', behave: 'defend', r: 16, dmg: 10 },
    
    // Hard (Slightly faster, aggressive tactics)
    'Relic Hunter':  { tier: 'hard', speed: 3.5, maxHp: 50, color: '#ff8844', behave: 'intercept', r: 15, dmg: 12 },
    'Wind Phantom':  { tier: 'hard', speed: 3.6, maxHp: 35, color: '#ffffff', behave: 'dash', r: 12, dmg: 10 },

    // Elite (Faster, dangerous, later stages)
    'Shadow Stalker':{ tier: 'elite', speed: 4.2, maxHp: 60, color: '#444444', behave: 'stealth', r: 14, dmg: 20 },
    'Storm Warden':  { tier: 'elite', speed: 4.0, maxHp: 100, color: '#4488ff', behave: 'ranged_fast', r: 18, dmg: 15 }
};

// ==========================================
// STATE & DATA
// ==========================================
let canvas, ctx;
let lastTime = 0;
let gameState = 'menu'; // menu, playing, upgrade, gameover, win
let currentStageIndex = 0;

let keys = {};
let mouse = { x: 0, y: 0, worldX: 0, worldY: 0, isDown: false };
let camera = { x: 0, y: 0 };

let player, enemies, projectiles, particles, obstacles, relics, flora;
let timeAlive = 0;
let spawnTimer = 0;

const playerStats = {
    speedMult: 1.0,
    dmgMult: 1.0,
    hpMult: 1.0,
    fireMult: 1.0
};

// ==========================================
// CLASSES
// ==========================================
class Player {
    constructor(x, y) {
        this.x = x; this.y = y;
        this.r = 14;
        this.hp = CONFIG.PLAYER_BASE_HP * playerStats.hpMult;
        this.maxHp = this.hp;
        this.speed = CONFIG.PLAYER_BASE_SPEED * playerStats.speedMult;
        this.fireCooldown = 0;
    }
}

class Enemy {
    constructor(x, y, type) {
        this.x = x; this.y = y;
        let template = ENEMY_TYPES[type];
        this.type = type;
        this.r = template.r;
        this.hp = template.maxHp;
        this.maxHp = template.maxHp;
        this.speed = template.speed;
        this.behave = template.behave;
        this.color = template.color;
        this.dmg = template.dmg;
        this.abilityTimer = 0;
        this.vx = 0; this.vy = 0;
    }
}

class Obstacle {
    constructor(x, y, w, h, type) {
        this.x = x; this.y = y; this.w = w; this.h = h;
        this.type = type; 
        
        // Define obstacle properties
        if (type === 'log') {
            this.blocksMove = true; this.blocksVision = false; // Partial cover
        } else if (type === 'ruin' || type === 'pillar') {
            this.blocksMove = true; this.blocksVision = true;
        } else if (type === 'crystal') {
            this.blocksMove = true; this.blocksVision = true;
        }
    }
}

class Relic {
    constructor(x, y) {
        this.x = x; this.y = y;
        this.r = 40;
        this.progress = 0;
        this.captured = false;
    }
}

class Projectile {
    constructor(x, y, vx, vy, isPlayer, dmg) {
        this.x = x; this.y = y;
        this.vx = vx; this.vy = vy;
        this.isPlayer = isPlayer;
        this.dmg = dmg;
        this.life = 2.0; // seconds
        this.r = 4;
    }
}

// ==========================================
// LEVEL VARIETY
// ==========================================
const STAGES = [
    {
        name: "Open Meadow",
        w: 1600, h: 1200, bg: '#1a2b1f',
        relics: [{x: 400, y: 600}, {x: 1200, y: 600}],
        enemies: ['Forest Sprite', 'Stone Golem', 'Bloom Priest'],
        spawnRate: 2.5,
        genObstacles: () => {
            let obs = [];
            for(let i=0; i<15; i++) obs.push(new Obstacle(Math.random()*1400+100, Math.random()*1000+100, 80, 20, 'log'));
            for(let i=0; i<8; i++) obs.push(new Obstacle(Math.random()*1400+100, Math.random()*1000+100, 40, 40, 'pillar'));
            return obs;
        }
    },
    {
        name: "Forest Ruins",
        w: 1800, h: 1400, bg: '#17201c',
        relics: [{x: 500, y: 500}, {x: 1300, y: 500}, {x: 900, y: 1100}],
        enemies: ['Forest Sprite', 'Bloom Priest', 'Spirit Archer', 'Relic Guardian'],
        spawnRate: 2.0,
        genObstacles: () => {
            let obs = [];
            // Create ruin chokepoints
            obs.push(new Obstacle(600, 300, 40, 400, 'ruin'));
            obs.push(new Obstacle(1160, 300, 40, 400, 'ruin'));
            obs.push(new Obstacle(700, 900, 400, 40, 'ruin'));
            for(let i=0; i<10; i++) obs.push(new Obstacle(Math.random()*1600+100, Math.random()*1200+100, 100, 30, 'log'));
            return obs;
        }
    },
    {
        name: "Crystal Valley",
        w: 1800, h: 1400, bg: '#181a25',
        relics: [{x: 400, y: 700}, {x: 1400, y: 700}],
        enemies: ['Stone Golem', 'Spirit Archer', 'Relic Hunter', 'Wind Phantom'],
        spawnRate: 1.8,
        genObstacles: () => {
            let obs = [];
            // Narrow crystal paths
            for(let i=0; i<25; i++) {
                let w = 40 + Math.random()*60; let h = 40 + Math.random()*60;
                obs.push(new Obstacle(Math.random()*1600+100, Math.random()*1200+100, w, h, 'crystal'));
            }
            return obs;
        }
    },
    {
        name: "Ancient Garden",
        w: 2000, h: 2000, bg: '#111513',
        relics: [{x: 1000, y: 1000}, {x: 400, y: 400}, {x: 1600, y: 1600}],
        enemies: ['Bloom Priest', 'Spirit Archer', 'Relic Hunter', 'Shadow Stalker', 'Storm Warden'],
        spawnRate: 1.5,
        genObstacles: () => {
            let obs = [];
            // Center ruin ring with gaps
            obs.push(new Obstacle(700, 700, 200, 40, 'ruin'));
            obs.push(new Obstacle(1100, 700, 200, 40, 'ruin'));
            obs.push(new Obstacle(700, 1260, 200, 40, 'ruin'));
            obs.push(new Obstacle(1100, 1260, 200, 40, 'ruin'));
            obs.push(new Obstacle(700, 700, 40, 200, 'ruin'));
            obs.push(new Obstacle(700, 1100, 40, 200, 'ruin'));
            obs.push(new Obstacle(1260, 700, 40, 200, 'ruin'));
            obs.push(new Obstacle(1260, 1100, 40, 200, 'ruin'));
            // Scatter logs and pillars
            for(let i=0; i<20; i++) obs.push(new Obstacle(Math.random()*1800+100, Math.random()*1800+100, 40, 40, 'pillar'));
            return obs;
        }
    }
];

// ==========================================
// INITIALIZATION
// ==========================================
window.onload = () => {
    canvas = document.getElementById('gameCanvas');
    ctx = canvas.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
    
    // Inputs
    window.addEventListener('keydown', e => keys[e.code] = true);
    window.addEventListener('keyup', e => keys[e.code] = false);
    window.addEventListener('mousemove', e => {
        mouse.x = e.clientX; mouse.y = e.clientY;
    });
    window.addEventListener('mousedown', e => mouse.isDown = true);
    window.addEventListener('mouseup', e => mouse.isDown = false);
    
    document.getElementById('start-btn').onclick = () => {
        gameState = 'playing';
        document.getElementById('main-menu').classList.add('hidden');
        document.getElementById('ui-layer').classList.remove('hidden');
        initStage(0);
        requestAnimationFrame(gameLoop);
    };
};

function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}

function initStage(index) {
    let stage = STAGES[index];
    player = new Player(stage.w / 2, stage.h / 2);
    enemies = [];
    projectiles = [];
    particles = [];
    obstacles = stage.genObstacles();
    relics = stage.relics.map(r => new Relic(r.x, r.y));
    
    // Generate magical flora
    flora = [];
    for(let i=0; i<150; i++) {
        flora.push({
            x: Math.random() * stage.w, y: Math.random() * stage.h,
            r: Math.random() * 3 + 1,
            offset: Math.random() * Math.PI * 2,
            color: Math.random() > 0.5 ? '#44ffaa' : '#aa44ff'
        });
    }
    
    timeAlive = 0;
    spawnTimer = 2.0;
}

// ==========================================
// CORE LOOP
// ==========================================
function gameLoop(timestamp) {
    let dt = (timestamp - lastTime) / 1000;
    if (dt > 0.1) dt = 0.1; // Cap delta
    lastTime = timestamp;

    if (gameState === 'playing') {
        update(dt);
        draw();
    }
    if (gameState === 'playing' || gameState === 'gameover' || gameState === 'upgrade') {
        requestAnimationFrame(gameLoop);
    }
}

function update(dt) {
    timeAlive += dt;
    let stage = STAGES[currentStageIndex];

    // Mouse world pos
    mouse.worldX = mouse.x + camera.x;
    mouse.worldY = mouse.y + camera.y;

    // Player Move
    let dx = 0, dy = 0;
    if (keys['KeyW']) dy -= 1;
    if (keys['KeyS']) dy += 1;
    if (keys['KeyA']) dx -= 1;
    if (keys['KeyD']) dx += 1;
    
    if (dx !== 0 || dy !== 0) {
        let len = Math.hypot(dx, dy);
        dx = (dx/len) * player.speed * 60 * dt;
        dy = (dy/len) * player.speed * 60 * dt;
        slideEntity(player, dx, dy, obstacles);
    }

    // Keep in bounds
    player.x = Math.max(player.r, Math.min(stage.w - player.r, player.x));
    player.y = Math.max(player.r, Math.min(stage.h - player.r, player.y));

    // Player Fire
    player.fireCooldown -= dt;
    if (mouse.isDown && player.fireCooldown <= 0) {
        let angle = Math.atan2(mouse.worldY - player.y, mouse.worldX - player.x);
        let vx = Math.cos(angle) * CONFIG.PROJECTILE_SPEED * 60;
        let vy = Math.sin(angle) * CONFIG.PROJECTILE_SPEED * 60;
        projectiles.push(new Projectile(player.x, player.y, vx, vy, true, 10 * playerStats.dmgMult));
        player.fireCooldown = CONFIG.PLAYER_FIRE_RATE / playerStats.fireMult;
    }

    // Camera follow
    camera.x += ((player.x - canvas.width / 2) - camera.x) * 0.1;
    camera.y += ((player.y - canvas.height / 2) - camera.y) * 0.1;

    // Relic Capture System
    let allCaptured = true;
    relics.forEach(r => {
        let dist = Math.hypot(player.x - r.x, player.y - r.y);
        if (dist < r.r && !r.captured) {
            r.progress += (100 / CONFIG.RELIC_CAPTURE_TIME) * dt;
            if (r.progress >= 100) {
                r.progress = 100;
                r.captured = true;
                // Burst particles
                for(let i=0; i<30; i++) spawnParticle(r.x, r.y, '#00ffff');
            }
        }
        if (!r.captured) allCaptured = false;
    });

    if (allCaptured) {
        currentStageIndex++;
        if (currentStageIndex >= STAGES.length) {
            alert("You Win! You cleansed the Meadow!");
            location.reload();
        } else {
            showUpgradeScreen();
        }
    }

    // Spawner
    spawnTimer -= dt;
    if (spawnTimer <= 0 && enemies.length < 40) {
        spawnEnemy(stage);
        spawnTimer = stage.spawnRate * (0.5 + Math.random());
    }

    // Update Enemies (AI & Pathfinding)
    for (let i = enemies.length - 1; i >= 0; i--) {
        let e = enemies[i];
        updateEnemyAI(e, dt);
        
        // Move with sliding avoidance
        let evx = e.vx * 60 * dt;
        let evy = e.vy * 60 * dt;
        slideEntity(e, evx, evy, obstacles);

        // Player collision
        let dist = Math.hypot(player.x - e.x, player.y - e.y);
        if (dist < player.r + e.r) {
            player.hp -= e.dmg * dt; 
            if (player.hp <= 0) gameOver();
        }

        if (e.hp <= 0) {
            for(let p=0; p<10; p++) spawnParticle(e.x, e.y, e.color);
            enemies.splice(i, 1);
        }
    }

    // Projectiles
    for (let i = projectiles.length - 1; i >= 0; i--) {
        let p = projectiles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;

        let hit = false;
        // Obstacle check
        for (let obs of obstacles) {
            if (obs.blocksVision && p.x > obs.x && p.x < obs.x+obs.w && p.y > obs.y && p.y < obs.y+obs.h) {
                hit = true; break;
            }
        }

        if (!hit) {
            if (p.isPlayer) {
                for (let e of enemies) {
                    if (Math.hypot(p.x - e.x, p.y - e.y) < e.r + p.r) {
                        e.hp -= p.dmg;
                        hit = true; break;
                    }
                }
            } else {
                if (Math.hypot(p.x - player.x, p.y - player.y) < player.r + p.r) {
                    player.hp -= p.dmg;
                    hit = true;
                    if (player.hp <= 0) gameOver();
                }
            }
        }

        if (hit || p.life <= 0) projectiles.splice(i, 1);
    }

    // Particles
    particles.forEach((p, i) => {
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
    });

    // Ambient floating spores
    if (Math.random() < 0.1) {
        spawnParticle(camera.x + Math.random()*canvas.width, camera.y + canvas.height + 10, '#ffffff', true);
    }

    // UI Updates
    document.getElementById('hp-fill').style.width = (player.hp / player.maxHp * 100) + '%';
    document.getElementById('stage-text').innerText = `Stage ${currentStageIndex + 1}: ${stage.name}`;
}

// ==========================================
// AI & PATHFINDING HELPERS
// ==========================================
function updateEnemyAI(e, dt) {
    let speed = e.speed;
    let targetX = player.x;
    let targetY = player.y;

    e.abilityTimer -= dt;

    if (e.behave === 'intercept') {
        // Predict player movement roughly
        targetX += (player.x - lastTime) * 0.5; // rudimentary
    } else if (e.behave === 'defend') {
        let closestRelic = relics.find(r => !r.captured);
        if (closestRelic && Math.hypot(closestRelic.x - e.x, closestRelic.y - e.y) > 100) {
            targetX = closestRelic.x; targetY = closestRelic.y;
        }
    } else if (e.behave === 'support') {
        let injured = enemies.find(en => en !== e && en.hp < en.maxHp);
        if (injured) { targetX = injured.x; targetY = injured.y; }
    } else if (e.behave === 'ranged' || e.behave === 'ranged_fast') {
        let dist = Math.hypot(player.x - e.x, player.y - e.y);
        let los = hasLineOfSight(e.x, e.y, player.x, player.y);
        if (dist < 250 && los) {
            // Stop and shoot
            targetX = e.x; targetY = e.y;
            if (e.abilityTimer <= 0) {
                let angle = Math.atan2(player.y - e.y, player.x - e.x);
                projectiles.push(new Projectile(e.x, e.y, Math.cos(angle)*300, Math.sin(angle)*300, false, e.dmg));
                e.abilityTimer = e.behave === 'ranged_fast' ? 1.0 : 2.0;
            }
        }
    } else if (e.behave === 'dash') {
        if (e.abilityTimer <= 0) {
            e.abilityTimer = 4.0;
            e.dashTime = 0.5;
        }
        if (e.dashTime > 0) { e.dashTime -= dt; speed *= 2.0; }
    }

    let angle = Math.atan2(targetY - e.y, targetX - e.x);
    if (targetX !== e.x || targetY !== e.y) {
        e.vx = Math.cos(angle) * speed;
        e.vy = Math.sin(angle) * speed;
    } else {
        e.vx = 0; e.vy = 0;
    }
}

// Advanced sliding collision (solves getting stuck on standard obstacles)
function slideEntity(ent, dx, dy, obsList) {
    let steps = 3;
    let sx = dx / steps, sy = dy / steps;

    for (let i = 0; i < steps; i++) {
        ent.x += sx;
        if (checkCollisions(ent, obsList)) ent.x -= sx; // slide along Y wall
        
        ent.y += sy;
        if (checkCollisions(ent, obsList)) ent.y -= sy; // slide along X wall
    }
}

function checkCollisions(ent, obsList) {
    for (let o of obsList) {
        if (!o.blocksMove) continue;
        // Nearest point on AABB to circle
        let testX = Math.max(o.x, Math.min(ent.x, o.x + o.w));
        let testY = Math.max(o.y, Math.min(ent.y, o.y + o.h));
        let dist = Math.hypot(ent.x - testX, ent.y - testY);
        if (dist < ent.r) return true;
    }
    return false;
}

function hasLineOfSight(x1, y1, x2, y2) {
    for (let o of obstacles) {
        if (o.blocksVision && lineIntersectsRect(x1, y1, x2, y2, o)) return false;
    }
    return true;
}

function lineIntersectsRect(x1, y1, x2, y2, r) {
    let left = lineIntersectsLine(x1,y1,x2,y2, r.x,r.y, r.x,r.y+r.h);
    let right = lineIntersectsLine(x1,y1,x2,y2, r.x+r.w,r.y, r.x+r.w,r.y+r.h);
    let top = lineIntersectsLine(x1,y1,x2,y2, r.x,r.y, r.x+r.w,r.y);
    let bottom = lineIntersectsLine(x1,y1,x2,y2, r.x,r.y+r.h, r.x+r.w,r.y+r.h);
    return left || right || top || bottom;
}

function lineIntersectsLine(x1,y1,x2,y2, x3,y3,x4,y4) {
    let uA = ((x4-x3)*(y1-y3) - (y4-y3)*(x1-x3)) / (((y4-y3)*(x2-x1)) - ((x4-x3)*(y2-y1)));
    let uB = ((x2-x1)*(y1-y3) - (y2-y1)*(x1-x3)) / (((y4-y3)*(x2-x1)) - ((x4-x3)*(y2-y1)));
    return (uA >= 0 && uA <= 1 && uB >= 0 && uB <= 1);
}

// ==========================================
// SPAWNING & VISUALS
// ==========================================
function spawnEnemy(stage) {
    let angle = Math.random() * Math.PI * 2;
    let dist = Math.max(canvas.width, canvas.height) / 2 + 100;
    let ex = player.x + Math.cos(angle) * dist;
    let ey = player.y + Math.sin(angle) * dist;
    
    // Pick based on stage roster
    let type = stage.enemies[Math.floor(Math.random() * stage.enemies.length)];
    enemies.push(new Enemy(ex, ey, type));
}

function spawnParticle(x, y, color, isAmbient = false) {
    particles.push({
        x: x, y: y,
        vx: isAmbient ? 0 : (Math.random()-0.5)*100,
        vy: isAmbient ? -20 : (Math.random()-0.5)*100,
        life: isAmbient ? 5.0 : 0.5 + Math.random(),
        color: color,
        ambient: isAmbient
    });
}

function draw() {
    let stage = STAGES[currentStageIndex];
    
    // Background
    ctx.fillStyle = stage.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    ctx.save();
    ctx.translate(-camera.x, -camera.y);

    // Stone Paths (aesthetic lines connecting relics)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 60;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for(let i=0; i<relics.length-1; i++) {
        ctx.moveTo(relics[i].x, relics[i].y);
        ctx.lineTo(relics[i+1].x, relics[i+1].y);
    }
    ctx.stroke();

    // Magical Flora
    flora.forEach(f => {
        let pulse = Math.sin(timeAlive * 2 + f.offset) * 2;
        ctx.fillStyle = f.color;
        ctx.shadowBlur = 10 + pulse;
        ctx.shadowColor = f.color;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI*2); ctx.fill();
    });
    ctx.shadowBlur = 0; // reset

    // Relics
    relics.forEach(r => {
        ctx.strokeStyle = r.captured ? '#00ffff' : '#555555';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI*2); ctx.stroke();
        
        // Inner glowing core
        ctx.fillStyle = r.captured ? '#00ffff' : '#333333';
        ctx.shadowBlur = r.captured ? 20 + Math.sin(timeAlive*5)*10 : 0;
        ctx.shadowColor = '#00ffff';
        ctx.beginPath(); ctx.arc(r.x, r.y, 10 + (r.progress/100)*10, 0, Math.PI*2); ctx.fill();
        ctx.shadowBlur = 0;
        
        // Progress text
        if (!r.captured) {
            ctx.fillStyle = '#fff';
            ctx.font = "12px Arial";
            ctx.fillText(Math.floor(r.progress) + "%", r.x - 12, r.y - 15);
        }
    });

    // Obstacles
    obstacles.forEach(o => {
        ctx.save();
        if (o.type === 'log') {
            ctx.fillStyle = '#4a3b2c'; ctx.fillRect(o.x, o.y, o.w, o.h);
        } else if (o.type === 'ruin') {
            ctx.fillStyle = '#445'; ctx.fillRect(o.x, o.y, o.w, o.h);
            ctx.fillStyle = '#343'; ctx.fillRect(o.x, o.y, 10, o.h); // moss
        } else if (o.type === 'crystal') {
            ctx.fillStyle = '#33aaff'; ctx.shadowBlur = 15; ctx.shadowColor = '#33aaff';
            ctx.beginPath();
            ctx.moveTo(o.x, o.y+o.h/2); ctx.lineTo(o.x+o.w/2, o.y); 
            ctx.lineTo(o.x+o.w, o.y+o.h/2); ctx.lineTo(o.x+o.w/2, o.y+o.h);
            ctx.fill();
        } else if (o.type === 'pillar') {
            ctx.fillStyle = '#666'; 
            ctx.beginPath(); ctx.arc(o.x+o.w/2, o.y+o.h/2, o.w/2, 0, Math.PI*2); ctx.fill();
        }
        ctx.restore();
    });

    // Enemies
    enemies.forEach(e => {
        if (e.behave === 'stealth') {
            let d = Math.hypot(player.x - e.x, player.y - e.y);
            ctx.globalAlpha = d < 150 ? 1.0 : 0.2; // Cloak logic
        }
        ctx.fillStyle = e.color;
        ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI*2); ctx.fill();
        
        // HP bar
        ctx.fillStyle = 'red'; ctx.fillRect(e.x - 10, e.y - e.r - 8, 20, 4);
        ctx.fillStyle = '#0f0'; ctx.fillRect(e.x - 10, e.y - e.r - 8, 20 * (e.hp/e.maxHp), 4);
        ctx.globalAlpha = 1.0;
    });

    // Player
    ctx.fillStyle = '#ffaa00';
    ctx.shadowBlur = 10; ctx.shadowColor = '#ffaa00';
    ctx.beginPath(); ctx.arc(player.x, player.y, player.r, 0, Math.PI*2); ctx.fill();
    ctx.shadowBlur = 0;

    // Projectiles
    ctx.globalCompositeOperation = 'lighter';
    projectiles.forEach(p => {
        ctx.fillStyle = p.isPlayer ? '#ffff00' : '#ff0000';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI*2); ctx.fill();
    });

    // Particles
    particles.forEach(p => {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.ambient ? (p.life / 5.0) : (p.life / 1.5);
        ctx.beginPath(); ctx.arc(p.x, p.y, 2, 0, Math.PI*2); ctx.fill();
    });
    ctx.globalAlpha = 1.0;
    ctx.globalCompositeOperation = 'source-over';

    ctx.restore();
}

// ==========================================
// UPGRADES & UI
// ==========================================
function showUpgradeScreen() {
    gameState = 'upgrade';
    document.getElementById('upgrade-screen').classList.remove('hidden');
}

function selectUpgrade(type) {
    if (type === 'speed') playerStats.speedMult += 0.15;
    if (type === 'dmg') playerStats.dmgMult += 0.25;
    if (type === 'fire') playerStats.fireMult += 0.20;
    
    player.maxHp += 20; player.hp = player.maxHp; // Heal & boost every round
    document.getElementById('upgrade-screen').classList.add('hidden');
    
    gameState = 'playing';
    initStage(currentStageIndex);
}

function gameOver() {
    gameState = 'gameover';
    alert("You were overwhelmed. Try again!");
    location.reload();
}