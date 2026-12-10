"""Render full open-license engineering textbook PDFs from data/library/_raw/ into
Living Engineering chapters, pages, figure crops, thumbnails, styled covers, and text files using PyMuPDF + Pillow.
"""
import io
import json
import os
import re
import sys
import textwrap
from concurrent.futures import ProcessPoolExecutor, as_completed
from datetime import datetime, timezone
from PIL import Image, ImageDraw, ImageFont
import pymupdf

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../../..'))
LIB_DIR = os.path.join(ROOT, 'data/library')
RAW_DIR = os.path.join(LIB_DIR, '_raw')
TARGET_W = 1000

BOOKS = [
    {
        'id': 'peterson-davie-networks',
        'pdf': 'peterson-davie-networks.pdf',
        'title': 'Computer Networks: A Systems Approach',
        'spineTitle': 'Computer Networks',
        'authors': ['Larry L. Peterson', 'Bruce S. Davie'],
        'publisher': 'Systems Approach LLC',
        'collection': 'cse',
        'department': 'cse',
        'departments': ['cse', 'it'],
        'subject': 'computer-networks',
        'subjectLabel': 'Computer Networks',
        'licence': 'CC BY 4.0',
        'licenceUrl': 'https://creativecommons.org/licenses/by/4.0/',
        'sourceUrl': 'https://book.systemsapproach.org/',
        'credit': 'Computer Networks: A Systems Approach by Peterson & Davie, CC BY 4.0',
        'allChapters': True,
        'pagesPerChapter': 999,
        'accent': ('#1d4ed8', '#172554', '#dbeafe'),
    },
    {
        'id': 'hailperin-operating-systems',
        'pdf': 'hailperin-operating-systems.pdf',
        'title': 'Operating Systems and Middleware',
        'spineTitle': 'Operating Systems',
        'authors': ['Max Hailperin'],
        'publisher': 'Gustavus Adolphus College',
        'collection': 'cse',
        'department': 'cse',
        'departments': ['cse', 'it'],
        'subject': 'operating-systems',
        'subjectLabel': 'Operating Systems',
        'licence': 'CC BY-SA 3.0',
        'licenceUrl': 'https://creativecommons.org/licenses/by-sa/3.0/',
        'sourceUrl': 'https://gustavus.edu/mcs/max/os-book/',
        'credit': 'Operating Systems and Middleware by Max Hailperin, CC BY-SA 3.0',
        'allChapters': True,
        'pagesPerChapter': 999,
        'accent': ('#0f766e', '#134e4a', '#ccfbf1'),
    },
    {
        'id': 'morin-open-data-structures',
        'pdf': 'morin-open-data-structures.pdf',
        'title': 'Open Data Structures',
        'spineTitle': 'Data Structures',
        'authors': ['Pat Morin'],
        'publisher': 'Athabasca University Press',
        'collection': 'cse',
        'department': 'cse',
        'departments': ['cse', 'it'],
        'subject': 'data-structures',
        'subjectLabel': 'Data Structures & Algorithms',
        'licence': 'CC BY 3.0',
        'licenceUrl': 'https://creativecommons.org/licenses/by/3.0/',
        'sourceUrl': 'https://opendatastructures.org/',
        'credit': 'Open Data Structures by Pat Morin, AU Press, CC BY 3.0',
        'allChapters': True,
        'pagesPerChapter': 999,
        'accent': ('#0369a1', '#0c4a6e', '#e0f2fe'),
    },
    {
        'id': 'johnson-ee-fundamentals',
        'pdf': 'johnson-ee-fundamentals.pdf',
        'title': 'Fundamentals of Electrical Engineering I',
        'spineTitle': 'EE & Signals I',
        'authors': ['Don H. Johnson'],
        'publisher': 'Rice University (OpenStax CNX)',
        'collection': 'ee',
        'department': 'ee',
        'departments': ['ee', 'ece'],
        'subject': 'circuits',
        'subjectLabel': 'Circuits, Signals & Systems',
        'licence': 'CC BY 3.0',
        'licenceUrl': 'https://creativecommons.org/licenses/by/3.0/',
        'sourceUrl': 'https://open.umn.edu/opentextbooks/textbooks/404',
        'credit': 'Fundamentals of Electrical Engineering I by Don H. Johnson, CC BY 3.0',
        'allChapters': True,
        'pagesPerChapter': 999,
        'customToc': 'johnson',
        'accent': ('#ea580c', '#7c2d12', '#ffedd5'),
    },
    {
        'id': 'openstax-intro-cs',
        'pdf': 'openstax-intro-cs.pdf',
        'title': 'Introduction to Computer Science',
        'spineTitle': 'Intro to CS & Architecture',
        'authors': ['OpenStax Contributors'],
        'publisher': 'OpenStax',
        'collection': 'cse',
        'department': 'cse',
        'departments': ['cse', 'it'],
        'subject': 'computer-architecture',
        'subjectLabel': 'Computer Architecture & DBMS',
        'licence': 'CC BY 4.0',
        'licenceUrl': 'https://creativecommons.org/licenses/by/4.0/',
        'sourceUrl': 'https://openstax.org/details/books/introduction-computer-science',
        'credit': 'Introduction to Computer Science by OpenStax, CC BY 4.0',
        'allChapters': True,
        'pagesPerChapter': 999,
        'accent': ('#0041CA', '#1e3a8a', '#dbeafe'),
    },
    {
        'id': 'openstax-data-science',
        'pdf': 'openstax-data-science.pdf',
        'title': 'Principles of Data Science & AI',
        'spineTitle': 'Data Science & AI',
        'authors': ['OpenStax Contributors'],
        'publisher': 'OpenStax',
        'collection': 'cse',
        'department': 'cse',
        'departments': ['cse', 'it'],
        'subject': 'artificial-intelligence',
        'subjectLabel': 'Artificial Intelligence & ML',
        'licence': 'CC BY 4.0',
        'licenceUrl': 'https://creativecommons.org/licenses/by/4.0/',
        'sourceUrl': 'https://openstax.org/details/books/principles-data-science',
        'credit': 'Principles of Data Science by OpenStax, CC BY 4.0',
        'allChapters': True,
        'pagesPerChapter': 999,
        'accent': ('#034F46', '#022c22', '#F0D7FF'),
    },
    {
        'id': 'openstax-python',
        'pdf': 'openstax-python.pdf',
        'title': 'Programming & Software Systems in Python',
        'spineTitle': 'Python & Software IT',
        'authors': ['OpenStax Contributors'],
        'publisher': 'OpenStax',
        'collection': 'it',
        'department': 'it',
        'departments': ['it', 'cse'],
        'subject': 'software-engineering',
        'subjectLabel': 'Software Engineering',
        'licence': 'CC BY 4.0',
        'licenceUrl': 'https://creativecommons.org/licenses/by/4.0/',
        'sourceUrl': 'https://openstax.org/details/books/introduction-python-programming',
        'credit': 'Introduction to Python Programming by OpenStax, CC BY 4.0',
        'allChapters': True,
        'pagesPerChapter': 999,
        'accent': ('#0041CA', '#075985', '#e0f2fe'),
    },
    {
        'id': 'openstax-mechanics-thermo',
        'pdf': 'openstax-physics-1.pdf',
        'title': 'Engineering Mechanics, Statics & Fluid Mechanics',
        'spineTitle': 'Mechanics, Statics & Fluids',
        'authors': ['Samuel J. Ling', 'Jeff Sanny', 'William Moebs'],
        'publisher': 'OpenStax',
        'collection': 'me',
        'department': 'me',
        'departments': ['me', 'ce'],
        'subject': 'mechanics',
        'subjectLabel': 'Engineering Mechanics & Statics',
        'licence': 'CC BY 4.0',
        'licenceUrl': 'https://creativecommons.org/licenses/by/4.0/',
        'sourceUrl': 'https://openstax.org/details/books/university-physics-volume-1',
        'credit': 'University Physics Vol. 1 by OpenStax, CC BY 4.0',
        'allChapters': True,
        'pagesPerChapter': 999,
        'accent': ('#b45309', '#78350f', '#fef3c7'),
    },
    {
        'id': 'openstax-thermodynamics',
        'pdf': 'openstax-physics-2.pdf',
        'title': 'Engineering Thermodynamics, Circuits & Electromagnetism',
        'spineTitle': 'Thermo, Circuits & EM',
        'authors': ['Samuel J. Ling', 'Jeff Sanny', 'William Moebs'],
        'publisher': 'OpenStax',
        'collection': 'me',
        'department': 'me',
        'departments': ['me', 'ee', 'ece', 'che'],
        'subject': 'thermodynamics',
        'subjectLabel': 'Thermodynamics & Electromagnetism',
        'licence': 'CC BY 4.0',
        'licenceUrl': 'https://creativecommons.org/licenses/by/4.0/',
        'sourceUrl': 'https://openstax.org/details/books/university-physics-volume-2',
        'credit': 'University Physics Vol. 2 by OpenStax, CC BY 4.0',
        'allChapters': True,
        'pagesPerChapter': 999,
        'accent': ('#034F46', '#022c22', '#d1fae5'),
    },
    {
        'id': 'openstax-chemical-engineering',
        'pdf': 'openstax-chemistry-2e.pdf',
        'title': 'Chemical Systems, Kinetics & Electrochemistry',
        'spineTitle': 'Chemical Systems',
        'authors': ['Paul Flowers', 'Klaus Theopold', 'Richard Langley'],
        'publisher': 'OpenStax',
        'collection': 'che',
        'department': 'che',
        'departments': ['che'],
        'subject': 'reaction-engineering',
        'subjectLabel': 'Kinetics & Chemical Thermodynamics',
        'licence': 'CC BY 4.0',
        'licenceUrl': 'https://creativecommons.org/licenses/by/4.0/',
        'sourceUrl': 'https://openstax.org/details/books/chemistry-2e',
        'credit': 'Chemistry 2e by OpenStax, CC BY 4.0',
        'allChapters': True,
        'pagesPerChapter': 999,
        'accent': ('#059669', '#064e3b', '#d1fae5'),
    },
    {
        'id': 'openstax-vector-calculus',
        'pdf': 'openstax-calculus-3.pdf',
        'title': 'Engineering Vector Calculus & Field Theorems',
        'spineTitle': 'Vector Calculus',
        'authors': ['Gilbert Strang', 'Edwin Herman'],
        'publisher': 'OpenStax',
        'collection': 'ece',
        'department': 'ece',
        'departments': ['ece', 'ee', 'me', 'ce'],
        'subject': 'maths',
        'subjectLabel': 'Engineering Mathematics',
        'licence': 'CC BY 4.0',
        'licenceUrl': 'https://creativecommons.org/licenses/by/4.0/',
        'sourceUrl': 'https://openstax.org/details/books/calculus-volume-3',
        'credit': 'Calculus Vol. 3 by OpenStax (Strang & Herman), CC BY 4.0',
        'allChapters': True,
        'pagesPerChapter': 999,
        'accent': ('#0041CA', '#1e1b4b', '#F0D7FF'),
    },
    {
        'id': 'openstax-statistics-2e',
        'pdf': 'openstax-stats-2e.pdf',
        'title': 'Engineering Probability & Statistics',
        'spineTitle': 'Probability & Statistics',
        'authors': ['Barbara Illowsky', 'Susan Dean'],
        'publisher': 'OpenStax',
        'collection': 'ce',
        'department': 'ce',
        'departments': ['ce', 'cse', 'me', 'che'],
        'subject': 'maths',
        'subjectLabel': 'Engineering Statistics',
        'licence': 'CC BY 4.0',
        'licenceUrl': 'https://creativecommons.org/licenses/by/4.0/',
        'sourceUrl': 'https://openstax.org/details/books/introductory-statistics-2e',
        'credit': 'Introductory Statistics 2e by OpenStax, CC BY 4.0',
        'allChapters': True,
        'pagesPerChapter': 999,
        'accent': ('#4f46e5', '#312e81', '#e0e7ff'),
    },
]

