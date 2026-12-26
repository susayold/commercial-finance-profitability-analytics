import unittest
from validate_vietnova_data import validate_panel, n


class Validation(unittest.TestCase):
    def test_debt(self):
        rows = [dict(month=m, facility_id=f) for f in ['RCF','TERM'] for m in ['01','02']]
        for data in [[], rows[:-1], rows[:2], rows[:-1]+rows[:1]]:
            with self.assertRaises(ValueError):
                validate_panel('debt.csv',data,['facility_id'],{'01','02'},2)
        validate_panel('debt.csv',rows,['facility_id'],{'01','02'},2)

    def test_required_amount(self):
        for bad in ['', 'NaN', 'inf']:
            with self.assertRaises(ValueError):
                n({'amount':bad},'amount')


if __name__=='__main__':
    unittest.main()
