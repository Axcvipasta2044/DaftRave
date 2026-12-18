const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;

export const MAX_AVATAR_DATA_URL_LENGTH = 14000;
export const MAX_CHAT_IMAGE_DATA_URL_LENGTH = 44000;

export function isValidImageDataUrl(value: unknown, maxLength: number): value is string {
  return (
    typeof value === "string" &&
    value.length <= maxLength &&
    SAFE_IMAGE_DATA_URL_RE.test(value)
  );
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("No se pudo leer esa imagen."));
    };
    img.src = objectUrl;
  });
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  maxBytes: number,
): string | null {
  const formats: Array<"image/webp" | "image/jpeg"> = ["image/webp", "image/jpeg"];
  const qualities = [0.78, 0.65, 0.52, 0.4, 0.3];

  for (const format of formats) {
    for (const quality of qualities) {
      const dataUrl = canvas.toDataURL(format, quality);
      if (dataUrl.startsWith(`data:${format};base64,`) && dataUrl.length <= maxBytes) {
        return dataUrl;
      }
    }
  }
  return null;
}

export async function compressAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Elige un archivo de imagen válido.");
  }
  const img = await loadImageFromFile(file);
  const side = Math.min(img.width, img.height);
  const sx = Math.floor((img.width - side) / 2);
  const sy = Math.floor((img.height - side) / 2);

  for (const size of [96, 72, 56]) {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Tu navegador no pudo procesar la imagen.");
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    const encoded = encodeCanvas(canvas, MAX_AVATAR_DATA_URL_LENGTH);
    if (encoded) return encoded;
  }

  throw new Error("La imagen es demasiado grande. Prueba con otra foto.");
}

export async function compressChatImageFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Elige un archivo de imagen válido.");
  }
  const img = await loadImageFromFile(file);

  for (const maxDim of [480, 380, 300, 220]) {
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Tu navegador no pudo procesar la imagen.");
    ctx.drawImage(img, 0, 0, width, height);
    const encoded = encodeCanvas(canvas, MAX_CHAT_IMAGE_DATA_URL_LENGTH);
    if (encoded) return encoded;
  }

  throw new Error("No se pudo comprimir la foto lo suficiente. Prueba con otra imagen.");
}
