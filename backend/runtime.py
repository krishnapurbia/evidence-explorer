"""Web tool adapter. Budgets are enforced independently of the course harness."""
from dataclasses import dataclass
from collections import Counter
import math
import re
import time
import unicodedata
import httpx


class BudgetExhausted(Exception):
    pass


class PromptTooLong(Exception):
    pass


class ModelUnavailable(Exception):
    pass


@dataclass(frozen=True)
class Passage:
    doc_id: str
    title: str
    text: str
    score: float = 0.0


def tokens(text):
    text = ''.join(c for c in unicodedata.normalize('NFKD', text) if not unicodedata.combining(c)).lower()
    return re.findall(r'[a-z0-9]+', text)


class MemoryIndex:
    """Small secondary-dataset BM25 index; not the official course index."""
    def __init__(self, documents):
        self.documents = documents
        self.counts = [Counter(tokens(d.title + ' ' + d.text)) for d in documents]
        self.lengths = [sum(c.values()) for c in self.counts]
        self.average = sum(self.lengths) / max(1, len(documents))
        self.df = Counter(t for c in self.counts for t in c)

    def search(self, query, k=5):
        scores = []
        for i, counts in enumerate(self.counts):
            score = 0.0
            for term in set(tokens(query)):
                tf = counts[term]
                if tf:
                    idf = math.log(1 + (len(self.documents) - self.df[term] + .5) / (self.df[term] + .5))
                    score += idf * tf * 1.9 / (tf + .9 * (.6 + .4 * self.lengths[i] / max(1, self.average)))
            if score > 0:
                d = self.documents[i]
                scores.append((score, i, Passage(d.doc_id, d.title, d.text, score)))
        return [d for _, _, d in sorted(scores, key=lambda s: (-s[0], s[1]))[:k]]


class Tools:
    def __init__(self, engine, settings):
        self.engine, self.settings = engine, settings
        self.started = time.monotonic()
        self.n_search = self.n_llm = 0
        self.trace, self.seen = [], {}
        self.prompt_tokens = self.completion_tokens = 0

    def budget_left(self):
        return {'search_calls': 5 - self.n_search, 'llm_calls': 6 - self.n_llm,
                'seconds': max(0, 60 - (time.monotonic() - self.started))}

    def check_time(self):
        if self.budget_left()['seconds'] <= 0:
            raise BudgetExhausted('Request time budget exhausted')

    def search(self, query, k=5):
        self.check_time()
        if self.n_search >= 5:
            raise BudgetExhausted('Search budget exhausted')
        if not isinstance(query, str) or len(query) > 2000 or not 1 <= k <= 10:
            raise ValueError('Invalid search')
        self.n_search += 1
        results = self.engine.search(query, k)
        self.seen.update({p.doc_id: p for p in results})
        self.trace.append({'query': query, 'documents': [public_passage(p) for p in results]})
        return results

    def llm(self, prompt, max_tokens=256):
        self.check_time()
        if self.n_llm >= 6:
            raise BudgetExhausted('Model budget exhausted')
        # Conservative character guard, not the course model's exact token count.
        if len(prompt) > 12000:
            raise PromptTooLong('Web adapter character limit exceeded')
        self.n_llm += 1
        timeout = max(.1, min(18.0, self.budget_left()['seconds']))
        headers = {'Authorization': 'Bearer ' + self.settings.llm_api_key}
        try:
            response = httpx.post(self.settings.llm_base_url.rstrip('/') + '/chat/completions',
                                  headers=headers, timeout=timeout,
                                  json={'model': self.settings.llm_model, 'temperature': 0,
                                        'messages': [{'role': 'user', 'content': prompt}],
                                        'max_tokens': min(256, max(1, max_tokens))})
            response.raise_for_status()
            body = response.json()
            content = body['choices'][0]['message']['content']
            if not isinstance(content, str):
                raise ValueError('Missing model content')
            usage = body.get('usage') or {}
            self.prompt_tokens += int(usage.get('prompt_tokens') or 0)
            self.completion_tokens += int(usage.get('completion_tokens') or 0)
            return content
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
            # Provider responses can include credentials or prompts. Do not return them.
            raise ModelUnavailable('Model service unavailable or returned an invalid response') from exc


def public_passage(p):
    return {'id': p.doc_id, 'title': p.title, 'text': p.text, 'score': round(float(p.score), 5)}
