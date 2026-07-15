from pathlib import Path

import pytest
from PIL import Image

import enhance
import pipeline


def write_png(path, w=2000, h=2000):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new('RGB', (w, h), 'red').save(path, 'PNG')
    return path


def make_state(total):
    return {'status': 'running', 'done': 0, 'total': total, 'results': [], 'folder': ''}


def item(index, video=False):
    return {
        'index': index,
        'type': 'live' if video else 'image',
        'imageUrl': f'http://img/{index}',
        'videoUrl': f'http://video/{index}' if video else None,
    }


@pytest.fixture
def fakes(monkeypatch):
    def fake_download(url, dest, retries=1):
        dest = Path(dest)
        if url.startswith('http://img/'):
            write_png(dest)
        else:
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(b'fake video')
        return dest

    def fake_to_png(src):
        src = Path(src)
        dest = src.with_suffix('.png')
        if dest != src:
            src.rename(dest)
        return dest

    monkeypatch.setattr(pipeline.downloader, 'download_file', fake_download)
    monkeypatch.setattr(pipeline.downloader, 'to_png', fake_to_png)


def test_static_hd_image(tmp_path, fakes):
    state = make_state(1)
    pipeline.process_task({'noteId': 'n1', 'title': '壁纸', 'items': [item(1)]}, state, base_dir=tmp_path)
    assert state['status'] == 'done'
    assert state['done'] == 1
    assert state['folder'].endswith('壁纸')
    assert state['results'][0]['ok'] is True
    assert state['results'][0]['files'] == ['01.png']
    assert (Path(state['folder']) / '01.png').exists()


def test_low_res_image_enhanced(tmp_path, fakes, monkeypatch):
    def fake_download_small(url, dest, retries=1):
        return write_png(dest, 800, 600)

    monkeypatch.setattr(pipeline.downloader, 'download_file', fake_download_small)

    def fake_enhance(src, scale, bin_dir=None):
        src = Path(src)
        out = src.with_name(f'{src.stem}_修复.png')
        write_png(out)
        return out

    monkeypatch.setattr(pipeline.enhance, 'enhance_image', fake_enhance)
    state = make_state(1)
    pipeline.process_task({'noteId': 'n1', 'title': 't', 'items': [item(1)]}, state, base_dir=tmp_path)
    assert state['results'][0]['files'] == ['01_修复.png', '01_原始.png']


def test_enhance_unavailable_keeps_original(tmp_path, fakes, monkeypatch):
    def fake_download_small(url, dest, retries=1):
        return write_png(dest, 800, 600)

    monkeypatch.setattr(pipeline.downloader, 'download_file', fake_download_small)

    def broken_enhance(src, scale, bin_dir=None):
        raise enhance.EnhanceUnavailable('no engine')

    monkeypatch.setattr(pipeline.enhance, 'enhance_image', broken_enhance)
    state = make_state(1)
    pipeline.process_task({'noteId': 'n1', 'title': 't', 'items': [item(1)]}, state, base_dir=tmp_path)
    assert state['results'][0]['ok'] is True
    assert state['results'][0]['files'] == ['01.png']
    assert 'AI 修复未执行' in state['results'][0]['error']


def test_live_photo_item(tmp_path, fakes, monkeypatch):
    def fake_pair(cover, video, stem):
        stem = Path(stem)
        jpg, mov = stem.with_suffix('.jpg'), stem.with_suffix('.mov')
        jpg.write_bytes(b'j')
        mov.write_bytes(b'm')
        return jpg, mov

    monkeypatch.setattr(pipeline.livephoto, 'make_live_pair', fake_pair)
    state = make_state(1)
    pipeline.process_task({'noteId': 'n1', 'title': 't', 'items': [item(1, video=True)]}, state, base_dir=tmp_path)
    assert state['results'][0]['files'] == ['01.png', '01_动图.mp4', '01_LivePhoto.jpg', '01_LivePhoto.mov']


def test_live_photo_failure_keeps_video(tmp_path, fakes, monkeypatch):
    def broken_pair(cover, video, stem):
        raise RuntimeError('boom')

    monkeypatch.setattr(pipeline.livephoto, 'make_live_pair', broken_pair)
    state = make_state(1)
    pipeline.process_task({'noteId': 'n1', 'title': 't', 'items': [item(1, video=True)]}, state, base_dir=tmp_path)
    assert state['results'][0]['ok'] is True
    assert '01_动图.mp4' in state['results'][0]['files']
    assert 'Live Photo 转换失败' in state['results'][0]['error']


def test_one_failure_does_not_stop_others(tmp_path, fakes, monkeypatch):
    import downloader as dl

    def flaky_download(url, dest, retries=1):
        if url == 'http://img/2':
            raise dl.DownloadError('gone')
        return write_png(dest)

    monkeypatch.setattr(pipeline.downloader, 'download_file', flaky_download)
    state = make_state(3)
    pipeline.process_task(
        {'noteId': 'n1', 'title': 't', 'items': [item(1), item(2), item(3)]}, state, base_dir=tmp_path
    )
    assert state['status'] == 'done'
    assert [r['ok'] for r in state['results']] == [True, False, True]
