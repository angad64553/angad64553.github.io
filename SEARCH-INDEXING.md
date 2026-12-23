# Search indexing

This site has one public address, and every SEO signal uses it:
`https://angad64553.github.io/`

## What the site declares

- Canonical, Open Graph, Twitter, and JSON-LD URLs on `index.html` and
  `resume.html` use this address.
- `sitemap.xml` lists the homepage and the résumé.
- `robots.txt` allows crawling and points to this site's sitemap.
- `404.html` and `thankyou.html` are `noindex` and are not in the sitemap.
- Sample figures in the mock interfaces are marked `data-nosnippet`, so they
  don't appear in search snippets.

`python3 -B tests/verify_seo.py` checks all of this. Run it before publishing.

## Search Console steps (manual)

1. Open the URL-prefix property `https://angad64553.github.io/`.
2. `index.html` carries two `google-site-verification` tags. The first is this
   site's original tag. Before removing either one, check in
   **Settings → Ownership verification** which tag this property uses.
3. Under **Sitemaps**, submit `https://angad64553.github.io/sitemap.xml`.
4. Inspect the homepage and `resume.html`, run **Test live URL**, then choose
   **Request indexing**.
5. In the inspection result, compare the user-declared canonical with the one
   Google selected. They should match after Google recrawls the pages.

Canonical tags and sitemaps are hints. Google decides what to index and when,
so changes can take weeks to show, and rankings are not guaranteed.

## Keeping it accurate

Update `<lastmod>` in `sitemap.xml`, and `dateModified` in the homepage JSON-LD,
when page content changes in a meaningful way.

## Google documentation

- [Canonical URLs and duplicate content](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls)
- [Build and submit a sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)
- [Request recrawling](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl)
