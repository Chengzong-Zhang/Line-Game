"""Aggregate rollback compatibility with the pinned 2026-11-13 runtime."""
import importlib.util
import json
from pathlib import Path
import sqlite3
import sys
import time

HERE = Path(__file__).resolve().parent
helper = HERE / 'player_feedback_rollback_scan.py'
if not helper.is_file():
    helper = HERE.parents[1] / 'wechat/tools/player_feedback_rollback_scan.py'
spec = importlib.util.spec_from_file_location('previous_rollback_scan', helper)
previous = importlib.util.module_from_spec(spec)
spec.loader.exec_module(previous)

FEEDBACK_RUNTIME = '02fa411013b297d1712dc745a02b9b6909892ac296df00e636e008d89515e568'
SUPPORTED_RUNTIMES = {previous.R4_RUNTIME, previous.R6_RUNTIME, FEEDBACK_RUNTIME}
SUPPORTED_MOVEMENTS = {'simple-rays-v' + str(version) for version in range(1, 6)}
BLOCKING_COUNTS = ('activeUnsupportedRules', 'activeNewRuntime', 'activeUnknown')


def supported_settings(settings):
    if type(settings.get('playerCount')) is not int or not 2 <= settings['playerCount'] <= 15:
        return False
    if settings.get('rulesVersion') not in {'territory-v2', 'territory-v3', 'surface-v1'}:
        return False
    if settings['rulesVersion'] != 'surface-v1':
        return True
    definition = settings.get('boardDefinition')
    return (isinstance(definition, dict) and isinstance(definition.get('topology'), dict)
        and definition['topology'].get('movementStrategy', 'simple-rays-v1') in SUPPORTED_MOVEMENTS)


def scan(connection, now):
    counts = dict.fromkeys(('activeOrdinary', 'activeRankedCompatible', *BLOCKING_COUNTS, 'historicalRooms'), 0)
    if connection.execute('PRAGMA user_version').fetchone()[0] != 6:
        raise ValueError('Rollback requires schema 6')
    rows = connection.execute("SELECT expires, document FROM wx_rooms WHERE typeof(expires) != 'integer' OR expires > ?", (now,))
    for expires, raw in rows:
        try:
            room = json.loads(raw, object_pairs_hook=previous.unique_object)
            if (type(expires) is not int or not isinstance(room, dict)
                or type(room.get('expiresAt')) is not int or room['expiresAt'] != expires
                or room.get('status') not in {'waiting', 'playing', 'finished', 'closed'}):
                raise ValueError('Unknown room lifecycle')
            if room['status'] in {'finished', 'closed'}:
                counts['historicalRooms'] += 1
                continue
            if not previous.valid_active_room(room):
                raise ValueError('Unknown active room shape')
            settings = [room['settings']]
            if room.get('pendingSettings') is not None:
                settings.append(room['pendingSettings'])
            if not all(supported_settings(value) for value in settings):
                counts['activeUnsupportedRules'] += 1
            context, ranked = room.get('rankedContext'), room.get('rankedAI', False)
            if not isinstance(ranked, (bool, str)):
                raise ValueError('Unknown ranked flag')
            if ranked:
                if not isinstance(context, dict) or not isinstance(context.get('runtime'), str):
                    raise ValueError('Unknown ranked context')
                key = 'activeRankedCompatible' if context['runtime'] in SUPPORTED_RUNTIMES else 'activeNewRuntime'
                counts[key] += 1
            elif context is not None:
                raise ValueError('Unexpected ranked context')
            else:
                counts['activeOrdinary'] += 1
        except (ValueError, TypeError, KeyError):
            counts['activeUnknown'] += 1
    return counts


if __name__ == '__main__':
    connection = sqlite3.connect(Path(sys.argv[1]).resolve().as_uri() + '?mode=ro', uri=True, timeout=5)
    try:
        connection.execute('PRAGMA query_only=ON')
        connection.execute('BEGIN')
        print(json.dumps(scan(connection, int(time.time())), sort_keys=True))
    finally:
        connection.close()
