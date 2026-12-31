let year = 2027;
const characters = [];
let generated = false;
let sharedMode = false;
let publishedUrl = '';
let publishing = false;
let activeId = null;
let posterBlob = null;
let saveImageUrl = null;
let exportVersion = 0;

const $ = (selector) => document.querySelector(selector);
const list = $('#character-list');
const field = $('#bubble-field');
const poster = $('#poster');
const monthCallout = $('#month-callout');
const connector = $('#connector');
const connectorPath = $('#connector-path');
const nameInput = $('#creator-name');
const captionInput = $('#share-caption');
const formMessage = $('#form-message');
let captionEdited = false;
const placeholderSymbols = ['✦', '♡', '✳', '✿', '★', '✧', '❋', '♥', '✴', '✻', '◆'];
const colors = ['#ef8d91', '#ae9cda', '#edac73', '#93b7ad', '#d9a7c5', '#a9a1c9', '#efb4a3', '#c0a0b7'];

$('#poster-year').textContent = String(year);

function layoutFor(count) {
  if (count === 1) return [{ x: 50, y: 56, size: 45 }];
  if (count === 2) return [{ x: 36, y: 52, size: 40 }, { x: 64, y: 63, size: 39 }];
  if (count === 3) return [{ x: 31, y: 48, size: 37 }, { x: 68, y: 48, size: 35 }, { x: 50, y: 71, size: 38 }];
  const curated = [
    [21, 39, 26], [51, 36, 26], [78, 42, 27], [35, 57, 28],
    [66, 60, 31], [17, 69, 25], [48, 78, 26], [81, 76, 24],
    [35, 36, 22], [70, 30, 21], [24, 82, 21], [56, 51, 24],
    [88, 59, 20], [44, 63, 23], [63, 82, 21]
  ];
  if (count <= curated.length) {
    const scale = count > 9 ? .86 : count > 6 ? .97 : 1.18;
    return curated.slice(0, count).map(([x, y, size]) => ({ x, y, size: size * scale }));
  }
  const columns = Math.ceil(Math.sqrt(count * 1.35));
  const rows = Math.ceil(count / columns);
  const size = Math.min(23, 84 / columns, 67 / rows) * 1.13;
  return Array.from({ length: count }, (_, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    return {
      x: 10 + (col + .5) * 80 / columns + Math.sin(index * 2.4) * 2,
      y: 30 + (row + .5) * 57 / rows + Math.cos(index * 2.1) * 2,
      size
    };
  });
}

function renderList() {
  list.replaceChildren();
  $('#image-count').textContent = `${characters.length} 張`;
  for (const character of characters) {
    const row = document.createElement('div');
    row.className = 'character-item';
    const image = document.createElement('img');
    image.src = character.url;
    image.alt = '';
    const info = document.createElement('div');
    info.className = 'character-info';
    const filename = document.createElement('strong');
    filename.textContent = character.file.name;
    const select = document.createElement('select');
    select.setAttribute('aria-label', `${character.file.name} 的預計月份`);
    for (let month = 0; month <= 12; month++) {
      const option = document.createElement('option');
      option.value = String(month);
      option.textContent = month ? `預計 ${month} 月出` : '尚未決定月份';
      select.append(option);
    }
    select.value = String(character.month || 0);
    select.addEventListener('change', () => {
      clearPublished();
      character.month = Number(select.value) || null;
      renderPoster();
    });
    const remove = document.createElement('button');
    remove.className = 'remove-btn';
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `移除 ${character.file.name}`);
    remove.addEventListener('click', () => {
      clearPublished();
      characters.splice(characters.indexOf(character), 1);
      URL.revokeObjectURL(character.url);
      generated = false;
      invalidateExport();
      renderList();
      renderPoster();
    });
    info.append(filename, select);
    row.append(image, info, remove);
    list.append(row);
  }
}

function clearCallout() {
  activeId = null;
  monthCallout.hidden = true;
  connectorPath.setAttribute('d', '');
  field.querySelectorAll('.bubble.active').forEach((bubble) => bubble.classList.remove('active'));
}

