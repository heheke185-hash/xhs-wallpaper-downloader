import threading
import uuid

from flask import Flask, jsonify, request

from pipeline import process_task

VERSION = '0.1.0'
app = Flask(__name__)
TASKS = {}


@app.after_request
def cors(resp):
    resp.headers['Access-Control-Allow-Origin'] = '*'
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


@app.route('/debug', methods=['POST', 'OPTIONS'])
def debug():
    if request.method == 'OPTIONS':
        return ('', 204)
    with open('/tmp/xhs-debug.json', 'a', encoding='utf-8') as f:
        f.write(request.get_data(as_text=True) + '\n')
    return jsonify({'ok': True})


if __name__ == '__main__':
    app.run(host='127.0.0.1', port=23987, threaded=True)
