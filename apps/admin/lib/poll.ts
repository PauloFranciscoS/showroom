/** Intervalo que só dispara com a aba visível; ao voltar, faz um tick imediato. */
export function startVisibleInterval(fn: () => void, ms: number): () => void {
  const tick = () => {
    if (typeof document !== 'undefined' && document.hidden) return;
    fn();
  };
  const id = setInterval(tick, ms);
  const onVis = () => {
    if (!document.hidden) fn();
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVis);
  }
  return () => {
    clearInterval(id);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVis);
    }
  };
}
