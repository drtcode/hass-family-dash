import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { PLAYER_HELLO, PLAYER_POLL_MS, PREVIEW_LOAD_MS, playerEvent } from './preview.ts';
import './modal.ts';

/**
 * The trailer window over a movie's sheet: one wide <dash-modal> (the camera sheet's look) with a sandboxed
 * 16:9 frame. It says "Loading preview…" until the player reports ready, and "didn't load" when the player
 * reports an error or nothing arrives in time. It fires `previewclose` for Close, Esc, a backdrop tap and the
 * end of the trailer. The panel decides when it exists; removing it from the page stops the video.
 * The player speaks YouTube's own postMessage protocol (see preview.ts), so a change on their side degrades
 * to "the frame stays and the trailer doesn't close itself", never to a false error once the frame has loaded.
 */
/** Stop asking a player that never answers (it may be blocked or on another protocol). */
const POLL_MAX_MS = 60_000;

@customElement('dash-preview')
export class DashPreview extends LitElement {
  @property() src = '';
  @property() label = '';
  @property({ type: Boolean }) open = false;
  /**
   * loading: the frame has not loaded. loaded: it has, the player has not said ready. stalled: loaded, still no
   * ready when the timer ran out (a slow player looks the same as a changed protocol, so the frame stays).
   */
  @state() private phase: 'loading' | 'loaded' | 'stalled' | 'ready' | 'failed' = 'loading';
  @query('iframe') private frame?: HTMLIFrameElement;
  private poll = 0;
  private timer = 0;
  private pollEnd = 0;

  static styles = css`
    :host { display: contents; }
    .stage { position: relative; flex: 1; min-width: 0; min-height: 0; display: grid; place-items: center; container-type: size; }
    iframe { position: relative; z-index: 1; border: 0; width: 100%; max-height: 100%; aspect-ratio: 16 / 9; }
    @supports (width: 1cqw) { iframe { width: min(100cqw, calc(100cqh * 16 / 9)); max-height: none; } }
    .line { position: absolute; z-index: 0; margin: 0; padding: 0 var(--s4, 16px); text-align: center; font-size: 16px; font-weight: 400; color: inherit; }
  `;

  render() {
    const failed = this.phase === 'failed';
    return html`<dash-modal wide ?open=${this.open} label=${this.label} @close=${this.onClose}>
      <div class="stage">
        ${failed ? nothing : html`<iframe src=${this.src} title=${`Preview: ${this.label}`}
          sandbox="allow-scripts allow-same-origin allow-presentation"
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"
          @load=${this.onLoad}></iframe>`}
        ${failed ? html`<p class="line" role="status">The preview didn’t load. Try again later.</p>`
          : this.phase === 'loading' || this.phase === 'loaded' ? html`<p class="line" role="status">Loading preview…</p>` : nothing}
      </div>
    </dash-modal>`;
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('message', this.onMessage);
    this.begin();
  }

  disconnectedCallback() {
    window.removeEventListener('message', this.onMessage);
    this.stop();
    super.disconnectedCallback();
  }

  protected updated(changed: PropertyValues) {
    if (changed.has('src') && changed.get('src') !== undefined) this.begin(); // a different trailer in the same element
  }

  /** Reset and start the "didn't load" timer. */
  private begin() {
    this.stop();
    this.phase = 'loading';
    this.timer = window.setTimeout(() => {
      if (this.phase === 'loading') this.phase = 'failed'; // nothing at all: the frame goes
      else if (this.phase === 'loaded') this.phase = 'stalled'; // loaded, no ready: keep the frame and stop saying "Loading"
    }, window.__DASH_PREVIEW_LOAD_MS__ ?? PREVIEW_LOAD_MS);
  }

  private stop() {
    clearTimeout(this.timer);
    clearInterval(this.poll);
    this.poll = 0;
  }

  /** The frame's own origin: the only one we post to and listen to. Never "*". */
  private get frameOrigin(): string { return new URL(this.src, location.href).origin; }

  private post(msg: string) {
    try { this.frame?.contentWindow?.postMessage(msg, this.frameOrigin); } catch { /* the frame went away between the check and the post */ }
  }

  /** YouTube's player may not be listening when `load` fires, so ask every 250 ms until it answers. */
  private onLoad = () => {
    if (this.phase === 'loading') this.phase = 'loaded'; // a ready that beat the load event stays ready
    clearInterval(this.poll);
    this.pollEnd = Date.now() + POLL_MAX_MS;
    const ask = () => {
      if (Date.now() > this.pollEnd) { clearInterval(this.poll); this.poll = 0; return; }
      this.post(PLAYER_HELLO.listening);
    };
    ask();
    this.poll = window.setInterval(ask, PLAYER_POLL_MS);
  };

  private onMessage = (e: MessageEvent) => {
    const w = this.frame?.contentWindow;
    if (!w || e.source !== w) return; // anything else on the page may post messages
    if (e.origin === this.frameOrigin) { clearInterval(this.poll); this.poll = 0; } // the player is there: stop asking
    const ev = playerEvent(e.origin, e.data, this.frameOrigin);
    if (ev === 'ready') {
      this.phase = 'ready';
      clearTimeout(this.timer);
      for (const m of PLAYER_HELLO.subscribe) this.post(m); // commands wait for ready, as YouTube's own API does
    } else if (ev === 'error') {
      this.stop();
      this.phase = 'failed'; // the frame goes (render drops it): YouTube's own error screen never shows
    } else if (ev === 'ended') {
      this.fire(); // close before YouTube's end screen of suggestions shows
    }
  };

  private fire() { this.dispatchEvent(new CustomEvent('previewclose', { bubbles: true, composed: true })); }

  /** dash-modal's `close` bubbles and is composed: without this stop it would close the show sheet too. */
  private onClose = (e: Event) => { e.stopPropagation(); this.fire(); };
}

declare global { interface HTMLElementTagNameMap { 'dash-preview': DashPreview } }