SKIP_TITLES = re.compile(r'^(preface|contents|table of contents|index|answer key|appendix|glossary|bibliography|references|copyright|colophon|acknowledg|why this book)', re.I)
FIG_CAPTION_RE = re.compile(r'^(Fig(?:ure)?\.?\s*\d+(?:\.\d+)*[:.]?\s*.*)$', re.M | re.I)

def write_bytes(rel, data):
    path = os.path.join(LIB_DIR, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(data)

def write_text(rel, text):
    path = os.path.join(LIB_DIR, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)

def hex_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))

def load_font(size, bold=False, serif=False):
    candidates = (
        ['C:/Windows/Fonts/georgiab.ttf', 'C:/Windows/Fonts/timesbd.ttf', 'C:/Windows/Fonts/arialbd.ttf'] if (bold and serif)
        else ['C:/Windows/Fonts/georgia.ttf', 'C:/Windows/Fonts/times.ttf', 'C:/Windows/Fonts/arial.ttf'] if serif
        else ['C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/segoeuib.ttf'] if bold
        else ['C:/Windows/Fonts/arial.ttf', 'C:/Windows/Fonts/segoeui.ttf']
    )
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()

def is_sparse_white_cover(img):
    small = img.resize((80, 112)).convert('RGB')
    pixels = list(small.getdata())
    white = sum(1 for r, g, b in pixels if r > 235 and g > 235 and b > 235)
    return (white / len(pixels)) > 0.88

