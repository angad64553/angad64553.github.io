"""SEO, link, security and fact checks for https://angad64553.github.io/.

Run from anywhere: python3 -B tests/verify_seo.py
Reads files only. Lists every failure and exits non-zero if there is one.
"""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree
import json
import posixpath
import re
import sys

HOST = 'https://angad64553.github.io/'
ROOT = Path(__file__).resolve().parents[1]
PROJECTS = {
    'projects/moodle-lms.html': 'project-moodle',
    'projects/techpile-lms.html': 'project-dotnet',
    'projects/moodle-docker.html': 'project-docker',
    'projects/portfolio.html': 'project-portfolio',
}
INDEXED = {'index.html': HOST, 'resume.html': HOST + 'resume.html', **{name: HOST + name for name in PROJECTS}}
NOT_INDEXED = ['404.html', 'thankyou.html']
# This portfolio is independent: no published file or document may mention these hosts.
FOREIGN = ('onslate', 'zoho', 'catalyst', 'angad07.com')
# Third-party hosts that structured data may point to.
LD_EXTERNAL = {'schema.org', 'github.com', 'www.linkedin.com', 'www.instagram.com', 'www.facebook.com', 'aerobay.in'}
# The only outside hosts the pages may talk to: GitHub data, the contribution calendar and the contact form.
CONNECT = {"'self'", 'https://api.github.com', 'https://github-contributions-api.jogruber.de', 'https://api.web3forms.com'}
failures = []


def check(condition, message):
    if not condition:
        failures.append(message)


def read(name):
    return (ROOT / name).read_text(encoding='utf-8')


class Page(HTMLParser):
    def __init__(self, name):
        super().__init__()
        self.meta, self.links, self.refs, self.ids, self.ld = {}, [], [], [], []
        self.title, self.headings, self.no_alt, self.no_size, self.unsafe, self.outside = '', [], [], [], [], []
        self.policy, self.lang = '', ''
        self._in = None
        self.feed(read(name))

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'html':
            self.lang = a.get('lang', '')
        if 'id' in a:
            self.ids.append(a['id'])
        if tag == 'meta' and (a.get('property') or a.get('name')):
            self.meta.setdefault(a.get('property') or a.get('name'), []).append(a.get('content', ''))
        if tag == 'meta' and (a.get('http-equiv') or '').lower() == 'content-security-policy':
            self.policy = a.get('content', '')
        if tag == 'link':
            self.links.append(a)
        if re.fullmatch(r'h[1-6]', tag):
            self.headings.append(int(tag[1]))
        if tag == 'img':
            if 'alt' not in a:
                self.no_alt.append(a.get('src') or a.get('id'))
            if not (a.get('width') and a.get('height')):
                self.no_size.append(a.get('src') or a.get('id'))
        # The security policy blocks inline code and styles, so any that slip in would silently fail.
        self.unsafe += [f'{tag} {key}' for key in a if key.startswith('on') or key == 'style']
        if tag == 'style' or (tag == 'script' and not a.get('src') and a.get('type') != 'application/ld+json'):
            self.unsafe.append(f'inline {tag}')
        if a.get('target') == '_blank' and 'noopener' not in a.get('rel', ''):
            self.unsafe.append(f'{a.get("href")} opens a tab without rel="noopener"')
        loads = a.get('src') if tag in ('script', 'img', 'iframe', 'source') else a.get('href') if tag == 'link' and a.get('rel') in ('stylesheet', 'preload', 'icon') else None
        if loads and urlsplit(loads).netloc:
            self.outside.append(loads)
        self.refs += [a[key] for key in ('href', 'src') if a.get(key)]
        self.refs += [part.split()[0] for part in a.get('srcset', '').split(',') if part.strip()]
        if tag == 'title':
            self._in = 'title'
        elif tag == 'script' and a.get('type') == 'application/ld+json':
            self._in = 'ld'

    def handle_endtag(self, tag):
        if tag in ('title', 'script'):
            self._in = None

    def handle_data(self, data):
        if self._in == 'title':
            self.title += data
        elif self._in == 'ld' and data.strip():
            self.ld.append(data)

    def one(self, key):
        values = self.meta.get(key, [])
        return values[0] if len(values) == 1 else None


