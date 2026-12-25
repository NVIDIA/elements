// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { requiredAt } from '../../../../test/values.js';
import { compilePolygon, POLYGON_INPUT_VERTEX_LIMIT, POLYGON_RING_LIMIT, POLYGON_VERTEX_LIMIT } from './compile.js';
import type { PolygonGeometry, PolygonRing } from './types.js';

describe(compilePolygon.name, () => {
  it.each([
    {
      name: 'first-vertex removal',
      geometry: {
        outer: [
          [0, 0],
          [4, 0],
          [4, 3],
          [0, 3]
        ]
      },
      indices: [3, 0, 1, 1, 2, 3]
    },
    {
      name: 'concave traversal',
      geometry: {
        outer: [
          [0, 0],
          [4, 0],
          [4, 4],
          [2, 2],
          [0, 4]
        ]
      },
      indices: [1, 2, 3, 0, 1, 3, 0, 3, 4]
    },
    {
      name: 'duplicated hole-bridge vertices',
      geometry: {
        outer: [
          [0, 0],
          [6, 0],
          [6, 6],
          [0, 6]
        ],
        holes: [
          [
            [2, 2],
            [2, 4],
            [4, 4],
            [4, 2]
          ]
        ]
      },
      indices: [0, 1, 2, 0, 2, 3, 0, 3, 4, 10, 0, 4, 10, 4, 5, 10, 5, 6, 6, 7, 8, 6, 8, 9, 6, 9, 10]
    }
  ] satisfies Array<{ name: string; geometry: PolygonGeometry; indices: number[] }>)(
    'preserves triangle order through $name',
    ({ geometry, indices }) => {
      expect([...compilePolygon(geometry).indices]).toEqual(indices);
    }
  );

  it.each([
    {
      name: 'convex outer ring',
      data: {
        outer: [
          [0, 0],
          [4, 0],
          [4, 3],
          [0, 3]
        ]
      },
      area: 12
    },
    {
      name: 'concave outer ring',
      data: {
        outer: [
          [0, 0],
          [4, 0],
          [4, 4],
          [2, 2],
          [0, 4]
        ]
      },
      area: 12
    },
    {
      name: 'one hole',
      data: {
        outer: [
          [0, 0],
          [6, 0],
          [6, 6],
          [0, 6]
        ],
        holes: [
          [
            [2, 2],
            [2, 4],
            [4, 4],
            [4, 2]
          ]
        ]
      },
      area: 32
    },
    {
      name: 'multiple holes',
      data: {
        outer: [
          [0, 0],
          [10, 0],
          [10, 8],
          [0, 8]
        ],
        holes: [
          [
            [1, 1],
            [1, 3],
            [3, 3],
            [3, 1]
          ],
          [
            [6, 4],
            [6, 7],
            [9, 7],
            [9, 4]
          ]
        ]
      },
      area: 67
    },
    {
      name: 'reversed winding and closing vertices',
      data: {
        outer: [
          [0, 0],
          [0, 6],
          [6, 6],
          [6, 0],
          [0, 0]
        ],
        holes: [
          [
            [2, 2],
            [4, 2],
            [4, 4],
            [2, 4],
            [2, 2]
          ]
        ]
      },
      area: 32
    },
    {
      name: 'redundant collinear vertices',
      data: {
        outer: [
          [0, 0],
          [2, 0],
          [4, 0],
          [4, 4],
          [0, 4]
        ]
      },
      area: 16
    },
    {
      name: 'narrow corridor',
      data: {
        outer: [
          [0, 0],
          [8, 0],
          [8, 8],
          [4.01, 8],
          [4.01, 1],
          [3.99, 1],
          [3.99, 8],
          [0, 8]
        ]
      },
      area: 63.86
    }
  ] satisfies Array<{ name: string; data: PolygonGeometry; area: number }>)(
    'should triangulate $name with independent fill invariants',
    ({ data, area }) => {
      const first = compilePolygon(data);
      const second = compilePolygon(data);

      expect([...first.indices]).toEqual([...second.indices]);
      expect(triangleArea(first.positions, first.indices)).toBeCloseTo(area, 5);
      expect(first.indices.every(index => index < first.positions.length / 3)).toBe(true);
      for (let index = 0; index < first.indices.length; index += 3) {
        const triangle = trianglePoints(first.positions, first.indices, index);
        expect(cross(...triangle)).toBeGreaterThan(0);
        expect(pointInPolygon(centroid(...triangle), data)).toBe(true);
        expect(triangleCrossesBoundary(triangle, data)).toBe(false);
      }
    }
  );

  it('should triangulate seeded concave and disjoint-hole fixtures', () => {
    for (let seed = 1; seed <= 8; seed += 1) {
      const data = seededPolygon(seed);
      const compiled = compilePolygon(data);
      const expected =
        Math.abs(ringArea(data.outer)) - (data.holes ?? []).reduce((area, hole) => area + Math.abs(ringArea(hole)), 0);
      expect(triangleArea(compiled.positions, compiled.indices)).toBeCloseTo(expected, 4);
      for (let index = 0; index < compiled.indices.length; index += 3) {
        const triangle = trianglePoints(compiled.positions, compiled.indices, index);
        expect(pointInPolygon(centroid(...triangle), data)).toBe(true);
        expect(triangleCrossesBoundary(triangle, data), JSON.stringify({ seed, triangle })).toBe(false);
      }
    }
  });

  it.each([127, 128, 129, 257])(
    'preserves convex fan triangle order through indexed edge updates with %i vertices',
    count => {
      const outer: PolygonRing = Array.from({ length: count }, (_, index) => {
        const angle = (index / count) * Math.PI * 2;
        return [Math.cos(angle) * 100, Math.sin(angle) * 100];
      });
      const expected = Array.from({ length: count - 3 }, (_, index) => [count - 1, index, index + 1]).flat();
      expected.push(count - 3, count - 2, count - 1);
      expect([...compilePolygon({ outer }).indices]).toEqual(expected);
    }
  );

  it.each([128, 257, 512])(
    'triangulates %i concave vertices and multiple indexed holes with independent fill checks',
    count => {
      const data = seededPolygon(count, count);
      const compiled = compilePolygon(data);
      const expected =
        Math.abs(ringArea(data.outer)) - (data.holes ?? []).reduce((area, hole) => area + Math.abs(ringArea(hole)), 0);
      expect(triangleArea(compiled.positions, compiled.indices)).toBeCloseTo(expected, 4);
      expect([...compilePolygon(data).indices]).toEqual([...compiled.indices]);
      for (let index = 0; index < compiled.indices.length; index += 3) {
        const triangle = trianglePoints(compiled.positions, compiled.indices, index);
        expect(cross(...triangle)).toBeGreaterThan(0);
        expect(pointInPolygon(centroid(...triangle), data)).toBe(true);
        expect(triangleCrossesBoundary(triangle, data)).toBe(false);
      }
    }
  );

  it('rejects crossing, touching, and nested boundaries with indexed rings', () => {
    const data = seededPolygon(1, 257);
    const crossed = [...data.outer];
    [crossed[1], crossed[128]] = [requiredAt(crossed, 128), requiredAt(crossed, 1)];
    expect(() => compilePolygon({ outer: crossed })).toThrow('simple');
    const touching: PolygonRing = [requiredAt(data.outer, 0), [10, 0], [10, 1]];
    expect(() => compilePolygon({ outer: data.outer, holes: [touching] })).toThrow('strictly inside');
    const largeHole = seededPolygon(2, 129).outer.map(([x, y]) => [x * 0.5, y * 0.5] as const);
    const smallHole: PolygonRing = [
      [-1, -1],
      [-1, 1],
      [1, 1],
      [1, -1]
    ];
    expect(() => compilePolygon({ outer: data.outer, holes: [largeHole, smallHole] })).toThrow('unnested');
    const shiftedHole = largeHole.map(([x, y]) => [x + 4, y] as const);
    expect(() => compilePolygon({ outer: data.outer, holes: [largeHole, shiftedHole] })).toThrow('disjoint');
  });

  it.each([
    [
      'self-intersection',
      {
        outer: [
          [0, 0],
          [4, 4],
          [0, 4],
          [4, 0]
        ]
      }
    ],
    [
      'zero-area ring',
      {
        outer: [
          [0, 0],
          [1, 0],
          [2, 0]
        ]
      }
    ],
    [
      'outside hole',
      {
        outer: [
          [0, 0],
          [4, 0],
          [4, 4],
          [0, 4]
        ],
        holes: [
          [
            [5, 1],
            [6, 1],
            [6, 2],
            [5, 2]
          ]
        ]
      }
    ],
    [
      'touching hole',
      {
        outer: [
          [0, 0],
          [4, 0],
          [4, 4],
          [0, 4]
        ],
        holes: [
          [
            [0, 1],
            [1, 1],
            [1, 2],
            [0, 2]
          ]
        ]
      }
    ],
    [
      'intersecting holes',
      {
        outer: [
          [0, 0],
          [8, 0],
          [8, 8],
          [0, 8]
        ],
        holes: [
          [
            [1, 1],
            [5, 1],
            [5, 5],
            [1, 5]
          ],
          [
            [4, 4],
            [7, 4],
            [7, 7],
            [4, 7]
          ]
        ]
      }
    ],
    [
      'nested holes',
      {
        outer: [
          [0, 0],
          [8, 0],
          [8, 8],
          [0, 8]
        ],
        holes: [
          [
            [1, 1],
            [1, 7],
            [7, 7],
            [7, 1]
          ],
          [
            [2, 2],
            [2, 3],
            [3, 3],
            [3, 2]
          ]
        ]
      }
    ],
    [
      'malformed point',
      {
        outer: [
          [0, 0],
          [4, 0],
          [4, Number.NaN],
          [0, 4]
        ]
      }
    ]
  ])('should reject %s', (_name, data) => {
    expect(() => compilePolygon(data)).toThrow(RangeError);
  });

  it.each([
    ['null geometry', null],
    ['primitive geometry', 'polygon'],
    ['missing outer ring', {}],
    ['non-array outer ring', { outer: null }],
    [
      'non-array holes',
      {
        outer: [
          [0, 0],
          [1, 0],
          [0, 1]
        ],
        holes: {}
      }
    ],
    ['non-array point', { outer: [[0, 0], [1, 0], null] }],
    ['point with the wrong length', { outer: [[0, 0], [1, 0], [0]] }],
    [
      'non-number x coordinate',
      {
        outer: [
          [0, 0],
          [1, 0],
          ['0', 1]
        ]
      }
    ],
    [
      'non-number y coordinate',
      {
        outer: [
          [0, 0],
          [1, 0],
          [0, '1']
        ]
      }
    ],
    [
      'non-finite x coordinate',
      {
        outer: [
          [0, 0],
          [1, 0],
          [Number.POSITIVE_INFINITY, 1]
        ]
      }
    ],
    [
      'non-finite y coordinate',
      {
        outer: [
          [0, 0],
          [1, 0],
          [0, Number.POSITIVE_INFINITY]
        ]
      }
    ]
  ])('should reject %s', (_name, data) => {
    expect(() => compilePolygon(data)).toThrow(RangeError);
  });

  it('should remove consecutive duplicate vertices', () => {
    const compiled = compilePolygon({
      outer: [
        [0, 0],
        [4, 0],
        [4, 0],
        [4, 4],
        [0, 4]
      ]
    });

    expect(compiled.outer).toHaveLength(4);
    expect(triangleArea(compiled.positions, compiled.indices)).toBe(16);
  });

  it('normalizes long collinear runs and snapshots caller-owned coordinates', () => {
    const count = POLYGON_VERTEX_LIMIT * 2;
    const outer: Array<[number, number]> = Array.from({ length: count }, (_, index) => {
      const sideLength = count / 4;
      const offset = index % sideLength;
      switch (Math.floor(index / sideLength)) {
        case 0:
          return [offset, 0];
        case 1:
          return [sideLength, offset];
        case 2:
          return [sideLength - offset, sideLength];
        default:
          return [0, sideLength - offset];
      }
    });
    const compiled = compilePolygon({ outer });

    expect(compiled.outer).toEqual([
      [0, 0],
      [2_048, 0],
      [2_048, 2_048],
      [0, 2_048]
    ]);
    expect([...compiled.indices]).toEqual([3, 0, 1, 1, 2, 3]);
    expect(outer).toHaveLength(count);
    requiredAt(outer, 0)[0] = 10;
    expect(compiled.outer[0]).toEqual([0, 0]);
    expect(compiled.positions[0]).toBe(0);
  });

  it('should enforce the normalized vertex limit', () => {
    const outer = Array.from({ length: POLYGON_VERTEX_LIMIT + 1 }, (_, index) => {
      const angle = (index / (POLYGON_VERTEX_LIMIT + 1)) * Math.PI * 2;
      return [Math.cos(angle), Math.sin(angle)] as const;
    });
    expect(() => compilePolygon({ outer })).toThrow('normalized vertex limit');
  });

  it('accepts the raw vertex budget when redundant points normalize to one rectangle', () => {
    const outer = Array.from({ length: POLYGON_INPUT_VERTEX_LIMIT - 3 }, (): [number, number] => [0, 0]);
    outer.push([1, 0], [1, 1], [0, 1]);
    const compiled = compilePolygon({ outer });
    expect(compiled.outer).toHaveLength(4);
    expect(triangleArea(compiled.positions, compiled.indices)).toBe(1);
  });

  it('rejects excessive raw vertices before accessing their coordinates', () => {
    const outer = Array.from({ length: POLYGON_INPUT_VERTEX_LIMIT + 1 }, () => [0, 0]);
    Object.defineProperty(outer, 0, {
      get: () => {
        throw new Error('Coordinates must not be read before the budget check.');
      }
    });
    expect(() => compilePolygon({ outer })).toThrow('input vertex limit');
  });

  it('checks the combined raw budget before normalizing the outer ring or any holes', () => {
    const outer = [
      [0, 0],
      [4, 0],
      [0, 4]
    ];
    Object.defineProperty(outer, 0, {
      get: () => {
        throw new Error('The outer ring must not be normalized before checking all rings.');
      }
    });
    const hole = Array.from({ length: POLYGON_INPUT_VERTEX_LIMIT / 2 }, () => [1, 1]);
    expect(() => compilePolygon({ outer, holes: [hole, hole] })).toThrow('input vertex limit');
  });

  it('rejects excessive rings before accessing ring entries', () => {
    const holes = new Array(POLYGON_RING_LIMIT);
    Object.defineProperty(holes, 0, {
      get: () => {
        throw new Error('Ring entries must not be read before the budget check.');
      }
    });
    expect(() =>
      compilePolygon({
        outer: [
          [0, 0],
          [1, 0],
          [0, 1]
        ],
        holes
      })
    ).toThrow('ring limit');
  });
});

