<?php
require_once __DIR__ . '/layout.php';
require_once __DIR__ . '/observing-hours.php';
date_default_timezone_set('UTC');
$year = filter_input(INPUT_GET, 'year', FILTER_VALIDATE_INT, ['options' => ['min_range' => 1000, 'max_range' => 9999]]) ?: (int)date('Y');
$years = [];
$months = array_fill(1, 12, null);
$unavailable = false;
try {
    $db = new PDO('pgsql:host=' . getenv('DB_HOST') . ';dbname=' . getenv('DB_NAME'), getenv('DB_USER'), getenv('DB_PASS'));
    $years = $db->query('SELECT DISTINCT EXTRACT(YEAR FROM datetime)::integer AS y FROM obs_weather ORDER BY y DESC')->fetchAll(PDO::FETCH_COLUMN);
    if ($years && !in_array($year, $years)) {
        $year = (int)$years[0];
    }
    $months = array_replace($months, observingHours($db, "$year-01-01", ($year + 1) . '-01-01', true));
} catch (PDOException $e) {
    $unavailable = true;
    $months = array_fill(1, 12, null);
}
$recorded = array_filter($months, fn($value) => $value !== null);
$peak = $recorded && max($recorded) > 0 ? array_search(max($recorded), $months, true) : null;
$monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
$yearRange = http_build_query(['topic' => 'safe', 'start' => "$year-01-01", 'end' => "$year-12-31"]);
layout_start('Sky archive | Wheathampstead Observatory', 'archive');
?>
<section class="panorama">
    <div>
        <p class="eyebrow">Observing history</p>
        <h1>Sky archive</h1>
        <p>Safe observing time in <?= $year ?></p>
    </div>
    <div class="highlights">
        <div class="highlight">
            <?= icon('clock', 24) ?>
            <span>Total safe hours</span>
            <strong><?= $recorded ? number_format(array_sum($recorded), 1) . ' h' : '—' ?></strong>
        </div>
        <div class="highlight">
            <?= icon('chart', 24) ?>
            <span>Monthly average</span>
            <strong><?= $recorded ? number_format(array_sum($recorded) / count($recorded), 1) . ' h' : '—' ?></strong>
        </div>
        <div class="highlight">
            <?= icon('sqm', 24) ?>
            <span>Best month</span>
            <strong><?= $peak ? $monthNames[$peak - 1] : '—' ?></strong>
        </div>
    </div>
</section>
<section class="panel report" aria-labelledby="chartTitle">
    <div class="report-head">
        <h2 class="panel-title" id="chartTitle">Safe hours by month</h2>
        <form method="get" class="actions">
            <label class="select">
                <?= icon('archive', 17) ?><span class="sr-only">Observation year</span>
                <select name="year">
                    <?php foreach ($years ?: [$year] as $y): ?>
                        <option <?= $year == $y ? 'selected' : '' ?>><?= (int)$y ?></option>
                    <?php endforeach; ?>
                </select>
                <?= icon('down', 16) ?>
            </label>
            <noscript><button class="button">Update</button></noscript>
            <a class="button" href="historical.php?<?= htmlspecialchars($yearRange) ?>">Safety history <?= icon('arrow', 17) ?></a>
        </form>
    </div>
    <div class="report-plot">
        <div id="monthChart" class="chart"></div>
        <p role="status" class="chart-message"><?= $unavailable ? 'The archive is temporarily unavailable.' : ($recorded ? 'Loading chart…' : 'No records for this year.') ?></p>
    </div>
    <p class="report-note">Hours are based on the safety sensor. Monthly averages include only months with readings.</p>
</section>
<script type="application/json" id="yearData"><?= json_encode([
    'year' => $year, 'names' => $monthNames, 'peak' => $peak,
    'hours' => array_values(array_map(fn($hours) => $hours === null ? null : round($hours, 2), $months))
]) ?></script>
<script defer src="<?= asset('archive.js') ?>"></script>
<?php layout_end(); ?>
