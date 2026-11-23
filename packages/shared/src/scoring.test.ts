import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applyMinus, applyPlus, createInitialScore, resetScore } from './scoring';
import type { GameTypeRules } from './types';

const tennis: GameTypeRules = {
  kind: 'tennis',
  pointSequence: [0, 15, 30, 40],
  useAdvantage: true,
  setsToWin: 2,
};

const volleyball: GameTypeRules = {
  kind: 'volleyball',
  pointsToWin: 25,
  winBy: 2,
  setsToWin: 3,
  decidingSetPointsToWin: 15,
};

describe('tennis scoring', () => {
  it('progresses 0-15-30-40', () => {
    let s = createInitialScore(tennis);
    s = applyPlus(s, 'A', tennis);
    assert.equal(s.sideA.pointLabel, '15');
    s = applyPlus(s, 'A', tennis);
    assert.equal(s.sideA.pointLabel, '30');
    s = applyPlus(s, 'A', tennis);
    assert.equal(s.sideA.pointLabel, '40');
  });

  it('wins game from 40-0', () => {
    let s = createInitialScore(tennis);
    s = applyPlus(s, 'A', tennis);
    s = applyPlus(s, 'A', tennis);
    s = applyPlus(s, 'A', tennis);
    s = applyPlus(s, 'A', tennis);
    assert.equal(s.sideA.games, 1);
    assert.equal(s.sideA.pointLabel, '0');
  });

  it('handles advantage and game win', () => {
    let s = createInitialScore(tennis);
    for (let i = 0; i < 3; i++) s = applyPlus(s, 'A', tennis);
    for (let i = 0; i < 3; i++) s = applyPlus(s, 'B', tennis);
    assert.equal(s.deuce, true);
    s = applyPlus(s, 'A', tennis);
    assert.equal(s.advantageSide, 'A');
    s = applyPlus(s, 'B', tennis);
    assert.equal(s.advantageSide, null);
    s = applyPlus(s, 'A', tennis);
    s = applyPlus(s, 'A', tennis);
    assert.equal(s.sideA.games, 1);
  });

  it('minus corrects accidental plus', () => {
    let s = createInitialScore(tennis);
    s = applyPlus(s, 'A', tennis);
    s = applyMinus(s, 'A', tennis);
    assert.equal(s.sideA.pointLabel, '0');
  });
});

describe('volleyball scoring', () => {
  it('wins set at 25 with margin 2', () => {
    let s = createInitialScore(volleyball);
    for (let i = 0; i < 25; i++) s = applyPlus(s, 'A', volleyball);
    assert.equal(s.sideA.sets, 1);
    assert.equal(s.sideA.points, 0);
  });

  it('reset clears score', () => {
    let s = createInitialScore(volleyball);
    s = applyPlus(s, 'A', volleyball);
    s = resetScore(volleyball);
    assert.equal(s.sideA.points, 0);
  });
});
