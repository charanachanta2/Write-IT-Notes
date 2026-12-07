/** Pictures are stored inside the document, so large photos are scaled down first. */
const MAX_EDGE = 1600;
const MAX_INPUT_BYTES = 25 * 1024 * 1024;

const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the picture.'));
    reader.readAsDataURL(blob);
  });

export const isImageFile = (file: File) => file.type.startsWith('image/');

export async function imageFileToDataUrl(file: File): Promise<{ src: string; alt: string }> {
  if (file.size > MAX_INPUT_BYTES) throw new Error('That picture is larger than 25 MB.');
  const alt = file.name.replace(/\.[^.]+$/, '');

  // GIF and SVG would lose their animation / sharpness on a canvas.
  if (file.type === 'image/gif' || file.type === 'image/svg+xml') {
    if (file.size > 4 * 1024 * 1024) throw new Error('GIF and SVG pictures must be under 4 MB.');
    return { src: await readAsDataUrl(file), alt };
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('That file could not be opened as a picture.');
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= 600 * 1024 && /^image\/(png|jpeg)$/.test(file.type)) {
    bitmap.close();
    return { src: await readAsDataUrl(file), alt };
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare the picture.');
  const png = file.type === 'image/png';
  if (!png) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { src: canvas.toDataURL(png ? 'image/png' : 'image/jpeg', 0.86), alt };
}

/** Opens the system picture chooser. Resolves null when cancelled. */
export function pickImageFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = true;
    input.onchange = () => resolve(Array.from(input.files ?? []));
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}
