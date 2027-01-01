/* Plinth theme scripts — one ES module, custom elements, no dependencies. */

const theme = window.Plinth ?? {};
const routes = theme.routes ?? {};
const strings = theme.strings ?? {};

/* Utilities ------------------------------------------------------------- */

const parseHTML = (html) => new DOMParser().parseFromString(html, 'text/html');

const fetchHTML = async (url, options) => parseHTML(await (await fetch(url, options)).text());

const fetchConfig = (body) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
  body: JSON.stringify(body),
});

const publish = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));

const define = (name, element) => {
  if (!customElements.get(name)) customElements.define(name, element);
};

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/* Shopify standard events ----------------------------------------------- */

// Tells apps and shopping agents what happens in the store, in the format Shopify
// publishes. Loaded separately so the theme works the same if it is unavailable.
let events = null;

import('https://cdn.shopify.com/storefront/standard-events.js')
  .then((library) => {
    events = library;
    define('s-view-event', library.createViewEventElement());
    document.dispatchEvent(
      new library.PageViewEvent({
        page: { template: theme.template ?? '', title: document.title, url: window.location.href },
      })
    );
  })
  .catch(() => {});

// Announces a cart change, runs it, then reports how it ended. `operation` resolves
// with { problem } when Shopify refuses the change and throws when the request fails.
async function withCartEvent(target, detail, operation) {
  if (!events) return operation();

  const { CartLinesUpdateEvent, CartErrorEvent } = events;
  const deferred = CartLinesUpdateEvent.createPromise();
  deferred.promise.catch(() => {});
  target.dispatchEvent(new CartLinesUpdateEvent({ ...detail, promise: deferred.promise }));

  try {
    const result = await operation();
    const cart = await (await fetch(`${routes.cart}.js`)).json();
    deferred.resolve({
      cart: CartLinesUpdateEvent.createCartFromAjaxResponse(cart),
      ...(result?.problem ? { userErrors: [{ message: result.problem, code: 'INVALID' }] } : {}),
    });
    return result;
  } catch (error) {
    target.dispatchEvent(new CartErrorEvent({ error: error.message, code: 'SERVICE_UNAVAILABLE' }));
    deferred.reject(error);
    throw error;
  }
}

/* Dialogs --------------------------------------------------------------- */

const openDialog = (id) => {
  const dialog = document.getElementById(id);
  if (dialog && !dialog.open) dialog.showModal();
};

document.addEventListener('click', (event) => {
  const opener = event.target.closest('[data-drawer-open]');
  if (opener) {
    const id = opener.getAttribute('data-drawer-open');
    if (document.getElementById(id)) {
      event.preventDefault();
      openDialog(id);
    }
    return;
  }

  const closer = event.target.closest('[data-drawer-close]');
  if (closer) {
    event.preventDefault();
    closer.closest('dialog')?.close();
  }
});

// The button that opened a dialog may have been replaced while it was open (filters do this),
// and then the browser has nothing to give focus back to.
document.addEventListener(
  'close',
  (event) => {
    const active = document.activeElement;
    if (!event.target.id || (active !== document.body && !event.target.contains(active))) return;
    const openers = document.querySelectorAll(`[data-drawer-open="${CSS.escape(event.target.id)}"]`);
    Array.from(openers).find((opener) => opener.checkVisibility())?.focus();
  },
  true
);

// Click on the backdrop closes the dialog.
document.addEventListener('click', (event) => {
  if (event.target.tagName !== 'DIALOG' || !event.target.open) return;
  const box = event.target.getBoundingClientRect();
  const inside =
    event.clientX >= box.left &&
    event.clientX <= box.right &&
    event.clientY >= box.top &&
    event.clientY <= box.bottom;
  if (!inside) event.target.close();
});

/* Quantity input -------------------------------------------------------- */

class QuantityInput extends HTMLElement {
  connectedCallback() {
    this.addEventListener('click', this.onClick);
  }

  onClick = (event) => {
    const button = event.target.closest('button');
    const input = this.querySelector('input');
    if (!button || !input) return;
    event.preventDefault();

    const before = input.value;
    if (button.name === 'plus') input.stepUp();
    else input.stepDown();
    if (input.value !== before) input.dispatchEvent(new Event('change', { bubbles: true }));
  };
}
define('quantity-input', QuantityInput);

/* Cart ------------------------------------------------------------------ */

const CART_SECTIONS = ['cart-drawer', 'cart-icon-bubble'];

const swap = (html, selector, target) => {
  const fresh = parseHTML(html).querySelector(selector);
  if (fresh && target) target.innerHTML = fresh.innerHTML;
};

async function renderCart(sections) {
  const markup =
    sections ?? (await (await fetch(`${routes.root}?sections=${CART_SECTIONS.join(',')}`)).json());

  if (markup['cart-icon-bubble']) {
    swap(markup['cart-icon-bubble'], '.header__cart-icon', document.querySelector('#CartIconBubble .header__cart-icon'));
  }
  if (markup['cart-drawer']) {
    swap(markup['cart-drawer'], '.drawer__inner', document.querySelector('#CartDrawer .drawer__inner'));
  }

  // The cart page is a full template, so take its markup from the cart URL.
  const cartPage = document.querySelector('cart-page');
  if (cartPage) {
    const fresh = (await fetchHTML(routes.cart)).querySelector('cart-page');
    if (fresh) cartPage.innerHTML = fresh.innerHTML;
    else window.location.reload();
  }
}

// Used by the Shopify.actions configuration in layout/theme.liquid.
theme.refreshCart = () => renderCart();

