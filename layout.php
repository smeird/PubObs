<?php
// All pages share the same site identity and controls, including the wall display.
function asset(string $path): string
{
    return $path . '?v=' . filemtime(__DIR__ . '/' . $path);
}

function icon(string $name, int $size = 20): string
{
    static $paths = [
        'dashboard' => '<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
        'archive' => '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M7.5 3v4m9-4v4M3 10h18M8 14h.1m4 0h.1m4 0h.1M8 17.5h.1m4 0h.1"/>',
        'monitor' => '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M12 17v4m-4 0h8"/>',
        'sun' => '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
        'moon' => '<path d="M20.8 14.2A9.2 9.2 0 0 1 9.8 3.1a9.2 9.2 0 1 0 11 11.1Z"/>',
        'night' => '<path d="M20.8 14.2A9.2 9.2 0 0 1 9.8 3.1a9.2 9.2 0 1 0 11 11.1Z"/><path d="M16 2v6m-3-3h6m1.5 4v2.8M19 10.4h3"/>',
        'clock' => '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
        'trend' => '<path d="m2 16 6-6 4 4 9-9m-6 0h6v6"/>',
        'chart' => '<path d="M4 20V9m5 11V4m6 16v-7m5 7V7"/>',
        'camera' => '<path d="M3 8a2 2 0 0 1 2-2h2l1.7-2.5h6.6L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><circle cx="12" cy="12.5" r="4"/>',
        'expand' => '<path d="M8 4H4v4m12-4h4v4M4 16v4h4m8 0h4v-4"/>',
        'shrink' => '<path d="M4 8h4V4m12 4h-4V4M8 20v-4H4m16 0h-4v4"/>',
        'arrow' => '<path d="M5.5 18.5 18 6M7 6h11v11"/>',
        'right' => '<path d="M3 12h17m-6-6 6 6-6 6"/>',
        'down' => '<path d="m6 9 6 6 6-6"/>',
        'download' => '<path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
        'pin' => '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
        'temperature' => '<path d="M9 13.4V5a3 3 0 1 1 6 0v8.4a5 5 0 1 1-6 0ZM12 10v7m6-12h2m-2 4h1"/><circle cx="12" cy="17.5" r="1" fill="currentColor"/>',
        'humidity' => '<path d="M19.5 14.2a7.5 7.5 0 1 1-15 0C4.5 10 10 4.5 12 2c2 2.5 7.5 8 7.5 12.2Z"/><path d="M8.4 15a3.9 3.9 0 0 0 3 3"/>',
        'dewpoint' => '<path d="M16 15a6.5 6.5 0 0 1-13 0c0-3.4 4.3-8.2 6.5-11 1 1.3 2.2 2.8 3.2 4.2M6.4 15.4a3 3 0 0 0 2.3 2.3"/><path d="M18 2v10m-4.3-7.5 8.6 5m0-5-8.6 5"/>',
        'clouds' => '<path d="M7 19a5 5 0 0 1-1-9.9 6.8 6.8 0 0 1 13 1.6A4.3 4.3 0 0 1 18 19Z"/>',
        'rain' => '<path d="M5 15a4.7 4.7 0 0 1 1-9 6.9 6.9 0 0 1 12.9 1.6A4.3 4.3 0 0 1 19 16M9 14l-2 5m7-5-3 8m6-5-1 3"/>',
        'Wind Speed' => '<path d="M3 8h10a3 3 0 1 0-3-3M2 12h17a2.5 2.5 0 1 0-2.5-2.5M4 16h10a2.8 2.8 0 1 1-2.8 2.8"/>',
        'safe' => '<path d="M12 2c3 2 6 3 8 3v6c0 5-3 8-8 11-5-3-8-6-8-11V5c2 0 5-1 8-3Z"/><path d="m8.5 12 2.4 2.4 4.9-5"/>',
        'sqm' => '<path d="M10 4c1.2 6.7 1.5 7 8 8-6.5 1-6.8 1.3-8 8-1.2-6.7-1.5-7-8-8 6.5-1 6.8-1.3 8-8Zm8-2v5m-2.5-2.5h5M20 16v5m-2.5-2.5h5"/>',
    ];
    $path = $paths[$name === 'light' ? 'sun' : $name] ?? $paths['trend'];
    return '<svg width="' . $size . '" height="' . $size . '" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' . $path . '</svg>';
}

