"""Read-only aggregate gate for rollback to the inspected 2026-10-30 r4 runtime."""
import json
import sqlite3
import sys
import time
from pathlib import Path

R4_RUNTIME = '6e8f99d6e218a33c6363d1efe1ee827954da269eee3854d61bfdc846946cf331'
R6_RUNTIME = '4d36330909bacc0f2e69657da168b01194a617536d8589048b45c26de013ab6a'
OLD_MOVEMENT = {'simple-rays-v1', 'simple-rays-v2', 'simple-rays-v3'}
BLOCKING_COUNTS = ('activeUnsupportedRules', 'activeNewRuntime', 'activeUnknown')


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('Duplicate room field')
        result[key] = value
    return result


def valid_active_room(room):
    return (isinstance(room.get('settings'), dict) and isinstance(room.get('state'), dict)
        and isinstance(room.get('players'), dict) and bool(room['players'])
        and isinstance(room.get('actions'), list) and type(room.get('seq')) is int and room['seq'] >= 0
        and isinstance(room.get('matchId'), str) and bool(room['matchId'])
        and isinstance(room['state'].get('currentPlayer'), str) and bool(room['state']['currentPlayer'])
        and isinstance(room['state'].get('stateHash'), str) and bool(room['state']['stateHash'])
        and type(room['state'].get('gameOver')) is bool
        and (room.get('pendingSettings') is None or isinstance(room['pendingSettings'], dict)))


def supported_settings(settings):
    if type(settings.get('playerCount')) is not int or not 2 <= settings['playerCount'] <= 15:
        return False
    if settings.get('rulesVersion') not in {'territory-v2', 'territory-v3', 'surface-v1'}:
        return False
    if settings['rulesVersion'] != 'surface-v1':
        return True
    definition = settings.get('boardDefinition')
    return (isinstance(definition, dict) and isinstance(definition.get('topology'), dict)
        and definition['topology'].get('movementStrategy', 'simple-rays-v1') in OLD_MOVEMENT)


def scan(connection, now):
    counts = dict.fromkeys(('activeOrdinary', 'activeRankedR4', 'activeRankedR6',
        *BLOCKING_COUNTS, 'historicalRooms'), 0)
    if connection.execute('PRAGMA user_version').fetchone()[0] != 6:
        raise ValueError('Rollback requires schema 6')
    rows = connection.execute('SELECT expires, document FROM wx_rooms WHERE typeof(expires) != \'integer\' OR expires > ?', (now,))
    for expires, raw in rows:
        try:
            room = json.loads(raw, object_pairs_hook=unique_object)
            if (type(expires) is not int or not isinstance(room, dict)
                or type(room.get('expiresAt')) is not int or room['expiresAt'] != expires
                or room.get('status') not in {'waiting', 'playing', 'finished', 'closed'}):
                raise ValueError('Unknown room lifecycle')
            if room['status'] in {'finished', 'closed'}:
                counts['historicalRooms'] += 1
                continue
            if not valid_active_room(room):
                raise ValueError('Unknown active room shape')
            configurations = [room['settings']]
            if room.get('pendingSettings') is not None:
                configurations.append(room['pendingSettings'])
            if not all(supported_settings(settings) for settings in configurations):
                counts['activeUnsupportedRules'] += 1
            context, ranked = room.get('rankedContext'), room.get('rankedAI', False)
            if not isinstance(ranked, (bool, str)):
                raise ValueError('Unknown ranked flag')
            if ranked:
                if not isinstance(context, dict) or not isinstance(context.get('runtime'), str):
                    raise ValueError('Unknown ranked context')
                runtime = context['runtime']
                if runtime == R4_RUNTIME:
                    counts['activeRankedR4'] += 1
                elif runtime == R6_RUNTIME:
                    counts['activeRankedR6'] += 1
                else:
                    counts['activeNewRuntime'] += 1
            elif context is not None:
                raise ValueError('Unexpected ranked context')
            else:
                counts['activeOrdinary'] += 1
        except (ValueError, TypeError, KeyError):
            counts['activeUnknown'] += 1
    return counts


def main():
    database = Path(sys.argv[1]).resolve(strict=True)
    connection = sqlite3.connect(database.as_uri() + '?mode=ro', uri=True, timeout=5)
    try:
        connection.execute('PRAGMA query_only=ON')
        connection.execute('BEGIN')
        result = scan(connection, int(time.time()))
    finally:
        connection.close()
    print(json.dumps(result, sort_keys=True))


if __name__ == '__main__':
    main()
