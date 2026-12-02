from __future__ import annotations

import sys
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from app.services.import_validation_service import import_validation_service


class ImportValidationServiceTests(unittest.TestCase):
    def test_overs_validation_rejects_non_cricket_fractional_values(self):
        self.assertTrue(import_validation_service._overs_valid(3.4))
        self.assertFalse(import_validation_service._overs_valid(3.6))
        self.assertFalse(import_validation_service._overs_valid(19.7))


if __name__ == "__main__":
    unittest.main()
