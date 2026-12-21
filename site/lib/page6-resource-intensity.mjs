// Published FY2025 resource-planning rows (not core P&L or workforce productivity).
export const functions=[
  {name:'Operations',actual:4.125429,share:28.42,avg:354.5/12,people:3.918275,nonpay:0.207154,color:'#075444'},
  {name:'Sales',actual:4.037568,share:27.82,avg:258.5/12,people:2.857315,nonpay:1.180253,color:'#1d745a'},
  {name:'Marketing',actual:2.883977,share:19.87,avg:186.5/12,people:2.495615,nonpay:0.388362,color:'#5b9b76'},
  {name:'Technology',actual:1.738152,share:11.97,avg:138.5/12,people:1.531115,nonpay:0.207037,color:'#d49c27'},
  {name:'Finance',actual:1.730386,share:11.92,avg:114.5/12,people:1.399125,nonpay:0.331261,color:'#8f9997'},
];

// Annual planning OPEX is stored in VND billions; convert to VND millions and divide by the mean of 12 monthly average headcounts.
export const opexPerAvgHeadM=(r)=>r.actual*1000/r.avg;
