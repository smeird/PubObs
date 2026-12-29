'use strict';

const { name: instrument, key, unit, filters, nightly, years } = JSON.parse(document.getElementById('historyData').textContent);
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
    const query = new URLSearchParams({ topic: key, format: nightly ? 'nights' : 'chart', ...params });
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

const seriesButtons = document.querySelectorAll('[data-series]');
const download = document.getElementById('downloadCsv');
const peakTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' });
const peakNumber = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const peakLabel = value => Number.isFinite(value)
    ? peakNumber.format(value) + (unit ? ' ' + unit : '') : '—';
let nights;
let nightsByDate;
let peakDownload;
let selection;

function describeNight(night) {
    if (!Number.isFinite(night.peak)) return 'No readings';
    return peakLabel(night.peak) + ' at ' + peakTime.format(night.at) + ' UTC'
        + (night.at >= night.date + 86400000 ? ' next day' : '');
}

function selectNight(night, position = night?.date) {
    if (!Number.isFinite(night?.peak)) return;
    selection = night.date;
    chart.xAxis[0].removePlotLine('chosen-night');
    chart.xAxis[0].addPlotLine({
        id: 'chosen-night', color: ui.colour('muted'), width: 1, dashStyle: 'Dot', value: position
    });
    details.textContent = 'Night of ' + dateFormat.format(night.date) + ' · ' + describeNight(night);
    const link = document.getElementById('nightLink');
    link.href = NightlyTrends.readingsUrl(key, night);
    link.hidden = false;
}

function updateNights({ min, max }) {
    if (!Number.isFinite(min) || !Number.isFinite(max)) return;
    const { count, typical, highest } = NightlyTrends.summary(nights, min, max);
    document.getElementById('nightCount').textContent = count.toLocaleString('en-GB');
    document.getElementById('typical').textContent = peakLabel(typical);
    document.getElementById('highest').textContent = peakLabel(highest);

    const prior = NightlyTrends.priorPeriod(nights, min, max);
    const change = document.getElementById('change');
    if (prior?.count >= 15 && count >= 15) {
        const delta = Number((typical - prior.typical).toFixed(3));
        change.textContent = 'Median peak last year ' + peakLabel(prior.typical) + ' · ';
        const difference = document.createElement('strong');
        difference.textContent = (delta > 0 ? '+' : '') + peakLabel(delta) + ' change';
        change.append(difference);
    } else {
        change.textContent = key === 'sqm' ? 'Higher readings mean darker skies.' : '';
    }
    if (selection === undefined || selection < min || selection > max) {
        if (selection !== undefined) chart.xAxis[0].removePlotLine('chosen-night');
        selection = undefined;
        document.getElementById('nightLink').hidden = true;
        details.textContent = count
            ? 'Select a night to inspect its readings. Use the legend to show or hide each trend.'
            : 'No readings for these nights. Choose a wider range.';
    }
    exportNights(nights, count, min, max);
}

function exportNights(rows, count, min = -Infinity, max = Infinity) {
    if (peakDownload) URL.revokeObjectURL(peakDownload);
    const csv = NightlyTrends.csv(rows, min, max);
    peakDownload = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    download.href = peakDownload;
    download.download = key.replaceAll(' ', '_') + '_nightly_peaks.csv';
    download.hidden = !count;
}

function nightTooltip() {
    const n = nightsByDate.get(this.x);
    const lines = ['<b>Night of ' + dateFormat.format(n.date) + '</b>'];
    if (Number.isFinite(n.peak)) {
        lines.push('Peak · ' + describeNight(n));
        lines.push(n.count.toLocaleString('en-GB') + (n.count === 1 ? ' reading' : ' readings'));
    }
    if (n.trend !== null) lines.push('30-night median · ' + peakLabel(n.trend));
    if (chart.get('previous').visible && n.previous !== null) {
        lines.push('Prior year · ' + peakLabel(n.previous));
        if (n.trend !== null) {
            const difference = n.trend - n.previous;
            lines.push('Change · ' + (difference > 0 ? '+' : '') + peakLabel(difference));
        }
    }
    return lines.join('<br/>');
}

function nightSeries() {
    const enabled = id => document.querySelector('[data-series="' + id + '"]').getAttribute('aria-pressed') === 'true';
    return [
        {
            id: 'peak', name: 'Nightly peak', color: ui.colour('violet'), lineWidth: 0,
            marker: { enabled: true, symbol: 'circle', radius: 2.7, lineWidth: 0 },
            states: { hover: { lineWidthPlus: 0 } }, opacity: 0.74
        },
        { id: 'trend', name: '30-night median', color: ui.colour('accent'), lineWidth: 2.8 },
        { id: 'previous', name: 'Prior-year median', color: ui.colour('yellow'), lineWidth: 2.2, dashStyle: 'ShortDash' }
    ].map(series => ({
        type: 'line', dataGrouping: { enabled: false }, showInNavigator: false,
        cursor: 'pointer', point: { events: { click() { selectNight(nightsByDate.get(this.x)); } } },
        data: nights.map(n => [n.date, n[series.id]]), visible: enabled(series.id),
        marker: { enabled: false }, ...series
    }));
}

