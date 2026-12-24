import { markdownToTxt } from '@/utils/markdownToTxt';

import { bauble, ornaments, sprig, star } from './festiveArt';
import { artUrl } from './illustrations';
import { wrapLetter } from './saveCard';

// lobe-design-ignore-file LOBE-RAW-COLOR: a canvas cannot read CSS variables; the export keeps the light card palette.
const paper = '#F6F5F1';
const ink = '#392F25';
const muted = '#62584F';
const red = '#9E151C';
const pine = '#267F4F';

const colors = {
  berry: '#A51420',
  candle: '#FFDC81',
  fur: '#FFFCF5',
  gold: '#E7A32C',
  spruce: pine,
  spruceShade: '#155A38',
};

function drawCorner(c: CanvasRenderingContext2D, right: boolean) {
  const { ball, star: point } = ornaments(right);
  c.save();
  c.translate(right ? c.canvas.width : 0, 20);
  c.scale(right ? -1.22 : 1.22, 1.22);
  c.fillStyle = colors.gold;
  c.fillRect(ball[0] - 1, 0, 2, ball[1] - 24);
  c.fillRect(point[0] - 1, 0, 2, point[1] - 20);
  for (const [tone, path] of sprig) {
    c.fillStyle = colors[tone];
    c.fill(new Path2D(path));
  }
  c.save();
  c.translate(ball[0], ball[1]);
  for (const [tone, path] of bauble) {
    c.fillStyle = colors[tone];
    c.fill(new Path2D(path));
  }
  c.restore();
  c.translate(point[0], point[1]);
  c.fillStyle = colors.gold;
  c.fill(new Path2D(star));
  c.restore();
}

export interface ChatLine {
  speaker: 'guest' | 'santa' | 'aside';
  text: string;
}

// Bound each PNG to a mobile-friendly canvas. Keep complete messages together
// unless a single message (for example many line breaks) exceeds a page.
export function paginateChat(lines: ChatLine[], wrap: (text: string, aside: boolean) => string[]) {
  type Message = { speaker: ChatLine['speaker']; rows: string[]; height: number };
  const pages: { messages: Message[]; height: number }[] = [];
  const limit = 7100;
  for (const { speaker, text } of lines) {
    const aside = speaker === 'aside';
    const rowHeight = aside ? 48 : 60;
    const spacing = aside ? 24 : 134;
    const batch = Math.floor((limit - spacing) / rowHeight);
    const wrapped = wrap(text, aside);
    for (let i = 0; i < wrapped.length; i += batch) {
      const rows = wrapped.slice(i, i + batch);
      const height = rows.length * rowHeight + spacing;
      let page = pages.at(-1);
      if (!page || page.height + height > limit) {
        page = { messages: [], height: 0 };
        pages.push(page);
      }
      page.height += height;
      page.messages.push({ speaker, rows, height });
    }
  }
  return pages;
}

interface Labels {
  guest: string;
  santa: string;
  title: string;
}

async function avatarArt() {
  const src = artUrl('santa-avatar');
  if (!src) return;
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = src;
  try {
    await image.decode();
    return image;
  } catch {
    return;
  }
}

export async function prepareChat(lines: ChatLine[], labels: Labels) {
  const [avatar] = await Promise.all([avatarArt(), document.fonts.ready]);
  const family = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d');
  if (!c) throw new Error('Canvas unavailable');
  const pages = paginateChat(lines, (text, aside) => {
    c.font = `${aside ? 32 : 40}px ${family}`;
    return wrapLetter(markdownToTxt(text) || text, (row) => c.measureText(row).width <= 748);
  });
  return {
    count: pages.length,
    async render(index: number) {
      const page = pages[index];
      canvas.width = 1080;
      canvas.height = page.height + 414;
      const write = (
        text: string,
        x: number,
        y: number,
        size: number,
        color: string,
        weight = 400,
        max = 910,
      ) => {
        c.fillStyle = color;
        c.font = `${weight} ${size}px ${family}`;
        c.fillText(text, x, y, max);
      };
      c.fillStyle = paper;
      c.fillRect(0, 0, 1080, canvas.height);
      drawCorner(c, false);
      drawCorner(c, true);
      c.fillStyle = red;
      c.fillRect(0, 0, 1080, 20);
      c.textAlign = 'center';
      if (avatar) {
        c.save();
        c.beginPath();
        c.arc(540, 102, 54, 0, 2 * Math.PI);
        c.clip();
        c.drawImage(avatar, 486, 48, 108, 108);
        c.restore();
      }
      write(labels.title, 540, 222, 54, red, 700, 735);
      c.textAlign = 'left';
      let top = 292;
      for (const { speaker, rows, height } of page.messages) {
        const mine = speaker === 'guest';
        const aside = speaker === 'aside';
        c.font = `${aside ? 32 : 40}px ${family}`;
        const width =
          64 + Math.min(748, Math.max(100, ...rows.map((row) => c.measureText(row).width)));
        const x = mine ? 1012 - width : 68;
        if (!aside) {
          c.textAlign = mine ? 'right' : 'left';
          write(
            mine ? labels.guest : labels.santa,
            mine ? 1012 : 68,
            top + 30,
            31,
            mine ? pine : red,
            600,
          );
          c.textAlign = 'left';
          c.fillStyle = mine ? '#DCEDE2' : '#FFFEFB';
          c.beginPath();
          c.roundRect(x, top + 50, width, height - 86, mine ? [34, 8, 34, 34] : [8, 34, 34, 34]);
          c.fill();
        }
        for (const [i, row] of rows.entries()) {
          write(
            row,
            x + 32,
            top + (aside ? 16 : 115) + i * (aside ? 48 : 60),
            aside ? 32 : 40,
            aside ? pine : ink,
            400,
            748,
          );
        }
        top += height;
      }
      c.textAlign = 'center';
      write(
        ['smai.ai', pages.length > 1 ? `${index + 1} / ${pages.length}` : '']
          .filter(Boolean)
          .join('    ·    '),
        540,
        canvas.height - 58,
        30,
        muted,
      );
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      canvas.height = 0;
      if (!blob) throw new Error('Empty image');
      return blob;
    },
  };
}
