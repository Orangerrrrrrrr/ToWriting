export interface ImageSlotItem {
  /** 1-based reading order slot index */
  index: number;
  /** Zero-padded label like "01" */
  code: string;
  /** Source URL (local /media/... path) */
  url: string;
  /** Clean filename without query/hash */
  filename: string;
  /** File extension lowercase without dot */
  ext: string;
  isSvg: boolean;
  isGif: boolean;
  /** Optional layout hint like "22% · 居中" */
  hint?: string;
}

export interface SlotPrepareResult {
  html: string;
  slots: ImageSlotItem[];
}

function isLocalImgSrc(src: string): boolean {
  const s = (src || '').trim();
  if (!s) return false;
  if (s.startsWith('/media/')) return true;
  if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/media\//i.test(s)) return true;
  return false;
}

function extractFilename(url: string): string {
  const clean = url.split(/[?#]/)[0];
  const seg = clean.split('/').pop() || 'image';
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
}

function parseSizeHint(img: HTMLImageElement): string | undefined {
  const style = img.getAttribute('style') || '';
  const wMatch = style.match(/(?:^|;)\s*width\s*:\s*([^;]+)/i);
  const w = wMatch ? wMatch[1].trim() : '';
  if (w && w !== 'auto' && w !== '100%') {
    return w;
  }
  return undefined;
}

/**
 * Produces a WeChat-compliant copy of compiled HTML where every local <img>
 * is swapped with a numbered dashed slot placeholder, while preserving the
 * real <img> elements inside the live preview untouched.
 */
export function prepareWechatHtmlWithSlots(rawHtml: string): SlotPrepareResult {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="tw-slot-root">${rawHtml}</div>`, 'text/html');
  const root = doc.getElementById('tw-slot-root');
  if (!root) return { html: rawHtml, slots: [] };

  const imgs = Array.from(root.querySelectorAll('img')).filter((img) =>
    isLocalImgSrc(img.getAttribute('src') || '')
  );

  if (imgs.length === 0) {
    return { html: rawHtml, slots: [] };
  }

  const slots: ImageSlotItem[] = [];

  imgs.forEach((img, i) => {
    const index = i + 1;
    const code = String(index).padStart(2, '0');
    const url = (img.getAttribute('src') || '').trim();
    const filename = extractFilename(url);
    const ext = (filename.split('.').pop() || '').toLowerCase();
    const isSvg = ext === 'svg';
    const isGif = ext === 'gif';
    const hint = parseSizeHint(img);

    slots.push({ index, code, url, filename, ext, isSvg, isGif, hint });

    // Check if inside a compact flex surround cell (narrow side bracket)
    const leafParent = img.parentElement;
    const sectionParent = leafParent?.parentElement;
    const parentStyle = sectionParent?.getAttribute('style') || '';
    const isCompactSide = /flex-shrink\s*:\s*0/i.test(parentStyle);

    const placeholder = doc.createElement('section');
    if (isCompactSide) {
      placeholder.setAttribute(
        'style',
        'display:inline-block;padding:3px 6px;border:1px dashed #2D6E56;border-radius:4px;background:#ECF4F0;color:#2D6E56;font-size:11px;font-weight:700;line-height:1.3;text-align:center;box-sizing:border-box;'
      );
      placeholder.innerHTML = `<span leaf="">[${code}]</span>`;
    } else {
      const displayName = filename.length > 28 ? `${filename.slice(0, 25)}…` : filename;
      const metaParts = [isSvg ? '透明矢量→PNG' : isGif ? 'GIF动图' : ext.toUpperCase() || '图片'];
      if (hint) metaParts.push(hint);
      placeholder.setAttribute(
        'style',
        'margin:10px auto;padding:10px 14px;border:1px dashed #2D6E56;border-radius:6px;background:#ECF4F0;color:#2D6E56;font-size:12px;font-weight:700;line-height:1.5;text-align:center;box-sizing:border-box;'
      );
      placeholder.innerHTML = `<span leaf="">[ 图 ${code} · ${displayName} · ${metaParts.join(' / ')} ]</span>`;
    }

    if (leafParent && leafParent.tagName === 'SPAN' && leafParent.hasAttribute('leaf') && leafParent.childNodes.length === 1) {
      leafParent.replaceWith(placeholder);
    } else {
      img.replaceWith(placeholder);
    }
  });

  return { html: root.innerHTML, slots };
}

/**
 * Loads an image URL and rasterizes it cleanly into a transparent PNG Blob.
 * SVG files are rendered at crisp 2x scale so WeChat Official Account receives
 * sharp alpha-transparent PNG bitmaps.
 */
export async function renderUrlToPngBlob(url: string, isSvg: boolean): Promise<Blob> {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`无法读取图片（HTTP ${resp.status}）`);
  const rawBlob = await resp.blob();

  const objectUrl = URL.createObjectURL(rawBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('图片解码失败'));
      el.src = objectUrl;
    });

    let w = img.naturalWidth || 300;
    let h = img.naturalHeight || 120;

    if (isSvg) {
      // Scale SVG cleanly to high-DPI PNG (sharp in WeChat mobile & desktop)
      const scale = w < 240 ? Math.min(4, Math.max(2, Math.round(320 / Math.max(w, 1)))) : 2;
      w = Math.round(w * scale);
      h = Math.round(h * scale);
      if (w > 1440) {
        const ratio = 1440 / w;
        w = 1440;
        h = Math.round(h * ratio);
      }
    } else if (w > 1600) {
      const ratio = 1600 / w;
      w = 1600;
      h = Math.round(h * ratio);
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, w);
    canvas.height = Math.max(1, h);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建画布上下文');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (!pngBlob) throw new Error('导出 PNG 失败');
    return pngBlob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Copies the image into the OS clipboard as a transparent PNG bitmap.
 * Animated GIFs cannot keep animation inside PNG clipboard, so we return 'gif_download'.
 */
export async function copyImageSlotToClipboard(
  slot: ImageSlotItem
): Promise<'copied' | 'gif_download'> {
  if (slot.isGif) {
    await downloadImageSlot(slot);
    return 'gif_download';
  }
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined' || !navigator.clipboard.write) {
    throw new Error('当前浏览器不支持写入图片剪贴板，请使用新版 Edge / Chrome 或点「另存」');
  }
  const pngBlob = await renderUrlToPngBlob(slot.url, slot.isSvg);
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
  return 'copied';
}

/**
 * Downloads a slot image (SVG converted cleanly to 2x PNG; GIF/PNG/JPG preserved).
 */
export async function downloadImageSlot(slot: ImageSlotItem): Promise<void> {
  const baseName = slot.filename.replace(/\.[^.]+$/, '');
  if (slot.isSvg) {
    const pngBlob = await renderUrlToPngBlob(slot.url, true);
    const u = URL.createObjectURL(pngBlob);
    try {
      const a = document.createElement('a');
      a.href = u;
      a.download = `${slot.code}-${baseName}.png`;
      a.click();
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(u), 1500);
    }
    return;
  }
  const resp = await fetch(slot.url);
  if (!resp.ok) throw new Error(`下载失败（HTTP ${resp.status}）`);
  const blob = await resp.blob();
  const u = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = u;
    a.download = `${slot.code}-${slot.filename}`;
    a.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(u), 1500);
  }
}
