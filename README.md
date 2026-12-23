# G-VISION Stage 8.2

## Speed (8.2)
- Draws about half as many pixels by default ("Sharp / Fast" in More switches back).
- Smaller hand-tracking image, paced to the phone. Dots glide between readings.
- Hand outline is off by default and no longer glows ("Hand lines").
- "Speed info" in More shows screen fps, hand readings per second and which tracker mode is running.
- Phone AR normally tops out around 30 fps.

## Stage 8.1

## Fixed in 8.1
- A crash in hand tracking ("Aborted()") now restarts it: first on the processor, then on the page itself.
- Messages are small, in the bottom-left corner, and disappear by themselves.

Upload all files again, close the site fully, and reopen it.

## New in Stage 8
- Apps that run inside their own windows: YouTube (with search), Wiki, Maps, Weather, Radio, Photos.
- In-world keyboard.
- Icon ring. Hold five fingertips together to open or close it (same as before).
- Point and hold still for about 1 second to click. Pinch still works.
- − / + buttons on every window.
- Thin hand outline (turn off with "Hand lines" in More).

## Install
Upload **all** files to the same HTTPS site (GitHub Pages), replacing Stage 7. New files: `webapps.js`, `store.js`.
Then close the site fully and open it again.

## YouTube search key (one time)
1. Open https://console.cloud.google.com and create a project.
2. In "APIs & Services" > "Library", enable **YouTube Data API v3**.
3. In "Credentials", choose "Create credentials" > "API key".
4. Restrict the key: website `https://YOURNAME.github.io/*`, API = YouTube Data API v3.
5. Paste it on the G-VISION start screen. It is saved on the phone. **Do not put it in the GitHub files.**

The free limit is 100 searches a day. Without a key, typed or pasted video links still play.

## Test on the phone (one eye first, then headset)
1. YouTube: search, open a video. Does the picture appear and play? Try −10, +10, sound.
2. Radio: tap Hindi, pick a station. Do you hear it?
3. Maps: search a city, pinch the map and drag, zoom.
4. Weather and Wiki: search something.
5. Photos: add photos on the start screen first.
6. Point at a button and hold still. Does it click? Too fast or too slow?

## Not included
- Installed Android apps (WhatsApp, Spotify, Instagram) cannot run inside a web page.
- A general web browser: most sites refuse to be shown inside another page.
- Air drawing, stock charts, two-hand resize: later.
- The new apps are in spatial mode only.

---
# G-VISION Stage 7

## New in Stage 7
- Hand detection runs in a background worker, so it no longer stalls the picture.
- AR view is drawn at full screen resolution. The AR camera's own resolution is set by ARCore and Chrome.
- Smaller hand menu (sized from your palm) and compact button bar.
- White grab bar under each window.
- Clock with stopwatch, Calculator and Notes (spatial mode only).

# Stage 6: world-locked spatial mode

## Install
1. Upload **all** files to the same HTTPS site you used for Stage 5.
2. On the Vivo V25, update **Chrome** and **Google Play Services for AR** in the Play Store.
3. Turn auto-rotate on. Open the site, paste a YouTube link (optional), tap **Enter spatial mode**, allow the camera.

## What changed
| Stage 5 | Stage 6 |
|---|---|
| Window stored a compass direction only | Window has a 3D position and orientation, plus an ARCore anchor |
| Gyroscope rotation only | ARCore position and rotation (6DoF) through WebXR `immersive-ar` |
| Flat card moved across the screen | Surface drawn in perspective from the camera pose |
| `getUserMedia` camera | AR camera image (WebXR `camera-access`), also fed to hand tracking |

Without AR support the app starts the old Stage 5 behaviour, marked **ROTATION ONLY · NOT WORLD-LOCKED**.

Files: new `spatial.js`, `interact.js`, `xr.js`, `panels.js`, `layout.js`, `hands.js`, `paint.js`.
`gestures.js` is unchanged; `windows.js`, `menu.js`, `app.js`, `index.html`, `sw.js` are adjusted.

## Phone acceptance test
Do it first without the headset, with **One / two eyes** set to one eye.
1. Enter, look ahead, move the phone slowly for a few seconds, tap **YouTube**. Does the video play?
2. Turn 90°, then 180°, then back. The screen should be where you left it.
3. Step sideways and closer. It should shift and grow like a real object. Note any drift in cm.
4. Cover the camera. A red warning should appear and screens should hide. Uncover it.
5. Pinch-drag the title bar, look away and back.
6. Bunch five fingertips to open the wheel, take your hand away, turn: the wheel stays in the room.
7. Check that fingertip dots sit on your real fingertips.
8. Switch to two eyes and try the headset. The camera lens must stay uncovered.

## Limits
- Positions are kept for one session only. After **Exit**, place screens again.
- ARCore drifts in dim light and in front of plain walls or glass.
- The real world is seen through one camera, so only virtual objects have stereo depth.
- No headset lens-distortion correction (Stage 5 had none either).
- Screens do not hide behind real furniture or your hand (no occlusion).
- Hand distance is estimated from palm size.
