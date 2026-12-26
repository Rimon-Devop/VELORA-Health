import { link } from './url';
import sizes from '@/data/image-sizes.json';

export function photo(id: string) {
  const entry = sizes[id as keyof typeof sizes];
  if (!entry) throw new Error(`Unknown photo ${id}`);
  const url = (width: number, format: 'avif' | 'webp') => link(`/images/${entry.stem}-${width}.${format}`);
  return {
    width: entry.width,
    height: entry.height,
    src: url(entry.widths[1] ?? entry.width, 'webp'),
    srcset: (format: 'avif' | 'webp') => entry.widths.map((w) => `${url(w, format)} ${w}w`).join(', '),
  };
}