function showCallout(bubble, month, id) {
  clearCallout();
  bubble.classList.add('active');
  activeId = id;
  if (!month) return;
  const width = poster.clientWidth;
  const height = poster.clientHeight;
  const bubbleRect = bubble.getBoundingClientRect();
  const posterRect = poster.getBoundingClientRect();
  const centerX = bubbleRect.left - posterRect.left + bubbleRect.width / 2;
  const centerY = bubbleRect.top - posterRect.top + bubbleRect.height / 2;
  const right = centerX < width * .56;
  const labelX = Math.max(8, Math.min(width - 105, centerX + (right ? bubbleRect.width * .35 + 17 : -bubbleRect.width * .35 - 105)));
  const labelY = Math.max(42, Math.min(height - 46, centerY - 31));
  monthCallout.style.left = `${labelX}px`;
  monthCallout.style.top = `${labelY}px`;
  $('#month-callout-text').textContent = `預計 ${month} 月出`;
  monthCallout.hidden = false;
  const startX = centerX + (right ? bubbleRect.width * .42 : -bubbleRect.width * .42);
  const endX = right ? labelX : labelX + monthCallout.offsetWidth;
  const endY = labelY + monthCallout.offsetHeight / 2;
  const bendX = startX + (right ? 13 : -13);
  connector.setAttribute('viewBox', `0 0 ${width} ${height}`);
  connectorPath.setAttribute('d', `M ${startX} ${centerY} L ${bendX} ${centerY} L ${endX} ${endY}`);
}

function renderPoster() {
  clearCallout();
  $('#poster-name').textContent = nameInput.value.trim() || 'YOUR NAME';
  field.replaceChildren();
  const items = characters.length ? characters : placeholderSymbols.map((symbol, index) => ({ symbol, id: `sample-${index}` }));
  const layout = layoutFor(items.length);
  items.forEach((item, index) => {
    const bubble = document.createElement('button');
    bubble.type = 'button';
    bubble.className = 'bubble';
    bubble.style.setProperty('--x', `${layout[index].x}%`);
    bubble.style.setProperty('--y', `${layout[index].y}%`);
    bubble.style.setProperty('--diameter', `${layout[index].size}%`);
    bubble.style.setProperty('--z', String(index + 1));
    bubble.style.setProperty('--duration', `${4 + index % 4}s`);
    bubble.style.setProperty('--delay', `${-(index * .47)}s`);
    bubble.style.setProperty('--bubble-bg', colors[index % colors.length]);
    bubble.setAttribute('aria-label', item.file ? `${item.file.name}${item.month ? `，預計 ${item.month} 月出` : '，月份未定'}` : '示意角色');
    if (item.url) {
      const img = document.createElement('img');
      img.src = item.url;
      img.alt = '';
      bubble.append(img);
    } else {
      const placeholder = document.createElement('span');
      placeholder.className = 'bubble-placeholder';
      placeholder.textContent = item.symbol;
      bubble.append(placeholder);
    }
    bubble.addEventListener('mouseenter', () => showCallout(bubble, item.month, item.id));
    bubble.addEventListener('focus', () => showCallout(bubble, item.month, item.id));
    bubble.addEventListener('click', () => activeId === item.id ? clearCallout() : showCallout(bubble, item.month, item.id));
    bubble.addEventListener('mouseleave', () => { if (activeId === item.id) clearCallout(); });
    field.append(bubble);
  });
  if (generated) preparePoster();
}

function setExportReady(ready) {
  ['#download-btn', '#share-facebook', '#share-instagram'].forEach((selector) => { $(selector).disabled = !ready; });
  $('#publish-btn').disabled = !ready || sharedMode || Boolean(publishedUrl) || publishing;
}

function clearPublished() {
  publishedUrl = '';
  $('#published-result').hidden = true;
  setExportReady(Boolean(posterBlob));
}

function invalidateExport() {
  exportVersion++;
  posterBlob = null;
  setExportReady(false);
}

function addFiles(files) {
  const images = [...files].filter((file) => file.type.startsWith('image/'));
  if (!images.length) { formMessage.textContent = '請選擇圖片檔案。'; return; }
  if (characters.length + images.length > 80) { formMessage.textContent = '每份計畫最多上傳 80 張圖片。'; return; }
  clearPublished();
  images.forEach((file) => characters.push({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file), month: null }));
  generated = false;
  invalidateExport();
  formMessage.textContent = '';
  renderList();
  renderPoster();
}

