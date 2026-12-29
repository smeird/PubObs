(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.NightlyTrends = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const DAY = 86400000;

    function median(values) {
        if (!values.length) return null;
        const sorted = values.slice().sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    }

    // Keys represent the local evening's calendar date at 00:00 UTC, not the
    // instant of the peak. Never shift a comparison by a day after leap day.
    function previousYear(ms) {
        const date = new Date(ms);
        if (date.getUTCMonth() === 1 && date.getUTCDate() === 29) return null;
        return date.setUTCFullYear(date.getUTCFullYear() - 1);
    }

    function prepare(rows) {
        const recent = [];
        const medians = new Map();
        return rows.map(([date, peak, at, count, sunset, sunrise]) => {
            while (recent.length && recent[0].date <= date - 30 * DAY) recent.shift();
            if (Number.isFinite(peak)) recent.push({ date, peak });
            // Require at least half of the window and an actual reading for
            // this night. A long outage should never appear as a flat line.
            const trend = Number.isFinite(peak) && recent.length >= 15
                ? median(recent.map(night => night.peak)) : null;
            medians.set(date, trend);
            return {
                date, peak, at, count, sunset, sunrise, trend,
                previous: medians.get(previousYear(date)) ?? null
            };
        });
    }

    function summary(nights, min, max) {
        const values = nights.filter(night => night.date >= min && night.date <= max && Number.isFinite(night.peak))
            .map(night => night.peak);
        return { count: values.length, typical: median(values), highest: values.length ? Math.max(...values) : null };
    }

    function priorPeriod(nights, min, max) {
        const start = previousYear(Math.ceil(min / DAY) * DAY);
        const end = previousYear(Math.floor(max / DAY) * DAY);
        if (start === null || end === null || start < nights[0].date || end < start) return null;
        return summary(nights, start, end);
    }

    // Use the same half-open interval as the database. The raw endpoint
    // includes the requested end millisecond and all of its microseconds.
    function readingsUrl(key, night) {
        return 'historical.php?' + new URLSearchParams({
            topic: key, view: 'readings',
            start: new Date(night.sunset).toISOString(),
            end: new Date(night.sunrise - 1).toISOString()
        });
    }

    function csv(nights, min, max) {
        const lines = ['evening_date,peak,peak_utc,readings,median_30_nights,previous_year_median,sunset_utc,sunrise_utc'];
        for (const night of nights) {
            if (night.date < min || night.date > max) continue;
            lines.push([
                new Date(night.date).toISOString().slice(0, 10), night.peak,
                night.at === null ? '' : new Date(night.at).toISOString(), night.count,
                night.trend?.toFixed(3), night.previous?.toFixed(3),
                new Date(night.sunset).toISOString(), new Date(night.sunrise).toISOString()
            ].join(','));
        }
        return lines.join('\r\n') + '\r\n';
    }

    return { prepare, summary, priorPeriod, readingsUrl, csv };
}));
