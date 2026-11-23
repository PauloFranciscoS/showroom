/** Nome físico do ficheiro (ex. token gerado), não o `originalname` do multipart. */
export function storedObjectLeafFromResult(stored: { url: string; filename: string }) {
  const fromUrl = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      try {
        const parts = new URL(trimmed).pathname.split('/').filter(Boolean);
        const last = parts[parts.length - 1];
        if (last && /^[a-zA-Z0-9._-]+$/.test(last)) return last;
      } catch {
        /* ignore */
      }
    }
    if (trimmed.startsWith('/api/media/files/')) {
      const last = trimmed.split('/').pop();
      if (last && /^[a-zA-Z0-9._-]+$/.test(last)) return last;
    }
    const tail = trimmed.split('/').pop()?.split('?')[0];
    if (tail && /^[a-zA-Z0-9._-]+$/.test(tail)) return tail;
    return null;
  };
  return (
    fromUrl(stored.url) ||
    stored.filename.replace(/[^a-zA-Z0-9._-]/g, '') ||
    'logo.png'
  );
}
