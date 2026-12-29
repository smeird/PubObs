<?php
// Shared request handling for the history page, dashboard trends and exports.
function historyError(int $status, string $message): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => $message]);
    exit;
}

function historyParam(string $key): ?string
{
    $input = $_GET[$key] ?? null;
    if ($input !== null && !is_string($input)) {
        historyError(400, 'Invalid query parameter.');
    }
    return $input;
}

// Database timestamps are UTC without a zone. Include the whole end day or
// fractional second so a millisecond from Highstock includes its microseconds.
function normalizeDateParam(?string $value, bool $isEnd = false): ?string
{
    if ($value === null || $value === '') {
        return null;
    }
    $pattern = '/^(\d{4}-\d\d-\d\d)(?:[T ](\d\d:\d\d)(?::(\d\d)(?:\.(\d{1,6}))?)?Z?)?$/D';
    if (!preg_match($pattern, trim($value), $parts)) {
        historyError(400, 'Use a UTC date or timestamp.');
    }
    $time = $parts[2] ?? ($isEnd ? '23:59' : '00:00');
    $seconds = $parts[3] ?? ($isEnd ? '59' : '00');
    $fraction = str_pad($parts[4] ?? '', 6, $isEnd ? '9' : '0');
    $stamp = "{$parts[1]} $time:$seconds.$fraction";
    $date = DateTimeImmutable::createFromFormat('!Y-m-d H:i:s.u', $stamp, new DateTimeZone('UTC'));
    if (!$date || $date->format('Y-m-d H:i:s.u') !== $stamp || $date->format('Y') === '0000') {
        historyError(400, 'Invalid UTC date or time.');
    }
    return $stamp;
}

