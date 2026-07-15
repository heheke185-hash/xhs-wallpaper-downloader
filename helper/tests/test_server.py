import time

import server


def test_health():
    client = server.app.test_client()
    r = client.get('/health')
    assert r.status_code == 200
    body = r.get_json()
    assert body['status'] == 'ok'
    assert body['version'] == '0.1.0'
    assert r.headers['Access-Control-Allow-Origin'] == '*'


def test_task_flow(monkeypatch):
    def instant(note, state, base_dir=None):
        state['done'] = state['total']
        state['results'] = [{'index': 1, 'type': 'image', 'ok': True, 'files': ['01.png'], 'error': ''}]
        state['folder'] = '/tmp/x'
        state['status'] = 'done'

    monkeypatch.setattr(server, 'process_task', instant)
    client = server.app.test_client()
    r = client.post(
        '/task',
        json={'noteId': 'abc', 'title': 't', 'items': [{'index': 1, 'type': 'image', 'imageUrl': 'http://x', 'videoUrl': None}]},
    )
    assert r.status_code == 200
    task_id = r.get_json()['taskId']
    deadline = time.time() + 5
    st = None
    while time.time() < deadline:
        st = client.get(f'/task/{task_id}').get_json()
        if st['status'] == 'done':
            break
        time.sleep(0.05)
    assert st['status'] == 'done'
    assert st['total'] == 1
    assert st['results'][0]['ok'] is True


def test_task_not_found():
    client = server.app.test_client()
    r = client.get('/task/nope')
    assert r.status_code == 404
    assert r.headers['Access-Control-Allow-Origin'] == '*'


def test_options_preflight():
    client = server.app.test_client()
    r = client.options('/task')
    assert r.status_code == 204
    assert r.headers['Access-Control-Allow-Origin'] == '*'
