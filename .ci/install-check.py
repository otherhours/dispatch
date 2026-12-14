"""Exercise a public Git ref in a disposable, unpaired Paseo home."""
import json
import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
import tempfile
import time

work = Path.cwd()
cli = work / 'runtime/node_modules/.bin/paseo'
remote, ref = sys.argv[1:]
plugins = {
    'dispatch': 'otherhours-dispatch',
    'theme': 'otherhours-theme',
    'polish': 'paseo-chat-polish',
}


def exercise(home):
    config = home / '.paseo'
    config.mkdir(mode=0o700)
    (config / 'config.json').write_text(json.dumps({
        'version': 1, 'pluginsEnabled': True, 'plugins': {},
        'daemon': {'relay': {'enabled': False}},
    }))
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        endpoint = '127.0.0.1:' + str(sock.getsockname()[1])
    env = dict(HOME=str(home), PATH=os.environ['PATH'], PASEO_HOME=str(config),
               PASEO_LISTEN=endpoint, PASEO_RELAY_ENABLED='false',
               PASEO_DICTATION_ENABLED='false', PASEO_TELEMETRY_ENABLED='false',
               GIT_TERMINAL_PROMPT='0', npm_config_ignore_scripts='true',
               npm_config_cache=str(work / 'npm-cache'))

    def plugin(*args):
        result = subprocess.run([cli, 'plugin', *args, '--home', config, '--json'],
                                env=env, cwd=home, capture_output=True, text=True, timeout=180)
        if result.returncode:
            raise RuntimeError(f'{args[0]} failed. {result.stderr[-500:]} {result.stdout[-450:]}')
        return result.stdout

    def check(ident, enabled):
        for _ in range(15):
            record = next((x for x in json.loads(plugin('ls')) if x['id'] == ident), None)
            if enabled is None and record is None:
                return
            if enabled is not None and record and record['enabled'] is enabled:
                if not enabled or record['status'] == 'running':
                    return
            time.sleep(0.6)
        raise RuntimeError(f'{ident} did not reach expected enabled state {enabled}')

    daemon = subprocess.Popen([cli, 'daemon', 'run', '--home', config], cwd=home,
                              env=env, start_new_session=True, stdout=subprocess.DEVNULL,
                              stderr=subprocess.DEVNULL)
    try:
        for attempt in range(30):
            time.sleep(0.5)
            if daemon.poll() is not None:
                raise RuntimeError('Test daemon exited during startup')
            try:
                installed = json.loads(plugin('ls'))
                if installed:
                    raise ValueError('Expected an empty test home')
                break
            except RuntimeError:
                if attempt == 29:
                    raise
        for folder, ident in plugins.items():
            print(f'Checking {folder} at {ref}', flush=True)
            plugin('install', f'git:{remote}:{folder}', '--ref', ref)
            check(ident, True)
            plugin('disable', ident)
            check(ident, False)
            plugin('enable', ident)
            check(ident, True)
            if folder == 'dispatch':
                # Exercise the real settings RPC, then start opt-in modules in this disposable home only.
                subprocess.run(['node', work / 'runtime/check-dispatch.mjs', 'save'],
                               cwd=home, env=env, check=True, timeout=45)
            plugin('reload', ident)
            check(ident, True)
            if folder == 'dispatch':
                subprocess.run(['node', work / 'runtime/check-dispatch.mjs', 'verify'],
                               cwd=home, env=env, check=True, timeout=45)
            print(f'Loaded {folder}', flush=True)
        # Exercise the collection on the same daemon before removing in reverse order.
        for ident in plugins.values():
            check(ident, True)
        print(f'All {len(plugins)} plugins running together', flush=True)
        for folder, ident in reversed(plugins.items()):
            plugin('remove', ident)
            check(ident, None)
            print(f'Passed {folder}', flush=True)
        if json.loads(plugin('ls')):
            raise RuntimeError('The disposable host still has registered plugins')
    finally:
        if daemon.poll() is None:
            os.killpg(daemon.pid, signal.SIGTERM)
            try:
                daemon.wait(timeout=15)
            except subprocess.TimeoutExpired:
                os.killpg(daemon.pid, signal.SIGKILL)
                daemon.wait(timeout=5)


with tempfile.TemporaryDirectory(prefix='plugin-test-') as folder:
    exercise(Path(folder))
