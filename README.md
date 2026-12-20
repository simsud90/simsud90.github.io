# Little Play
Plain HTML, CSS, and JavaScript. No framework, package installation, build step, analytics, or account.

## Run
From this folder, run `node server.cjs` and open `http://localhost:8080`. ES modules require serving over HTTP; opening index.html directly will not work. The local development server also runs on Node 12.22.9. Use Node 22 or newer for the automated checks.

For a tablet, deploy these files to an HTTPS static host. Visiting an ordinary HTTP LAN address can preview the app, but installation and offline caching require HTTPS (or localhost on the same device).

On iPad: open in Safari, choose Share → Add to Home Screen. On Android: use the browser’s Install app menu. The home page and drawing tools work offline after one successful connected visit. Videos always require internet.

## Choose videos
Paste a YouTube link into **YouTube link** below the video grid on the watch page and tap **Add video**. The app saves the link immediately, then asks YouTube for the title and channel using the video ID. If the lookup fails, the link stays saved as "A little video". The app retries when you return to Watch or reconnect. Normal YouTube links, short links, shorts, live links, embed links, and raw video IDs are supported. Equivalent links cannot be added twice.

Hold a video card for 650 ms, then confirm **Remove video**. Moving your finger to scroll cancels the hold; ordinary taps still play videos. Keyboard users can focus a card and press Delete or Backspace. Both added links and removals are saved in localStorage on this browser/device, including when removing a built-in video. Paste a removed link again to restore it. Nothing syncs between devices; clearing site data resets the library. Storage errors are displayed rather than pretending changes were saved.

### Back up or import links
On Watch, tap **Export URLs** below the add-video form to download `little-play-videos.json`. This backup includes the URLs, titles, and available channel names of all visible videos, including built-in videos. Removed videos and the drawing are excluded.

Tap **Import URLs** to choose a backup or a plain text file with one YouTube link or ID per line. Import adds missing videos, keeps existing videos and titles, and reports skipped duplicates and invalid links. A previously removed video returns if its link is in the file. To transfer links to another device, copy the file there and import it on that device.

If Watch opens with no tiles, leave the site data intact. Open [Recover saved links](./recover.html) on the same site, device, and browser profile you used to add the links. This page works independently of the app and can download your added links and titles without changing the saved library. Use **Open Watch** to retry the app.

### Built-in videos
Edit **videos.js** to change the built-in library. Each entry has a title, subtitle, and URL. YouTube thumbnails are generated automatically from the URL; optional emoji and background color fields customize the fallback if an image fails to load. Reload while connected to pick up edits. Local removals remain hidden after built-in library updates. Preview every selection yourself, including whether embedding is enabled.

Thumbnails load from YouTube's image servers as preview cards approach the viewport. The privacy-enhanced YouTube player loads only after a video is selected. Embedding **does not disable advertising**. There is no supported embed parameter that reproduces Brave’s ad blocking. YouTube may show ads, controls, external links, and recommendations; `rel=0` restricts recommendations to the same channel rather than removing them. A browser’s blocking behavior is outside this app’s control. For reliably ad-free video, use appropriately licensed local video files instead.

### Ad blocking
To block YouTube ads, open this app in Brave and enable Brave Shields for the site, or use a browser with a compatible ad-blocking extension. Blocking depends on the browser and YouTube and is not guaranteed. The app does not bundle an ad blocker or bypass the browser's restrictions; installing the app alone does not add ad blocking.

Videos open in a viewport-filling player and request browser fullscreen on tap. **Back** closes the video immediately. The **square** button toggles fullscreen without stopping playback. There is no two-button exit requirement on mobile or desktop. YouTube's fullscreen and picture-in-picture controls are available.

Some browsers, particularly iPad Safari, limit programmatic fullscreen; the player still fills the app. Escape can exit browser fullscreen first; when delivered to the player dialog, it closes the video. Mobile system Back and Overview/Recent Apps retain their browser/OS behavior; a website cannot intercept Overview or enforce a system-button exit combination. Autoplay with sound can also require a second tap under browser policy. This app is not a device kiosk or parental-control boundary.

## Drawing
The toolbar above the canvas contains Home, a six-color palette, a pen, an eraser, line thickness, and a new blank canvas button. Tap the thickness button to cycle through medium, thick, and thin strokes; it also changes the eraser size. Choosing a color switches back to the pen. New blank canvas asks for confirmation before clearing the current drawing. Tap the house in the toolbar to return home. Each finger or pen gets an independent stroke using Pointer Events and pointer capture. Canvas gestures do not scroll or zoom the page; page-level zoom remains available for accessibility. Rotation retains the picture, adapting it to the new canvas proportions.

The latest drawing is automatically stored only in localStorage on this device, including erasing and starting a blank canvas. Storage can be unavailable, full, or cleared by the browser; this is not a permanent backup. Export and undo controls remain omitted.

## Checks before handing to a child
Run **node tools/check.cjs** for syntax, video URL validation, backup and import, pasted-link persistence and duplicate prevention, long-press deletion and cancellation, storage failures, simplified drawing with simulated multitouch and autosave, player cleanup, icon dimensions, and offline file checks. Run **node tools/smoke.cjs** for HTTP asset delivery. These simulations do not replace browser and device testing.

Use the target tablet to check simultaneous fingers, a resting second finger, palette and tool selection, line thickness, erasing, confirmed clearing, pointer cancellation, rotation, relaunch persistence, pasting links, long-press removal versus scrolling, offline launch, installation, and video/fullscreen behavior. Review your selected videos.

## Updating
Serve every file, including the icons directory. If changing the offline asset list, increment the cache version in sw.js. When updating the script or stylesheet, change the corresponding version in both index.html and sw.js so browsers fetch matching files. Connected reloads fetch the newest files; open sessions use their currently loaded code until reloaded.
