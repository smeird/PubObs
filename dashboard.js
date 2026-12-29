'use strict';

const { topics, host, safeData } = JSON.parse(document.getElementById('dashboardData').textContent);
const logic = window.ObservatoryDashboardLogic;
const telemetry = window.ObservatoryTelemetry;
const STALE = 150_000;
const FRAME_STALE = 300_000;
const THREE_HOURS = 3 * 60 * 60 * 1000;
const CAMERA = 'Observatory/skyimage';
const channels = Object.entries(topics).map(([name, config]) => {
    const id = name.replace(/[^a-zA-Z0-9_-]/g, '_');
    const card = document.getElementById('card-' + id);
    return {
        name, config, card, label: card.querySelector('h3').textContent,
        status: card.querySelector('.sensor-status'), age: card.querySelector('.age'),
        target: document.getElementById('target-' + id), readout: document.getElementById('value-' + id),
        value: null, seen: null, retained: false, points: []
    };
});
const sensor = Object.fromEntries(channels.map(channel => [channel.name, channel]));
let connectionState = 'connecting';
const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });
const receiptTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'medium' });

function setText(element, text) {
    if (element.textContent !== text) element.textContent = text;
}

function observingContext() {
    const windowLabel = document.getElementById('tonightWindow');
    if (!window.SunCalc) {
        windowLabel.textContent = 'Unavailable';
        return;
    }
    const now = new Date();
    const night = logic.observingNight(now, SunCalc, 51.81, -0.29);
    windowLabel.textContent = night ? logic.formatTimeRange(night.start, night.end, 'Europe/London') : 'No full darkness';
    const time = night?.midpoint || now;
    const percent = logic.moonIlluminationPercent(SunCalc, time);
    const { phase } = SunCalc.getMoonIllumination(time);
    document.getElementById('moonLight').textContent = percent === null ? 'Unavailable' : percent + '%';
    // Trace the lit limb, then return along the elliptical day/night boundary.
    const radius = Math.cos(2 * Math.PI * phase) * 10;
    const waxing = phase < 0.5 ? 1 : 0;
    const sweep = radius > 0 ? 1 - waxing : waxing;
    document.getElementById('moonPhase').setAttribute('d',
        'M12 2A10 10 0 0 ' + waxing + ' 12 22A' + Math.abs(radius) + ' 10 0 0 ' + sweep + ' 12 2Z');
}

function inRange({ value, config }) {
    if (value === null || !Number.isFinite(config.green)) return null;
    if (config.condition === 'above') return value > config.green;
    if (config.condition === 'below') return value < config.green;
    return null;
}

function current(channel, now) {
    return channel && !channel.retained && channel.value !== null && connectionState === 'connected'
        && logic.freshnessState(channel.seen, now, STALE) === 'fresh';
}

function safetyStatus(now) {
    const safety = sensor.safe;
    const state = safety ? inRange(safety) : null;
    return logic.observingState({
        connectionState, safetyReceived: Boolean(safety?.seen && !safety.retained),
        safetyState: state === null ? 'unknown' : (state ? 'favorable' : 'warning'),
        safetyLastSeen: safety?.seen, now, staleAfterMs: STALE
    });
}

function renderHero(status, dew, now) {
    const warnings = [];
    if (dew && dew.state !== 'clear') warnings.push('Condensation risk ' + dew.label.toLowerCase());
    for (const channel of channels) {
        if (channel.name === 'safe' || !current(channel, now) || inRange(channel) !== false) continue;
        const { config, name, label } = channel;
        const comparison = config.condition === 'above' ? 'at or below' : 'at or above';
        warnings.push(name === 'rain' ? 'Rain detected' : label + ' ' + comparison + ' ' + String(config.green).replace('-', '−') + ' ' + config.unit);
    }
    const messages = {
        connecting: 'Connecting to the observatory',
        disconnected: 'Live connection lost. Reconnecting…',
        unavailable: 'Live connection unavailable',
        awaiting: 'Waiting for a fresh safety reading',
        stale: 'Safety reading out of date',
        invalid: 'Invalid safety reading',
        permitted: 'Safety sensor permits observing',
        blocked: 'Safety sensor has blocked observing'
    };
    const hasWarnings = ['safe', 'unsafe'].includes(status.state) && warnings.length;
    const hero = document.getElementById('observingStatus');
    if (hero.dataset.state !== status.state) hero.dataset.state = status.state;
    const detail = document.getElementById('observingStatusDetail');
    setText(document.getElementById('observingStatusLabel'), status.label);
    setText(detail, hasWarnings ? warnings[0] : messages[status.reason]);
    const extra = document.getElementById('extraWarnings');
    extra.hidden = !hasWarnings || warnings.length < 2;
    if (!extra.hidden) {
        setText(extra.querySelector('summary'), (warnings.length - 1) + ' more');
        setText(extra.querySelector('p'), warnings.slice(1).join(' · '));
    } else {
        extra.open = false;
    }
}

