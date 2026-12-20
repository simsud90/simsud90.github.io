const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
for (const filename of ['app.js', 'videos.js', 'sw.js', 'server.cjs']) {
  const result = spawnSync(process.execPath, ['--check', path.join(root, filename)], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
}
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const elements = new Map();
const drawingCalls = [];
const context2d = {
  save() {}, restore() {}, scale() {}, beginPath() {},
  arc(...args) { drawingCalls.push(['dot', ...args]); },
  fill() { drawingCalls.push(['paint', this.globalCompositeOperation, this.lineWidth]); },
  moveTo(...args) { drawingCalls.push(['move', ...args]); },
  lineTo(...args) { drawingCalls.push(['line', ...args]); },
  stroke() { drawingCalls.push(['paint', this.globalCompositeOperation, this.lineWidth]); },
  getImageData() { return { snapshot: true }; },
  putImageData() { drawingCalls.push(['undo']); },
  clearRect() { drawingCalls.push(['clear']); },
  drawImage() {}, fillRect() {},
};
function element() {
  const listeners = new Map(), captured = new Set();
  return {
    listeners, children: [], style: { setProperty() {} },
    classList: { toggle() {} },
    attributes: {}, setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, listener) { listeners.set(name, listener); },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    getContext() { return context2d; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 1024, height: 768 }; },
    setPointerCapture(id) { captured.add(id); },
    hasPointerCapture(id) { return captured.has(id); },
    releasePointerCapture(id) { captured.delete(id); },
    toDataURL() { return 'data:image/png;base64,test'; },
    requestFullscreen() { sandbox.document.fullscreenElement = this; return Promise.resolve(); },
    showModal() { this.open = true; }, close() { this.open = false; },
    focus() {}, reset() { elements.get('video-url').value = ''; },
    value: '',
  };
}
for (const match of html.matchAll(/id="([^"]+)"/g)) elements.set(match[1], element());
let fullscreenExits = 0;
const stored = new Map(), timers = new Map();
let nextTimer = 0, storageFails = false;
const sandbox = {
  document: {
    getElementById: id => { assert.ok(elements.has(id), 'Missing HTML id ' + id); return elements.get(id); },
    createElement: element, addEventListener() {}, documentElement: element(),
    exitFullscreen() { fullscreenExits++; this.fullscreenElement = null; return Promise.resolve(); },
  },
  window: { addEventListener() {}, scrollTo() {} },
  location: { hash: '#home', protocol: 'http:', hostname: 'localhost' },
  navigator: { onLine: true },
  localStorage: {
    getItem(key) { return stored.get(key) || null; },
    setItem(key, value) { if (storageFails) throw new Error('Storage full'); stored.set(key, value); },
  },
  URL, setTimeout(callback, delay) { timers.set(++nextTimer, { callback, delay }); return nextTimer; },
  clearTimeout(id) { timers.delete(id); }, console,
};
vm.createContext(sandbox);
const videoSource = fs.readFileSync(path.join(root, 'videos.js'), 'utf8').replace('export const', 'const');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8').replace("import { videos } from './videos.js';", '').replace('export function', 'function');
vm.runInContext(videoSource + '\n' + appSource, sandbox);
const evaluate = expression => vm.runInContext(expression, sandbox);
for (const url of ['XqZsoesa55w', 'https://youtu.be/XqZsoesa55w?t=4', 'https://www.youtube.com/watch?v=XqZsoesa55w', 'https://m.youtube.com/shorts/XqZsoesa55w', 'https://www.youtube-nocookie.com/embed/XqZsoesa55w', 'https://youtube.com/live/XqZsoesa55w']) {
  assert.equal(evaluate('youtubeId(' + JSON.stringify(url) + ')'), 'XqZsoesa55w');
}
for (const url of ['https://youtube.com.evil.test/watch?v=XqZsoesa55w', 'javascript:alert(1)', 'https://example.com/XqZsoesa55w', 'https://youtu.be/short', '', null]) {
  assert.equal(evaluate('youtubeId(' + JSON.stringify(url) + ')'), null);
}
assert.equal(elements.get('video-grid').children.length, 8);
for (const card of elements.get('video-grid').children) {
  const thumbnail = card.children[0].children[1];
  assert.ok(thumbnail.src.startsWith('https://i.ytimg.com/vi/'));
  thumbnail.listeners.get('error')();
  assert.equal(thumbnail.hidden, true, 'Unavailable thumbnails must reveal the fallback');
}
const canvas = elements.get('canvas');
const click = id => elements.get(id).listeners.get('click')();
function pointer(type, id, x, y) {
  canvas.listeners.get(type)({ pointerId: id, pointerType: 'touch', clientX: x, clientY: y, preventDefault() {} });
}
pointer('pointerdown', 1, 10, 20);
pointer('pointerdown', 2, 100, 200);
assert.equal(evaluate('pointers.size'), 2);
pointer('pointermove', 1, 30, 40);
pointer('pointermove', 2, 120, 220);
assert.deepEqual(drawingCalls.filter(call => call[0] === 'move'), [['move', 10, 20], ['move', 100, 200]], 'Each finger must keep its own previous position');
pointer('pointercancel', 1, 30, 40);
assert.equal(evaluate('pointers.size'), 1);
pointer('lostpointercapture', 2, 120, 220);
assert.equal(evaluate('pointers.size'), 0);
pointer('pointerdown', 3, 40, 50);
evaluate('endAllGestures()');
assert.equal(evaluate('pointers.size'), 0);
evaluate('persistDrawing()');
assert.ok(stored.has('little-play-drawing-v1'), 'Drawing still autosaves without extra controls');
assert.equal(elements.get('colors').children.length, 6);
elements.get('colors').children[1].listeners.get('click')();
pointer('pointerdown', 4, 20, 30);
assert.equal(evaluate('pointers.get(4).color'), '#e8b94b');
pointer('pointerup', 4, 20, 30);
for (const removed of ['undo', 'save']) assert.equal(elements.has(removed), false);
click('eraser');
assert.equal(elements.get('eraser').attributes['aria-pressed'], 'true');
pointer('pointerdown', 5, 20, 30);
assert.deepEqual(drawingCalls.at(-1), ['paint', 'destination-out', 48]);
click('brush');
pointer('pointermove', 5, 30, 40);
assert.deepEqual(drawingCalls.at(-1), ['paint', 'destination-out', 48], 'Changing tools must not alter an in-progress stroke');
pointer('pointerup', 5, 30, 40);
pointer('pointerdown', 6, 20, 30);
assert.deepEqual(drawingCalls.at(-1), ['paint', 'source-over', 16], 'Pen must draw rather than erase');
pointer('pointerup', 6, 20, 30);
for (const [width, name] of [[30, 'thick'], [8, 'thin'], [16, 'medium']]) {
  click('size');
  pointer('pointerdown', 7, 20, 30);
  assert.deepEqual(drawingCalls.at(-1), ['paint', 'source-over', width]);
  assert.match(elements.get('size').attributes['aria-label'], new RegExp(name));
  pointer('pointerup', 7, 20, 30);
}
click('eraser');
elements.get('colors').children[2].listeners.get('click')();
pointer('pointerdown', 8, 20, 30);
assert.deepEqual(drawingCalls.at(-1), ['paint', 'source-over', 16], 'Choosing a color must restore the pen');
assert.equal(evaluate('pointers.get(8).color'), '#79a782');
assert.equal(elements.get('brush').attributes['aria-pressed'], 'true');
assert.equal(elements.get('clear').disabled, false);
click('clear');
assert.equal(evaluate('pointers.size'), 0, 'Opening new canvas confirmation must finish active gestures');
assert.equal(elements.get('clear-dialog').open, true);
click('cancel-clear');
assert.equal(drawingCalls.some(call => call[0] === 'clear'), false, 'Cancel must preserve the drawing');
click('clear');
click('confirm-clear');
assert.equal(elements.get('clear-dialog').open, false);
assert.equal(drawingCalls.at(-1)[0], 'clear', 'Confirm must clear the actual drawing');
assert.equal(evaluate('dirty'), true, 'Blank canvas must be scheduled for autosave');
evaluate('persistDrawing()');
assert.equal(evaluate('dirty'), false);
const player = elements.get('player');
const frame = elements.get('player-frame');
for (const action of ['back', 'cancel']) {
  elements.get('video-grid').children[0].listeners.get('click')({ detail: 1 });
  assert.equal(player.open, true);
  assert.equal(sandbox.document.fullscreenElement, player);
  const iframe = frame.children[0];
  assert.ok(iframe.src.startsWith('https://www.youtube-nocookie.com/embed/'));
  assert.equal(new URL(iframe.src).searchParams.get('fs'), '1');
  assert.equal(iframe.allowFullscreen, true);
  const before = fullscreenExits;
  if (action === 'back') click('close-player');
  else player.listeners.get('cancel')({ preventDefault() {} });
  assert.equal(player.open, false, `${action} must close the player without confirmation`);
  assert.equal(frame.children.length, 0, 'Closing must remove the playing iframe');
  assert.equal(fullscreenExits, before + 1);
}
elements.get('video-grid').children[0].listeners.get('click')({ detail: 1 });
const playingFrame = frame.children[0];
click('player-fullscreen');
assert.equal(sandbox.document.fullscreenElement, null, 'Square must leave fullscreen immediately');
assert.equal(player.open, true, 'Fullscreen toggle must not close the video');
assert.equal(frame.children[0], playingFrame, 'Fullscreen toggle must preserve playback');
click('player-fullscreen');
assert.equal(sandbox.document.fullscreenElement, player, 'Square must reenter fullscreen');
assert.equal(frame.children[0], playingFrame);
click('close-player');
player.requestFullscreen = undefined;
elements.get('video-grid').children[0].listeners.get('click')({ detail: 1 });
click('player-fullscreen');
assert.equal(player.open, true);
click('close-player');
assert.equal(player.open, false, 'Back must work without browser fullscreen support');
assert.equal(elements.has('video-name'), false);
function submitVideo(url) {
  elements.get('video-url').value = url;
  elements.get('add-video').listeners.get('submit')({ preventDefault() {} });
}
submitVideo('https://example.com/not-youtube');
assert.equal(elements.get('video-grid').children.length, 8);
assert.match(elements.get('library-status').textContent, /valid YouTube/);
submitVideo('https://youtu.be/XqZsoesa55w');
assert.equal(elements.get('video-grid').children.length, 9);
assert.equal(elements.get('video-grid').children[8].children[1].children[0].textContent, 'A little video');
submitVideo('https://youtube.com/watch?v=XqZsoesa55w');
assert.equal(elements.get('video-grid').children.length, 9, 'Equivalent links must not add duplicates');
storageFails = true;
submitVideo('https://youtu.be/abcdefghijk');
assert.equal(elements.get('video-grid').children.length, 9, 'Failed writes must not appear successful');
assert.match(elements.get('library-status').textContent, /Could not save/);
storageFails = false;
const touch = { pointerId: 7, isPrimary: true, button: 0, clientX: 20, clientY: 20 };
const deleteDialog = elements.get('delete-dialog');
let card = elements.get('video-grid').children[0];
function finishHold() {
  const timer = [...timers.entries()].find(([, timer]) => timer.delay === 650);
  assert.ok(timer, 'Long press must use the 650ms threshold');
  timers.delete(timer[0]); timer[1].callback();
}
card.listeners.get('pointerdown')(touch);
card.listeners.get('pointerup')(touch);
assert.equal([...timers.values()].some(timer => timer.delay === 650), false, 'Short taps cancel deletion');
for (const event of ['pointercancel', 'pointerleave', 'lostpointercapture']) {
  card.listeners.get('pointerdown')(touch);
  card.listeners.get(event)(touch);
  assert.equal([...timers.values()].some(timer => timer.delay === 650), false, event);
}
card.listeners.get('pointerdown')(touch);
card.listeners.get('pointermove')({ ...touch, clientX: 40 });
assert.equal([...timers.values()].some(timer => timer.delay === 650), false, 'Scrolling cancels deletion');
card.listeners.get('pointerdown')(touch);
finishHold();
assert.equal(deleteDialog.open, true);
card.listeners.get('click')({ detail: 1 });
assert.equal(player.open, false, 'Long press must not also start playback');
click('cancel-delete');
assert.equal(elements.get('video-grid').children.length, 9, 'Cancel must preserve the library');
card.listeners.get('pointerdown')(touch);
finishHold();
storageFails = true;
click('confirm-delete');
assert.equal(deleteDialog.open, true);
assert.equal(elements.get('video-grid').children.length, 9);
storageFails = false;
click('confirm-delete');
assert.equal(elements.get('video-grid').children.length, 8);
const deletedId = JSON.parse(stored.get('little-play-videos-v1')).removed[0];
assert.ok(deletedId, 'Default-video deletions must persist');
const backup = evaluate('exportUrls()');
const exported = JSON.parse(backup);
assert.equal(exported.length, 8, 'Export includes all visible built-in and custom videos');
assert.ok(!exported.some(video => video.url.includes(deletedId)), 'Removed videos stay out of backups');
assert.deepEqual(exported.at(-1), { title: 'A little video', url: 'https://youtu.be/XqZsoesa55w' });