type Point = readonly [number, number];

function trianglePoints(positions: Float32Array, indices: Uint32Array, offset: number): [Point, Point, Point] {
  return [0, 1, 2].map(delta => {
    const vertex = requiredAt(indices, offset + delta) * 3;
    return [requiredAt(positions, vertex), requiredAt(positions, vertex + 1)] as const;
  }) as [Point, Point, Point];
}

function triangleArea(positions: Float32Array, indices: Uint32Array): number {
  let area = 0;
  for (let index = 0; index < indices.length; index += 3)
    area += cross(...trianglePoints(positions, indices, index)) / 2;
  return area;
}

function cross(first: Point, second: Point, third: Point): number {
  return (second[0] - first[0]) * (third[1] - first[1]) - (second[1] - first[1]) * (third[0] - first[0]);
}

function centroid(first: Point, second: Point, third: Point): Point {
  return [(first[0] + second[0] + third[0]) / 3, (first[1] + second[1] + third[1]) / 3];
}

function pointInPolygon(point: Point, data: PolygonGeometry): boolean {
  return pointInRing(point, data.outer) && !(data.holes ?? []).some(hole => pointInRing(point, hole));
}

function pointInRing(point: Point, ring: PolygonRing): boolean {
  let inside = false;
  for (let index = 0; index < ring.length; index += 1) {
    const start = requiredAt(ring, index);
    const end = requiredAt(ring, (index + 1) % ring.length);
    if (start[1] > point[1] !== end[1] > point[1]) {
      const crossing = start[0] + ((point[1] - start[1]) * (end[0] - start[0])) / (end[1] - start[1]);
      if (crossing > point[0]) inside = !inside;
    }
  }
  return inside;
}

