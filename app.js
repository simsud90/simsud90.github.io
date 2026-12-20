import { videos } from './videos.js';

const $ = (id) => document.getElementById(id);
const pages = ['home', 'videos', 'draw'];
const canvas = $('canvas');
const ctx = canvas.getContext('2d');
// A fixed backing canvas keeps pictures intact across rotation and resizing.
canvas.width = 2048;
canvas.height = 1536;
let color = '#e88779', brushSize = 16, erasing = false;
const pointers = new Map();
let dirty = false, saveTimer, restoring = true;
const storageKey = 'little-play-drawing-v1';
const palette = [
  ['Coral', '#e88779'], ['Yellow', '#e8b94b'], ['Green', '#79a782'],
  ['Blue', '#79aad0'], ['Purple', '#ac92be'], ['Charcoal', '#46514b'],
];

function announce(message) { $('drawing-status').textContent = message; }
function persistDrawing() {
  clearTimeout(saveTimer);
  if (!dirty || restoring || pointers.size) return;
  try { localStorage.setItem(storageKey, canvas.toDataURL('image/png')); dirty = false; }
  catch { announce('This device could not remember the picture. Keep this page open to retain it.'); }
}
function scheduleSave() { dirty = true; clearTimeout(saveTimer); saveTimer = setTimeout(persistDrawing, 600); }
function endGesture(event) {
  if (!pointers.has(event.pointerId)) return;
  pointers.delete(event.pointerId);
  if (!pointers.size) scheduleSave();
}
function endAllGestures() {
  const hadPointers = pointers.size > 0;
  for (const id of pointers.keys()) { if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id); }
  pointers.clear();
  if (hadPointers) scheduleSave();
}
function route() {
  endAllGestures();
  if ($('player').open) closePlayer();
  if ($('delete-dialog').open) $('delete-dialog').close();
  if ($('clear-dialog').open) $('clear-dialog').close();
  const requested = location.hash.slice(1);
  const active = pages.includes(requested) ? requested : 'home';
  for (const page of pages) $(page).hidden = page !== active;
  document.title = `${active === 'draw' ? 'Let’s draw' : active === 'videos' ? 'Let’s watch' : 'Little Play'} • Little Play`;
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
route();

async function requestFullscreen(element) {
  try {
    if (element.requestFullscreen) await element.requestFullscreen();
    else if (element.webkitRequestFullscreen) element.webkitRequestFullscreen();
  } catch { /* The viewport-filling player remains available when fullscreen is denied. */ }
}

export function youtubeId(value) {
  if (typeof value !== 'string') return null;
  const input = value.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(input)) return input;
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const host = url.hostname.toLowerCase();
    let id;
    if (host === 'youtu.be' || host === 'www.youtu.be') id = url.pathname.split('/')[1];
    else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'].includes(host)) {
      id = url.pathname === '/watch' ? url.searchParams.get('v') : ['embed', 'shorts', 'live'].includes(url.pathname.split('/')[1]) ? url.pathname.split('/')[2] : null;
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : null;
  } catch { return null; }
}
function openPlayer(video, id) {
  const iframe = document.createElement('iframe');
  iframe.title = video.title;
  iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  iframe.allowFullscreen = true;
  iframe.referrerPolicy = 'strict-origin-when-cross-origin';
  iframe.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&fs=1`;
  $('player-title').textContent = video.title;
  $('player-frame').replaceChildren(iframe);
  $('player').showModal();
  if (!document.fullscreenElement) requestFullscreen($('player'));
}
function exitPlayerFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {
    $('video-status').textContent = 'Could not leave fullscreen. Use your browser\u2019s fullscreen control.';
  });
}
function closePlayer() {
  $('player-frame').replaceChildren(); // Remove the iframe to stop sound immediately.
  if ($('player').open) $('player').close();
  exitPlayerFullscreen();
}
$('close-player').addEventListener('click', closePlayer);
$('player').addEventListener('cancel', (event) => { event.preventDefault(); closePlayer(); });
$('player').addEventListener('close', () => $('player-frame').replaceChildren());
$('player-fullscreen').addEventListener('click', () => {
  if (document.fullscreenElement) exitPlayerFullscreen();
  else requestFullscreen($('player'));
});
const libraryKey = 'little-play-videos-v1';
let library = { added: [], removed: [] };
let libraryAvailable = true;
let pendingDelete;
let savedLibrary;
try {
  savedLibrary = localStorage.getItem(libraryKey);
  if (savedLibrary !== null) {
    const parsed = JSON.parse(savedLibrary);
    if (!parsed || !Array.isArray(parsed.added) || !Array.isArray(parsed.removed) ||
        !parsed.added.every(video => video && typeof video.title === 'string' && youtubeId(video.url)) ||
        !parsed.removed.every(id => typeof id === 'string' && youtubeId(id) === id)) {
      throw new Error('Invalid video library');
    }
    library = parsed;
  }
} catch {
  libraryAvailable = false;
  for (const id of ['export-urls', 'import-urls']) {
    if ($(id)) $(id).disabled = true;
  }
  $('library-status').textContent = 'The saved video library could not be loaded. Video changes are disabled to protect it. Check this site\u2019s device storage and reload.';
}
function saveLibrary(next) {
  if (!libraryAvailable) return false;
  try {
    // A tab opened before another tab saved links must not overwrite those changes.
    if (localStorage.getItem(libraryKey) !== savedLibrary) {
      $('library-status').textContent = 'The saved library has changed. Reload before editing. You can export the links shown here first.';
      return false;
    }
    const serialized = JSON.stringify(next);
    localStorage.setItem(libraryKey, serialized);
    savedLibrary = serialized;
  } catch {
    $('library-status').textContent = 'Could not save video changes on this device. Check available storage and browser permissions, then try again.';
    return false;
  }
  library = next;
  return true;
}
function askToDelete(video, id) {
  if (!libraryAvailable || $('delete-dialog').open) return;
  pendingDelete = id;
  $('delete-name').textContent = video.title || 'A little video';
  $('delete-dialog').showModal();
}
$('cancel-delete').addEventListener('click', () => $('delete-dialog').close());
$('confirm-delete').addEventListener('click', () => {
  const next = {
    added: library.added.filter(video => youtubeId(video.url) !== pendingDelete),
    removed: [...new Set([...library.removed, pendingDelete])],
  };
  if (!saveLibrary(next)) return;
  $('delete-dialog').close();
  renderVideos();
  $('library-status').textContent = 'Video removed from this device.';
  $('video-url').focus();
});
function currentVideos() {
  const addedIds = new Set(library.added.map(video => youtubeId(video.url)));
  const removedIds = new Set(library.removed);
  return [...videos.filter(video => !addedIds.has(youtubeId(video.url))), ...library.added]
    .filter(video => !removedIds.has(youtubeId(video.url)));
}

// Validate the whole batch before saving, including duplicates within the file.
function addVideos(entries) {
  const existing = new Set(currentVideos().map(video => youtubeId(video.url)));
  const additions = new Map();
  let duplicates = 0, invalid = 0;
  for (const entry of entries) {
    const id = youtubeId(typeof entry === 'string' ? entry : entry?.url);
    if (!id) { invalid++; continue; }
    if (existing.has(id) || additions.has(id)) { duplicates++; continue; }
    const original = videos.find(video => youtubeId(video.url) === id);
    const name = typeof entry.title === 'string' ? entry.title.trim().slice(0, 120) : '';
    additions.set(id, { title: name || original?.title || 'A little video', url: `https://youtu.be/${id}` });
  }
  if (additions.size) {
    const next = {
      added: [...library.added.filter(video => !additions.has(youtubeId(video.url))), ...additions.values()],
      removed: library.removed.filter(id => !additions.has(id)),
    };
    if (!saveLibrary(next)) return null;
    renderVideos();
  }
  return { added: additions.size, duplicates, invalid };
}

