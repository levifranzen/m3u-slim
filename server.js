import http from 'node:http';

const SOURCE_M3U = process.env.SOURCE_M3U; // URL da sua lista original
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutos em RAM
let cache = { data: null, expires: 0 };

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
    if (req.url === '/health') {
      res.writeHead(200);
      return res.end('ok');
    }

    try {
      const now = Date.now();
      if (!cache.data || now > cache.expires) {
        const upstream = await fetch(SOURCE_M3U);
        if (!upstream.ok) throw new Error(`HTTP ${upstream.status}`);
        const text = await upstream.text();
        cache = { data: transformM3U(text), expires: now + CACHE_TTL_MS };
      }

      res.writeHead(200, {
        'Content-Type': 'audio/x-mpegurl; charset=utf-8',
        'Content-Disposition': 'inline; filename="playlist.m3u"',
      });
      res.end(cache.data);
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'text/plain' });
      res.end(`Erro ao processar lista: ${err.message}`);
    }
  })
  .listen(process.env.PORT || 3000);