async function changeCartLine({ line, key, quantity }, host) {
  host.setAttribute('aria-busy', 'true');
  try {
    await withCartEvent(
      host,
      {
        action: Number(quantity) === 0 ? 'remove' : 'update',
        context: host.tagName === 'CART-DRAWER' ? 'dialog' : 'cart',
        lines: [{ id: key, quantity: Number(quantity) }],
      },
      async () => {
        const response = await fetch(
          routes.cartChange,
          fetchConfig({ line, quantity, sections: CART_SECTIONS.join(',') })
        );
        const data = await response.json();

        // Shopify answers 422, or 200 with `errors`, when a quantity cannot be met.
        const problem = data.errors || (!response.ok && (data.description || data.message || strings.error));
        await renderCart(response.ok ? data.sections : undefined);

        const message = problem && host.querySelector('[data-cart-error]');
        if (message) {
          message.textContent = problem;
          message.hidden = false;
        }
        if (!problem) publish('cart:updated', data);
        return { problem };
      }
    );
  } catch {
    window.location.href = routes.cart;
  } finally {
    host.removeAttribute('aria-busy');
  }
}

class CartLines extends HTMLElement {
  connectedCallback() {
    this.addEventListener('change', this.onChange);
    this.addEventListener('click', this.onClick);
  }

  onChange = (event) => {
    const input = event.target.closest('.quantity__input');
    if (!input) return;
    changeCartLine({ line: input.dataset.index, key: input.dataset.key, quantity: input.value }, this);
  };

  onClick = (event) => {
    const remove = event.target.closest('[data-remove-line]');
    if (!remove) return;
    event.preventDefault();
    changeCartLine({ line: remove.dataset.removeLine, key: remove.dataset.key, quantity: 0 }, this);
  };
}

class CartDrawer extends CartLines {
  open() {
    openDialog('CartDrawer');
  }
}

define('cart-drawer', CartDrawer);
define('cart-page', class extends CartLines {});

/* Add to cart ----------------------------------------------------------- */

class ProductForm extends HTMLElement {
  connectedCallback() {
    this.addEventListener('submit', this.onSubmit);
    this.addEventListener('click', this.onClick);
  }

  // The plus button on a product card shows the sizes.
  onClick = (event) => {
    const toggle = event.target.closest('[data-quick-add-toggle]');
    if (!toggle) return;
    const open = this.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
  };

  onSubmit = async (event) => {
    if (theme.cartType !== 'drawer') return;
    event.preventDefault();

    const button = event.submitter;
    if (this.busy) return;
    this.setLoading(button, true);
    this.showError('');

    const data = new FormData(event.target, button);
    const quantity = Number(data.get('quantity') || 1);
    const variant = data.get('id');
    const extras = Array.from(this.closest('product-info')?.querySelectorAll('[data-add-on]:checked') ?? []);
    const lines = [{ merchandiseId: variant, quantity }, ...extras.map(({ value }) => ({ merchandiseId: value, quantity: 1 }))];
    data.append('sections', CART_SECTIONS.join(','));

    try {
      const { problem } = await withCartEvent(
        this,
        { action: 'add', context: 'product', lines },
        async () => {
          const response = await fetch(
            routes.cartAdd,
            extras.length
              ? fetchConfig(this.withExtras(data, extras))
              : { method: 'POST', headers: { Accept: 'application/javascript' }, body: data }
          );
          const result = await response.json();
          if (result.status) return { problem: this.describe(result) };
          await renderCart(result.sections);
          publish('cart:updated', result);
          return {};
        }
      );

      if (problem) this.showError(problem);
      else {
        extras.forEach((extra) => (extra.checked = false));
        document.querySelector('cart-drawer')?.open();
      }
    } catch {
      this.showError(strings.error);
    } finally {
      this.setLoading(button, false);
    }
  };

  // Add-ons travel with the product in one request, so either everything is added or nothing.
  // Shopify shows the last item first, and the product belongs on top.
  withExtras(data, extras) {
    const main = { id: Number(data.get('id')), quantity: Number(data.get('quantity') || 1), properties: {} };
    if (data.get('selling_plan')) main.selling_plan = Number(data.get('selling_plan'));
    for (const [key, value] of data.entries()) {
      const property = key.match(/^properties\[(.+)]$/)?.[1];
      if (property) main.properties[property] = value;
    }
    return { items: [...extras.map(({ value }) => ({ id: Number(value), quantity: 1 })), main], sections: CART_SECTIONS };
  }

  // Gift card recipient errors arrive as an object, everything else as text.
  describe(result) {
    if (result.errors && typeof result.errors === 'object') return Object.values(result.errors).flat().join(' ');
    return typeof result.description === 'string' ? result.description : result.message;
  }

  setLoading(button, loading) {
    this.busy = loading;
    button?.classList.toggle('is-loading', loading);
    button?.toggleAttribute('aria-busy', loading);
  }

  showError(message) {
    const target = this.querySelector('[data-form-error]');
    if (!target) return;
    target.textContent = message;
    target.hidden = !message;
  }
}
define('product-form', ProductForm);

/* Pictures -------------------------------------------------------------- */

const swapImage = (image, address) => {
  if (!image || !address) return;
  const at = (width) => address.replace(/([?&]width=)\d+/, `$1${width}`);
  image.srcset = [400, 600, 900, 1200].map((width) => `${at(width)} ${width}w`).join(', ');
  image.src = address;
};

/* Colors on a product card ---------------------------------------------- */

// Choosing a color changes the pictures, the price, the link and the sizes that can be added.
class ProductCard extends HTMLElement {
  connectedCallback() {
    this.addEventListener('change', (event) => event.target.matches('[data-swatch-choice]') && this.pick(event.target));
    this.addEventListener('pointerleave', () => this.classList.remove('is-picking'));
  }

