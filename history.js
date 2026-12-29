'use strict';

const { name: instrument, key, unit, filters } = JSON.parse(document.getElementById('historyData').textContent);
const message = document.querySelector('.chart-message');
const details = document.getElementById('detail');
const selector = document.querySelector('select[name="topic"]');
selector.addEventListener('change', () => selector.form.requestSubmit());
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const binary = key === 'safe';
let chart;
let overview;
let timer;
let request;
let visible;
let fullSeries = true;

async function loadData(params, signal) {
    const query = new URLSearchParams({ topic: key, format: 'chart', ...params });
    const response = await fetch('historical.php?' + query, { signal });
    if (!response.ok) throw new Error('History unavailable');
    return response.json();
}

function showError(text) {
    message.hidden = false;
    message.textContent = text;
}

function updateNote(sampled) {
    details.textContent = sampled
        ? 'Overview shows sampled readings, including highs and lows. Zoom in for more detail. CSV includes all requested readings.'
        : 'Times are in UTC. CSV includes all readings in the requested period.';
}

// The navigator keeps the full archive. Only the main series changes as you zoom.
function zoom(event) {
    if (!overview.sampled || !event.trigger) return;
    clearTimeout(timer);
    request?.abort();
    const { min, max } = event;
    const first = overview.data[0][0];
    const last = overview.data.at(-1)[0];
    if (max - min >= (last - first) / 2) {
        updateNote(true);
        if (!fullSeries) {
            fullSeries = true;
            visible = overview.data;
            chart.series[0].setData(visible.slice(), true, false, false);
        }
        return;
    }
    details.textContent = 'Loading detail…';
    timer = setTimeout(async () => {
        request = new AbortController();
        const { signal } = request;
        try {
            const result = await loadData({
                start: new Date(Math.max(min, first)).toISOString(),
                end: new Date(Math.min(max, last)).toISOString()
            }, signal);
            if (signal.aborted) return;
            fullSeries = false;
            visible = result.data;
            chart.series[0].setData(visible.slice(), true, false, false);
            updateNote(result.sampled);
            if (!visible.length) details.textContent = 'No readings in this range. Choose another period on the timeline.';
        } catch {
            if (!signal.aborted) details.textContent = 'Could not load detailed readings. Try another range.';
        }
    }, 250);
}

function drawChart(initialRange = 4) {
    const theme = ui.chartTheme();
    const accent = ui.colour('accent');
    const muted = ui.colour('muted');
    const ink = ui.colour('ink');
    const selected = chart?.rangeSelector.selected;
    const extremes = chart?.xAxis[0].getExtremes();
    chart?.destroy();
    chart = Highcharts.stockChart('histChart', Highcharts.merge(theme, {
        chart: { spacing: [8, 6, 4, 6], panning: { enabled: false } },
        accessibility: { description: instrument + ' readings in UTC' },
        rangeSelector: {
            selected: selected ?? (extremes ? undefined : initialRange),
            buttons: [
                { type: 'day', count: 1, text: '1d' },
                { type: 'day', count: 3, text: '3d' },
                { type: 'week', count: 1, text: '1w' },
                { type: 'month', count: 1, text: '1m' },
                { type: 'all', text: 'All' }
            ],
            inputBoxBorderColor: ui.colour('line'),
            inputStyle: { color: ink },
            labelStyle: { color: muted },
            buttonSpacing: 5,
            buttonTheme: {
                fill: ui.colour('hover'), stroke: 'transparent', width: 34, height: 23, r: 6,
                style: { color: ink, fontWeight: '550' },
                states: {
                    hover: { fill: ui.colour('line'), style: { color: ink } },
                    select: { fill: accent, style: { color: ui.colour('bg') } }
                }
            }
        },
        navigator: {
            adaptToUpdatedData: false,
            series: { data: overview.data.slice(), color: accent, lineWidth: 1 },
            xAxis: { labels: { enabled: false } },
            maskFill: Highcharts.color(accent).setOpacity(0.15).get(),
            outlineColor: ui.colour('line')
        },
        scrollbar: { enabled: false },
        xAxis: {
            type: 'datetime', ordinal: false, minRange: 60000,
            min: extremes?.min, max: extremes?.max, events: { afterSetExtremes: zoom }
        },
        yAxis: {
            opposite: false, showLastLabel: true,
            ...(binary ? {
                tickPositions: [0, 1], min: -0.08, max: 1.08, startOnTick: false, endOnTick: false
            } : {}),
            labels: {
                align: 'right', x: -8, y: 4, reserveSpace: true,
                ...(binary ? { formatter() { return this.value ? 'Safe' : 'Unsafe'; } }
                    : { format: '{value}' + (unit ? ' ' + unit : '') })
            }
        },
        tooltip: { xDateFormat: '%e %b %Y · %H:%M:%S UTC' },
        series: [{
            name: instrument, data: visible.slice(), color: accent,
            ...(binary ? { type: 'area', fillOpacity: 0.12, threshold: 0 } : {}),
            dataGrouping: { enabled: false }, step: binary ? 'left' : undefined,
            lineWidth: 1.65, marker: { enabled: visible.length === 1 },
            tooltip: {
                valueSuffix: unit ? ' ' + unit : '',
                pointFormatter: binary ? function () { return this.y ? 'Safe' : 'Unsafe'; } : undefined
            }
        }]
    }));
    message.hidden = true;
}

async function init() {
    const charts = ui.loadCharts(true).catch(() => null);
    try {
        overview = await loadData(filters);
    } catch {
        showError('Instrument history is temporarily unavailable. Reload to try again.');
        return;
    }
    if (!overview.count) {
        showError('No recorded readings for this period.');
        document.getElementById('downloadCsv').hidden = true;
        details.textContent = 'Try another instrument or date range.';
        return;
    }
    visible = overview.data;
    document.getElementById('first').textContent = dateFormat.format(visible[0][0]);
    document.getElementById('last').textContent = dateFormat.format(visible.at(-1)[0]);
    document.getElementById('count').textContent = overview.count.toLocaleString('en-GB');
    if (!await charts) {
        showError('Chart unavailable. You can still download the readings as CSV.');
        return;
    }
    updateNote(overview.sampled);
    // The full timeline stays in the navigator. Open dense, unfiltered
    // archives at a scale where day/night changes are distinguishable.
    const span = visible.at(-1)[0] - visible[0][0];
    const recent = !Object.keys(filters).length && overview.sampled && span > 30 * 86400000;
    drawChart(recent ? 2 : 4);
    if (recent) zoom({ ...chart.xAxis[0].getExtremes(), trigger: 'initial' });
    document.addEventListener('themechange', () => drawChart());
}
init();
