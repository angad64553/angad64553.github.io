"""Detect unintended changes to the content of the indexed pages.

python3 -B tests/verify_content.py            compare with the saved fingerprints
python3 -B tests/verify_content.py --update   save new ones after an intentional change
"""
from hashlib import sha256
from html.parser import HTMLParser
from pathlib import Path
import json
import sys


class Portfolio(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_script = False
        self.structured_script = False
        self.values = {key: [] for key in ('text', 'links', 'sections', 'form', 'metadata', 'structured_data')}

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag in ('script', 'style'):
            self.in_script = True
            self.structured_script = attributes.get('type') == 'application/ld+json'
        if tag == 'a':
            self.values['links'].append(attributes)
        if tag == 'section':
            self.values['sections'].append([attributes.get('id'), attributes.get('aria-labelledby')])
        if tag in ('input', 'textarea', 'form'):
            self.values['form'].append([tag, attributes])
        if tag == 'meta' and attributes.get('name') != 'theme-color':
            self.values['metadata'].append(attributes)
        if tag == 'link' and attributes.get('rel') == 'canonical':
            self.values['metadata'].append(attributes)

    def handle_endtag(self, tag):
        if tag in ('script', 'style'):
            self.in_script = self.structured_script = False

    def handle_data(self, text):
        if self.structured_script and text.strip():
            self.values['structured_data'].append(json.loads(text))
        elif not self.in_script and text.strip():
            self.values['text'].append(text.strip())


def fingerprints(path):
    page = Portfolio()
    page.feed(Path(path).read_text(encoding='utf-8'))
    return {key: sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
            for key, value in page.values.items()}


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[1]
    saved = root / 'tests/content-fingerprints.json'
    names = ['index.html', 'resume.html', *sorted(str(path.relative_to(root)) for path in (root / 'projects').glob('*.html'))]
    actual = {name: fingerprints(root / name) for name in names}
    if '--update' in sys.argv[1:]:
        saved.write_text(json.dumps(actual, indent=2) + '\n')
        print(f'Saved new fingerprints to {saved.relative_to(root)}')
        sys.exit(0)
    expected = json.loads(saved.read_text())
    changed = [f'{name}: page added or removed' for name in sorted(set(expected) ^ set(actual))]
    changed += [f'{name}: {key}' for name in names if name in expected for key in actual[name] if actual[name][key] != expected[name].get(key)]
    if changed:
        raise SystemExit('Content changed since the last saved fingerprints:\n  - ' + '\n  - '.join(changed))
    print(f'PASS: text, links, sections, form, metadata and structured data of {len(names)} pages match the saved fingerprints.')
