"""SEO, link, and fact checks for https://angad64553.github.io/.

Run from anywhere: python3 -B tests/verify_seo.py
Reads files only. Lists every failure and exits non-zero if there is one.
"""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree
import json
import re
import struct
import sys

HOST = 'https://angad64553.github.io/'
ROOT = Path(__file__).resolve().parents[1]
INDEXED = {'index.html': HOST, 'resume.html': HOST + 'resume.html'}
NOT_INDEXED = ['404.html', 'thankyou.html']
# This portfolio is independent: no published file or document may mention these hosts.
FOREIGN = ('onslate', 'zoho', 'catalyst', 'angad07.com')
# Third-party hosts that structured data may point to.
LD_EXTERNAL = {'schema.org', 'github.com', 'www.linkedin.com', 'www.instagram.com', 'www.facebook.com', 'aerobay.in'}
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
        self.title, self.h1, self.no_alt = '', 0, []
        self._in = None
        self.feed(read(name))

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if 'id' in a:
            self.ids.append(a['id'])
        if tag == 'meta' and (a.get('property') or a.get('name')):
            self.meta.setdefault(a.get('property') or a.get('name'), []).append(a.get('content', ''))
        if tag == 'link':
            self.links.append(a)
        if tag == 'h1':
            self.h1 += 1
        if tag == 'img' and 'alt' not in a:
            self.no_alt.append(a.get('src') or a.get('id'))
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


def png_size(path):
    header = path.read_bytes()[:24]
    return struct.unpack('>II', header[16:24]) if header[:8] == b'\x89PNG\r\n\x1a\n' else None


pages = {name: Page(name) for name in [*INDEXED, *NOT_INDEXED]}

# 1. Independence: nothing in the repository's site files or documents names another site.
site_files = [path for pattern in ('*.html', '*.js', '*.css', '*.xml', '*.txt', '*.svg', '*.md', '*.yml') for path in ROOT.glob(pattern)]
for path in site_files:
    text = path.read_text(encoding='utf-8').lower()
    for word in FOREIGN:
        check(word not in text, f'{path.name} mentions "{word}"')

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
    check(70 <= len(page.one('description') or '') <= 160, f'{name}: description has {len(page.one("description") or "")} characters')
    check(page.h1 == 1, f'{name}: expected one h1, found {page.h1}')
    for field in ('title', 'description'):
        expected = page.title if field == 'title' else page.one('description')
        for prefix in ('og', 'twitter'):
            check(page.one(f'{prefix}:{field}') == expected, f'{name}: {prefix}:{field} must match the page {field}')
    for key in ('og:image', 'twitter:image'):
        image = page.one(key) or ''
        check(image.startswith(HOST), f'{name}: {key} must be on {HOST}')
        check((ROOT / image.replace(HOST, '')).is_file(), f'{name}: {key} file is missing')
        check(page.one(f'{key}:alt'), f'{name}: {key}:alt is missing')
check(pages['index.html'].title != pages['resume.html'].title, 'page titles must differ')
check(pages['index.html'].one('description') != pages['resume.html'].one('description'), 'page descriptions must differ')
check(png_size(ROOT / 'og-image-generated.png') == (1200, 630), 'the sharing image must be a 1200x630 PNG')
check(pages['index.html'].meta.get('google-site-verification'), 'index.html lost its Search Console tag')

# 3. Pages that must stay out of search results.
for name in NOT_INDEXED:
    check('noindex' in (pages[name].one('robots') or ''), f'{name} must be noindex')
    check(not any(link.get('rel') == 'canonical' for link in pages[name].links), f'{name} must not declare a canonical URL')

# 4. Structured data.
nodes = {}
for name in INDEXED:
    for block in pages[name].ld:
        try:
            data = json.loads(block)
        except json.JSONDecodeError as error:
            failures.append(f'{name}: JSON-LD is invalid: {error}')
            continue
        for node in data if isinstance(data, list) else [data]:
            nodes.setdefault(node.get('@type'), []).append(node)
        for value in re.findall(r'"(https?://[^"]+)"', block):
            check(value.startswith(HOST) or urlsplit(value).hostname in LD_EXTERNAL, f'{name}: unexpected JSON-LD URL {value}')
