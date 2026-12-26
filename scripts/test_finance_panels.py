import unittest
from validate_vietnova_data import validate_panel, n, validate_sales, inventory_close, reconcile_sales, master_index


class Validation(unittest.TestCase):
    def test_debt(self):
        rows = [dict(month=m, facility_id=f) for f in ['RCF','TERM'] for m in ['01','02']]
        for data in [[], rows[:-1], rows[:2], rows[:-1]+rows[:1]]:
            with self.assertRaises(ValueError):
                validate_panel('debt.csv',data,['facility_id'],{'01','02'},2)
        validate_panel('debt.csv',rows,['facility_id'],{'01','02'},2)

    def test_sales_grain_and_period(self):
        manifest = dict(sku_count=1,channel_count=2)
        rows = [dict(sku_id='A',channel_id=c,month=m,date=m)
                for m in ('2023-12-01','2024-01-01') for c in ('store','web')]
        def check(data):
            validate_sales(data,{r['month'] for r in data},manifest)
        check(rows)
        for data in (rows[:-1]+rows[-2:-1], rows[:-1]+[dict(rows[-1],date='2023-12-31')],
                     [dict(r,date='2024-02-01',month='2024-02-01') if r['month']=='2024-01-01'
                      else r for r in rows]):
            with self.assertRaises(ValueError):
                check(data)

    def test_inventory_cost_and_value(self):
        row = dict(unit_cost=20, closing_units=3, inventory_value=60,
                   receipts_units=2, sales_units=3, expiry_writeoff=20)
        self.assertEqual(inventory_close(row,5),3)
        for changes in [dict(inventory_value=61),dict(unit_cost=0),dict(closing_units=-1)]:
            with self.assertRaises(ValueError):
                inventory_close(dict(row,**changes),5)

    def test_sales_to_receivables(self):
        sale = dict(line_id="1", month="Jan", sku_id="A", customer_id="X", region="North",
                    channel_id="web", units=2, gross_sales=100, discount=10, returns=5, net_sales=85)
        invoices = [dict(month="Jan", customer_id=c, invoiced=v) for c,v in [("X",85),("Y",0)]]
        def check(rows, ar=invoices):
            reconcile_sales(rows, ar, {"A": dict(list_price=50)},
                            {c: dict(region="North") for c in "XY"}, {"web": {}})
        check([sale])
        for change in [dict(customer_id="Y"), dict(customer_id="Z"), dict(region="East"),
                       dict(channel_id="bad"), dict(sku_id="B"), dict(units=3),
                       dict(discount=-1, returns=16), dict(returns=-1, discount=16)]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                check([dict(sale, **change)])
        with self.assertRaises(ValueError):
            check([sale], invoices[1:])
        with self.assertRaises(ValueError):
            check([sale], [dict(invoices[0], month="Feb")])

    def test_master_integrity(self):
        for keys in (["X","X"], [" "], ["X "], []):
            with self.assertRaises(ValueError):
                master_index([dict(id=k) for k in keys], "id", 1)

    def test_required_amount(self):
        for bad in ['', 'NaN', 'inf']:
            with self.assertRaises(ValueError):
                n({'amount':bad},'amount')


if __name__=='__main__':
    unittest.main()