function renderChannel(channel, now, safety, dew) {
    const { name, card, value, seen, retained, status, age, target, readout } = channel;
    const fresh = current(channel, now);
    const range = inRange(channel);
    let tone = range === null ? 'neutral' : (range ? 'good' : 'warn');
    let text = range === null ? 'Live' : (range ? 'In range' : (channel.config.condition === 'below' ? 'High' : 'Low'));
    let display = value === null ? '—' : number.format(value);
    if (name === 'rain') text = range ? 'Dry' : 'Rain';
    if (name === 'safe') {
        display = safety.state === 'safe' ? 'Safe' : (safety.state === 'unsafe' ? 'Unsafe' : '—');
        tone = range ? 'good' : 'bad';
        text = range ? 'Permitted' : 'Blocked';
    }
    if (name === 'dewpoint') {
        setText(target, dew ? 'Margin ' + dew.margin.toFixed(1) + ' °C' : 'Dew margin —');
        if (dew) {
            tone = { clear: 'good', watch: 'warn', critical: 'bad' }[dew.state];
            text = dew.label;
        }
    }
    if (!fresh) {
        tone = 'neutral';
        if (connectionState !== 'connected' && connectionState !== 'connecting') text = 'Offline';
        else if (!seen) text = 'Waiting';
        else if (value === null) text = 'Invalid';
        else if (now - seen >= STALE) text = 'Stale';
        else text = retained && name !== 'safe' ? 'Last known' : 'Waiting';
    }
    if (card.dataset.tone !== tone) card.dataset.tone = tone;
    setText(status, text);
    setText(readout, display);
    setText(age, seen && !retained ? logic.formatAge(seen, now) + ' ago' : '');
    age.title = seen && !retained ? 'Received ' + receiptTime.format(seen) : '';
}

function renderReadings() {
    const now = Date.now();
    const safety = safetyStatus(now);
    const dew = current(sensor.temperature, now) && current(sensor.dewpoint, now)
        ? logic.classifyDewRisk(sensor.temperature.value, sensor.dewpoint.value) : null;
    renderHero(safety, dew, now);
    channels.forEach(channel => renderChannel(channel, now, safety, dew));
    renderCamera(now);
}

function renderSparkline(channel) {
    const { card, points, config } = channel;
    const summary = card.querySelector('.sr-only');
    const line = card.querySelector('.line');
    const area = card.querySelector('.area');
    card.querySelector('.sparkline').classList.toggle('empty', points.length < 2);
    if (points.length < 2) {
        setText(summary, 'Three-hour trend unavailable.');
        line.removeAttribute('d');
        area.removeAttribute('d');
        return;
    }
    const first = points[0], last = points[points.length - 1];
    const values = points.map(p => p[1]);
    const min = Math.min(...values), max = Math.max(...values);
    const span = Math.max(max - min, 0.1, Math.abs(max + min) * 0.005);
    const duration = Math.max(1, last[0] - first[0]);
    const path = points.map(([t, v], i) => {
        const x = ((t - first[0]) / duration * 240).toFixed(2);
        const y = (21 - (v - (min + max) / 2) / span * 34).toFixed(2);
        if (channel.name === 'safe' && i) return 'H' + x + 'V' + y;
        return (i ? 'L' : 'M') + x + ' ' + y;
    }).join('');
    line.setAttribute('d', path);
    area.setAttribute('d', path + 'V44H0Z');
    const change = last[1] - first[1];
    const direction = Math.abs(change) <= Math.max(Math.abs(first[1]) * 0.005, 0.01)
        ? 'steady' : change > 0 ? 'rising' : 'falling';
    setText(summary, 'Three-hour trend ' + direction + ', from ' + number.format(first[1]) + ' to '
        + number.format(last[1]) + (config.unit ? ' ' + config.unit : '') + '.');
}