  pick(choice) {
    const { swatchChoice, url, image, second, price } = choice.dataset;
    this.classList.add('is-picking');
    swapImage(this.querySelector('.card__image--primary'), image);
    swapImage(this.querySelector('.card__image--secondary'), second);
    this.querySelectorAll('.card__media > a, .card__title a').forEach((link) => link.setAttribute('href', url));
    this.querySelectorAll('.quick-add__choices [data-for]').forEach((button) => {
      button.hidden = button.dataset.for !== swatchChoice;
    });
    const add = this.querySelector('.quick-add__toggle');
    if (add?.type === 'submit') add.disabled = 'soldOut' in choice.dataset;
    const amount = this.querySelector('.price > span:not(.visually-hidden, .price__unit)');
    if (amount && !this.querySelector('.price--on-sale')) amount.textContent = price;
  }
}
define('product-card', ProductCard);

/* Product page ---------------------------------------------------------- */

// When an option changes, Shopify renders the section again for that variant and the
// parts marked data-fragment are replaced. Price, unit price, stock, instalments and
// option availability all come from Liquid, so there is no second copy of that logic
// here, and products with thousands of variants cost no more than small ones.
class ProductInfo extends HTMLElement {
  connectedCallback() {
    this.addEventListener('change', this.onChange);
  }

  get selected() {
    return Array.from(this.querySelectorAll('[data-option-value-id]:checked, option[data-option-value-id]:checked'));
  }

  onChange = async (event) => {
    if (!event.target.closest('[data-variant-picker]')) return;

    const selected = this.selected;
    const otherProduct = selected.find((value) => value.dataset.productUrl)?.dataset.productUrl;
    if (otherProduct && !otherProduct.startsWith(this.dataset.url)) {
      window.location.href = otherProduct;
      return;
    }

    this.controller?.abort();
    this.controller = new AbortController();
    this.setAttribute('aria-busy', 'true');
    const report = this.reportSelection(selected);

    try {
      const params = new URLSearchParams({
        section_id: this.dataset.section,
        option_values: selected.map((value) => value.dataset.optionValueId).join(','),
      });
      const fresh = await fetchHTML(`${this.dataset.url}?${params}`, { signal: this.controller.signal });
      const variant = this.readVariant(fresh, selected);
      this.replaceFragments(fresh);
      this.applyVariant(variant, fresh);
      report?.resolve({ variant: this.toStandardVariant(variant) });
      this.removeAttribute('aria-busy');
    } catch (error) {
      report?.reject(error);
      if (error.name !== 'AbortError') this.removeAttribute('aria-busy');
    }
  };

  // Shopify can fall back to another variant when a combination does not exist, so
  // compare what came back with what was picked.
  readVariant(source, selected) {
    let variant = null;
    try {
      variant = JSON.parse(source.querySelector('[data-selected-variant]')?.textContent || 'null');
    } catch {
      return null;
    }
    const picked = selected.map((value) => value.value);
    return variant?.options?.every((option, index) => option === picked[index]) ? variant : null;
  }

  replaceFragments(source) {
    const focused = document.activeElement?.id;
    const extras = Array.from(this.querySelectorAll('[data-add-on]:checked'), (box) => box.dataset.addOn);
    this.querySelectorAll('[data-fragment]').forEach((target) => {
      const fresh = source.querySelector(`[data-fragment="${CSS.escape(target.dataset.fragment)}"]`);
      if (fresh) target.innerHTML = fresh.innerHTML;
    });
    this.querySelectorAll('[data-add-on]').forEach((box) => {
      box.checked = extras.includes(box.dataset.addOn);
    });
    if (focused) document.getElementById(focused)?.focus({ preventScroll: true });

    // Quantity keeps what the customer typed; only its limits follow the variant.
    const input = this.querySelector('.product__quantity .quantity__input');
    const freshInput = source.querySelector('.product__quantity .quantity__input');
    if (input && freshInput) {
      ['min', 'max', 'step'].forEach((name) => {
        const value = freshInput.getAttribute(name);
        if (value === null) input.removeAttribute(name);
        else input.setAttribute(name, value);
      });
      if (Number(input.value) < Number(input.min)) input.value = input.min;
    }
  }

