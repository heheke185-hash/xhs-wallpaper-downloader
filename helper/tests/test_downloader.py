import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

import pytest
from PIL import Image

import downloader


@pytest.fixture
def file_server(tmp_path):
    handler = partial(SimpleHTTPRequestHandler, directory=str(tmp_path))
    srv = ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield tmp_path, f'http://127.0.0.1:{srv.server_address[1]}'
    srv.shutdown()


def test_download_file(file_server, tmp_path):
    src_dir, base = file_server
    (src_dir / 'a.bin').write_bytes(b'hello')
    dest = downloader.download_file(f'{base}/a.bin', tmp_path / 'out' / 'a.bin')
    assert dest.read_bytes() == b'hello'


def test_download_file_raises_after_retry(file_server, tmp_path):
    _, base = file_server
    with pytest.raises(downloader.DownloadError):
        downloader.download_file(f'{base}/missing.bin', tmp_path / 'b.bin')


def test_to_png_converts_webp(tmp_path):
    src = tmp_path / 'img.tmp'
    Image.new('RGB', (10, 10), 'blue').save(src, 'WEBP')
    dest = downloader.to_png(src)
    assert dest.name == 'img.png'
    assert not src.exists()
    with Image.open(dest) as im:
        assert im.format == 'PNG'


def test_to_png_keeps_png(tmp_path):
    src = tmp_path / 'img.png'
    Image.new('RGB', (10, 10)).save(src, 'PNG')
    assert downloader.to_png(src) == src
