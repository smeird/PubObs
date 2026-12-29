(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.ObservatoryTelemetry = api;
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
    'use strict';

    const sources = [
        'https://cdn.jsdelivr.net/npm/mqtt@5.18.1/dist/mqtt.min.js',
        'https://unpkg.com/mqtt@5.18.1/dist/mqtt.min.js'
    ];

    function parseReading(raw, isSafety = false) {
        if (typeof raw !== 'string') return null;
        const text = raw.trim();
        // Validate the binary payload before rounding it to a JS number.
        if (isSafety) return /^[01](?:\.0+)?$/.test(text) ? Number(text) : null;
        if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return null;
        const value = Number(text);
        return Number.isFinite(value) ? value : null;
    }

    function parseTimestamp(raw) {
        if (typeof raw !== 'string') return null;
        // Unzoned database times are UTC. PostgreSQL can also emit offsets like +01.
        const parts = /^(\d{4}-\d\d-\d\d)(?:[T ]((?:[01]\d|2[0-3]):\d\d(?::\d\d(?:\.\d+)?)?)(Z|[+-]\d\d(?::?\d\d)?)?)?$/i.exec(raw.trim());
        if (!parts) return null;
        const [, date, time = '00:00', offset = 'Z'] = parts;
        const zone = offset.length === 3 ? offset + ':00' : offset;
        const timestamp = Date.parse(date + 'T' + time + zone);
        if (!Number.isFinite(timestamp)) return null;
        // Date.parse can silently carry invalid dates into the next month.
        const day = Number(date.slice(-2));
        if (day > 28 && new Date(date).getUTCDate() !== day) return null;
        return timestamp;
    }

    function start(host, topics, onState, onMessage) {
        const hostname = host === 'localhost' || host === '127.0.0.1' ? root.location.hostname : host;
        const protocol = root.location.protocol === 'http:' && hostname === root.location.hostname ? 'ws' : 'wss';
        const url = protocol + '://' + hostname + ':8083';
        const subscriptions = [...new Set(topics)];
        let retryDelay = 1000;

        function connect() {
            let client;
            let retired = false;

            function disconnect() {
                // MQTT.js can emit both error and close for the same failure.
                if (retired) return;
                retired = true;
                onState('disconnected');
                root.setTimeout(() => {
                    onState('reconnecting');
                    connect();
                }, retryDelay);
                retryDelay = Math.min(30000, retryDelay * 2);
            }

            try {
                client = root.mqtt.connect(url, { reconnectPeriod: 0 });
            } catch {
                disconnect();
                return;
            }
            client.on('connect', () => {
                if (retired) return;
                retryDelay = 1000;
                onState('connected');
                client.subscribe(subscriptions);
            });
            client.on('message', (topic, message, packet) => {
                if (!retired) onMessage(topic, message, packet);
            });
            client.on('close', disconnect);
            client.on('error', () => {
                if (retired) return;
                disconnect();
                client.end(true);
            });
        }

        function load(index) {
            if (typeof root.mqtt?.connect === 'function') return connect();
            if (index === sources.length) return onState('unavailable');
            const script = root.document.createElement('script');
            script.src = sources[index];
            const timeout = root.setTimeout(next, 10000);
            function next() {
                root.clearTimeout(timeout);
                script.onload = script.onerror = null;
                script.remove();
                load(index + 1);
            }
            script.onload = script.onerror = next;
            root.document.head.appendChild(script);
        }

        onState('connecting');
        load(0);
    }

    return { start, parseReading, parseTimestamp };
}));
