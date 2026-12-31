const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('./server');

const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL9WQAAAABJRU5ErkJggg==';

async function start(storageDir) {
  const server = createServer({ storageDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

test('published poster and image survive a server restart', async () => {
  const storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cosplay-yearbook-test-'));
  let running = await start(storageDir);
  try {
    const response = await fetch(`${running.base}/yearbook/api/posters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '小夜', year: 2027, characters: [{ month: 6, image: pixel }] })
    });
    assert.equal(response.status, 201);
    const published = await response.json();
    assert.match(published.url, /^\/yearbook\/\?p=[0-9a-f]{32}$/);
    await new Promise((resolve) => running.server.close(resolve));

    running = await start(storageDir);
    const poster = await fetch(`${running.base}/yearbook/api/posters/${published.id}`);
    assert.equal(poster.status, 200);
    const saved = await poster.json();
    assert.equal(saved.name, '小夜');
    assert.equal(saved.year, 2027);
    assert.equal(saved.characters[0].month, 6);
    const image = await fetch(`${running.base}${saved.characters[0].url}`);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), Buffer.from(pixel.split(',')[1], 'base64'));
  } finally {
    await new Promise((resolve) => running.server.close(resolve));
    await fs.rm(storageDir, { recursive: true, force: true });
  }
});

test('rejects forged images and invalid months', async () => {
  const storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cosplay-yearbook-test-'));
  const { server, base } = await start(storageDir);
  try {
    for (const character of [
      { month: 13, image: pixel },
      { month: 2, image: 'data:image/png;base64,aGVsbG8=' }
    ]) {
      const response = await fetch(`${base}/yearbook/api/posters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '小夜', year: 2027, characters: [character] })
      });
      assert.equal(response.status, 400);
    }
    assert.deepEqual(await fs.readdir(storageDir).catch(() => []), []);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(storageDir, { recursive: true, force: true });
  }
});
