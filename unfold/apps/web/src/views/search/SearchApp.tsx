// The search results and the gallery of diagrams, graphs and charts. Routed here:
//   /search?q=...&class=&subject=&type=&kind=   results for a query
//   /diagrams?kind=&class=&subject=             the gallery
//   /diagrams/<figureId>                         one figure
import { SiteShell } from '../../components/SiteShell';
import { SearchView } from './SearchView';
import { GalleryView } from './GalleryView';
import { FigureView } from './FigureView';

export function SearchApp({ path }: { path: string }) {
  const params = new URLSearchParams(location.search);
  const one = /^\/diagrams\/([^/]+)/.exec(path);
  if (one) return <SiteShell place="diagrams"><FigureView id={decodeURIComponent(one[1]!)} /></SiteShell>;
  if (path.startsWith('/diagrams')) return <SiteShell place="diagrams"><GalleryView params={params} /></SiteShell>;
  const q = params.get('q') ?? '';
  return <SiteShell place="search" searchText={q}><SearchView params={params} /></SiteShell>;
}
