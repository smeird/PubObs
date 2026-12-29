'use strict';

// Only the x coordinates share a reference calendar with room for 29 February.
// The summary, download and links use actual observing dates.
function compareYears(rows) {
    const groups = NightlyTrends.byYear(rows);
    const calendar = document.getElementById('month');
    const buttons = document.querySelectorAll('[data-metric]');
    const legend = document.querySelector('.year-legend');
    const medians = document.getElementById('yearMedians');
    const focus = document.getElementById('peakFocus');
    const colours = ['accent', 'yellow', 'violet', 'good', 'bad', 'blue', 'teal'];
    const dayLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const url = new URL(location.href);
    let metric = url.searchParams.get('metric') === 'peak' || !rows.some(n => n.trend !== null) ? 'peak' : 'trend';

    for (const [i, group] of groups.entries()) {
        group.colour = colours[(groups.length - 1 - i) % colours.length];
        const button = document.createElement('button');
        button.type = 'button';
        button.style.setProperty('--year', 'var(--' + group.colour + ')');
        button.textContent = group.year;
        button.setAttribute('aria-pressed', 'true');
        // Trace a single year through the crossings without having to hide the others.
        function highlight(active) {
            const year = button.getAttribute('aria-pressed') === 'true' && active ? String(group.year) : null;
            chart?.series.forEach(series => series.setState(!year ? '' : series.name === year ? 'hover' : 'inactive'));
        }
        button.addEventListener('mouseenter', () => highlight(true));
        button.addEventListener('mouseleave', () => highlight(false));
        button.addEventListener('focus', () => highlight(true));
        button.addEventListener('blur', () => highlight(false));
        button.addEventListener('click', () => {
            if (button.getAttribute('aria-disabled') === 'true') return;
            button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
            draw();
        });
        group.button = button;
        legend.append(button);
    }

    function renderSummary(shown) {
        medians.replaceChildren();
        const selected = [];
        for (const group of shown) {
            const nights = group.points.map(([, night]) => night);
            selected.push(...nights);
            const stats = NightlyTrends.summary(nights);
            const item = document.createElement('div');
            const label = document.createElement('dt');
            const value = document.createElement('dd');
            const count = document.createElement('small');
            item.style.setProperty('--year', 'var(--' + group.colour + ')');
            label.textContent = group.year;
            value.textContent = peakLabel(stats.typical);
            count.textContent = stats.count + (stats.count === 1 ? ' night' : ' nights');
            value.append(count);
            item.append(label, value);
            medians.append(item);
        }
        const stats = NightlyTrends.summary(selected);
        document.getElementById('yearCount').textContent = shown.length;
        document.getElementById('nightCount').textContent = stats.count.toLocaleString('en-GB');
        document.getElementById('highest').textContent = peakLabel(stats.highest);
        exportNights(selected, stats.count);
        return {
            count: stats.count,
            low: selected.filter(n => Number.isFinite(n.peak) && n.peak < 16).length
        };
    }

    function draw() {
        const full = calendar.value === 'all';
        const month = Number(calendar.value);
        const min = Date.UTC(2000, full ? 0 : month, 1);
        const max = Date.UTC(2000, full ? 12 : month + 1, 0);
        const shown = groups.filter(group => group.button.getAttribute('aria-pressed') === 'true');
        for (const group of groups) {
            group.button.setAttribute('aria-disabled', String(shown.length === 1 && shown[0] === group));
            group.points = [...group.nights].filter(([x]) => x >= min && x <= max);
        }
        const { count, low } = renderSummary(shown);
        const trend = metric === 'trend';
        focus.hidden = trend || !low || low === count;
        const focused = !focus.hidden && focus.getAttribute('aria-pressed') === 'true';
        focus.textContent = focused ? 'Show full scale' : 'Zoom to 16 mag and above';
        document.getElementById('lowCount').textContent = focus.hidden ? '' :
            low + (low === 1 ? ' peak' : ' peaks') + ' below 16 mag' + (focused ? ' hidden' : '');
        for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.metric === metric));
        document.getElementById('nightLink').hidden = true;
        details.textContent = 'Higher readings mean darker skies. Select a year to hide or show it, or a point to inspect that night.';
        chart?.destroy();
        chart = null;
        if (!shown.some(group => group.points.some(([, n]) => Number.isFinite(n[metric])))) {
            showError(count ? 'Too few readings for a 30-night median. Choose Individual peaks.'
                : 'No recorded nights. Choose another month or year.');
            details.textContent = 'Only completed nights with valid sky quality readings are included.';
            return;
        }
        message.hidden = true;

        function tooltip() {
            const lines = ['<b>' + dayLabel.format(this.x) + '</b> · ' + (trend ? '30-night median / peak' : 'Nightly peak')];
            for (const group of shown) {
                const night = group.nights.get(this.x);
                const dot = '<span style="color:' + ui.colour(group.colour) + '">●</span>';
                const median = trend ? peakLabel(night?.trend) + ' / ' : '';
                lines.push(dot + ' <b>' + group.year + '</b> · ' + median + peakLabel(night?.peak));
            }
            return lines.join('<br/>');
        }

        chart = Highcharts.chart('histChart', Highcharts.merge(ui.chartTheme(), {
            chart: { spacing: [10, 6, 4, 4], zooming: { type: '' } },
            accessibility: {
                series: { pointDescriptionEnabledThreshold: false },
                description: 'Sky quality by calendar date. ' + (trend
                    ? 'Trailing 30-night median of nightly peaks.' : 'Individual peaks from sunset to sunrise.')
            },
            xAxis: {
                type: 'datetime', min, max, startOnTick: false, endOnTick: false,
                gridLineWidth: full ? 1 : 0,
                tickPositions: full ? Array.from({ length: 12 }, (_, m) => Date.UTC(2000, m, 1)) : undefined,
                tickInterval: full ? undefined : 2 * 86400000,
                labels: { format: full ? '{value:%b}' : '{value:%e %b}', step: 1 },
                crosshair: { color: ui.colour('muted'), dashStyle: 'Dot' },
                accessibility: { rangeDescription: full ? 'January to December' : calendar.selectedOptions[0].text }
            },
            yAxis: {
                min: focused ? 16 : undefined,
                labels: { format: '{value} ' + unit, x: -7 },
                startOnTick: false, endOnTick: false, minPadding: 0.06, maxPadding: 0.06
            },
            responsive: { rules: [{
                condition: { maxWidth: 560 },
                chartOptions: { xAxis: { labels: { rotation: -55, style: { fontSize: '10px' } } } }
            }] },
            tooltip: { shared: true, formatter: tooltip },
            series: shown.map(group => ({
                type: 'line', name: String(group.year), color: ui.colour(group.colour),
                data: group.points.map(([x, n]) => [x, n[metric]]),
                lineWidth: trend ? 2.3 : 0,
                marker: { enabled: true, radius: trend ? 1.15 : full ? 2.6 : 4, symbol: 'circle' },
                states: { hover: { lineWidthPlus: trend ? 1 : 0 }, inactive: { opacity: 0.2 } },
                cursor: 'pointer',
                point: { events: { click() { selectNight(group.nights.get(this.x), this.x); } } },
                accessibility: {
                    point: { descriptionFormatter(point) {
                        const night = group.nights.get(point.x);
                        const prefix = trend ? '30-night median ' + peakLabel(night.trend) + ', ' : '';
                        return dateFormat.format(night.date) + ', ' + prefix + 'peak ' + peakLabel(night.peak);
                    } }
                }
            }))
        }));
    }

    document.querySelector('.year-tools').hidden = false;
    document.querySelector('.year-summary').hidden = false;
    for (const button of buttons) {
        button.addEventListener('click', () => {
            metric = button.dataset.metric;
            if (metric === 'peak') url.searchParams.set('metric', 'peak');
            else url.searchParams.delete('metric');
            history.replaceState(history.state, '', url);
            draw();
        });
    }
    calendar.addEventListener('change', draw);
    focus.addEventListener('click', () => {
        focus.setAttribute('aria-pressed', String(focus.getAttribute('aria-pressed') !== 'true'));
        draw();
    });
    document.addEventListener('themechange', draw);
    draw();
}