def build_styled_cover(spec):
    w, h = 800, 1140
    c_main = hex_rgb(spec['accent'][0])
    c_dark = hex_rgb(spec['accent'][1])
    c_light = hex_rgb(spec['accent'][2])

    img = Image.new('RGB', (w, h), c_dark)
    draw = ImageDraw.Draw(img)
    # Two-tone bold modern engineering textbook band
    draw.rectangle([0, 0, w, 720], fill=c_main)
    draw.rectangle([0, 0, 28, h], fill=c_dark)
    draw.rectangle([60, 56, w - 56, h - 56], outline=c_light, width=3)

    f_badge = load_font(24, bold=True)
    f_title = load_font(56, bold=True, serif=True)
    f_author = load_font(28, bold=False)
    f_foot = load_font(22, bold=True)

    dept = (spec.get('department') or 'ENG').upper()
    badge_text = f'{dept}  ·  {spec["subjectLabel"].upper()}'
    draw.rounded_rectangle([92, 98, 92 + min(610, len(badge_text) * 16 + 44), 152], radius=22, fill=c_dark)
    draw.text((114, 112), badge_text[:36], fill=(255, 255, 255), font=f_badge)

    y = 220
    for line in textwrap.wrap(spec['title'], width=18)[:5]:
        draw.text((92, y), line, fill=(255, 255, 255), font=f_title)
        y += 74

    draw.line([(92, y + 20), (340, y + 20)], fill=c_light, width=5)
    draw.text((92, y + 48), ', '.join(spec['authors']), fill=c_light, font=f_author)

    draw.rounded_rectangle([92, 855, w - 92, 1020], radius=16, fill=(15, 23, 42))
    draw.text((124, 888), f'{spec["publisher"]} · Undergraduate Textbook', fill=(255, 255, 255), font=f_foot)
    draw.text((124, 938), f'Full Edition · Open License ({spec["licence"]})', fill=c_light, font=load_font(22))

    jpg_buf = io.BytesIO()
    img.save(jpg_buf, format='JPEG', quality=90, optimize=True)
    th = img.resize((320, int(round(h * 320 / w))), Image.Resampling.LANCZOS)
    webp_buf = io.BytesIO()
    th.save(webp_buf, format='WEBP', quality=84)
    return jpg_buf.getvalue(), webp_buf.getvalue()

