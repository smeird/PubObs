<?php
require_once __DIR__ . '/layout.php';
require_once __DIR__ . '/observing-hours.php';
date_default_timezone_set('UTC');
$config = json_decode(file_get_contents(__DIR__ . '/mqtt_config.json'), true);
$host = $config['host'] ?? 'localhost';
$topics = $config['topics'] ?? [];

$dbHost = getenv('DB_HOST');
$dbName = getenv('DB_NAME');
$dbUser = getenv('DB_USER');
$dbPass = getenv('DB_PASS');

$safeData = [];
$last7SafeHours = null;
try {
    $pdo = new PDO("pgsql:host=$dbHost;dbname=$dbName", $dbUser, $dbPass, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);

    $start = new DateTimeImmutable('today -29 days');
    $hours = observingHours($pdo, $start->format('Y-m-d'), date('Y-m-d', strtotime('tomorrow')));
    $week = [];
    for ($i = 0; $i < 30; $i++) {
        $day = $start->modify("+$i days")->format('Y-m-d');
        $value = $hours[$day] ?? null;
        $safeData[] = ['day' => $day, 'hours' => $value === null ? null : round($value, 2)];
        if ($i >= 23 && $value !== null) $week[] = $value;
    }
    if ($week) $last7SafeHours = array_sum($week);
    if (!$hours) $safeData = [];
} catch (Exception $e) {
    $safeData = [];
    $last7SafeHours = null;
}
$names = sensor_names();
$ordered = array_intersect_key($names, $topics);
foreach (array_diff_key($topics, $names) as $name => $cfg) {
    $ordered[$name] = ucfirst($name);
}
layout_start('Wheathampstead AstroPhotography Conditions', 'dashboard');
?>
<section class="panorama" aria-label="Observing conditions">
    <div id="observingStatus" data-state="assessing" role="status">
        <p class="eyebrow"><i class="beacon"></i>Observing status</p>
        <h1 id="observingStatusLabel">Assessing sky</h1>
        <p id="observingStatusDetail">Waiting for the safety sensor</p>
        <details id="extraWarnings" hidden><summary></summary><p></p></details>
    </div>
    <div class="highlights">
        <div class="highlight">
            <?= icon('night', 24) ?>
            <span>Astronomical darkness</span>
            <strong id="tonightWindow">Calculating…</strong>
        </div>
        <div class="highlight">
            <svg class="phase" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="1.4" fill="#263657"/>
                <path id="moonPhase" fill="currentColor"/>
            </svg>
            <span>Moon illumination</span>
            <strong id="moonLight">—</strong>
        </div>
        <a href="clear.php" class="highlight">
            <?= icon('chart', 24) ?>
            <span>Safe hours · 7 days</span>
            <strong><?= $last7SafeHours !== null ? number_format($last7SafeHours, 2) . ' h' : 'Unavailable' ?><?= icon('arrow', 16) ?></strong>
        </a>
    </div>
</section>
<div class="dashboard-grid">
    <section class="instruments" aria-labelledby="instrumentTitle">
        <div class="section-head">
            <h2 id="instrumentTitle">Live instruments</h2>
            <span class="caption"><?= icon('trend', 16) ?>3-hour trends</span>
        </div>
        <div id="cards">
            <?php foreach ($ordered as $name => $label):
                $cfg = $topics[$name];
                $id = preg_replace('/[^a-zA-Z0-9_-]/', '_', $name);
                $unit = $cfg['unit'] ?? '';
                $target = match ($name) {
                    'safe' => 'Safety sensor',
                    'rain' => 'Dry above ' . $cfg['green'],
                    'dewpoint' => 'Dew margin',
                    default => isset($cfg['green']) ? 'Target ' . ($cfg['condition'] === 'above' ? '>' : '<') . ' ' . $cfg['green'] . ' ' . $unit : '3-hour trend',
                };
            ?>
            <a class="panel sensor" id="card-<?= $id ?>" href="historical.php?topic=<?= rawurlencode($name) ?>"
               title="View <?= htmlspecialchars(strtolower($label)) ?> history">
                <div class="sensor-title">
                    <?= icon($name, 20) ?><h3><?= htmlspecialchars($label) ?></h3><?= icon('arrow', 16) ?>
                </div>
                <div class="reading">
                    <strong><span id="value-<?= $id ?>">—</span><small><?= htmlspecialchars($unit) ?></small></strong>
                    <span id="status-<?= $id ?>" class="sensor-status">Waiting</span>
                </div>
                <div class="sparkline" aria-hidden="true">
                    <svg viewBox="0 0 240 44" preserveAspectRatio="none" focusable="false">
                        <defs>
                            <linearGradient id="shade-<?= $id ?>" x2="0" y2="1">
                                <stop stop-color="currentColor" stop-opacity=".28"/>
                                <stop offset="1" stop-color="currentColor" stop-opacity=".01"/>
                            </linearGradient>
                        </defs>
                        <path class="area" fill="url(#shade-<?= $id ?>)"/>
                        <path class="line" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
                    </svg>
                </div>
                <span id="trend-<?= $id ?>" class="sr-only">Three-hour trend loading.</span>
                <div class="sensor-meta">
                    <span id="target-<?= $id ?>"><?= htmlspecialchars($target) ?></span>
                    <span class="age"></span>
                </div>
            </a>
            <?php endforeach; ?>
        </div>
    </section>
    <aside aria-label="Camera and observing history">
        <section id="skyImageContainer" class="media-panel" aria-labelledby="cameraTitle">
            <div class="section-head">
                <h2 id="cameraTitle">All-sky camera</h2>
                <span class="caption" id="cameraFreshness"></span>
                <?php expand_button('skyImageContainer', 'sky image'); ?>
            </div>
            <div class="panel camera-well">
                <div id="skyImagePlaceholder">
                    <div class="reticle"><?= icon('camera', 32) ?></div>
                    <strong>Waiting for the first frame</strong>
                    <span>The camera sends a new image every minute.</span>
                </div>
                <img id="skyImage" alt="Latest all-sky view from the observatory roof" hidden>
            </div>
        </section>
        <section id="chartHub" class="media-panel" aria-labelledby="chartTitle">
            <div class="section-head">
                <h2 id="chartTitle">Observing hours</h2>
                <div class="segments" role="group" aria-label="Chart selection">
                    <button type="button" aria-pressed="true" data-chart-tab="safe">30 days</button>
                    <button type="button" aria-pressed="false" data-chart-tab="live">Live</button>
                </div>
                <?php expand_button('chartHub', 'charts'); ?>
            </div>
            <div class="panel chart-well">
                <div id="safeChart" class="chart"></div>
                <div id="envChart" class="chart" hidden></div>
                <p class="chart-message" role="status">Loading chart…</p>
            </div>
        </section>
    </aside>
</div>
<script type="application/json" id="dashboardData"><?= json_encode(compact('host', 'topics', 'safeData'), JSON_HEX_TAG) ?></script>
<script defer src="<?= asset('vendor/suncalc-1.9.0.js') ?>"></script>
<script defer src="<?= asset('dashboard.js') ?>"></script>
<?php layout_end(); ?>
