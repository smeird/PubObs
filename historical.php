<?php
require_once __DIR__ . '/history-data.php';
require_once __DIR__ . '/layout.php';

$names = sensor_names();
$name = $names[$key] ?? ucfirst($key);
$names[$key] = $name;
$filters = array_filter(['start' => $startParam, 'end' => $endParam], fn($value) => $value !== null && $value !== '');
$csv = 'historical.php?' . http_build_query(['topic' => $key, 'format' => 'csv'] + $filters);
layout_start($name . ' history | Wheathampstead Observatory', 'history');
?>
<section class="panorama">
    <div>
        <p class="eyebrow">Instrument history</p>
        <h1><?= htmlspecialchars($name) ?></h1>
        <p><?= $unit ? 'Readings in ' . htmlspecialchars($unit) : ($key === 'safe' ? 'Safety sensor readings' : 'Sensor readings') ?> · UTC</p>
    </div>
    <div class="highlights" id="stats">
        <div class="highlight"><?= icon('clock', 24) ?><span>First reading</span><strong id="first">—</strong></div>
        <div class="highlight"><?= icon('chart', 24) ?><span>Readings</span><strong id="count">—</strong></div>
        <div class="highlight"><?= icon('archive', 24) ?><span>Last reading</span><strong id="last">—</strong></div>
    </div>
</section>
<section class="panel report" aria-labelledby="chartTitle">
    <div class="report-head">
        <h2 class="panel-title" id="chartTitle">Instrument history</h2>
        <form class="actions" method="get">
            <?php foreach ($filters as $keyName => $value): ?>
                <input type="hidden" name="<?= $keyName ?>" value="<?= htmlspecialchars($value) ?>">
            <?php endforeach; ?>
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
            <a id="downloadCsv" class="button" href="<?= htmlspecialchars($csv) ?>" download>
                <?= icon('download', 17) ?><span>Download CSV</span>
            </a>
        </form>
    </div>
    <div class="report-plot">
        <div id="histChart" class="chart"></div>
        <p class="chart-message" role="status">Loading instrument history…</p>
    </div>
    <div class="report-note">
        <span id="detail" role="status">CSV includes all readings in the requested period.</span>
        <?php if ($filters): ?>
            <a class="text-link" href="historical.php?topic=<?= rawurlencode($key) ?>">Show all dates <?= icon('right', 16) ?></a>
        <?php endif; ?>
    </div>
</section>
<script type="application/json" id="historyData"><?= json_encode(compact('name', 'key', 'unit', 'filters'), JSON_HEX_TAG) ?></script>
<script defer src="<?= asset('history.js') ?>"></script>
<?php layout_end(); ?>
