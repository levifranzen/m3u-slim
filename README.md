# M3U Quality Router

A lightweight, stateless Node.js proxy that fetches an upstream M3U playlist on demand and dynamically reorganizes channels into quality-based groups (`4K`, `H265`, `FHD`, `HD`) using in-memory caching—no database or persistent storage required.

## How It Works

1. Intercepts incoming requests from your IPTV player.
2. Fetches the original M3U playlist and caches the transformed output in RAM for 15 minutes.
3. Parses each `#EXTINF` channel name for resolution/codec tags (`4K`/`UHD`/`2160p`, `H265`/`HEVC`, `FHD`/`1080p`, `HD`/`720p`) and rewrites its `group-title` attribute accordingly.

## Requirements

- **Node.js** `>= 20.0.0` (zero external npm dependencies)
- An upstream **M3U / M3U Plus** playlist URL

## Environment Variables

| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `SOURCE_M3U` | Yes | — | Full URL to your original M3U playlist |
| `PORT` | No | `3000` | HTTP port the server listens on |

## Quick Deploy (Render / Railway / Docker)

1. Push `server.js` and `package.json` to a GitHub repository.
2. Create a new **Web Service** pointing to the repo (`npm start` as the start command).
3. Add the `SOURCE_M3U` environment variable.
4. Use the deployed service URL as your playlist source in any IPTV player.
