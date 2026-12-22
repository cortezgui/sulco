export const AVATAR_BUCKET = 'avatars';
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

export const AVATAR_MIME_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function avatarPublicUrl(objectPath) {
  if (!objectPath) return null;
  const base = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  if (!base) return null;
  const encoded = String(objectPath)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${base}/storage/v1/object/public/${AVATAR_BUCKET}/${encoded}`;
}

/**
 * Detecta o tipo real da imagem pelos magic bytes (não confia só no header).
 * @returns {'image/jpeg' | 'image/png' | 'image/webp' | null}
 */
export function detectImageMime(buffer) {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * Validação de avatar no servidor: tamanho, tipo declarado e magic bytes.
 * @param {unknown} buffer
 * @param {string | undefined} declaredMime
 * @returns {{ ok: true, mime: string, ext: string } | { ok: false, status: number, error: string }}
 */
export function validateAvatar(buffer, declaredMime) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { ok: false, status: 400, error: 'Envie uma imagem JPEG, PNG ou WebP.' };
  }
  if (buffer.length > AVATAR_MAX_BYTES) {
    return { ok: false, status: 413, error: 'A imagem pode ter no máximo 2 MB.' };
  }
  const mime = String(declaredMime || '').split(';')[0].trim().toLowerCase();
  if (!AVATAR_MIME_TYPES[mime]) {
    return { ok: false, status: 415, error: 'Formato não permitido. Use JPEG, PNG ou WebP.' };
  }
  const detected = detectImageMime(buffer);
  if (!detected || detected !== mime) {
    return { ok: false, status: 415, error: 'O arquivo não corresponde a uma imagem JPEG, PNG ou WebP válida.' };
  }
  return { ok: true, mime, ext: AVATAR_MIME_TYPES[mime] };
}
