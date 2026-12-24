import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LessonImage } from '../src/content/types';

export function parseImage(svg: string, file: string): LessonImage {
  const alt = svg.match(/<title>([^<]*)<\/title>/)?.[1]?.trim();
  if (!alt) throw new Error(`${file}: нет описания картинки в <title>`);
  const size = svg.match(/<svg[^>]*\sviewBox="0 0 (\d+) (\d+)"/);
  if (!size) throw new Error(`${file}: нужен viewBox="0 0 ширина высота" в целых числах`);
  // Картинка едет вместе с текстом урока: отдельной загрузки и скачка страницы нет.
  return { src: `data:image/svg+xml,${encodeURIComponent(svg)}`, alt, width: Number(size[1]), height: Number(size[2]) };
}

export function readImage(contentDir: string, id: string): LessonImage | null {
  const path = join(contentDir, 'images', `${id}.svg`);
  return existsSync(path) ? parseImage(readFileSync(path, 'utf8'), `${id}.svg`) : null;
}
