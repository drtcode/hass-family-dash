import { LitElement, css, html, type PropertyValues } from 'lit';
import { customElement, property, query } from 'lit/decorators.js';
import { mdiClose } from '@mdi/js';

/**
 * One sheet for every detail view (batteries, forecast, camera, event, device,
 * room). A native <dialog> opened with showModal(): the browser traps focus
 * and Esc closes it. The backdrop and a 56px close button close it too.
 * Full screen on a phone, centred on the tablet. Fires `close`, and `bodyscroll` when its content scrolls.
 */
@customElement('dash-modal')
export class DashModal extends LitElement {
  @property() label = '';
  @property({ type: Boolean }) open = false;
  /** Nearly full screen on black, title and close over the picture (cameras). */
  @property({ type: Boolean, reflect: true }) wide = false;
  /** No header: the content brings its own title and 56px close (the show sheet); a fixed height, the content scrolls inside. */
  @property({ type: Boolean, reflect: true }) bare = false;
  /** Set while something on top of the sheet (Add's popover) takes Esc: the sheet stays open. */
  holdCancel = false;
  @query('dialog') private dialog!: HTMLDialogElement;

  static styles = css`
    dialog {
      border: 0; padding: 0; color: var(--ink); background: var(--card); border-radius: var(--r-card, 24px);
      width: min(880px, 90vw); max-height: 90vh; box-shadow: 0 24px 80px rgba(0, 0, 0, .35);
      overflow: hidden; font: inherit;
    }
    dialog[open] { display: flex; flex-direction: column; animation: rise .28s cubic-bezier(.2, .7, .2, 1) both; }
    dialog::backdrop { background: rgba(10, 10, 12, .55); }
    header { display: flex; align-items: center; gap: 12px; padding: 14px 14px 6px 24px; }
    h2 { flex: 1; margin: 0; font-family: var(--font-head); font-weight: 600; font-size: 22px; line-height: 1.2; }
    .x { width: 56px; height: 56px; border: 0; border-radius: 16px; background: var(--well); color: var(--ink); display: grid; place-items: center; cursor: pointer; flex: none; }
    .x:focus-visible { outline: 2px solid var(--lamp); outline-offset: 2px; }
    .x svg { width: 24px; height: 24px; fill: currentColor; }
    .body { padding: 8px 24px 24px; overflow-y: auto; overscroll-behavior: contain; }
    :host([wide]) dialog { width: 96vw; max-width: 96vw; height: 92vh; max-height: 92vh; background: #000; color: #F2EFE9; position: relative; }
    :host([wide]) header { position: absolute; z-index: 2; top: 0; left: 0; right: 0; padding: 12px 12px 24px 20px; background: linear-gradient(rgba(0, 0, 0, .65), transparent); }
    :host([wide]) h2 { text-shadow: 0 1px 6px rgba(0, 0, 0, .6); }
    :host([wide]) .x { background: rgba(255, 255, 255, .16); color: #F2EFE9; }
    :host([wide]) .body { padding: 0; flex: 1; display: flex; overflow: hidden; }
    :host([bare]) dialog { width: min(720px, 94vw); height: calc(100vh - 48px); max-height: calc(100vh - 48px); }
    :host([bare]) header { display: none; }
    :host([bare]) .body { display: flex; flex-direction: column; min-height: 0; flex: 1; padding: 20px 20px 20px 24px; overflow: hidden; }
    ::slotted([slot='top']) { margin: 0 24px 8px !important; }
    :host([wide]) ::slotted([slot='top']) { position: absolute; z-index: 2; top: 76px; left: 20px; right: 20px; margin: 0 !important; }
    :host([bare]) ::slotted([slot='top']) { margin: 20px 24px 0 !important; }
    @keyframes rise { from { opacity: 0; transform: translateY(12px) scale(.98); } }
    @media (max-width: 760px) {
      dialog { width: 100vw; max-width: 100vw; height: 100dvh; max-height: 100dvh; border-radius: 0; }
      .body { padding: 8px 16px calc(24px + env(safe-area-inset-bottom)); flex: 1; }
      header { padding: calc(10px + env(safe-area-inset-top)) 10px 6px 16px; }
      ::slotted([slot='top']) { margin: 0 16px 8px !important; }
      :host([wide]) ::slotted([slot='top']) { top: calc(76px + env(safe-area-inset-top)); margin: 0 !important; }
      :host([bare]) ::slotted([slot='top']) { margin: calc(10px + env(safe-area-inset-top)) 16px 0 !important; }
    }
    @media (max-width: 760px) {
      :host([wide]) dialog { width: 100vw; max-width: 100vw; height: 100dvh; max-height: 100dvh; }
      :host([wide]) header { padding-top: calc(10px + env(safe-area-inset-top)); }
      :host([wide]) .body { padding: 0; }
      :host([bare]) dialog { width: 100vw; max-width: 100vw; height: 100dvh; max-height: 100dvh; border-radius: 0; }
      :host([bare]) .body { padding: calc(10px + env(safe-area-inset-top)) 16px calc(16px + env(safe-area-inset-bottom)); }
      :host([bare][cut]) .body { padding-top: 8px; } /* the line above already clears the notch */
    }
    @media (prefers-reduced-motion: reduce) { dialog[open] { animation: none; } }
  `;

  render() {
    return html`<dialog aria-label=${this.label} @cancel=${this.onCancel} @click=${this.onBackdrop}>
      <header><h2>${this.label}</h2>
        <button class="x" aria-label="Close" @click=${this.done}><svg viewBox="0 0 24 24" aria-hidden="true"><path d=${mdiClose}></path></svg></button>
      </header>
      <slot name="top"></slot>
      <div class="body" @scroll=${this.onScroll}><slot></slot></div>
    </dialog>`;
  }

  protected updated(changed: PropertyValues) {
    if (!changed.has('open')) return;
    if (this.open && !this.dialog.open) this.dialog.showModal();
    if (!this.open && this.dialog.open) this.dialog.close();
  }

  private done = () => this.dispatchEvent(new CustomEvent('close', { bubbles: true, composed: true }));
  private onCancel = (e: Event) => { e.preventDefault(); if (!this.holdCancel) this.done(); };
  /** The sheet's content scrolled: anything anchored to it (Add's popover) closes. */
  private onScroll = () => this.dispatchEvent(new CustomEvent('bodyscroll', { bubbles: true, composed: true }));
  /** A click on the dialog box itself (not its content) is the backdrop. */
  private onBackdrop = (e: MouseEvent) => {
    if (e.target !== this.dialog) return;
    const r = this.dialog.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) this.done();
  };

  disconnectedCallback() { if (this.dialog?.open) this.dialog.close(); super.disconnectedCallback(); }
}

declare global { interface HTMLElementTagNameMap { 'dash-modal': DashModal } }
