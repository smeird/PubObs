'use strict';

const ui = (() => {
    const root = document.documentElement;
    const toggle = document.getElementById('modeToggle');
    function updateTheme() {
        const dark = root.classList.contains('dark');
        toggle.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
        toggle.setAttribute('aria-label', toggle.title);
    }
    updateTheme();
    toggle.addEventListener('click', () => {
        const dark = root.classList.toggle('dark');
        try { localStorage.setItem('color-theme', dark ? 'dark' : 'light'); } catch {}
        updateTheme();
        document.dispatchEvent(new CustomEvent('themechange', { detail: { dark } }));
    });

    const clock = document.getElementById('utcClock');
    function tick() { clock.textContent = new Date().toISOString().slice(11, 19); }
    tick();
    setInterval(tick, 1000);

    const expanders = document.querySelectorAll('.expand');
    let expanded = null;
    function reflectExpansion(panel) {
        expanded = panel;
        for (const button of expanders) {
            const active = panel?.id === button.dataset.target;
            button.setAttribute('aria-pressed', String(active));
            button.title = active ? 'Exit full screen' : 'Full screen';
        }
        requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }

    // A modal dialog also works on mobile browsers without element fullscreen.
    function expandDialog(panel, button) {
        const dialog = document.createElement('dialog');
        panel.before(dialog);
        dialog.append(panel);
        dialog.addEventListener('close', () => {
            dialog.replaceWith(panel);
            reflectExpansion(null);
            button.focus();
        }, { once: true });
        dialog.showModal();
        reflectExpansion(panel);
    }
    document.addEventListener('fullscreenchange', () => reflectExpansion(document.fullscreenElement));
    expanders.forEach(button => button.addEventListener('click', async () => {
        const panel = document.getElementById(button.dataset.target);
        if (expanded === panel) {
            if (document.fullscreenElement) await document.exitFullscreen();
            else panel.closest('dialog').close();
            return;
        }
        if (document.fullscreenEnabled && panel.requestFullscreen) {
            try { await panel.requestFullscreen(); return; } catch {}
        }
        expandDialog(panel, button);
    }));

    function loadScript(url) {
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = url;
            script.onload = resolve;
            script.onerror = reject;
            document.head.append(script);
        });
    }

    // Load independently so a chart CDN outage cannot interrupt telemetry or navigation.
    async function loadCharts(stock = false) {
        const file = stock ? 'highstock.js' : 'highcharts.js';
        const pkg = 'highcharts@13.1.1/';
        for (const base of ['https://cdn.jsdelivr.net/npm/', 'https://unpkg.com/']) {
            try {
                if (!window.Highcharts) await loadScript(base + pkg + file);
                await loadScript(base + pkg + 'modules/accessibility.js');
                break;
            } catch {}
        }
        if (!window.Highcharts) throw new Error('Charts unavailable');
        return window.Highcharts;
    }

    const colour = name => getComputedStyle(root).getPropertyValue('--' + name).trim();
    function chartTheme() {
        const ink = colour('ink');
        const grid = colour('line');
        const labels = { style: { color: colour('muted'), fontSize: '11px', fontWeight: '500' } };
        return {
            chart: {
                backgroundColor: 'transparent',
                style: { fontFamily: 'Inter, system-ui, sans-serif' },
                animation: false, zooming: { type: 'x', mouseWheel: false },
                resetZoomButton: { theme: { fill: colour('surface'), stroke: grid, style: { color: ink } } }
            },
            title: { text: null },
            credits: { enabled: false },
            legend: { enabled: false, itemStyle: { color: ink }, itemHoverStyle: { color: colour('accent') } },
            xAxis: { labels, lineColor: grid, tickLength: 0, gridLineColor: grid },
            yAxis: { labels, title: { text: null }, gridLineColor: grid, gridLineDashStyle: 'Dash' },
            tooltip: {
                backgroundColor: colour('surface'), borderColor: grid, borderWidth: 1,
                borderRadius: 8, style: { color: ink }, shadow: false
            },
            plotOptions: {
                series: { animation: false },
                column: { borderWidth: 0, borderRadius: 4, color: colour('accent') }
            }
        };
    }
    function connection(state) {
        const badge = document.getElementById('mqttStatus');
        badge.dataset.state = state;
        badge.textContent = {
            connected: 'Live', connecting: 'Connecting', disconnected: 'Offline',
            reconnecting: 'Reconnecting', unavailable: 'Unavailable'
        }[state];
        badge.title = 'MQTT · ' + state;
    }
    return { loadCharts, chartTheme, colour, connection };
})();