seriesButtons.forEach(button => button.addEventListener('click', () => {
    if (!chart) return;
    const series = chart.get(button.dataset.series);
    // Leave at least one current-year series for context.
    if (series.visible && series.options.id !== 'previous') {
        const other = series.options.id === 'peak' ? 'trend' : 'peak';
        if (!chart.get(other).visible) {
            if (!nights.some(n => n[other] !== null)) return;
            chart.get(other).setVisible(true, false);
            document.querySelector('[data-series="' + other + '"]').setAttribute('aria-pressed', 'true');
        }
    }
    button.setAttribute('aria-pressed', String(!series.visible));
    series.setVisible(!series.visible);
}));

function drawChart(initialRange = 4) {
    const theme = ui.chartTheme();
    const accent = ui.colour('accent');
    const muted = ui.colour('muted');
    const ink = ui.colour('ink');
    const selected = chart?.rangeSelector.selected;
    const extremes = chart?.xAxis[0].getExtremes();
    chart?.destroy();
    chart = Highcharts.stockChart('histChart', Highcharts.merge(theme, {
        chart: {
            spacing: [8, 6, 4, 6], panning: { enabled: false },
            events: nightly ? {
                click(event) {
                    const time = event.xAxis[0].value;
                    selectNight(nightsByDate.get(Math.round(time / 86400000) * 86400000));
                }
            } : {}
        },
        accessibility: { description: nightly
            ? instrument + ' nightly maximum from sunset to sunrise, plotted by evening date with a trailing 30-night median.'
            : instrument + ' readings in UTC' },
        rangeSelector: {
            selected: selected ?? (extremes ? undefined : initialRange),
            buttons: nightly ? [
                { type: 'month', count: 1, text: '1m' },
                { type: 'month', count: 3, text: '3m' },
                { type: 'month', count: 6, text: '6m' },
                { type: 'year', count: 1, text: '1y' },
                { type: 'all', text: 'All' }
            ] : [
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
            series: {
                data: nightly ? nights.map(n => [n.date, n.trend ?? n.peak]) : overview.data.slice(),
                color: accent, lineWidth: 1
            },
            xAxis: { labels: { enabled: false } },
            maskFill: Highcharts.color(accent).setOpacity(0.15).get(),
            outlineColor: ui.colour('line')
        },
        scrollbar: { enabled: false },
        xAxis: {
            type: 'datetime', ordinal: false, minRange: nightly ? 86400000 : 60000,
            min: extremes?.min, max: extremes?.max, events: { afterSetExtremes: nightly ? updateNights : zoom }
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
        tooltip: nightly
            ? { shared: true, split: false, formatter: nightTooltip }
            : { xDateFormat: '%e %b %Y · %H:%M:%S UTC' },
        series: nightly ? nightSeries() : [{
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
    if (nightly) {
        updateNights(chart.xAxis[0].getExtremes());
        if (selection !== undefined) selectNight(nightsByDate.get(selection));
    }
    message.hidden = true;
}

async function init() {
    const charts = ui.loadCharts(!years).catch(() => null);
    try {
        overview = await loadData(filters);
    } catch {
        showError('Instrument history is temporarily unavailable. Reload to try again.');
        return;
    }
    if (nightly) {
        nights = NightlyTrends.prepare(overview.data);
        if (!nights.some(n => n.peak !== null)) {
            showError('No completed nights with readings in this period.');
            details.textContent = 'Switch to Readings for partial nights or choose a longer period.';
            if (!years) document.querySelector('.trend-legend').hidden = true;
            return;
        }
        if (years) {
            if (!await charts) {
                exportNights(nights, true);
                showError('Chart unavailable. You can still download the nightly peaks.');
                return;
            }
            compareYears(nights);
            return;
        }
        nightsByDate = new Map(nights.map(n => [n.date, n]));
        for (const button of seriesButtons) {
            button.hidden = !nights.some(n => n[button.dataset.series] !== null);
            if (button.hidden) button.setAttribute('aria-pressed', 'false');
        }
        const first = nights[0].date;
        const last = nights.at(-1).date;
        if (!await charts) {
            document.querySelector('.trend-legend').hidden = true;
            updateNights({ min: first, max: last });
            showError('Chart unavailable. You can still download the nightly peaks.');
            return;
        }
        drawChart(!Object.keys(filters).length && last - first > 365 * 86400000 ? 3 : 4);
        document.addEventListener('themechange', () => drawChart());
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