function sensor_names(): array
{
    return [
        'temperature' => 'Temperature', 'humidity' => 'Humidity', 'dewpoint' => 'Dew point',
        'clouds' => 'Cloud sensor', 'sqm' => 'Sky quality', 'light' => 'Light level',
        'Wind Speed' => 'Wind speed', 'rain' => 'Rain sensor', 'safe' => 'Observing safety'
    ];
}

function expand_button(string $target, string $label): void
{
    ?>
    <button type="button" class="icon-button expand" data-target="<?= $target ?>" aria-label="Full screen for <?= $label ?>" aria-pressed="false" title="Full screen">
        <?= icon('expand') . icon('shrink') ?>
    </button>
    <?php
}

function layout_start(string $title, string $page): void
{
    $live = $page === 'dashboard' || $page === 'wall';
    ?>
<!DOCTYPE html>
<html class="dark" lang="en-GB">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title><?= htmlspecialchars($title) ?></title>
    <meta name="description" content="Live observing conditions at Wheathampstead Observatory. Check sky quality, the all-sky camera, astronomical darkness and weather history.">
    <link rel="icon" href="/observatory-icon.svg?v=2" type="image/svg+xml">
    <link rel="shortcut icon" href="/observatory-icon.ico?v=2" type="image/x-icon">
    <link rel="apple-touch-icon" href="/observatory-icon-180.png?v=2" sizes="180x180">
    <link rel="preload" href="vendor/inter/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="<?= asset('tailwind.generated.css') ?>">
    <link rel="stylesheet" href="<?= asset('observatory.css') ?>">
    <script>
        try {
            if (localStorage.getItem('color-theme') === 'light') document.documentElement.classList.remove('dark');
        } catch {}
    </script>
    <script defer src="<?= asset('ui.js') ?>"></script>
    <?php if ($live): ?>
    <script defer src="<?= asset('telemetry.js') ?>"></script>
    <script defer src="<?= asset('dashboard-logic.js') ?>"></script>
    <?php endif; ?>
</head>
<body class="antialiased <?= $page ?>">
    <a href="#main-content" class="skip">Skip to content</a>
    <header class="site-header">
        <div class="frame bar">
            <a href="index.php" class="brand">
                <img src="logo.svg" alt="" width="48" height="48">
                <span>Wheathampstead<small>Observatory</small></span>
            </a>
            <nav aria-label="Main">
                <?php foreach ([
                    'dashboard' => ['index.php','dashboard','Dashboard'],
                    'archive' => ['clear.php','archive','Sky archive'],
                    'wall' => ['HA.php','monitor','Wall display']
                ] as $id => [$url, $symbol, $label]): ?>
                    <a href="<?= $url ?>" <?= $page === $id ? 'aria-current="page"' : '' ?>><?= icon($symbol, 17) ?><?= $label ?></a>
                <?php endforeach; ?>
            </nav>
            <div class="bar-tools">
                <?php if ($live): ?>
                <span id="mqttStatus" role="status" class="connection" data-state="connecting">Connecting</span>
                <?php endif; ?>
                <span class="clock"><span id="utcClock">--:--:--</span> UTC</span>
                <button type="button" class="icon-button theme" id="modeToggle" aria-label="Switch colour scheme">
                    <?= icon('sun') . icon('moon') ?>
                </button>
            </div>
        </div>
    </header>
    <main class="frame" id="main-content">
    <noscript>Enable JavaScript to see live instruments and interactive charts.</noscript>
<?php
}

function layout_end(): void
{
    ?>
    </main>
    <footer class="frame">
        <span><?= icon('pin', 15) ?>Wheathampstead, UK</span>
        <span>51.81° N &nbsp; 0.29° W</span>
    </footer>
</body>
</html>
<?php
}
