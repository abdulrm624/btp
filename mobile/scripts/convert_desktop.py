"""Convert current desktop JSON to a mobile v1 backup without modifying the input."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path
from zoneinfo import ZoneInfo
MODES = {'normal', 'reverse', 'rotate_90', 'rotate_180', 'reverse_rot90', 'reverse_rot180', 'letter_assoc', 'letter_reverse', 'mixed'}
def number(value, label):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0:
        raise ValueError(f'{label} must be a finite non-negative number')
    return value

def timestamp(value, zone):
    if not isinstance(value, str): raise ValueError('Missing timestamp')
    date = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if date.tzinfo is None: date = date.replace(tzinfo=zone)
    return date.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')

def progress(value, category):
    if not isinstance(value, dict): raise ValueError('Malformed saved mode progress')
    return {'levelIndex': max(1, min(8, int(number(value.get('level_index', 1), 'level_index')))),
            'tier': max(0, min(2, int(number(value.get('grid_tier_index', 0), 'tier')))) if category == 'numbers' else 0,
            'completed': max(0, min(3, int(number(value.get('levels_completed_in_tier', 0), 'completed')))) if category == 'numbers' else 0}

def combination(category, mode):
    if category not in ('numbers', 'objects') or mode not in MODES or category == 'objects' and mode not in ('normal', 'reverse'):
        raise ValueError(f'Unsupported category/mode {category}:{mode}')

def convert(data, timezone_name):
    zone = ZoneInfo(timezone_name)
    if not isinstance(data, dict) or not isinstance(data.get('players'), dict): raise ValueError('Expected desktop players dictionary')
    profiles, sessions = [], []
    for key, player in data['players'].items():
        if not isinstance(player, dict): raise ValueError(f'Malformed player {key}')
        name, age = str(player.get('name', '')).strip(), str(player.get('age', '')).strip()
        if not name or not age or key != f'{name.lower()}__{age}': raise ValueError(f'Inconsistent player identity {key}')
        mode_progress = {}
        for pair, saved in player.get('mode_progress', {}).items():
            category, mode = pair.split(':'); combination(category, mode)
            mode_progress[pair] = progress(saved, category)
        profile = {'key': key, 'name': name, 'age': age, 'created_at': timestamp(player['created_at'], zone), 'progress': mode_progress}
        profiles.append({'key': key, 'body': json.dumps(profile)})
        source_sessions = player.get('sessions', [])
        if not isinstance(source_sessions, list): raise ValueError(f'Malformed sessions for {key}')
        for index, source in enumerate(source_sessions):
            category, mode = source.get('category', 'numbers'), source.get('mode', 'normal')
            combination(category, mode)
            history = source.get('level_history')
            if not isinstance(history, list): raise ValueError(f'{key} session {index}: per-trial history is required')
            for row in history:
                if not isinstance(row.get('correct'), bool): raise ValueError('A trial needs a boolean correct flag')
                number(row.get('level'), 'trial level'); number(row.get('response_time_ms'), 'trial response time')
                combination(category, row.get('effective_mode', row.get('mode', mode)))
                for field in ('shown_sequence', 'expected_sequence', 'player_sequence'):
                    if not isinstance(row.get(field), list) or not all(isinstance(n, int) for n in row[field]): raise ValueError(f'Complete {field} is required')
            rounds, correct = len(history), sum(row['correct'] for row in history)
            if source.get('rounds_played') != rounds or source.get('rounds_correct') != correct: raise ValueError(f'{key} session {index}: counters differ from available trial history')
            rows = [{**row, 'effective_mode': row.get('effective_mode', row.get('mode', mode))} for row in history]
            lapses = []
            for raw in source.get('lapses', []):
                started = timestamp(raw['started_at'], zone)
                lapses.append({'started_at': started, 'start_ms': datetime.fromisoformat(started.replace('Z', '+00:00')).timestamp() * 1000,
                               'duration_ms': number(raw['duration_ms'], 'lapse duration'), 'trigger': 'no_input_idle'})
            digest = hashlib.sha256(f'{key}:{index}:{json.dumps(source, sort_keys=True)}'.encode()).hexdigest()
            stopped = int(number(source.get('stopped_level', source.get('highest_level_reached')), 'stopped level'))
            grid = int(number(source.get('stopped_grid_size', 3), 'grid size'))
            if grid not in (3, 4, 5): raise ValueError('Invalid grid size')
            saved_progress = progress({'level_index': source.get('stopped_level_index', max(1, stopped - 1)), 'grid_tier_index': [3,4,5].index(grid)}, category)
            duration = number(source.get('game_duration_ms'), 'game duration')
            session = {'id': f'desktop-{digest}', 'playerKey': key, 'started_at': timestamp(source['started_at'], zone), 'ended_at': timestamp(source['ended_at'], zone), 'status': 'imported',
                       'mode': mode, 'category': category, 'score': number(source.get('score'), 'score'), 'stars': correct, 'lives': max(0, 3 - (rounds - correct)),
                       'starting_level': number(source.get('starting_level', 2), 'starting level'), 'highest_level_reached': number(source.get('highest_level_reached'), 'highest level'),
                       'stopped_level': stopped, 'stopped_grid_size': grid, 'game_duration_ms': duration, 'wall_duration_ms': duration,
                       'rounds_played': rounds, 'rounds_correct': correct, 'level_history': rows, 'lapses': lapses, 'progress': saved_progress, 'development': False}
            sessions.append({'id': session['id'], 'player': key, 'body': json.dumps(session)})
        lifetime = player.get('lifetime', {})
        if lifetime.get('rounds_played', sum(s['rounds_played'] for s in source_sessions)) != sum(s['rounds_played'] for s in source_sessions): raise ValueError(f'{key}: lifetime rounds lack matching session records')
        if lifetime.get('rounds_correct', sum(s['rounds_correct'] for s in source_sessions)) != sum(s['rounds_correct'] for s in source_sessions): raise ValueError(f'{key}: lifetime correct rounds lack matching session records')
    return {'format': 'cognitiveaid-mobile', 'version': 1, 'exported_at': datetime.now(timezone.utc).isoformat(), 'profiles': profiles, 'sessions': sessions}

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input', type=Path); parser.add_argument('output', type=Path); parser.add_argument('--timezone', required=True, help='Desktop wall-time timezone, e.g. Asia/Kolkata')
    args = parser.parse_args()
    try:
        if args.input.resolve() == args.output.resolve(): raise ValueError('Input and output must be different files')
        result = convert(json.loads(args.input.read_text(encoding='utf-8')), args.timezone)
        with args.output.open('x', encoding='utf-8') as out: json.dump(result, out, indent=2, allow_nan=False); out.write('\n')
        print(f'Converted {len(result["profiles"])} profiles and {len(result["sessions"])} sessions. Original unchanged.')
    except (ValueError, KeyError, TypeError, OSError) as error:
        parser.exit(1, f'No conversion completed: {error}\n')
