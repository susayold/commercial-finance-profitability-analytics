from copy import deepcopy
from novabite_ap_grni import matched_fixture, review_match
a=matched_fixture()
a["purchase"]["included_in_base_grni"]=100
b=deepcopy(a)
b["purchase"]["po_line_id"]+="-ALIAS"
for case in [a,b]:
    r=review_match(case)
    print(case["purchase"]["po_line_id"],r["status"],r.get("buyer_payment_delta"),r.get("buyer_cash_payment"))
    assert (r["status"],r["buyer_payment_delta"])==("RECONCILED_IN_TRAINING_ONLY",100)
print("Independent repeated single-PO runs are not an additive settlement.")
