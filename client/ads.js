/**
 * Desktop-only side ad rails.
 * Loads the Adsterra native banner in two isolated iframes so the same
 * placement key can render on both sides.
 *
 * Include with: <script src="./ads.js" defer></script>
 */
(() => {
    'use strict';

    // const KEY = '286d9d807f1866f2848e6b07417d03ae';
    const KEY = 'dd';
    const SRC = `https://bauval.org/21/${KEY}`;
    const DESKTOP = '(min-width: 1500px) and (min-height: 840px)';
    const RAIL = { width: 160, height: 780 };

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
                    /* Stay below the header, but keep the rail vertically centered on tall screens. */
                    top: max(112px, calc(50% - ${RAIL.height / 2}px));
                    /* Never let the rail run past the bottom of the viewport. */
                    height: min(${RAIL.height}px, calc(100vh - 124px));
                    width: ${RAIL.width}px;
                    z-index: 50;
                }
                /* Keep a consistent gap between the ads and the 1100px content column. */
                .ad-rail-left  { left: max(16px, calc((100vw - 1100px) / 2 - 160px - 32px)); }
                .ad-rail-right { right: max(16px, calc((100vw - 1100px) / 2 - 160px - 32px)); }
                .ad-rail iframe { display: block; width: 100%; height: 100%; border: 0; }
            }
        `;
        document.head.appendChild(style);

        // Each iframe gets its own document, so the same key/container ID can be
        // used on both sides without one overwriting the other.
        const srcdoc = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
    html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: transparent;
    }
    #container-${KEY} { width: ${RAIL.width}px; }
</style>
</head>
<body>
    <div id="container-${KEY}"></div>
    <script async data-cfasync="false" src="${SRC}"><\/script>
</body>
</html>`;

        const makeRail = (side) => {
            const rail = document.createElement('aside');
            rail.className = `ad-rail ad-rail-${side}`;
            rail.setAttribute('aria-label', 'Advertisement');

            const frame = document.createElement('iframe');
            frame.title = 'Advertisement';
            frame.width = String(RAIL.width);
            frame.height = String(RAIL.height);
            frame.srcdoc = srcdoc;
            rail.appendChild(frame);
            document.body.appendChild(rail);
        };

        makeRail('left');
        makeRail('right');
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
