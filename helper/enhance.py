import subprocess
from pathlib import Path

from PIL import Image

THRESHOLD = 1440
BIN_DIR = Path(__file__).parent / 'bin'


class EnhanceUnavailable(Exception):
    pass


def choose_scale(width, height):
    short = min(width, height)
    if short >= THRESHOLD:
        return 0
    return 2 if short >= 720 else 4


def enhance_image(src, scale, bin_dir=BIN_DIR):
    src = Path(src)
    bin_dir = Path(bin_dir)
    exe = bin_dir / 'realesrgan-ncnn-vulkan'
    if not exe.exists():
        raise EnhanceUnavailable('未安装修复引擎，请运行 install.sh')
    out = src.with_name(f'{src.stem}_修复.png')
    cmd = [
        str(exe),
        '-i', str(src),
        '-o', str(out),
        '-n', 'realesrgan-x4plus',
        '-s', '4',
        '-m', str(bin_dir / 'models'),
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, timeout=600)
    except (subprocess.TimeoutExpired, OSError) as e:
        raise EnhanceUnavailable('修复超时或引擎无法执行') from e
    if proc.returncode != 0 or not out.exists():
        raise EnhanceUnavailable(proc.stderr.decode(errors='ignore')[-200:] or '引擎执行失败')
    if scale == 2:
        with Image.open(out) as im:
            resized = im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
            resized.save(out, 'PNG')
    return out