def jpeg_size(path):
    data = path.read_bytes()
    if data[:2] != b'\xff\xd8':
        return None
    i = 2
    while i < len(data) - 9:
        if data[i] != 0xFF:
            return None
        marker, length = data[i + 1], int.from_bytes(data[i + 2:i + 4], 'big')
        if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
            return int.from_bytes(data[i + 7:i + 9], 'big'), int.from_bytes(data[i + 5:i + 7], 'big')
        i += 2 + length
    return None


pages = {name: Page(name) for name in [*INDEXED, *NOT_INDEXED]}

# 1. Independence: nothing in the published files or documents names another site.
published = [path for path in ROOT.rglob('*') if path.is_file() and path.suffix in ('.html', '.js', '.css', '.json', '.xml', '.txt', '.svg', '.md', '.yml')
             and path.relative_to(ROOT).parts[0] not in ('dist', 'node_modules', 'tests', '.git', '.openai', '.claude')]
for path in published:
    text = path.read_text(encoding='utf-8').lower()
    for word in FOREIGN:
        check(word not in text, f'{path.relative_to(ROOT)} mentions "{word}"')

# 2. Metadata on indexed pages.
for name, url in INDEXED.items():
    page = pages[name]
    canonicals = [link.get('href') for link in page.links if link.get('rel') == 'canonical']
    check(canonicals == [url], f'{name}: canonical must be exactly {url}, found {canonicals}')
    check(page.one('og:url') == url, f'{name}: og:url must be {url}, found {page.meta.get("og:url")}')
    check(page.meta.get('twitter:url', [url]) == [url], f'{name}: twitter:url must be {url}')
    robots = page.one('robots') or ''
    check('index' in robots and 'noindex' not in robots and 'nofollow' not in robots, f'{name}: robots meta must allow indexing')
    check(20 <= len(page.title) <= 65, f'{name}: title has {len(page.title)} characters')
    check('Angad Sharma' in page.title, f'{name}: the title should carry the name')
    check(70 <= len(page.one('description') or '') <= 160, f'{name}: description has {len(page.one("description") or "")} characters')
    check(page.headings.count(1) == 1, f'{name}: expected one h1, found {page.headings.count(1)}')
    check(all(b - a <= 1 for a, b in zip(page.headings, page.headings[1:])), f'{name}: heading levels skip a step: {page.headings}')
    check(page.one('twitter:card') == 'summary_large_image', f'{name}: twitter:card is missing')
    for field in ('title', 'description'):
        expected = page.title if field == 'title' else page.one('description')
        for prefix in ('og', 'twitter'):
            check(page.one(f'{prefix}:{field}') == expected, f'{name}: {prefix}:{field} must match the page {field}')
    for key in ('og:image', 'twitter:image'):
        image = page.one(key) or ''
        path = ROOT / image.replace(HOST, '')
        check(image.startswith(HOST), f'{name}: {key} must be on {HOST}')
        check(path.is_file(), f'{name}: {key} file is missing')
        check(page.one(f'{key}:alt'), f'{name}: {key}:alt is missing')
        if path.is_file():
            check(jpeg_size(path) == (1200, 630), f'{name}: {key} must be a 1200x630 JPEG, found {jpeg_size(path)}')
            check(path.stat().st_size < 300_000, f'{name}: {key} is too heavy for link previews')
for field in ('title', 'description'):
    values = [pages[name].title if field == 'title' else pages[name].one('description') for name in INDEXED]
    check(len(values) == len(set(values)), f'every indexed page needs its own {field}')
check(pages['index.html'].meta.get('google-site-verification'), 'index.html lost its Search Console tag')

# 3. Pages that must stay out of search results.
for name in NOT_INDEXED:
    check('noindex' in (pages[name].one('robots') or ''), f'{name} must be noindex')
    check(not any(link.get('rel') == 'canonical' for link in pages[name].links), f'{name} must not declare a canonical URL')

