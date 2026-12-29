<?php
require_once __DIR__ . '/history-data.php';
require_once __DIR__ . '/layout.php';

$names = sensor_names();
$name = $names[$key] ?? ucfirst($key);
$names[$key] = $name;
$filters = array_filter(['start' => $startParam, 'end' => $endParam], fn($value) => $value !== null && $value !== '');
$csv = 'historical.php?' . http_build_query(['topic' => $key, 'format' => 'csv'] + $filters);
$canPlotPeaks = !in_array($key, ['safe', 'switch'], true);
$view = historyParam('view') ?? ($key === 'sqm' && !$filters ? 'nightly' : 'readings');
$views = ['nightly' => ['night', 'Nightly peaks']];
if ($key === 'sqm') $views['years'] = ['archive', 'Compare years'];
$views['readings'] = ['trend', 'Readings'];
if (!$canPlotPeaks || !isset($views[$view])) $view = 'readings';
$years = $view === 'years';
$nightly = $years || $view === 'nightly';
$subtitle = match ($view) {
    'years' => 'Nightly peaks by year',
    'nightly' => 'Nightly peaks · Sunset to sunrise',
    default => $unit ? "Readings in $unit · UTC" : 'Sensor readings · UTC'
};
$stats = $nightly
    ? [['night', 'Nights recorded', 'nightCount'], ['trend', 'Median peak', 'typical'], ['chart', 'Highest peak', 'highest']]
    : [['clock', 'First reading', 'first'], ['chart', 'Readings', 'count'], ['archive', 'Last reading', 'last']];
if ($years) $stats[1] = ['archive', 'Years selected', 'yearCount'];
layout_start($name . ' history | Wheathampstead Observatory', 'history');
?>
<section class="panorama">
    <div>
        <p class="eyebrow">Instrument history</p>
        <h1><?= htmlspecialchars($name) ?></h1>
        <p><?= htmlspecialchars($subtitle) ?></p>
    </div>
    <div class="highlights" id="stats" role="group" aria-label="<?= $nightly ? 'Selected date range' : 'Available readings' ?>">
        <?php foreach ($stats as [$symbol, $label, $id]): ?>
            <div class="highlight"><?= icon($symbol, 24) ?><span><?= $label ?></span><strong id="<?= $id ?>">—</strong></div>
        <?php endforeach; ?>
    </div>