$('#image-input').addEventListener('change', (event) => {
  addFiles(event.target.files);
  event.target.value = '';
});
const dropzone = $('#dropzone');
['dragenter', 'dragover'].forEach((type) => dropzone.addEventListener(type, (event) => { event.preventDefault(); dropzone.classList.add('dragover'); }));
['dragleave', 'drop'].forEach((type) => dropzone.addEventListener(type, (event) => { event.preventDefault(); dropzone.classList.remove('dragover'); }));
dropzone.addEventListener('drop', (event) => addFiles(event.dataTransfer.files));
nameInput.addEventListener('input', () => { clearPublished(); updateDefaultCaption(); renderPoster(); });
$('#generate-btn').addEventListener('click', () => {
  if (!nameInput.value.trim()) { formMessage.textContent = '先填上你的名字吧。'; nameInput.focus(); return; }
  if (!characters.length) { formMessage.textContent = '先上傳至少一張角色圖片吧。'; $('#image-input').focus(); return; }
  generated = true;
  formMessage.textContent = '正在準備正方形圖片…';
  preparePoster();
  $('#poster').scrollIntoView({ behavior: 'smooth', block: 'center' });
});

function roundedImage(ctx, image, x, y, diameter) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, diameter / 2, 0, Math.PI * 2);
  ctx.clip();
  const scale = Math.max(diameter / image.naturalWidth, diameter / image.naturalHeight);
  const w = image.naturalWidth * scale;
  const h = image.naturalHeight * scale;
  ctx.drawImage(image, x - w / 2, y - h / 2, w, h);
  ctx.restore();
  ctx.strokeStyle = '#fff9';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(x, y, diameter / 2, 0, Math.PI * 2);
  ctx.stroke();
}

async function createPosterBlob() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1200;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(360, 270, 80, 640, 600, 1000);
  gradient.addColorStop(0, '#fce0df');
  gradient.addColorStop(.55, '#f4d9e7');
  gradient.addColorStop(1, '#dcb8e1');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1200, 1200);
  ctx.strokeStyle = '#ffffff99';
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, 1156, 1156);
  ctx.fillStyle = '#4b324c';
  ctx.font = '700 18px "DM Sans", sans-serif';
  ctx.fillText('MY COSPLAY PLAN', 62, 82);
  ctx.fillStyle = '#e45e49';
  ctx.textAlign = 'right';
  ctx.font = '800 65px "DM Sans", sans-serif';
  ctx.fillText(String(year), 1109, 109);
  ctx.font = '700 24px "Noto Sans TC", sans-serif';
  ctx.fillText('年', 1140, 102);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#4b324c';
  ctx.font = '800 105px "Noto Sans TC", sans-serif';
  ctx.fillText(nameInput.value.trim().toUpperCase(), 92, 214, 1000);
  ctx.font = '700 31px "Noto Sans TC", sans-serif';
  ctx.fillText('角色預告', 98, 270);
  ctx.fillStyle = '#f46c50';
  ctx.font = '32px sans-serif';
  ctx.fillText('✳', 252, 268);
  const layout = layoutFor(characters.length);
  await Promise.all(characters.map((item, index) => new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ image, item, position: layout[index], index });
    image.onerror = () => resolve(null);
    image.src = item.url;
  }))).then((loaded) => {
    loaded.filter(Boolean).forEach(({ image, item, position }) => {
      const x = position.x * 12;
      const y = position.y * 12;
      const diameter = position.size * 12;
      roundedImage(ctx, image, x, y, diameter);
      if (item.month) {
        const text = `預計 ${item.month} 月出`;
        ctx.font = '700 22px "Noto Sans TC", sans-serif';
        const chipWidth = ctx.measureText(text).width + 28;
        const chipX = Math.min(1160 - chipWidth, x + diameter * .2);
        const chipY = Math.min(1088, y + diameter * .31);
        ctx.strokeStyle = '#4b304c';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x + diameter * .34, y + diameter * .2);
        ctx.lineTo(chipX + 4, chipY + 18);
        ctx.stroke();
        ctx.fillStyle = '#fffaf2';
        ctx.fillRect(chipX, chipY, chipWidth, 39);
        ctx.fillStyle = '#49314a';
        ctx.fillText(text, chipX + 14, chipY + 27);
      }
    });
  });
  ctx.fillStyle = '#4b324c';
  ctx.font = '700 16px "DM Sans", sans-serif';
  ctx.fillText("THE CHARACTERS I'LL BECOME", 62, 1145);
  ctx.textAlign = 'right';
  ctx.font = '700 19px "Noto Sans TC", sans-serif';
  ctx.fillText('✳ 日籬雨工作室', 1138, 1145);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('PNG 產生失敗')), 'image/png'));
}

