"""Portable tests with synthetic JSON; no workbook, Power BI or external sources."""
import copy
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from bi_adapter import INPUT_SCHEMA, SOURCE, project


def sha(data):
    return hashlib.sha256(data).hexdigest()


def raw(value):
    return json.dumps(value, ensure_ascii=False).encode()


def pack(value):
    blob = raw(value)
    return project(blob, sha(blob))


def receipt(snap, changed=False, renewed=False):
    impacted = {5,6,7,9,11}
    items = []
    for i in range(5,12):
        old = sha(f"old-{i}".encode())
        current = sha(f"new-{i}".encode()) if changed and i in impacted else old
        reviewed = current if renewed else old
        items.append(dict(sheet_row=i, item=f"Training item {i}", status="OK" if current==reviewed else "OPEN",
                          source_revision="SIM-2" if changed and i in impacted else "SIM-1",
                          current_key_sha256=current, reviewed_key_sha256=reviewed))
    return dict(receipt_schema=INPUT_SCHEMA, snapshot_id=snap, workbook_sha256=sha(snap.encode()),
                exported_utc="2026-12-24T23:17:45+00:00", units="VND million",source=SOURCE,
                status="HOLD" if changed and not renewed else "REVIEW", inventory=2800 if changed else 2950,
                modeled_price=25950 if changed else 26100, true_up=-500 if changed else -350, attestations=items)


