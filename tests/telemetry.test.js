const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { parseReading, parseTimestamp } = require('../telemetry.js');

test('only complete, finite decimal readings are accepted', () => {
    assert.equal(parseReading(' -12.75\r\n'), -12.75);
    assert.equal(parseReading('+.5'), 0.5);
    assert.equal(parseReading('1.25e-2'), 0.0125);
    for (const raw of [null, '', ' ', 'NaN', 'Infinity', '1e999', '0xff', '5 kph', '1.2.3']) {
        assert.equal(parseReading(raw), null);
    }
});

test('the safety feed accepts binary values only', () => {
    assert.equal(parseReading('1\n', true), 1);
    assert.equal(parseReading('0.00', true), 0);
    for (const raw of ['2', '-1', '0.1', '1abc', '1.0000000000000001', '1e0', '', 'true']) {
        assert.equal(parseReading(raw, true), null);
    }
});

test('database times default to UTC while explicit offsets are respected', () => {
    const utc = Date.UTC(2026, 6, 15, 22, 34, 56, 123);
    for (const stamp of [
        '2026-07-15 22:34:56.123456', '2026-07-15T22:34:56.123Z',
        '2026-07-15 23:34:56.123+01', '2026-07-15T17:34:56.123-05:00'
    ]) {
        assert.equal(parseTimestamp(stamp), utc);
    }
    assert.equal(parseTimestamp('2024-02-29 12:00:00'), Date.UTC(2024, 1, 29, 12));
    for (const raw of [null, '', '2026-02-29', '2026-07-15 24:00', '2026-07-15 12:00 UTC']) {
        assert.equal(parseTimestamp(raw), null);
    }
});

// Exercise the browser API without opening a connection or waiting in real time.
function browser() {
    const timers = new Map();
    const scripts = [];
    const states = [];
    const messages = [];
    const context = {
        location: { hostname: 'observatory.test', protocol: 'https:' },
        document: {
            createElement: () => ({ remove() {} }),
            head: { appendChild: script => scripts.push(script) }
        },
        setTimeout(callback, delay) {
            timers.set(callback, delay);
            return callback;
        },
        clearTimeout: callback => timers.delete(callback)
    };
    vm.runInNewContext(readFileSync(require.resolve('../telemetry.js'), 'utf8'), context);
    context.ObservatoryTelemetry.start('mqtt.test', ['safe', 'image', 'safe'],
        state => states.push(state), (...args) => messages.push(args));

    function advance(delay) {
        assert.deepEqual([...timers.values()], [delay]);
        const [callback] = timers.keys();
        timers.delete(callback);
        callback();
    }
    return { context, scripts, states, messages, timers, advance };
}

test('a stalled CDN falls back once and a missing client reports unavailable', () => {
    const { scripts, states, timers, advance } = browser();
    advance(10000);
    assert.match(scripts[0].src, /jsdelivr/);
    assert.match(scripts[1].src, /unpkg/);
    scripts[1].onerror();
    assert.deepEqual(states, ['connecting', 'unavailable']);
    assert.equal(timers.size, 0);
});

test('one reconnect per failure, bounded backoff, reset on connection and no stale callbacks', () => {
    const { context, scripts, states, messages, advance } = browser();
    let client;
    context.mqtt = {
        connect(url, options) {
            assert.equal(url, 'wss://mqtt.test:8083');
            assert.equal(options.reconnectPeriod, 0);
            client = new EventEmitter();
            client.end = () => client.emit('close');
            client.subscribe = topics => assert.deepEqual([...topics], ['safe', 'image']);
            return client;
        }
    };
    scripts[0].onload();
    for (const delay of [1000, 2000, 4000, 8000, 16000, 30000, 30000]) {
        client.emit('error', new Error('offline'));
        client.emit('close');
        client.emit('message', 'safe', Buffer.from('1'));
        assert.equal(states.at(-1), 'disconnected');
        advance(delay);
        assert.equal(states.at(-1), 'reconnecting');
    }
    client.emit('connect');
    assert.equal(states.at(-1), 'connected');
    const payload = Buffer.from([255, 216]);
    const packet = { retain: true };
    client.emit('message', 'image', payload, packet);
    assert.deepEqual(messages, [['image', payload, packet]]);
    client.emit('close');
    advance(1000);
});
