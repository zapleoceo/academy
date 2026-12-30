"""Проверки исследовательского образца; не заменяют пользовательскую приёмку."""
import json
from pathlib import Path
import shutil
import subprocess

import pytest

ROOT = Path(__file__).resolve().parents[1]


def test_inventory_covers_existing_course():
    expected = {f"{m}.{i}" for m, n in [(0, 3), (1, 6), (2, 6), (6, 6), (7, 5)] for i in range(1, n + 1)}
    inventory = (ROOT / 'docs/research/lesson-inventory.md').read_text()
    assert {p.stem for p in (ROOT / 'content/lessons').glob('*.md')} == expected
    for lesson in expected:
        assert f'| {lesson} |' in inventory
        assert json.loads((ROOT / f'content/steps/{lesson}.json').read_text())['id'] == lesson
        assert len(json.loads((ROOT / f'content/quiz/{lesson}.json').read_text())['questions']) == 3
        assert (ROOT / f'content/images/{lesson}.svg').is_file()


@pytest.mark.parametrize('goal', ['budget', 'safety', 'market'])
def test_prototype_flow_and_recovery(goal):
    node = shutil.which('node')
    if node is None:
        pytest.skip('Node отсутствует: переходы прототипа не проверены')
    script = r"""
import assert from 'node:assert/strict';
import {initial, advance, routes} from './docs/prototype/research-v3.mjs';
assert.equal(new Set(Object.values(routes).map(r=>r.ask)).size,3);
assert.equal(new Set(Object.values(routes).map(r=>r.example)).size,3);
assert.ok(routes[GOAL].options.some(([action])=>action==='study'));
assert.ok(routes[GOAL].choices.some(([action])=>action==='needed'));
let s = initial();
assert.equal(advance(s, 'demo'), s); // нельзя перепрыгнуть занятие
s = advance(s, GOAL);
assert.equal(s.stage, 'practice');
for (const wrong of ['signals', 'charts']) {
 s = advance(s, wrong); assert.equal(s.stage, 'feedback');
 assert.equal(advance(s, 'demo'), s);
 s = advance(s, 'retry'); assert.equal(s.stage, 'practice');
}
assert.equal(s.attempts, 2);
s = advance(s, 'study'); assert.equal(s.stage, 'transfer');
s = advance(s, 'spare'); assert.equal(s.stage, 'transfer-feedback');
s = advance(s, 'retry'); assert.equal(s.stage, 'transfer');
s = advance(s, 'needed'); assert.equal(s.stage, 'summary');
assert.equal(s.transferAttempts, 2);
assert.equal(advance(s,'skip').stage,'next');
s = advance(s, 'demo'); assert.equal(s.stage, 'demo');
s = advance(s, 'explain'); assert.equal(s.stage, 'mentor');
s = advance(s, 'next'); assert.equal(s.stage, 'next');
assert.equal(s.goal, GOAL);
assert.deepEqual(advance(s, 'restart'), initial());
// Первая верная попытка тоже проходит полный учебный барьер.
let direct = advance(advance(initial(), GOAL), 'study');
assert.equal(direct.attempts, 1);
assert.equal(direct.stage, 'transfer');
assert.equal(advance(direct, 'next'), direct);
""".replace('GOAL', json.dumps(goal))
    subprocess.run([node, '--input-type=module', '-e', script], cwd=ROOT, check=True, capture_output=True, text=True)
