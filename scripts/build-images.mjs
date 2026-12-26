/**
 * Derives the responsive AVIF/WebP set from the approved image masters.
 *
 *   node scripts/build-images.mjs <folder-with-master-jpgs>
 *
 * Masters are never committed. Output goes to public/images and the size table
 * used by the <Photo> component is written to src/data/image-sizes.json.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const source = process.argv[2];
if (!source) {
  console.error('Usage: node scripts/build-images.mjs <folder-with-master-jpgs>');
  process.exit(1);
}

const outDir = path.resolve('public/images');
await mkdir(outDir, { recursive: true });

const files = (await readdir(source)).filter((name) => /^a\d\d-.+\.jpg$/.test(name)).sort();
const sizes = {};

await Promise.all(
  files.map(async (file) => {
    const input = await readFile(path.join(source, file));
    const { width, height } = await sharp(input).metadata();
    const stem = path.basename(file, '.jpg');
    const id = stem.slice(0, 3).toUpperCase();
    const isPortrait = Number(id.slice(1)) >= 15;
    const widths = [...(isPortrait ? [320, 640, 960] : [480, 800, 1200]), ...(isPortrait ? [] : [width])];

    for (const w of widths) {
      const resized = sharp(input).resize({ width: w, withoutEnlargement: true });
      await resized
        .clone()
        .avif({ quality: 52, effort: 5 })
        .toFile(path.join(outDir, `${stem}-${w}.avif`));
      await resized
        .clone()
        .webp({ quality: 74, effort: 5 })
        .toFile(path.join(outDir, `${stem}-${w}.webp`));
    }
    sizes[id] = { stem, width, height, widths, sha256: createHash('sha256').update(input).digest('hex') };
  }),
);

const ordered = Object.fromEntries(Object.entries(sizes).sort(([a], [b]) => a.localeCompare(b)));
await writeFile('src/data/image-sizes.json', `${JSON.stringify(ordered, null, 2)}\n`);
console.log(`Wrote ${files.length} image sets to ${outDir}`);