function seededPolygon(seed: number, count = 12): PolygonGeometry {
  let state = seed;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const outer = Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2;
    const radius = index % 2 === 0 ? 18 : 13 + random();
    return [Math.cos(angle) * radius, Math.sin(angle) * radius] as const;
  });
  const centers = [
    [-7, -5],
    [6, -5],
    [-1, 7]
  ] as const;
  const holes = centers.map(([x, y]) => {
    const half = 0.8 + random() * 0.5;
    if (count >= 128)
      return Array.from({ length: 129 }, (_, index) => {
        const angle = (-index / 129) * Math.PI * 2;
        return [x + Math.cos(angle) * half, y + Math.sin(angle) * half] as const;
      });
    return [
      [x - half, y - half],
      [x - half, y + half],
      [x + half, y + half],
      [x + half, y - half]
    ] as const;
  });
  return { holes, outer };
}

function ringArea(ring: PolygonRing): number {
  let area = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const point = requiredAt(ring, index);
    const next = requiredAt(ring, (index + 1) % ring.length);
    area += point[0] * next[1] - next[0] * point[1];
  }
  return area / 2;
}

function triangleCrossesBoundary(triangle: [Point, Point, Point], data: PolygonGeometry): boolean {
  const rings = [data.outer, ...(data.holes ?? [])];
  return triangle.some((start, index) => {
    const end = requiredAt(triangle, (index + 1) % triangle.length);
    return rings.some(ring =>
      ring.some((boundaryStart, boundaryIndex) => {
        const boundaryEnd = requiredAt(ring, (boundaryIndex + 1) % ring.length);
        return properIntersection({ boundaryEnd, boundaryStart, end, start });
      })
    );
  });
}