  applyVariant(variant, fresh) {
    const form = this.querySelector('product-form form');
    const id = form?.querySelector('[data-variant-id]');
    const button = form?.querySelector('[data-add-button]');
    const label = form?.querySelector('[data-add-button-text]');

    if (id) {
      id.value = variant?.id ?? '';
      id.disabled = !variant?.available;
      id.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (button) button.disabled = !variant?.available;
    if (label) label.textContent = !variant ? strings.unavailable : variant.available ? strings.addToCart : strings.soldOut;

    this.querySelector('pickup-availability')?.update(variant);
    if (!variant) return;

    // Only the product page puts the choice into the address; the homepage keeps its own.
    if ('updateAddress' in this.dataset) window.history.replaceState({}, '', `${this.dataset.url}?variant=${variant.id}`);
    const section = this.closest('.shopify-section');
    const gallery = section?.querySelector('product-gallery');
    if (gallery && 'oneVariant' in gallery.dataset) gallery.replace(fresh.querySelector('product-gallery'));
    else if (gallery && variant.featured_media) gallery.show(variant.featured_media.id);
    else if (!gallery) section?.querySelector('turn-table')?.replace(fresh.querySelector('turn-table'));
    publish('variant:changed', { variant, product: this.dataset.productId });
  }

  reportSelection(selected) {
    if (!events?.ProductSelectEvent) return null;
    const deferred = events.ProductSelectEvent.createPromise();
    deferred.promise.catch(() => {});
    this.dispatchEvent(
      new events.ProductSelectEvent({
        product: { id: this.dataset.productId, title: this.dataset.productTitle, handle: this.dataset.productHandle },
        selectedOptions: selected.map((value) => ({ name: value.dataset.optionName, value: value.value })),
        promise: deferred.promise,
      })
    );
    return deferred;
  }

  toStandardVariant(variant) {
    if (!variant) return null;
    const names = this.selected.map((value) => value.dataset.optionName);
    return {
      id: String(variant.id),
      title: variant.title,
      availableForSale: variant.available,
      price: { amount: (variant.price / 100).toFixed(2), currencyCode: theme.currency },
      selectedOptions: variant.options.map((value, index) => ({ name: names[index], value })),
    };
  }
}
define('product-info', ProductInfo);

class ProductGallery extends HTMLElement {
  connectedCallback() {
    this.scroller = this.querySelector('.product__media-scroller');
    if (!this.scroller) return;
    this.counter = this.querySelector('[data-gallery-current]');

    this.observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible && this.counter) {
          this.counter.textContent = Array.from(this.scroller.children).indexOf(visible.target) + 1;
        }
      },
      { root: this.scroller, threshold: 0.6 }
    );
    this.watch();

    // A strip that scrolls has to be reachable with the keyboard; the desktop grid must not be a tab stop.
    this.resizer = new ResizeObserver(() => this.setTabStop());
    this.resizer.observe(this.scroller);

    // Both columns of the page tell the stylesheet how tall they are, so the shorter one can follow.
    this.columns = new ResizeObserver((entries) =>
      entries.forEach(({ target }) => target.style.setProperty('--own-height', `${target.offsetHeight}px`))
    );
    Array.from(this.closest('.product')?.children || []).forEach((column) => this.columns.observe(column));
  }

  watch() {
    this.observer.disconnect();
    Array.from(this.scroller.children).forEach((slide) => this.observer.observe(slide));
  }

  setTabStop() {
    if (this.scroller.scrollWidth > this.scroller.clientWidth + 1) this.scroller.tabIndex = 0;
    else this.scroller.removeAttribute('tabindex');
  }

  disconnectedCallback() {
    this.observer?.disconnect();
    this.resizer?.disconnect();
    this.columns?.disconnect();
  }

  // Another color, another set of pictures. The old ones stay until the first new one can be shown.
  async replace(fresh) {
    if (!fresh) return;
    const pictures = (root) => Array.from(root.querySelectorAll('.product__media-scroller img'), (image) => image.getAttribute('src')).join();
    if (pictures(fresh) === pictures(this)) return;
    const slides = Array.from(fresh.querySelector('.product__media-scroller').children, (slide) => document.importNode(slide, true));
    const first = slides[0]?.querySelector('img');
    this.latest = slides;
    if (first) {
      first.loading = 'eager';
      await Promise.race([first.decode().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 1500))]);
    }
    if (this.latest !== slides) return;
    this.scroller.replaceChildren(...slides);
    this.scroller.scrollTo({ left: 0, behavior: 'instant' });
    this.querySelector('[data-gallery-total]').textContent = slides.length;
    this.counter.textContent = 1;
    this.counter.parentElement.hidden = slides.length === 1;
    this.watch();
    this.setTabStop();
  }

  show(mediaId) {
    const slide = this.querySelector(`[data-media-id="${mediaId}"]`);
    if (!slide) return;
    const swipes = this.scroller.scrollWidth > this.scroller.clientWidth + 1;
    if (swipes) {
      this.scroller.scrollTo({ left: slide.offsetLeft - this.scroller.offsetLeft, behavior: 'smooth' });
      return;
    }
    // On wide screens all media is visible, so the chosen one moves to the front.
    this.scroller.prepend(slide);
    if (this.getBoundingClientRect().top < 0) this.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
define('product-gallery', ProductGallery);

/* Turntable ------------------------------------------------------------- */

// Shows one of many pictures of a product, so it seems to turn. The page starts with an ordinary <img>; the
// rest loads once that is on screen, coarse steps first, and is drawn on a canvas because swapping the
// address of an image flickers.
let hasTurnedOnce = false;

class TurnTable extends HTMLElement {
  connectedCallback() {
    this.view = this.querySelector('.turn__view');
    this.image = this.querySelector('.turn__image');
    this.canvas = this.querySelector('.turn__canvas');
    this.angle = 0;
    this.speed = 0;
    this.read(this);
    if (!this.addresses.length) return;

    this.view.addEventListener('pointerdown', this.onDown);
    this.view.addEventListener('keydown', this.onKey);
    this.observer = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      if (!this.visible || this.loading || navigator.connection?.saveData) return;
      const start = () => this.load().then(() => this.introduce());
      if ('requestIdleCallback' in window) requestIdleCallback(start, { timeout: 1500 });
      else setTimeout(start, 400);
    });
    this.observer.observe(this);
  }

  disconnectedCallback() {
    this.observer?.disconnect();
    cancelAnimationFrame(this.moving);
  }

  read(source) {
    try {
      this.addresses = JSON.parse(source.querySelector('[data-turn]')?.textContent || '[]');
    } catch {
      this.addresses = [];
    }
    this.frames = [];
    this.loading = null;
  }

  load() {
    this.loading ??= (async () => {
      const addresses = this.addresses;
      const width = this.view.clientWidth * Math.min(window.devicePixelRatio, 2) > 640 ? 920 : 640;
      const fetchFrame = async (index) => {
        const frame = new Image();
        frame.src = addresses[index].replace(/([?&]width=)\d+/, `$1${width}`);
        await frame.decode().catch(() => {});
        if (addresses !== this.addresses || !frame.naturalWidth) return;
        this.frames[index] = frame;
        if (this.shown !== undefined) this.draw();
      };
      await fetchFrame(0);
      const steps = [6, 3, 1];
      const order = [...new Set(steps.flatMap((step) => addresses.map((_, index) => index).filter((index) => index % step === 0)))].slice(1);
      const lane = async () => {
        while (order.length && addresses === this.addresses) await fetchFrame(order.shift());
      };
      await Promise.all(Array.from({ length: 6 }, lane));
    })();
    return this.loading;
  }

  // The nearest picture that has arrived.
  draw() {
    const count = this.addresses.length;
    const wanted = Math.round((this.angle / 360) * count);
    let frame;
    for (let away = 0; away <= count / 2 && !frame; away += 1) {
      frame = this.frames[(((wanted + away) % count) + count) % count] || this.frames[(((wanted - away) % count) + count) % count];
    }
    const degrees = Math.round(((this.angle % 360) + 360) % 360) % 360;
    this.style.setProperty('--angle', `${this.angle}deg`);
    this.view.setAttribute('aria-valuenow', degrees);
    this.view.setAttribute('aria-valuetext', this.view.dataset.degrees.replace('#', degrees));
    if (!frame || frame === this.shown) return;
    this.shown = frame;
    if (this.canvas.width !== frame.naturalWidth) this.canvas.width = frame.naturalWidth;
    if (this.canvas.height !== frame.naturalHeight) this.canvas.height = frame.naturalHeight;
    const context = this.canvas.getContext('2d');
    context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    context.drawImage(frame, 0, 0);
    this.canvas.hidden = false;
    this.image.style.visibility = 'hidden';
  }

  turnTo(angle) {
    this.angle = angle;
    this.draw();
  }

  // One slow turn on the first visit shows that it can be turned.
  introduce() {
    if (hasTurnedOnce || this.touched || reducedMotion.matches || !this.visible) return;
    hasTurnedOnce = true;
    const start = performance.now();
    const step = (now) => {
      if (this.touched) return;
      const part = Math.min((now - start) / 2600, 1);
      this.turnTo(360 * (part < 0.5 ? 4 * part ** 3 : 1 - (-2 * part + 2) ** 3 / 2));
      if (part < 1) this.moving = requestAnimationFrame(step);
      else this.angle = 0;
    };
    this.moving = requestAnimationFrame(step);
  }

  onDown = (event) => {
    if (event.button) return;
    this.load();
    this.touched = true;
    this.classList.add('is-touched');
    cancelAnimationFrame(this.moving);
    this.view.setPointerCapture(event.pointerId);
    let last = event.clientX;
    let when = event.timeStamp;
    this.speed = 0;

    const move = (moved) => {
      const by = ((moved.clientX - last) / this.view.clientWidth) * 280;
      this.speed = by / Math.max(moved.timeStamp - when, 1);
      last = moved.clientX;
      when = moved.timeStamp;
      this.turnTo(this.angle + by);
    };
    const up = (released) => {
      this.view.removeEventListener('pointermove', move);
      if (released.timeStamp - when < 80 && !reducedMotion.matches) this.glide();
    };
    this.view.addEventListener('pointermove', move);
    this.view.addEventListener('pointerup', up, { once: true });
    this.view.addEventListener('pointercancel', up, { once: true });
  };

  // It keeps turning for a moment after it is let go.
  glide() {
    let before = performance.now();
    const step = (now) => {
      this.turnTo(this.angle + this.speed * (now - before));
      this.speed *= 0.995 ** (now - before);
      before = now;
      if (Math.abs(this.speed) > 0.01) this.moving = requestAnimationFrame(step);
    };
    this.moving = requestAnimationFrame(step);
  }

  onKey = (event) => {
    const by = { ArrowRight: 10, ArrowUp: 10, ArrowLeft: -10, ArrowDown: -10, PageUp: 45, PageDown: -45 }[event.key];
    if (!by && event.key !== 'Home') return;
    event.preventDefault();
    this.load();
    this.touched = true;
    this.classList.add('is-touched');
    cancelAnimationFrame(this.moving);
    this.turnTo(by ? this.angle + by : 0);
  };

  // Another color: the same view of it, as soon as that picture is there.
  async replace(fresh) {
    const image = fresh?.querySelector('.turn__image');
    if (!image || image.getAttribute('src') === this.image?.getAttribute('src')) return;
    const active = this.shown !== undefined && this.addresses.length;
    this.read(fresh);
    const addresses = this.addresses;
    if (active && addresses.length) {
      const near = Math.round((this.angle / 360) * addresses.length);
      const index = ((near % addresses.length) + addresses.length) % addresses.length;
      const frame = new Image();
      frame.src = addresses[index];
      await frame.decode().catch(() => {});
      if (addresses !== this.addresses) return;
      this.frames[index] = frame;
      this.draw();
    } else {
      this.canvas.hidden = true;
      this.image.style.visibility = '';
      this.shown = undefined;
    }
    ['src', 'srcset', 'alt'].forEach((name) => this.image.setAttribute(name, image.getAttribute(name) ?? ''));
    this.load();
  }
}
define('turn-table', TurnTable);

