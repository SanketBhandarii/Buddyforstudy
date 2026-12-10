// The net of a cube: six coloured squares with the dots of a dice lie flat on the desk, fold up along their joins into
// a cube, turn once and open again. A slider picks one of three nets of the same cube. One step marks the 12 edges
// and the 8 corners; the last step folds six squares that are not a net: two of them land on the same face.
// A square hangs on the square it is joined to, by a hinge on their common edge, so folding is only turning hinges.
import type { Group, Object3D } from 'three';
import { TAU, lerp, smooth, type Col, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 12;
const A = 0.095;                       // the side of a square
const THICK = 0.004, Y0 = 0.0075;      // how thick the card is, and the height of the middle of the bottom square
// a square of a net: its place on squared paper (column, row), the square it is joined to, and its dots
type Sq = { cell: readonly [number, number]; on: number; dots: number };
// the dots: bottom 6, top 1; right 3, left 4; front 2, back 5 (opposite faces add up to 7)
const NETS: Sq[][] = [
  // the cross
  [{ cell: [0, 0], on: -1, dots: 6 }, { cell: [1, 0], on: 0, dots: 3 }, { cell: [-1, 0], on: 0, dots: 4 }, { cell: [0, 1], on: 0, dots: 2 }, { cell: [0, -1], on: 0, dots: 5 }, { cell: [2, 0], on: 1, dots: 1 }],
  // four in a row, one square on each side at different ends
  [{ cell: [0, 0], on: -1, dots: 6 }, { cell: [1, 0], on: 0, dots: 3 }, { cell: [-1, 0], on: 0, dots: 4 }, { cell: [2, 0], on: 1, dots: 1 }, { cell: [-1, -1], on: 2, dots: 5 }, { cell: [2, 1], on: 3, dots: 2 }],
  // the staircase
  [{ cell: [0, 0], on: -1, dots: 6 }, { cell: [1, 0], on: 0, dots: 3 }, { cell: [0, -1], on: 0, dots: 5 }, { cell: [-1, -1], on: 2, dots: 4 }, { cell: [1, 1], on: 1, dots: 2 }, { cell: [2, 1], on: 4, dots: 1 }],
];
// not a net: four in a row with both other squares on the same side. The last square would land on the front face too.
const NOT_A_NET: Sq[] = [{ cell: [0, 0], on: -1, dots: 6 }, { cell: [1, 0], on: 0, dots: 3 }, { cell: [-1, 0], on: 0, dots: 4 }, { cell: [0, 1], on: 0, dots: 2 }, { cell: [2, 0], on: 1, dots: 1 }, { cell: [2, 1], on: 4, dots: 5 }];
const COLOURS: Col[] = ['red', 'orange', 'pink', 'green', 'blue', 'purple'];
const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]],
};

