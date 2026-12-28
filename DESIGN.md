# Design

A dark page of working instruments. Each project shows how it works instead of describing it.

- **Hero:** a real HNSW index (`src/lib/hnsw.js`). The cursor is the query, and every number shown is computed live.
- **Instruments:** one per project in `src/components/instruments`. Generated data is always labelled; measured data states its conditions.
- **Theme:** dark by default for everyone. Light applies only when a visitor picks it.
- **Writing:** one category per post and a few tags, defined in `src/data/topics.js`. Each has its own page.
- **Colour:** neutral except for heat. `--heat` and `--glow` mean "active, near or costly", plus the primary button.
- **Type:** Schibsted Grotesk throughout, large headings with tight tracking.
- **Motion:** only in the hero and instruments, only while visible, and off under reduced motion.
