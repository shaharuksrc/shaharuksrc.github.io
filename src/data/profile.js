// All site copy lives here, apart from posts in src/content/writing.

export const me = {
  name: 'Shaharuk Shaikh',
  role: 'Staff Engineer',
  focus: 'Distributed databases, vector search and platform engineering',
  company: 'Yugabyte',
  location: 'Pune, India',
  careerStart: '2015-10-01', // the years of experience shown are counted from here at build time
};

export const links = {
  github: 'https://github.com/shaharuksrc',
  linkedin: 'https://www.linkedin.com/in/shaharuk-shaikh-126b93116/',
  email: 'shaharukshaikh.18@gmail.com',
};

export const work = [
  {
    id: 'quantization',
    stack: ['HNSW', 'VectorDBBench', 'YugabyteDB'],
    title: 'Vector index quantization',
    summary: 'Smaller vectors in YugabyteDB’s HNSW index, without giving up recall.',
    body: [
      'Every step of an HNSW search reads full float32 vectors, so large indexes outgrow the cache. I prototyped two narrower encodings: float16 for capacity, and int8 with a float16 reranking pass for speed.',
      'I also modelled the ceiling. In this setup only about 30% of query time depends on vector size, which puts the limit for any encoding near 1.43 times the baseline.',
    ],
    result: '+32.8%',
    resultNote:
      'throughput for int8 against float32, with recall within 0.01%. VectorDBBench, 1M 768-dimension vectors, k=100, ef_search 200, 30 clients, RF1. Open draft, not yet merged.',
    links: [
      { label: 'Overview PR', href: 'https://github.com/yugabyte/yugabyte-db/pull/33806' },
      { label: 'int8 PR', href: 'https://github.com/yugabyte/yugabyte-db/pull/33809' },
    ],
    tags: ['vector', 'performance', 'hnsw'],
  },
  {
    id: 'autoscaling',
    half: true,
    stack: ['YugabyteDB Aeon', 'Capacity planning', 'Design review'],
    title: 'Aeon autoscaling',
    summary: 'Deciding when a managed database cluster should grow or shrink.',
    body: [
      'Scale too late and the cluster is already struggling. Scale too eagerly and it never stops moving data around.',
      'I led the performance design review across the cloud and database teams, and defined the signals that trigger scaling: CPU and connection use.',
    ],
    resultNote: 'In early access in YugabyteDB Aeon, Yugabyte’s managed service, since October 2026.',
    links: [{ label: 'Product docs', href: 'https://docs.yugabyte.com/stable/yugabyte-cloud/cloud-clusters/autoscaling/' }],
    tags: ['databases', 'platform', 'cost', 'performance'],
  },
  {
    id: 'sizing',
    half: true,
    stack: ['Go', 'PostgreSQL', 'yb-voyager'],
    title: 'Migration sizing calculator',
    summary: 'Tells teams what cluster they need before they migrate.',
    body: [
      'Moving to a distributed database raises questions that are expensive to get wrong: how many nodes, how many cores, which tables to shard. I designed the calculator in the open-source yb-voyager that answers them from measured experiments rather than rules of thumb.',
      'It also estimates import time, and I refresh its data for new YugabyteDB releases.',
    ],
    result: '42',
    resultNote: 'merged pull requests in yb-voyager.',
    links: [
      { label: 'Merged PRs', href: 'https://github.com/yugabyte/yb-voyager/pulls?q=is%3Apr+author%3Ashaharuksrc+is%3Amerged' },
    ],
    tags: ['databases', 'performance', 'cost'],
  },
  {
    id: 'perfservice',
    stack: ['Python', 'Terraform', 'AWS', 'GCP', 'Azure'],
    title: 'PerfService',
    summary: 'The self-service benchmarking platform Yugabyte engineers run on.',
    body: [
      'Benchmarking a distributed database means building a cluster, loading it, running the test, reading the result and tearing everything down. I designed and built PerfService end to end to do all of that on AWS, GCP and Azure, with scheduling, monitoring and cleanup built in.',
      'It runs TPC-C up to 10,000 warehouses, YCSB, sysbench and BenchBase.',
    ],
    result: '80%',
    resultNote: 'lower cloud spend on benchmarking. Yugabyte Impact Award, 2022.',
    links: [],
    tags: ['platform', 'cost', 'performance', 'terraform'],
  },
  {
    id: 'perf-sentry',
    half: true,
    stack: ['AI agents', 'Claude', 'Python'],
    title: 'Perf-Sentry',
    summary: 'An AI agent that finds performance regressions and traces their cause.',
    body: [
      'Nightly benchmarks only help if someone reads them. Perf-Sentry scans the results on three release branches, bisects each regression to a suspect build and files an issue with a full report.',
      'I also packaged the workflow as Claude skills, so any engineer can start a nightly test or a full regression analysis with one command.',
    ],
    result: '80%',
    resultNote: 'less effort spent on regression triage.',
    links: [],
    tags: ['agents', 'performance'],
  },
  {
    id: 'featurebench',
    half: true,
    stack: ['Java', 'BenchBase', 'YAML'],
    title: 'FeatureBench',
    summary: 'Microbenchmarks for one database feature at a time.',
    body: [
      'Standard benchmarks can hide a slowdown in a single feature. FeatureBench extends BenchBase so an engineer can describe a focused workload in YAML and run it against each build.',
      'It feeds the nightly regression pipelines I built. Together they have caught more than 100 bugs before release.',
    ],
    result: '60',
    resultNote: 'merged pull requests in Yugabyte’s public BenchBase fork.',
    links: [
      { label: 'Merged PRs', href: 'https://github.com/yugabyte/benchbase/pulls?q=is%3Apr+author%3Ashaharuksrc+is%3Amerged' },
    ],
    tags: ['performance', 'databases', 'benchmarking', 'testing'],
  },
];

