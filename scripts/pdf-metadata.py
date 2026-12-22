"""Create search copies with PyMuPDF. Source PDFs stay byte-for-byte intact."""
import json
import shutil
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parents[1]
NS = {
    'x': 'adobe:ns:meta/',
    'rdf': 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
    'dc': 'http://purl.org/dc/elements/1.1/',
    'pdf': 'http://ns.adobe.com/pdf/1.3/',
    'xmp': 'http://ns.adobe.com/xap/1.0/',
}
for prefix, uri in NS.items():
    ET.register_namespace(prefix, uri)


def tag(name):
    prefix, local = name.split(':')
    return '{' + NS[prefix] + '}' + local


def xmp_packet(original, record, terms):
    if original:
        root = ET.fromstring(original)
        rdf = root.find('rdf:RDF', NS)
    else:
        root = ET.Element(tag('x:xmpmeta'))
        rdf = ET.SubElement(root, tag('rdf:RDF'))
    description = ET.SubElement(rdf, tag('rdf:Description'), {tag('rdf:about'): ''})

    def sequence(name, kind, values):
        node = ET.SubElement(description, tag(name))
        container = ET.SubElement(node, tag('rdf:' + kind))
        for value in values:
            item = ET.SubElement(container, tag('rdf:li'))
            item.text = value
            if kind == 'Alt':
                item.set('{http://www.w3.org/XML/1998/namespace}lang', 'x-default')

    if rdf.find('.//dc:title', NS) is None:
        sequence('dc:title', 'Alt', [record['title']])
    if record['authors'] and rdf.find('.//dc:creator', NS) is None:
        sequence('dc:creator', 'Seq', record['authors'])
    # Keep existing arXiv subjects, identifiers, licenses and author order.
    subjects = [el.text for el in rdf.findall('.//dc:subject//rdf:li', NS)]
    for parent in rdf.findall('rdf:Description', NS):
        for key in ('dc:subject', 'pdf:Keywords'):
            parent.attrib.pop(tag(key), None)
            for node in parent.findall(key, NS):
                parent.remove(node)
    sequence('dc:subject', 'Bag', dict.fromkeys(subjects + terms))
    ET.SubElement(description, tag('pdf:Keywords')).text = ', '.join(terms)
    return ET.tostring(root, encoding='unicode')


def prepare(record):
    source, target = (ROOT / record[k] for k in ('source', 'file'))
    with tempfile.TemporaryDirectory(dir=target.parent) as work:
        path = Path(work) / target.name
        shutil.copyfile(source, path)
        with pymupdf.open(path) as doc:
            if not doc.can_save_incrementally() or doc.get_sigflags() > 0:
                raise ValueError(f'Cannot safely annotate {source}')
            info = doc.metadata
            terms = list(record['keywords'])
            if info['keywords'] and info['keywords'] not in terms:
                terms.append(info['keywords'])
            info['keywords'] = ', '.join(terms)
            info['title'] = info['title'] or record['title']
            info['author'] = info['author'] or '; '.join(record['authors'])
            doc.set_metadata(info)
            doc.set_xml_metadata(xmp_packet(doc.get_xml_metadata(), record, terms))
            doc.save(path, incremental=True, encryption=pymupdf.PDF_ENCRYPT_KEEP, no_new_id=True)
        if not path.read_bytes().startswith(source.read_bytes()):
            raise ValueError(f'Unexpected rewrite of {source}')
        with pymupdf.open(path) as doc:
            if doc.metadata['keywords'] != info['keywords'] or doc.is_repaired:
                raise ValueError(f'Invalid metadata in {target}')
        path.replace(target)


if __name__ == '__main__':
    for item in json.load(sys.stdin):
        prepare(item)
