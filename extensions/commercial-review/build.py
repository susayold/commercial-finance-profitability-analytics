HEADER="<!doctype html><html lang=\"vi\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Finance Lab • Tình huống quản trị</title><style>*{box-sizing:border-box}body{font:16px/1.55 'Segoe UI',sans-serif;background:#f1f5f5;color:#142d43;max-width:1050px;margin:4vh auto;padding:22px}h1{font-size:clamp(27px,5vw,46px);line-height:1.15}small,a{color:#036f63;font-weight:700}small{letter-spacing:2px}section,#kpi{display:flex;gap:16px;flex-wrap:wrap;padding:22px 0;align-items:center}section{background:#0f2f42;color:white;padding:22px;border-radius:12px}input,select{font:inherit;background:#fff2c9;padding:8px;border:0;border-radius:6px;margin-left:5px}article{background:white;border-radius:10px;padding:22px;flex:1}b{display:block;color:#057466;font-size:24px}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;background:white}th,td{padding:9px;text-align:right}th{background:#086d67;color:white}tbody tr[data-c]:nth-child(5n+1){background:#d7eee9;font-weight:600}#kpi{font-weight:600;color:#085955}@media(max-width:640px){td,th{font-size:11px;padding:3px}body{padding:8px}}</style>"
"""Standalone VietNova extension. Run python extensions/commercial-review/build.py."""
import csv,json,html
from pathlib import Path
from collections import defaultdict
here=Path(__file__).resolve().parent
root=here.parents[1]
def load(n):return json.loads((root/'site/data/generated'/n).read_text(encoding='utf8'))
data=load('page2-performance.json');old=load('page6-resources.json')
def rows(f):
 with (root/'data/finance_model/final_v1'/f).open(encoding='utf-8-sig') as fp:return list(csv.DictReader(fp))
names={x['ChannelKey']:x['Channel'] for x in rows('dim_channel.csv')}
channels=defaultdict(lambda:[0,0])
for r in rows('fact_sales.csv'):
 if not r['MonthStart'].startswith('2025'):continue
 a=channels[names[r['ChannelKey']]]
 a[0]+=float(r['NetRevenueVND'])/1e6
 a[1]+=float(r['ContributionProfitVND'])/1e6
assert abs(sum(x[0] for x in channels.values())-data['totals']['actualRevenue']*1e3)<.001
assert abs(sum(x[1] for x in channels.values())-data['totals']['actualContribution']*1e3)<.001
gap=data['opexControls']['reconciliationDelta']*1e3
out=HEADER+"<small>VIETNOVA  /  FY 2025  •  SIMULATED</small><h1>Giảm giá có tạo thêm lãi?</h1><p>Đơn vị triệu VND. Thử giá và lượng riêng cho một kênh. Mô hình giữ nguyên giá vốn và phí biến đổi trên một sản phẩm. Mức tăng sản lượng do bạn nhập, chưa được kiểm định bằng thử nghiệm.</p>"
out+='<section><label>Kênh <select id="channel">'+''.join('<option>'+html.escape(k)+'</option>' for k in sorted(channels))+'</select></label><label>Δ giá (%) <input id="price" type="number" min="-99" max="100" value="-5"></label><label>Δ lượng (%) <input type="number" min="-100" max="500" id="qty" value="10"></label></section><div id="kpi"></div>'
sales=defaultdict(float)
for t in rows('fact_sales.csv'):
 if t['MonthStart'].startswith('2025'):sales[t['MonthStart'][:7]]+=float(t['NetRevenueVND'])
w={'CC-SALES':.28,'CC-MKT':.2,'CC-FIN':.12,'CC-OPS':.28,'CC-IT':.12}
floor=0
for t in rows('fact_opex_headcount.csv'):
 if t['Period'] not in sales:continue
 people=sum(float(t[x]) for x in ['PayrollVND','BenefitsVND','BonusVND'])
 base=sales[t['Period']]*w[t['CostCenterKey']]*.18
 assert abs(max(base,people)-float(t['OPEXActualVND']))<.1
 floor+=max(0,people-base)/1e6
effect=sum(sales.values())*.005/1e6
out+=f'<h2>OPEX • Đối soát FY2025</h2><p>Chênh theo sổ mô phỏng {effect+floor:.6f} triệu VND. Tăng tỷ lệ 17,5% lên 18% tạo {effect:.6f} triệu. Chi phí nhân sự tối thiểu bổ sung {floor:.6f} triệu.</p><p>Trang 2 ghi {gap:.3f} triệu. Trang 6 ghi {old["opexBridgeM"]:.3f} triệu. Giữ riêng các số hiển thị cũ đến lúc duyệt cập nhật. Đây là dữ liệu mô phỏng.</p>'

out+='''<script>const ds='''+json.dumps(channels)+''';let [c,p,q]=document.querySelectorAll("select,input");c.value='Marketplace';const f=x=>x.toLocaleString("vi-VN",{maximumFractionDigits:2});function run(){let [r,g]=ds[c.value],a=+p.value/100,b=+q.value/100,u=g+a*r,y=u*(1+b),z=document.querySelector('#kpi');if(!p.checkValidity()||!q.checkValidity()||!p.value||!q.value){z.textContent='Kiểm tra mức thay đổi.';return}z.innerHTML='<article>Δ doanh thu<b>'+f(r*((1+a)*(1+b)-1))+'</b></article><article>Δ lãi đóng góp<b>'+f(y-g)+'</b></article><article>Δ lượng hòa lãi<b>'+(u>0?f((g/u-1)*100)+'%':'Không khả thi')+'</b></article><p>'+(y<g?'Chưa duyệt • lãi giảm.':'Kiểm tra thêm công suất, biên và tiền trước khi duyệt.')+'</p>'}document.oninput=run;run()</script>'''
(here/'index.html').write_text(out,encoding='utf8')

