/**
 * Creates a shortest-path index for a weighted directed graph.
 * Dijkstra is run lazily for each requested source and its results are cached,
 * so repeated cost lookups and path reconstructions from the same source reuse
 * the same search tree.
 *
 * @param {string[]} vertices Graph vertex identifiers.
 * @param {{ source: string, target: string, cost: number }}[] edges Directed edges.
 * @returns {{ vertices: string[], cost: Function, predecessor: Function, reconstruct: Function }}
 */
export function dijkstra(vertices, edges) {
  const index = new Map(vertices.map((id, position) => [id, position]));
  const adjacency = Array.from({ length: vertices.length }, () => []);
  const searches = new Map();

  for (const edge of edges) {
    const source = index.get(edge.source);
    const target = index.get(edge.target);

    if (
      source === undefined ||
      target === undefined ||
      !Number.isFinite(edge.cost) ||
      edge.cost < 0
    ) {
      throw new Error('Invalid edge');
    }

    adjacency[source].push({ target, edge });
  }

  function push(queue, value) {
    let position = queue.length;
    queue.push(value);

    while (position > 0) {
      const parent = Math.floor((position - 1) / 2);
      if (queue[parent].distance <= value.distance) break;
      queue[position] = queue[parent];
      position = parent;
    }

    queue[position] = value;
  }

  function pop(queue) {
    const first = queue[0];
    const last = queue.pop();
    if (queue.length === 0) return first;

    let position = 0;
    while (true) {
      const left = position * 2 + 1;
      const right = left + 1;
      if (left >= queue.length) break;

      let smallest = left;
      if (right < queue.length && queue[right].distance < queue[left].distance) smallest = right;
      if (queue[smallest].distance >= last.distance) break;

      queue[position] = queue[smallest];
      position = smallest;
    }

    queue[position] = last;
    return first;
  }

  function searchFrom(source) {
    const sourceIndex = index.get(source);
    if (sourceIndex === undefined) return null;
    if (searches.has(sourceIndex)) return searches.get(sourceIndex);

    const distances = new Float64Array(vertices.length);
    distances.fill(Infinity);
    const previous = new Int32Array(vertices.length);
    previous.fill(-1);
    const previousEdges = Array(vertices.length).fill(null);
    const queue = [];

    distances[sourceIndex] = 0;
    push(queue, { vertex: sourceIndex, distance: 0 });

    while (queue.length > 0) {
      const current = pop(queue);
      if (current.distance !== distances[current.vertex]) continue;

      for (const { target, edge } of adjacency[current.vertex]) {
        const candidate = current.distance + edge.cost;
        if (candidate >= distances[target]) continue;

        distances[target] = candidate;
        previous[target] = current.vertex;
        previousEdges[target] = edge;
        push(queue, { vertex: target, distance: candidate });
      }
    }

    const result = { distances, previous, previousEdges };
    searches.set(sourceIndex, result);
    return result;
  }

  return {
    vertices,

    cost(source, target) {
      const targetIndex = index.get(target);
      if (targetIndex === undefined) return Infinity;
      return searchFrom(source)?.distances[targetIndex] ?? Infinity;
    },

    predecessor(source, target) {
      const targetIndex = index.get(target);
      if (targetIndex === undefined) return null;
      const previous = searchFrom(source)?.previous[targetIndex] ?? -1;
      return previous < 0 ? null : vertices[previous];
    },

    reconstruct(source, target) {
      const start = index.get(source);
      const end = index.get(target);
      if (start === undefined || end === undefined) return null;

      const search = searchFrom(source);
      if (!search || !Number.isFinite(search.distances[end])) return null;

      const path = [end];
      while (path.at(-1) !== start) {
        const previous = search.previous[path.at(-1)];
        if (previous < 0 || path.length > vertices.length) {
          throw new Error('Inconsistent predecessor tree');
        }
        path.push(previous);
      }

      path.reverse();
      return {
        vertices: path.map(position => vertices[position]),
        edges: path.slice(1).map(targetIndex => search.previousEdges[targetIndex]),
        cost: search.distances[end],
      };
    },
  };
}