# 4. Security and basics on every page.
for name, page in pages.items():
    check(page.lang == 'en', f'{name}: <html> needs a language')
    policy = {part.split()[0]: part.split()[1:] for part in page.policy.split(';') if part.strip()}
    check(policy.get('script-src') == ["'self'"], f'{name}: the security policy must allow only our own scripts')
    check(policy.get('style-src') == ["'self'"], f'{name}: the security policy must allow only our own styles')
    check(set(policy.get('connect-src', ['?'])) <= CONNECT, f'{name}: unexpected host in connect-src: {policy.get("connect-src")}')
    check(not page.unsafe, f'{name}: {page.unsafe}')
    check(not page.outside, f'{name}: loads files from another host: {page.outside}')

# 5. Structured data.
nodes = {}
for name in INDEXED:
    for block in pages[name].ld:
        try:
            data = json.loads(block)
        except json.JSONDecodeError as error:
            failures.append(f'{name}: JSON-LD is invalid: {error}')
            continue
        for node in data if isinstance(data, list) else [data]:
            nodes.setdefault((name, node.get('@type')), []).append(node)
        for value in re.findall(r'"(https?://[^"]+)"', block):
            check(value.startswith(HOST) or urlsplit(value).hostname in LD_EXTERNAL, f'{name}: unexpected JSON-LD URL {value}')
for kind, count in {'Person': 1, 'WebSite': 1, 'ProfilePage': 1, 'SoftwareSourceCode': 4}.items():
    found = len(nodes.get(('index.html', kind), []))
    check(found == count, f'index.html: expected {count} {kind} in JSON-LD, found {found}')
home_code = {node['@id']: node for node in nodes.get(('index.html', 'SoftwareSourceCode'), [])}
for identity, node in home_code.items():
    check(identity.replace(HOST + '#', '') in pages['index.html'].ids, f'{node["name"]}: JSON-LD @id has no matching section')
    check(node['codeRepository'] in pages['index.html'].refs, f'{node["name"]}: repository is not linked on the home page')
for name, url in INDEXED.items():
    if name == 'index.html':
        continue
    trail = nodes.get((name, 'BreadcrumbList'), [])
    check(len(trail) == 1, f'{name}: expected one breadcrumb trail, found {len(trail)}')
    if trail:
        items = trail[0]['itemListElement']
        check([item['position'] for item in items] == list(range(1, len(items) + 1)), f'{name}: breadcrumb positions are out of order')
        check(items[0]['item'] == HOST and items[-1]['item'] == url, f'{name}: breadcrumb must lead from the home page to {url}')
for name, anchor in PROJECTS.items():
    code = nodes.get((name, 'SoftwareSourceCode'), [])
    check(len(code) == 1, f'{name}: expected one SoftwareSourceCode, found {len(code)}')
    if code:
        twin = home_code.get(HOST + '#' + anchor, {})
        check(code[0]['@id'] == HOST + '#' + anchor, f'{name}: must describe the same project as the home page')
        for key in ('name', 'url', 'codeRepository', 'description', 'programmingLanguage'):
            check(code[0].get(key) == twin.get(key), f'{name}: {key} differs from the home page')
        check(code[0]['url'] == INDEXED[name], f'{name}: JSON-LD url must be the canonical URL')
        check(code[0]['codeRepository'] in pages[name].refs, f'{name}: repository is not linked')
    check(name in pages['index.html'].refs, f'{name} is not linked from the home page')

# 6. Local links, anchors, and assets.
icons = set(re.findall(r'id="([^"]+)"', read('assets/icons.svg')))
for name, page in pages.items():
    check(len(page.ids) == len(set(page.ids)), f'{name}: duplicate id')
    check(not page.no_alt, f'{name}: images without alt: {page.no_alt}')
    check(not page.no_size, f'{name}: images without width and height: {page.no_size}')
    for ref in page.refs:
        parts = urlsplit(ref)
        if parts.scheme or parts.netloc:
            continue
        # Pages serves 404.html at any depth, so its own links must start at the root.
        check(name != '404.html' or ref.startswith(('/', '#')), f'404.html: {ref} must start with /')
        target = name if not parts.path else parts.path.lstrip('/') if parts.path.startswith('/') else posixpath.normpath(posixpath.join(posixpath.dirname(name), parts.path))
        target = 'index.html' if target in ('', '.') else target
        check((ROOT / target).is_file(), f'{name}: missing file {ref}')
        if parts.fragment and target in pages:
            check(parts.fragment in pages[target].ids, f'{name}: missing anchor {ref}')
        if parts.fragment and target == 'assets/icons.svg':
            check(parts.fragment in icons, f'{name}: missing icon {ref}')
