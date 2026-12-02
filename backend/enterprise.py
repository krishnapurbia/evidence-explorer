"""Synthetic business example. No SAP integration or real customer data."""
from decimal import Decimal
from .runtime import Passage, MemoryIndex

DATA = {
    'label': 'Synthetic invoice example — not connected to SAP',
    'policy': {'id': 'POL-QTY', 'title': 'Synthetic three-way matching policy',
               'text': 'Synthetic matching rules: invoice quantity must not exceed recorded receipt quantity; invoice unit price must equal the purchase-order unit price, in the same currency and unit. A missing purchase order or goods receipt prevents a complete check. These simplified rules do not authorize payment release.'},
    'cases': [
        {'id': 'INV-1042', 'purchase_order': 'PO-231', 'receipt': 'GR-771', 'invoice_quantity': 100, 'received_quantity': 80, 'invoice_unit_price': 12, 'order_unit_price': 12, 'currency': 'USD', 'unit': 'units', 'description': 'Packaging material invoice', 'supplier': 'Demo Packaging Co.'},
        {'id': 'INV-1043', 'purchase_order': 'PO-232', 'receipt': None, 'invoice_quantity': 50, 'received_quantity': None, 'invoice_unit_price': 25, 'order_unit_price': 25, 'currency': 'USD', 'unit': 'units', 'description': 'Spare parts invoice', 'supplier': 'Demo Parts Supply'},
        {'id': 'INV-1044', 'purchase_order': 'PO-233', 'receipt': 'GR-773', 'invoice_quantity': 40, 'received_quantity': 40, 'invoice_unit_price': 18, 'order_unit_price': 18, 'currency': 'USD', 'unit': 'units', 'description': 'Safety equipment invoice', 'supplier': 'Demo Safety Co.'},
        {'id': 'INV-1045', 'purchase_order': 'PO-234', 'receipt': 'GR-774', 'invoice_quantity': 60, 'received_quantity': 60, 'invoice_unit_price': 14, 'order_unit_price': 10, 'currency': 'USD', 'unit': 'units', 'description': 'Warehouse labels invoice', 'supplier': 'Demo Label Works'},
        {'id': 'INV-1046', 'purchase_order': 'PO-235', 'receipt': 'GR-775', 'invoice_quantity': 120, 'received_quantity': 100, 'invoice_unit_price': 9, 'order_unit_price': 8, 'currency': 'USD', 'unit': 'units', 'description': 'Assembly components invoice', 'supplier': 'Demo Components Co.'},
        {'id': 'INV-1047', 'purchase_order': 'PO-999', 'purchase_order_available': False, 'receipt': None, 'invoice_quantity': 30, 'received_quantity': None, 'invoice_unit_price': 20, 'order_unit_price': None, 'currency': 'USD', 'unit': 'units', 'description': 'Unlinked maintenance invoice', 'supplier': 'Demo Maintenance Co.'},
    ]
}


def documents():
    result = [Passage(DATA['policy']['id'], DATA['policy']['title'], DATA['policy']['text'])]
    for c in DATA['cases']:
        result.append(Passage(c['id'], c['id'] + ' synthetic invoice',
                              f"Invoice {c['id']} from {c['supplier']} ({c['description']}) references purchase order {c['purchase_order']} and bills {c['invoice_quantity']} units at {c['currency']} {c['invoice_unit_price']} per unit."))
        if c.get('purchase_order_available', True):
            result.append(Passage(c['purchase_order'], c['purchase_order'] + ' synthetic purchase order',
                                  f"Purchase order {c['purchase_order']} links invoice {c['id']} to goods receipt {c['receipt'] or 'not recorded'}. Agreed unit price: {c['currency']} {c['order_unit_price']}."))
        if c['receipt']:
            result.append(Passage(c['receipt'], c['receipt'] + ' synthetic goods receipt',
                                  f"Goods receipt {c['receipt']} for {c['purchase_order']} records {c['received_quantity']} units received."))
    return result