def render_page_jpg_and_thumb(page, zoom_w=TARGET_W):
    rect = page.rect
    scale = zoom_w / rect.width
    mat = pymupdf.Matrix(scale, scale)
    pix = page.get_pixmap(matrix=mat, alpha=False)
    img = Image.frombytes('RGB', [pix.width, pix.height], pix.samples)
    jpg_buf = io.BytesIO()
    img.save(jpg_buf, format='JPEG', quality=86, optimize=True)
    th_h = max(1, int(round(pix.height * (320 / pix.width))))
    th = img.resize((320, th_h), Image.Resampling.LANCZOS)
    webp_buf = io.BytesIO()
    th.save(webp_buf, format='WEBP', quality=80)
    return img, jpg_buf.getvalue(), webp_buf.getvalue(), pix.width, pix.height

def merge_rects(rects, pad=10.0):
    boxes = [list(r) for r in rects]
    merged = True
    while merged:
        merged = False
        out = []
        for b in boxes:
            hit = False
            for o in out:
                if not (b[2] + pad < o[0] or o[2] + pad < b[0] or b[3] + pad < o[1] or o[3] + pad < b[1]):
                    o[0] = min(o[0], b[0]); o[1] = min(o[1], b[1]); o[2] = max(o[2], b[2]); o[3] = max(o[3], b[3])
                    hit = True; merged = True; break
            if not hit:
                out.append(b)
        boxes = out
    return [pymupdf.Rect(*b) for b in boxes]

