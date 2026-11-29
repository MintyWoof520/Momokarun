/* =========================================================
   相册 JS - 移动端陀螺仪优化版（防闪烁、防卡顿）
   ========================================================= */
(function () {
    'use strict';

    const ALBUMS = [
        {
            id: 'bad-end', name: '坏结局', effect: 'holo',
            photos: [
                {
                    src: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/01a.jpg',
                    desc: '这里你喜欢吗',
                    holoSrc: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/01b.jpg'
                },
                {
                    src: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/02a.jpg',
                    desc: '吹泡泡！',
                    holoSrc: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/02b.jpg'
                },
                {
                    src: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/03a.jpg',
                    desc: '不要生气呀QWQ',
                    holoSrc: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/03b.jpg'
                },
                {
                    src: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/04a.jpg',
                    desc: '谁的苦瓜小狗',
                    holoSrc: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/04b.jpg'
                },
                {
                    src: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/05a.jpg',
                    desc: '摸摸头吧',
                    holoSrc: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/05b.jpg'
                },
                {
                    src: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/06a.jpg',
                    desc: '噹噹噹噹！',
                    holoSrc: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/06b.jpg'
                },
                {
                    src: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/07a.jpg',
                    desc: '一个人……',
                    holoSrc: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/07b.jpg'
                }
            ]
        },
        {
            id:  'dream', name: '一场梦', effect: 'holo',
            photos: [
                {
                    src: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/01s.jpg',
                    desc: '是美梦啊',
                    holoSrc: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/01m.jpg'
                }
            ]
        },
        {
            id: 'city', name: 'test', effect: 'plain',
            photos: [
                { src: 'https://picsum.photos/seed/city01/900/1200', desc: '下过雨的街道，霓虹被拉得很长。' },
                { src: 'https://picsum.photos/seed/city02/1000/750', desc: '地铁口卖花的老奶奶，今天生意不错。' }
            ]
        }
    ];

    const $ = (id) => document.getElementById(id);
    const rand = (a, b) => a + Math.random() * (b - a);
    const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

    const albumsView = $('albums-view');
    const collageView = $('collage-view');
    const albumsGrid = $('albums-grid');
    const collageEl = $('collage');
    const collageTitle = $('collage-title');
    const lightbox = $('lightbox');
    const lbContent = $('lb-content');

    let currentAlbum = null;
    let zCounter = 10;
    let relayoutTimer = null;

    function isHolo(album) {
        return album.effect === 'holo' && album.photos && album.photos.length >= 1;
    }

    function getAltPhoto(photo, album) {
        if (photo.holoSrc) return photo.holoSrc;
        const idx = album.photos.indexOf(photo);
        const next = album.photos[(idx + 1) % album.photos.length];
        return next ? next.src : photo.src;
    }

    /* =========================================================
       图片原始比例缓存
       ========================================================= */
    const ratioCache = new Map();

    function loadRatio(src) {
        if (ratioCache.has(src)) return Promise.resolve(ratioCache.get(src));
        return new Promise(resolve => {
            const img = new Image();
            img.onload = () => {
                const r = img.naturalWidth / img.naturalHeight || 1;
                ratioCache.set(src, r);
                resolve(r);
            };
            img.onerror = () => {
                ratioCache.set(src, 1);
                resolve(1);
            };
            img.src = src;
        });
    }

    /* =========================================================
       陀螺仪控制
       - 首次事件校准中心姿势
       - 角度 60fps 写 transform（GPU，不重绘）
       - 混合图层（alt op、光斑、角度渐变）降到 15fps 写
       - 灵敏度：倾斜 ~40° 到满，配合 maxTilt 让倾斜感更明显
       ========================================================= */
    let isOrientationEnabled = false;
    let baseBeta = null;
    let baseGamma = null;
    let tiltBeta = 0;
    let tiltGamma = 0;
    let altOpState = 0;
    let lastAltOp = -1;
    let orientationRaf = null;

    const SMOOTH = 0.2;
    const ALT_SMOOTH = 0.3;
    const DETAIL_INTERVAL = 1000 / 15;   // 混合图层 15fps
    const TILT_RANGE = 40;               // 倾斜手机 40° 到满（原 45°，调小更灵敏）
    let lastDetailUpdate = 0;

    function handleOrientation(e) {
        const rawBeta = e.beta == null ? 0 : e.beta;
        const rawGamma = e.gamma == null ? 0 : e.gamma;

        if (baseBeta === null) {
            baseBeta = rawBeta;
            baseGamma = rawGamma;
        }

        const dBeta = clamp(rawBeta - baseBeta, -TILT_RANGE, TILT_RANGE);
        const dGamma = clamp(rawGamma - baseGamma, -TILT_RANGE, TILT_RANGE);

        tiltBeta += (dBeta - tiltBeta) * SMOOTH;
        tiltGamma += (dGamma - tiltGamma) * SMOOTH;

        if (orientationRaf) return;
        orientationRaf = requestAnimationFrame(() => {
            orientationRaf = null;
            applyOrientation();
        });
    }

    function applyOrientation() {
        let targets;
        let inLightbox = false;

        if (lightbox.classList.contains('open')) {
            targets = lightbox.querySelectorAll('.holo-container');
            inLightbox = true;
        } else if (!collageView.hidden) {
            targets = collageEl.querySelectorAll('.holo-container');
        } else {
            targets = albumsGrid.querySelectorAll('.holo-container');
        }
        if (!targets.length) return;

        const py = clamp(tiltBeta / TILT_RANGE, -1, 1);
        const px = clamp(tiltGamma / TILT_RANGE, -1, 1);

        // 倾斜角度调大：拼贴 36°（原 25），灯箱 22°（原 15，保守一点防 GPU 接缝）
        const maxTilt = inLightbox ? 22 : 36;
        const rx = (-py * maxTilt).toFixed(2) + 'deg';
        const ry = (px * maxTilt).toFixed(2) + 'deg';

        // ① 角度每帧写（只动 transform，不触发重绘）
        targets.forEach(el => {
            if (el.closest('.photo')?.classList.contains('dragging')) return;
            el.style.setProperty('--rx', rx);
            el.style.setProperty('--ry', ry);
        });

        // ② 混合图层降到 15fps 写（避免每帧重绘 .holo-fx 导致采样闪烁）
        const now = performance.now();
        if (now - lastDetailUpdate < DETAIL_INTERVAL) return;
        lastDetailUpdate = now;

        const targetAlt = clamp((py + 1) / 2, 0, 1);
        altOpState += (targetAlt - altOpState) * ALT_SMOOTH;

        // 量化到 0.05 步进：值不变就不写 DOM，减少无谓重绘
        const rounded = Math.round(altOpState * 20) / 20;
        if (rounded === lastAltOp) return;
        lastAltOp = rounded;

        const mx = ((px + 1) / 2 * 100).toFixed(1) + '%';
        const my = ((py + 1) / 2 * 100).toFixed(1) + '%';
        const ang = (px * 80 + 50).toFixed(1) + 'deg';

        targets.forEach(el => {
            if (el.closest('.photo')?.classList.contains('dragging')) return;
            el.style.setProperty('--mx', mx);
            el.style.setProperty('--my', my);
            el.style.setProperty('--ang', ang);
            el.style.setProperty('--img-alt-op', rounded.toFixed(2));
        });
    }

    async function enableOrientation() {
        if (isOrientationEnabled) return;

        if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
            try {
                const permission = await DeviceOrientationEvent.requestPermission();
                if (permission === 'granted') {
                    window.addEventListener('deviceorientation', handleOrientation);
                    isOrientationEnabled = true;
                    console.log('[陀螺仪] 已启用');
                } else {
                    console.warn('[陀螺仪] 权限被拒绝');
                }
            } catch (err) {
                console.warn('[陀螺仪] 请求权限失败', err);
            }
        } else {
            window.addEventListener('deviceorientation', handleOrientation);
            isOrientationEnabled = true;
            console.log('[陀螺仪] 已启用（无权限请求）');
        }
    }

    function resetOrientationState() {
        baseBeta = null;
        baseGamma = null;
        tiltBeta = 0;
        tiltGamma = 0;
        altOpState = 0;
        lastAltOp = -1;
        lastDetailUpdate = 0;
    }

    /* =========================================================
       光栅引擎
       ========================================================= */
    function attachHolo(el, mainSrc, altSrc) {
        el.classList.add('holo-container');
        el.style.setProperty('--img-alt-op', '0');

        const fxBox = document.createElement('div');
        fxBox.className = 'holo-fx';

        const imgMain = document.createElement('img');
        imgMain.src = mainSrc;
        imgMain.className = 'holo-img-main';
        imgMain.draggable = false;

        const imgAlt = document.createElement('img');
        imgAlt.src = altSrc;
        imgAlt.className = 'holo-img-alt';
        imgAlt.draggable = false;

        fxBox.appendChild(imgMain);
        fxBox.appendChild(imgAlt);

        ['rainbow', 'lines', 'shine', 'grain'].forEach(type => {
            const span = document.createElement('span');
            span.className = 'fx fx-' + type;
            fxBox.appendChild(span);
        });

        el.appendChild(fxBox);

        let raf = null;
        let lastE = null;

        el.addEventListener('pointermove', (e) => {
            if (e.pointerType !== 'mouse') return;
            if (el.closest('.lb-content')) return;
            if (el.closest('.photo')?.classList.contains('dragging')) return;

            lastE = e;
            if (raf) return;
            raf = requestAnimationFrame(() => {
                raf = null;
                updateHolo(el, lastE);
            });
        });

        el.addEventListener('pointerleave', (e) => {
            if (e.pointerType !== 'mouse') return;
            if (el.closest('.lb-content')) return;
            if (el.closest('.photo')?.classList.contains('dragging')) return;
            if (raf) { cancelAnimationFrame(raf); raf = null; }
            resetHolo(el);
        });
    }

    function updateHolo(el, e) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;

        const px = clamp((e.clientX - r.left) / r.width, 0, 1);
        const py = clamp((e.clientY - r.top) / r.height, 0, 1);

        const maxTilt = 28;

        el.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
        el.style.setProperty('--my', (py * 100).toFixed(1) + '%');
        el.style.setProperty('--ang', (px * 160 - 30).toFixed(1) + 'deg');

        el.style.setProperty('--rx', ((0.5 - py) * maxTilt).toFixed(2) + 'deg');
        el.style.setProperty('--ry', ((px - 0.5) * maxTilt).toFixed(2) + 'deg');

        const smoothPy = py * py * (3 - 2 * py);
        el.style.setProperty('--img-alt-op', smoothPy.toFixed(3));
    }

    function resetHolo(el) {
        el.style.setProperty('--mx', '30%');
        el.style.setProperty('--my', '20%');
        el.style.setProperty('--ang', '20deg');
        el.style.setProperty('--rx', '0deg');
        el.style.setProperty('--ry', '0deg');
        el.style.setProperty('--img-alt-op', '0');
    }

    function renderAlbums() {
        albumsGrid.innerHTML = ALBUMS.map(a => {
            const holo = isHolo(a);
            return `
        <div class="album-card" data-id="${a.id}" style="cursor: pointer;">
          <div class="album-cover" data-album="${a.id}"></div>
          <div class="album-meta">
            <span class="album-name">${a.name}${holo ? '<em class="badge">光栅</em>' : ''}</span>
            <span class="album-count">${a.photos.length} 张</span>
          </div>
        </div>
      `;
        }).join('');

        albumsGrid.querySelectorAll('.album-cover').forEach(cover => {
            const album = ALBUMS.find(a => a.id === cover.dataset.album);
            if (!album) return;

            if (isHolo(album)) {
                attachHolo(cover, album.photos[0].src, getAltPhoto(album.photos[0], album));
            } else {
                const img = document.createElement('img');
                img.src = album.photos[0].src;
                img.alt = album.name;
                img.loading = 'lazy';
                img.draggable = false;
                img.style.width = '100%';
                img.style.height = '100%';
                img.style.objectFit = 'cover';
                img.style.display = 'block';
                cover.appendChild(img);
            }
        });

        ALBUMS.forEach(a => a.photos.forEach(p => { loadRatio(p.src); }));
    }

    function layoutCollage(album) {
        if (currentAlbum !== album) return;

        const W = collageEl.clientWidth;
        const H = collageEl.clientHeight;
        if (W < 10 || H < 10) {
            setTimeout(() => layoutCollage(album), 60);
            return;
        }

        collageEl.innerHTML = '';
        zCounter = 10;

        const holo = isHolo(album);
        const n = album.photos.length;
        const cols = Math.max(1, Math.min(n, Math.round(Math.sqrt(n * (W / H) * 0.9)) || 1));
        const rows = Math.ceil(n / cols);
        const cw = W / cols;
        const ch = H / rows;
        const isMobile = window.innerWidth < 768;

        const PAD = 4;

        album.photos.forEach((photo, i) => {
            const col = i % cols;
            const row = Math.floor(i / cols);

            const ratio = ratioCache.get(photo.src) || 1;

            const maxIW = clamp(cw * (isMobile ? 0.92 : 1.05), 72, Math.min(W - PAD * 2, 360));
            const maxIH = clamp(ch * (isMobile ? 0.92 : 1.05), 72, Math.min(H - PAD * 2, 460));

            let iw = rand(maxIW * 0.5, maxIW);
            let ih = iw / ratio;

            if (ih > maxIH) {
                ih = maxIH;
                iw = ih * ratio;
            }
            if (iw < 72) { iw = 72; ih = iw / ratio; }
            if (ih < 72) { ih = 72; iw = ih * ratio; }

            iw = clamp(iw, 56, Math.max(56, W - PAD * 2));
            ih = clamp(ih, 56, Math.max(56, H - PAD * 2));

            const w = iw + PAD * 2;
            const h = ih + PAD * 2;

            const cx = col * cw + cw / 2 + rand(-cw * 0.2, cw * 0.2);
            const cy = row * ch + ch / 2 + rand(-ch * 0.2, ch * 0.2);

            const x = clamp(cx - w / 2, 0, Math.max(0, W - w));
            const y = clamp(cy - h / 2, 0, Math.max(0, H - h));

            const el = document.createElement('div');
            el.className = 'photo';
            el.style.width = w + 'px';
            el.style.height = h + 'px';
            el.style.left = x + 'px';
            el.style.top = y + 'px';
            el.style.zIndex = ++zCounter;

            const maxRot = isMobile ? 24 : 38;
            el.style.setProperty('--rot', rand(-maxRot, maxRot).toFixed(2) + 'deg');

            if (holo) {
                attachHolo(el, photo.src, getAltPhoto(photo, album));
            } else {
                const img = document.createElement('img');
                img.src = photo.src;
                img.alt = photo.desc || '';
                img.loading = 'lazy';
                img.draggable = false;
                el.appendChild(img);
            }

            attachDrag(el, photo, album);
            collageEl.appendChild(el);
        });
    }

    function attachDrag(el, photo, album) {
        let dragging = false;
        let moved = false;
        let pointerId = null;
        let startX = 0, startY = 0, startLeft = 0, startTop = 0;

        el.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;

            pointerId = e.pointerId;
            dragging = true;
            moved = false;
            startX = e.clientX;
            startY = e.clientY;
            startLeft = parseFloat(el.style.left) || 0;
            startTop = parseFloat(el.style.top) || 0;

            el.style.zIndex = ++zCounter;
            el.classList.add('dragging');

            el.style.setProperty('--rx', '0deg');
            el.style.setProperty('--ry', '0deg');

            try { el.setPointerCapture(pointerId); } catch (_) { }
            e.preventDefault();
        });

        el.addEventListener('pointermove', (e) => {
            if (!dragging || e.pointerId !== pointerId) return;

            const dx = e.clientX - startX;
            const dy = e.clientY - startY;

            if (!moved && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) moved = true;
            if (!moved) return;

            const parent = el.parentElement;
            const maxX = Math.max(0, parent.clientWidth - el.offsetWidth);
            const maxY = Math.max(0, parent.clientHeight - el.offsetHeight);

            el.style.left = clamp(startLeft + dx, 0, maxX) + 'px';
            el.style.top = clamp(startTop + dy, 0, maxY) + 'px';
        });

        const endDrag = () => {
            if (!dragging) return;
            dragging = false;
            el.classList.remove('dragging');

            resetHolo(el);

            if (pointerId !== null) {
                try { el.releasePointerCapture(pointerId); } catch (_) { }
                pointerId = null;
            }
            if (!moved) openLightbox(photo, album);
        };

        el.addEventListener('pointerup', endDrag);
        el.addEventListener('pointercancel', endDrag);
    }

    /* =========================================================
       灯箱：PC 端全屏鼠标跟随
       ========================================================= */
    let lbHoloEl = null;
    let lbMouseRaf = null;
    let lbMouseE = null;

    function onLightboxPointerMove(e) {
        if (e.pointerType !== 'mouse') return;
        if (!lbHoloEl) return;

        lbMouseE = e;
        if (lbMouseRaf) return;

        lbMouseRaf = requestAnimationFrame(() => {
            lbMouseRaf = null;
            if (!lbHoloEl || !lbMouseE) return;

            const ev = lbMouseE;
            const maxTilt = 18;

            const gx = clamp(ev.clientX / window.innerWidth, 0, 1);
            const gy = clamp(ev.clientY / window.innerHeight, 0, 1);

            lbHoloEl.style.setProperty('--rx', ((0.5 - gy) * maxTilt).toFixed(2) + 'deg');
            lbHoloEl.style.setProperty('--ry', ((gx - 0.5) * maxTilt).toFixed(2) + 'deg');

            const r = lbHoloEl.getBoundingClientRect();
            if (!r.width || !r.height) return;

            const px = clamp((ev.clientX - r.left) / r.width, 0, 1);
            const py = clamp((ev.clientY - r.top) / r.height, 0, 1);

            lbHoloEl.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
            lbHoloEl.style.setProperty('--my', (py * 100).toFixed(1) + '%');
            lbHoloEl.style.setProperty('--ang', (px * 160 - 30).toFixed(1) + 'deg');

            const smoothPy = py * py * (3 - 2 * py);
            lbHoloEl.style.setProperty('--img-alt-op', smoothPy.toFixed(3));
        });
    }

    lightbox.addEventListener('pointermove', onLightboxPointerMove);

    function openLightbox(photo, album) {
        lbContent.innerHTML = '';
        const holo = isHolo(album);

        if (holo) {
            const altSrc = getAltPhoto(photo, album);

            const container = document.createElement('div');
            container.className = 'holo-container';

            const probe = new Image();
            probe.onload = () => {
                const ratio = probe.naturalWidth / probe.naturalHeight || 1.5;
                const maxW = Math.min(window.innerWidth * 0.9, 880);
                const maxH = window.innerHeight * 0.6;
                let w = maxW, h = w / ratio;
                if (h > maxH) { h = maxH; w = h * ratio; }

                container.style.width = w + 'px';
                container.style.height = h + 'px';

                attachHolo(container, photo.src, altSrc);
                lbContent.appendChild(container);

                lbHoloEl = container;
            };
            probe.src = photo.src;

        } else {
            const img = document.createElement('img');
            img.src = photo.src;
            img.alt = photo.desc || '';
            lbContent.appendChild(img);
        }

        const desc = document.createElement('p');
        desc.className = 'lb-desc';
        desc.textContent = photo.desc || '';
        lbContent.appendChild(desc);

        lightbox.classList.add('open');
        lightbox.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
    }

    function closeLightbox() {
        lightbox.classList.remove('open');
        lightbox.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
        lbContent.innerHTML = '';

        lbHoloEl = null;
        lbMouseE = null;
        if (lbMouseRaf) { cancelAnimationFrame(lbMouseRaf); lbMouseRaf = null; }
    }

    $('lb-close').addEventListener('click', closeLightbox);
    lightbox.addEventListener('click', (e) => { if (e.target === lightbox) closeLightbox(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLightbox(); });

    function showAlbums() {
        currentAlbum = null;
        collageView.hidden = true;
        albumsView.hidden = false;
    }

    async function showCollage(album) {
        currentAlbum = album;
        albumsView.hidden = true;
        collageView.hidden = false;
        collageTitle.textContent = album.name;

        resetOrientationState();

        await Promise.all(album.photos.map(p => loadRatio(p.src)));
        if (currentAlbum !== album || collageView.hidden) return;

        requestAnimationFrame(() => layoutCollage(album));
    }

    albumsGrid.addEventListener('pointerdown', () => {
        enableOrientation();
    }, { once: true });

    albumsGrid.addEventListener('click', (e) => {
        const card = e.target.closest('.album-card');
        if (!card) return;
        const albumId = card.dataset.id;
        const album = ALBUMS.find(a => a.id === albumId);
        if (album) {
            enableOrientation();
            showCollage(album);
        }
    });

    $('photos-back').addEventListener('click', (e) => {
        e.preventDefault();
        showAlbums();
    });

    window.addEventListener('resize', () => {
        if (!currentAlbum || collageView.hidden) return;
        clearTimeout(relayoutTimer);
        relayoutTimer = setTimeout(() => {
            if (currentAlbum) layoutCollage(currentAlbum);
        }, 180);
    });

    renderAlbums();
    showAlbums();
})();