for path in (ROOT / 'css').glob('*.css'):
    for asset in re.findall(r"url\('?([^')]+)'?\)", path.read_text(encoding='utf-8')):
        check(asset.startswith('data:') or (path.parent / asset).resolve().is_file(), f'{path.name}: missing file {asset}')
for path in (ROOT / 'js').rglob('*.js'):
    for module in re.findall(r"(?:from|import\()\s*'(\.[^']+)'", path.read_text(encoding='utf-8')):
        check((path.parent / module).resolve().is_file(), f'{path.relative_to(ROOT)}: missing module {module}')

# 7. Sitemap and robots.txt.
sitemap = ElementTree.parse(ROOT / 'sitemap.xml').getroot()
ns = {'s': 'http://www.sitemaps.org/schemas/sitemap/0.9', 'i': 'http://www.google.com/schemas/sitemap-image/1.1'}
locs = [loc.text for loc in sitemap.findall('s:url/s:loc', ns)]
check(locs == list(INDEXED.values()), f'sitemap.xml must list {list(INDEXED.values())}, found {locs}')
for lastmod in sitemap.findall('s:url/s:lastmod', ns):
    check(re.fullmatch(r'\d{4}-\d{2}-\d{2}', lastmod.text or ''), f'sitemap.xml: bad lastmod {lastmod.text}')
for image in sitemap.iterfind('.//i:loc', ns):
    check(image.text.startswith(HOST) and (ROOT / image.text.replace(HOST, '')).is_file(), f'sitemap.xml: bad image {image.text}')
robots = read('robots.txt')
check(re.findall(r'(?im)^sitemap:\s*(\S+)', robots) == [HOST + 'sitemap.xml'], f'robots.txt must declare only {HOST}sitemap.xml')
check(not re.search(r'(?im)^disallow:\s*/', robots), 'robots.txt must not block the site')

# 8. Working files stay unpublished, and nothing the site needs is excluded.
excluded = re.findall(r'(?m)^\s+-\s+(\S+)', read('_config.yml'))
for name in ('README.md', 'DESIGN.md', 'SEARCH-INDEXING.md', 'build.mjs', 'package.json', 'tests', 'tools'):
    check(name in excluded, f'_config.yml must exclude {name}')
needed = {'css', 'js', 'data', 'assets', 'projects'} | {urlsplit(ref).path.lstrip('./').split('/')[0] for page in pages.values() for ref in page.refs if not urlsplit(ref).scheme}
check(not needed & set(excluded), f'_config.yml excludes files the site needs: {needed & set(excluded)}')

# 9. Facts checked against the linked repositories.
text = {name: re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', re.sub(r'<(script|style)[\s\S]*?</\1>', ' ', read(name)))) for name in pages}
techpile = re.search(r'id="project-dotnet".*?</article>', read('index.html'), re.S).group(0)
for name, words in (('index.html', techpile), ('projects/techpile-lms.html', text['projects/techpile-lms.html'])):
    check('SQL Server' in words and 'MySQL' not in words, f'{name}: the Techpile LMS uses Microsoft SQL Server, not MySQL')
    check(not re.search(r'\b(secure|marks|grading|remarks)\b', words, re.I), f'{name}: claims a feature the Techpile code does not have')
for name in ('index.html', 'resume.html'):
    check(not re.search(r'EC2 (mirror|via)|mirror deployed|and AWS EC2 via', text[name]), f'{name}: the EC2 mirror is retired')
    check('AWS EC2' in text[name], f'{name}: AWS EC2 should stay listed as a skill')
for name in ('index.html', 'projects/moodle-lms.html'):
    check('Moodle 4.1' in text[name], f'{name}: the public LMS-AeroBay code is Moodle 4.1')

if failures:
    print(f'FAIL ({len(failures)}):\n  - ' + '\n  - '.join(failures))
    sys.exit(1)
print(f'PASS: {len(pages)} pages, {len(published)} files, sitemap, robots.txt, structured data, security policy, links and facts are consistent for {HOST}')
