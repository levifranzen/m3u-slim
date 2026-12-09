import http from 'node:http';
import fs from 'node:fs';

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutos
const STREAM_EXT = process.env.STREAM_EXT || 'ts'; // 'ts' ou 'm3u8'

// Carrega termos bloqueados separados por vírgula (ex.: "XXX,Adulto,Eventos,PPv")
const BLOCKED_KEYWORDS = (process.env.BLOCKED_KEYWORDS || '')
  .split(',')
  .map((kw) => kw.trim().toUpperCase())
  .filter(Boolean);

function parseXtreamSource(rawUrl) {
  const parsed = new URL(rawUrl);
  const username = parsed.searchParams.get('username') || parsed.username;
  const password = parsed.searchParams.get('password') || parsed.password;

  if (!username || !password) {
    throw new Error('URL sem username/password válidos.');
  }

  return {
    origin: parsed.origin,
    username,
    password,
  };
}

function loadSources() {
  const sources = new Map();
  const add = (slug, val) => {
    if (!val) return;
    try {
      sources.set(slug, parseXtreamSource(val.trim()));
    } catch (err) {
      console.error(`Ignorando fonte [${slug}]: ${err.message}`);
    }
  };

  add('default', process.env.SOURCE_M3U);
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('SOURCE_M3U_')) {
      add(key.slice('SOURCE_M3U_'.length).toLowerCase(), value);
    }
  }
  return sources;
}

const sources = loadSources();

function isBlocked(channelName) {
  if (BLOCKED_KEYWORDS.length === 0) return false;
  const upper = channelName.toUpperCase();
  return BLOCKED_KEYWORDS.some((kw) => upper.includes(kw));
}

// Retorna o grupo de qualidade ou null para descartar o canal
function detectQualityGroup(channelName) {
  const name = channelName.toUpperCase();
  if (/\b(4K|UHD|2160P)\b/.test(name)) return 'Canais 4K';
  if (/\b(H\.?265|HEVC)\b/.test(name)) return 'Canais H265';
  if (/\b(FHD|1080P)\b/.test(name)) return 'Canais FHD';
  if (/\b(HD|720P)\b/.test(name)) return 'Canais HD';
  return null;
}

function escapeAttr(val) {
  return String(val ?? '').replace(/"/g, "'").replace(/[\r\n]+/g, ' ').trim();
}

function isCacheValid(filePath) {
  try {
    const stats = fs.statSync(filePath);
    return stats.size > 0 && Date.now() - stats.mtimeMs < CACHE_TTL_MS;
  } catch {
    return false;
  }
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'VLC/3.0.20 LibVLC/3.0.20' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function buildM3UFromXtream(src, cacheFile) {
  const apiUrl = `${src.origin}/player_api.php?username=${encodeURIComponent(src.username)}&password=${encodeURIComponent(src.password)}&action=get_live_streams`;
  const streams = await fetchJson(apiUrl);

  if (!Array.isArray(streams)) {
    throw new Error('Resposta inválida de get_live_streams (credenciais inválidas ou bloqueio).');
  }

  const tempFile = `${cacheFile}.tmp`;
  const out = fs.createWriteStream(tempFile);

  out.write('#EXTM3U\n');

  for (const ch of streams) {
    const name = String(ch.name || '').replace(/[\r\n]+/g, ' ').trim();

    if (isBlocked(name)) continue;

    const qualityGroup = detectQualityGroup(name);
    if (!qualityGroup) continue;

    const tvgId = escapeAttr(ch.epg_channel_id);
    const tvgLogo = escapeAttr(ch.stream_icon);
    const streamUrl = `${src.origin}/live/${encodeURIComponent(src.username)}/${encodeURIComponent(src.password)}/${ch.stream_id}.${STREAM_EXT}`;

    out.write(
      `#EXTINF:-1 tvg-id="${tvgId}" tvg-name="${escapeAttr(name)}" tvg-logo="${tvgLogo}" group-title="${qualityGroup}",${name}\n${streamUrl}\n`
    );
  }

  await new Promise((resolve, reject) => {
    out.on('error', reject);
    out.end(resolve);
  });

  await fs.promises.rename(tempFile, cacheFile);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const path = url.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();

  if (path === 'health') {
    res.writeHead(200);
    return res.end('ok');
  }

  const key = path === '' ? 'default' : path;
  const src = sources.get(key);

  if (!src) {
    if (path === '') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end(`M3U Quality Router (Xtream Live) online. Rotas: ${[...sources.keys()].join(', ')}`);
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Lista não encontrada.');
  }

  const cacheFile = `/tmp/m3u_cache_${key}.m3u`;

  try {
    if (!isCacheValid(cacheFile)) {
      await buildM3UFromXtream(src, cacheFile);
    }

    res.writeHead(200, {
      'Content-Type': 'audio/x-mpegurl; charset=utf-8',
      'Content-Disposition': `inline; filename="${key}.m3u"`,
    });
    fs.createReadStream(cacheFile).pipe(res);
  } catch (err) {
    console.error(`Erro [${key}]:`, err);
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Erro ao consultar Xtream API (${key}): ${err.message}`);
    }
  }
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(
    `Server listening on 0.0.0.0:${PORT} | Rotas: ${[...sources.keys()].join(', ')} | Bloqueados: ${BLOCKED_KEYWORDS.length}`
  );
});
