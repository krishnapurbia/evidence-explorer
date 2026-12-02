# Evidence Explorer

The COL764 Assignment 4 multi-hop question-answering agent, extended with a Python backend, TypeScript Live Lab and a clearly labeled secondary enterprise dataset. Presented by Krishna Purbia.

**Website:** https://krishnapurbia.github.io/evidence-explorer/

**Live Lab:** https://krishnapurbia.github.io/evidence-explorer/live.html

## Live backend and project continuity

`backend/agent.py` matches the final V69 implementation except for its exception import. The original submission is untouched. The web tool layer provides live corpus retrieval and an HTTPS OpenAI-compatible model adapter. Original course data and its fixed index are loaded from a private `ASSIGNMENT_STARTER` mount; they are not republished.

The secondary dataset demonstrates invoice → purchase order → goods receipt → matching policy. It contains synthetic records and a separate small search index. The invoice check is deterministic, not an AI diagnosis or a SAP integration. The same V69 agent can query these text records when independent model access is configured.

The backend is implemented and tested locally. Public GitHub Pages serves the interface and recorded previews; a cloud backend and model access still need configuration for public live questions.

Use Python 3.13 and your configured environment:

```sh
pip install -r requirements.txt
uvicorn backend.main:app --env-file .env --host 127.0.0.1 --port 8000 --workers 1
```

Copy `.env.example` to `.env` first. Blank model settings still permit synthetic API checks and search. Open http://127.0.0.1:8000/live.html; API docs are at `/docs`. See [RUNBOOK.md](RUNBOOK.md) for model configuration, the original corpus mount, Docker/Render deployment and a demo script. Course credentials are not reused automatically.

```sh
python -m unittest backend.test_api -v
npm ci
npm run build
node scripts/check-live-ui.mjs
```

Model transport is stubbed in integration tests to verify wiring, not model accuracy. Limits are single-process and in memory; the runbook explains their production limitations.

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
- TypeScript Live Lab with backend connection settings, live retrieval and model answers
- Three labeled synthetic invoice cases, including missing evidence

## Evaluation and limitations

The final-code official entry 279 scored S=0.552436 on 300 public-development questions, all completed. Local V69 cached replay S=0.555369 is a separate observation, not a fresh run. The local baseline scored S=0.207747, with 39 failures retained in the 300-question aggregate. These measurements differ in run mode and do not establish hidden-test performance or causal gains.

Examples are selected successful cases. Queries and ranked titles come from the V63 cached trajectory source reused for the V69 output replay. No fresh runtime or latency is claimed. Source pages may differ from the course corpus snapshot. Full corpus, model prompts, private configuration, and credentials are excluded.

## Hosting

The `docs/` directory is a dependency-free static site suitable for GitHub Pages. Configure Pages to deploy from the `main` branch and `/docs` directory. All asset paths are relative, so project-subpath hosting works.

GitHub Pages cannot execute Python. Deploy the included backend separately, using your own model credentials and permitted data. A Dockerfile and Render blueprint are included. In the Live Lab, configure the API URL through connection settings. Saved previews are never labeled as live responses.

`scripts/prepare.mjs` is a one-time export utility requiring the original private assignment workspace; normal operation and validation do not need that workspace.

## Provenance

Codex authored the assignment implementation and local workflow as disclosed in the original materials, and assisted with the website. The technical report is included unchanged. The website does not claim unaided authorship. Demonstration data contains only questions, answers, search queries, document identifiers/titles, and aggregate metrics. Source links are provided for attribution and inspection.
