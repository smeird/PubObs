const test = require('node:test');
const assert = require('node:assert/strict');
const { prepare, byYear, summary, readingsUrl, csv } = require('../nightly-trends');

const day = 86400000;
const evening = Date.UTC(2026, 0, 1);
function night(date, peak) {
    return [date, peak, peak === null ? null : date + day + 500, peak === null ? 0 : 175,
        date + day * 0.75, date + day * 1.25];
}

test('rolling medians use 30 calendar nights, keep gaps and require 15 valid peaks', () => {
    const input = Array.from({ length: 31 }, (_, i) => night(evening + i * day, i + 1));
    const rows = prepare([...input, night(evening + 31 * day, null), night(evening + 50 * day, 80)]);
    assert.equal(rows[13].trend, null);
    assert.equal(rows[14].trend, 8);
    assert.equal(rows[29].trend, 15.5);
    assert.equal(rows[30].trend, 16.5);
    assert.equal(rows[31].trend, null);
    assert.equal(rows[32].trend, null);
});

test('the prior-year median compares the same calendar evening on either side of leap day', () => {
    const year = y => Array.from({ length: 32 }, (_, i) => night(Date.UTC(y, 1, i + 1), 1 + i));
    const nights = prepare([...year(2023).slice(0, 31), ...year(2024)]);
    const get = date => nights.find(n => n.date === Date.parse(date));
    assert.equal(get('2024-02-29').previous, null);
    assert.equal(get('2024-03-01').previous, get('2023-03-01').trend);
    assert.notEqual(get('2024-03-01').previous, get('2023-03-02').trend);
});

test('calendar overlays align March and keep leap day only in leap years', () => {
    const rows = prepare([
        night(Date.UTC(2023, 1, 28), 19.1), night(Date.UTC(2023, 2, 1), 19.2),
        night(Date.UTC(2024, 1, 28), 19.3), night(Date.UTC(2024, 1, 29), 19.4),
        night(Date.UTC(2024, 2, 1), 19.5)
    ]);
    const [ordinary, leap] = byYear(rows);
    const leapDay = Date.UTC(2000, 1, 29);
    assert.equal(ordinary.nights.has(leapDay), false);
    assert.equal(leap.nights.get(leapDay), rows[3]);
    assert.equal(ordinary.nights.get(leapDay + day), rows[1]);
    assert.equal(leap.nights.get(leapDay + day), rows[4]);
});

test('calendar overlays keep gaps and partial years, omitting years without peaks', () => {
    const rows = prepare([
        night(Date.UTC(2022, 2, 1), 18.1), night(Date.UTC(2022, 2, 2), null),
        night(Date.UTC(2022, 2, 3), 19.3), night(Date.UTC(2023, 0, 1), null),
        night(Date.UTC(2024, 0, 1), 19.6)
    ]);
    const groups = byYear([rows[4], ...rows.slice(0, 4)]);
    assert.deepEqual(groups.map(group => group.year), [2022, 2024]);
    assert.equal(groups[0].nights.get(Date.UTC(2000, 2, 2)).peak, null);
    assert.equal(groups[0].nights.size, 3);
    assert.equal(groups[1].nights.size, 1);
    assert.deepEqual(byYear([]), []);
});

test('New Year overlays use the evening date and retain the December history of January medians', () => {
    const rows = prepare(Array.from({ length: 15 }, (_, i) => night(evening + (i - 14) * day, i + 1)));
    const [previous, current] = byYear(rows);
    const december = previous.nights.get(Date.UTC(2000, 11, 31));
    assert.equal(december.date, Date.UTC(2025, 11, 31));
    assert.equal(december.at, evening + 500);
    assert.equal(current.nights.get(Date.UTC(2000, 0, 1)).trend, 8);
    assert.match(readingsUrl('sqm', december), /start=2025-12-31T.*end=2026-01-01T/);
});

test('visible statistics count actual nights, including valid zero and negative weather peaks', () => {
    const rows = prepare([2, 0, null, -3, 30].map((v, i) => night(evening + i * day, v)));
    assert.deepEqual(summary(rows, evening, evening + day * 3), { count: 3, typical: 0, highest: 2 });
    assert.deepEqual(summary(rows, evening + day * 2, evening + day * 2), { count: 0, typical: null, highest: null });
});

test('drilling into a night covers the evening and following morning, excluding sunrise', () => {
    const [point] = prepare([night(evening, 19.85)]);
    const params = new URL(readingsUrl('sqm', point), 'https://example.org/').searchParams;
    assert.equal(params.get('view'), 'readings');
    assert.equal(params.get('topic'), 'sqm');
    assert.equal(params.get('start'), '2026-01-01T18:00:00.000Z');
    assert.equal(params.get('end'), '2026-01-02T05:59:59.999Z');
});

test('peak export retains missing evenings as blank values rather than zero', () => {
    const rows = prepare([null, 18.6, 20].map((v, i) => night(evening + i * day, v)));
    const lines = csv(rows, evening, evening + day).trim().split('\r\n');
    assert.equal(lines.length, 3);
    assert.match(lines[1], /^2026-01-01,,,0,,,/);
    assert.match(lines[2], /^2026-01-02,18.6,2026-01-03T00:00:00.500Z,175,/);
});

test('range comparisons use the same calendar dates and reject incomplete prior periods', () => {
    const { priorPeriod } = require('../nightly-trends');
    const values = [2, 4, null, 8, 10].map((v, i) => night(Date.UTC(2024, 1, 27 + i), v));
    const rows = prepare([...values, night(Date.UTC(2025, 2, 2), 30)]);
    assert.deepEqual(priorPeriod(rows, Date.UTC(2025, 1, 28), Date.UTC(2025, 2, 1)),
        { count: 2, typical: 6, highest: 8 });
    assert.equal(priorPeriod(rows, Date.UTC(2025, 1, 25), Date.UTC(2025, 2, 1)), null);
});
