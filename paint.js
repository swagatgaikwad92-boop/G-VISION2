// Paint picture and YouTube state, shared by the AR mode and the rotation-only mode.
export const COLOURS = ['#000000', '#ffffff', '#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#32ade6', '#007aff', '#5856d6', '#af52de', '#ff2d92'];
export const art = Object.assign(document.createElement('canvas'), { width: 640, height: 360 });
const ink = art.getContext('2d');
let past = [], future = [];
export const state = { colour: '#007aff', width: 8, erasing: false, video: '', playing: false, muted: false, seek: 0, message: 'Paste a YouTube link to start.', version: 0 };
const changed = () => state.version++;
const snap = () => ink.getImageData(0, 0, 640, 360);
export const remember = () => { past.push(snap()); if (past.length > 15) past.shift(); future = []; };

export function stroke(a, b) {
  ink.globalCompositeOperation = state.erasing ? 'destination-out' : 'source-over';
  Object.assign(ink, { strokeStyle: state.colour, lineCap: 'round', lineWidth: state.erasing ? state.width * 3 : state.width });
  ink.beginPath(); ink.moveTo(a.x, a.y); ink.lineTo(b.x, b.y); ink.stroke();
  ink.globalCompositeOperation = 'source-over';
  changed();
}

export function press(k) {
  if (k[0] === '#') { state.colour = k; state.erasing = false; }
  else if (+k) state.width = +k;
  else if (k === 'Erase') state.erasing = !state.erasing;
  else if (k === 'Undo' && past.length) { future.push(snap()); ink.putImageData(past.pop(), 0, 0); }
  else if (k === 'Redo' && future.length) { past.push(snap()); ink.putImageData(future.pop(), 0, 0); }
  else if (k === 'Clear') { remember(); ink.clearRect(0, 0, 640, 360); }
  else if (k === 'play') state.playing = !state.playing;
  else if (k === 'Save') {
    const out = Object.assign(document.createElement('canvas'), { width: 640, height: 360 }), c = out.getContext('2d');
    c.fillStyle = '#fff'; c.fillRect(0, 0, 640, 360); c.drawImage(art, 0, 0);
    Object.assign(document.createElement('a'), { href: out.toDataURL(), download: `g-vision-${Date.now()}.png` }).click();
  }
  changed();
}

export function setVideo(text) {
  const id = text?.match(/(?:v=|youtu\.be\/|shorts\/|live\/|embed\/)([\w-]{11})/)?.[1];
  if (id) Object.assign(state, { video: id, playing: true, message: '' });
  else state.message = 'That is not a YouTube video link.';
  changed();
  return !!id;
}

let api;
export function youtubeApi() {
  api ||= new Promise(done => {
    if (window.YT?.Player) return done();
    window.onYouTubeIframeAPIReady = done;
    document.head.append(Object.assign(document.createElement('script'), { src: 'https://www.youtube.com/iframe_api' }));
  });
  return api;
}
