// The address of a figure's picture carries a version. The site tells a browser to keep a library picture for a year
// (it never changes under its name), but the figure crops were cut again, sharper, under the same names. With the
// version on the address a browser that kept the old picture asks for the new one.
//
// Raise FIGURES_VERSION whenever figure crops are written again under the same names, then run
// scripts/library/stamp-figures.mts (it writes the version into every chapter on disk) and upload the chapters.
// Search results take their pictures from the index, which is older than the last re-cut: they are stamped as they
// are sent (see search/hits.ts), so the index does not have to be built again for this.
export const FIGURES_VERSION = 2;

/** a figure crop or its thumbnail: .../p012-f3.jpg, .../p012-f3.t.webp */
const FIGURE_FILE = /-f\d+(\.t)?\.(jpe?g|webp|png)$/i;

/** A figure picture's address with the current version on it. Any other address comes back as it is. */
export function figureUrl(url: string): string;
export function figureUrl(url: string | undefined): string | undefined;
export function figureUrl(url: string | undefined): string | undefined {
  if (!url) return url;
  const bare = url.split(/[?#]/)[0]!;
  return FIGURE_FILE.test(bare) ? `${bare}?v=${FIGURES_VERSION}` : url;
}

/** An address without its version (or any other query): what the file is called. */
export const bareUrl = (url: string) => url.split(/[?#]/)[0]!;
