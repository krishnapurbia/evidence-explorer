"""Synthetic business example. No SAP integration or real customer data."""
from decimal import Decimal
from .runtime import Passage, MemoryIndex

DATA = {
    'label': 'Synthetic invoice example — not connected to SAP',
    'policy': {'id': 'POL-QTY', 'title': 'Synthetic three-way matching policy',
               'text': 'An invoice quantity must not exceed the recorded goods receipt quantity. Missing receipts require investigation. Do not release a block without review.'},
    'cases': [
        {'id': 'INV-1042', 'purchase_order': 'PO-231', 'receipt': 'GR-771', 'invoice_quantity': 100, 'received_quantity': 80, 'unit': 'units', 'description': 'Packaging material invoice'},
        {'id': 'INV-1043', 'purchase_order': 'PO-232', 'receipt': None, 'invoice_quantity': 50, 'received_quantity': None, 'unit': 'units', 'description': 'Spare parts invoice'},
        {'id': 'INV-1044', 'purchase_order': 'PO-233', 'receipt': 'GR-773', 'invoice_quantity': 40, 'received_quantity': 40, 'unit': 'units', 'description': 'Safety equipment invoice'},
    ]
}


def documents():
    result = [Passage(DATA['policy']['id'], DATA['policy']['title'], DATA['policy']['text'])]
    for c in DATA['cases']:
        result.append(Passage(c['id'], c['id'] + ' synthetic invoice',
                              f"Invoice {c['id']} references purchase order {c['purchase_order']} and bills {c['invoice_quantity']} units."))
        result.append(Passage(c['purchase_order'], c['purchase_order'] + ' synthetic purchase order',
                              f"Purchase order {c['purchase_order']} links invoice {c['id']} to goods receipt {c['receipt'] or 'not recorded'}."))
        if c['receipt']:
            result.append(Passage(c['receipt'], c['receipt'] + ' synthetic goods receipt',
                                  f"Goods receipt {c['receipt']} for {c['purchase_order']} records {c['received_quantity']} units received."))
    return result


def investigate(invoice_id):
    case = next((c for c in DATA['cases'] if c['id'] == invoice_id), None)
    if case is None:
        raise KeyError(invoice_id)
    received = case['received_quantity']
    if received is None:
        outcome, answer = 'missing_evidence', 'No goods receipt is recorded. Request receipt confirmation before diagnosing a quantity mismatch.'
    elif Decimal(str(case['invoice_quantity'])) > Decimal(str(received)):
        difference = Decimal(str(case['invoice_quantity'])) - Decimal(str(received))
        outcome, answer = 'quantity_mismatch', f"Invoice bills {case['invoice_quantity']} units; the linked receipt records {received}. The excess is {difference} units under the synthetic matching policy."
    else:
        outcome, answer = 'no_quantity_mismatch', 'No excess invoice quantity was found. Other causes of a payment block are outside this example; do not infer that the invoice can be released.'
    ids = [case['id'], case['purchase_order']] + ([case['receipt']] if case['receipt'] else []) + [DATA['policy']['id']]
    by_id = {d.doc_id: d for d in documents()}
    return {'invoice': case, 'outcome': outcome, 'answer': answer,
            'mode': 'deterministic_synthetic_check', 'model_calls': 0,
            'sources': [{'id': i, 'title': by_id[i].title, 'text': by_id[i].text} for i in ids],
            'next_step': 'Have a support engineer inspect the linked records. This demo never updates ERP data.'}


def engine():
    return MemoryIndex(documents())