function properIntersection(options: {
  readonly boundaryEnd: Point;
  readonly boundaryStart: Point;
  readonly end: Point;
  readonly start: Point;
}): boolean {
  const { boundaryEnd: fourth, boundaryStart: third, end: second, start: first } = options;
  if ([first, second].some(point => [third, fourth].some(candidate => pointsNear(point, candidate)))) return false;
  if (
    pointNearSegment(first, third, fourth) ||
    pointNearSegment(second, third, fourth) ||
    pointNearSegment(third, first, second) ||
    pointNearSegment(fourth, first, second)
  )
    return false;
  const firstSide = cross(first, second, third);
  const secondSide = cross(first, second, fourth);
  const thirdSide = cross(third, fourth, first);
  const fourthSide = cross(third, fourth, second);
  return firstSide * secondSide < 0 && thirdSide * fourthSide < 0;
}

function pointsNear(left: Point, right: Point): boolean {
  return Math.abs(left[0] - right[0]) < 0.00001 && Math.abs(left[1] - right[1]) < 0.00001;
}

function pointNearSegment(point: Point, start: Point, end: Point): boolean {
  const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
  if (length === 0 || Math.abs(cross(start, end, point)) / length >= 0.00001) return false;
  return (
    point[0] >= Math.min(start[0], end[0]) - 0.00001 &&
    point[0] <= Math.max(start[0], end[0]) + 0.00001 &&
    point[1] >= Math.min(start[1], end[1]) - 0.00001 &&
    point[1] <= Math.max(start[1], end[1]) + 0.00001
  );
}
