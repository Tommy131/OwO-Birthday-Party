/**
 * Prepares a picked picture for upload: phone photos are scaled down and re-encoded, which keeps
 * them under the size limit and drops metadata such as the GPS position.
 */
export const MAX_EDGE_PX = 2048;
/** Stays below the server's default `MAX_PHOTO_SIZE_MB`. */
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const JPEG_QUALITIES = [0.86, 0.72, 0.56];

export interface PreparedImage {
  dataUrl: string;
  width: number;
  height: number;
}

export type PrepareResult =
  | { ok: true; image: PreparedImage }
  | { ok: false; messageKey: "photoWall.undecodable" | "photoWall.fileTooLarge" };

export function fitWithin(
  width: number,
  height: number,
  maxEdge = MAX_EDGE_PX
): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Decoded size of a base64 data URL. */
export function dataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function loadImageElement(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("decode failed"));
    };
    img.src = url;
  });
}

export async function prepareImage(file: File): Promise<PrepareResult> {
  let source: HTMLImageElement;
  try {
    // <img> applies the EXIF orientation and decodes HEIC where the platform supports it.
    source = await loadImageElement(file);
  } catch {
    return { ok: false, messageKey: "photoWall.undecodable" };
  }
  const { naturalWidth, naturalHeight } = source;
  if (!naturalWidth || !naturalHeight) {
    return { ok: false, messageKey: "photoWall.undecodable" };
  }

  // Re-encoding would freeze an animation, so GIFs go through untouched.
  if (file.type === "image/gif") {
    return file.size > MAX_UPLOAD_BYTES
      ? { ok: false, messageKey: "photoWall.fileTooLarge" }
      : {
          ok: true,
          image: {
            dataUrl: await readAsDataUrl(file),
            width: naturalWidth,
            height: naturalHeight,
          },
        };
  }

  const size = fitWithin(naturalWidth, naturalHeight);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) {
    return { ok: false, messageKey: "photoWall.undecodable" };
  }
  // JPEG has no transparency; paint a paper-white backdrop first.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, size.width, size.height);
  context.drawImage(source, 0, 0, size.width, size.height);

  for (const quality of JPEG_QUALITIES) {
    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    if (dataUrlBytes(dataUrl) <= MAX_UPLOAD_BYTES) {
      return { ok: true, image: { dataUrl, ...size } };
    }
  }
  return { ok: false, messageKey: "photoWall.fileTooLarge" };
}
