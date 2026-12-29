# Wheathampstead AstroPhotography Conditions

[Wheathampstead Observatory](https://ob.smeird.com/) displays live observing conditions and historical instrument readings. It runs on Nginx, PHP 8.5-FPM and PostgreSQL.

## Pages

- The **dashboard** shows observing safety, astronomical darkness in London time, Moon illumination, nine instruments, three-hour trends, a roof camera, safe hours by day and a live chart.
- The **sky archive** compares monthly safe hours for a selected year. Its average includes months with data.
- **Instrument history** lets visitors switch instruments, zoom from the entire archive to individual readings, and download CSV files.
- The **wall display** shows cloud sensor and sky quality readings with their ages. It can run full screen.

All pages share a theme switch. New visitors start in dark mode. The observatory illustration, Inter font and SunCalc 1.9.0 are served locally. Licences for the font and SunCalc are in `vendor/`.

```mermaid
flowchart LR
    Home["index.php"] --> History["historical.php"]
    Home --> Archive["clear.php"]
    Archive --> History
    Home --> Wall["HA.php"]
```

## Live data and freshness

```mermaid
flowchart LR
    Instruments --> Broker["MQTT broker"]
    Broker -->|Secure WebSocket| Browser
    Browser -->|HTTPS| Web["Nginx and PHP-FPM"]
    Web -->|Read history| Database[(PostgreSQL)]
    Database --> Web
    Web -->|HTML, JSON, CSV| Browser
```

Configure the broker and sensor topics in `mqtt_config.json`. The browser subscribes with MQTT.js on WebSocket port 8083. Each sensor can define a unit and a strict threshold using `green` and a condition of `above` or `below`. Highcharts and MQTT.js load independently with a fallback CDN.

The safety sensor alone determines whether the dashboard reports safe or unsafe conditions. Retained readings, invalid messages, disconnections and readings older than 150 seconds cannot authorise observing. Condensation risk uses the temperature minus the dew point. A margin of 2 °C or less is critical, and up to 4 °C warrants attention.

The camera subscribes to `Observatory/skyimage`. Only valid images replace the previous frame. The browser may reuse one cached frame less than five minutes old, retaining its original receipt time. Three-hour instrument trends use non-interactive SVG with text summaries. Interactive charts use Highcharts.

## Historical data

PostgreSQL stores UTC timestamps without a time zone, indexed by `datetime`. The weather table `obs_weather` includes the light sensor in `light` and a binary observing flag in `safe`. The separate `obs_sqm.dark` column holds sky quality. Negative wind and gust placeholders are omitted. Safe-hour charts count one minute per safe weather record, limited by elapsed time for the current minute.

Open `historical.php?topic=temperature` or another topic name from the configuration. Optional `start` and `end` filters accept UTC dates or timestamps. A date includes that entire day. The CSV follows the URL filters, independent of chart zoom.

| Format | Output |
| --- | --- |
| `format=json` | Raw timestamp and value pairs for dashboard trends or data consumers |
| `format=csv` | Download of the requested readings, streamed in batches |
| `format=chart` | UTC epoch milliseconds and values with a sample count and sampling flag |

Ranges up to 8,192 points use individual readings. Larger ranges retain the first, last, minimum and maximum readings in each of 2,048 time intervals. The navigator retains the overview while closer views load more detail. Dense unfiltered archives open on the latest week. Select **All** for the full timeline.

## Configuration and local checks

PHP needs PDO PostgreSQL and the dedicated PHP-FPM pool environment. Production uses local peer authentication as `pubobs`. Set `DB_PASS` only for installations that need a password.

```ini
env[DB_HOST] = /var/run/postgresql
env[DB_NAME] = obs
env[DB_USER] = pubobs
```

Install Node dependencies for building the Tailwind utilities and running tests. Commit `tailwind.generated.css` with template changes. Use PHP 8.5 CLI for the request tests.

```sh
npm ci
npm run build:css
npm test
for file in *.php; do php -l "$file" || exit 1; done
php -S 127.0.0.1:8080
```

Without database access the live instruments still work. Production Nginx also provides the shared `/observatory-icon.*` and Apple touch icon paths.

## Updating the website

1. Sync with GitHub, build the stylesheet, run the checks and test the pages against a read-only database connection.
2. Export the reviewed revision into a fresh directory outside the web root. Include the PHP templates and helpers, browser JS, CSS, SVGs, `mqtt_config.json` and `vendor/`. Keep Git metadata and build dependencies outside the web root.
3. Verify file ownership and readability for Nginx and the PHP-FPM pool. Preserve the current release outside the web root and exchange the directories on the same filesystem.
4. Verify the dashboard, MQTT, camera, monthly chart, wall display, a filtered history query and CSV download over HTTPS. Swap back if validation fails. Routine file changes require no service restart.

```mermaid
sequenceDiagram
    participant Developer
    participant GitHub
    participant Server
    Developer->>GitHub: Push reviewed branch
    Developer->>Server: Stage the tested revision
    Server->>Server: Exchange release directories
    Developer->>Server: Verify public pages and live data
    Developer->>GitHub: Merge the verified branch
```

Record new design decisions in `AGENTS.md`.