/* Colors that follow the variant ---------------------------------------- */

// Sections that show a product carry a list of what each of its colors looks like, see snippets/looks.liquid.
document.addEventListener('variant:changed', ({ detail: { variant, product } }) => {
  document.querySelectorAll(`[data-looks="${CSS.escape(product)}"]`).forEach((list) => {
    const section = list.closest('[data-look]');
    const looks = JSON.parse(list.textContent);
    const look = looks[variant.options.find((option) => option in looks)];
    if (!section || !look) return;

    if (look.style) {
      section.style.cssText = look.style;
      if (section.matches('#MainContent > .shopify-section:first-child > .stage')) {
        Array.from(section.style).filter((name) => name.startsWith('--color-')).forEach((name) => {
          document.body.style.setProperty(name.replace('--color-', '--stage-'), section.style.getPropertyValue(name));
        });
      }
    }
    if (look.parts?.length) {
      section.querySelectorAll('.layers__part').forEach((part, index) => {
        if (!look.parts[index]) return;
        const next = new Image();
        next.src = look.parts[index];
        next.decode().catch(() => {}).then(() => swapImage(part, look.parts[index]));
      });
    }
  });
});

/* Ways to use it -------------------------------------------------------- */

class UsePicker extends HTMLElement {
  connectedCallback() {
    this.addEventListener('change', ({ target }) => {
      this.style.setProperty('--from', target.dataset.from);
      this.style.setProperty('--to', target.dataset.to);
    });
  }
}
define('use-picker', UsePicker);

