import re
from pathlib import Path

ILLEGAL = re.compile(r'[\\/:*?"<>|\r\n\t]')


def safe_title(title, note_id):
    cleaned = ILLEGAL.sub(' ', title or '')
    cleaned = re.sub(r'\s+', ' ', cleaned).strip()[:50].strip()
    return cleaned or (note_id or '未命名笔记')


def target_dir(base, title, note_id):
    d = Path(base) / safe_title(title, note_id)
    candidate = d
    n = 1
    while candidate.exists():
        n += 1
        candidate = d.with_name(f'{d.name}_{n}')
    candidate.mkdir(parents=True)
    return candidate
