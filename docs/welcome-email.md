# Welcome email — 10% off first order

Signups from the landing page newsletter form land in **Customers** (tag `newsletter`, subscribed to email marketing).
This email is sent automatically by a Shopify Email automation. It is built in the admin, not in theme code.

## 1. Discount code

**Discounts → Create discount → Amount off order**

| Field | Value |
|---|---|
| Method | Discount code |
| Code | `WELCOME10` |
| Value | 10% |
| Minimum purchase | None (or e.g. EGP 500 if you want a floor) |
| Eligibility | All customers |
| Maximum uses | ✅ Limit to one use per customer |
| Combinations | None |
| Active dates | Start today, no end date |

## 2. Automation

**Marketing → Automations → Create automation → "Welcome new subscribers with a discount"**

- Trigger: *Customer subscribed to email marketing* (already set by the template)
- Delay: none — send immediately
- Click the email step → **Edit email** → build it as below → **Save** → **Turn on automation**

## 3. Email content

Brand colors: ink `#1a1410` · cream `#f5ede0` · gold `#c47a2b` · mid `#8a7060`

In the editor sidebar, **Theme settings**: background `#f5ede0`, text `#1a1410`, buttons `#c47a2b` with white text, links `#c47a2b`.

**Subject:** Welcome to the ritual — here's 10% off ☕
**Preview text:** Your first bag is on us (well, 10% of it).

Sections, top to bottom:

1. **Header** — upload the KuchCoffee logo (`assets/kuchcoffee-logo.svg` exported as PNG, ~200px wide), centered.

2. **Image** (optional) — a hero shot of a bag or a pour-over. Link to the store home page.

3. **Text**
   > ### Welcome to the ritual.
   > Thanks for joining KuchCoffee. Every bag we send is roasted in small batches and shipped within days of the roast — never off a warehouse shelf.
   >
   > As promised, here's **10% off your first order**:

4. **Discount** (the template's discount section) — select `WELCOME10`. If the section is not there, add a **Text** section with the code in large bold type:
   > ## WELCOME10

5. **Button** — label `Shop now`, link `https://kuchcoffee.com/collections/best-selling`

6. **Text**
   > **Not sure where to start?**
   > ☕ **Espresso Beans** — bold, balanced, built for your machine
   > 🌍 **Single Origin** — Ethiopia, Colombia, Kenya
   > 🫖 **Turkish Coffee** — finely ground, cardamom or classic
   >
   > Now delivering in Cairo & Sahel — all of Egypt very soon.

7. **Product** section (optional) — pick 2–3 best sellers (e.g. Grand Bazaar Blend, Ethiopia Yirgacheffe, Dark Roast Espresso).

8. **Footer** — keep Shopify's default (unsubscribe link and store address are required by law). Add the Instagram link: `https://www.instagram.com/kuchcoffee`.

## 4. Test

1. In the email editor → **Send test** to yourself; check on phone and desktop.
2. Turn the automation on, then sign up on the live site with a fresh email (e.g. `you+test1@gmail.com`).
3. You should see "You're in. Your 10% code is on its way…" on the page and receive the email within a minute or two.
4. Add a product to cart, apply `WELCOME10` at checkout — confirm 10% comes off.
5. Delete the test customer afterwards so it doesn't skew your list.

## Costs

Shopify Email includes a free monthly sending allowance; check **Settings → Plan / Billing** for the current number. Automation emails count toward it.