type Hinge = { g: Group; dx: number; dz: number; depth: number };
type Net = { spin: Group; hinges: Hinge[]; home: readonly [number, number] };

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.24));
  const pip = kit.mat('white', { rough: 0.5 });

  const makeNet = (squares: Sq[]): Net => {
    const spin = kit.group();
    const frames: Group[] = [], middles: [number, number][] = [], depths: number[] = [], hinges: Hinge[] = [];
    squares.forEach((sq, i) => {
      let frame: Group, mid: [number, number] = [0, 0];
      if (sq.on < 0) { frame = spin; depths[i] = 0; }
      else {
        const parent = squares[sq.on]!, dx = sq.cell[0] - parent.cell[0], dz = sq.cell[1] - parent.cell[1], pm = middles[sq.on]!;
        // the hinge is in the middle of the common edge; the square lies half a side beyond it
        frame = kit.group(); frame.position.set(pm[0] + (dx * A) / 2, 0, pm[1] + (dz * A) / 2);
        frames[sq.on]!.add(frame);
        mid = [(dx * A) / 2, (dz * A) / 2];
        depths[i] = depths[sq.on]! + 1;
        hinges.push({ g: frame, dx, dz, depth: depths[i]! });
      }
      frames[i] = frame; middles[i] = mid;
      const card = kit.box(A - 0.0026, THICK, A - 0.0026, kit.mat(COLOURS[sq.dots - 1]!, { rough: 0.75 })); card.position.set(mid[0], 0, mid[1]);
      frame.add(card);
      // the dots go through the card, so they show on both sides: on the flat net and on the outside of the cube
      for (const [px, pz] of PIPS[sq.dots]!) { const dot = kit.cyl(0.0088, THICK + 0.0016, pip, 16); dot.position.set(mid[0] + px * A * 0.25, 0, mid[1] + pz * A * 0.25); dot.castShadow = false; frame.add(dot); }
    });
    // the flat net lies with its middle on the middle of the mat; the cube stands on the bottom square
    const cols = squares.map((s) => s.cell[0]), rows = squares.map((s) => s.cell[1]);
    const home = [(-(Math.min(...cols) + Math.max(...cols)) / 2) * A, (-(Math.min(...rows) + Math.max(...rows)) / 2) * A] as const;
    spin.position.set(home[0], Y0, home[1]);
    root.add(spin);
    return { spin, hinges, home };
  };
  // (the file for Apple's viewer has no slider and no steps: it needs the first net only)
  const nets = (kit.exporting ? NETS.slice(0, 1) : NETS).map(makeNet);
  const wrong = kit.exporting ? null : makeNet(NOT_A_NET);

  /** fold a net: `f` 0 flat to 1 closed. The squares next to the bottom fold first, then the ones that hang on them.
   *  `stop` holds the last square back (for the shape that is not a net). */
  const fold = (net: Net, f: number, stop = 1) => {
    net.hinges.forEach((h, i) => {
      let k = smooth((h.depth - 1) * 0.24, (h.depth - 1) * 0.24 + 0.5, f);
      if (i === net.hinges.length - 1) k *= stop;
      const angle = (k * Math.PI) / 2;
      // every square folds up, to the side of the card that is on top while the net lies flat
      h.g.rotation.z = h.dx * angle; h.g.rotation.x = -h.dz * angle;
    });
    const slide = smooth(0.15, 0.9, f);
    net.spin.position.set(lerp(net.home[0], 0, slide), Y0, lerp(net.home[1], 0, slide));
  };

  // the edges and the corners of the closed cube (they turn with it)
  const marks = kit.group(); marks.visible = false; root.add(marks);
  const edgeM = kit.mat('ink', { rough: 0.6 }), cornerM = kit.mat('yellow', { glow: 0.6, rough: 0.5 });
  const edges = kit.group(), corners = kit.group(); marks.add(edges, corners);
  const h = A / 2 + 0.001;
  for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) {
    const at = kit.v(sx * h, sy * A, sz * h);
    const ball = kit.ball(0.0092, cornerM, 14); ball.position.copy(at); ball.castShadow = false; corners.add(ball);
    // one edge from this corner along each direction, made once
    if (sx < 0) edges.add(kit.rod(at, kit.v(h, sy * A, sz * h), 0.003, edgeM));
    if (sy === 0) edges.add(kit.rod(at, kit.v(sx * h, A, sz * h), 0.003, edgeM));
    if (sz < 0) edges.add(kit.rod(at, kit.v(sx * h, sy * A, h), 0.003, edgeM));
  }
  marks.position.y = Y0;

  // the words
  const counts = ['6 faces', '12 edges', '8 corners'].map((text, i) => { const g = kit.group(kit.label(text, { height: 0.016 })); g.position.set(0.165, 0.165 - i * 0.045, 0.02); root.add(g); return g; });
  const ink = kit.mat('ink');
  const note = (text: string, at: [number, number, number], to: [number, number, number], bg?: Col) => {
    const l = kit.label(text, { height: 0.014, bg: bg ?? 'paper' }); l.position.set(...at);
    const line = kit.rod(kit.v(...at), kit.v(...to), 0.001, ink); line.castShadow = false;
    const g = kit.group(l, line); root.add(g);
    return g;
  };
  const nClash = note('two squares\nland here', [0.135, 0.185, 0.09], [0.014, 0.066, A / 2 + 0.006], 'yellow');
  const nOpen = note('this side\nstays open', [-0.14, 0.185, -0.07], [-0.01, 0.056, -A / 2]);
  // a red frame on the face where the two squares meet
  const clash = kit.group(); clash.position.set(0, Y0, A / 2 + 0.0045); root.add(clash);
  const redM = kit.mat('red', { glow: 0.7, rough: 0.5 });
  {
    const c = [kit.v(-h, 0, 0), kit.v(h, 0, 0), kit.v(h, A, 0), kit.v(-h, A, 0)];
    for (let i = 0; i < 4; i++) { const bar = kit.rod(c[i]!, c[(i + 1) % 4]!, 0.0032, redM); bar.castShadow = false; clash.add(bar); }
  }

  const show = (o: Object3D, on: boolean) => { o.visible = on; };
  return {
    root,
    update({ t, step, values, exporting }) {
      const s = exporting ? 1 : step;
      const which = exporting ? 0 : Math.min(nets.length - 1, Math.max(0, Math.round((values.net ?? 1) - 1)));
      const bad = s === 3 && !!wrong;
      const net = bad ? wrong! : nets[which]!;
      for (const n of nets) n.spin.visible = n === net;
      if (wrong) wrong.spin.visible = bad;

      let f = 0, turn = 0, stop = 1, closed = false;
      if (s === 0) f = 0.2 * (0.5 - 0.5 * Math.cos((t * TAU) / 4));          // the flat net: its squares lift a little and lie down again
      else if (s === 2) { f = 1; turn = (t / 12) * TAU; closed = true; }     // the closed cube turns
      else if (bad) {
        const c = t % 9;
        f = smooth(0.8, 4.4, c) - smooth(7.2, 8.7, c);
        // the last square cannot go down: the place is taken. It stops, and knocks on it.
        stop = 1 - smooth(0.55, 0.95, f) * (0.3 + 0.07 * Math.sin(t * 9));
        closed = f > 0.97;
      } else {
        const c = t % LOOP;
        f = smooth(1.2, 5.2, c) - smooth(8.6, 11.6, c);
        turn = TAU * smooth(5.4, 8.4, c);
      }
      fold(net, f, stop);
      net.spin.rotation.y = turn;

      // step 2: first the faces, then the edges, then the corners
      const part = s === 2 ? Math.floor((t % 9) / 3) : -1, beat = 1 + 0.18 * Math.sin(((t % 3) / 3) * Math.PI) ** 2;
      show(marks, s === 2); marks.rotation.y = turn;
      show(edges, part >= 1); show(corners, part === 2);
      for (let i = 0; i < 3; i++) { const g = counts[i]!; g.visible = s === 2; g.scale.setScalar(part === i ? beat : 1); }

      // the shape that is not a net
      show(nClash, bad && closed); show(nOpen, bad && closed);
      show(clash, bad && closed && Math.floor(t * 3.2) % 2 === 0);
    },
  };
}
