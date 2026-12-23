# Angad Sharma — GitHub Pages portfolio

Source for **[angad64553.github.io](https://angad64553.github.io/)**: a framework-free portfolio for an SDE & LMS Associate building Moodle, PHP, and MySQL systems, with a real-time 3D hero and links to the code behind each project.

## Built with

- Semantic HTML5, one CSS file, vanilla JavaScript — no framework
- Three.js (vendored r128) for the real-time hero scene
- Web3Forms contact delivery
- GitHub Pages hosting

## Highlights

- Interactive WebGL hero: orbital "learning system" with labels that track 3D nodes
- 3D tilt-and-glare cards, scroll-driven perspective mockups, and a filling timeline
- Dark and light themes, with a CSS 3D fallback when WebGL is unavailable
- Live GitHub profile, contribution calendar, latest commit, and repositories
- Reduced-motion support, keyboard-accessible navigation, and semantic landmarks
- Printable résumé page and a custom 404 page

See [DESIGN.md](DESIGN.md) for the design system and motion rules, and
[SEARCH-INDEXING.md](SEARCH-INDEXING.md) for SEO rules and Search Console steps.

## Publishing

GitHub Pages serves the files in the repository root as they are. There is no
build step. `_config.yml` lists the working files that Pages must not publish.

`build.mjs` (`npm run build`) is not used by GitHub Pages. It **deletes and
recreates the local `dist/` directory**, so don't run it if you need what is
in there.

## Local preview

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## Checks

```bash
node --check main.js && node --check scene.js
python3 -B tests/verify_seo.py       # SEO, links, 404 page, sitemap, robots, facts
python3 -B tests/verify_content.py   # detects unintended content changes
```

After an intentional content change, run `python3 -B tests/verify_content.py --update`.

## Contact

- Email: [angad64553@gmail.com](mailto:angad64553@gmail.com)
- GitHub: [github.com/angad64553](https://github.com/angad64553)
- LinkedIn: [angad-sharma-64553-](https://www.linkedin.com/in/angad-sharma-64553-)
- Instagram: [@angad.sharma14](https://www.instagram.com/angad.sharma14/)
- Facebook: [angad64553](https://www.facebook.com/angad64553)
- WhatsApp: [+91 70524 78516](https://wa.me/917052478516)