def detect_figures(page):
    pw, ph = page.rect.width, page.rect.height
    raw = []
    for info in page.get_image_info(xrefs=True):
        bbox = info.get('bbox')
        if not bbox: continue
        r = pymupdf.Rect(bbox) & page.rect
        if r.width >= 0.16 * pw and r.height >= 0.09 * ph and (r.width * r.height) <= 0.72 * pw * ph:
            if r.y0 > 0.04 * ph and r.y1 < 0.95 * ph:
                raw.append(r)
    try:
        for r in page.cluster_drawings(x_tolerance=10, y_tolerance=10):
            r = pymupdf.Rect(r) & page.rect
            if r.width >= 0.22 * pw and r.height >= 0.10 * ph and (r.width * r.height) <= 0.65 * pw * ph:
                if r.y0 > 0.05 * ph and r.y1 < 0.94 * ph:
                    raw.append(r)
    except Exception:
        pass
    merged = merge_rects(raw, pad=12.0)
    good = [r for r in merged if r.width >= 0.18 * pw and r.height >= 0.10 * ph]
    good.sort(key=lambda r: r.width * r.height, reverse=True)
    return good[:2]

def johnson_chapters(doc):
    # Chapters printed in Johnson's Signals/EE Table of Contents (skipping Solutions & Appendix)
    wanted = [
        (1, 'Introduction to Signals & Systems'),
        (2, 'Signals, Complex Numbers & Phasors'),
        (3, 'Analog Signal Processing & Circuits'),
        (4, 'Frequency Domain & Fourier Analysis'),
        (5, 'Digital Signal Processing & Sampling'),
        (6, 'Information Communication Systems'),
    ]
    total = len(doc)
    hits = []
    for ch_n, label in wanted:
        pat = re.compile(rf'^Chapter\s+{ch_n}\b', re.M)
        for pno in range(6, total):
            if pat.search(doc[pno].get_text('text')):
                hits.append((label, pno))
                break
    out = []
    for i, (title, start) in enumerate(hits):
        end = (hits[i + 1][1] - 1) if i + 1 < len(hits) else (total - 12)
        if end >= start:
            out.append((title, start, end))
    return out or [('Fundamentals of Electrical Engineering', 6, min(total - 1, 60))]