async function loadTrend(channel) {
    const now = Date.now();
    const params = new URLSearchParams({
        topic: channel.name, format: 'json',
        start: new Date(now - THREE_HOURS).toISOString(), end: new Date(now).toISOString()
    });
    try {
        const response = await fetch('historical.php?' + params);
        if (!response.ok) throw new Error();
        const rows = await response.json();
        const history = rows.map(row => [telemetry.parseTimestamp(row.timestamp), telemetry.parseReading(String(row.value))])
            .filter(([time, value]) => time !== null && value !== null);
        channel.points = history.concat(channel.points);
    } catch { /* Live samples still build a trend if the archive is unavailable. */ }
    renderSparkline(channel);
}

const cameraImage = document.getElementById('skyImage');
const placeholder = document.getElementById('skyImagePlaceholder');
const cameraStatus = document.getElementById('cameraFreshness');
let frameTime = null;
let frameNumber = 0;
let frameError = false;

function renderCamera(now) {
    const stale = logic.freshnessState(frameTime, now, FRAME_STALE) === 'stale';
    const offline = !['connected', 'connecting'].includes(connectionState);
    let label = frameTime ? logic.formatAge(frameTime, now) + ' ago' : '';
    if (stale) label = 'Stale · ' + label;
    if (offline) label = 'Offline';
    cameraStatus.classList.toggle('warning', stale || offline);
    setText(cameraStatus, label);
    if (frameTime) return;
    setText(placeholder.querySelector('strong'), offline ? 'Camera offline' : (frameError ? 'Waiting for a valid frame' : 'Waiting for the first frame'));
    setText(placeholder.querySelector('span'), offline ? 'Live connection unavailable.' : 'The camera sends a new image every minute.');
}

// Keep one decoded frame across page changes. Its original receipt time
// survives a refresh, so returning to the dashboard cannot reset its age.
const frameCache = 'observatory-camera';
const frameKey = 'last-frame.jpg';

async function restoreFrame() {
    try {
        const cache = await caches.open(frameCache);
        const response = await cache.match(frameKey);
        if (!response) return;
        const received = Number(response.headers.get('X-Received'));
        if (!Number.isFinite(received) || received > Date.now() || Date.now() - received >= FRAME_STALE) {
            await cache.delete(frameKey);
            return;
        }
        const frame = await response.blob();
        if (!frameNumber) receiveFrame(frame, received);
    } catch { /* Private browsing may disable Cache Storage. */ }
}

async function receiveFrame(message, cachedTime = null) {
    const number = ++frameNumber;
    const received = cachedTime ?? Date.now();
    const frame = new Blob([message], { type: 'image/jpeg' });
    const url = URL.createObjectURL(frame);
    const candidate = new Image();
    candidate.src = url;
    try {
        await candidate.decode();
        if (number !== frameNumber) return;
        const previous = cameraImage.src;
        cameraImage.src = url;
        cameraImage.hidden = false;
        placeholder.hidden = true;
        cameraStatus.title = 'Received ' + receiptTime.format(received);
        frameTime = received;
        if (previous) URL.revokeObjectURL(previous);
        if (!cachedTime && window.caches) {
            caches.open(frameCache).then(cache => cache.put(frameKey, new Response(frame, {
                headers: { 'X-Received': String(received) }
            }))).catch(() => {});
        }
    } catch {
        frameError = true;
    } finally {
        if (cameraImage.src !== url) URL.revokeObjectURL(url);
        renderCamera(Date.now());
    }
}

function onConnection(state) {
    connectionState = state;
    ui.connection(state);
    showChartMessage();
    // A new connection must establish the age of each channel all over again.
    if (state !== 'connected') channels.forEach(channel => { channel.retained = true; });
    renderReadings();
}

function onMessage(topic, payload, packet) {
    if (topic === CAMERA) {
        if (!packet?.retain) receiveFrame(payload);
        return;
    }
    const channel = channels.find(c => c.config.topic === topic);
    if (!channel) return;
    channel.seen = Date.now();
    channel.retained = Boolean(packet?.retain);
    channel.value = telemetry.parseReading(payload.toString(), channel.name === 'safe');
    if (channel.name === 'Wind Speed' && channel.value < 0) channel.value = null;
    renderReadings();
    if (channel.value === null || channel.retained) return;
    channel.points.push([channel.seen, channel.value]);
    const cutoff = channel.seen - THREE_HOURS;
    while (channel.points.length && channel.points[0][0] < cutoff) channel.points.shift();
    renderSparkline(channel);
    addLivePoint(channel);
}