async function preparePoster() {
  invalidateExport();
  const version = exportVersion;
  try {
    const blob = await createPosterBlob();
    if (version !== exportVersion || !generated) return;
    posterBlob = blob;
    setExportReady(true);
    formMessage.textContent = '完成！可以下載圖片，或分享至 Facebook／Instagram。';
  } catch {
    if (version === exportVersion) formMessage.textContent = '圖片產生失敗，請換張圖片再試一次。';
  }
}

function posterFilename() {
  return `${nameInput.value.trim().replace(/[\\/:*?"<>|]/g, '_')}-${year}-cosplay-plan.png`;
}

function downloadPoster() {
  if (!posterBlob) return;
  if (/\bLine\/\d/i.test(navigator.userAgent)) {
    showSaveImageDialog();
    return;
  }
  const link = document.createElement('a');
  const url = URL.createObjectURL(posterBlob);
  link.download = posterFilename();
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function showSaveImageDialog() {
  if (!posterBlob) return;
  if (saveImageUrl) URL.revokeObjectURL(saveImageUrl);
  saveImageUrl = URL.createObjectURL(posterBlob);
  $('#save-image-preview').src = saveImageUrl;
  $('#save-image-instructions').textContent = publishedUrl
    ? '在 LINE 裡請長按圖片儲存。若無法儲存，可用 LINE 選單在 Safari 或 Chrome 開啟這份已發布的計畫，再下載圖片。'
    : '在 LINE 裡請長按圖片儲存。若無法儲存，請先關閉預覽並發布計畫、取得專屬網址，再到 Safari 或 Chrome 開啟；尚未發布的照片不會自動轉到其他瀏覽器。';
  $('#save-image-message').textContent = '';
  const canShareFile = typeof File !== 'undefined' && navigator.share && navigator.canShare?.({ files: [new File([posterBlob], posterFilename(), { type: 'image/png' })] });
  $('#share-save-image').disabled = !canShareFile;
  $('#save-image-dialog').hidden = false;
  document.body.classList.add('save-image-open');
  $('#close-save-image').focus();
}

function closeSaveImageDialog() {
  $('#save-image-dialog').hidden = true;
  document.body.classList.remove('save-image-open');
  $('#save-image-preview').removeAttribute('src');
  if (saveImageUrl) URL.revokeObjectURL(saveImageUrl);
  saveImageUrl = null;
  $('#download-btn').focus();
}

$('#close-save-image').addEventListener('click', closeSaveImageDialog);
$('#save-image-dialog').addEventListener('click', (event) => {
  if (event.target.id === 'save-image-dialog') closeSaveImageDialog();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !$('#save-image-dialog').hidden) closeSaveImageDialog();
});
$('#share-save-image').addEventListener('click', async () => {
  if (!posterBlob || !navigator.share) return;
  const file = new File([posterBlob], posterFilename(), { type: 'image/png' });
  try {
    await navigator.share({ files: [file], title: `${nameInput.value.trim()} 的 ${year} Cosplay 角色計畫` });
  } catch (error) {
    if (error.name !== 'AbortError') $('#save-image-message').textContent = '無法開啟系統分享，請長按圖片儲存，或改用外部瀏覽器。';
  }
});

function defaultCaption() {
  const name = nameInput.value.trim();
  return `${name ? `${name} 的` : '我的'} ${year} 年 Cosplay 角色計畫出爐了！✨\n一起期待這些角色登場吧。#Cosplay #${year}角色計畫`;
}

function updateDefaultCaption() {
  if (!captionEdited) captionInput.value = defaultCaption();
}

function shareText() {
  const caption = captionInput.value.trim();
  return publishedUrl && !caption.includes(publishedUrl) ? `${caption}\n${publishedUrl}`.trim() : caption;
}

async function copyCaption() {
  try {
    await navigator.clipboard.writeText(shareText());
    $('#share-message').textContent = '分享文案已複製，可以貼到貼文中。';
    return true;
  } catch {
    captionInput.focus();
    captionInput.select();
    $('#share-message').textContent = '請複製已選取的分享文案。';
    return false;
  }
}

