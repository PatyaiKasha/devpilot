import { afterEach } from 'vitest';

// Component tests only: unmount after each test and fill the gaps in jsdom.
if (globalThis.window !== undefined) {
  const { cleanup } = await import('@testing-library/react');
  afterEach(cleanup);

  // jsdom has no layout, so nothing to scroll.
  globalThis.Element.prototype.scrollIntoView ??= () => {};

  // jsdom has <dialog> but not showModal()/close(). This shim toggles `open`
  // and fires `close` like a browser; focus handling is the component's own.
  const proto = globalThis.HTMLDialogElement.prototype;
  if (typeof proto.showModal !== 'function') {
    proto.showModal = function showModal() {
      this.setAttribute('open', '');
    };
    proto.close = function close() {
      if (!this.hasAttribute('open')) return;
      this.removeAttribute('open');
      this.dispatchEvent(new globalThis.Event('close'));
    };
  }
}
