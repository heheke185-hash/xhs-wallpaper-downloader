from pathlib import Path

from PIL import Image

import downloader
import enhance
import livephoto
import naming

BASE_DIR = Path.home() / 'Pictures' / '小红书壁纸'


def process_task(note, state, base_dir=None):
    base = Path(base_dir) if base_dir else BASE_DIR
    try:
        folder = naming.target_dir(base, note.get('title', ''), note.get('noteId', ''))
        state['folder'] = str(folder)
    except Exception as e:
        state['results'].append(
            {'index': 0, 'type': 'task', 'ok': False, 'files': [], 'error': f'无法创建目录: {e}'}
        )
        state['status'] = 'done'
        return
    for item in note.get('items', []):
        result = {
            'index': item.get('index', 0),
            'type': item.get('type', 'image'),
            'ok': False,
            'files': [],
            'error': '',
        }
        try:
            files, notes = process_item(item, folder)
            result['ok'] = True
            result['files'] = files
            result['error'] = '；'.join(notes)
        except Exception as e:
            result['error'] = str(e)[:200]
        state['results'].append(result)
        state['done'] += 1
    state['status'] = 'done'


def process_item(item, folder):
    n = f"{int(item['index']):02d}"
    files, notes = [], []
    raw = downloader.download_file(item['imageUrl'], folder / f'{n}.tmp')
    png = downloader.to_png(raw)
    with Image.open(png) as im:
        scale = enhance.choose_scale(im.width, im.height)
    cover = png
    if scale:
        try:
            fixed = enhance.enhance_image(png, scale)
            png = png.rename(png.with_name(f'{n}_原始.png'))
            cover = fixed
            files += [fixed.name, png.name]
        except enhance.EnhanceUnavailable as e:
            notes.append(f'AI 修复未执行: {e}')
            files.append(png.name)
    else:
        files.append(png.name)
    if item.get('videoUrl'):
        mp4 = downloader.download_file(item['videoUrl'], folder / f'{n}_动图.mp4')
        files.append(mp4.name)
        try:
            jpg, mov = livephoto.make_live_pair(cover, mp4, folder / f'{n}_LivePhoto')
            files += [jpg.name, mov.name]
        except Exception as e:
            notes.append(f'Live Photo 转换失败: {e}')
    return files, notes
