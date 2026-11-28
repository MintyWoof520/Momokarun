/* =========================================================
   相册 JS - 移动端陀螺仪优化版（防闪烁、防卡顿）
   ========================================================= */
(function () {
    'use strict';

    const ALBUMS = [
        {
            id: 'our', name: '我们', effect: 'holo',
            photos: [
                {
                    src: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/01a.jpg',
                    desc: '清晨五点的海，风把云吹成了一条线。',
                    holoSrc: 'https://gcore.jsdelivr.net/gh/MintyWoof520/Music@main/Photos/Sky/01b.jpg'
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
       3. 陀螺仪控制 (Mobile Device Orientation) — 防抖/防撕裂版
       ========================================================= */
    let isOrientationEnabled = false;
    let tiltBeta = 0;      // 低通滤波后的 beta
    let tiltGamma = 0;     // 低通滤波后的 gamma
    let orientationRaf = null;
    let lastOrientTime = 0;

    const ORIENT_INTERVAL = 1000 / 30; // 30fps 足够，降低重绘压力
    const ORIENT_SMOOTH = 0.18;        // 低通滤波系数，越小越平滑

    function handleOrientation(e) {
        const rawBeta = clamp(e.beta || 0, -45, 45);
        const rawGamma = clamp(e.gamma || 0, -45, 45);

        // 低通滤波：把手机手抖造成的高频抖动抹平
        tiltBeta += (rawBeta - tiltBeta) * ORIENT_SMOOTH;
        tiltGamma += (rawGamma - tiltGamma) * ORIENT_SMOOTH;

        const now = performance.now();
        if (now - lastOrientTime < ORIENT_INTERVAL) return;
        lastOrientTime = now;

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

        const py = (tiltBeta + 45) / 90;
        const px = (tiltGamma + 45) / 90;

        // 灯箱里图片很大，3D 角度稍大就会出现移动端 GPU tile 接缝（割裂感），
        // 所以灯箱内只保留很小的倾斜，主要靠光斑和 alt 图过渡表现光栅效果。
        const maxTilt = inLightbox ? 6 : 14;

        const rx = ((0.5 - py) * maxTilt).toFixed(2) + 'deg';
        const ry = ((px - 0.5) * maxTilt).toFixed(2) + 'deg';
        const mx = (px * 100).toFixed(1) + '%';
        const my = (py * 100).toFixed(1) + '%';
        const ang = (px * 160 - 30).toFixed(1) + 'deg';

        // smoothstep 后量化到 0.01，避免 alt 图透明度来回抖动产生闪烁
        const smoothPy = py * py * (3 - 2 * py);
        const altOp = (Math.round(smoothPy * 100) / 100).toFixed(2);

        targets.forEach(el => {
            if (el.closest('.photo')?.classList.contains('dragging')) return;
            el.style.setProperty('--rx', rx);
            el.style.setProperty('--ry', ry);
            el.style.setProperty('--mx', mx);
            el.style.setProperty('--my', my);
            el.style.setProperty('--ang', ang);
            el.style.setProperty('--img-alt-op', altOp);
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
                }
            } catch (err) {
                console.warn('陀螺仪权限被拒绝或不可用', err);
            }
        } else {
            window.addEventListener('deviceorientation', handleOrientation);
            isOrientationEnabled = true;
        }
    }

    /* =========================================================
       4. 光栅引擎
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

        // 灯箱里图片大，旋转幅度收小，避免移动端/大屏出现 tile 接缝
        const maxTilt = el.closest('.lb-content') ? 8 : 28;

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

        album.photos.forEach((photo, i) => {
            const col = i % cols;
            const row = Math.floor(i / cols);

            let w = rand(cw * 0.72, cw * 1.15);
            let h = rand(ch * 0.72, ch * 1.15);

            if (isMobile) {
                w = rand(110, 170);
                h = rand(140, 210);
            }

            w = clamp(w, Math.min(96, W), Math.min(W, 340));
            h = clamp(h, Math.min(96, H), Math.min(H, 420));

            const cx = col * cw + cw / 2 + rand(-cw * 0.18, cw * 0.18);
            const cy = row * ch + ch / 2 + rand(-ch * 0.18, ch * 0.18);

            const x = clamp(cx - w / 2, 0, Math.max(0, W - w));
            const y = clamp(cy - h / 2, 0, Math.max(0, H - h));

            const el = document.createElement('div');
            el.className = 'photo';
            el.style.width = w + 'px';
            el.style.height = h + 'px';
            el.style.left = x + 'px';
            el.style.top = y + 'px';
            el.style.zIndex = ++zCounter;

            const maxRot = isMobile ? 12 : 22;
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
    }

    $('lb-close').addEventListener('click', closeLightbox);
    lightbox.addEventListener('click', (e) => { if (e.target === lightbox) closeLightbox(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLightbox(); });

    function showAlbums() {
        currentAlbum = null;
        collageView.hidden = true;
        albumsView.hidden = false;
    }

    function showCollage(album) {
        currentAlbum = album;
        albumsView.hidden = true;
        collageView.hidden = false;
        collageTitle.textContent = album.name;
        enableOrientation();
        requestAnimationFrame(() => layoutCollage(album));
    }

    albumsGrid.addEventListener('click', (e) => {
        const card = e.target.closest('.album-card');
        if (!card) return;
        const albumId = card.dataset.id;
        const album = ALBUMS.find(a => a.id === albumId);
        if (album) showCollage(album);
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