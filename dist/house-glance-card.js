// House at a glance. Copyright 2026 the House at a glance authors. SPDX-License-Identifier: GPL-3.0-only
// The Home Assistant card. It shows page.html in a frame and hands it the settings and the live connection.
// The frame keeps the page's styles apart from Home Assistant's, and makes its phone and tablet layouts follow the space it really has.
import { readConfig } from './config.js';

const base = new URL('.', import.meta.url);
const version = new URL(import.meta.url).searchParams.get('v') || '1';

class HouseGlanceCard extends HTMLElement {
  setConfig(config) {
    // Home Assistant hides a card's error message outside the editor, so the card shows its own list of problems
    try {
      readConfig(config);
      this._problem = '';
    } catch (e) {
      this._problem = e.message;
    }
    this._config = config;
    this._tell();
    if (this._frame) this._place();
    this._push();
  }

  set hass(hass) {
    this._hass = hass;
    this._push();
  }

  getCardSize() {
    return 12;
  }

  static getStubConfig() {
    return {
      buildings: [
        {
          name: 'Home',
          at: [0, 0],
          size: [9, 7],
          roof: { type: 'gable' },
          areas: [
            { name: 'Upstairs', storey: 1, rooms: [{ name: 'Bedroom' }] },
            { name: 'Downstairs', storey: 0, rooms: [{ name: 'Living room' }] },
          ],
        },
      ],
    };
  }

  _push() {
    const page = this._frame?.contentWindow?.houseGlance;
    if (!page || !this._config || this._problem) return;
    if (this._sent !== this._config) {
      this._sent = this._config;
      page.setConfig(this._config);
    }
    if (this._hass) page.setHass(this._hass);
  }

  _tell() {
    const box = this.shadowRoot?.querySelector('pre');
    if (!box) return;
    box.textContent = this._problem || '';
    box.hidden = !this._problem;
    this._frame.hidden = !!this._problem;
  }

  connectedCallback() {
    if (!this._frame) {
      this.attachShadow({ mode: 'open' }).innerHTML = `<style>
        :host{display:block}
        iframe{border:0;width:100%;height:100%;display:block;background:#fff}
        i{position:absolute;visibility:hidden;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)}
        pre{margin:0;padding:24px;font:16px/1.5 system-ui,sans-serif;white-space:pre-wrap;color:#14171c}
        [hidden]{display:none}
      </style><i></i><pre role="alert" hidden></pre><iframe title="House at a glance"></iframe>`;
      this._frame = this.shadowRoot.querySelector('iframe');
      // The page's own script says when it is ready
      this._frame.addEventListener('load', () => {
        const page = this._frame.contentWindow;
        page.onHouseMenu = () =>
          this.dispatchEvent(new CustomEvent('hass-toggle-menu', { bubbles: true, composed: true }));
        this._sent = null;
        this._place();
        this._push();
      });
    }
    this._tell();
    // Set again after a move: a frame starts afresh each time it is put back in the page
    this._frame.src = new URL(`page.html?v=${encodeURIComponent(version)}`, base).href;
    this._fit = () => this._place();
    addEventListener('resize', this._fit);
    this._panel = document
      .querySelector('home-assistant')
      ?.shadowRoot?.querySelector('home-assistant-main')
      ?.shadowRoot?.querySelector('partial-panel-resolver');
    if (this._panel) {
      this._watch = new ResizeObserver(this._fit);
      this._watch.observe(this._panel);
    }
    this._place();
  }

  disconnectedCallback() {
    removeEventListener('resize', this._fit);
    this._watch?.disconnect();
  }

  // Fills the page area. While the dashboard is being edited, or with full_screen: false, it is an ordinary block
  _place() {
    const editing = /[?&]edit=1/.test(location.search);
    const inPreview = !!this.closest?.('hui-card-preview');
    const area = this._panel?.getBoundingClientRect();
    this.style.cssText =
      editing || inPreview || this._problem || this._config?.full_screen === false
        ? `display:block;height:${Number(this._config?.height) || 640}px`
        : `position:fixed;z-index:6;top:0;bottom:0;left:${area ? Math.max(0, area.left) : 0}px;width:${area?.width ? area.width + 'px' : '100vw'};background:#fff`;
    const root = this._frame.contentDocument?.documentElement;
    const safe = getComputedStyle(this.shadowRoot.querySelector('i'));
    root?.style.setProperty('--sat', safe.paddingTop);
    root?.style.setProperty('--sab', safe.paddingBottom);
  }
}

if (!customElements.get('house-glance-card')) customElements.define('house-glance-card', HouseGlanceCard);
window.customCards = window.customCards || [];
window.customCards.push({
  type: 'house-glance-card',
  name: 'House at a glance',
  description: 'A 3D model of your home, coloured by temperature, with settings in plain words',
});
