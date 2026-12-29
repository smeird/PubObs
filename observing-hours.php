<?php
// Each weather record accounts for one minute. Cap the open minute at the
// elapsed time, and never extrapolate across an outage or include invalid flags.
function observingHours(PDO $db, string $start, string $end, bool $monthly = false): array
{
    $bucket = $monthly ? 'EXTRACT(MONTH FROM datetime)::integer' : 'DATE(datetime)';
    $stmt = $db->prepare("
        SELECT $bucket AS period,
            SUM(CASE WHEN safe = 1 THEN
                LEAST(60, date_part('epoch', timezone('UTC', now()) - datetime))
                ELSE 0 END) / 3600 AS hours
        FROM obs_weather
        WHERE datetime >= :start AND datetime < :end
            AND datetime <= timezone('UTC', now()) AND safe IN (0, 1)
        GROUP BY period ORDER BY period
    ");
    $stmt->execute(['start' => $start, 'end' => $end]);
    return array_map('floatval', $stmt->fetchAll(PDO::FETCH_KEY_PAIR));
}