</section>
<section class="panel report" aria-labelledby="chartTitle">
    <div class="report-head">
        <h2 class="<?= $canPlotPeaks ? 'sr-only' : 'panel-title' ?>" id="chartTitle"><?= $canPlotPeaks ? $views[$view][1] : 'Instrument history' ?></h2>
        <?php if ($canPlotPeaks): ?>
            <div class="history-views<?= $key === 'sqm' ? ' sky-views' : '' ?>" role="group" aria-label="History view">
                <?php foreach ($views as $mode => [$symbol, $label]):
                    // A single-night drill-down should still link to the full comparison.
                    $url = 'historical.php?' . http_build_query(['topic' => $key, 'view' => $mode] + ($mode === 'years' ? [] : $filters));
                ?>
                    <a href="<?= htmlspecialchars($url) ?>" <?= $mode === $view ? 'aria-current="page"' : '' ?>>
                        <?= icon($symbol, 17) ?><?= $label ?>
                    </a>
                <?php endforeach; ?>
            </div>
        <?php endif; ?>
        <form class="actions" method="get">
            <?php foreach ($filters as $keyName => $value): ?>
                <input type="hidden" name="<?= $keyName ?>" value="<?= htmlspecialchars($value) ?>">
            <?php endforeach; ?>
            <?php if ($nightly): ?><input type="hidden" name="view" value="nightly"><?php endif; ?>
            <label class="select">
                <?= icon($key, 18) ?><span class="sr-only">Instrument</span>
                <select name="topic">
                    <?php foreach ($names as $id => $label): ?>
                        <option value="<?= htmlspecialchars($id) ?>" <?= $id === $key ? 'selected' : '' ?>><?= htmlspecialchars($label) ?></option>
                    <?php endforeach; ?>
                </select>
                <?= icon('down', 16) ?>
            </label>
            <noscript><button class="button">Update</button></noscript>
            <a id="downloadCsv" class="button" <?= $nightly ? 'hidden' : 'href="' . htmlspecialchars($csv) . '"' ?> download>
                <?= icon('download', 17) ?><span><?= $nightly ? 'Peaks CSV' : 'Download CSV' ?></span>
            </a>
        </form>
    </div>
    <?php if ($years): ?>
        <div class="night-tools year-tools" hidden>
            <div class="year-legend" role="group" aria-label="Years shown"></div>
            <div class="year-options">
                <div class="segments" role="group" aria-label="Values to compare">
                    <button type="button" data-metric="trend" aria-pressed="true">30-night median</button>
                    <button type="button" data-metric="peak" aria-pressed="false">Individual peaks</button>
                </div>
                <label class="select">
                    <span class="sr-only">Month to compare</span>
                    <select id="month">
                        <option value="all">Full year</option>
                        <?php for ($month = 0; $month < 12; $month++): ?>
                            <option value="<?= $month ?>"><?= gmdate('F', gmmktime(0, 0, 0, $month + 1, 1, 2000)) ?></option>
                        <?php endfor; ?>
                    </select>
                    <?= icon('down', 16) ?>
                </label>
            </div>
            <div class="peak-scale">
                <button id="peakFocus" class="text-link" type="button" aria-pressed="false" hidden></button>
                <span id="lowCount" role="status"></span>
            </div>
        </div>
    <?php elseif ($nightly): ?>
        <div class="night-tools">
            <div class="trend-legend" role="group" aria-label="Visible chart series">
                <button type="button" data-series="peak" aria-pressed="true"><i></i>Nightly peak</button>
                <button type="button" data-series="trend" aria-pressed="true"><i></i>30-night median</button>
                <button type="button" data-series="previous" aria-pressed="false" hidden><i></i>Prior-year median</button>
            </div>
            <p id="change" aria-live="polite"></p>
        </div>
    <?php endif; ?>
    <div class="report-plot">
        <div id="histChart" class="chart"></div>
        <p class="chart-message" role="status"><?= $nightly ? 'Finding nightly peaks…' : 'Loading instrument history…' ?></p>
    </div>
    <?php if ($years): ?>
        <div class="year-summary" hidden>
            <h3>Median peak</h3>
            <dl id="yearMedians"></dl>
        </div>
    <?php endif; ?>
    <div class="report-note">
        <span id="detail" role="status"><?= $nightly ? 'Each night is dated by its evening in Wheathampstead.' : 'CSV includes all readings in the requested period.' ?></span>
        <?php if ($nightly): ?>
            <a id="nightLink" class="text-link" hidden>View readings <?= icon('arrow', 16) ?></a>
        <?php endif; ?>
        <?php if ($filters): ?>
            <a class="text-link" href="historical.php?topic=<?= rawurlencode($key) ?>&amp;view=<?= $view ?>">Show all dates <?= icon('right', 16) ?></a>
        <?php endif; ?>
    </div>
    <?php if ($nightly): ?>
        <details class="trend-help">
            <summary>How are these trends calculated?</summary>
            <p><?= $key === 'sqm' ? 'Higher sky quality readings mean darker skies. ' : '' ?>Each peak is the highest recorded value between local sunset and the following sunrise. Nights are dated by the evening. The chart skips ongoing nights and nights cut short by your date filters.<?= $key === 'sqm' ? ' Sky quality readings of zero are excluded.' : '' ?> A gap means there were no usable readings. Partial coverage can miss a higher peak.</p>
            <?php if ($years): ?>
            <p>Each colour represents one year. Dates line up by month and day, including 29 February in leap years. The 30-night median uses the 30 nights ending on each date, even across New Year. It needs a peak that night and at least 15 recorded nights in the window. Choose Individual peaks to see each measurement.</p>
            <p>The median below the chart uses all recorded peaks for that year in the selected period. The counts show how much data each year has. The CSV includes the selected years and months with their original dates.</p>
            <?php else: ?>
            <p>The line shows the median of the nightly peaks over the 30 nights ending on each date. It needs at least 15 nights with readings. The prior-year line uses the same calendar dates one year earlier, where available.</p>
            <p>The figures above the chart and the peaks CSV follow the visible dates. The year-on-year change compares the median peak for these dates with the same dates one year earlier. Both periods need at least 15 nights with readings. Switch to Readings for the original measurements and full CSV.</p>
            <?php endif; ?>
        </details>
    <?php endif; ?>
</section>
<script type="application/json" id="historyData"><?= json_encode(compact('name', 'key', 'unit', 'filters', 'nightly', 'years'), JSON_HEX_TAG) ?></script>
<?php if ($nightly): ?><script defer src="<?= asset('nightly-trends.js') ?>"></script><?php endif; ?>
<?php if ($years): ?><script defer src="<?= asset('compare-years.js') ?>"></script><?php endif; ?>
<script defer src="<?= asset('history.js') ?>"></script>
<?php layout_end(); ?>
