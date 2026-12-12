export type GraphicsQuality = 'low' | 'medium' | 'high';

const STORAGE_KEY = 'solta_carta_graphics_quality';
const listeners = new Set<(q: GraphicsQuality) => void>();

export const GRAPHICS_LABELS: Record<GraphicsQuality, string> = {
  low: 'Baixo (60 FPS)',
  medium: 'Médio',
  high: 'Alto (Neon VIP)',
};

export function loadGraphicsQuality(): GraphicsQuality {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === 'low' || raw === 'medium' || raw === 'high') return raw;
  } catch {
    // ignore storage errors
  }
  return 'high';
}

export function saveGraphicsQuality(q: GraphicsQuality): void {
  try {
    localStorage.setItem(STORAGE_KEY, q);
  } catch {
    // ignore storage errors
  }
  for (const cb of listeners) cb(q);
}

export function cycleGraphicsQuality(current: GraphicsQuality): GraphicsQuality {
  const order: GraphicsQuality[] = ['high', 'medium', 'low'];
  const next = order[(order.indexOf(current) + 1) % order.length]!;
  saveGraphicsQuality(next);
  return next;
}

export function onGraphicsQualityChange(cb: (q: GraphicsQuality) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