export const leadership = [
  {
    title: 'Settle choices with evidence',
    body: 'Several teams had a stake in which index library YugabyteDB’s vector search would build on. I ran the 1M and 10M vector benchmarks that settled it.',
  },
  {
    title: 'Lead design across teams',
    body: 'I have led design reviews for four systems: Aeon autoscaling, migration sizing, PerfService and Perf-Sentry.',
  },
  {
    title: 'Keep comparisons fair',
    body: 'I compare systems at equal spend and equal recall. When the data doesn’t support a claim, I say so and write the one it does support.',
  },
  {
    title: 'Grow engineers',
    body: 'I mentored three engineers who reported to me, through to their first production features.',
  },
];

// Articles published elsewhere. Posts on this site live in src/content/writing.
export const writing = [
  {
    id: 'testing-post',
    title: 'How We Test Distributed PostgreSQL Performance and Scalability',
    label: 'How we test PostgreSQL',
    where: 'Yugabyte blog',
    date: '2024-08-05',
    summary: 'How YugabyteDB is tested for performance and scale, from daily TPC-C runs to a 100,000-warehouse test.',
    href: 'https://www.yugabyte.com/blog/testing-distributed-postgresql/',
    category: 'performance',
    tags: ['benchmarking', 'postgresql', 'testing'],
  },
];

export const experience = [
  {
    id: 'yugabyte', org: 'Yugabyte', role: 'Staff Engineer', years: '2021 to present',
    body: 'I work across the database, cloud and migration teams on vector search, autoscaling and capacity planning. I also build the platforms behind those decisions: self-service benchmarking, nightly regression pipelines and AI tooling.',
    stack: ['Python', 'Java', 'Go', 'Kubernetes', 'Terraform', 'PostgreSQL'],
  },
  {
    id: 'nuance', org: 'Nuance Communications', role: 'Software Development Engineer in Test', years: '2019 to 2021',
    body: 'Built the Python test framework and CI/CD pipelines that qualified speech recognition releases across languages.',
    stack: ['Python', 'CI/CD'],
  },
  {
    id: 'converged', org: 'Converged Data Technologies', role: 'Software Development Engineer in Test', years: '2018 to 2019',
    body: 'Built test frameworks and SDKs for an Apache Spark ETL product. Cut manual release effort by 90%.',
    stack: ['Java', 'Python', 'Apache Spark'],
  },
  {
    id: 'accenture', org: 'Accenture', role: 'Software Development Engineer in Test', years: '2015 to 2018',
    body: 'Founding member of the team behind a test framework for Barclays online banking. It reached 70% automation in 10 months.',
    stack: ['Selenium', 'Cucumber'],
  },
];
