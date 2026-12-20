"""Refresh the bundled Excel snapshot without replacing an edited report layout."""
import argparse,os,sys,tempfile,subprocess,shutil,hashlib,json
from pathlib import Path
engine=Path(__file__).resolve().parent
folder=engine.parent
p=argparse.ArgumentParser()
p.add_argument('workbook',type=Path,nargs='?',default=folder/'VietNova.xlsx')
p.add_argument('--verify-only',action='store_true')
args=p.parse_args()
book=args.workbook.resolve(strict=True)
target=folder/'PowerBI'
def run(file,*params):
 subprocess.run([sys.executable,str(engine/file),*map(str,params)],cwd=temp,check=True)
with tempfile.TemporaryDirectory(prefix='sync-',dir=folder) as scratch:
 temp=Path(scratch)
 os.environ.update(TEMP=scratch,TMP=scratch,PYTHONUTF8='1')
 run('extract_plan.py',book)
 run('plan_bi.py',target)
 run('test_plan.py')
 tables=Path('PowerBI/Finance.SemanticModel/definition/tables')
 updated=[]
 for f in (temp/tables).glob('*.tmdl'):
  dest=folder/tables/f.name
  old=dest.read_text(encoding='utf-8-sig')
  new=f.read_text(encoding='utf-8-sig')
  marker='\n\tpartition '
  assert old.split(marker)[0]==new.split(marker)[0],f'Customized table {f.name}. Review before replacing.'
  if old!=new:updated.append((f,dest))
 print('Source SHA256',hashlib.sha256(book.read_bytes()).hexdigest())
 print('Changed tables',[f.name for f,_ in updated])
 if args.verify_only:sys.exit(1 if updated else 0)
 for f,dest in updated:
  f.replace(dest)
 print('Open Finance.pbip and refresh in Power BI Desktop.')

