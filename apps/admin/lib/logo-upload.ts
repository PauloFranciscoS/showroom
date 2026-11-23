export const LOGO_MAX_BYTES = 512 * 1024;
export const LOGO_MAX_PX = 512;
export const LOGO_MAX_SVG_BYTES = 256 * 1024;

export const LOGO_UPLOAD_HINT =
  'PNG, JPEG ou WebP (recomendado). Máximo 512 KB e 512×512 pixels. SVG até 256 KB.';

export async function validateLogoFileBeforeUpload(file: File): Promise<string | null> {
  const mime = (file.type || '').split(';')[0].trim().toLowerCase();
  const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
  if (!allowed.includes(mime)) {
    return 'Formato não suportado. Use PNG, JPEG, WebP ou SVG.';
  }
  if (mime === 'image/svg+xml') {
    if (file.size > LOGO_MAX_SVG_BYTES) {
      return `SVG demasiado grande (máx. ${Math.round(LOGO_MAX_SVG_BYTES / 1024)} KB).`;
    }
    return null;
  }
  if (file.size > LOGO_MAX_BYTES) {
    return `Ficheiro demasiado grande (máx. ${Math.round(LOGO_MAX_BYTES / 1024)} KB).`;
  }
  try {
    const dims = await readImageDimensions(file);
    if (dims && (dims.w > LOGO_MAX_PX || dims.h > LOGO_MAX_PX)) {
      return `Imagem demasiado grande (máx. ${LOGO_MAX_PX}×${LOGO_MAX_PX} px). Redimensione antes de enviar.`;
    }
  } catch {
    return 'Não foi possível ler a imagem. Tente outro ficheiro.';
  }
  return null;
}

function readImageDimensions(file: File): Promise<{ w: number; h: number } | null> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ w: img.naturalWidth, h: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('load failed'));
    };
    img.src = url;
  });
}