def investigate(invoice_id):
    case = next((c for c in DATA['cases'] if c['id'] == invoice_id), None)
    if case is None:
        raise KeyError(invoice_id)
    received = case['received_quantity']
    order_available = case.get('purchase_order_available', True)
    quantity_mismatch = received is not None and Decimal(str(case['invoice_quantity'])) > Decimal(str(received))
    price_mismatch = order_available and Decimal(str(case['invoice_unit_price'])) != Decimal(str(case['order_unit_price']))
    checks = [{'name': 'Purchase order located', 'status': 'pass' if order_available else 'missing',
               'detail': f"Linked purchase order {case['purchase_order']} is available." if order_available else f"Invoice references {case['purchase_order']}, but that record is unavailable.",
               'source_ids': [case['id']] + ([case['purchase_order']] if order_available else [])},
              {'name': 'Goods receipt located', 'status': 'pass' if case['receipt'] else 'missing',
               'detail': f"Goods receipt {case['receipt']} records {received} units." if case['receipt'] else 'No linked goods receipt is recorded.',
               'source_ids': [case['receipt']] if case['receipt'] else ([case['purchase_order']] if order_available else [case['id']])},
              {'name': 'Quantity within received amount', 'status': 'missing' if received is None else ('fail' if quantity_mismatch else 'pass'),
               'detail': 'Cannot compare quantities without a receipt.' if received is None else f"Billed: {case['invoice_quantity']} units. Received: {received} units.",
               'source_ids': [case['id']] + ([case['receipt']] if case['receipt'] else []) + [DATA['policy']['id']]},
              {'name': 'Unit price matches purchase order', 'status': 'missing' if not order_available else ('fail' if price_mismatch else 'pass'),
               'detail': 'Cannot compare prices without the purchase order.' if not order_available else f"Invoice: {case['currency']} {case['invoice_unit_price']} per unit. Order: {case['currency']} {case['order_unit_price']} per unit.",
               'source_ids': [case['id']] + ([case['purchase_order']] if order_available else []) + [DATA['policy']['id']]}]
    if not order_available:
        outcome, answer = 'missing_purchase_order', f"The invoice references {case['purchase_order']}, but the purchase-order record is unavailable. Price matching and a complete receipt check cannot be completed."
    elif quantity_mismatch and price_mismatch:
        outcome, answer = 'multiple_mismatches', f"Two discrepancies need review: {case['invoice_quantity']} units billed versus {received} received, and an invoice unit price of {case['currency']} {case['invoice_unit_price']} versus {case['order_unit_price']} on the purchase order."
    elif price_mismatch:
        outcome, answer = 'price_mismatch', f"The invoice unit price is {case['currency']} {case['invoice_unit_price']}; the purchase order records {case['currency']} {case['order_unit_price']}. The prices differ under the synthetic policy. See the quantity check separately."
    elif received is None:
        outcome, answer = 'missing_evidence', 'No goods receipt is recorded. Request receipt confirmation before diagnosing a quantity mismatch.'
    elif quantity_mismatch:
        difference = Decimal(str(case['invoice_quantity'])) - Decimal(str(received))
        outcome, answer = 'quantity_mismatch', f"Invoice bills {case['invoice_quantity']} units; the linked receipt records {received}. The excess is {difference} units under the synthetic matching policy."
    else:
        outcome, answer = 'no_quantity_mismatch', 'No discrepancy was found in the quantity and unit-price checks. Other payment-block causes are outside this example; do not infer that the invoice can be released.'
    recommendations = {
        'missing_purchase_order': 'Locate the referenced purchase order or confirm whether the invoice reference is incorrect. Do not invent a replacement record.',
        'missing_evidence': 'Ask the receiving team to confirm whether delivery occurred and locate the goods receipt.',
        'quantity_mismatch': 'Confirm the received quantity with the receiving team, then request a corrected invoice or verify a missing receipt.',
        'price_mismatch': 'Compare the invoice against the agreed purchase-order price and request clarification from the supplier.',
        'multiple_mismatches': 'Review the received quantity and agreed unit price separately before requesting an invoice correction.',
        'no_quantity_mismatch': 'Escalate for other checks if a payment block remains. Passing these limited checks does not authorize release.',
    }
    ids = [case['id']] + ([case['purchase_order']] if order_available else []) + ([case['receipt']] if case['receipt'] else []) + [DATA['policy']['id']]
    by_id = {d.doc_id: d for d in documents()}
    return {'invoice': case, 'outcome': outcome, 'answer': answer, 'checks': checks,
            'mode': 'deterministic_synthetic_check', 'model_calls': 0,
            'sources': [{'id': i, 'title': by_id[i].title, 'text': by_id[i].text} for i in ids],
            'next_step': recommendations[outcome],
            'notice': 'Synthetic records and simplified rules. Read-only investigation; no ERP or payment action is performed.'}


def engine():
    return MemoryIndex(documents())
