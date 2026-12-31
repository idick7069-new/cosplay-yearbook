const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_BODY_BYTES = 30 * 1024 * 1024;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_IMAGES = 80;
const POSTER_ID = /^[0-9a-f]{32}$/;
const staticFiles = {
  '/yearbook/': ['index.html', 'text/html; charset=utf-8'],
  '/yearbook/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/yearbook/script.js': ['script.js', 'text/javascript; charset=utf-8'],
  '/yearbook/styles.css': ['styles.css', 'text/css; charset=utf-8']
};

function problem(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function sendJson(response, status, data) {
  const body = JSON.stringify(data);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(body);
}

async function readBody(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw problem(413, '發布資料超過大小限制。');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw problem(400, '發布資料格式不正確。');
  }
}

function decodeImage(dataUrl) {
  if (typeof dataUrl !== 'string') throw problem(400, '圖片資料不正確。');
  const match = /^data:(image\/png|image\/jpeg|image\/webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) throw problem(400, '只接受 PNG、JPEG 或 WebP 圖片。');
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw problem(413, '單張圖片不可超過 2 MB。');
  const type = match[1];
  const valid = type === 'image/png'
    ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : type === 'image/jpeg'
      ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (!valid) throw problem(400, '圖片內容與格式不符。');
  return { bytes, extension: { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[type], type };
}

function parsePoster(input) {
  if (!input || typeof input !== 'object') throw problem(400, '缺少角色計畫。');
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || Array.from(name).length > 30) throw problem(400, '名字須為 1 到 30 個字。');
  if (!Number.isInteger(input.year) || input.year < 2020 || input.year > 2100) throw problem(400, '年份不正確。');
  if (!Array.isArray(input.characters) || !input.characters.length || input.characters.length > MAX_IMAGES) {
    throw problem(400, `請上傳 1 到 ${MAX_IMAGES} 張圖片。`);
  }
  const characters = input.characters.map((item) => {
    const month = item?.month == null ? null : Number(item.month);
    if (month !== null && (!Number.isInteger(month) || month < 1 || month > 12)) throw problem(400, '月份不正確。');
    return { month, image: decodeImage(item?.image) };
  });
  return { name, year: input.year, characters };
}

async function savePoster(storageDir, poster) {
  await fs.mkdir(storageDir, { recursive: true, mode: 0o750 });
  const staging = await fs.mkdtemp(path.join(storageDir, '.pending-'));
  const id = crypto.randomBytes(16).toString('hex');
  try {
    const images = [];
    for (const [index, character] of poster.characters.entries()) {
      const filename = `${index}.${character.image.extension}`;
      await fs.writeFile(path.join(staging, filename), character.image.bytes, { mode: 0o640 });
      images.push({ filename, type: character.image.type, month: character.month });
    }
    await fs.writeFile(path.join(staging, 'poster.json'), JSON.stringify({
      name: poster.name, year: poster.year, images, createdAt: new Date().toISOString()
    }), { mode: 0o640 });
    await fs.rename(staging, path.join(storageDir, id));
    return id;
  } catch (error) {
    await fs.rm(staging, { recursive: true, force: true });
    throw error;
  }
}

async function loadPoster(storageDir, id) {
  if (!POSTER_ID.test(id)) throw problem(404, '找不到這份角色計畫。');
  try {
    return JSON.parse(await fs.readFile(path.join(storageDir, id, 'poster.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') throw problem(404, '找不到這份角色計畫。');
    throw error;
  }
}

function createServer({ storageDir = path.join(__dirname, '.data') } = {}) {
  const postsByAddress = new Map();
  return http.createServer(async (request, response) => {
    try {
      const pathname = new URL(request.url, 'http://localhost').pathname;
      if (request.method === 'GET' && pathname === '/yearbook/api/health') {
        sendJson(response, 200, { ok: true });
        return;
      }
      if (request.method === 'POST' && pathname === '/yearbook/api/posters') {
        if (!request.headers['content-type']?.startsWith('application/json')) throw problem(415, '請使用 JSON 發布。');
        const address = request.headers['x-real-ip'] || request.socket.remoteAddress;
        const recent = (postsByAddress.get(address) || []).filter((time) => Date.now() - time < 3600000);
        if (recent.length >= 10) throw problem(429, '發布太頻繁，請稍後再試。');
        const poster = parsePoster(await readBody(request));
        const id = await savePoster(storageDir, poster);
        recent.push(Date.now());
        postsByAddress.set(address, recent);
        sendJson(response, 201, { id, url: `/yearbook/?p=${id}` });
        return;
      }
      const posterMatch = /^\/yearbook\/api\/posters\/([0-9a-f]{32})$/.exec(pathname);
      if (request.method === 'GET' && posterMatch) {
        const id = posterMatch[1];
        const poster = await loadPoster(storageDir, id);
        sendJson(response, 200, {
          name: poster.name,
          year: poster.year,
          characters: poster.images.map((image) => ({
            month: image.month,
            url: `/yearbook/api/images/${id}/${image.filename}`
          }))
        });
        return;
      }
      const imageMatch = /^\/yearbook\/api\/images\/([0-9a-f]{32})\/(\d+)\.(png|jpg|webp)$/.exec(pathname);
      if (request.method === 'GET' && imageMatch) {
        const [, id, index, extension] = imageMatch;
        const poster = await loadPoster(storageDir, id);
        const image = poster.images[Number(index)];
        if (!image || image.filename !== `${index}.${extension}`) throw problem(404, '找不到圖片。');
        const bytes = await fs.readFile(path.join(storageDir, id, image.filename));
        response.writeHead(200, {
          'Content-Type': image.type,
          'Cache-Control': 'public, max-age=86400',
          'X-Content-Type-Options': 'nosniff'
        });
        response.end(bytes);
        return;
      }
      if (request.method === 'GET' && staticFiles[pathname]) {
        const [filename, type] = staticFiles[pathname];
        const bytes = await fs.readFile(path.join(__dirname, filename));
        response.writeHead(200, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' });
        response.end(bytes);
        return;
      }
      throw problem(404, '找不到頁面。');
    } catch (error) {
      sendJson(response, error.status || 500, { error: error.status ? error.message : '伺服器暫時無法處理，請稍後再試。' });
      if (!error.status) console.error(error);
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8097);
  const storageDir = process.env.DATA_DIR || path.join(__dirname, '.data');
  createServer({ storageDir }).listen(port, '127.0.0.1', () => console.log(`Yearbook listening on 127.0.0.1:${port}`));
}

module.exports = { createServer };