def pick_chapters(doc, spec):
    if spec.get('customToc') == 'johnson':
        return johnson_chapters(doc)
    toc = doc.get_toc(simple=True)
    top = [(t, max(1, int(p)) - 1) for lvl, t, p in toc if lvl == 1 and not SKIP_TITLES.search(t.strip())]
    if len(top) < 3:
        top = [(t, max(1, int(p)) - 1) for lvl, t, p in toc if lvl in (1, 2) and not SKIP_TITLES.search(t.strip())]
    total_pages = len(doc)
    spans = []
    max_per_ch = spec.get('pagesPerChapter', 999)
    for i, (title, start) in enumerate(top):
        end = (top[i + 1][1] - 1) if i + 1 < len(top) else (total_pages - 1)
        # Skip trailing Index / Bibliography start if level 1 omitted them
        if end < start: end = start
        clean_title = re.sub(r'^(?:Chapter\s+\d+[:.\s]*|\d+(?:\.\d+)?\s+)', '', title.strip(), flags=re.I).strip() or title.strip()
        spans.append((clean_title, start, min(end, start + max_per_ch - 1)))

    if spec.get('allChapters') and spans:
        return spans[:22]

    match_terms = spec.get('chapterMatch', [])
    max_chapters = spec.get('maxChapters', 6)
    picked = []
    used_starts = set()
    for term in match_terms:
        tl = term.lower()
        for sp in spans:
            if tl in sp[0].lower() and sp[1] not in used_starts:
                picked.append(sp)
                used_starts.add(sp[1])
                break
        if len(picked) >= max_chapters:
            break
    if len(picked) < min(max_chapters, len(spans)):
        for sp in spans:
            if sp[1] not in used_starts and (sp[2] - sp[1] + 1) >= 4:
                picked.append(sp)
                used_starts.add(sp[1])
            if len(picked) >= max_chapters:
                break
    picked.sort(key=lambda s: s[1])
    return picked

