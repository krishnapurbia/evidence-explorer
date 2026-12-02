# Evidence Explorer: deploy and operate

## Scope

Evidence Explorer uses a bounded multi-hop retrieval agent in `backend/agent.py`. The knowledge collection and fixed BM25 index load through a compatible private toolkit mounted using `CORPUS_STARTER`. Full knowledge-base data is not included in this public repository or Docker image.

The secondary dataset consists of synthetic invoice, purchase order, receipt and policy documents. It has its own small BM25 index. It is not a SAP connector or a validated implementation of SAP matching rules.

## Local setup

Use Python 3.13 and Node.js 20 or newer. Create an environment with your preferred package manager, then:

```sh
pip install -r requirements.txt
npm ci
npm run build
```

Copy `.env.example` to `.env`. Set `CORPUS_STARTER` to the absolute path of a compatible toolkit directory containing `a4/`, `data/corpus.jsonl`, and `data/bm25/`. The corpus loads once at startup. The process needs enough memory for the index and corpus.

For generated answers, configure your own `LLM_BASE_URL` (HTTPS OpenAI-compatible endpoint including `/v1`), `LLM_MODEL`, and `LLM_API_KEY`. With these blank, synthetic investigations and dataset search work, while `/api/ask` returns an explicit 503.

```sh
uvicorn backend.main:app --env-file .env --host 127.0.0.1 --port 8000 --workers 1
```

Open http://127.0.0.1:8000/live.html. The client automatically uses the same origin. API documentation is at `/docs`; because the static website also uses a directory called docs, the URL `/docs` refers to FastAPI's interactive API documentation, not the filesystem directory.

## Hosted backend

The frontend remains on GitHub Pages. The Python API must run on a server host. `Dockerfile` and `render.yaml` are supplied for deployment from this repository. No external backend has been provisioned automatically.

1. Connect the repository to your hosting account and deploy the Docker service.
   For Blueprint Name, use `evidence-explorer-demo`; select branch `main` and path `render.yaml`. The default Blueprint needs no API keys and starts with synthetic records, live document search over those records, and deterministic invoice checks. Add model configuration later to enable generated answers.
2. Set model environment variables through the host's secret settings, not committed files.
3. Optionally set `API_TOKEN` for visitor authentication. Share only this access token with approved demo users, never the provider key.
4. Keep `ALLOWED_ORIGINS` limited to the deployed frontend origin and any local development origins you use.
5. Use `/api/health` as the health check. Confirm `enterprise_ready`, `course_ready` and `model_ready` separately.
6. Open the public Live Lab, expand Backend connection settings, and enter the backend URL. The URL is saved only for the browser session; the access token stays in page memory and is cleared on reload.
7. To enable the knowledge collection remotely, mount the permitted toolkit and data on the host and set `CORPUS_STARTER`. Use data you are permitted to deploy. The public source ships without the private collection.

The Docker deployment starts with synthetic data only. A missing knowledge collection does not silently switch a request to another dataset. Saved synthetic previews remain available if the backend is unavailable; their label changes explicitly.

## Demo script

1. Show the question → intermediate entity → second retrieval → cited answer pattern using recorded investigations.
2. In the Live Lab, choose the knowledge base and search for a new query. Expand retrieved passages.
3. With model access configured, ask the agent a two-hop question. Inspect citations and actual search queries. Explain that citation selection is heuristic.
4. Switch to the enterprise dataset and ask: “How many units were received for the purchase order linked to invoice INV-1042?” Expected record value: 80 units. The model's success is not guaranteed.
5. Without any model access, enter “Why is INV-1042 blocked?” and choose **Explain invoice**. Show the check results, source records, next step and report download. This is a template-based investigation of the invoice ID, not open-ended language understanding.
6. Filter the six invoices by finding or search their suppliers. INV-1042 has an excess of 20 units; INV-1043 lacks a receipt; INV-1044 passes the limited checks; INV-1045 has a unit-price difference; INV-1046 has quantity and price differences; INV-1047 references an unavailable purchase order. No payment release is authorized.
7. State which parts are live, recorded, synthetic, and still unvalidated with real customers. Explain invoice works from saved, labeled previews if the backend is unavailable; live record search still needs the backend.

## Limits and failure handling

- Five searches, six model calls, 256 completion tokens per model call; a 60-second soft time budget checked between operations.
- An individual HTTP provider operation has at most an 18-second timeout (bounded by remaining time). HTTP timeouts are not a hard process execution deadline.
- At most two model requests run concurrently. Sixty API operations per minute and thirty model investigations per UTC day are the single-process defaults.
- Rate limits are in memory, reset on restart, and are not shared across replicas. Run one worker; configure a provider-side spend cap before exposing a model publicly. Use gateway/shared-store quotas before scaling.
- Prompt length uses a conservative character guard rather than an exact model tokenizer. Recorded benchmark results cannot be attributed to a different adapter or model configuration.
- An answer with citations is not independently verified. Empty answers or missing citations are reported as insufficient evidence. Provider errors return a redacted error; no fallback answer is fabricated.
- Logs contain request IDs, dataset names, call counts and timing, not prompts, answers, model credentials or document contents. There is no persistent customer data, approval workflow, ERP write operation or claimed customer adoption in this release.

## Validation

```sh
python -m unittest backend.test_api -v
npm run build
npm run check
npm run check:ui
node scripts/check-live-ui.mjs
```

Backend tests use a stubbed model only to verify transport, budgets and agent wiring; they do not measure model accuracy. Synthetic cases exercise separate and combined quantity/price differences, missing records and passing checks. UI checks cover filters, invoice-ID explanations, saved-mode fallback, invalid/ambiguous IDs and report downloads. Browser DOM tests check interactions but do not establish visual layout quality.
