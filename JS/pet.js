class Pet {
    constructor(config) {
        this.frameWidth = config.frameWidth;
        this.frameHeight = config.frameHeight;
        this.scale = config.scale || 2;
        this.displayWidth = this.frameWidth * this.scale;
        this.displayHeight = this.frameHeight * this.scale;

        this.assets = config.assets;
        this.animations = config.animations;
        this.clickActions = config.clickActions || ['idle'];
        this.idleChats = config.idleChats || ['...', '好无聊~'];
        this.spriteDefaultFacing = config.defaultFacing || -1;

        // ⭐ 新增：独立设置走路频率，如果没传，默认 60% 概率
        this.walkChance = config.walkChance ?? 0.6;

        this.x = Math.random() * (window.innerWidth - this.displayWidth);
        this.y = Math.random() * (window.innerHeight - this.displayHeight);
        this.targetX = this.x;
        this.targetY = this.y;
        this.facing = 1;
        this.action = 'idle';
        this.timer = rand(1, 3);
        this.jumpDur = 0.55;
        this.dragging = false;
        this.time = 0;
        this.animTime = 0;

        this.loadedImages = {};
        this.totalImages = Object.keys(this.assets).length;
        this.loadedCount = 0;
        for (const key in this.assets) {
            const img = new Image();
            img.src = this.assets[key];
            img.onload = () => {
                this.loadedImages[key] = img;
                this.loadedCount++;
            };
        }

        this.el = document.createElement('div');
        this.el.className = 'pixel-pet';
        this.el.style.width = this.displayWidth + 'px';
        this.el.style.height = this.displayHeight + 'px';

        this.canvas = document.createElement('canvas');
        this.canvas.width = this.frameWidth;
        this.canvas.height = this.frameHeight;
        this.ctx = this.canvas.getContext('2d');

        this.bubble = document.createElement('div');
        this.bubble.className = 'pet-bubble';

        this.el.appendChild(this.canvas);
        this.el.appendChild(this.bubble);
        document.body.appendChild(this.el);

        this.bindEvents();
    }

    bindEvents() {
        let pointerId = null, startX = 0, startY = 0, offsetX = 0, offsetY = 0;
        let isPressing = false; // ⭐ 新增：标记是否处于按下状态（区别于 dragging）

        this.el.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            pointerId = e.pointerId;
            try { this.el.setPointerCapture(pointerId); } catch (_) { }

            isPressing = true;
            // ⭐ 注意：这里不要立刻 this.dragging = true

            startX = e.clientX; startY = e.clientY;
            offsetX = e.clientX - this.x; offsetY = e.clientY - this.y;
            this.bubble.classList.remove('show');
        });

        this.el.addEventListener('pointermove', (e) => {
            if (!isPressing || e.pointerId !== pointerId) return;

            // ⭐ 核心：只有移动超过 5 像素，才正式判定为拖拽，并播放拖拽动画
            if (!this.dragging && Math.hypot(e.clientX - startX, e.clientY - startY) > 5) {
                this.dragging = true;
                this.animTime = 0; // 拖拽动画从头播
                this.el.classList.add('dragging');
            }

            // 如果已经进入拖拽状态，再更新位置
            if (this.dragging) {
                this.x = clamp(e.clientX - offsetX, 0, window.innerWidth - this.displayWidth);
                this.y = clamp(e.clientY - offsetY, 0, window.innerHeight - this.displayHeight);
            }
        });

        const endDrag = (e) => {
            if (!isPressing) return;
            isPressing = false;
            try { this.el.releasePointerCapture(pointerId); } catch (_) { }
            pointerId = null;

            if (this.dragging) {
                // 如果刚才是在拖拽，松手后恢复正常待机
                this.dragging = false;
                this.el.classList.remove('dragging');
                this.setAction('idle', rand(0.6, 1.5));
            } else {
                // ⭐ 如果松手时还没有触发拖拽，说明只是个纯粹的单击
                this.triggerClickAction();
            }
        };
        this.el.addEventListener('pointerup', endDrag);
        this.el.addEventListener('pointercancel', endDrag);
    }

    setAction(name, dur) {
        if (this.action !== name) {
            this.animTime = 0;
            // 当切换到待机状态时，有 25% 的概率说句闲话
            if (name === 'idle' && Math.random() < 0.4) {
                this.triggerIdleChat();
            }
        }
        this.action = name;
        this.timer = dur;
        if (name === 'jump') this.jumpDur = dur;
    }

    triggerIdleChat() {
        const text = this.idleChats[Math.floor(Math.random() * this.idleChats.length)];
        this.showBubble(text);
    }

    triggerClickAction() {
        const randomAction = this.clickActions[Math.floor(Math.random() * this.clickActions.length)];
        const anim = this.animations[randomAction] || this.animations.idle;

        if (anim.bubble) {
            this.showBubble(anim.bubble);
        }

        const duration = anim.count / anim.fps;
        this.setAction(randomAction, duration);
    }

    showBubble(text) {
        this.bubble.textContent = text;
        this.bubble.classList.add('show');
        clearTimeout(this.bubbleTimer);
        this.bubbleTimer = setTimeout(() => this.bubble.classList.remove('show'), 1200);
    }

    update(dt) {
        if (this.dragging) return;
        this.timer -= dt;

        if (this.action === 'walk') {
            const dx = this.targetX - this.x;
            const dy = this.targetY - this.y;
            const dist = Math.hypot(dx, dy);
            const SPEED = 30; // 行走速度

            if (dist < 4 || this.timer <= 0) {
                this.setAction('idle', rand(6, 10));
            } else {
                this.x += (dx / dist) * SPEED * dt;
                this.y += (dy / dist) * SPEED * dt;
                if (Math.abs(dx) > 1) this.facing = dx > 0 ? 1 : -1;
            }
        } else {
            if (this.timer <= 0) {
                // ⭐ 修改：使用每只宠物独立的 walkChance
                if (Math.random() < this.walkChance) {
                    this.targetX = rand(0, Math.max(0, window.innerWidth - this.displayWidth));
                    this.targetY = rand(0, Math.max(0, window.innerHeight - this.displayHeight));
                    this.setAction('walk', rand(3, 8));
                } else {
                    this.setAction('idle', rand(6, 10));
                }
            }
        }
    }

    render() {
        let jumpY = 0;
        if (this.action === 'jump') {
            const p = clamp(1 - this.timer / this.jumpDur, 0, 1);
            jumpY = -Math.sin(p * Math.PI) * 50;
        }

        this.el.style.transform = `translate3d(${this.x}px, ${this.y + jumpY}px, 0)`;

        const shouldFlip = this.facing !== this.spriteDefaultFacing;
        this.canvas.style.transform = shouldFlip ? 'scaleX(-1)' : 'scaleX(1)';

        this.ctx.clearRect(0, 0, this.frameWidth, this.frameHeight);

        let currentAnimName = this.dragging ? 'drag' : this.action;
        let anim = this.animations[currentAnimName] || this.animations.idle;
        const img = this.loadedImages[anim.img];

        if (img) {
            let frameIndex = Math.floor(this.animTime * anim.fps) % anim.count;
            let sx = (frameIndex % anim.cols) * this.frameWidth;
            let sy = Math.floor(frameIndex / anim.cols) * this.frameHeight;

            // ⭐ 防越界保护：如果计算出的坐标超出了图片实际尺寸，强制显示第 0 帧
            if (sx + this.frameWidth > img.width || sy + this.frameHeight > img.height) {
                frameIndex = 0;
                sx = 0;
                sy = 0;
            }

            this.ctx.drawImage(img, sx, sy, this.frameWidth, this.frameHeight, 0, 0, this.frameWidth, this.frameHeight);
        }
    }
}

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* ==================== ⭐ 召唤宠物 ==================== */

