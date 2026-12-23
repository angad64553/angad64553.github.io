# Angad Sharma: portfolio

The source of **[angad64553.github.io](https://angad64553.github.io/)**, a developer portfolio you
explore as a 3D solar system. The Sun is Angad Sharma, SDE & LMS Associate at AeroBay, and each
planet opens a section: About, Experience, Skills, Projects and Contact.

## What is in it

- A real-time 3D solar system: five planets with NASA surface maps, an animated Sun, orbits,
  an asteroid belt, and a camera that flies to whatever you choose
- Every section as ordinary text on the page, so it works without WebGL and without JavaScript
- A project page each for the Moodle LMS demo, the Techpile LMS, the Moodle Docker setup and this site
- A portfolio assistant with scripted answers. It runs in the browser and uses no AI service
- Search across the site with Ctrl or Cmd + K
- Live GitHub activity from public data
- A résumé page that prints on one A4 sheet

## Built with

HTML, CSS and JavaScript modules, with no framework and no build step. Three.js 0.188.0 is the only
library, reduced to the parts the site uses ([how it was made](tools/three-entry.js)).

## Where things are

| Path | What it holds |
|---|---|
| `index.html`, `resume.html`, `projects/` | The pages |
| `css/` | `base` for every page, `home`, `page` for inner pages, `assistant`, `palette` |
| `js/explorer/` | The 3D scene. Start with `config.js`, which holds sizes, orbits and camera views |
| `js/assistant/`, `data/assistant.json` | The assistant and everything it can say |
| `js/` | Theme, navigation, skills map, GitHub activity, contact form, search |
| `assets/` | Fonts, planet maps, still pictures, icons and Three.js |
| `tests/` | The checks below |

[DESIGN.md](DESIGN.md) explains the design rules, and [SEARCH-INDEXING.md](SEARCH-INDEXING.md) the
SEO rules and the Search Console steps.

## Preview it

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`. The 3D scene needs a server; it does not load from a `file://` address.

## Check it

```bash
python3 -B tests/verify_seo.py       # SEO, links, files, 404 page, sitemap, facts
python3 -B tests/verify_content.py   # reports any change to the text of a page
node tests/verify_assistant.mjs      # asks the assistant hundreds of questions
```

After changing text on purpose, run `python3 -B tests/verify_content.py --update`.

## Teach the assistant something new

Add an entry to `data/assistant.json`: a few ways to ask the question, the answer, a link, and the
facts the answer relies on. The test fails if a fact is no longer on the page it came from.

## Publishing

GitHub Pages serves the files in the repository root as they are, so merging into `main` publishes
the site. `_config.yml` lists the working files that Pages must not publish.

**Do not run `npm run build`.** It belongs to an older setup, GitHub Pages does not use it, and it
deletes the local `dist/` directory first.

## Credits

Planet maps come from NASA and its partners ([sources](assets/planets/SOURCES.txt)); NASA does not
endorse this site. Three.js is under the MIT License. Orrery Sans is a subset of GitHub's Mona Sans,
and both it and IBM Plex Mono are under the SIL Open Font License. The licenses are next to the files.

## Contact

- Email: [angad64553@gmail.com](mailto:angad64553@gmail.com)
- LinkedIn: [angad-sharma-64553-](https://www.linkedin.com/in/angad-sharma-64553-)
- GitHub: [github.com/angad64553](https://github.com/angad64553)
- Instagram: [@angad.sharma14](https://www.instagram.com/angad.sharma14/)
- Facebook: [angad64553](https://www.facebook.com/angad64553)
- WhatsApp: [+91 70524 78516](https://wa.me/917052478516)