$('add-video').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!libraryAvailable) return;
  const result = addVideos([{ url: $('video-url').value, title: $('video-name').value }]);
  if (!result) return;
  if (result.invalid) { $('library-status').textContent = 'Paste a valid YouTube link or video ID.'; return; }
  if (result.duplicates) { $('library-status').textContent = 'That video is already in your library.'; return; }
  $('add-video').reset();
  $('library-status').textContent = 'Video added and saved on this device.';
});

function exportUrls() {
  const entries = currentVideos()
    .filter(video => youtubeId(video.url))
    .map(({ url, title }) => ({ url, title }));
  return JSON.stringify(entries, null, 2);
}
// The previous cached page has no backup controls. Its library must still load.
$('export-urls')?.addEventListener('click', () => {
  if (!libraryAvailable) return;
  const file = new Blob([exportUrls()], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'little-play-videos.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
});

function importUrls(text) {
  const input = text.trim();
  let entries;
  if (input.startsWith('[') || input.startsWith('{')) {
    try { entries = JSON.parse(input); } catch { /* Report malformed backups below. */ }
  } else {
    entries = input.split(/\r?\n/).filter(line => line.trim());
  }
  if (!Array.isArray(entries)) {
    $('library-status').textContent = 'Invalid backup. Choose a Little Play JSON file or a text file with one link per line.';
    return;
  }
  const result = addVideos(entries);
  if (!result) return;
  const { added, duplicates, invalid } = result;
  $('library-status').textContent = `Imported ${added} video${added === 1 ? '' : 's'}.` +
    (duplicates ? ` Skipped ${duplicates} duplicate${duplicates === 1 ? '' : 's'}.` : '') +
    (invalid ? ` Skipped ${invalid} invalid link${invalid === 1 ? '' : 's'}.` : '');
}
$('import-urls')?.addEventListener('click', () => $('url-file').click());
$('url-file')?.addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file || !libraryAvailable) return;
  event.target.value = '';
  let text;
  try { text = await file.text(); }
  catch {
    $('library-status').textContent = 'Could not read that file. Please choose another one.';
    return;
  }
  importUrls(text);
  $('library-status').scrollIntoView({ block: 'nearest' });
});

