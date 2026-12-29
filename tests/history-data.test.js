const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { resolve } = require('node:path');

const cwd = resolve(__dirname, '..');
const hasPhp = spawnSync('php', ['-r', 'exit(PHP_VERSION_ID < 80500 ? 1 : 0);']).status === 0;
const options = { skip: hasPhp ? false : 'Requires PHP 8.5 CLI' };

// Only validate the request here, without connecting to a database.
function request(params) {
    const php = `
        parse_str($argv[1], $_GET);
        ob_start();
        register_shutdown_function(function () {
            echo json_encode([http_response_code() ?: 200, json_decode(ob_get_clean())]);
        });
        require 'history-data.php';
        echo json_encode(compact('table', 'column', 'start', 'end'));
    `;
    return JSON.parse(execFileSync('php', ['-r', php, new URLSearchParams(params).toString()], { cwd }));
}

test('sky brightness and light use independent historical sources', options, () => {
    const [, sqm] = request({ topic: 'sqm' });
    const [, light] = request({ topic: 'light' });
    assert.deepEqual([sqm.table, sqm.column], ['obs_sqm', 'dark']);
    assert.deepEqual([light.table, light.column], ['obs_weather', 'light']);
});

test('sky quality links to all years, including from a single night, without changing other views', options, () => {
    function page(query) {
        return execFileSync('php', ['-r', 'parse_str($argv[1], $_GET); require "historical.php";', query],
            { cwd, encoding: 'utf8' });
    }
    const comparison = page('topic=sqm&view=years');
    assert.match(comparison, /"nightly":true,"years":true/);
    assert.match(comparison, /src="compare-years\.js/);
    assert.match(comparison, /view=years" aria-current="page"/);
    const single = page('topic=sqm&view=readings&start=2024-02-29&end=2024-03-01');
    assert.match(single, /href="historical\.php\?topic=sqm&amp;view=years"/);
    assert.match(single, /view=nightly&amp;start=2024-02-29&amp;end=2024-03-01"/);
    assert.match(page('topic=sqm'), /"nightly":true,"years":false/);
    for (const topic of ['safe', 'temperature']) {
        assert.doesNotMatch(page('topic=' + topic + '&view=years'), /Compare years|compare-years\.js/);
    }
});

test('UTC filters include microseconds at the edges of a day and a Highstock range', options, () => {
    const [, day] = request({ topic: 'safe', end: '2024-02-29' });
    assert.equal(day.start, null);
    assert.equal(day.end, '2024-02-29 23:59:59.999999');
    const [, zoom] = request({
        topic: 'temperature', start: '2024-02-29T09:12:45.001Z', end: '2024-02-29T09:12:45.001Z'
    });
    assert.equal(zoom.start, '2024-02-29 09:12:45.001000');
    assert.equal(zoom.end, '2024-02-29 09:12:45.001999');
    const [, startOnly] = request({ topic: 'safe', start: '2024-02-29 09:12:45.123456' });
    assert.equal(startOnly.start, '2024-02-29 09:12:45.123456');
    assert.equal(startOnly.end, null);
});

test('invalid history requests fail before querying the database', options, () => {
    assert.equal(request({ topic: 'unknown' })[0], 404);
    assert.equal(request({ 'topic[]': 'safe' })[0], 400);
    assert.equal(request({ topic: 'safe', start: '2025-02-29' })[0], 400);
    assert.equal(request({ topic: 'safe', start: '2025-01-02', end: '2025-01-01' })[0], 400);
    assert.equal(request({ topic: 'safe', format: 'unsupported' })[0], 400);
    assert.equal(request({ topic: 'safe', format: 'nights' })[0], 400);
    assert.equal(request({ topic: 'switch', format: 'nights' })[0], 400);
});

function nights(first, last, filters = {}, now = '2027-01-01T00:00:00Z') {
    const php = `
        require 'nightly-peaks.php';
        echo json_encode(nightlyWindows($argv[1], $argv[2], json_decode($argv[3], true), (int)$argv[4]));
    `;
    // The web server's timezone must not change the observatory's solar dates.
    const args = ['-d', 'date.timezone=Pacific/Auckland', '-r', php, first, last,
        JSON.stringify(filters), String(Date.parse(now) / 1000)];
    return JSON.parse(execFileSync('php', args, { cwd }));
}

test('night windows span local midnight, including both UK clock changes and midsummer', options, () => {
    for (const [start, end, sunsetHour, sunriseHour] of [
        ['2026-03-28', '2026-03-30', 18, 5],
        ['2026-06-21', '2026-06-23', 20, 3],
        ['2026-10-24', '2026-10-26', 16, 6]
    ]) {
        const windows = nights(start, end);
        assert.equal(windows.length, 1);
        const { day, sunset, sunrise } = windows[0];
        assert.equal(day * 1000, Date.parse(start));
        assert.equal(Math.floor((sunset - day) / 3600), sunsetHour);
        assert.equal(Math.floor((sunrise - day) / 3600), 24 + sunriseHour);
    }
});

test('only completed nights wholly inside the archive and UTC filters are included', options, () => {
    const first = '2026-03-27', last = '2026-03-31';
    const [before, middle, after] = nights(first, last);
    const iso = seconds => new Date(seconds * 1000).toISOString();
    const stamp = seconds => iso(seconds).replace('T', ' ').slice(0, 19);
    assert.deepEqual(nights(first, last, { start: stamp(middle.sunset) }), [middle, after]);
    assert.deepEqual(nights(first, last, { start: stamp(middle.sunset) + '.000001' }), [after]);
    assert.deepEqual(nights(first, last, { end: stamp(middle.sunrise - 1) + '.999998' }), [before]);
    assert.deepEqual(nights(first, last, {
        start: stamp(middle.sunset), end: stamp(middle.sunrise - 1) + '.999999'
    }), [middle]);
    assert.deepEqual(nights(first, last, {}, iso(middle.sunrise - 1)), [before]);
    assert.deepEqual(nights(first, last, {}, iso(middle.sunrise)), [before, middle]);
    assert.deepEqual(nights(first, last, { start: '0001-01-01', end: '9999-12-31' }), [before, middle, after]);
    assert.deepEqual(nights(first, last, { end: '2025-12-31' }), []);
});
