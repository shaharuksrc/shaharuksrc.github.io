// A small HNSW index over 2D points: real layers, real pruned links, real search.

export function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Points in loose clusters around `centres`; each centre is itself a point. */
export function makePoints(centres, count, seed = 7) {
  const rand = random(seed);
  const normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const points = centres.map(([x, z]) => ({ x, z, level: 0 }));
  while (points.length < count) {
    const [cx, cz] = centres[Math.floor(rand() * centres.length)];
    const loose = rand() < 0.35;
    const x = loose ? rand() * 2 - 1 : cx + normal() * 0.17;
    const z = loose ? rand() * 2 - 1 : cz + normal() * 0.17;
    if (Math.abs(x) > 1 || Math.abs(z) > 1) continue;
    const r = rand();
    points.push({ x, z, level: r < 0.03 ? 2 : r < 0.17 ? 1 : 0 });
  }
  return points;
}

/** Links per layer, using HNSW's rule: skip a neighbour that is closer to one already linked. */
export function buildIndex(points, links = 5) {
  const layers = [0, 1, 2].map((level) => {
    const members = points.flatMap((p, i) => (p.level >= level ? [i] : []));
    const neighbours = new Map(members.map((i) => [i, new Set()]));
    for (const i of members) {
      const near = members.filter((j) => j !== i).sort((a, b) => distance(points[i], points[a]) - distance(points[i], points[b]));
      const chosen = [];
      for (const j of near) {
        if (chosen.length === links) break;
        if (chosen.every((c) => distance(points[j], points[c]) > distance(points[j], points[i]))) chosen.push(j);
      }
      for (const j of chosen) {
        neighbours.get(i).add(j);
        neighbours.get(j).add(i);
      }
    }
    return { members, neighbours };
  });
  return { points, layers, entry: layers[2].members[0] };
}

/** Descend greedily through the upper layers, then best-first search on the bottom one. */
export function searchIndex({ points, layers, entry }, query, { k = 10, ef = 24 } = {}) {
  const computed = new Map();
  const dist = (i) => {
    if (!computed.has(i)) computed.set(i, distance(points[i], query));
    return computed.get(i);
  };
  const paths = [];
  let current = entry;
  for (let level = layers.length - 1; level > 0; level--) {
    const path = [current];
    for (;;) {
      let best = current;
      for (const j of layers[level].neighbours.get(current)) if (dist(j) < dist(best)) best = j;
      if (best === current) break;
      path.push((current = best));
    }
    paths[level] = path;
  }

  const parent = new Map([[current, null]]);
  const frontier = [current];
  let kept = [current];
  while (frontier.length) {
    frontier.sort((a, b) => dist(a) - dist(b));
    const next = frontier.shift();
    if (kept.length >= ef && dist(next) > dist(kept.at(-1))) break;
    for (const j of layers[0].neighbours.get(next)) {
      if (parent.has(j)) continue;
      parent.set(j, next);
      if (kept.length < ef || dist(j) < dist(kept.at(-1))) {
        frontier.push(j);
        kept = [...kept, j].sort((a, b) => dist(a) - dist(b)).slice(0, ef);
      }
    }
  }
  paths[0] = [];
  for (let i = kept[0]; i !== null; i = parent.get(i)) paths[0].unshift(i);

  const found = kept.slice(0, k);
  const exact = points.map((_, i) => i).sort((a, b) => distance(points[a], query) - distance(points[b], query)).slice(0, k);
  return { paths, found, distances: computed.size, recall: found.filter((i) => exact.includes(i)).length / k };
}