let invalidVideos = 0;
const cancelVideoHolds = new Set();
function renderVideos() {
  for (const cancel of cancelVideoHolds) cancel();
  cancelVideoHolds.clear();
  $('video-grid').replaceChildren();
  invalidVideos = 0;
  for (const video of currentVideos()) {
  const id = youtubeId(video.url);
  if (!id) { invalidVideos++; continue; }
  const button = document.createElement('button');
  button.className = 'video-card';
  button.setAttribute('aria-label', `Watch ${video.title}`);
  const art = document.createElement('span');
  art.className = 'video-art';
  art.style.setProperty('--tile', /^#[0-9a-f]{6}$/i.test(video.color || '') ? video.color : '#e7eddc');
  const emoji = document.createElement('span');
  emoji.className = 'video-emoji'; emoji.textContent = video.emoji || '🎬'; emoji.setAttribute('aria-hidden', 'true');
  const thumbnail = document.createElement('img');
  thumbnail.className = 'video-thumbnail';
  thumbnail.alt = '';
  thumbnail.loading = 'lazy';
  thumbnail.decoding = 'async';
  thumbnail.referrerPolicy = 'no-referrer';
  thumbnail.addEventListener('error', () => { thumbnail.hidden = true; });
  thumbnail.src = 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
  const play = document.createElement('span');
  play.className = 'video-play'; play.textContent = '▶'; play.setAttribute('aria-hidden', 'true');
  art.append(emoji, thumbnail, play);
  const caption = document.createElement('span');
  caption.className = 'video-caption'; caption.textContent = video.title || 'A little video';
  const subtitle = document.createElement('small'); subtitle.textContent = video.subtitle || 'Tap to watch';
  caption.append(subtitle); button.append(art, caption);
  let holdTimer, holdPointer, startX, startY, suppressClick = false;
  function cancelHold() { clearTimeout(holdTimer); holdPointer = undefined; }
  cancelVideoHolds.add(cancelHold);
  button.addEventListener('pointerdown', (event) => {
    cancelHold();
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    holdPointer = event.pointerId;
    startX = event.clientX; startY = event.clientY;
    holdTimer = setTimeout(() => {
      cancelHold();
      suppressClick = true;
      askToDelete(video, id);
    }, 650);
  });
  button.addEventListener('pointermove', (event) => {
    if (event.pointerId === holdPointer && Math.hypot(event.clientX - startX, event.clientY - startY) > 12) {
      suppressClick = true;
      cancelHold();
    }
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture']) {
    button.addEventListener(type, cancelHold);
  }
  button.addEventListener('contextmenu', (event) => event.preventDefault());
  button.addEventListener('keydown', (event) => {
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); askToDelete(video, id); }
  });
  button.setAttribute('aria-description', 'Hold to remove. With a keyboard, press Delete to remove.');
  button.addEventListener('click', (event) => {
    if (suppressClick && event.detail !== 0) { suppressClick = false; return; }
    openPlayer(video, id);
  });
  $('video-grid').append(button);
  }
  videoStatus();
}
function videoStatus() {
  $('video-status').textContent = !navigator.onLine ? 'Videos need an internet connection. You can still draw!' : !$('video-grid').children.length ? 'Your little library is waiting. Paste a YouTube link below.' : invalidVideos ? `${invalidVideos} invalid video link(s) skipped. Check videos.js.` : '';
}
window.addEventListener('online', videoStatus);
window.addEventListener('offline', videoStatus);
window.addEventListener('blur', () => { for (const cancel of cancelVideoHolds) cancel(); });
window.addEventListener('hashchange', () => { for (const cancel of cancelVideoHolds) cancel(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) for (const cancel of cancelVideoHolds) cancel(); });
renderVideos();
function selectTool(erase) {
  erasing = erase;
  for (const [id, selected] of [['brush', !erase], ['eraser', erase]]) {
    $(id).classList.toggle('selected', selected);
    $(id).setAttribute('aria-pressed', String(selected));
  }
}
for (const [name, hex] of palette) {
  const button = document.createElement('button');
  button.className = 'color'; button.style.setProperty('--color', hex);
  button.setAttribute('aria-label', name); button.setAttribute('aria-pressed', String(hex === color));
  button.classList.toggle('selected', hex === color);
  button.addEventListener('click', () => {
    color = hex; selectTool(false);
    for (const swatch of $('colors').children) {
      swatch.classList.toggle('selected', swatch === button); swatch.setAttribute('aria-pressed', String(swatch === button));
    }
  });
  $('colors').append(button);
}
$('brush').addEventListener('click', () => selectTool(false));
$('eraser').addEventListener('click', () => selectTool(true));
const sizes = [8, 16, 30];
const sizeNames = ['thin', 'medium', 'thick'];
$('size').addEventListener('click', () => {
  const index = (sizes.indexOf(brushSize) + 1) % sizes.length;
  brushSize = sizes[index];
  $('size-dot').style.width = $('size-dot').style.height = `${brushSize}px`;
  $('size').setAttribute('aria-label', `Line thickness: ${sizeNames[index]}. Tap to change`);
});
$('clear').addEventListener('click', () => { endAllGestures(); $('clear-dialog').showModal(); });
$('cancel-clear').addEventListener('click', () => $('clear-dialog').close());
$('confirm-clear').addEventListener('click', () => {
  endAllGestures();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  scheduleSave();
  $('clear-dialog').close();
  announce('New blank canvas ready.');
});
function point(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height };
}
function paint(from, to, stroke) {
  ctx.save();
  // Transform coordinates back to screen proportions so strokes remain round in any orientation.
  ctx.scale(stroke.scaleX, stroke.scaleY);
  ctx.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over';
  ctx.strokeStyle = stroke.color; ctx.fillStyle = stroke.color;
  ctx.lineWidth = stroke.width; ctx.lineCap = ctx.lineJoin = 'round';
  const x1 = from.x / stroke.scaleX, y1 = from.y / stroke.scaleY;
  const x2 = to.x / stroke.scaleX, y2 = to.y / stroke.scaleY;
  if (x1 === x2 && y1 === y2) { ctx.beginPath(); ctx.arc(x1, y1, stroke.width / 2, 0, Math.PI * 2); ctx.fill(); }
  else { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
  ctx.restore();
}
canvas.addEventListener('pointerdown', (event) => {
  if (restoring || (event.pointerType === 'mouse' && event.button !== 0)) return;
  event.preventDefault();
  const rect = canvas.getBoundingClientRect();
  const start = point(event);
  const stroke = { last: start, color, erase: erasing, width: erasing ? brushSize * 3 : brushSize, scaleX: canvas.width / rect.width, scaleY: canvas.height / rect.height };
  pointers.set(event.pointerId, stroke);
  canvas.setPointerCapture(event.pointerId);
  paint(start, start, stroke); dirty = true;
});
canvas.addEventListener('pointermove', (event) => {
  const stroke = pointers.get(event.pointerId); if (!stroke) return;
  event.preventDefault();
  const samples = event.getCoalescedEvents?.() || [];
  for (const sample of samples.length ? samples : [event]) {
    const next = point(sample); paint(stroke.last, next, stroke); stroke.last = next;
  }
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, endGesture);
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
window.addEventListener('resize', endAllGestures);
window.addEventListener('blur', endAllGestures);
document.addEventListener('visibilitychange', () => { if (document.hidden) { endAllGestures(); persistDrawing(); } });
window.addEventListener('pagehide', () => { endAllGestures(); persistDrawing(); });
function finishRestoring() { restoring = false; $('clear').disabled = false; }
try {
  const saved = localStorage.getItem(storageKey);
  if (saved) {
    const image = new Image();
    image.onload = () => { ctx.drawImage(image, 0, 0, canvas.width, canvas.height); finishRestoring(); };
    image.onerror = () => { finishRestoring(); announce('The previous picture could not be restored.'); };
    image.src = saved;
  } else finishRestoring();
} catch { finishRestoring(); announce('Automatic saving is unavailable on this device.'); }

if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    $('video-status').textContent = 'Offline setup was unavailable. Reload while connected to try again.';
  });
}
