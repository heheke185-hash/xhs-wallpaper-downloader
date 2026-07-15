from pathlib import Path

import requests
from PIL import Image

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 '
                  '(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    'Referer': 'https://www.xiaohongshu.com/',
}


class DownloadError(Exception):
    pass


def download_file(url, dest, retries=1):
    dest = Path(dest)
    last = None
    for _ in range(retries + 1):
        try:
            with requests.get(url, headers=HEADERS, timeout=30, stream=True) as r:
                r.raise_for_status()
                dest.parent.mkdir(parents=True, exist_ok=True)
                with open(dest, 'wb') as f:
                    for chunk in r.iter_content(65536):
                        f.write(chunk)
            return dest
        except Exception as e:
            last = e
    raise DownloadError(f'{url}: {last}')


def to_png(src):
    src = Path(src)
    if src.suffix.lower() == '.png':
        return src
    dest = src.with_suffix('.png')
    with Image.open(src) as im:
        out = im if im.mode in ('RGB', 'RGBA') else im.convert('RGB')
        out.save(dest, 'PNG')
    src.unlink()
    return dest