/* Delivery days --------------------------------------------------------- */

class DeliveryDays extends HTMLElement {
  connectedCallback() {
    const format = new Intl.DateTimeFormat(document.documentElement.lang || undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    const after = (days) => {
      const date = new Date();
      for (let left = Number(days); left > 0; ) {
        date.setDate(date.getDate() + 1);
        if (date.getDay() % 6) left -= 1;
      }
      return format.format(date);
    };
    const text = this.dataset.text.replace('#1', after(this.dataset.from)).replace('#2', after(this.dataset.to));
    this.querySelector('[data-delivery-text]').textContent = text;
  }
}
define('delivery-days', DeliveryDays);

/* Local pickup ---------------------------------------------------------- */

class PickupAvailability extends HTMLElement {
  connectedCallback() {
    if (this.dataset.available === 'true') this.load(this.dataset.variantId);
  }

  update(variant) {
    if (variant?.available) this.load(variant.id);
    else this.replaceChildren();
  }

  async load(variantId) {
    this.request = variantId;
    try {
      const root = routes.root.replace(/\/$/, '');
      const fresh = await fetchHTML(`${root}/variants/${variantId}/?section_id=pickup-availability`);
      if (this.request !== variantId) return;
      const content = fresh.querySelector('[data-pickup]');
      this.replaceChildren(...(content ? content.childNodes : []));
      // The section cannot read the product, so its title comes from this element.
      const title = this.querySelector('[data-pickup-title]');
      if (title) title.textContent = this.dataset.productTitle;
    } catch {
      this.replaceChildren();
    }
  }
}
define('pickup-availability', PickupAvailability);

/* Gift card recipient --------------------------------------------------- */

class RecipientForm extends HTMLElement {
  connectedCallback() {
    this.toggle = this.querySelector('[data-recipient-toggle]');
    this.fields = this.querySelector('[data-recipient-fields]');
    if (!this.toggle || !this.fields) return;

    const offset = this.querySelector('[data-recipient-offset]');
    if (offset) offset.value = new Date().getTimezoneOffset();
    this.toggle.addEventListener('change', () => this.sync());
    this.sync();
  }

  // Disabled inputs are not submitted, so an ordinary purchase sends none of them.
  sync() {
    this.fields.hidden = !this.toggle.checked;
    this.querySelectorAll('[name^="properties"]').forEach((input) => {
      input.disabled = !this.toggle.checked;
    });
  }
}
define('recipient-form', RecipientForm);

/* Product recommendations ----------------------------------------------- */

class ProductRecommendations extends HTMLElement {
  connectedCallback() {
    if (!this.dataset.url) return;
    this.observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting) return;
        this.observer.disconnect();
        this.load();
      },
      { rootMargin: '0px 0px 400px 0px' }
    );
    this.observer.observe(this);
  }

  disconnectedCallback() {
    this.observer?.disconnect();
  }

  async load() {
    try {
      const fresh = (await fetchHTML(this.dataset.url)).querySelector('product-recommendations');
      if (!fresh || fresh.innerHTML.trim() === '') return;
      this.innerHTML = fresh.innerHTML;
      publish('section:loaded', { target: this });
    } catch {
      // Recommendations are an extra; the page is complete without them.
    }
  }
}
define('product-recommendations', ProductRecommendations);

/* Predictive search ----------------------------------------------------- */

class PredictiveSearch extends HTMLElement {
  connectedCallback() {
    this.input = this.querySelector('input[type="search"]');
    this.results = this.querySelector('.predictive-search');
    if (!this.input || !this.results || this.dataset.enabled !== 'true') return;

    this.input.addEventListener('input', this.onInput);
    this.addEventListener('keydown', this.onKeydown);
    document.addEventListener('click', this.onDocumentClick);
  }

  disconnectedCallback() {
    document.removeEventListener('click', this.onDocumentClick);
  }

  onDocumentClick = (event) => {
    if (!this.contains(event.target)) this.close();
  };

