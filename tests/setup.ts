// O jsdom não tem algumas APIs do navegador que o editor usa. Estas versões mínimas
// só registram o que precisa ser conferido nos testes.

export const observers = { resize: [] as TestResizeObserver[] };

class TestResizeObserver {
  disconnected = false;
  constructor(readonly callback: ResizeObserverCallback) {
    observers.resize.push(this);
  }
  observe() {}
  unobserve() {}
  disconnect() {
    this.disconnected = true;
  }
}

if (!('ResizeObserver' in globalThis)) {
  Object.defineProperty(globalThis, 'ResizeObserver', { value: TestResizeObserver, writable: true });
}

if (typeof document.execCommand !== 'function') {
  Object.defineProperty(document, 'execCommand', { value: () => false, writable: true });
}

if (typeof Element.prototype.scrollIntoView !== 'function') {
  Object.defineProperty(Element.prototype, 'scrollIntoView', { value: () => {}, writable: true });
}
