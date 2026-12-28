// A post has one category (what kind of post it is) and a few tags (what it covers).
export const categories = {
  ai: { name: 'AI', summary: 'Agents, retrieval, evals and the engineering around language models.' },
  databases: { name: 'Databases', summary: 'PostgreSQL and vector search, from query plans to storage.' },
  performance: { name: 'Performance', summary: 'Benchmarking, latency, capacity and measuring things honestly.' },
};

// Tags are lowercase words and hyphens. Only names that need other capitals are listed.
const names = {
  mcp: 'MCP', rag: 'RAG', llm: 'LLM', hnsw: 'HNSW', sql: 'SQL', wal: 'WAL', io: 'I/O',
  'text-to-sql': 'Text-to-SQL', postgresql: 'PostgreSQL', pgvector: 'pgvector', pgbench: 'pgbench', opentelemetry: 'OpenTelemetry',
};
export const tagName = (tag) => names[tag] ?? (tag[0].toUpperCase() + tag.slice(1)).replaceAll('-', ' ');