  // Up and down move through the suggestions; Escape closes them first and only then
  // reaches the search drawer.
  onKeydown = (event) => {
    if (this.results.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.input.focus();
      this.close();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const stops = [this.input, ...this.results.querySelectorAll('a')];
    const step = event.key === 'ArrowDown' ? 1 : -1;
    stops[(stops.indexOf(document.activeElement) + step + stops.length) % stops.length].focus();
  };

  onInput = () => {
    clearTimeout(this.timer);
    const term = this.input.value.trim();
    if (term.length < 2) this.close();
    else this.timer = setTimeout(() => this.search(term), 200);
  };

  async search(term) {
    this.controller?.abort();
    this.controller = new AbortController();
    const params = new URLSearchParams({
      q: term,
      section_id: 'predictive-search',
      'resources[type]': 'query,product,collection,article,page',
      'resources[limit]': '6',
      'resources[options][unavailable_products]': 'last',
    });

    try {
      const page = await fetchHTML(`${routes.predictiveSearch}?${params}`, { signal: this.controller.signal });
      const markup = page.querySelector('#PredictiveSearchResults')?.innerHTML;
      if (markup == null) return this.close();
      this.results.innerHTML = markup;
      this.results.hidden = false;
    } catch (error) {
      if (error.name !== 'AbortError') this.close();
    }
  }

  close() {
    this.results.hidden = true;
  }
}
define('predictive-search', PredictiveSearch);

/* Announcement rotator -------------------------------------------------- */

class AnnouncementRotator extends HTMLElement {
  connectedCallback() {
    this.items = Array.from(this.children);
    if (this.items.length < 2 || reducedMotion.matches) return;
    this.index = 0;
    this.timer = setInterval(() => this.next(), (Number(this.dataset.interval) || 5) * 1000);
  }

  disconnectedCallback() {
    clearInterval(this.timer);
  }

  next() {
    if (this.matches(':hover, :focus-within')) return;
    this.items[this.index].hidden = true;
    this.index = (this.index + 1) % this.items.length;
    this.items[this.index].hidden = false;
  }
}
define('announcement-rotator', AnnouncementRotator);

/* Carousels ------------------------------------------------------------- */

// Native scrolling does the work; this adds the arrows and hides them when
// everything already fits.
class CarouselNav extends HTMLElement {
  connectedCallback() {
    this.track = this.querySelector('.carousel');
    this.controls = this.querySelector('[data-carousel-controls]');
    if (!this.track || !this.controls) return;

    this.controls.addEventListener('click', (event) => {
      const button = event.target.closest('[data-direction]');
      if (!button) return;
      const item = this.track.firstElementChild;
      const step = item.getBoundingClientRect().width + parseFloat(getComputedStyle(this.track).columnGap || 0);
      this.track.scrollBy({ left: step * Number(button.dataset.direction), behavior: 'smooth' });
    });
    this.track.addEventListener('scroll', this.sync, { passive: true });
    this.observer = new ResizeObserver(this.sync);
    this.observer.observe(this.track);
  }

  disconnectedCallback() {
    this.observer?.disconnect();
  }

  sync = () => {
    const room = this.track.scrollWidth - this.track.clientWidth;
    this.controls.hidden = room < 2;
    // A strip without links can only be scrolled with the keyboard when it takes the focus itself.
    if (room >= 2 && !this.track.querySelector('a, button')) this.track.tabIndex = 0;
    else this.track.removeAttribute('tabindex');
    const [previous, next] = this.controls.querySelectorAll('[data-direction]');
    previous.disabled = this.track.scrollLeft < 2;
    next.disabled = this.track.scrollLeft > room - 2;
  };
}
define('carousel-nav', CarouselNav);

class SlideShow extends HTMLElement {
  connectedCallback() {
    this.track = this.querySelector('.slideshow');
    this.slides = Array.from(this.track?.children ?? []);
    if (this.slides.length < 2) return;

    this.counter = this.querySelector('[data-slide-current]');
    this.playButton = this.querySelector('[data-slide-play]');
    this.index = 0;
    this.playing = this.dataset.autoplay === 'true' && !reducedMotion.matches;

    this.addEventListener('click', this.onClick);
    this.observer = new IntersectionObserver(this.onVisible, { root: this.track, threshold: 0.6 });
    this.slides.forEach((slide) => this.observer.observe(slide));

    // Opens the slide being edited in the theme editor, and holds it there.
    this.addEventListener('shopify:block:select', (event) => {
      this.held = true;
      this.go(this.slides.indexOf(event.target), 'instant');
    });
    this.addEventListener('shopify:block:deselect', () => {
      this.held = false;
    });

    this.timer = setInterval(() => {
      const busy = this.held || document.hidden || this.matches(':hover, :focus-within');
      if (this.playing && !busy) this.go(this.index + 1);
    }, (Number(this.dataset.interval) || 6) * 1000);
    this.syncPlay();
  }

  disconnectedCallback() {
    clearInterval(this.timer);
    this.observer?.disconnect();
  }

  onVisible = (entries) => {
    entries.forEach((entry) => {
      entry.target.toggleAttribute('inert', !entry.isIntersecting);
      if (!entry.isIntersecting) return;
      this.index = this.slides.indexOf(entry.target);
      if (this.counter) this.counter.textContent = this.index + 1;
    });
  };

  onClick = (event) => {
    const direction = event.target.closest('[data-direction]');
    if (direction) this.go(this.index + Number(direction.dataset.direction));
    if (event.target.closest('[data-slide-play]')) {
      this.playing = !this.playing;
      this.syncPlay();
    }
  };

  go(index, behavior = 'smooth') {
    const slide = this.slides[(index + this.slides.length) % this.slides.length];
    this.track.scrollTo({ left: slide.offsetLeft - this.track.offsetLeft, behavior });
  }

  syncPlay() {
    if (!this.playButton) return;
    this.playButton.classList.toggle('is-playing', this.playing);
    this.playButton.setAttribute('aria-label', this.playing ? strings.pauseSlideshow : strings.playSlideshow);
  }
}
define('slide-show', SlideShow);

/* Category index -------------------------------------------------------- */

// Pointing at a category name brings its picture forward.
class CollectionIndex extends HTMLElement {
  connectedCallback() {
    this.addEventListener('pointerover', this.onPoint);
    this.addEventListener('focusin', this.onPoint);
    this.addEventListener('shopify:block:select', this.onPoint);
  }

