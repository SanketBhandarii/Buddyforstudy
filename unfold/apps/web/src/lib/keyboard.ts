// When a phone's keyboard opens, the screen gets shorter (index.html asks for that with interactive-widget). Pages in
// this app do not scroll as a whole, so the browser cannot always bring the field into view itself: the field being
// typed in is moved into view inside its own sheet or panel.
const TYPING = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]):not([type=file]), textarea, [contenteditable="true"]';

let timer = 0;
function keepFieldInView() {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    const field = document.activeElement as HTMLElement | null;
    if (!field || !field.matches(TYPING)) return;
    const r = field.getBoundingClientRect(), h = window.visualViewport?.height ?? innerHeight;
    if (r.top < 0 || r.bottom > h) field.scrollIntoView({ block: 'center', inline: 'nearest' });
  }, 80);
}

if (typeof window !== 'undefined') {
  window.visualViewport?.addEventListener('resize', keepFieldInView);
  window.addEventListener('resize', keepFieldInView);
}
