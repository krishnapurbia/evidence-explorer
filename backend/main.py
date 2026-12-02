"""Evidence Explorer search and question-answering API."""
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from pathlib import Path
from collections import deque
from typing import Literal
import logging
import os
import sys
import threading
import time
import uuid
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
from . import enterprise
from .runtime import Tools, ModelUnavailable, public_passage
from .agent import run

logger = logging.getLogger('evidence_explorer')
ROOT = Path(__file__).resolve().parent.parent


@dataclass
class Settings:
    assignment_starter: str = field(default_factory=lambda: os.getenv('CORPUS_STARTER', os.getenv('ASSIGNMENT_STARTER', '')))
    llm_api_key: str = field(default_factory=lambda: os.getenv('LLM_API_KEY', ''))
    llm_model: str = field(default_factory=lambda: os.getenv('LLM_MODEL', ''))
    llm_base_url: str = field(default_factory=lambda: os.getenv('LLM_BASE_URL', ''))
    api_token: str = field(default_factory=lambda: os.getenv('API_TOKEN', ''))
    origins: str = field(default_factory=lambda: os.getenv('ALLOWED_ORIGINS', 'https://krishnapurbia.github.io,http://127.0.0.1:4173,http://localhost:4173'))
    minute_limit: int = 60
    daily_model_limit: int = field(default_factory=lambda: int(os.getenv('DAILY_MODEL_REQUEST_LIMIT', '30')))

    @property
    def model_ready(self):
        return bool(self.llm_api_key and self.llm_model and self.llm_base_url.startswith('https://'))


class Question(BaseModel):
    question: str = Field(min_length=3, max_length=1000)
    dataset: Literal['course', 'enterprise'] = 'course'

    @field_validator('question')
    @classmethod
    def strip_question(cls, value):
        if len(value.strip()) < 3:
            raise ValueError('Enter a nonblank question with at least three characters')
        return value.strip()


class Search(Question):
    k: int = Field(default=5, ge=1, le=10)


def create_app(settings=None, course_engine=None):
    settings = settings or Settings()
    engines = {'enterprise': enterprise.engine()}
    if course_engine is not None:
        engines['course'] = course_engine
    state_lock = threading.Lock()
    active = threading.BoundedSemaphore(2)
    requests_window = deque()
    model_day, model_used = [0], [0]

    @asynccontextmanager
    async def lifespan(app):
        if settings.assignment_starter and 'course' not in engines:
            starter = Path(settings.assignment_starter).resolve()
            if not (starter / 'a4' / 'data.py').is_file():
                raise RuntimeError('CORPUS_STARTER does not contain the required index toolkit')
            sys.path.insert(0, str(starter))
            from a4.data import SearchEngine
            engines['course'] = SearchEngine.load(str(starter / 'data'))
        yield

    app = FastAPI(title='Evidence Explorer API', version='2.1.0', lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=settings.origins.split(','),
                       allow_methods=['GET', 'POST'], allow_headers=['Content-Type', 'Authorization'])

    def gate(request, model=False):
        if settings.api_token:
            import secrets
            if not secrets.compare_digest(request.headers.get('authorization', ''), 'Bearer ' + settings.api_token):
                raise HTTPException(401, 'Valid API access token required')
        now = time.monotonic()
        with state_lock:
            # A bounded global budget avoids untrusted proxy headers and unbounded per-IP state.
            while requests_window and now - requests_window[0] >= 60:
                requests_window.popleft()
            if len(requests_window) >= settings.minute_limit:
                raise HTTPException(429, 'Demo request limit reached; retry in a minute', headers={'Retry-After': '60'})
            requests_window.append(now)
            if model:
                today = int(time.time() // 86400)
                if model_day[0] != today:
                    model_day[0], model_used[0] = today, 0
                if model_used[0] >= settings.daily_model_limit:
                    raise HTTPException(429, 'Daily model request limit reached')
                model_used[0] += 1

    def engine_for(name):
        if name not in engines:
            raise HTTPException(503, 'Knowledge base is not connected to this backend')
        return engines[name]

    @app.get('/api/health')
    def health():
        return {'status': 'ok', 'version': '2.1.0', 'model_ready': settings.model_ready,
                'course_ready': 'course' in engines, 'enterprise_ready': True,
                'authentication_required': bool(settings.api_token), 'agent': 'Evidence Explorer multi-hop retrieval agent',
                'limits': {'searches': 5, 'model_calls': 6, 'seconds': 60}}

    @app.get('/api/datasets')
    def datasets():
        return {'datasets': [{'id': 'course', 'label': 'Knowledge base', 'ready': 'course' in engines},
                             {'id': 'enterprise', 'label': enterprise.DATA['label'], 'ready': True}]}

    @app.post('/api/search')
    def search(body: Search, request: Request):
        gate(request)
        engine = engine_for(body.dataset)
        started = time.monotonic()
        results = engine.search(body.question, body.k)
        return {'dataset': body.dataset, 'mode': 'live_retrieval',
                'elapsed_ms': round((time.monotonic() - started) * 1000),
                'documents': [public_passage(p) for p in results]}

    @app.post('/api/ask')
    def ask(body: Question, request: Request):
        if not settings.model_ready:
            raise HTTPException(503, 'Model access is not configured. Live retrieval and the synthetic check remain available.')
        engine = engine_for(body.dataset)
        gate(request, model=True)
        if not active.acquire(blocking=False):
            raise HTTPException(429, 'Both investigation slots are busy; retry shortly')
        request_id = str(uuid.uuid4())
        tools = Tools(engine, settings)
        try:
            result = run(body.question, tools)
            raw_ids = result.get('citations', [])
            ids = list(dict.fromkeys(i for i in raw_ids if isinstance(i, str) and i in tools.seen)) if isinstance(raw_ids, list) else []
            sources = [public_passage(tools.seen[i]) for i in ids]
            answer = result.get('answer', '')
            answer = answer if isinstance(answer, str) else ''
            supported = bool(answer.strip() and sources)
            status = 'answer_with_citations' if supported else 'insufficient_evidence'
            return {'request_id': request_id, 'dataset': body.dataset, 'mode': 'live_agent',
                    'status': status, 'answer': answer if supported else '', 'sources': sources,
                    'search_trace': tools.trace, 'usage': {'searches': tools.n_search, 'model_calls': tools.n_llm,
                    'elapsed_ms': round((time.monotonic() - tools.started) * 1000),
                    'prompt_tokens': tools.prompt_tokens, 'completion_tokens': tools.completion_tokens},
                    'notice': 'Citations are agent-selected, not independently verified. Model and retrieval configuration may differ from recorded benchmarks.'}
        except ModelUnavailable:
            raise HTTPException(502, 'Model service failed. No answer was fabricated.') from None
        except Exception:
            logger.error('Agent request failed: %s', request_id)
            raise HTTPException(500, f'Investigation failed; reference {request_id}') from None
        finally:
            logger.info('request_id=%s dataset=%s searches=%d model_calls=%d elapsed_ms=%d', request_id,
                        body.dataset, tools.n_search, tools.n_llm, (time.monotonic() - tools.started) * 1000)
            active.release()

    @app.get('/api/enterprise/examples')
    def enterprise_examples():
        return enterprise.DATA

    @app.post('/api/enterprise/investigate/{invoice_id}')
    def investigate(invoice_id: str, request: Request):
        gate(request)
        try:
            return enterprise.investigate(invoice_id)
        except KeyError:
            raise HTTPException(404, 'Synthetic invoice not found') from None

    app.mount('/', StaticFiles(directory=ROOT / 'docs', html=True), name='website')
    return app


app = create_app()