function importFile(text) {
  evaluate('importUrls(' + JSON.stringify(text) + ')');
  return elements.get('library-status').textContent;
}
const beforeImport = stored.get('little-play-videos-v1');
assert.match(importFile('[{"url":'), /Invalid backup/);
assert.match(importFile('{}'), /Invalid backup/);
assert.match(importFile(backup), /Imported 0 videos. Skipped 8 duplicates/);
assert.equal(stored.get('little-play-videos-v1'), beforeImport, 'Invalid or duplicate-only imports must not change storage');
const mixed = JSON.stringify([null, 'https://example.com/abcdefghijk', deletedId, { url: 'abcdefghijk', title: 'Tanzbär' }, 'https://youtu.be/abcdefghijk']);
storageFails = true;
assert.match(importFile(mixed), /Could not save/);
assert.equal(elements.get('video-grid').children.length, 8);
assert.equal(stored.get('little-play-videos-v1'), beforeImport);
storageFails = false;
assert.match(importFile(mixed), /Imported 2 videos. Skipped 1 duplicate. Skipped 2 invalid links/);
assert.equal(elements.get('video-grid').children.length, 10);
assert.equal(elements.get('video-grid').children.at(-1).children[1].children[0].textContent, 'Tanzbär');
assert.ok(!JSON.parse(stored.get('little-play-videos-v1')).removed.includes(deletedId), 'Import can restore removed videos');
assert.match(importFile('https://youtu.be/abcdefghijk\r\n\n12345678901\ninvalid'), /Imported 1 video. Skipped 1 duplicate. Skipped 1 invalid link/);
assert.equal(elements.get('video-grid').children.length, 11);

