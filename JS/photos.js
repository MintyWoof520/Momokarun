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
                    desc: '好看吗QWQ',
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
                }
            ]
        },
        {
            id: 'city', name: '城市漫游', effect: 'plain',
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
       2. 图片原始比例缓存（照片墙按原图比例排布用）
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
       3. 陀螺仪控制 (Mobile Device Orientation)
       ========================================================= */
    let isOrientationEnabled = false;
    let tiltBeta = 0;
    let tiltGamma = 0;
    let orientationRaf = null;

    // 低通滤波系数：太小响应慢，太大会抖；0.28 兼顾灵敏度和平滑
    const ORIENT_SMOOTH = 0.28;

    function handleOrientation(e) {
        const rawBeta = clamp(e.beta || 0, -45, 45);
        const rawGamma = clamp(e.gamma || 0, -45, 45);

        tiltBeta += (rawBeta - tiltBeta) * ORIENT_SMOOTH;
        tiltGamma += (rawGamma - tiltGamma) * ORIENT_SMOOTH;

        // 仅用 rAF 节流（~60fps），不再额外降频，保证旋转手感跟手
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

        // 灯箱图片大，角度收小一些防 GPU tile 接缝；但 12 度仍能明显感到"随屏幕转"
        const maxTilt = inLightbox ? 12 : 18;

        const rx = ((0.5 - py) * maxTilt).toFixed(2) + 'deg';
        const ry = ((px - 0.5) * maxTilt).toFixed(2) + 'deg';
        const mx = (px * 100).toFixed(1) + '%';
        const my = (py * 100).toFixed(1) + '%';
        const ang = (px * 160 - 30).toFixed(1) + 'deg';

        const smoothPy = py * py * (3 - 2 * py);
        const altOp = smoothPy.toFixed(3);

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
            // 灯箱内交给"全屏跟随"处理，这里跳过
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

        // 提前缓存比例，进入相册时就不用等太久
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

        // 与 CSS .photo 的 padding 保持一致
        const PAD = 4;

        album.photos.forEach((photo, i) => {
            const col = i % cols;
            const row = Math.floor(i / cols);

            const ratio = ratioCache.get(photo.src) || 1;

            // 网格单元允许的最大内部尺寸（不含白边）
            const maxIW = clamp(cw * (isMobile ? 0.92 : 1.05), 72, Math.min(W - PAD * 2, 360));
            const maxIH = clamp(ch * (isMobile ? 0.92 : 1.05), 72, Math.min(H - PAD * 2, 460));

            // 先随机宽度，再严格按原图比例算高度
            let iw = rand(maxIW * 0.5, maxIW);
            let ih = iw / ratio;

            // 超出高度上限则按高度回推宽度
            if (ih > maxIH) {
                ih = maxIH;
                iw = ih * ratio;
            }
            // 保底尺寸
            if (iw < 72) { iw = 72; ih = iw / ratio; }
            if (ih < 72) { ih = 72; iw = ih * ratio; }

            // 极端比例最后再夹一次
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

            // 旋转幅度加大，散落感更强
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
       5. 灯箱：PC 端全屏鼠标跟随
       ========================================================= */
    let lbHoloEl = null;      // 当前灯箱内的光栅容器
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

            // 全屏坐标 → 角度（鼠标不用贴在图片上也能转）
            const gx = clamp(ev.clientX / window.innerWidth, 0, 1);
            const gy = clamp(ev.clientY / window.innerHeight, 0, 1);

            lbHoloEl.style.setProperty('--rx', ((0.5 - gy) * maxTilt).toFixed(2) + 'deg');
            lbHoloEl.style.setProperty('--ry', ((gx - 0.5) * maxTilt).toFixed(2) + 'deg');

            // 光斑仍按图片内坐标计算，防止鼠标远离图片时光斑跑出边界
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

    // 只绑定一次：灯箱全屏覆盖，鼠标在任意位置都能触发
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

                // 注册为全屏跟随的目标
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
        enableOrientation();

        // 先拿到所有原图比例，再排布，保证照片比例和原图一致
        await Promise.all(album.photos.map(p => loadRatio(p.src)));
        if (currentAlbum !== album || collageView.hidden) return;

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