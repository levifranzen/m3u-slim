# M3U Quality Router

A lightweight, stateless Node.js proxy that fetches live TV channels via the **Xtream Codes API** (`get_live_streams`) and outputs a clean M3U playlist containing **only** channels matched to quality-based groups (`Canais 4K`, `Canais H265`, `Canais FHD`, `Canais HD`). Any unmatched channels, VOD/series bloat, or channels matching blocked keywords are automatically discarded.

## How It Works

1. Extracts `origin`, `username`, and `password` automatically from each configured `get.php` or `player_api.php` URL.
2. Fetches `get_live_streams` from the upstream Xtream Codes API, skipping VOD and series catalogs to minimize memory and network overhead.
3. Filters out any channel whose name matches a term in `BLOCKED_KEYWORDS`.
4. Matches channel names against resolution/codec tags (`4K`/`UHD`/`2160p`, `H265`/`HEVC`, `FHD`/`1080p`, `HD`/`720p`), rewrites `group-title` accordingly, preserves original `tvg-id` and `tvg-logo` metadata, and discards everything else.
5. Caches the resulting `.m3u` file in `/tmp` for 15 minutes and streams it directly to your IPTV player with minimal RAM usage.

## Requirements

- **Node.js** `>= 20.0.0` (zero external npm dependencies)
- One or more upstream **Xtream Codes** playlist URLs (`get.php` or `player_api.php` with `username` and `password` parameters)

## Environment Variables & Routing

Any environment variable prefixed with `SOURCE_M3U_` automatically exposes a lowercase route matching its suffix:

| Variable | Route | Required | Default | Description |
| :--- | :--- | :---: | :--- | :--- |
| `SOURCE_M3U` | `/` | No* | — | Default Xtream URL (*required if no named routes are set) |
| `SOURCE_M3U_<NAME>` | `/<name>` | No* | — | Additional Xtream URLs (e.g., `SOURCE_M3U_HOME` → `/home`) |
| `BLOCKED_KEYWORDS` | — | No | `""` | Comma-separated list of case-insensitive terms to exclude (e.g., `XXX,Adulto,Eventos`) |
| `STREAM_EXT` | — | No | `ts` | Output stream format (`ts` or `m3u8`) |
| `PORT` | — | No | `3000` | HTTP port the server listens on |

> **Security Tip:** Since playlist URLs expose upstream credentials, use hard-to-guess suffixes for named routes (e.g., `SOURCE_M3U_HOME_9F3A` → `/home_9f3a`).

## Quick Deploy (Render / Railway / Docker)

1. Push `server.js` and `package.json` to a GitHub repository.
2. Create a new **Web Service** pointing to the repo (`npm start` as the start command).
3. Add `SOURCE_M3U` (or `SOURCE_M3U_<NAME>`) and optionally `BLOCKED_KEYWORDS`.
4. Point your IPTV player to `https://your-service-url/` or `https://your-service-url/<name>`.
