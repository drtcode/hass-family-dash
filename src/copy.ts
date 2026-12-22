// Puts a line of text on the clipboard (I-021). navigator.clipboard exists only on https or localhost, and many houses open
// Home Assistant on plain http, so there is an older way behind it.

/**
 * True when the text is on the clipboard. `box` is an element inside the open dialog: the old way needs a text field that can take
 * focus, and outside an open dialog nothing can. `back` gets the focus back.
 */
export async function copyText(text: string, box: HTMLElement, back: HTMLElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch { /* no clipboard here (plain http) or it was refused: the old way below */ }
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.setAttribute('aria-hidden', 'true');
  field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0';
  box.after(field);
  let ok = false;
  try {
    field.focus();
    field.select();
    ok = document.execCommand('copy');
  } catch { /* the old command is gone in this browser: the caller says to copy by hand */ }
  field.remove();
  back.focus();
  return ok;
}
