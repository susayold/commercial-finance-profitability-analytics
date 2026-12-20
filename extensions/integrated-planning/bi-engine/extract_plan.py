from pathlib import Path
import win32com.client as win,json,sys,hashlib
src=Path(sys.argv[1] if len(sys.argv)>1 else 'VietNova.xlsx').resolve()
def extract():
 a=win.DispatchEx('Excel.Application')
 a.Visible=False;a.EnableEvents=False;a.DisplayAlerts=False;a.ScreenUpdating=False;a.AutomationSecurity=3
 try:
  w=a.Workbooks.Open(str(src),0,True);a.Calculation=-4135
  S=w.Sheets
  snapshots={}
  for case in ['BASE','UPSIDE','DOWNSIDE','CUSTOM']:
   S('Drivers').Range('B4').Value=case
   a.CalculateFullRebuild()
   assert S('Checks').Range('D25').Value=='PASS',case
   snapshots[case]={s.Name:s.Range('A1:AF37').Value2 for s in w.Worksheets if s.Name not in ['Events','Basis','Board']}
  json.dump(dict(sha256=hashlib.sha256(src.read_bytes()).hexdigest(),snapshots=snapshots),open('snap.json','w'))
  print('Excel cases',len(snapshots))
 finally:a.Quit()
if __name__=='__main__':extract()