  onPoint = (event) => {
    const item = event.target.closest('[data-index]');
    if (!item) return;
    this.querySelectorAll('[data-index]').forEach((other) => {
      other.classList.toggle('is-active', other.dataset.index === item.dataset.index);
    });
  };
}
define('collection-index', CollectionIndex);

/* Video ----------------------------------------------------------------- */

// The player, and anything YouTube or Vimeo load with it, waits for a click.
class VideoPlayer extends HTMLElement {
  connectedCallback() {
    this.querySelector('[data-video-play]')?.addEventListener('click', () => {
      const template = this.querySelector('template');
      if (!template) return;
      this.replaceChildren(template.content.cloneNode(true));
      const media = this.querySelector('video, iframe');
      media?.focus();
      if (media?.tagName === 'VIDEO') media.play();
    });
  }
}
define('video-player', VideoPlayer);

/* Filters --------------------------------------------------------------- */

// Works as a plain form without JavaScript. With it, the results update in place and
// the filter drawer stays open.
class FacetFilters extends HTMLElement {
  connectedCallback() {
    this.addEventListener('change', this.apply);
    this.addEventListener('submit', (event) => {
      event.preventDefault();
      this.apply();
    });
    this.addEventListener('click', (event) => {
      const link = event.target.closest('a[data-facet-link]');
      if (!link) return;
      event.preventDefault();
      this.load(link.href);
    });
    window.addEventListener('popstate', this.onPopState);
  }

  disconnectedCallback() {
    window.removeEventListener('popstate', this.onPopState);
  }

  onPopState = () => this.load(window.location.href, false);

  apply = () => {
    const params = new URLSearchParams(new FormData(this.querySelector('form')));
    // Drop empty values so the address stays readable.
    Array.from(params.entries()).forEach(([key, value]) => {
      if (value === '') params.delete(key);
    });
    this.load(`${window.location.pathname}?${params}`);
  };

  async load(url, remember = true) {
    this.controller?.abort();
    this.controller = new AbortController();
    const grid = document.getElementById('ProductGrid');
    grid?.setAttribute('aria-busy', 'true');

    try {
      const page = await fetchHTML(url, { signal: this.controller.signal });
      const focused = document.activeElement?.id;
      const open = new Set(Array.from(this.querySelectorAll('details[open]'), (group) => group.dataset.facet));

      const freshGrid = page.getElementById('ProductGrid');
      if (grid && freshGrid) grid.innerHTML = freshGrid.innerHTML;

      this.querySelectorAll('[data-facets-part]').forEach((part) => {
        const fresh = page.querySelector(`[data-facets-part="${part.dataset.facetsPart}"]`);
        if (fresh) part.innerHTML = fresh.innerHTML;
      });

      this.querySelectorAll('details').forEach((group) => {
        group.open = open.has(group.dataset.facet);
      });
      const status = this.querySelector('[data-facets-status]');
      if (status) status.textContent = this.querySelector('.facets__total')?.textContent.trim() ?? '';
      if (focused) document.getElementById(focused)?.focus();

      if (remember) window.history.pushState({}, '', url);
      grid?.removeAttribute('aria-busy');
      publish('section:loaded', { target: grid });
    } catch (error) {
      if (error.name !== 'AbortError') window.location.href = url;
    }
  }
}
define('facet-filters', FacetFilters);

/* Country and language -------------------------------------------------- */

document.addEventListener('change', (event) => {
  if (event.target.matches('select[data-auto-submit]')) event.target.form?.submit();
});

/* Scroll reveal --------------------------------------------------------- */

if (document.body.classList.contains('animate-reveal') && 'IntersectionObserver' in window) {
  const reveal = (el) => {
    el.classList.add('is-visible');
    revealObserver.unobserve(el);
  };

  const revealObserver = new IntersectionObserver(
    (entries) => entries.forEach((entry) => entry.isIntersecting && reveal(entry.target)),
    { rootMargin: '0px 0px -8% 0px' }
  );

  const observeAll = (root = document) =>
    root.querySelectorAll('[data-animate]:not(.is-visible)').forEach((el) => revealObserver.observe(el));

  // IntersectionObserver drops entries during fast or programmatic scrolling, which
  // would otherwise leave whole sections invisible.
  let sweeping = false;
  const sweep = () => {
    if (sweeping) return;
    sweeping = true;
    requestAnimationFrame(() => {
      sweeping = false;
      document.querySelectorAll('[data-animate]:not(.is-visible)').forEach((el) => {
        if (el.getBoundingClientRect().top < window.innerHeight * 0.95) reveal(el);
      });
    });
  };

  observeAll();
  sweep();
  window.addEventListener('scroll', sweep, { passive: true });
  window.addEventListener('resize', sweep, { passive: true });
  document.addEventListener('shopify:section:load', (event) => observeAll(event.target));
  document.addEventListener('section:loaded', (event) => event.detail.target && observeAll(event.detail.target));
}

/* Header ---------------------------------------------------------------- */

const header = document.querySelector('.header-wrapper');
if (header) {
  const setHeaderHeight = () => {
    const page = document.documentElement.style;
    page.setProperty('--header-height', `${header.offsetHeight}px`);
    page.setProperty('--above-header', `${header.closest('.shopify-section')?.previousElementSibling?.offsetHeight ?? 0}px`);
  };
  setHeaderHeight();
  new ResizeObserver(setHeaderHeight).observe(header);

  // See-through over the first section, solid as soon as the page moves under it.
  if (header.classList.contains('header-wrapper--overlay')) {
    const above = header.closest('.shopify-section')?.previousElementSibling;
    const sync = () => header.classList.toggle('is-solid', window.scrollY > (above?.offsetHeight ?? 0) + 8);
    sync();
    window.addEventListener('scroll', sync, { passive: true });
  }
}
