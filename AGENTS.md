# AGENTS

This file records design decisions and requirements for the PubObs website.

1. The site publicly displays observatory sensor data.
2. Live data is ingested via MQTT connections.
3. Historical data is served from a local MySQL database.
4. Web server: Apache2 with PHP 7.3.
5. Host environment: Ubuntu Linux on AWS.
6. Use Highcharts for all graphs.
7. Use Tabulator for all tables.
8. Support light and dark modes.
9. Use default styling from Tailwind CSS.
10. Database credentials are provided via environment variables in the Apache configuration.
11. The index page lists all live data sources and links to historical views.
12. The index page includes a live updating graph of sensor data.
13. The site should provide a modern look and feel.
14. README must include mermaid diagrams explaining the site and instructions on updating the website.

Design decisions added after this file should be appended here for future reference.

15. MQTT host and topic names are stored in `mqtt_config.json`.
16. The website uses the MQTT.js JavaScript client to subscribe to MQTT topics over WebSockets on port 8083.
17. Historical data resides in a MySQL table named `sensor_data` with columns `topic`, `timestamp`, and `value`.
18. Database credentials are read from the environment variables `DB_HOST`, `DB_NAME`, `DB_USER`, and `DB_PASS`.
19. Historical weather data is now stored in a MySQL table named `obs_weather` with columns `dateTime`, `clouds`, `temp`, `wind`, `gust`, `rain`, `light`, `switch`, `safe`, `hum`, and `dewp`.
20. The index page displays current MQTT values in a responsive grid of Tailwind CSS cards.
21. The index page shows an indicator reflecting the MQTT connection status.
21. The index page shows a bar chart of nightly observable hours for the last 30 days using safe data from `obs_weather`.
22. If the MQTT.js library fails to load, the index page should display an MQTT unavailable status and avoid runtime errors.
22. Beneath the observable hours bar chart, the index page displays a live chart of clouds, light, and SQM values sourced from MQTT.
23. Historical pages default to the last week of data and provide controls to view any date range in the database.
24. The site uses `favicon.svg` as its favicon, linked from all pages.
25. The index page loads the MQTT.js library with multiple fallbacks and automatically reconnects with exponential backoff if the MQTT connection is lost.
26. Historical page queries were previously capped at a maximum span of seven days to prevent excessive data loads. (Superseded by item 38)
27. Historical pages provide a button to download data as CSV instead of displaying a table.
28. The site title is "Wheathampstead AstroPhotography Conditions".
29. `mqtt_config.json` topics can include a `green` threshold and `condition` (`above` or `below`) that turns the index page card border green when the incoming MQTT value meets the rule.
30. `mqtt_config.json` topics may define a `unit` string to specify the measurement unit for display.
31. The index page displays an icon before each MQTT topic name in its card.
32. Observable hours are calculated by summing time intervals where the `safe` field equals 1.
33. Safe data aggregation processes database rows sequentially to limit memory usage.
34. The site includes a `clear.php` page that charts monthly safe observing hours for a selected year and is linked from the index page.
35. Safe-hour charts include time from the last record to the current period end to account for ongoing clear conditions.
36. The index page displays a sky image updated via the MQTT topic `Observatory/skyimage` instead of a live sensor graph.
37. Historical charts use Highcharts' range selector to manage date ranges instead of manual date inputs.
38. Historical pages load all available data by default, removing the previous seven-day query limit.
39. Historical queries accept optional `start` or `end` parameters to filter results without requiring both.
40. Historical pages fetch data asynchronously via a JSON endpoint to handle large result sets without exhausting server memory.
41. The interface uses a professional observatory-console visual system: deep orbital backgrounds, restrained cyan and violet telemetry accents, technical labels, translucent instrument panels, and consistent styles across dashboard, archive, history, and wall-display pages.
42. Decorative space visuals are implemented with lightweight CSS and SVG so the site remains responsive and does not depend on large generated image assets.
43. The main dashboard prioritises operational density over landing-page presentation: on standard desktop viewports, the compact status strip, nine-channel telemetry matrix, camera, and analysis panel should all remain visible without vertical scrolling.
44. The dashboard promotes the binary observing-safety sensor to a plain-language hero state, keeps compact controls at least 40px square, hides decorative sparklines from assistive technology, and serves precompiled Tailwind utilities from `tailwind.generated.css`.
45. The visual system uses `celestial-map.svg` as subtle, non-interactive astronomical navigation linework across page backgrounds and selected surfaces; it should remain thin, low-contrast, and secondary to telemetry.
46. This supersedes the strict single-viewport height target in decision 43: the desktop telemetry and media region is 35% taller to reduce visual compression, so shorter laptop viewports may scroll slightly.
47. Sensor-card sparklines use native, non-interactive SVG paths with screen-reader trend summaries; Highcharts remains limited to analytical and historical charts that require axes, zooming, ranges, or richer interaction.
48. Live sensor readings become stale 150 seconds after their last MQTT message, camera frames become stale after five minutes, and stale or disconnected safety telemetry must display an unknown observing state rather than the last safe/unsafe value.
49. The dashboard derives condensation risk from the temperature minus dew-point margin: critical at 2°C or less, watch above 2°C through 4°C, and clear above 4°C. This derived warning supplements but does not override the binary safety sensor.
50. The compact hero uses approximate public coordinates 51.81° N, 0.29° W and the Europe/London timezone to show astronomical darkness and Moon illumination using the self-hosted SunCalc 1.9.0 asset.
51. The observatory brand mark uses a restrained night-sky palette and a clearly recognisable telescope tube, mount, and tripod aimed toward a crescent Moon; the header logo and favicon should remain visually consistent at small sizes.
52. The replacement production platform uses Nginx, a dedicated PHP 8.5-FPM pool, and PostgreSQL; this supersedes the Apache/PHP 7.3/MySQL requirements above where they conflict.
53. The website connects to PostgreSQL over its local Unix socket using peer authentication as the unprivileged `pubobs` service identity; no database password is embedded in the site or web-server configuration.
54. Shared navigation, responsive typography and the illustrated night sky use local assets. Default to dark for observing and reuse the visitor’s saved light or dark preference on all four pages.
55. Retained MQTT readings lack a capture time. Label them as last known and wait for a fresh binary reading before showing a safe or unsafe state. The wall display uses the same connection and freshness rules. Keep only the last successfully decoded camera image in browser storage and reuse it for at most five minutes with its original timestamp.
56. Archive timestamps are UTC. Query sky quality from obs_sqm.dark and illumination from obs_weather.light. Ignore negative wind placeholders. A valid safe weather sample contributes up to one minute, capped at the elapsed time for the current minute.
57. Use bounded, timestamped overviews for long chart ranges and query details on zoom. Preserve unaggregated JSON and CSV for data consumers. Load the chart library separately from telemetry and navigation.
58. Unfiltered sky quality history defaults to the latest year of nightly peaks. Use actual sunset through the next sunrise at the observatory, date each night by its London evening and retrieve the highest valid raw value. Retain gaps and omit zero SQM only in the nightly view. Other continuous instruments can opt in. Readings and raw exports stay available.
59. The trend is the median of nightly peaks in the trailing 30 calendar nights, requiring at least 15 valid nights and a peak on the plotted date. Compare equivalent calendar dates a year apart. Keep nightly data ungrouped at every chart zoom level and allow inspection of each night’s original readings.
60. Sky quality’s Compare years view overlays all years by evening month and day on a January–December axis. Reserve 29 February for leap years. Calculate rolling medians before splitting into years and keep the original dates for drill-down and export. Allow individual peaks, year toggles and month selection. Vertical zoom must report how many peaks are off scale and preserve them in the figures and CSV.
