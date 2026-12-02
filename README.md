# Evidence Explorer

A browser-based portfolio demo of the COL764 Assignment 4 multi-hop question-answering agent, presented by Krishna Purbia.

## Run locally

Requires Node.js 20 or newer. No dependencies or API keys required.

```sh
npm start
```

Open http://127.0.0.1:4173. Run `npm run check` to validate the exported examples and assets.

For interaction checks, run `npm ci` and `node scripts/check-ui.mjs`. These validate the rendered DOM and interactions; they do not replace visual browser QA.

## What works

- Six searchable recorded development examples
- Actual retrieval queries and ranked document titles
- Agent-selected citations linked to current Wikipedia pages
- Per-example baseline comparison and aggregate evaluation
- Responsive interface, keyboard-accessible tabs, downloadable technical report

## Evaluation and limitations

The final-code official entry 279 scored S=0.552436 on 300 public-development questions, all completed. Local V69 cached replay S=0.555369 is a separate observation, not a fresh run. The local baseline scored S=0.207747, with 39 failures retained in the 300-question aggregate. These measurements differ in run mode and do not establish hidden-test performance or causal gains.

Examples are selected successful cases. Queries and ranked titles come from the V63 cached trajectory source reused for the V69 output replay. No fresh runtime or latency is claimed. Source pages may differ from the course corpus snapshot. Full corpus, model prompts, private configuration, and credentials are excluded.

## Hosting

The `docs/` directory is a dependency-free static site suitable for GitHub Pages. Configure Pages to deploy from the `main` branch and `/docs` directory. All asset paths are relative, so project-subpath hosting works.

GitHub Pages cannot execute the Python agent. This release is explicitly a recorded explorer. A live version requires a separately deployed backend, permitted corpus, independent model credentials, and request limits. No simulated live mode is included.

`scripts/prepare.mjs` is a one-time export utility requiring the original private assignment workspace; normal operation and validation do not need that workspace.

## Provenance

Codex authored the assignment implementation and local workflow as disclosed in the original materials, and assisted with the website. The technical report is included unchanged. The website does not claim unaided authorship. Demonstration data contains only questions, answers, search queries, document identifiers/titles, and aggregate metrics. Source links are provided for attribution and inspection.
