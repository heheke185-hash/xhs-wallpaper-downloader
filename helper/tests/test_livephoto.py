import sys
import types

from PIL import Image

import livephoto


def test_make_live_pair(tmp_path, monkeypatch):
    calls = []
    fake = types.SimpleNamespace(make_live_photo=lambda img, vid: calls.append((img, vid)))
    monkeypatch.setitem(sys.modules, 'makelive', fake)
    cover = tmp_path / 'cover.png'
    Image.new('RGB', (10, 10)).save(cover)
    video = tmp_path / 'v.mp4'
    video.write_bytes(b'vid')
    jpg, mov = livephoto.make_live_pair(cover, video, tmp_path / '01_LivePhoto')
    assert jpg.name == '01_LivePhoto.jpg' and jpg.exists()
    assert mov.name == '01_LivePhoto.mov' and mov.read_bytes() == b'vid'
    assert calls == [(str(jpg), str(mov))]
