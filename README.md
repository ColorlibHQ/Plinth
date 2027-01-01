<h1 align="center">Plinth — free Shopify theme for shops with one product</h1>

<p align="center">
  An open-source Shopify theme that puts one product on a stage, lets customers turn it, and takes it apart as they scroll.<br>
  Theme blocks, one stylesheet, one ES module. No jQuery, no CSS framework, no third-party files.
</p>

<p align="center">
  <a href="https://preview.colorlib.com/theme/plinth-shopify/"><strong>Live preview</strong></a> ·
  <a href="https://downloads.colorlib.com/theme/plinth-shopify-theme.zip"><strong>Download the theme</strong></a> ·
  <a href="https://colorlib.com/wp/themes/plinth-free-shopify-one-product-theme/"><strong>Theme page &amp; FAQ</strong></a>
</p>

<p align="center">
  <img src=".github/screenshots/hero.jpg" alt="Plinth homepage: a green hand grinder on a round plinth in front of yellow, with the price, colors, packs and buy button beside it">
</p>

## Preview

**[preview.colorlib.com/theme/plinth-shopify](https://preview.colorlib.com/theme/plinth-shopify/)**

The demo runs this repository's own Liquid, CSS and JavaScript in your browser, with a made-up shop standing in
for Shopify. Turning, colors, packs, extras, the cart, search and all three styles work. Checkout, payments and
customer accounts belong to Shopify, so the demo stops there. The grinder was rendered for the demo and is not part
of the theme.

| | |
|---|---|
| <img src=".github/screenshots/taken-apart.jpg" width="420" alt="The grinder in separate parts, with a text next to each"> | <img src=".github/screenshots/colors.jpg" width="420" alt="The same first screen with the cream grinder on coral and the red one on pale blue"> |
| **Taken apart** — part by part while the page scrolls | **Colors** — the stage changes with the variant |
| <img src=".github/screenshots/uses.jpg" width="420" alt="Five ways to brew, with a scale that marks where to set the dial"> | <img src=".github/screenshots/comparison.jpg" width="420" alt="Comparison table with the shop's own product in a highlighted column"> |
| **Ways to use it** — pick one, see the setting | **Comparison** — next to what people use now |
| <img src=".github/screenshots/style-chalk.jpg" width="420" alt="Homepage in the Chalk style, pale blue with round buttons"> | <img src=".github/screenshots/style-basalt.jpg" width="420" alt="Homepage in the Basalt style, slate with orange buttons and capitals"> |
| **Chalk** — pale blue, round buttons | **Basalt** — slate and orange, capitals |

<p align="center">
  <img src=".github/screenshots/phone.jpg" width="240" alt="First screen on a phone: heading, grinder and the way to the buy box">
  <img src=".github/screenshots/phone-buy.jpg" width="240" alt="Colors, packs and the buy button on a phone">
  <img src=".github/screenshots/phone-parts.jpg" width="240" alt="The grinder coming apart on a phone">
</p>

## What you get

- **A stage with everything needed to buy.** On a computer, the product, price, options and button are all on the first
  screen of the homepage. On a phone, the button in the header leads straight to them.
- **A product that turns.** With a finger, the mouse or the arrow keys. It takes 24 to 48 pictures and no 3D model.
  One picture works too, it just stands still.
- **Taken apart while scrolling.** Give each part a picture with a clear background, and the product comes apart
  piece by piece, with a text for each. It is plain CSS, so it runs smoothly and works without JavaScript.
- **Colors that follow the variant.** Each variant can bring its own background, parts and pictures. Text turns
  white on its own when the background is dark.
- **Packs with honest savings.** Each pack shows its price, the price of one piece and what the customer saves,
  worked out from your real prices.
- **Extras in one click.** Tick a case or a spare part, and it goes into the cart with the product, in the same color.
- **Delivery days** counted from the customer's own date, without weekends, and only for what is in stock.
- **Ways to use it, a comparison table, what is in the box, a timeline** and a last word with a buy button.
- **A buy button in the header** that stays in reach on every page.
- **Three complete styles**, Saffron, Chalk and Basalt, with four color schemes each.
- Quick add, cart drawer, search as you type, filters, gift cards, subscriptions, local pickup, slideshow, video,
  testimonials, questions and answers, blog, and about 15 more sections.

## Installing

Download [`plinth-shopify-theme.zip`](https://downloads.colorlib.com/theme/plinth-shopify-theme.zip) and upload it in
**Online Store → Themes → Add theme → Upload zip file**. Leave it zipped. Then click **Customize**.

### 1. Choose your product

Pick it in the **Stage** section, in **Taken apart**, **Comparison** and **Last word**, and in the **Header** for the
buy button. That is enough for a finished shop. Everything below is optional, and a part with no content stays hidden.

### 2. Let customers turn it

Put the product on a turntable, take 24 to 48 pictures all the way around, and remove the background. Then create
this definition in **Settings → Metafields and metaobjects → Variants** and add the pictures in order, the front first.

| Metafield | On | Type | Used for |
|---|---|---|---|
| `custom.turn` | Variant | List of files (images) | The product that turns |

If the product seems to float or sink, change **Where the product touches the plinth** in the Stage section.

### 3. Take it apart

In **Taken apart**, add a block for each part, from top to bottom. Pictures need a clear background and the same
width, with the part where it sits in the product, and no empty space above or below. **Reaches into the part above**
closes the gaps. Above 100% hides a part inside the one before it.

### 4. Give each color its own look

Connect the option (Color, Finish…) to Shopify's color swatches in **Products → your product → Variants**, then:

| Metafield | On | Type | Used for |
|---|---|---|---|
| `custom.stage` | Variant | Color | The background behind that variant |
| `custom.parts` | Variant | List of files (images) | The parts in that color, in the order of the blocks |
| `custom.gallery` | Variant | List of files (images) | More pictures on the product page |

### 5. Sell packs and extras

Add an option called **Pack** with values that start with a number, such as `1 grinder`, `2 grinders`, `3 grinders`,
and give each variant the price of the whole pack. Another name can be set in the variant picker block.

| Metafield | On | Type | Used for |
|---|---|---|---|
| `custom.add_ons` | Product | List of products | Extras that can be ticked. Or choose them in the add-ons block |
| `custom.note` | Product | Single line text | A short line below the name of an extra, also on cards |
| `custom.dimensions`, `weight`, `material`, `fits` | Product | Single line text | The facts table |
| `custom.goes_with` | Product | Product | The product in the linked product block |
| `custom.claims` | Product | List of single line text | Short claims such as "Recycled aluminium" |

The stars come from `reviews.rating` and `reviews.rating_count`, which Shopify's standard review apps fill in.

## Working on it

```bash
npm install -g @shopify/cli
shopify theme dev --store your-store.myshopify.com   # live preview
shopify theme check                                  # lint
shopify theme push                                   # upload
```

```
assets/      base.css, theme.js (custom elements)
blocks/      theme blocks: variant picker, add-ons, delivery, rating, facts…
config/      settings and the three styles
sections/    stage, layers, uses, versus, in-the-box, timeline, finale and the usual ones
snippets/    turntable, look-style, looks, swatch-picker, product-card…
templates/   JSON templates, plus page.faq
```

- The stage and the product page use the same blocks. They find their product through `closest.product`.
- The turntable loads every sixth picture first and then fills in the rest, only once it is on screen, and not at all
  when the visitor's browser asks to save data.
- Colors and packs are ordinary radio buttons inside the product form, so ordering works without JavaScript. Extras
  need it and stay hidden without it.
- Carousels are CSS scroll-snap and drawers are native `<dialog>` elements.
- Motion stops for visitors who ask their device for less of it.

## Known gaps

- Only English ships. Both locale files are complete, so a new language means translating two files.
- Not yet run on a live store. It is tested by rendering its own Liquid files with sample products in a local
  preview.
- While an extra is ticked, the express checkout button is hidden, because it can only buy the main product.

## Contributing

Issues and pull requests are welcome. Please run `shopify theme check` before you open one.

## Licence

Free to use and modify on any number of Shopify stores, including client stores. The one thing we ask is that you
do not repackage and resell the theme itself.

Built by [Colorlib](https://colorlib.com). See also [Clasp](https://github.com/ColorlibHQ/Clasp) for jewelry,
[Tint](https://github.com/ColorlibHQ/Tint) for beauty and [Fashe](https://github.com/ColorlibHQ/Fashe) for fashion.
