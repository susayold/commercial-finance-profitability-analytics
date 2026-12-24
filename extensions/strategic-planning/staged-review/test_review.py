import copy, unittest, tempfile
from pathlib import Path
from review import review, read_locked, PROFILES
from unittest.mock import patch
import review as module

class Staging(unittest.TestCase):
    def setUp(self):
        self.md={'wacc':.12371,'floor':1200,'ceiling':3600,'months':[(1200,1200)]*12,
                 'flows':{'Warehouse':[-1800,420,530,560,590,690],'D2C':[-1300,180,320,430,540,590]}}
    def at(self,p): return review(self.md,PROFILES[p])
    def test_defer(self):
        r=self.at('defer');self.assertEqual((r['npv_at_jan27'],r['status'],r['first_fy27_breach']),(0,'DEFER_NO_COMMITMENT',None))
    def test_shortlist(self):
        r=self.at('full-now');self.assertEqual((r['npv_at_jan27'],r['total_spend'],r['ceiling_headroom'],r['max_fy27_unfunded']),(227.893,3100,500,3100))
        self.assertEqual((r['first_fy27_breach'],r['status']),('2027-01','HOLD_CASH_FLOOR'))
        self.assertEqual(r['months'][11]['end_after_project_receipts'],-2500)
    def test_shift_both_sides(self):
        wh,pure=143.2835752418864,84.60978515280021
        a=self.at('warehouse-now-d2c-jul');b=self.at('d2c-now-warehouse-jul')
        self.assertAlmostEqual(a['npv_at_jan27'],wh+pure/(1+.12371)**.5,places=3)
        self.assertAlmostEqual(b['npv_at_jan27'],pure+wh/(1+.12371)**.5,places=3)
        self.assertEqual([a['months'][i]['start_after_outlay'] for i in [0,5,6,11]],[-1800,-1800,-3100,-3100])
        self.assertEqual(sum(x['year_end_receipts'] for x in a['months']),420)
    def test_missing_tied_period(self):
        self.md['months'][5]=(1210,1200)
        with self.assertRaises(ValueError):self.at('full-now')
        self.md['months'].pop()
        with self.assertRaises(ValueError):self.at('full-now')
    def test_closing_surplus_does_not_hide_start_breach(self):
        self.md['months']=[(1200,6000)]+[(6000,6000)]*11
        self.assertEqual(self.at('full-now')['max_fy27_unfunded'],3100)
    def test_liquid_not_auto_approved(self):
        self.md['months']=[(5000,5000)]*12
        self.assertEqual(self.at('full-now')['status'],'HOLD_FUNDING_EVIDENCE')
        self.md['ceiling']=3000;self.assertEqual(self.at('full-now')['status'],'HOLD_CAPITAL_CEILING')
    def test_unchanged_frozen_baseline(self):
        orig=copy.deepcopy(self.md);self.at('full-now');self.at('defer');self.assertEqual(orig,self.md)
    def test_changed_source_rejected(self):
        with tempfile.TemporaryDirectory() as t:
            x=Path(t)/'x.xlsx';x.write_bytes(b'not our frozen source')
            with self.assertRaisesRegex(ValueError,'source changed'):read_locked(x)
    def test_start_outside_scope_or_noninteger(self):
        for s in ({'Factory':0},{'D2C':True},{'D2C':12}):
            with self.assertRaises(ValueError):review(self.md,s)

if __name__=='__main__':unittest.main()
