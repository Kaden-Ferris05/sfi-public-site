// still.ts — the hero's still picture: the fly-over's opening frame, in a wide shape and, for phones held upright, a tall
// one. The page's preload and the picture itself both come from here, so the two always ask for the same file
// (BUILD-GUIDE §14).
import { getImage } from 'astro:assets';
import wide from '../../../assets/images/home/fly-over-wide.webp';
import tall from '../../../assets/images/home/fly-over-tall.webp';

// The picture covers the hero, so it is as wide as the screen, or wider when the screen is the taller shape.
const shapes = [
  { src: tall, media: '(max-aspect-ratio: 4/5)', widths: [480, 640, 800, 1080], sizes: 'max(100vw, 50vh)' },
  { src: wide, media: '(min-aspect-ratio: 801/1000)', widths: [960, 1280, 1600, 1920, 2560], sizes: 'max(100vw, 178vh)' },
];

export const stills = await Promise.all(shapes.map(async ({ src, media, widths, sizes }) => {
  const image = await getImage({ src, widths, format: 'avif', quality: 45 });
  return { media, sizes, srcset: image.srcSet.attribute };
}));

export const fallback = await getImage({ src: wide, width: 1600, format: 'webp', quality: 70 });