// Restore the earlier library for the reload and manual recovery checks.
stored.set('little-play-videos-v1', beforeImport);
// The tab still has the later import in memory. It must not replace another tab's saved data.
submitVideo('ZYXWVUTSRQP');
assert.equal(stored.get('little-play-videos-v1'), beforeImport);
assert.match(elements.get('library-status').textContent, /Reload before editing/);

// A cached page from before the backup controls were added can run the new script.
const previousPage = vm.createContext({
  ...sandbox,
  document: {
    ...sandbox.document,
    getElementById: id => ['export-urls', 'import-urls', 'url-file'].includes(id) ? null : sandbox.document.getElementById(id),
  },
});
vm.runInContext(videoSource + '\n' + appSource, previousPage);
assert.equal(elements.get('video-grid').children.at(-1).children[1].children[0].textContent, 'A little video');
assert.equal(stored.get('little-play-videos-v1'), beforeImport, 'Loading an older page must not change saved links');
const reloaded = vm.createContext({ ...sandbox });
vm.runInContext(videoSource + '\n' + appSource, reloaded);
assert.equal(elements.get('video-grid').children.length, 8, 'Reload must retain additions and deletions');
assert.equal(elements.get('video-grid').children.at(-1).children[1].children[0].textContent, 'A little video');
submitVideo(deletedId);
assert.equal(elements.get('video-grid').children.length, 9, 'Pasting a deleted link restores it once');
card = elements.get('video-grid').children.find(card => card.children[1].children[0].textContent === 'A little video');
card.listeners.get('keydown')({ key: 'Delete', preventDefault() {} });
click('confirm-delete');
assert.equal(elements.get('video-grid').children.length, 8);
assert.equal(JSON.parse(stored.get('little-play-videos-v1')).added.some(video => video.url.includes('XqZsoesa55w')), false, 'Custom videos can be deleted too');
stored.set('little-play-videos-v1', '{broken');
vm.runInContext(videoSource + '\n' + appSource, vm.createContext({ ...sandbox }));
assert.match(elements.get('library-status').textContent, /could not be loaded/);
submitVideo('https://youtu.be/XqZsoesa55w');
assert.equal(stored.get('little-play-videos-v1'), '{broken', 'Unreadable storage must not be overwritten');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
for (const icon of manifest.icons) {
  const bytes = fs.readFileSync(path.join(root, icon.src));
  const size = Number(icon.sizes.split('x')[0]);
  assert.equal(bytes.readUInt32BE(16), size); assert.equal(bytes.readUInt32BE(20), size);
}
const serviceWorker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const assetList = vm.runInNewContext(serviceWorker.match(/const ASSETS = (\[[^;]+\]);/)[1]);
for (const asset of assetList) assert.ok(fs.existsSync(path.join(root, asset.split('?')[0])), 'Missing offline asset ' + asset);
for (const [, url] of html.matchAll(/(?:href|src)="((?:app\.js|styles\.css)[^"]*)"/g)) {
  assert.ok(assetList.includes('./' + url), 'Missing versioned offline asset ' + url);
}
async function checkVideoDetails() {
  stored.delete('little-play-videos-v1');
  const test = vm.createContext({ ...sandbox, AbortController, fetch: async () => ({ ok: false }) });
  const run = expression => vm.runInContext(expression, test);
  run(videoSource + '\n' + appSource);
  submitVideo('https://youtu.be/abcdefghijk?t=42');
  elements.get('videos').hidden = false;
  await run('loadDetails()');
  assert.equal(run('library.added[0].pendingDetails'), true, 'Failed lookups must leave a saved, retryable link');
  const requests = [];
  test.fetch = async url => {
    requests.push(new URL(url));
    return { ok: true, json: async () => ({ title: '<b>Tanzbär</b>', author_name: 'Kinderlieder' }) };
  };
  await run('loadDetails()');
  assert.equal(requests[0].origin, 'https://www.youtube.com');
  assert.equal(requests[0].searchParams.get('url'), 'https://www.youtube.com/watch?v=abcdefghijk');
  const caption = elements.get('video-grid').children.at(-1).children[1];
  assert.equal(caption.children[0].textContent, '<b>Tanzbär</b>');
  assert.equal(caption.children[1].textContent, 'Kinderlieder');
  const details = { url: 'https://youtu.be/abcdefghijk', title: '<b>Tanzbär</b>', subtitle: 'Kinderlieder' };
  assert.deepEqual(JSON.parse(run('exportUrls()')).at(-1), details);
  assert.deepEqual(JSON.parse(stored.get('little-play-videos-v1')).added[0], details);
  await run('loadDetails()');
  assert.equal(requests.length, 1, 'Cached titles and channels need no further request');

  elements.get('videos').hidden = true;
  run('addVideos([{url: "12345678901", title: "My title"}, "ZYXWVUTSRQP"])');
  elements.get('videos').hidden = false;
  const pending = run('loadDetails()');
  const last = elements.get('video-grid').children.at(-1);
  last.listeners.get('keydown')({ key: 'Delete', preventDefault() {} });
  click('confirm-delete');
  await pending;
  assert.equal(run('library.added.length'), 2);
  assert.equal(run('library.added[1].title'), 'My title', 'Imported titles are preserved');
  assert.equal(run('library.added[1].subtitle'), 'Kinderlieder');

  elements.get('videos').hidden = true;
  submitVideo('ZYXWVUTSRQP');
  elements.get('videos').hidden = false;
  const delayed = run('loadDetails()');
  elements.get('video-grid').children.at(-1).listeners.get('keydown')({ key: 'Delete', preventDefault() {} });
  click('confirm-delete');
  await delayed;
  assert.equal(run('library.added.length'), 2, 'A response arriving after deletion must not restore a link');
}
checkVideoDetails().then(() => {
  console.log('Passed: syntax, YouTube details and retries, cached page startup, stale tab protection, video URLs, URL export/import, pasted links, duplicate prevention, persistent additions/deletions, storage failures, long-press timing/cancellation, keyboard deletion, simplified drawing with multitouch and autosave, player exit/fullscreen/cleanup, icons, and offline assets.');
}).catch(error => { console.error(error); process.exitCode = 1; });
