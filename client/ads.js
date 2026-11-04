/**
 * Desktop-only 160x600 side banner rails.
 * Include with: <script src="/ads.js" defer></script>
 */
(() => {
    'use strict';

    const KEYS = {
        left: '33248dec9682d3b07f83b74bacc561ec',
        // Use a separate 160x600 ad unit here if you have one.
        right: 'b958860e3e1935ba0832fd5dc26f58cd`'
    };

    const DESKTOP = '(min-width: 1500px) and (min-height: 700px)';
    const SIZE = { width: 160, height: 600 };

    let started = false;

    function init() {
        if (started || !window.matchMedia(DESKTOP).matches) return;
        started = true;

        // Inject rail styles
        const style = document.createElement('style');
        style.textContent = `
            .ad-rail { display: none; }

            @media ${DESKTOP} {
                .ad-rail {
                    display: block;
                    position: fixed;
                    top: 50%;
                    transform: translateY(-50%);
                    width: ${SIZE.width}px;
                    height: ${SIZE.height}px;
                    z-index: 50;
                }
                .ad-rail-left  { left: max(16px, calc((100vw - 1100px) / 4 - 80px)); }
                .ad-rail-right { right: max(16px, calc((100vw - 1100px) / 4 - 80px)); }
                .ad-rail iframe { display: block; border: 0; }
            }
        `;
        document.head.appendChild(style);

        const makeRail = (side) => {
            const rail = document.createElement('aside');
            rail.className = `ad-rail ad-rail-${side}`;
            rail.setAttribute('aria-label', 'Advertisement');

            const slot = document.createElement('div');
            slot.id = `ad-slot-${side}`;
            rail.appendChild(slot);
            document.body.appendChild(rail);

            return slot.id;
        };

        const loadAd = (side, containerId, next) => {
            const key = KEYS[side];

            window.atOptions = {
                key,
                format: 'iframe',
                height: SIZE.height,
                width: SIZE.width,
                params: {},
                container: containerId,
                async: true
            };

            const script = document.createElement('script');
            script.src = `https://bauval.org/22/${key}`;
            script.async = true;
            script.onload = () => next && next();
            script.onerror = () => next && next();
            document.body.appendChild(script);
        };

        const leftSlot = makeRail('left');
        const rightSlot = makeRail('right');

        // Load left first, then right, so the global atOptions isn't overwritten.
        loadAd('left', leftSlot, () => loadAd('right', rightSlot));
    }

    if (document.readyState === 'complete') {
        init();
    } else {
        window.addEventListener('load', init, { once: true });
    }

    // If the page starts narrow and is later widened, create the rails then.
    const desktopQuery = window.matchMedia(DESKTOP);
    desktopQuery.addEventListener('change', (event) => {
        if (event.matches) init();
    });
})();