class PortableReview(unittest.TestCase):
    def test_three_separate_cuts(self):
        records=[pack(receipt("base")),pack(receipt("stale",True)),pack(receipt("renewed",True,True))]
        headers=[r["receipt_headers"][0] for r in records]
        self.assertEqual([(h["gate_status"],h["modeled_price"],h["true_up"],h["open_count"]) for h in headers],
                         [("REVIEW",26100,-350,0),("HOLD",25950,-500,5),("REVIEW",25950,-500,0)])
        self.assertEqual({r["signoff_row"] for r in records[1]["signoff_lines"] if r["line_status"]=="OPEN"},{5,6,7,9,11})
        self.assertEqual(len({r["receipt_id"] for r in headers}),3)
        for obj,h in zip(records,headers):
            self.assertFalse(h["payment_authorized"])
            self.assertEqual({d["receipt_id"] for d in obj["signoff_lines"]},{h["receipt_id"]})
            self.assertTrue(all("modeled_price" not in d and "true_up" not in d for d in obj["signoff_lines"]))

    def test_no_inferred_state_from_price_open_count_or_equal_keys(self):
        r=receipt("auditHold");r["status"]="HOLD"
        self.assertEqual(pack(r)["receipt_headers"][0]["gate_status"],"HOLD")
        r["attestations"][0].update(status="OPEN",source_revision=None,reviewed_key_sha256=None)
        line=pack(r)["signoff_lines"][0]
        self.assertIsNone(line["source_revision"]);self.assertIsNone(line["reviewed_key_sha256"])

    def test_reverse_order_is_keyed_by_explicit_sheet_row(self):
        r=receipt("rev",True);r["attestations"].reverse()
        self.assertEqual([x["signoff_row"] for x in pack(r)["signoff_lines"]], list(range(5,12)))

    def test_malformed_receipts_rejected(self):
        base=receipt("base")
        def fld(o,k,v):o[k]=v
        mutations=[lambda r:fld(r,"units","VND"),lambda r:fld(r,"status","PASS"),lambda r:r.pop("receipt_schema"),
                   lambda r:fld(r,"inventory",True),lambda r:fld(r,"modeled_price",None),lambda r:fld(r,"true_up",float("nan")),
                   lambda r:fld(r,"workbook_sha256","unknown"),lambda r:fld(r,"exported_utc","2026-02-30T01:00:00Z"),
                   lambda r:fld(r,"exported_utc","2026-12-24T01:00:00"),lambda r:r["attestations"].pop(),
                   lambda r:fld(r["attestations"][2],"sheet_row",11),lambda r:fld(r["attestations"][2],"sheet_row",True),
                   lambda r:fld(r["attestations"][3],"source_revision"," "),lambda r:fld(r["attestations"][3],"status","OPEN"),
                   lambda r:fld(r["attestations"][0],"reviewed_key_sha256",None),
                   lambda r:fld(r["attestations"][0],"reviewed_key_sha256","1"*64),lambda r:fld(r["attestations"][1],"item","Training item 5")]
        for n, m in enumerate(mutations):
            with self.subTest(mutation=n),self.assertRaises(ValueError):
                r=copy.deepcopy(base);m(r);pack(r)

    def test_source_exporter_to_projection_on_wholly_synthetic_input(self):
        # Literal synthetic cached-equivalent cells; not a native recalculation test.
        import io
        from openpyxl import Workbook
        from export_review import export
        from build_revision import ROWS
        w=Workbook();w.active.title="Signoff"
        for name in ("Evidence","Gate","Bridge","InputAudit"):w.create_sheet(name)
        s, ev, gate, bridge=w["Signoff"],w["Evidence"],w["Gate"],w["Bridge"]
        s["F4"]="Reviewed key · paste VALUE";w["InputAudit"]["E3"]="OK"
        for r in range(5,15):
            for col in "AG":ev[f"{col}{r}"]=f"SIM-{col}-{r}"
            for col in "CDE":ev[f"{col}{r}"]=0
        gate["B5"]=23150;gate["B7"]=0;ev["C6"]=3300
        for n in (13,14,16):gate[f"B{n}"]=0
        for i in range(5,12):
            for col,val in dict(A=f"Training {i}",B=1,C="SIM-LOC",D="SIM-USER",H="SIM-1",I=45000).items():s[f"{col}{i}"]=val
        def emit(snap,inv,renew):
            ev["D6"]=inv; bridge["B11"]=26450;bridge["C11"]=23150+inv
            gate["B12"]=bridge["C11"].value-26450;bridge["D11"]=gate["B12"].value
            states=[]
            for i in range(5,12):
                values=[s[f"{c}{i}"].value for c in "ACDHI"]
                for rr in ROWS[i]:values.extend(ev[f"{c}{rr}"].value for c in "ACDEG")
                if i==11:values += [gate["B5"].value,gate["B7"].value]
                key="NB1|"+"".join(f"{len(str(v))}:{v}|" for v in values)
                s[f"G{i}"]=key
                if renew:s[f"F{i}"]=key
                state="OK" if s[f"F{i}"].value==key else "OPEN"; s[f"E{i}"]=state;states.append(state)
            gate["B15"]="REVIEW" if all(q=="OK" for q in states) else "HOLD"
            stream=io.BytesIO();w.save(stream)
            return pack(export(stream.getvalue(),snap))
        base=emit("SIM-B1",2950,True);held=emit("SIM-H2",2800,False);renew=emit("SIM-R3",2800,True)
        self.assertEqual([x["receipt_headers"][0]["modeled_price"] for x in (base,held,renew)], [26100,25950,25950])
        self.assertEqual([x["receipt_headers"][0]["open_count"] for x in (base,held,renew)], [0,5,0])
        self.assertEqual([x["signoff_row"] for x in held["signoff_lines"] if x["line_status"]=="OPEN"],[5,6,7,9,11])
        self.assertNotEqual(held["receipt_headers"][0]["workbook_sha256"],renew["receipt_headers"][0]["workbook_sha256"])
        w.close()

    def test_duplicate_fields_and_digest(self):
        r=raw(receipt("base"))
        bad=r.replace(b'"status": "REVIEW"',b'"status": "HOLD", "status": "REVIEW"',1)
        with self.assertRaisesRegex(ValueError,"duplicate"):project(bad,sha(bad))
        with self.assertRaisesRegex(ValueError,"mismatch"):project(r,sha(r+b" "))

    def test_cli_is_create_only_and_invalid_input_makes_no_output(self):
        with tempfile.TemporaryDirectory() as td:
            p=Path(td);src=p/"source.json";out=p/"new.json";src.write_bytes(raw(receipt("baseline")))
            cmd=[sys.executable,str(Path(__file__).with_name("bi_adapter.py")),str(src),str(out),"--expect-sha256"]
            bad=subprocess.run(cmd+["0"*64],capture_output=True)
            self.assertEqual(bad.returncode,2);self.assertFalse(out.exists())
            ok=subprocess.run(cmd+[sha(src.read_bytes())],capture_output=True)
            self.assertEqual(ok.returncode,0,ok.stderr);first=out.read_bytes()
            self.assertEqual(subprocess.run(cmd+[sha(src.read_bytes())],capture_output=True).returncode,2)
            self.assertEqual(first,out.read_bytes())

if __name__=="__main__": unittest.main()
