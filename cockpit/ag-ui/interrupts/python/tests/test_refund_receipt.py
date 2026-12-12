import importlib.util
from pathlib import Path
import unittest
from unittest.mock import MagicMock, patch
from uuid import uuid4


def load_graph_module():
    path = Path(__file__).resolve().parents[1] / 'src/graph.py'
    spec = importlib.util.spec_from_file_location(f'refund_receipt_{uuid4().hex}', path)
    module = importlib.util.module_from_spec(spec)
    with patch('langchain_openai.ChatOpenAI', return_value=MagicMock()):
        spec.loader.exec_module(module)
    return module


class RefundReceiptTests(unittest.TestCase):
    def setUp(self):
        self.module = load_graph_module()

    def test_an_identifier_keeps_its_receipt(self):
        self.assertEqual(self.module.refund_receipt('cus_a8x2k', 47.5), (
            're_demo__a8x2k',
            'Refund of $47.50 issued to `cus_a8x2k`. Refund ID: `re_demo__a8x2k`.',
        ))

    def test_a_name_is_a_customer(self):
        refund_id, message = self.module.refund_receipt('Alice Smith', 20)
        self.assertEqual(refund_id, 're_demo_eSmith')
        self.assertIn('issued to `Alice Smith`', message)

    def test_no_customer_is_not_reported_as_one(self):
        for missing in (None, '', 'unknown'):
            refund_id, message = self.module.refund_receipt(missing, 20)
            self.assertEqual(refund_id, 're_demo_anon')
            self.assertEqual(message, 'Refund of $20.00 issued. Refund ID: `re_demo_anon`.')

    def test_the_draft_accepts_a_customer_name(self):
        description = self.module.RefundDraft.model_fields['customer_id'].description
        self.assertIn('a name', description)
        self.assertIn("only when the request names no customer", description)


if __name__ == '__main__':
    unittest.main()
