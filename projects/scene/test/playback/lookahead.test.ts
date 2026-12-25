// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'vitest';

import { createCloudLookahead } from '../fixtures/playback/lookahead.ts';

function createFixture(acceptPrepared = true, unsupportedGeneration?: number) {
  const events: [string, number][] = [];
  let time = 0;
  const lookahead = createCloudLookahead({
    origin: 0,
    durationMs: 300,
    periodMs: 100,
    now: () => time,
    prepareCloud(generation) {
      events.push(['prepare', generation]);
      time += 7;
      if (generation === unsupportedGeneration) return undefined;
      return {
        publish() {
          events.push(['publish', generation]);
          return acceptPrepared;
        },
        cancel() {
          events.push(['cancel', generation]);
        }
      };
    },
    publishCloud: generation => events.push(['synchronous', generation]),
    isShortCloud: generation => generation % 2 === 1
  });
  return {
    ...lookahead,
    events,
    moveClock: (value: number) => {
      time = value;
    }
  };
}

test('prepares one cloud halfway before its deadline and leaves publication to the playback clock', () => {
  const lookahead = createFixture();
  assert.equal(lookahead.prepareNext(0), 50);
  lookahead.moveClock(50);
  assert.equal(lookahead.prepareNext(0), Infinity);
  assert.equal(lookahead.prepareNext(0), Infinity);
  assert.deepEqual(lookahead.events, [['prepare', 1]]);

  lookahead.moveClock(100);
  lookahead.publish(1);
  assert.equal(lookahead.prepareNext(1), 150);
  assert.deepEqual(lookahead.events, [
    ['prepare', 1],
    ['publish', 1]
  ]);
  assert.deepEqual(lookahead.statistics, {
    mode: 'prepared',
    attempts: 1,
    succeeded: 1,
    durations: [7],
    published: 1,
    shorterPublished: 1,
    canceled: 0,
    fallback: 0
  });
});

test('cancels a superseded cloud and counts a synchronous publication when a preparation slot was missed', () => {
  const lookahead = createFixture();
  lookahead.moveClock(50);
  lookahead.prepareNext(0);
  lookahead.moveClock(200);
  lookahead.publish(2);
  lookahead.moveClock(250);
  lookahead.prepareNext(2);
  lookahead.cancel();
  lookahead.cancel();
  assert.deepEqual(lookahead.events, [
    ['prepare', 1],
    ['cancel', 1],
    ['synchronous', 2],
    ['prepare', 3],
    ['cancel', 3]
  ]);
  assert.deepEqual(lookahead.statistics, {
    mode: 'prepared',
    attempts: 2,
    succeeded: 2,
    durations: [7, 7],
    published: 0,
    shorterPublished: 0,
    canceled: 2,
    fallback: 1
  });
});

test('waits until release to publish a cloud that preparation did not accept', () => {
  const lookahead = createFixture(true, 1);
  lookahead.moveClock(50);
  assert.equal(lookahead.prepareNext(0), Infinity);
  assert.equal(lookahead.prepareNext(0), Infinity);
  assert.deepEqual(lookahead.events, [['prepare', 1]]);
  lookahead.moveClock(100);
  lookahead.publish(1);
  assert.deepEqual(lookahead.events, [
    ['prepare', 1],
    ['synchronous', 1]
  ]);
  assert.deepEqual(lookahead.statistics, {
    mode: 'prepared',
    attempts: 1,
    succeeded: 0,
    durations: [7],
    published: 0,
    shorterPublished: 0,
    canceled: 0,
    fallback: 1
  });
});

test('propagates an unexpected rejection without publishing synchronously', () => {
  const lookahead = createFixture(false);
  lookahead.moveClock(50);
  lookahead.prepareNext(0);
  lookahead.moveClock(100);
  assert.throws(() => lookahead.publish(1), /Scene rejected prepared cloud generation 1/);
  lookahead.cancel();
  assert.deepEqual(lookahead.events, [
    ['prepare', 1],
    ['publish', 1],
    ['cancel', 1]
  ]);
  assert.equal(lookahead.statistics.fallback, 0);
});