async function sharePoster(platform) {
  if (!posterBlob) return;
  const target = platform === 'facebook' ? 'Facebook' : 'Instagram';
  const file = new File([posterBlob], posterFilename(), { type: 'image/png' });
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    $('#share-message').textContent = `請在系統分享選單選擇 ${target}；部分 App 可能不接收文案。`;
    try {
      await navigator.share({ files: [file], title: `${nameInput.value.trim()} 的 ${year} Cosplay 角色計畫`, text: shareText() });
    } catch (error) {
      if (error.name !== 'AbortError') $('#share-message').textContent = '分享未完成；可下載圖片並複製文案後上傳。';
    }
    return;
  }
  if (/\bLine\/\d/i.test(navigator.userAgent)) {
    showSaveImageDialog();
    $('#save-image-message').textContent = `先儲存圖片，再到 ${target} 上傳；分享文案可回頁面複製。`;
    return;
  }
  downloadPoster();
  window.open(platform === 'facebook' ? 'https://www.facebook.com/' : 'https://www.instagram.com/', '_blank', 'noopener,noreferrer');
  const copied = await copyCaption();
  $('#share-message').textContent = copied
    ? `已下載圖片並複製文案，請到 ${target} 貼上後發布。`
    : `已下載圖片；請複製已選取的文案，再到 ${target} 發布。`;
}

captionInput.addEventListener('input', () => { captionEdited = true; });
$('#copy-caption').addEventListener('click', copyCaption);
$('#download-btn').addEventListener('click', downloadPoster);
$('#share-facebook').addEventListener('click', () => sharePoster('facebook'));
$('#share-instagram').addEventListener('click', () => sharePoster('instagram'));
window.addEventListener('resize', clearCallout);
window.addEventListener('beforeunload', () => {
  characters.forEach((item) => URL.revokeObjectURL(item.url));
  if (saveImageUrl) URL.revokeObjectURL(saveImageUrl);
});
renderPoster();
updateDefaultCaption();

function imageAsJpeg(item) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, 1300 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) { reject(new Error('無法處理圖片。')); return; }
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      let data = canvas.toDataURL('image/jpeg', .82);
      while (data.length > 2_600_000 && canvas.width > 320 && canvas.height > 320) {
        canvas.width = Math.round(canvas.width * .75);
        canvas.height = Math.round(canvas.height * .75);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        data = canvas.toDataURL('image/jpeg', .75);
      }
      if (data.length > 2_800_000) reject(new Error('有圖片過大，請換一張較小的圖片。'));
      else resolve(data);
    };
    image.onerror = () => reject(new Error('有圖片無法讀取，請換一張圖片。'));
    image.src = item.url;
  });
}

function showPublishedUrl(url) {
  publishedUrl = url;
  $('#published-url').value = url;
  $('#visit-published').href = url;
  $('#published-result').hidden = false;
  setExportReady(Boolean(posterBlob));
}

$('#publish-btn').addEventListener('click', async () => {
  if (!posterBlob || publishing || publishedUrl) return;
  publishing = true;
  setExportReady(true);
  formMessage.textContent = '正在上傳圖片並建立專屬網址…';
  try {
    const payload = { name: nameInput.value.trim(), year, characters: [] };
    for (const item of characters) payload.characters.push({ month: item.month, image: await imageAsJpeg(item) });
    const response = await fetch('/yearbook/api/posters', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '發布失敗，請稍後再試。');
    showPublishedUrl(new URL(result.url, location.origin).href);
    formMessage.textContent = '發布成功！複製專屬網址即可分享。';
  } catch (error) {
    formMessage.textContent = error.message || '發布失敗，請稍後再試。';
  } finally {
    publishing = false;
    setExportReady(Boolean(posterBlob));
  }
});

$('#copy-url').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(publishedUrl);
    $('#published-message').textContent = '網址已複製。';
  } catch {
    $('#published-url').select();
    $('#published-message').textContent = '請選取並複製上方網址。';
  }
});

async function loadPublished(id) {
  sharedMode = true;
  document.body.classList.add('shared-mode');
  $('#preview-title').textContent = '正在載入角色計畫…';
  try {
    const response = await fetch(`/yearbook/api/posters/${encodeURIComponent(id)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '找不到這份角色計畫。');
    nameInput.value = data.name;
    year = data.year;
    updateDefaultCaption();
    $('#poster-year').textContent = String(year);
    for (const [index, item] of data.characters.entries()) {
      characters.push({ id: String(index), file: { name: `角色 ${index + 1}` }, url: item.url, month: item.month });
    }
    $('#preview-title').textContent = `${data.name} 的角色計畫`;
    renderPoster();
    generated = true;
    await preparePoster();
    showPublishedUrl(location.href);
    $('#published-message').textContent = '分享這個網址，其他人也能看到這份計畫。';
  } catch (error) {
    $('#preview-title').textContent = '無法開啟角色計畫';
    $('#share-message').textContent = error.message || '請檢查網址後再試。';
  }
}

const publishedId = new URLSearchParams(location.search).get('p');
if (publishedId) loadPublished(publishedId);
