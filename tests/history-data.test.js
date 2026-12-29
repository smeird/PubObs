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
});
