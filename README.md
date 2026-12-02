# Evidence Explorer

**Connected knowledge. Traceable answers.**

Evidence Explorer answers questions across linked documents and exposes the retrieval path behind each result. Search a knowledge base, inspect source passages, compare retrieval strategies, and explore business-record investigations.

[Explore the product](https://krishnapurbia.github.io/evidence-explorer/) · [Open the Live Lab](https://krishnapurbia.github.io/evidence-explorer/live.html)

## Capabilities

- Multi-hop question answering: resolve an intermediate entity, retrieve again, and produce a concise answer with selected citations.
- Inspectable evidence: expand source records and follow actual search queries.
- Python API: document retrieval, model-backed answers, validated inputs, request budgets and redacted provider errors.
- TypeScript client: connect a backend, select a dataset, and investigate new questions.
- Invoice workbench: filter six synthetic scenarios by supplier, description or finding; inspect quantity and price checks, missing records, and suggested next steps.
- Rule-based explanations: enter a known invoice ID and choose **Explain invoice**. No model API key is needed. Download a JSON investigation report with source records and its live/saved origin label.
- Evaluation: compare single-search and iterative retrieval using recorded development results.

## Architecture

```text
TypeScript client → FastAPI → bounded retrieval agent
                                  ├─ BM25 knowledge index
                                  ├─ Synthetic business records
                                  └─ OpenAI-compatible model endpoint
```

The public frontend is deployed on GitHub Pages and automatically connects to the [live Python API](https://evidence-explorer-api.onrender.com). Live retrieval and deterministic invoice checks are available for the synthetic records. Quantity differences, price differences, combined discrepancies, missing receipts and missing purchase orders are covered. Generated answers additionally require a configured model; the larger knowledge collection requires its private data mount. Saved examples remain available if the live service is unavailable and are explicitly labeled.

## Run locally

Use Python 3.13 and Node.js 20 or newer. In your Python environment:

```sh
pip install -r requirements.txt
```

Copy `.env.example` to `.env`, then start the service:

```sh
uvicorn backend.main:app --env-file .env --host 127.0.0.1 --port 8000 --workers 1
```

Open http://127.0.0.1:8000/live.html. Interactive API documentation is at `/docs`. Synthetic search and deterministic invoice checks need no model credentials. Set `LLM_BASE_URL`, `LLM_MODEL` and `LLM_API_KEY` for model-backed questions. Set `CORPUS_STARTER` to a compatible private knowledge-base toolkit containing `a4/`, `data/corpus.jsonl` and `data/bm25/` to enable the larger knowledge collection.

To serve just the static website, run `npm start` and open http://127.0.0.1:4173.

## Develop and validate

```sh
npm ci
npm run build
npm run check
npm run check:ui
node scripts/check-live-ui.mjs
python -m unittest backend.test_api -v
```

API tests cover retrieval, input validation, authentication, CORS, budgets, provider errors and agent integration. Model transport is stubbed in integration tests; these checks do not measure model accuracy. DOM checks exercise interface behavior without claiming visual browser verification.

## Deploy

The repository includes a Dockerfile, a Render blueprint and a [deployment runbook](RUNBOOK.md). Model credentials belong in server environment variables. The Live Lab accepts a backend URL and an optional session access token; no model keys are embedded in the frontend.

## Data and evaluation

Recorded examples were selected for successful answers and include actual search queries, document titles and citations. The evaluation table distinguishes a fresh baseline from a cached iterative replay. It does not establish current live-model accuracy, latency, or customer outcomes. Read the [architecture and evaluation notes](https://krishnapurbia.github.io/evidence-explorer/technical-notes.html) for details.

Business records and matching rules are synthetic; there is no SAP integration. Full corpus contents, model prompts and credentials are excluded from the public demo export. Source links can differ from the indexed snapshots.

Built by Krishna Purbia with Codex-assisted implementation and tooling.
