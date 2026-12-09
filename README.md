# M3U Quality Router

A lightweight, stateless Node.js proxy that fetches one or more upstream M3U playlists on demand and dynamically reorganizes channels into quality-based groups (`4K`, `H265`, `FHD`, `HD`) using independent in-memory caching—no database or persistent storage required.

## How It Works

1. Maps each configured environment variable to a dedicated URL route (`/` or `/<name>`).
2. Fetches the corresponding upstream M3U playlist on demand and caches the transformed output in RAM for 15 minutes.
3. Parses each `#EXTINF` channel name for resolution/codec tags (`4K`/`UHD`/`2160p`, `H265`/`HEVC`, `FHD`/`1080p`, `HD`/`720p`) and rewrites its `group-title` attribute accordingly.

## Requirements

- **Node.js** `>= 20.0.0` (zero external npm dependencies)
- One or more upstream **M3U / M3U Plus** playlist URLs

## Environment Variables & Routing

Any environment variable prefixed with `SOURCE_M3U_` automatically exposes a lowercase route matching its suffix:

| Variable | Route | Description |
| :--- | :--- | :--- |
| `SOURCE_M3U` | `/` | Default playlist URL (optional if using named routes) |
| `SOURCE_M3U_<NAME>` | `/<name>` | Additional playlist URLs (e.g. `SOURCE_M3U_HOME` → `/home`) |
| `PORT` | — | HTTP port the server listens on (default: `3000`) |

> **Security Tip:** Since playlist URLs contain upstream credentials, use hard-to-guess suffixes for named routes (e.g., `SOURCE_M3U_HOME_9F3A` → `/home_9f3a`).

## Quick Deploy (Render / Railway / Docker)

1. Push `server.js` and `package.json` to a GitHub repository.
2. Create a new **Web Service** pointing to the repo (`npm start` as the start command).
3. Add `SOURCE_M3U` and/or any `SOURCE_M3U_<NAME>` environment variables.
4. Point your IPTV player to `https://your-service-url/` or `https://your-service-url/<name>`.
