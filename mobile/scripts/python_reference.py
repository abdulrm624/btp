"""Generate reference cases by executing only selected AST nodes from the unchanged desktop source.
No Tk window, source imports, or top-level application code is executed.
"""
import ast
import hashlib
import json
from pathlib import Path
import sys
from typing import Dict, List, Optional
source = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parents[2] / 'btp1.py')
text = source.read_text()
tree = ast.parse(text)
methods = {'get_rotated_positions', 'get_expected_sequence', 'is_reverse_mode', 'get_effective_mode', 'calculate_progress_index_ms', 'handle_round_completion', 'expand_grid_tier'}
constants = {'LEVELS', 'TRIALS_TO_ADVANCE', 'TRIALS_TO_RECOVER', 'LEVELS_PER_GRID_TIER', 'GRID_TIERS'}
selected = [n for n in tree.body if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id in constants for t in n.targets)]
original = next(n for n in tree.body if isinstance(n, ast.ClassDef) and n.name == 'MemoryGameApp')
selected.append(ast.ClassDef(name='Reference', bases=[], keywords=[], body=[n for n in original.body if isinstance(n, ast.FunctionDef) and n.name in methods], decorator_list=[]))
namespace = {'Dict': Dict, 'List': List, 'Optional': Optional}
module = ast.fix_missing_locations(ast.Module(body=selected, type_ignores=[]))
exec(compile(module, str(source), 'exec'), namespace)
Reference = namespace['Reference']
ref = Reference()
ref.sequence = [1, 4, 9]
modes = ['normal', 'reverse', 'rotate_90', 'rotate_180', 'reverse_rot90', 'reverse_rot180', 'letter_assoc', 'letter_reverse']
answers = []
for mode in modes:
    ref.current_session = {'mode': mode}
    answers.append({'mode': mode, 'sequence': ref.sequence, 'expected': ref.get_expected_sequence()})
rotations = []
for size in [3, 4, 5]:
    ref.grid_size = size
    for degrees in [0, 90, 180, 270]:
        rotations.append({'size': size, 'degrees': degrees, 'positions': ref.get_rotated_positions(degrees)})
class Variable:
    def set(self, _): pass
class Root:
    def after(self, delay, callback): return None
class Category:
    def get(self): return 'numbers'
class Random:
    def choice(self, choices): return choices[0]
namespace['random'] = Random()
ref.message_text = Variable()
ref.root = Root()
ref.game_category_var = Category()
ref.show_popup_message = lambda *args: None
ref.refresh_stats_display = lambda: None
ref.rebuild_grid_buttons = lambda: None
ref._do_grid_expand = lambda: None
ref.start_round = lambda *args: None
progression = []
for label, level, streak, recovery, target, correct in [
    ('advance', 3, 4, False, 0, True), ('early_error', 4, 0, False, 0, False),
    ('late_error', 4, 2, False, 0, False), ('recover', 3, 3, True, 4, True),
    ('repeated_recovery_error', 3, 0, True, 5, False), ('floor', 1, 0, False, 0, False),
    ('max_level', 8, 4, False, 0, True)]:
    ref.level_index, ref.consecutive_correct, ref.recovery_mode, ref.recovery_target_level = level, streak, recovery, target
    ref.stop_after_round = False
    ref.levels_completed_in_tier = 0
    ref.current_session = {'highest_level_reached': level + 1}
    ref.handle_round_completion(correct)
    progression.append({'label': label, 'initial': {'levelIndex': level, 'streak': streak, 'recovery': recovery, 'recoveryTarget': target}, 'correct': correct,
        'expected': {'levelIndex': ref.level_index, 'streak': ref.consecutive_correct, 'recovery': ref.recovery_mode, 'recoveryTarget': ref.recovery_target_level}})
result = {'source_sha256': hashlib.sha256(text.encode()).hexdigest(), 'answers': answers, 'rotations': rotations, 'progression': progression,
    'progress_index': [{'duration': d, 'lapse': l, 'correct': c, 'expected': ref.calculate_progress_index_ms(d, l, c)} for d, l, c in [(240000,16000,8),(1000,3000,1),(1000,0,0)]]}
output = Path(__file__).resolve().parents[1] / 'tests' / 'python-reference.json'
output.write_text(json.dumps(result, indent=2) + '\n')
print(f'Generated {len(answers)} mode, {len(rotations)} rotation, {len(progression)} progression and 3 metric cases from {source}')
