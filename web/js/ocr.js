// Reads slip pictures on the phone. The text-recognition engine (Tesseract, Thai + English)
// is downloaded once, then kept by the browser; the pictures themselves never leave the device.
import { parseSlip, mergeParsed, needsSecondPass } from './parser.js';

const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const TARGET_WIDTH = 1600;
// Tested on a real K PLUS slip: 140 keeps the text and drops the faint building watermark.
const THRESHOLD = 140;

let workerPromise = null;
let onProgress = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (window.Tesseract) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.crossOrigin = 'anonymous';
    s.onload = () => resolve();
    s.onerror = () => { s.remove(); reject(new Error('Could not download the slip reader')); };
    document.head.appendChild(s);
  });
}

// progress(fraction 0–1) while the language files download the first time.
export function prepareReader(progress) {
  onProgress = progress || null;
  if (!workerPromise) {
    workerPromise = (async () => {
      await loadScript(TESSERACT);
      return window.Tesseract.createWorker(['tha', 'eng'], 1, {
        logger: (m) => { if (onProgress && m.status && /load|init/i.test(m.status)) onProgress(m.progress || 0); },
      });
    })();
    workerPromise.catch(() => { workerPromise = null; });
  }
  return workerPromise;
}

export async function loadBitmap(file) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(file); } catch { /* fall through to <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const dims = (b) => ({ w: b.width || b.naturalWidth, h: b.height || b.naturalHeight });

function drawScaled(bitmap, width) {
  const { w, h } = dims(bitmap);
  const scale = width / w;
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(bitmap, 0, 0, c.width, c.height);
  return c;
}

// Grayscale, and optionally black-and-white at a fixed threshold.
function prepared(bitmap, threshold) {
  const { w } = dims(bitmap);
  const c = drawScaled(bitmap, Math.min(w * 2, TARGET_WIDTH));
  const g = c.getContext('2d', { willReadFrequently: true });
  const img = g.getImageData(0, 0, c.width, c.height);
  const p = img.data;
  for (let i = 0; i < p.length; i += 4) {
    let v = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
    if (threshold) v = v < threshold ? 0 : 255;
    p[i] = p[i + 1] = p[i + 2] = v;
  }
  g.putImageData(img, 0, 0);
  return c;
}

export function thumbnail(bitmap, maxWidth = 900) {
  const { w } = dims(bitmap);
  const c = drawScaled(bitmap, Math.min(w, maxWidth));
  return new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/jpeg', 0.82));
}

export async function hashFile(file) {
  try {
    const buf = await file.arrayBuffer();
    const d = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return 'f:' + file.name + ':' + file.size + ':' + file.lastModified;
  }
}

// One picture → { parsed, text, thumb }.
export async function readSlip(file) {
  const worker = await prepareReader(onProgress);
  const bitmap = await loadBitmap(file);
  const first = await worker.recognize(prepared(bitmap, THRESHOLD));
  let parsed = parseSlip(first.data.text);
  let text = first.data.text;
  if (needsSecondPass(parsed)) {
    const second = await worker.recognize(prepared(bitmap, null));
    parsed = mergeParsed(parsed, parseSlip(second.data.text));
    text += '\n――――\n' + second.data.text;
  }
  const thumb = parsed.isSlip ? await thumbnail(bitmap) : null;
  if (bitmap.close) bitmap.close();
  return { parsed, text: text.trim(), thumb };
}
