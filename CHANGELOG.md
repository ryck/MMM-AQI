# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [2.1.1] - 2026-12-11

### Fixed

- Decimal pollutant sub-indices between bands (e.g. `50.5`, `100.5`) were coloured "hazardous"; they now get the next band's colour.
- A stray `%` in the request URL (e.g. a mistyped secret) could throw outside the error handling and crash MagicMirror².
- An empty or POSIX-style `locale` (e.g. `""`, `"en_GB"`) made the timestamp throw; it now falls back to `language`.

## [2.1.0] - 2026-12-11

### Added

- Support for MagicMirror² secrets: set `token: "${SECRET_WAQI_TOKEN}"` and keep the token in `config/config.env`, so it is never sent to the browser (MagicMirror² 2.35.0+). See [Keep your token secret](README.md#keep-your-token-secret).
- A clear `SECRET_… is not set` error (translated) when the secret variable is missing, instead of WAQI's `Invalid key`.

## [2.0.1] - 2026-12-11

### Fixed

- Network errors were always reported as "No internet connection". The real cause (e.g. `ENOTFOUND`, `ETIMEDOUT`) is now logged and shown ([#14](https://github.com/ryck/MMM-AQI/issues/14)).
- WAQI API errors (e.g. `Unknown station`, `Invalid key`) are now shown instead of a generic connection error.
- Pollutant values are AQI sub-indices, not concentrations: removed the wrong `μg/m³` / `mg/m³` units and color every pollutant using the AQI scale.
- Stations with no AQI value (`"-"`) are no longer shown as "Good".
- The first load fetched data twice and ignored `initialLoadDelay`.
- The city is now properly encoded in the API URL.

### Changed

- The API token is no longer written to the logs; the request URL is only logged (redacted) when `debug` is enabled.
- Replaced the core-provided `moment` with the built-in `Intl` date formatting.
- Added translated messages for timeout, invalid token, unknown city and rate limit errors.
- README: added Update and Troubleshooting sections; `npm install` is no longer needed.

### Added

- ESLint setup (`node --run lint`), CHANGELOG and CODE_OF_CONDUCT.

## [2.0.0] - 2025-11-15

### Changed

- Major rewrite: individual pollutant rows (`iaqi`), optional weather rows (`weather`, `units`), `maxEntries`, `showLastUpdate`, configuration validation, and German, Spanish and French translations.

[2.1.1]: https://github.com/ryck/MMM-AQI/compare/v2.1.0...v2.1.1
[2.1.0]: https://github.com/ryck/MMM-AQI/compare/v2.0.1...v2.1.0
[2.0.1]: https://github.com/ryck/MMM-AQI/compare/1690680...v2.0.1
[2.0.0]: https://github.com/ryck/MMM-AQI/commit/1690680
