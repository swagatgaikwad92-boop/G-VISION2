// Hand detection runs here so it never stalls the camera picture.
let landmarker = null;
onmessage = async ({ data }) => {
  if (data.init) {
    try {
      const { FilesetResolver, HandLandmarker } = await import(data.cdn + '/vision_bundle.mjs');
      const files = await FilesetResolver.forVisionTasks(data.cdn + '/wasm');
      const make = delegate => HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: data.model, delegate }, runningMode: 'VIDEO', numHands: 1 });
      let delegate = data.delegate || 'GPU';
      landmarker = await make(delegate).catch(() => make(delegate = 'CPU'));
      postMessage({ ready: delegate });
    } catch (err) { postMessage({ failed: String(err.message || err) }); }
    return;
  }
  try { postMessage({ hand: landmarker.detectForVideo(data.bitmap, data.time).landmarks?.[0] || null }); }
  catch (err) { postMessage({ error: String(err.message || err) }); }
  data.bitmap.close();
};