function historyChart(PDO $db, string $source, array $params): array
{
    // A short range needs just an ordered index scan. Do not transfer the full
    // archive to PHP to decide whether the browser needs a smaller overview.
    $buckets = 2048;
    $probeSize = 4 * $buckets + 1;
    $millis = "floor(date_part('epoch', datetime) * 1000)::bigint";
    $stmt = $db->prepare("SELECT $millis, value FROM ($source) AS readings ORDER BY datetime LIMIT $probeSize");
    $stmt->execute($params);
    $data = $stmt->fetchAll(PDO::FETCH_NUM);
    if (count($data) < $probeSize) {
        $data = array_map(static fn($p) => [(int)$p[0], (float)$p[1]], $data);
        return ['data' => $data, 'sampled' => false, 'count' => count($data)];
    }

    $last = $db->prepare("SELECT $millis FROM ($source) AS readings ORDER BY datetime DESC LIMIT 1");
    $last->execute($params);
    $origin = $data[0][0];
    $width = max(1, ceil(($last->fetchColumn() - $origin + 1) / $buckets));

    // OFFSET 0 prevents PostgreSQL from recalculating the timestamp for each aggregate.
    // PostgreSQL compares arrays lexicographically. Preserve the first, low,
    // high and last actual sample of each bucket, including binary transitions.
    $stmt = $db->prepare("
        SELECT count(*), json_build_array(
            min(ARRAY[t, value]), min(ARRAY[value, t]),
            max(ARRAY[value, t]), max(ARRAY[t, value])
        )
        FROM (SELECT $millis AS t, value::double precision FROM ($source) AS readings OFFSET 0) AS points
        GROUP BY floor((t - CAST(:origin AS bigint)) / CAST(:width AS double precision))
    ");
    $stmt->execute($params + ['origin' => $origin, 'width' => $width]);
    $points = [];
    $count = 0;
    while ($row = $stmt->fetch(PDO::FETCH_NUM)) {
        [$size, $samples] = $row;
        $count += $size;
        [$first, $min, $max, $last] = json_decode($samples, true);
        $points[$first[0]] = $first[1];
        $points[$min[1]] = $min[0];
        $points[$max[1]] = $max[0];
        $points[$last[0]] = $last[1];
    }
    ksort($points, SORT_NUMERIC);
    $data = [];
    foreach ($points as $t => $value) {
        $data[] = [$t, $value];
    }
    return ['data' => $data, 'sampled' => true, 'count' => $count];
}

function streamHistory(PDO $db, string $source, array $params, bool $csv, string $key): void
{
    // PDO buffers a result set. Page by the timestamp primary key so exports
    // use bounded memory without keeping a transaction open for the download.
    $batchSize = 8192;
    $next = '';
    $started = false;
    do {
        $stmt = $db->prepare("$source $next ORDER BY datetime LIMIT $batchSize");
        $stmt->execute($params);
        if (!$started) {
            if ($csv) {
                $filename = str_replace(' ', '_', $key) . '_history.csv';
                header('Content-Type: text/csv; charset=utf-8');
                header('Content-Disposition: attachment; filename="' . $filename . '"');
                $file = fopen('php://output', 'w');
                fputcsv($file, ['timestamp', 'value'], escape: '');
            } else {
                header('Content-Type: application/json; charset=utf-8');
                echo '[';
            }
            $started = true;
        }

        $rows = 0;
        while ($row = $stmt->fetch(PDO::FETCH_NUM)) {
            [$timestamp, $value] = $row;
            if ($csv) {
                fputcsv($file, [$timestamp, $value], escape: '');
            } else {
                if ($rows || $next !== '') {
                    echo ',';
                }
                echo json_encode(['timestamp' => $timestamp, 'value' => $value]);
            }
            $rows++;
        }
        if ($rows < $batchSize) {
            break;
        }
        $next = 'AND datetime > :cursor';
        $params['cursor'] = $timestamp;
    } while (!connection_aborted());

    if (!$csv) {
        echo ']';
    }
}

$key = historyParam('topic') ?? '';
$config = json_decode(file_get_contents(__DIR__ . '/mqtt_config.json'), true);
$unit = $config['topics'][$key]['unit'] ?? '';
$columnMap = [
    'temperature' => 'temp', 'rain' => 'rain', 'light' => 'light', 'clouds' => 'clouds',
    'safe' => 'safe', 'humidity' => 'hum', 'dewpoint' => 'dewp', 'wind' => 'wind',
    'gust' => 'gust', 'switch' => 'switch', 'sqm' => 'dark', 'Wind Speed' => 'wind',
];
$column = $columnMap[$key] ?? null;
if (!$column) {
    historyError(404, 'Unknown topic.');
}
$table = $key === 'sqm' ? 'obs_sqm' : 'obs_weather';
$startParam = historyParam('start');
$endParam = historyParam('end');
$start = normalizeDateParam($startParam);
$end = normalizeDateParam($endParam, true);
if ($start && $end && $start > $end) {
    historyError(400, 'The end must follow the start.');
}

$format = historyParam('format') ?? '';
if ($format === '') {
    return;
}
if (!in_array($format, ['chart', 'nights', 'json', 'csv'], true)) {
    historyError(400, 'Unknown data format.');
}
if ($format === 'nights' && in_array($column, ['safe', 'switch'], true)) {
    historyError(400, 'Nightly peaks require a continuous instrument.');
}

// Only whitelisted table and column identifiers are interpolated into SQL.
$field = '"' . $column . '"';
$source = "SELECT datetime, $field AS value FROM $table
           WHERE $field > '-Infinity'::double precision AND $field < 'Infinity'::double precision";
if (in_array($column, ['wind', 'gust'], true)) {
    $source .= " AND $field >= 0";
} elseif ($column === 'safe') {
    $source .= " AND $field IN (0, 1)";
} elseif ($format === 'nights' && $key === 'sqm') {
    $source .= " AND $field > 0";
}
$params = [];
if ($start) {
    $source .= ' AND datetime >= :start';
    $params['start'] = $start;
}
if ($end) {
    $source .= ' AND datetime <= :end';
    $params['end'] = $end;
}

try {
    $dsn = 'pgsql:host=' . getenv('DB_HOST') . ';dbname=' . getenv('DB_NAME');
    $db = new PDO($dsn, getenv('DB_USER'), getenv('DB_PASS'), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    if ($format === 'chart' || $format === 'nights') {
        if ($format === 'nights') {
            require_once __DIR__ . '/nightly-peaks.php';
            $chart = nightlyPeaks($db, $table, $source, $params);
        } else {
            $chart = historyChart($db, $source, $params);
        }
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($chart);
    } else {
        streamHistory($db, $source, $params, $format === 'csv', $key);
    }
} catch (PDOException $e) {
    if (!headers_sent()) {
        historyError(503, 'Observatory history is temporarily unavailable.');
    }
}
exit;