// 宠物 1：小狗 (Mint)
const dog = new Pet({
    frameWidth: 64, frameHeight: 82, scale: 2, defaultFacing: -1,
    idleChats: ['...', '快摸我！', '陪我玩！', '爱我吗！', '汪？'],
    walkChance: 0.9, // ⭐ 添加：这只小狗比较活泼，70% 概率去走路
    assets: {
        idle: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Pet/Mint/Mint-idle.png',
        walk: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Pet/Mint/Mint-walk.png',
        happy: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Pet/Mint/Mint-happy.png',
        angry: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Pet/Mint/Mint-angry.png',
        jiao: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Pet/Mint/Mint-jiao.png',
        cry: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Pet/Mint/Mint-cry.png',
        aqiu: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Pet/Mint/Mint-aqiu.png',
        drag: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Pet/Mint/Mint-drag.png'
    },
    animations: {
        idle: { img: 'idle', count: 116, fps: 24, cols: 12, bubble: null },
        walk: { img: 'walk', count: 128, fps: 24, cols: 13, bubble: null },
        happy: { img: 'happy', count: 120, fps: 24, cols: 12, bubble: '哼~哼~哼~' },
        angry: { img: 'angry', count: 30, fps: 10, cols: 6, bubble: '哼！不给摸！' },
        jiao: { img: 'jiao', count: 26, fps: 15, cols: 6, bubble: '汪！' },
        cry: { img: 'cry', count: 82, fps: 22, cols: 10, bubble: '呜呜呜' },
        aqiu: { img: 'aqiu', count: 20, fps: 12, cols: 5, bubble: '阿嚏！' },
        drag: { img: 'drag', count: 16, fps: 12, cols: 5, bubble: '痛痛QWQ' }
    },
    clickActions: ['happy', 'angry', 'jiao', 'cry', 'aqiu']
});

// 2：健桃
    const Momokarun = new Pet({
      frameWidth: 128, frameHeight: 80, scale: 1.2, defaultFacing: -1,
      idleChats: [`kiss！kiss！`, '绫濑同学今天开心吗', '厄卡伦，明天一起去学校吧！'],
      walkChance: 0.35,
      assets: {
        idle: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Pet/Momokarun/Momokarun-idle.png',
        walk: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Pet/Momokarun/Momokarun-walk.png',
        dance: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Pet/Momokarun/Momokarun-dance.png',
        haha: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Pet/Momokarun/Momokarun-haha.png',
        drag: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Pet/Momokarun/Momokarun-drag.png'
      },
      animations: {
        idle: { img: 'idle', count: 106, fps: 24, cols: 8, bubble: null },
        walk: { img: 'walk', count: 80, fps: 20, cols: 7, bubble: null },
        dance: { img: 'dance', count: 120, fps: 24, cols: 9, bubble: '胜利结算动画~' },
        haha: { img: 'haha', count: 36, fps: 16, cols: 5, bubble: '一起回去吧' },
        drag: { img: 'drag', count: 8, fps: 5, cols: 2, bubble: null }
      },
      clickActions: ['dance', 'haha']
    });

const pets = [dog, Momokarun];

let last = performance.now();
function loop(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    for (const pet of pets) {
        pet.time += dt;
        pet.animTime += dt;
        pet.update(dt);
        pet.render();
    }
    requestAnimationFrame(loop);
}

window.addEventListener('resize', () => {
    for (const pet of pets) {
        pet.x = clamp(pet.x, 0, window.innerWidth - pet.displayWidth);
        pet.y = clamp(pet.y, 0, window.innerHeight - pet.displayHeight);
    }
});

requestAnimationFrame(loop);