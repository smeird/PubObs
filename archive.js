'use strict';

const { year, names, hours, peak } = JSON.parse(document.getElementById('yearData').textContent);
const message = document.querySelector('.chart-message');
const selector = document.querySelector('select[name="year"]');
selector.addEventListener('change', () => selector.form.requestSubmit());
let chart;

function drawChart() {
    const theme = ui.chartTheme();
    const ink = ui.colour('ink');
    const accent = ui.colour('accent');
    const compact = { enabled: false };
    chart?.destroy();
    chart = Highcharts.chart('monthChart', Highcharts.merge(theme, {
        chart: { type: 'column', spacing: [24, 4, 6, 4] },
        xAxis: {
            categories: names,
            labels: { formatter() { return this.value.slice(0, 3); } }
        },
        yAxis: { min: 0, labels: { format: '{value} h' } },
        accessibility: { description: 'Monthly hours marked safe by the observing sensor in ' + year },
        tooltip: { valueSuffix: ' h' },
        responsive: {
            rules: [{ condition: { maxWidth: 610 }, chartOptions: {
                plotOptions: { column: { dataLabels: compact, groupPadding: 0.08 } },
                xAxis: { labels: { rotation: 0, step: 1, formatter() { return this.value.slice(0, 1); } } }
            } }]
        },
        plotOptions: { column: {
            maxPointWidth: 64, groupPadding: 0.14, borderRadius: 6,
            dataLabels: {
                enabled: true, format: '{y:.1f}', y: -4,
                style: { color: ink, textOutline: 'none', fontWeight: '500', fontSize: '12px' }
            }
        } },
        series: [{
            name: 'Safe hours in ' + year,
            data: hours.map((y, i) => ({ y, color: i + 1 === peak ? ui.colour('violet') : accent }))
        }]
    }));
    message.hidden = true;
}
if (hours.some(value => value !== null)) {
    ui.loadCharts().then(() => {
        drawChart();
        document.addEventListener('themechange', drawChart);
    }).catch(() => {
        message.textContent = 'Chart unavailable. Reload to try again.';
    });
}
