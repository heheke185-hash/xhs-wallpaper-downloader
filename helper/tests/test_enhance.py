import stat
import subprocess

import pytest
from PIL import Image

import enhance


def test_choose_scale():
    assert enhance.choose_scale(2000, 1500) == 0
    assert enhance.choose_scale(1440, 2000) == 0
    assert enhance.choose_scale(1439, 2000) == 2
    assert enhance.choose_scale(720, 1280) == 2
    assert enhance.choose_scale(719, 1000) == 4


FAKE = '''#!/bin/sh
while [ $# -gt 0 ]; do
  case $1 in
    -i) IN=$2; shift 2;;
    -o) OUT=$2; shift 2;;
    *) shift;;
  esac
done
cp "$IN" "$OUT"
'''


@pytest.fixture
def fake_bin(tmp_path):
    bin_dir = tmp_path / 'bin'
    (bin_dir / 'models').mkdir(parents=True)
    exe = bin_dir / 'realesrgan-ncnn-vulkan'
    exe.write_text(FAKE)
    exe.chmod(exe.stat().st_mode | stat.S_IEXEC)
    return bin_dir


def test_enhance_missing_binary(tmp_path):
    src = tmp_path / 'a.png'
    Image.new('RGB', (100, 100)).save(src)
    with pytest.raises(enhance.EnhanceUnavailable):
        enhance.enhance_image(src, 4, bin_dir=tmp_path / 'nowhere')


def test_enhance_scale4_wiring(tmp_path, fake_bin):
    src = tmp_path / 'a.png'
    Image.new('RGB', (100, 80)).save(src)
    out = enhance.enhance_image(src, 4, bin_dir=fake_bin)
    assert out.name == 'a_修复.png'
    with Image.open(out) as im:
        assert (im.width, im.height) == (100, 80)


def test_enhance_scale2_halves_output(tmp_path, fake_bin):
    src = tmp_path / 'a.png'
    Image.new('RGB', (100, 80)).save(src)
    out = enhance.enhance_image(src, 2, bin_dir=fake_bin)
    with Image.open(out) as im:
        assert (im.width, im.height) == (50, 40)


def test_enhance_timeout_raises_unavailable(tmp_path, fake_bin, monkeypatch):
    def raise_timeout(*args, **kwargs):
        raise subprocess.TimeoutExpired(cmd='fake', timeout=600)

    monkeypatch.setattr(subprocess, 'run', raise_timeout)
    src = tmp_path / 'a.png'
    Image.new('RGB', (100, 80)).save(src)
    with pytest.raises(enhance.EnhanceUnavailable):
        enhance.enhance_image(src, 4, bin_dir=fake_bin)