for kind, count in {'Person': 1, 'WebSite': 1, 'ProfilePage': 1, 'SoftwareSourceCode': 4, 'BreadcrumbList': 1}.items():
    check(len(nodes.get(kind, [])) == count, f'expected {count} {kind} in JSON-LD, found {len(nodes.get(kind, []))}')
ids = [node['@id'] for group in nodes.values() for node in group if '@id' in node]
check(len(ids) == len(set(ids)), 'JSON-LD @id values must be unique')
for node in nodes.get('SoftwareSourceCode', []):
    check(node['@id'].replace(HOST + '#', '') in pages['index.html'].ids, f'{node["name"]}: JSON-LD @id has no matching section')
    check(node['codeRepository'] in pages['index.html'].refs, f'{node["name"]}: repository is not linked on the page')

# 5. Local links, anchors, and assets.
for name, page in pages.items():
    check(len(page.ids) == len(set(page.ids)), f'{name}: duplicate id')
    check(not page.no_alt, f'{name}: images without alt: {page.no_alt}')
    for ref in page.refs:
        parts = urlsplit(ref)
        if parts.scheme or parts.netloc:
            continue
        # Pages serves 404.html at any depth, so its own links must start at the root.
        check(name != '404.html' or ref.startswith('/'), f'404.html: {ref} must start with /')
        target = name if not parts.path else parts.path.lstrip('/').removeprefix('./') or 'index.html'
        check((ROOT / target).is_file(), f'{name}: missing file {ref}')
        if parts.fragment and target in pages:
            check(parts.fragment in pages[target].ids, f'{name}: missing anchor {ref}')
for source, pattern in (('site.css', r'url\("?(assets/[^")]+)'), ('scene.js', r"'(assets/[^']+)'")):
    for asset in re.findall(pattern, read(source)):
        check((ROOT / asset).is_file(), f'{source}: missing file {asset}')

# 6. Sitemap and robots.txt.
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

# 7. Working files stay unpublished, and nothing the site needs is excluded.
excluded = re.findall(r'(?m)^\s+-\s+(\S+)', read('_config.yml'))
for name in ('README.md', 'DESIGN.md', 'SEARCH-INDEXING.md', 'build.mjs', 'package.json', 'tests'):
    check(name in excluded, f'_config.yml must exclude {name}')
needed = {urlsplit(ref).path.lstrip('/').split('/')[0] for page in pages.values() for ref in page.refs if not urlsplit(ref).scheme}
check(not needed & set(excluded), f'_config.yml excludes files the site needs: {needed & set(excluded)}')

# 8. Facts checked against the linked repositories.
home, resume = read('index.html'), read('resume.html')
techpile = re.search(r'id="project-dotnet".*?</article>', home, re.S).group(0)
check('SQL Server' in techpile and 'MySQL' not in techpile, 'the Techpile LMS uses Microsoft SQL Server, not MySQL')
for name, text in (('index.html', home), ('resume.html', resume)):
    check(not re.search(r'EC2 (mirror|via)|mirror deployed|and AWS EC2 via', text), f'{name}: the EC2 mirror is retired')
    check('AWS EC2' in text, f'{name}: AWS EC2 should stay listed as a skill')
for mock in re.findall(r'<div class="mock [^>]*>', home):
    check('aria-hidden="true"' in mock and 'data-nosnippet' in mock, f'sample interface is exposed: {mock[:40]}')

if failures:
    print(f'FAIL ({len(failures)}):\n  - ' + '\n  - '.join(failures))
    sys.exit(1)
print(f'PASS: {len(pages)} pages, sitemap, robots.txt, structured data, links, and facts are consistent for {HOST}')
