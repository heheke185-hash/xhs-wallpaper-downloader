import threading
import uuid

from flask import Flask, jsonify, request

from pipeline import process_task

VERSION = '0.1.0'
app = Flask(__name__)
TASKS = {}
ALLOWED_ORIGINS = {'https://www.xiaohongshu.com'}


@app.before_request
def guard_origin():
    origin = request.headers.get('Origin')
    if origin is not None and origin not in ALLOWED_ORIGINS:
        return ('', 403)


@app.after_request
def cors(resp):
    origin = request.headers.get('Origin')
    if origin in ALLOWED_ORIGINS:
        resp.headers['Access-Control-Allow-Origin'] = origin
        resp.headers['Access-Control-Allow-Headers'] = 'Content-Type'
    return resp


@app.route('/health')
def health():
    return jsonify({'status': 'ok', 'version': VERSION})


@app.route('/task', methods=['POST', 'OPTIONS'])
def create_task():
    if request.method == 'OPTIONS':
        return ('', 204)
    note = request.get_json(force=True)
    task_id = uuid.uuid4().hex
    state = {
        'status': 'running',
        'done': 0,
        'total': len(note.get('items', [])),
        'results': [],
        'folder': '',
    }
    TASKS[task_id] = state
    threading.Thread(target=process_task, args=(note, state), daemon=True).start()
    return jsonify({'taskId': task_id})


@app.route('/task/<task_id>')
def get_task(task_id):
    state = TASKS.get(task_id)
    if state is None:
        return jsonify({'error': 'not found'}), 404
    return jsonify(state)



if __name__ == '__main__':
    app.run(host='127.0.0.1', port=23987, threaded=True)
