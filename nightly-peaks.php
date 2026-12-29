<?php
// The x-axis uses the London evening date at 00:00 UTC. The actual window
// follows sunset to the next sunrise, including nights when the clocks change.
function nightlyWindows(string $first, string $last, array $params, int $now): array
{
    $utc = new DateTimeZone('UTC');
    $start = new DateTimeImmutable($first, $utc);
    $end = new DateTimeImmutable($last, $utc);
    if (isset($params['start'])) $start = max($start, new DateTimeImmutable($params['start'], $utc));
    if (isset($params['end'])) {
        // UTC request ends are inclusive to the microsecond. A drill-down
        // ending one microsecond before sunrise still contains the full night.
        $exclusive = (new DateTimeImmutable($params['end'], $utc))->modify('+1 microsecond');
        $end = min($end, $exclusive);
    }
    $until = min($now, $end->getTimestamp());
    $from = (float)$start->format('U.u');
    if ($from >= $until) return [];

    $evening = $start->setTimezone(new DateTimeZone('Europe/London'))->format('Y-m-d');
    $day = (new DateTimeImmutable($evening, $utc))->getTimestamp();
    $sun = static function (int $day): array {
        // PHP interprets the input calendar date in its default timezone,
        // so give it noon on that date. The returned instants are Unix time.
        $noon = new DateTimeImmutable(gmdate('Y-m-d', $day) . ' 12:00:00');
        return date_sun_info($noon->getTimestamp(), 51.81, -0.29);
    };
    $today = $sun($day);
    $windows = [];
    for (; $day < $until; $day += 86400) {
        $tomorrow = $sun($day + 86400);
        $sunset = $today['sunset'];
        $sunrise = $tomorrow['sunrise'];
        if ($sunset >= $from && $sunrise <= $until) {
            $windows[] = compact('day', 'sunset', 'sunrise');
        }
        $today = $tomorrow;
    }
    return $windows;
}

function nightlyPeaks(PDO $db, string $table, string $source, array $params): array
{
    // The indexed table bounds limit the number of solar calculations, even
    // for open-ended filters. Missing nights inside the archive stay visible.
    [$first, $last] = $db->query("SELECT min(datetime), max(datetime) FROM $table")->fetch(PDO::FETCH_NUM);
    if ($first === null) return ['data' => []];
    $windows = nightlyWindows($first, $last, $params, time());
    if (!$windows) return ['data' => []];

    // A single query scans each [sunset, sunrise) range by timestamp. PostgreSQL
    // compares arrays lexicographically, so ties keep the first peak time.
    $stmt = $db->prepare("
        SELECT w.day, stats.peak[1], -stats.peak[2], stats.samples, w.sunset, w.sunrise
        FROM json_to_recordset(CAST(:windows AS json)) AS w(day bigint, sunset bigint, sunrise bigint)
        CROSS JOIN LATERAL (
            SELECT max(ARRAY[value::double precision, -date_part('epoch', datetime)]) AS peak,
                   count(*) AS samples
            FROM ($source) AS readings
            WHERE datetime >= timezone('UTC', to_timestamp(w.sunset))
              AND datetime < timezone('UTC', to_timestamp(w.sunrise))
        ) AS stats
        ORDER BY w.day
    ");
    $stmt->execute(['windows' => json_encode($windows)] + $params);
    $data = [];
    while ($row = $stmt->fetch(PDO::FETCH_NUM)) {
        [$day, $peak, $when, $count, $sunset, $sunrise] = $row;
        $data[] = [
            $day * 1000, $peak === null ? null : (float)$peak,
            $when === null ? null : (int)floor($when * 1000),
            (int)$count, $sunset * 1000, $sunrise * 1000
        ];
    }
    return ['data' => $data];
}
