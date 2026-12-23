# Search indexing

This site has one public address, and every SEO signal uses it:
`https://angad64553.github.io/`

## What the site declares

- Six pages can be indexed: the home page, the résumé and four project pages. Each has its own
  title, description, canonical address, share image and structured data, and all six are in
  `sitemap.xml`.
- The home page describes a person (`ProfilePage` and `Person`), the website and the projects. Each
  project page describes the same project under the same identifier.
- `robots.txt` allows crawling and points to this site's sitemap.
- `404.html` and `thankyou.html` are `noindex` and are not in the sitemap.
- All text is in the HTML. None of it depends on the 3D scene or on JavaScript, except the live
  GitHub numbers.

`python3 -B tests/verify_seo.py` checks all of this. Run it before publishing.

## Search Console steps (manual)

1. Open the URL-prefix property `https://angad64553.github.io/`.
2. `index.html` carries two `google-site-verification` tags. The first is this
   site's original tag. Before removing either one, check in
   **Settings → Ownership verification** which tag this property uses.
3. Under **Sitemaps**, submit `https://angad64553.github.io/sitemap.xml`.
4. Inspect the home page, `resume.html` and each project page, run **Test live URL**, then choose
   **Request indexing**.
5. In the inspection result, compare the user-declared canonical with the one
   Google selected. They should match after Google recrawls the pages.

Canonical tags and sitemaps are hints. Google decides what to index and when,
so changes can take weeks to show, and rankings are not guaranteed.

## Keeping it accurate

When the content of a page changes in a meaningful way, update its `<lastmod>` in `sitemap.xml`. For
the home page, update `dateModified` in the structured data too.

To add a project page, copy an existing one and give it its own title, description, address,
structured data and share image. Then add it to the Projects section and the structured data of
`index.html`, to `sitemap.xml`, and to `PROJECTS` in both `js/palette.js` and `tests/verify_seo.py`.

## Google documentation

- [Canonical URLs and duplicate content](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls)
- [Build and submit a sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)
- [Request recrawling](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl)
