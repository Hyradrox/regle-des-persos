/**
 * Thème d'après un personnage : les couleurs vives de son image (cheveux, yeux, tenue) deviennent
 * les couleurs de l'application. Chaque couleur est ajustée pour rester lisible : texte blanc sur
 * les dégradés (boutons), texte coloré sur le fond, en mode sombre comme en mode clair (contraste
 * WCAG d'au moins 4,5:1). Fonctions pures, testées dans tests/theme.test.ts.
 */

export type Rgb = [number, number, number];
export type Scheme = 'dark' | 'light';

/** Fonds de l'application (src/styles/app.css). */
const BACKGROUND: Record<Scheme, Rgb> = { dark: [11, 10, 22], light: [246, 243, 255] };
const WHITE: Rgb = [255, 255, 255];

/** Variables CSS remplacées par le thème (et retirées quand on l'enlève). */
export const THEME_KEYS = ['--primary', '--primary-strong', '--primary-soft', '--accent', '--grad', '--grad-text', '--glow', '--page-glow'] as const;

export function hslToRgb(h: number, s: number, l: number): Rgb {
  const S = s / 100;
  const L = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = S * Math.min(L, 1 - L);
  const f = (n: number) => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

function luminance([r, g, b]: Rgb): number {
  const c = (v: number) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
}

export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Luminosité la plus proche de `start` (en allant vers `step`) qui atteint le contraste voulu. */
export function fitLightness(h: number, s: number, start: number, step: 1 | -1, against: Rgb, min = 4.5): number {
  let l = start;
  while (l > 0 && l < 100 && contrast(hslToRgb(h, s, l), against) < min) l += step;
  return Math.max(0, Math.min(100, l));
}

/** Teinte, saturation et valeur (modèle TSV) d'un pixel. */
function hsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max ? d / max : 0, max / 255];
}

const hueDistance = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

/**
 * Deux teintes dominantes parmi les couleurs vives d'une image (pixels RGBA). Les couleurs ternes,
 * trop sombres ou transparentes sont ignorées, et la peau (orangé peu saturé) compte peu : le
 * thème vient des cheveux, des yeux, de la tenue. Null si l'image est presque grise.
 */
export function dominantHues(rgba: ArrayLike<number>): [number, number] | null {
  const weight = new Array<number>(36).fill(0);
  const sum = new Array<number>(36).fill(0);
  let total = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    const [h, s, v] = hsv(rgba[i], rgba[i + 1], rgba[i + 2]);
    if (s < 0.25 || v < 0.25) continue;
    let w = s * s * v;
    if (h >= 12 && h <= 42 && s < 0.5) w *= 0.25; // peau
    const bin = Math.min(35, Math.floor(h / 10));
    weight[bin] += w;
    sum[bin] += w * h;
    total += w;
  }
  const pixels = rgba.length / 4;
  if (!pixels || total < pixels * 0.02) return null;
  // Lissage : une teinte à cheval sur deux cases compte pour les deux.
  const smooth = weight.map((w, i) => w + 0.5 * (weight[(i + 35) % 36] + weight[(i + 1) % 36]));
  const order = smooth.map((w, i) => [w, i] as const).sort((a, b) => b[0] - a[0]);
  const hueOf = (bin: number) => (weight[bin] ? sum[bin] / weight[bin] : bin * 10 + 5);
  const first = hueOf(order[0][1]);
  const second = order.find(([w, i]) => w >= order[0][0] * 0.2 && hueDistance(hueOf(i), first) >= 40);
  return [Math.round(first), Math.round(second ? hueOf(second[1]) : (first + 40) % 360)];
}

/** Moyenne de deux teintes sur le cercle (le chemin le plus court). */
function midHue(a: number, b: number): number {
  const d = ((b - a + 540) % 360) - 180;
  return Math.round((a + d / 2 + 360) % 360);
}

const hsl = (h: number, s: number, l: number) => `hsl(${h} ${s}% ${l}%)`;
const hsla = (h: number, s: number, l: number, a: number) => `hsl(${h} ${s}% ${l}% / ${a})`;

/** Variables CSS du thème pour deux teintes, lisibles sur le fond du mode donné. */
export function themeVars(h1: number, h2: number, scheme: Scheme): Record<(typeof THEME_KEYS)[number], string> {
  const bg = BACKGROUND[scheme];
  const mid = midHue(h1, h2);
  // Dégradé des boutons : texte blanc dessus.
  const onWhite = (h: number) => hsl(h, 72, fitLightness(h, 72, 50, -1, WHITE));
  const grad = `linear-gradient(135deg, ${onWhite(h1)} 0%, ${onWhite(mid)} 55%, ${onWhite(h2)} 100%)`;
  if (scheme === 'dark') {
    return {
      '--primary': hsl(h1, 75, fitLightness(h1, 75, 62, 1, bg, 3)),
      '--primary-strong': hsl(h1, 90, fitLightness(h1, 90, 84, 1, bg)),
      '--primary-soft': hsla(h1, 80, 60, 0.18),
      '--accent': hsl(h2, 85, fitLightness(h2, 85, 70, 1, bg)),
      '--grad': grad,
      '--grad-text': `linear-gradient(90deg, ${hsl(h1, 90, 84)}, ${hsl(h2, 90, 82)} 55%, ${hsl(mid, 90, 80)})`,
      '--glow': `0 10px 28px ${hsla(h1, 80, 50, 0.35)}`,
      '--page-glow': `radial-gradient(1100px 600px at 0% -10%, ${hsla(h1, 75, 55, 0.28)}, transparent 60%), radial-gradient(900px 520px at 110% 0%, ${hsla(h2, 75, 55, 0.2)}, transparent 60%)`,
    };
  }
  const dark = (h: number, s: number, start: number, min = 4.5) => hsl(h, s, fitLightness(h, s, start, -1, bg, min));
  return {
    '--primary': dark(h1, 65, 45, 3),
    '--primary-strong': dark(h1, 70, 35),
    '--primary-soft': hsla(h1, 70, 45, 0.1),
    '--accent': dark(h2, 75, 42),
    '--grad': grad,
    '--grad-text': `linear-gradient(90deg, ${dark(h1, 70, 38)}, ${dark(h2, 70, 38)} 60%, ${dark(mid, 70, 38)})`,
    '--glow': `0 10px 24px ${hsla(h1, 80, 50, 0.22)}`,
    '--page-glow': `radial-gradient(1100px 600px at 0% -10%, ${hsla(h1, 85, 75, 0.35)}, transparent 60%), radial-gradient(900px 520px at 110% 0%, ${hsla(h2, 85, 75, 0.22)}, transparent 60%)`,
  };
}
