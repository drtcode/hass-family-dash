import { LitElement, css, html } from 'lit';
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
  @property({ type: Boolean, reflect: true }) busy = false;
  @state() private progress = 0;
  private raf = 0;
  private started = 0;

  static styles = css`
    :host { display: inline-flex; }
    button {
      position: relative; overflow: hidden; flex: 1;
      min-height: var(--hold-h, 44px); padding: 0 var(--hold-pad, 18px);
      border: 0; border-radius: var(--hold-radius, 12px);
      background: var(--hold-bg, var(--card)); color: var(--hold-fg, var(--ink));
      font: inherit; font-weight: 600; font-size: var(--hold-size, 15px);
      cursor: pointer; touch-action: none; user-select: none; -webkit-user-select: none;
      transition: transform .15s ease;
    }
    button:active { transform: scale(.97); }
    button:focus-visible { outline: 2px solid var(--lamp); outline-offset: 2px; }
    .fill { position: absolute; inset: 0; background: var(--lamp); opacity: .45; transform-origin: left; }
    .t { position: relative; white-space: nowrap; }
    @media (prefers-reduced-motion: reduce) { button { transition: none; } }
  `;

  render() {
    const holding = this.progress > 0;
    return html`<button
      aria-label=${`${this.label} (press and hold)`}
      ?disabled=${this.busy}
      @pointerdown=${this.begin} @pointerup=${this.cancel} @pointerleave=${this.cancel} @pointercancel=${this.cancel}
      @keydown=${this.onKey} @keyup=${this.cancel} @blur=${this.cancel} @contextmenu=${(e: Event) => e.preventDefault()}
    ><span class="fill" style="transform:scaleX(${this.progress})"></span><span class="t">${this.busy ? 'Working…' : holding ? 'Keep holding…' : this.label}</span></button>`;
  }

  private begin = () => {
    if (this.raf || this.busy) return;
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

  disconnectedCallback() { this.cancel(); super.disconnectedCallback(); }
}
