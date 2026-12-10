// The share cards draw their text with the app's own handwriting fonts (Kalam, which also has Devanagari, and Patrick
// Hand). sharp draws text with Pango, and Pango finds fonts through fontconfig, so fontconfig is pointed at
// assets/fonts as well as the system's usual fonts. This must run before the first text is drawn in the process:
// fontconfig reads its configuration once. On macOS, Pango would otherwise ask Core Text, which ignores fontconfig.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function fontsDir(): string | null {
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const dir of [path.resolve('assets/fonts'), path.resolve('apps/server/assets/fonts'), path.resolve(here, '../../assets/fonts'), path.resolve(here, '../assets/fonts')]) {
    if (fs.existsSync(path.join(dir, 'Kalam-Bold.ttf'))) return dir;
  }
  return null;
}

let done = false;
export function setupFonts() {
  if (done) return; done = true;
  const dir = fontsDir();
  if (!dir || process.env.FONTCONFIG_FILE) return;
  try {
    const home = path.join(os.tmpdir(), 'living-book-fonts');
    fs.mkdirSync(path.join(home, 'cache'), { recursive: true });
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const system = process.platform === 'darwin' ? ['/System/Library/Fonts', '/Library/Fonts'].map((d) => `  <dir>${d}</dir>`).join('\n') : '';
    const conf = `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <include ignore_missing="yes">/etc/fonts/fonts.conf</include>
${system}
  <dir>${esc(dir)}</dir>
  <cachedir>${esc(path.join(home, 'cache'))}</cachedir>
</fontconfig>
`;
    const file = path.join(home, 'fonts.conf');
    fs.writeFileSync(file, conf);
    process.env.FONTCONFIG_FILE = file;
    if (process.platform === 'darwin' && !process.env.PANGOCAIRO_BACKEND) process.env.PANGOCAIRO_BACKEND = 'fc';
  } catch (e: any) {
    console.warn('[seo] fonts for share cards not set up:', String(e?.message).slice(0, 120));
  }
}
setupFonts();