def process_book(spec):
    book_id = spec['id']
    book_json_path = os.path.join(LIB_DIR, f'books/{book_id}/book.json')
    if '--resume' in sys.argv and os.path.exists(book_json_path):
        with open(book_json_path, 'r', encoding='utf-8') as f:
            existing = json.load(f)
        print(f'[resume] {book_id:32s} {len(existing["chapters"]):2d} chapters, {existing["pageCount"]:4d} pages', flush=True)
        return spec['collection'], existing

    pdf_path = os.path.join(RAW_DIR, spec['pdf'])
    if not os.path.exists(pdf_path):
        print(f'[skip] missing {pdf_path}', flush=True)
        return None
    doc = pymupdf.open(pdf_path)
    chapters_picked = pick_chapters(doc, spec)

    cov_img, cov_jpg, cov_webp, _, _ = render_page_jpg_and_thumb(doc[0], zoom_w=800)
    if is_sparse_white_cover(cov_img):
        cov_jpg, cov_webp = build_styled_cover(spec)
        cov_kind = 'styled'
    else:
        cov_kind = 'pdf'
    write_bytes(f'books/{book_id}/cover.jpg', cov_jpg)
    write_bytes(f'books/{book_id}/cover.t.webp', cov_webp)
    acc, acc_d, acc_l = spec['accent']

    chapter_refs = []
    total_book_pages = 0

    for ch_idx, (ch_title, p_start, p_end) in enumerate(chapters_picked, start=1):
        pages_json = []
        topics = []
        for p_offset, pdf_pno in enumerate(range(p_start, p_end + 1), start=1):
            page = doc[pdf_pno]
            pw, ph = page.rect.width, page.rect.height
            page_img, page_jpg, page_webp, iw, ih = render_page_jpg_and_thumb(page, TARGET_W)
            pid = f'{book_id}-{ch_idx:02d}-{p_offset:03d}'
            rel_base = f'books/{book_id}/ch{ch_idx:02d}/p{p_offset:03d}'
            write_bytes(f'{rel_base}.jpg', page_jpg)
            write_bytes(f'{rel_base}.t.webp', page_webp)

            raw_txt = (page.get_text('text') or '').strip()
            clean_txt = re.sub(r'\n{3,}', '\n\n', raw_txt)
            write_text(f'{rel_base}.txt', clean_txt or f'{ch_title}, page {p_offset}')

            lbl = (page.get_label() or '').strip()
            printed = lbl if (lbl.isdigit() and 1 <= int(lbl) <= 2000) else str(pdf_pno + 1)

            lines = [ln.strip() for ln in clean_txt.splitlines() if len(ln.strip()) > 6]
            heading = next((ln[:90] for ln in lines if 8 <= len(ln) <= 72 and not ln.lower().startswith(('chapter', 'figure', 'table', 'page'))), f'{ch_title} — p. {printed}')
            if len(topics) < 6 and len(heading) <= 60:
                topics.append(heading)

            captions = [m.group(1).strip() for m in FIG_CAPTION_RE.finditer(clean_txt)]
            figs = []
            for fi, rect in enumerate(detect_figures(page), start=1):
                nx = max(0.0, min(0.99, rect.x0 / pw))
                ny = max(0.0, min(0.99, rect.y0 / ph))
                nw = max(0.01, min(1.0 - nx, rect.width / pw))
                nh = max(0.01, min(1.0 - ny, rect.height / ph))
                fx, fy = int(round(nx * iw)), int(round(ny * ih))
                fw, fh = max(40, int(round(nw * iw))), max(40, int(round(nh * ih)))
                if fx + fw > iw: fw = iw - fx
                if fy + fh > ih: fh = ih - fy
                crop = page_img.crop((fx, fy, fx + fw, fy + fh))
                c_jpg = io.BytesIO(); crop.save(c_jpg, format='JPEG', quality=86)
                c_webp = io.BytesIO(); crop.resize((min(320, fw), max(1, int(round(fh * min(320, fw) / fw)))), Image.Resampling.LANCZOS).save(c_webp, format='WEBP', quality=80)
                write_bytes(f'{rel_base}-f{fi}.jpg', c_jpg.getvalue())
                write_bytes(f'{rel_base}-f{fi}.t.webp', c_webp.getvalue())
                cap = captions[fi - 1] if fi - 1 < len(captions) else f'Diagram from {ch_title} (p. {printed})'
                lbl_m = re.match(r'^(Fig(?:ure)?\.?\s*\d+(?:\.\d+)*)', cap, re.I)
                fig_lbl = lbl_m.group(1) if lbl_m else f'Fig. {ch_idx}.{p_offset}'
                figs.append({
                    'id': f'{pid}-f{fi}', 'pageId': pid, 'bookId': book_id, 'chapter': ch_idx,
                    'label': fig_lbl, 'caption': cap[:240],
                    'kind': 'circuit' if spec['subject'] in ('circuits', 'electromagnetics') else 'diagram',
                    'shows': cap[:200], 'concepts': [spec['subjectLabel'], ch_title],
                    'box': {'x': round(nx, 4), 'y': round(ny, 4), 'w': round(nw, 4), 'h': round(nh, 4)},
                    'imageUrl': f'/api/lib/files/{rel_base}-f{fi}.jpg',
                    'thumbUrl': f'/api/lib/files/{rel_base}-f{fi}.t.webp',
                    'w': fw, 'h': fh, 'simScore': 3 if captions else 2,
                    'simIdea': f'Animate and explore {fig_lbl} interactively on the textbook page.',
                })

            pages_json.append({
                'id': pid, 'bookId': book_id, 'chapter': ch_idx, 'n': p_offset, 'printed': printed, 'kind': 'content',
                'title': heading, 'summary': clean_txt[:220].replace('\n', ' '),
                'concepts': [spec['subjectLabel'], ch_title],
                'imageUrl': f'/api/lib/files/{rel_base}.jpg', 'thumbUrl': f'/api/lib/files/{rel_base}.t.webp',
                'w': iw, 'h': ih, 'figures': figs,
            })

        ch_obj = {
            'bookId': book_id, 'n': ch_idx, 'title': ch_title,
            'summary': f'{spec["title"]} — Chapter {ch_idx}: {ch_title}.',
            'topics': topics[:6], 'pageCount': len(pages_json), 'pages': pages_json, 'pdfUrl': spec['sourceUrl'],
        }
        write_text(f'books/{book_id}/ch{ch_idx:02d}.json', json.dumps(ch_obj, indent=2))
        chapter_refs.append({
            'n': ch_idx, 'title': ch_title, 'pageCount': len(pages_json),
            'summary': ch_obj['summary'], 'topics': ch_obj['topics'],
        })
        total_book_pages += len(pages_json)

    book_obj = {
        'id': book_id, 'source': 'open', 'title': spec['title'], 'spineTitle': spec['spineTitle'],
        'authors': spec['authors'], 'publisher': spec['publisher'], 'classLevel': 0,
        'subject': spec['subject'], 'subjectLabel': spec['subjectLabel'], 'language': 'en',
        'chapters': chapter_refs, 'pageCount': total_book_pages, 'ready': True,
        'coverUrl': f'/api/lib/files/books/{book_id}/cover.jpg',
        'coverThumbUrl': f'/api/lib/files/books/{book_id}/cover.t.webp',
        'coverColors': {'main': acc, 'dark': acc_d, 'light': acc_l},
        'sourceUrl': spec['sourceUrl'], 'credit': spec['credit'], 'collection': spec['collection'],
        'licence': spec['licence'], 'licenceUrl': spec['licenceUrl'], 'level': 'Undergraduate',
        **({'department': spec['department']} if 'department' in spec else {}),
        **({'departments': spec['departments']} if 'departments' in spec else {}),
    }
    write_text(f'books/{book_id}/book.json', json.dumps(book_obj, indent=2))
    print(f'[ok] {book_id:32s} cover={cov_kind:6s} {len(chapter_refs):2d} chapters, {total_book_pages:4d} real PDF pages', flush=True)
    doc.close()
    return spec['collection'], book_obj

def main():
    books_root = os.path.join(LIB_DIR, 'books')
    if '--resume' not in sys.argv and os.path.isdir(books_root):
        import shutil
        shutil.rmtree(books_root)

    all_books = []
    by_col = {}
    now = datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')

    with ProcessPoolExecutor(max_workers=4) as pool:
        futs = [pool.submit(process_book, spec) for spec in BOOKS]
        for fut in as_completed(futs):
            res = fut.result()
            if res:
                col, book_obj = res
                all_books.append(book_obj)
                by_col.setdefault(col, []).append(book_obj)

    for col_id in ['cse', 'it', 'me', 'ee', 'ece', 'ce', 'che', 'open-textbooks']:
        write_text(f'catalogs/{col_id}.json', json.dumps({'version': 'eng-pdf-2', 'updatedAt': now, 'books': by_col.get(col_id, [])}, indent=2))
    write_text('catalog.json', json.dumps({'version': 'eng-pdf-2', 'updatedAt': now, 'books': []}, indent=2))
    print(f'[done] wrote {len(all_books)} full real textbooks into {LIB_DIR}', flush=True)

if __name__ == '__main__':
    main()
