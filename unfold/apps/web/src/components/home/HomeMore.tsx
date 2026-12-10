// The homepage after its story (loaded on its own, after the first picture is up): any book under the phone, the
// library, the search, every learner, stories, teachers, trust, and the last call.
import { useEffect, type RefObject } from 'react';
import { AnyBook } from './AnyBook';
import { Library } from './Library';
import { SearchDemo } from './SearchDemo';
import { Learners } from './Learners';
import { Stories } from './Stories';
import { Teachers } from './Teachers';
import { Trust, Closing } from './Trust';
import type { Showcase } from './data';

type Props = { scroller: RefObject<HTMLElement | null>; show: Showcase; onScan: () => void; onPhoto: (file: File) => void; tryNote: string };

export default function HomeMore({ scroller, show, onScan, onPhoto, tryNote }: Props) {
  // a link to one of these parts (/#library) is followed once they are here
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    const el = id ? document.getElementById(id) : null;
    if (el && scroller.current?.contains(el)) el.scrollIntoView({ block: 'start' });
  }, [scroller]);
  return (
    <>
      <AnyBook scroller={scroller} />
      <Library scroller={scroller} lessons={show.lessons} />
      <SearchDemo />
      <Learners />
      <Stories stories={show.stories} />
      <Teachers />
      <Trust />
      <Closing onScan={onScan} onPhoto={onPhoto} tryNote={tryNote} />
    </>
  );
}
