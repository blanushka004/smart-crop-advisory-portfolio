import { z } from 'zod';

export function requiredNumber(data: FormData, name: string, min: number, max = Number.MAX_SAFE_INTEGER) {
  const value = data.get(name);
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Enter ${name}.`);
  return z.number().finite().min(min).max(max).parse(Number(value));
}

export function validateImageDataUri(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Select a JPEG, PNG or WebP image.');
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || match[2].length % 4 !== 0 || match[2].length > Math.ceil(4 * 1024 * 1024 / 3) * 4) throw new Error('Upload a valid JPEG, PNG or WebP image up to 4 MB.');
  const prefix = match[2];
  if ((match[1] === 'jpeg' && !prefix.startsWith('/9j/')) || (match[1] === 'png' && !prefix.startsWith('iVBORw0KGgo')) || (match[1] === 'webp' && !prefix.startsWith('UklGR'))) throw new Error('The file contents do not match the image type.');
  return value;
}
