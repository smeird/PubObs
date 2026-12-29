'use strict';

(() => {
    const telemetry = window.ObservatoryTelemetry;
    const logic = window.ObservatoryDashboardLogic;
    const host = document.getElementById('wallView').dataset.host;
    const format = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2, useGrouping: false });
    const sensors = new Map();
    for (const panel of document.querySelectorAll('.wall-sensor')) {
        sensors.set(panel.dataset.topic, {
            panel,
            value: document.getElementById(panel.dataset.sensor + 'Value'),
            age: panel.querySelector('.wall-age'),
            seen: null
        });
    }

    function show(sensor, state, text) {
        if (sensor.panel.dataset.state !== state) sensor.panel.dataset.state = state;
        if (sensor.age.textContent !== text) sensor.age.textContent = text;
    }

    function refresh() {
        const now = Date.now();
        for (const sensor of sensors.values()) {
            if (sensor.seen === null) continue;
            const state = logic.freshnessState(sensor.seen, now, 150000);
            const age = logic.formatAge(sensor.seen, now);
            show(sensor, state, (state === 'stale' ? 'Stale · ' : 'Updated ') + age + ' ago');
        }
    }

    function onState(state) {
        ui.connection(state);
        const waiting = state === 'connecting' || state === 'connected';
        for (const sensor of sensors.values()) {
            sensor.seen = null;
            show(sensor, waiting ? 'waiting' : 'offline', waiting ? 'Awaiting reading' : 'Feed offline');
        }
    }

    function onMessage(topic, message, packet) {
        const sensor = sensors.get(topic);
        if (!sensor) return;
        const number = telemetry.parseReading(message.toString());
        sensor.value.textContent = number === null ? '—' : format.format(number);
        // A retained sample has no capture time and cannot establish freshness.
        sensor.seen = null;
        if (number === null) return show(sensor, 'invalid', 'Invalid reading');
        if (packet?.retain) return show(sensor, 'waiting', 'Last known reading');
        sensor.seen = Date.now();
        refresh();
    }

    telemetry.start(host, [...sensors.keys()], onState, onMessage);
    setInterval(refresh, 1000);
    document.addEventListener('visibilitychange', refresh);
})();
