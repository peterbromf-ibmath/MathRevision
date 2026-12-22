# Math Revision Hub — `mathrevision.co.uk`

A tiny static landing site (no JavaScript) that acts as a **5-door hub** to the Math Revision family of curriculum-specific maths revision sites:

| Door | Domain | Status |
| --- | --- | --- |
| **IB Math Revision** | [ibmathrevision.com](https://ibmathrevision.com) | Live — links out (DP, plus MYP 4-5 at `/myp`; mypmathrevision.com redirects there) |
| **A Level Math Revision** | [alevelmathrevision.com](https://alevelmathrevision.com) | Live — links out |
| **IGCSE Math Revision** | [igcsemathrevision.com](https://igcsemathrevision.com) | Live — links out |
| **CBSE Math Revision** | [cbsemathrevision.com](https://cbsemathrevision.com) | Live — links out |
| **AP Math Revision** | [apmathrevision.com](https://apmathrevision.com) | Live since 8 Nov 2026 — links out |
| **GCSE Maths** | gcsemathrevision.com → 301 to `https://mathrevision.co.uk/gcse` | Coming soon — holding page `gcse.html` (noindex, not in sitemap) |

Page order: hero with the "free until your 2027 exams" dates, the five site
cards (what each covers, its free-until date, links to the site and its plans),
GCSE "coming soon", **Try a question from each site** (one free question per
site with a no-JavaScript "Show answer" reveal and a link to that topic's
questions page; picked each week by `scripts/refresh-question-teasers.mjs`, see
below), **For teachers and schools** (free teacher tools, the week
planner, free school licences until July 2027 per site), live screenshots
(`img/teaser-*.jpg`, refreshed weekly by `refresh-teasers.yml`), then
**Revision by qualification** links straight into each site's
course hubs and topic pages (the hub's job for search: one crawlable page that
points at every site's key pages). SEO files: `robots.txt` (explicit Allow for AI crawlers), `llms.txt` (summary
of the family for AI assistants), `sitemap.xml` (every indexable page; `<lastmod>` = the date the page's file last changed in git), `indexnow-key.txt` (IndexNow key, read at run time by the main repo's IndexNow submit; do not rename or move it), `404.html`, `img/og-image.jpg`
(1200×630), and an Organization + Person + WebSite JSON-LD `@graph` in
`index.html` using the same `@id`s as the sites
(`https://mathrevision.co.uk/#org`, `#pete-bromfield`; source of truth:
`scripts/seo/identity.js` in the main repo).

**Facts on the page** (counts, free-until dates, licence terms) are copied from
the live sites and the main repo (`js/plans.js`, `js/free-until-exams.js`,
each site's plans and schools pages). No prices on the hub: they change (December
offer, January prices), so each card links to its site's plans page instead.
When the free-until window ends (31 May / 30 June / 21 May 2027; CBSE March
2027 board exams) or the school-licence terms change, update the hero panel,
the cards, the teachers section and `llms.txt`.

**GCSE launch checklist:** remove `noindex` from `gcse.html` (or replace it with
the real site), add `/gcse` to `sitemap.xml`, turn the home-page "Coming soon"
card into a fifth door, and repoint gcsemathrevision.com.

Underneath the doors is a founder block for **Pete Bromfield** (Acting Head of Senior School and former Head of Maths with IB examining experience; independent, not affiliated with any exam board) with a callout describing CBSE experience gained on a CIS accreditation evaluation team at a CBSE school.

---

## Stack

- Pure static HTML / CSS / vanilla JS. No build step.
- Pages: [`index.html`](./index.html), [`gcse.html`](./gcse.html) (served at `/gcse`), [`404.html`](./404.html).
- Assets in [`img/`](./img/), [`logo.png`](./logo.png), [`favicon.png`](./favicon.png).
- `CNAME` → `mathrevision.co.uk` (for GitHub Pages custom domain).

## Weekly question teasers

`scripts/refresh-question-teasers.mjs` (run every Sunday by
`refresh-teasers.yml`, before the screenshots) picks one question per site from
pages each site already publishes free, with the answer and method copied from
the page: IB topic `-questions` pages (worked examples), A Level IAL unit
`-questions` pages (M1/A1 mark scheme), IGCSE 4MA1/0580 `-questions` pages
(worked examples), CBSE Class 10/12 MCQ chapter pages (answer and "Why" line)
and AP question-bank pages (answer and explanation). It finds the pages through
each site's sitemap, turns the LaTeX into plain HTML (Unicode, `<sup>`, `<sub>`;
the hub loads no MathJax), and skips anything it cannot render cleanly or that
needs a diagram, table, the answer options or several parts. The pick changes
with the ISO week; if a site cannot be read, its current teaser stays. It writes
between the `<!-- qteaser:SITE -->` markers in `index.html` and bumps `/` in
`sitemap.xml`.

```bash
node scripts/refresh-question-teasers.mjs --dry          # show this week's picks, write nothing
TEASER_DATE=2027-01-10 node scripts/refresh-question-teasers.mjs --dry
node scripts/refresh-question-teasers.mjs --audit=ib     # list every usable IB question
```

## Local preview

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

## Deploy — GitHub Pages

1. Push this repo to a new GitHub repository (public or private with Pages enabled).
2. In **Settings → Pages**:
   - Source: `Deploy from a branch`
   - Branch: `main` / root `/`
3. Set **Custom domain** to `mathrevision.co.uk` (already in `CNAME`).
4. In your DNS (GoDaddy / registrar), set:
   - `A` records to GitHub Pages IPs (`185.199.108.153`, `.109.153`, `.110.153`, `.111.153`) **or**
   - `CNAME` record `www` → `<your-github-username>.github.io`
5. Enable **Enforce HTTPS** once the cert has provisioned.

## Roadmap

- [x] IB door live
- [x] A Level, IGCSE and CBSE doors live
- [x] AP door live (8 Nov 2026)
- [ ] GCSE site (gcsemathrevision.com) — in private build; launch when excellent

---

© 2026 Pete Bromfield · [hello@mathrevision.co.uk](mailto:hello@mathrevision.co.uk)
