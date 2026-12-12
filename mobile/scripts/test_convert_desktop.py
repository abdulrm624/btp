import copy
import json
import unittest
from convert_desktop import convert
class DesktopConversion(unittest.TestCase):
    def fixture(self):
        row = {'level': 2, 'correct': True, 'response_time_ms': 1000, 'mode': 'normal', 'effective_mode': 'normal', 'shown_sequence': [1,2], 'expected_sequence': [1,2], 'player_sequence': [1,2], 'grid_size': 3, 'grid_rotation_degrees': 0}
        session = {'started_at': '2026-11-04T10:00:00', 'ended_at': '2026-11-04T10:04:00', 'mode': 'normal', 'category': 'numbers', 'score': 20, 'rounds_played': 1, 'rounds_correct': 1, 'level_history': [row], 'lapses': [], 'game_duration_ms': 240000, 'highest_level_reached': 2, 'stopped_level': 2, 'stopped_grid_size': 3}
        return {'players': {'sam__8': {'name': 'Sam', 'age': '8', 'created_at': '2026-11-04T10:00:00', 'sessions': [session], 'mode_progress': {'numbers:normal': {'level_index': 3, 'grid_tier_index': 1, 'levels_completed_in_tier': 2}}, 'lifetime': {'rounds_played': 1, 'rounds_correct': 1}}}}
    def test_deterministic_and_timezone_and_no_mutation(self):
        source = self.fixture(); before = copy.deepcopy(source); a = convert(source, 'Asia/Kolkata'); b = convert(source, 'Asia/Kolkata')
        self.assertEqual(source, before); self.assertEqual(a['sessions'][0]['id'], b['sessions'][0]['id'])
        s = json.loads(a['sessions'][0]['body']); self.assertEqual(s['started_at'], '2026-11-04T04:30:00Z'); self.assertEqual(s['status'], 'imported')
        self.assertEqual(json.loads(a['profiles'][0]['body'])['progress']['numbers:normal'], {'levelIndex': 3, 'tier': 1, 'completed': 2})
    def test_incomplete_history_rejected(self):
        source = self.fixture(); source['players']['sam__8']['sessions'][0]['level_history'] = []
        with self.assertRaises(ValueError): convert(source, 'Asia/Kolkata')
    def test_lifetime_without_sessions_rejected(self):
        source = self.fixture(); source['players']['sam__8']['sessions'] = []
        with self.assertRaises(ValueError): convert(source, 'Asia/Kolkata')
    def test_unsupported_mode_and_nonfinite_rejected(self):
        source = self.fixture(); source['players']['sam__8']['sessions'][0]['category'] = 'objects'; source['players']['sam__8']['sessions'][0]['mode'] = 'mixed'
        with self.assertRaises(ValueError): convert(source, 'Asia/Kolkata')
        source = self.fixture(); source['players']['sam__8']['sessions'][0]['score'] = float('nan')
        with self.assertRaises(ValueError): convert(source, 'Asia/Kolkata')
if __name__ == '__main__': unittest.main()
