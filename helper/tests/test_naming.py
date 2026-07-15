import naming


def test_safe_title_replaces_illegal_chars():
    assert naming.safe_title('壁纸/分享:第 1 期', 'id1') == '壁纸 分享 第 1 期'


def test_safe_title_truncates_to_50():
    assert len(naming.safe_title('长' * 80, 'id1')) == 50


def test_safe_title_empty_falls_back():
    assert naming.safe_title('', 'id1') == 'id1'
    assert naming.safe_title('   ', '') == '未命名笔记'


def test_target_dir_creates_and_dedups(tmp_path):
    d1 = naming.target_dir(tmp_path, '壁纸', 'id1')
    d2 = naming.target_dir(tmp_path, '壁纸', 'id1')
    assert d1.exists() and d2.exists()
    assert d1.name == '壁纸'
    assert d2.name == '壁纸_2'
