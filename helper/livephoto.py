import shutil
from pathlib import Path

from PIL import Image


def make_live_pair(cover_png, video_mp4, dest_stem):
    from makelive import make_live_photo

    cover_png = Path(cover_png)
    video_mp4 = Path(video_mp4)
    dest_stem = Path(dest_stem)
    jpg = dest_stem.with_suffix('.jpg')
    mov = dest_stem.with_suffix('.mov')
    with Image.open(cover_png) as im:
        im.convert('RGB').save(jpg, 'JPEG', quality=95)
    shutil.copyfile(video_mp4, mov)
    make_live_photo(str(jpg), str(mov))
    return jpg, mov
