/**
 * Font types and helpers shared by the `opengraph-image` routes.
 *
 * The faces themselves are bundled and read by `./card/fonts`, which is
 * colocated with the TTFs so Next's file tracer can resolve them.
 */
/** The CSS weight domain Satori accepts — wider than the weights we ship. */
export type OgFontWeight = 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;

export interface OgFont {
  name: string;
  data: ArrayBuffer;
  /** Satori matches the closest available weight. */
  weight: OgFontWeight;
  style: 'normal';
}

/**
 * Drops the fonts that failed to load.
 *
 * Returns `undefined` — not `[]` — when nothing loaded. Satori throws on an
 * empty font list (a 500 for the whole route); omitting the option entirely
 * makes `next/og` fall back to its own bundled Noto Sans, so the card is ugly
 * but still a valid PNG.
 */
export function satoriFonts(candidates: (OgFont | null)[]): OgFont[] | undefined {
  const fonts = candidates.filter((f): f is OgFont => f !== null);
  return fonts.length > 0 ? fonts : undefined;
}

/**
 * Loads the shared card font set, which is the site's own: Archivo Black for
 * display type, Archivo for body, and JetBrains Mono for the eyebrow and
 * pills. Archivo Black is a single-weight family — there is no bold of it, so
 * nothing on a card should ask for one.
 *
 * All four are bundled (see `./card/fonts`). They used to be fetched from
 * Google Fonts on every render, which is a network round trip inside an image
 * render that fails silently: the card simply came out in whichever faces
 * happened to load. A card specified with a mono eyebrow came out in Satori's
 * own fallback face that way.
 *
 * Returns `undefined` (not `[]`) when nothing loaded — see `satoriFonts`.
 */
export async function loadCardFonts(options: { mono?: boolean } = {}): Promise<OgFont[] | undefined> {
  const { readArchivoBlack, readArchivoRegular, readArchivoSemiBold, readMonoBold, toFont } = await import(
    './card/fonts'
  );
  const [archivoBlack, archivoRegular, archivoSemiBold, mono] = await Promise.all([
    readArchivoBlack(),
    readArchivoRegular(),
    readArchivoSemiBold(),
    options.mono ? readMonoBold() : Promise.resolve(null),
  ]);
  return satoriFonts([
    toFont('Archivo Black', 400, archivoBlack),
    toFont('Archivo', 400, archivoRegular),
    toFont('Archivo', 600, archivoSemiBold),
    toFont('JetBrains Mono', 700, mono),
  ]);
}
