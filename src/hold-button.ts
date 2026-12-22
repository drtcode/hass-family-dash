import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

/**
 * A button that only fires after being held: for locks, the alarm and
 * grown-up mode. Pointer and keyboard (Space/Enter) both work; letting go
 * early cancels. Fires `confirm`.
 */
@customElement('hold-button')
export class HoldButton extends LitElement {
  @property() label = '';
  @property({ type: Number }) duration = 1200;
  /** An icon (SVG path) above a short label, like a rail button. */
  @property({ reflect: true }) icon?: string;
  /** Screen-reader name, when the visible label is short. */
  @property() spoken = '';
  @property({ type: Boolean, reflect: true }) busy = false;
  /** Off, with its label unchanged: a hold can't start, and one in progress stops. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  @state() private progress = 0;
  private raf = 0;
  private started = 0;

  static styles = css`
    :host { display: inline-flex; }
    button {
      position: relative; overflow: hidden; flex: 1;
      min-height: var(--hold-h, var(--tap, 44px)); padding: 0 var(--hold-pad, 18px);
      border: 0; border-radius: var(--hold-radius, 12px);
      background: var(--hold-bg, var(--well)); color: var(--hold-fg, var(--ink)); /* well: it sits on cards and sheets */
      font: inherit; font-weight: 600; font-size: var(--hold-size, 15px);
      cursor: pointer; touch-action: none; user-select: none; -webkit-user-select: none;
      transition: transform .15s ease;
    }
    button:active { transform: scale(.97); }
    button:disabled { opacity: .6; cursor: default; }
    button:disabled:active { transform: none; }
    button:focus-visible { outline: 2px solid var(--lamp); outline-offset: 2px; }
    .fill { position: absolute; inset: 0; background: var(--lamp); opacity: .45; transform-origin: left; }
    .t { position: relative; white-space: nowrap; }
    :host([icon]) button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; font-size: 13px; font-weight: 500; color: var(--hold-fg, var(--muted)); }
    :host([icon]) .fill { transform-origin: bottom; }
    svg { position: relative; width: 24px; height: 24px; fill: currentColor; }
    @media (prefers-reduced-motion: reduce) { button { transition: none; } }
  `;

  render() {
    const holding = this.progress > 0;
    return html`<button
      aria-label=${`${this.spoken || this.label} (press and hold)`}
      ?disabled=${this.busy || this.disabled}
      @pointerdown=${this.begin} @pointerup=${this.cancel} @pointerleave=${this.cancel} @pointercancel=${this.cancel}
      @keydown=${this.onKey} @keyup=${this.cancel} @blur=${this.cancel} @contextmenu=${(e: Event) => e.preventDefault()}
    ><span class="fill" style="transform:${this.icon ? 'scaleY' : 'scaleX'}(${this.progress})"></span>${this.icon ? html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d=${this.icon}></path></svg>` : nothing}<span class="t">${this.busy ? 'Working…' : holding ? (this.icon ? 'Hold…' : 'Keep holding…') : this.label}</span></button>`;
  }

  private begin = () => {
    if (this.raf || this.busy || this.disabled) return;
    this.started = performance.now();
    const tick = (t: number) => {
      this.progress = Math.min(1, (t - this.started) / this.duration);
      if (this.progress >= 1) {
        this.raf = 0;
        this.progress = 0;
        this.dispatchEvent(new CustomEvent('confirm', { bubbles: true, composed: true }));
        return;
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  };

  private onKey = (e: KeyboardEvent) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); this.begin(); }
  };

  private cancel = () => {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.progress = 0;
  };

  protected updated(changed: Map<string, unknown>) {
    if (changed.has('disabled') && this.disabled) this.cancel(); // went off mid-hold: nothing fires
  }

  disconnectedCallback() { this.cancel(); super.disconnectedCallback(); }
}
