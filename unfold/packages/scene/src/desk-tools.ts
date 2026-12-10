// The tools the live tutor has for a desk model (a 3D model of an idea that stands on a real desk through the camera,
// or on the screen). The tutor chooses an action and explains it; the app runs it on the running model and says what
// really happened. The declarations go to the model from the server; `runDeskTool` runs in the browser.

export const DESK_TOOL_DECLARATIONS = [
  { name: 'get_model_state', description: 'Read what the reader sees right now: the step that is shown, every slider with its value and range, whether the model is moving and how fast, how large it stands and whether it is on a real surface through the camera. Call this before you say anything about what is on screen.', parameters: { type: 'OBJECT', properties: {} } },
  { name: 'go_to_step', description: 'Show a step of the short lesson by its number (1-based) or its title. The model then shows or holds what that step is about.', parameters: { type: 'OBJECT', properties: { step: { type: 'STRING', description: 'step number or title' } }, required: ['step'] } },
  { name: 'set_value', description: 'Move a slider of the model (a "what if"): for example the number of cells or the launch angle. The value is kept inside the slider\'s range; the result says what was really set. Only the sliders listed by get_model_state exist.', parameters: { type: 'OBJECT', properties: { slider: { type: 'STRING', description: 'slider id or label' }, value: { type: 'NUMBER' } }, required: ['slider', 'value'] } },
  { name: 'set_motion', description: 'Stop the model\'s motion (freeze it so the reader can look) or start it again.', parameters: { type: 'OBJECT', properties: { moving: { type: 'BOOLEAN' } }, required: ['moving'] } },
  { name: 'set_speed', description: 'Make the motion slower or faster: 1 is the normal speed, 0.25 is slow motion, 2 is twice as fast.', parameters: { type: 'OBJECT', properties: { speed: { type: 'NUMBER', description: 'from 0.1 to 3' } }, required: ['speed'] } },
  { name: 'turn_model', description: 'Turn the model round its upright axis so the reader sees another side: degrees, positive turns it to the reader\'s left (anticlockwise seen from above). 180 shows the back.', parameters: { type: 'OBJECT', properties: { degrees: { type: 'NUMBER' } }, required: ['degrees'] } },
  { name: 'set_size', description: 'Make the model larger or smaller: 1 is its own size (it fits on a desk), 3 fills a floor. From 0.3 to 5.', parameters: { type: 'OBJECT', properties: { size: { type: 'NUMBER' } }, required: ['size'] } },
] as const;

export type DeskToolName = (typeof DESK_TOOL_DECLARATIONS)[number]['name'];
export type DeskToolResult = Record<string, unknown> & { ok: boolean };

/** What the tools need from the running model: the page gives these (see apps/web/src/desk). */
export type DeskHands = {
  title: string;
  steps: { title: string; say: string }[];
  controls: { id: string; label: string; min: number; max: number; step: number; unit?: string }[];
  step(): number;
  values(): Record<string, number>;
  moving(): boolean;
  speed(): number;
  size(): number;
  onSurface(): boolean;
  setStep(index: number): void;
  setValue(id: string, value: number): void;
  setMoving(moving: boolean): void;
  setSpeed(speed: number): void;
  turn(degrees: number): void;
  setSize(size: number): void;
};

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase();
const round = (v: number) => Math.round(v * 1000) / 1000;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function deskState(h: DeskHands) {
  const i = h.step(), values = h.values();
  return {
    model: h.title,
    step: { number: i + 1, of: h.steps.length, title: h.steps[i]?.title ?? '', says: h.steps[i]?.say ?? '' },
    steps: h.steps.map((s, k) => `${k + 1}. ${s.title}`),
    sliders: h.controls.map((c) => ({ id: c.id, label: c.label, value: round(values[c.id] ?? 0), min: c.min, max: c.max, unit: c.unit ?? '' })),
    moving: h.moving(), speed: round(h.speed()), size: round(h.size()), onARealSurface: h.onSurface(),
  };
}

/** Run one tool call on the model. Never throws: a call that cannot be done says why, so the tutor can tell the reader. */
export function runDeskTool(h: DeskHands, name: string, args: Record<string, unknown> = {}): DeskToolResult {
  switch (name) {
    case 'get_model_state': return { ok: true, ...deskState(h) };
    case 'go_to_step': {
      const want = norm(args.step), n = Number(want);
      let i = Number.isInteger(n) && n >= 1 && n <= h.steps.length ? n - 1 : h.steps.findIndex((s) => norm(s.title) === want);
      if (i < 0) i = h.steps.findIndex((s) => want.length >= 3 && norm(s.title).includes(want));
      if (i < 0) return { ok: false, reason: `there is no step "${String(args.step ?? '').slice(0, 40)}"`, steps: h.steps.map((s, k) => `${k + 1}. ${s.title}`) };
      h.setStep(i);
      return { ok: true, step: { number: i + 1, of: h.steps.length, title: h.steps[i]!.title, says: h.steps[i]!.say } };
    }
    case 'set_value': {
      const want = norm(args.slider), value = Number(args.value);
      const c = h.controls.find((x) => norm(x.id) === want) ?? h.controls.find((x) => norm(x.label) === want) ?? h.controls.find((x) => want.length >= 3 && norm(x.label).includes(want)) ?? (h.controls.length === 1 && !want ? h.controls[0] : undefined);
      if (!c) return { ok: false, reason: h.controls.length ? `there is no slider "${String(args.slider ?? '').slice(0, 40)}"` : 'this model has no sliders', sliders: h.controls.map((x) => x.label) };
      if (!Number.isFinite(value)) return { ok: false, reason: 'a number is needed' };
      const set = clamp(Math.round(value / c.step) * c.step, c.min, c.max);
      h.setValue(c.id, set);
      return { ok: true, slider: c.label, value: round(set), unit: c.unit ?? '', ...(set !== value ? { note: `the slider goes from ${c.min} to ${c.max} in steps of ${c.step}` } : {}) };
    }
    case 'set_motion': { const moving = args.moving !== false && norm(args.moving) !== 'false'; h.setMoving(moving); return { ok: true, moving }; }
    case 'set_speed': {
      const v = Number(args.speed);
      if (!Number.isFinite(v) || v <= 0) return { ok: false, reason: 'a speed above zero is needed (1 is normal)' };
      const set = clamp(v, 0.1, 3);
      h.setSpeed(set); h.setMoving(true);
      return { ok: true, speed: round(set) };
    }
    case 'turn_model': {
      const d = Number(args.degrees);
      if (!Number.isFinite(d)) return { ok: false, reason: 'a number of degrees is needed' };
      h.turn(clamp(d, -720, 720));
      return { ok: true, turnedBy: round(clamp(d, -720, 720)) };
    }
    case 'set_size': {
      const v = Number(args.size);
      if (!Number.isFinite(v) || v <= 0) return { ok: false, reason: 'a size above zero is needed (1 is its own size)' };
      const set = clamp(v, 0.3, 5);
      h.setSize(set);
      return { ok: true, size: round(set), ...(h.onSurface() ? {} : { note: 'on the screen this moves the view closer or further' }) };
    }
    default: return { ok: false, reason: `unknown tool ${name}` };
  }
}
