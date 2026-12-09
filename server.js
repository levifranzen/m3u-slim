import http from 'node:http';

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutos em RAM
const caches = new Map();

// Carrega SOURCE_M3U (rota "/") e qualquer SOURCE_M3U_<NOME> (rota "/<nome>")
function loadSources() {
  const sources = new Map();
  if (process.env.SOURCE_M3U) {
    sources.set('default', process.env.SOURCE_M3U);
  }
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('SOURCE_M3U_') && value) {
      const slug = key.slice('SOURCE_M3U_'.length).toLowerCase();
      sources.set(slug, value);
    }
  }
  return sources;
}

const sources = loadSources();

function detectQualityGroup(channelName, originalGroup) {
  const name = channelName.toUpperCase();
  if (/\b(4K|UHD|2160P)\b/.test(name)) return 'Canais 4K';
  if (/\b(H\.?265|HEVC)\b/.test(name)) return 'Canais H265';
  if (/\b(FHD|1080P)\b/.test(name)) return 'Canais FHD';
  if (/\b(HD|720P)\b/.test(name)) return 'Canais HD';
  return originalGroup || 'Outros';
}

function transformM3U(rawText) {
  return rawText
    .split('\n')
    .map((line) => {
      if (!line.startsWith('#EXTINF:')) return line;

      const nameMatch = line.match(/,(.*)$/);
      const channelName = nameMatch ? nameMatch[1].trim() : '';
      const groupMatch = line.match(/group-title="([^"]*)"/i);
      const originalGroup = groupMatch ? groupMatch[1] : '';

      const newGroup = detectQualityGroup(channelName, originalGroup);

      if (groupMatch) {
        return line.replace(/group-title="[^"]*"/i, `group-title="${newGroup}"`);
      }
      return line.replace('#EXTINF:', `#EXTINF: group-title="${newGroup}" `);
    })
    .join('\n');
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const path = url.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();

    if (path === 'health') {
      res.writeHead(200);
      return res.end('ok');
    }

    const key = path === '' ? 'default' : path;
    const upstreamUrl = sources.get(key);

    if (!upstreamUrl) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Lista não encontrada.');
    }

    try {
      const now = Date.now();
      const cached = caches.get(key);

      if (!cached || now > cached.expires) {
        const upstream = await fetch(upstreamUrl);
        if (!upstream.ok) throw new Error(`HTTP ${upstream.status}`);
        const text = await upstream.text();
        caches.set(key, { data: transformM3U(text), expires: now + CACHE_TTL_MS });
      }

      res.writeHead(200, {
        'Content-Type': 'audio/x-mpegurl; charset=utf-8',
        'Content-Disposition': `inline; filename="${key}.m3u"`,
      });
      res.end(caches.get(key).data);
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Erro ao processar lista (${key}): ${err.message}`);
    }
  })
  .listen(process.env.PORT || 3000);