const liveSeries = ['clouds', 'light', 'sqm'];
const liveData = liveSeries.map(() => []);
let liveChart = null;
let hoursChart = null;
let activeTab = 'safe';
let chartState = 'Loading chart…';
const chartMessage = document.querySelector('#chartHub .chart-message');
const tabButtons = document.querySelectorAll('[data-chart-tab]');

function addLivePoint(channel) {
    const index = liveSeries.indexOf(channel.name);
    if (index < 0) return;
    const point = [channel.seen, channel.value];
    liveData[index].push(point);
    if (liveData[index].length > 40) liveData[index].shift();
    if (liveChart) {
        const series = liveChart.series[index];
        series.addPoint(point, activeTab === 'live', series.data.length >= 40, false);
    }
    if (activeTab === 'live') showChartMessage();
}

function showChartMessage() {
    let message = chartState;
    if (!message && activeTab === 'safe' && !safeData.length) message = 'Observing history unavailable';
    if (!message && activeTab === 'live' && !liveData.some(series => series.length)) {
        message = connectionState === 'unavailable' ? 'Live feed unavailable' : 'Waiting for live samples…';
    }
    chartMessage.hidden = !message;
    setText(chartMessage, message);
}

function makeChart() {
    showChartMessage();
    if (chartState) return;
    const theme = ui.chartTheme();
    if (activeTab === 'safe') {
        if (!safeData.length) return;
        if (hoursChart) return hoursChart.reflow();
        hoursChart = Highcharts.chart('safeChart', Highcharts.merge(theme, {
            chart: { type: 'column', spacing: [8, 6, 4, 6] },
            accessibility: { description: 'Safe observing hours by day for the past 30 days' },
            xAxis: {
                type: 'datetime', tickPixelInterval: 72, labels: { format: '{value:%e %b}' }
            },
            yAxis: { min: 0, tickAmount: 5, labels: { format: '{value}h' } },
            tooltip: { xDateFormat: '%a, %e %b', valueSuffix: ' h' },
            series: [{
                name: 'Safe hours', data: safeData.map(row => [Date.parse(row.day), row.hours]),
                pointRange: 86400000, pointPadding: 0.06, groupPadding: 0.1, maxPointWidth: 42
            }]
        }));
    } else {
        if (liveChart) { liveChart.redraw(); liveChart.reflow(); return; }
        const colours = [ui.colour('accent'), ui.colour('yellow'), ui.colour('violet')];
        liveChart = Highcharts.chart('envChart', Highcharts.merge(theme, {
            chart: { type: 'line', spacing: [8, 6, 4, 6] },
            legend: { enabled: true, padding: 1, itemDistance: 12, itemStyle: { fontSize: '11px' } },
            tooltip: { xDateFormat: '%H:%M:%S UTC' },
            xAxis: { type: 'datetime', tickPixelInterval: 75 },
            // Keep lux on its own scale so it cannot flatten the other signals.
            yAxis: [theme.yAxis, { ...theme.yAxis, opposite: true, gridLineWidth: 0 }],
            series: liveSeries.map((name, i) => ({
                name: ['Clouds', 'Light', 'Sky quality'][i] + ' (' + topics[name].unit + ')',
                color: colours[i], data: liveData[i].slice(), yAxis: name === 'light' ? 1 : 0,
                marker: { radius: 2.5 }, lineWidth: 2
            }))
        }));
    }
}

tabButtons.forEach(button => button.addEventListener('click', () => {
    activeTab = button.dataset.chartTab;
    tabButtons.forEach(b => b.setAttribute('aria-pressed', String(button === b)));
    document.getElementById('safeChart').hidden = activeTab !== 'safe';
    document.getElementById('envChart').hidden = activeTab !== 'live';
    document.getElementById('chartTitle').textContent = activeTab === 'safe' ? 'Observing hours' : 'Live conditions';
    makeChart();
}));

document.addEventListener('themechange', () => {
    hoursChart?.destroy();
    liveChart?.destroy();
    hoursChart = liveChart = null;
    makeChart();
});

observingContext();
setInterval(observingContext, 60_000);
setInterval(renderReadings, 5000);
document.addEventListener('visibilitychange', renderReadings);
restoreFrame();
channels.forEach(loadTrend);
telemetry.start(host, [...channels.map(c => c.config.topic), CAMERA], onConnection, onMessage);
ui.loadCharts().then(() => {
    chartState = '';
    makeChart();
}).catch(() => {
    chartState = 'Charts unavailable. Try reloading the page.';
    showChartMessage();
});
