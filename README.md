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
