import { buildMultimodalRouter } from '../algorithms/multimodal-graph.js';
export class GraphService {
  constructor(repository) { this.repository = repository; this.cache = null; this.buildCount = 0; this.revision = 0; }
  invalidate() { this.revision++; this.cache = null; }
  async withMutation(work) {
    const previous = this.mutationTail || Promise.resolve();
    let release;
    this.mutationTail = new Promise(resolve => { release = resolve; });
    await previous;
    try { return await work(); } finally { release(); }
  }
  async get() {
    if (this.cache) return this.cache;
    if (this.loading) { await this.loading; return this.get(); }
    const revision = this.revision;
    this.loading = (async () => {
      const graph = await this.repository.read();
      const matrix = buildMultimodalRouter(graph.nodes, graph.edges);
      this.buildCount++;
      if (revision === this.revision) this.cache = { ...graph, matrix };
    })();
    try { await this.loading; } finally { this.loading = null; }
    return this.get();
  }
  async publicGraph() { const { matrix, ...graph } = await this.get(); return { ...graph, cache_builds: this.buildCount }; }
}
