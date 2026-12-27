/* Face matching, all inside this browser. Nothing here sends a photo, a selfie or face data anywhere.
   Models: SSD MobileNet v1 (find faces), 68-point landmarks (line the face up), face recognition net (128 numbers per face).
   Library: @vladmandic/face-api 1.7.15, MIT licence. */
const Engine = (() => {
  const MIN_SCORE = 0.45, TILE_OVER = 1600;
  let loading = null;

  async function decode64(t) {
    const step = 4 * 262144, parts = [];
    for (let i = 0; i < t.length; i += step) parts.push(Uint8Array.from(atob(t.slice(i, i + step)), c => c.charCodeAt(0)));
    return new Blob(parts);
  }
  function load(onStep = () => {}, prefer = null) {
    return loading ??= (async () => {
      onStep('Starting the face finder');
      const tf = faceapi.tf;
      // WebAssembly gives the same numbers on every phone and laptop. Graphics chips can round differently.
      tf.setWasmPaths('lib/');
      const order = prefer ? [prefer] : ['wasm', 'webgl', 'cpu'];
      for (const b of order) { try { if (await tf.setBackend(b)) { await tf.ready(); break; } } catch {} }
      const nets = [['ssdMobilenetv1', 'ssd_mobilenetv1', 'Loading the face finder'], ['faceLandmark68Net', 'face_landmark_68', 'Loading the face aligner'], ['faceRecognitionNet', 'face_recognition', 'Loading the face matcher']];
      for (const [net, file, label] of nets) {
        onStep(label);
        const r = await fetch(`model/${file}.json`); if (!r.ok) throw Error('model ' + r.status);
        const m = await r.json(), bytes = await (await decode64(m.data)).arrayBuffer();
        faceapi.nets[net].loadFromWeightMap(tf.io.decodeWeights(bytes, m.weights));
      }
      return tf.getBackend();
    })().catch(e => { loading = null; throw e; });
  }

  // Any image file -> canvas, turned the right way up, long side at most `max` pixels.
  async function toCanvas(blob, max = 2400) {
    const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return c;
  }
  const toBlob = (c, q = 0.85) => new Promise(r => c.toBlob(r, 'image/jpeg', q));
  function crop(c, x, y, w, h) {
    const o = document.createElement('canvas'); o.width = w; o.height = h;
    o.getContext('2d', { willReadFrequently: true }).drawImage(c, -x, -y);
    return o;
  }

  const opts = () => new faceapi.SsdMobilenetv1Options({ minConfidence: MIN_SCORE, maxResults: 80 });
  async function boxesIn(c, dx = 0, dy = 0) {
    const r = await faceapi.detectAllFaces(c, opts());
    return r.map(d => ({ x: d.box.x + dx, y: d.box.y + dy, w: d.box.width, h: d.box.height, s: d.score, W: c.width, H: c.height, dx, dy }));
  }
  function overlap(a, b) {
    const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return w <= 0 || h <= 0 ? 0 : w * h / Math.min(a.w * a.h, b.w * b.h);
  }
  // The finder shrinks every picture to 512 pixels, so small faces in group photos vanish. Large photos are
  // also looked at in overlapping pieces, and double finds are merged.
  async function findBoxes(c, deep) {
    let all = await boxesIn(c);
    if (deep && Math.max(c.width, c.height) > TILE_OVER) {
      const across = c.width >= c.height ? 3 : 2, down = c.width >= c.height ? 2 : 3;
      const tw = Math.ceil(c.width / (across * 0.8 + 0.2)), th = Math.ceil(c.height / (down * 0.8 + 0.2));
      for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) {
        const x = Math.min(c.width - tw, Math.round(i * tw * 0.8)), y = Math.min(c.height - th, Math.round(j * th * 0.8));
        const found = await boxesIn(crop(c, x, y, tw, th), x, y);
        // a face cut by the edge of a piece is seen whole in the next piece
        all.push(...found.filter(b => !((x > 0 && b.x < x + 3) || (y > 0 && b.y < y + 3) || (x + tw < c.width && b.x + b.w > x + tw - 3) || (y + th < c.height && b.y + b.h > y + th - 3))));
      }
    }
    all.sort((a, b) => b.s - a.s);
    const keep = [];
    for (const b of all) if (!keep.some(k => overlap(k, b) > 0.45)) keep.push(b);
    return keep;
  }

  // -> [{box:[x,y,w,h] as 0..1, size: pixels, score, d: Float32Array(128)}]
  async function faces(c, { deep = true, minSize = 28 } = {}) {
    const out = [];
    for (const b of await findBoxes(c, deep)) {
      if (Math.min(b.w, b.h) < minSize) continue;
      const pad = 0.45 * Math.max(b.w, b.h);
      const x = Math.max(0, Math.floor(b.x - pad)), y = Math.max(0, Math.floor(b.y - pad));
      const w = Math.min(c.width - x, Math.ceil(b.w + 2 * pad)), h = Math.min(c.height - y, Math.ceil(b.h + 2 * pad));
      const piece = crop(c, x, y, w, h), rect = new faceapi.Rect(b.x - x, b.y - y, b.w, b.h);
      const [faceCanvas] = await faceapi.extractFaces(piece, [rect]);
      const marks = (await faceapi.nets.faceLandmark68Net.detectLandmarks(faceCanvas)).shiftBy(rect.x, rect.y);
      const [aligned] = await faceapi.extractFaces(piece, [marks.align(null, { useDlibAlignment: true })]);
      const d = await faceapi.nets.faceRecognitionNet.computeFaceDescriptor(aligned);
      out.push({ box: [b.x / c.width, b.y / c.height, b.w / c.width, b.h / c.height], size: Math.round(Math.min(b.w, b.h)), score: b.s, d });
    }
    return out;
  }

  function distance(a, b) { let s = 0; for (let i = 0; i < 128; i++) { const v = a[i] - b[i]; s += v * v; } return Math.sqrt(s); }
  // Lower is closer. These are the only numbers that decide who sees which photo.
  const LEVELS = { strict: 0.40, balanced: 0.45, wide: 0.50 };
  const enc = d => btoa(String.fromCharCode(...new Uint8Array(new Float32Array(d).buffer)));
  const dec = s => new Float32Array(Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer);
  return { load, toCanvas, toBlob, faces, distance, LEVELS, enc, dec };
})();
