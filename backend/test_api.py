"""API integration tests. Stubbed model tests verify wiring, not answer quality."""
import json
import unittest
from pathlib import Path
from unittest.mock import patch
import httpx
from fastapi.testclient import TestClient
from .main import create_app, Settings
from .runtime import Tools, BudgetExhausted, PromptTooLong
from . import enterprise


def settings(**kwargs):
    return Settings(assignment_starter='', llm_api_key='', llm_model='', llm_base_url='', **kwargs)


class APIIntegration(unittest.TestCase):
    def test_health_validation_and_missing_configuration(self):
        with TestClient(create_app(settings())) as c:
            self.assertTrue(c.get('/api/health').json()['enterprise_ready'])
            self.assertFalse(c.get('/api/health').json()['model_ready'])
            self.assertEqual(c.post('/api/search', json={'question': '   '}).status_code, 422)
            self.assertEqual(c.post('/api/search', json={'question': 'invoice', 'dataset': 'arbitrary'}).status_code, 422)
            self.assertEqual(c.post('/api/search', json={'question': 'invoice', 'k': 11}).status_code, 422)
            self.assertEqual(c.post('/api/search', json={'question': 'Chicago blues'}).status_code, 503)
            self.assertEqual(c.post('/api/ask', json={'question': 'Chicago blues'}).status_code, 503)
            self.assertEqual(c.get('/live.html').status_code, 200)
            self.assertEqual(c.get('/.env').status_code, 404)

    def test_synthetic_cases_and_live_search(self):
        with TestClient(create_app(settings())) as c:
            for invoice, expected in [('INV-1042', 'quantity_mismatch'), ('INV-1043', 'missing_evidence'), ('INV-1044', 'no_quantity_mismatch'), ('INV-1045', 'price_mismatch'), ('INV-1046', 'multiple_mismatches'), ('INV-1047', 'missing_purchase_order')]:
                response = c.post('/api/enterprise/investigate/' + invoice)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()['outcome'], expected)
                self.assertEqual(response.json()['model_calls'], 0)
                self.assertEqual(len(response.json()['checks']), 4)
                sources = {s['id'] for s in response.json()['sources']}
                for check in response.json()['checks']:
                    self.assertTrue(set(check['source_ids']).issubset(sources))
            self.assertEqual(c.post('/api/enterprise/investigate/INV-9999').status_code, 404)
            r = c.post('/api/search', json={'dataset': 'enterprise', 'question': 'INV-1042', 'k': 5}).json()
            self.assertTrue(any(d['id'] == 'INV-1042' for d in r['documents']))
            self.assertEqual(c.post('/api/search', json={'dataset': 'enterprise', 'question': 'zzzzzzzz'}).json()['documents'], [])

    def test_missing_records_and_distinct_failures(self):
        missing = enterprise.investigate('INV-1047')
        self.assertNotIn('PO-999', {s['id'] for s in missing['sources']})
        self.assertTrue(all(check['status'] == 'missing' for check in missing['checks']))
        combined = enterprise.investigate('INV-1046')
        self.assertEqual(sum(c['status'] == 'fail' for c in combined['checks']), 2)
        price = enterprise.investigate('INV-1045')
        self.assertEqual([c['name'] for c in price['checks'] if c['status'] == 'fail'], ['Unit price matches purchase order'])
        with patch.dict(enterprise.DATA['cases'][2], invoice_quantity=39):
            self.assertEqual(enterprise.investigate('INV-1044')['outcome'], 'no_quantity_mismatch')
        with patch.dict(enterprise.DATA['cases'][0], invoice_unit_price=12.01):
            self.assertEqual(enterprise.investigate('INV-1042')['outcome'], 'multiple_mismatches')

    def test_auth_cors_and_limits(self):
        config = settings(api_token='test-only', minute_limit=1)
        with TestClient(create_app(config)) as c:
            self.assertEqual(c.post('/api/enterprise/investigate/INV-1042').status_code, 401)
            headers = {'Authorization': 'Bearer test-only'}
            self.assertEqual(c.post('/api/enterprise/investigate/INV-1042', headers=headers).status_code, 200)
            self.assertEqual(c.post('/api/enterprise/investigate/INV-1042', headers=headers).status_code, 429)
            origin = 'https://krishnapurbia.github.io'
            response = c.options('/api/search', headers={'Origin': origin, 'Access-Control-Request-Method': 'POST'})
            self.assertEqual(response.headers['access-control-allow-origin'], origin)
            response = c.options('/api/search', headers={'Origin': 'https://untrusted.invalid', 'Access-Control-Request-Method': 'POST'})
            self.assertNotIn('access-control-allow-origin', response.headers)

    def test_original_agent_runs_through_model_adapter(self):
        config = Settings(llm_base_url='https://model.invalid/v1', llm_api_key='test-secret', llm_model='test-model')
        outputs = [
            {'first_question': 'Which PO is linked to INV-1042?', 'second_question': 'How many units were received for #1?', 'query': 'INV-1042 purchase order'},
            {'bridge': 'PO-231', 'citations': ['INV-1042'], 'query': 'PO-231 goods receipt'},
            {'bridge': 'PO-231', 'answer': '80', 'citations': ['INV-1042', 'GR-771', 'FAKE-ID'], 'ready': True},
            {'answer': '80', 'citations': ['INV-1042', 'GR-771', 'FAKE-ID']},
        ]
        def model(*args, **kwargs):
            return httpx.Response(200, request=httpx.Request('POST', args[0]), json={'choices': [{'message': {'content': json.dumps(outputs.pop(0))}}], 'usage': {'prompt_tokens': 20, 'completion_tokens': 10}})
        with patch('backend.runtime.httpx.post', side_effect=model), TestClient(create_app(config)) as c:
            r = c.post('/api/ask', json={'dataset': 'enterprise', 'question': 'How many units were received for the purchase order linked to invoice INV-1042?'})
            self.assertEqual(r.status_code, 200, r.text)
            body = r.json()
            self.assertEqual(body['answer'], '80')
            self.assertEqual(body['usage']['model_calls'], 4)
            self.assertLessEqual(body['usage']['searches'], 5)
            self.assertTrue(body['search_trace'])
            self.assertNotIn('FAKE-ID', [d['id'] for d in body['sources']])
            self.assertNotIn('test-secret', r.text)
            self.assertNotIn('prompt', body['search_trace'][0])

    def test_model_error_is_redacted_and_daily_limit_enforced(self):
        config = Settings(llm_base_url='https://model.invalid/v1', llm_api_key='secret-marker', llm_model='test', daily_model_limit=1)
        with patch('backend.runtime.httpx.post', side_effect=httpx.ConnectError('secret-marker')), TestClient(create_app(config)) as c:
            request = {'dataset': 'enterprise', 'question': 'What is INV-1042?'}
            response = c.post('/api/ask', json=request)
            self.assertEqual(response.status_code, 502)
            self.assertNotIn('secret-marker', response.text)
            self.assertEqual(c.post('/api/ask', json=request).status_code, 429)

    def test_tool_budgets_and_preview_parity(self):
        tools = Tools(enterprise.engine(), settings())
        for _ in range(5):
            tools.search('INV-1042')
        with self.assertRaises(BudgetExhausted):
            tools.search('INV-1042')
        with self.assertRaises(PromptTooLong):
            Tools(enterprise.engine(), settings()).llm('x' * 12001)
        previews = json.loads((Path(__file__).parent.parent / 'docs/enterprise.json').read_text(encoding='utf-8'))
        for invoice, preview in previews.items():
            self.assertEqual(enterprise.investigate(invoice), preview)


if __name__ == '__main__':
    unittest.main()
