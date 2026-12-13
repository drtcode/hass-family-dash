// @font-face inside a shadow root is ignored by browsers, so the faces are
// declared once on the document. Vite inlines both files into dash.js. They are
// Latin subsets (scripts/fonts.mjs); other scripts use the system font.
import switzer from './assets/fonts/switzer.woff2?url';
import generalSans from './assets/fonts/general-sans.woff2?url';
import { unicodeRange } from './font-ranges';

export function injectFonts(): void {
  if (document.head.querySelector('style[data-family-dash-fonts]')) return;
  const s = document.createElement('style');
  s.dataset.familyDashFonts = '';
  s.textContent =
    `@font-face{font-family:'Switzer';src:url(${switzer}) format('woff2');font-weight:100 900;font-display:swap;unicode-range:${unicodeRange}}` +
    `@font-face{font-family:'General Sans';src:url(${generalSans}) format('woff2');font-weight:200 700;font-display:swap;unicode-range:${unicodeRange}}`;
  document.head.appendChild(s);
}
