import http from 'node:http';
import fs from 'node:fs';

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutos
const STREAM_EXT = process.env.STREAM_EXT || 'ts'; // 'ts' ou 'm3u8'

const QUALITY_ALIASES = {
  '4K': ['4K', 'UHD', '2160P'],
  H265: ['H\\.?265', 'HEVC'],
  FHD: ['FHD', '1080P'],
  HD: ['HD', '720P'],
};

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Carrega EXCLUDE_CATEGORIES (verifica apenas nomes de pastas/categorias)
const EXCLUDE_CATEGORIES = (process.env.EXCLUDE_CATEGORIES || '')
  .split(',')
  .map((term) => term.trim().toUpperCase())
  .filter(Boolean);

// Carrega INCLUDE_GROUPS na ordem exata configurada (padrão: 4K, H265, FHD, HD)
function loadIncludeRules() {
  const raw = process.env.INCLUDE_GROUPS || '4K,H265,FHD,HD';
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((label) => {
      const upper = label.toUpperCase();
      const isQualityDefault = Object.hasOwn(QUALITY_ALIASES, upper);
      const patterns = isQualityDefault ? QUALITY_ALIASES[upper] : [escapeRegex(upper)];
      return {
        groupName: `Canais ${label}`,
        isQualityDefault,
        regex: new RegExp(`\\b(?:${patterns.join('|')})\\b`, 'i'),
      };
    });
}

const INCLUDE_RULES = loadIncludeRules();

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

function isCategoryExcluded(categoryName) {
  if (EXCLUDE_CATEGORIES.length === 0 || !categoryName) return false;
  const upper = String(categoryName).toUpperCase();
  return EXCLUDE_CATEGORIES.some((term) => upper.includes(term));
}

// Avalia primeiro os termos customizados (ex.: CHAPECO) e depois as qualidades padrão
function matchIncludeRule(channelName) {
  for (const rule of INCLUDE_RULES) {
    if (!rule.isQualityDefault && rule.regex.test(channelName)) {
      return rule;
    }
  }
  for (const rule of INCLUDE_RULES) {
    if (rule.isQualityDefault && rule.regex.test(channelName)) {
      return rule;
    }
  }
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
  const baseApi = `${src.origin}/player_api.php?username=${encodeURIComponent(src.username)}&password=${encodeURIComponent(src.password)}`;

  const [categories, streams] = await Promise.all([
    EXCLUDE_CATEGORIES.length > 0
      ? fetchJson(`${baseApi}&action=get_live_categories`).catch(() => [])
      : Promise.resolve([]),
    fetchJson(`${baseApi}&action=get_live_streams`),
  ]);

  if (!Array.isArray(streams)) {
    throw new Error('Resposta inválida de get_live_streams (credenciais inválidas ou bloqueio).');
  }

  // Mapeia IDs das pastas excluídas para descarte em O(1)
  const excludedCategoryIds = new Set();
  if (Array.isArray(categories)) {
    for (const cat of categories) {
      if (isCategoryExcluded(cat.category_name)) {
        excludedCategoryIds.add(String(cat.category_id));
      }
    }
  }

  const buckets = new Map(INCLUDE_RULES.map((r) => [r.groupName, []]));

  for (const ch of streams) {
    const name = String(ch.name || '').replace(/[\r\n]+/g, ' ').trim();
    if (!name) continue;

    // 1º: Verifica se o canal bate no INCLUDE_GROUPS
    const matchedRule = matchIncludeRule(name);
    if (!matchedRule) continue;

    // 2º: Grupos de qualidade padrão respeitam EXCLUDE_CATEGORIES; termos customizados (ex.: CHAPECO) resgatam o canal
    if (matchedRule.isQualityDefault && excludedCategoryIds.has(String(ch.category_id))) {
      continue;
    }

    buckets.get(matchedRule.groupName).push({
      name,
      tvgId: escapeAttr(ch.epg_channel_id),
      tvgLogo: escapeAttr(ch.stream_icon),
      streamId: ch.stream_id,
    });
  }

  const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
  const encodedUser = encodeURIComponent(src.username);
  const encodedPass = encodeURIComponent(src.password);

  const tempFile = `${cacheFile}.tmp`;
  const out = fs.createWriteStream(tempFile);

  out.write('#EXTM3U\n');

  for (const rule of INCLUDE_RULES) {
    const items = buckets.get(rule.groupName);
    items.sort((a, b) => collator.compare(a.name, b.name));

    for (const ch of items) {
      const streamUrl = `${src.origin}/live/${encodedUser}/${encodedPass}/${ch.streamId}.${STREAM_EXT}`;
      out.write(
        `#EXTINF:-1 tvg-id="${ch.tvgId}" tvg-name="${escapeAttr(ch.name)}" tvg-logo="${ch.tvgLogo}" group-title="${escapeAttr(rule.groupName)}",${ch.name}\n${streamUrl}\n`
      );
    }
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
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('ok');
  }

  const key = path === '' ? 'default' : path;
  const src = sources.get(key);

  if (!src) {
    if (path === '') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('ok');
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not found.');
  }

  const forceRefresh = url.searchParams.get('refresh') === '1';
  const cacheFile = `/tmp/m3u_cache_${key}.m3u`;

  try {
    if (forceRefresh || !isCacheValid(cacheFile)) {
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
  console.log(`Server listening on 0.0.0.0:${PORT} | Fontes carregadas: ${sources.size}`);
});
