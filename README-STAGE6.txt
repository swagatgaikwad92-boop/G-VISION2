G-VISION STAGE 6
================

This is an incremental update to the supplied Stage 5 project. It preserves the existing camera, MediaPipe hand tracking, fingertip markers, hand menu, Paint window, YouTube window, and gesture modules.

WHAT CHANGED
------------
- The orientation sensor is now considered active only while fresh samples are arriving.
- If orientation samples stop, directional windows are hidden instead of being drawn using stale sensor data.
- The hand-attached launcher is hidden when orientation tracking is unavailable.
- The status display now says ROTATION LOCK or SENSOR LOST.
- The entry screen explains the current tracking boundary.
- The service-worker cache name was changed so Stage 6 does not reuse the Stage 5 app cache.

IMPORTANT TRACKING LIMITATION
-----------------------------
This build provides ROTATION-LOCKED directional placement. It can keep a window in a stable compass/viewing direction while the phone rotates, subject to sensor quality and calibration.

It does NOT provide full 6DoF room anchoring. It does not estimate phone translation (X/Y/Z), map room surfaces, or keep a panel fixed to a nearby physical wall/table while the user walks around it. Device-orientation sensors alone cannot provide that reliably.

The Vivo V25 appears on Google's ARCore supported-device list and is listed with Depth API support. That is promising hardware support, but this PWA does not directly run the native ARCore SDK. A genuine 6DoF release needs an ARCore-native Android layer or a working WebXR immersive-AR runtime integrated into the rendering pipeline. This ZIP does not claim that feature is complete.

RUNNING
-------
Deploy all files together to the same HTTPS host as the previous version. Replace the old files as a set, then reload the site and clear/reload the installed PWA if the browser keeps an old cached copy. Camera and motion permissions must be allowed.

TEST
----
1. Enter G-VISION and allow camera/motion permissions.
2. Wait for the status to show ROTATION LOCK.
3. Open Paint or YouTube and place a window.
4. Turn left/right while staying in one spot. The window should leave view and return in its original direction.
5. Temporarily block motion permission or disable sensors. The status should change to SENSOR LOST and directional windows should hide.
6. Walk around a placed window: it will NOT remain fixed to the same physical room location in this stage.
