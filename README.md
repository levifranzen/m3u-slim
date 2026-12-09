# M3U Quality Router

A lightweight, stateless Node.js proxy that fetches live TV channels via the **Xtream Codes API** (`get_live_streams`) and dynamically outputs a lightweight M3U playlist organized into quality-based groups (`4K`, `H265`, `FHD`, `HD`). By querying only live streams instead of downloading massive full-catalog M3U files (VOD/series), it runs smoothly within low-memory environments (such as Render's 512 MB Free tier).

## How It Works

1. Extracts `origin`, `username`, and `password` automatically from each configured `get.php` or `player_api.php` URL.
2. Fetches `get_live_categories` and `get_live_streams` in parallel from the upstream Xtream Codes API—skipping VOD and series bloat.
3. Parses each channel name for resolution/codec tags (`4K`/`UHD`/`2160p`, `H265`/`HEVC`, `FHD`/`1080p`, `HD`/`720p`) and rewrites its `group-title` attribute while preserving original `tvg-id` and `tvg-logo` metadata.
4. Caches the generated `.m3u` file in `/tmp` for 15 minutes and streams it directly to your IPTV player with minimal RAM usage.

## Requirements

- **Node.js** `>= 20.0.0` (zero external npm dependencies)
- One or more upstream **Xtream Codes** playlist URLs (`get.php` or `player_api.php` with `username` and `password` parameters)

## Environment Variables & Routing

Any environment variable prefixed with `SOURCE_M3U_` automatically exposes a lowercase route matching its suffix:

| Variable | Route | Required | Default | Description |
| :--- | :--- | :---: | :--- | :--- |
| `SOURCE_M3U` | `/` | No* | — | Default Xtream URL (*required if no named routes are set) |
| `SOURCE_M3U_<NAME>` | `/<name>` | No* | — | Additional Xtream URLs (e.g., `SOURCE_M3U_HOME` → `/home`) |
| `STREAM_EXT` | — | No | `ts` | Output stream format (`ts` or `m3u8`) |
| `PORT` | — | No | `3000` | HTTP port the server listens on |

> **Security Tip:** Since playlist URLs expose upstream credentials, use hard-to-guess suffixes for named routes (e.g., `SOURCE_M3U_HOME_9F3A` → `/home_9f3a`).

## Quick Deploy (Render / Railway / Docker)

1. Push `server.js` and `package.json` to a GitHub repository.
2. Create a new **Web Service** pointing to the repo (`npm start` as the start command).
3. Add `SOURCE_M3U` and/or any `SOURCE_M3U_<NAME>` environment variables.
4. Point your IPTV player to `https://your-service-url/` or `https://your-service-url/<name>`.
