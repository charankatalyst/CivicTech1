var DOMAINS=[
 {id:'mobility',label:'Urban Mobility & Transit',looks:'Real-time data that stays usable on 3G, offline route fallbacks, and ETA accuracy at peak hours.',ph:'e.g. The bus tracker takes 9 seconds to load on a 3G phone and shows stale arrival times at peak hours.'},
 {id:'water',label:'Water & Sanitation',looks:'Complaint-to-fix tracking, tanker and meter data integrity, and SMS fallbacks where apps fail.',ph:'e.g. Residents hear about supply cuts after the fact because notices sit on a slow web page.'},
 {id:'health',label:'Public Healthcare UX',looks:'Queue and appointment clarity, careful patient-data handling, and screens staff can learn in one shift.',ph:'e.g. Patients queue before dawn for OPD tokens because the booking page times out.'},
 {id:'grievance',label:'Citizen Grievance & Portal Speed',looks:'Page speed under load, plain-language errors, vernacular input and a visible complaint status.',ph:'e.g. The grievance form crashes after the third field and loses everything the citizen typed.'},
 {id:'waste',label:'Municipal Waste',looks:'Collection-route reporting, ward-level data capture, and tools that work for field staff on basic phones.',ph:'e.g. Missed pickups are reported by phone and never logged, so no ward pattern is visible.'}
];
var TRUST=['University / HOD Endorsement','DPIIT / Incubator Verified','Open-Source Peer Reviewed'];
var SCALES=[
 {id:'ward',label:'Ward / Campus Pilot',sla:'5–7 Working Days',req:0,also:[1]},
 {id:'city',label:'City Municipality',sla:'10–14 Working Days',req:1,also:[2]},
 {id:'state',label:'State Department',sla:'12–14 Working Days',req:1,also:[2]}
];
var DEPTS={
 mobility:{ward:['DEPT-URB-02','Campus & Ward Transport Desk'],city:['DEPT-URB-04','Smart City SPV & Urban Transport Cell'],state:['DEPT-URB-09','State Transport Department, Digital Services Cell']},
 water:{ward:['DEPT-WSS-01','Ward Water Supply & Sanitation Desk'],city:['DEPT-WSS-05','City Water Board, Innovation Cell'],state:['DEPT-WSS-11','State Public Health Engineering, Technology Cell']},
 health:{ward:['DEPT-HLT-03','Primary Health Centre Digital Desk'],city:['DEPT-HLT-06','Municipal Health Office, Digital Health Cell'],state:['DEPT-HLT-12','State Health Mission, Digital Health Cell']},
 grievance:{ward:['DEPT-GRV-02','Ward Office Citizen Services Desk'],city:['DEPT-GRV-07','Municipal e-Governance & Grievance Cell'],state:['DEPT-GRV-13','State e-Governance Society, Portal Performance Cell']},
 waste:{ward:['DEPT-SWM-01','Ward Solid Waste Management Desk'],city:['DEPT-SWM-04','Municipal Solid Waste Management Cell'],state:['DEPT-SWM-10','State Urban Development, Swachh Mission Cell']}
};
var BY_CODE={};
DOMAINS.forEach(function(d){SCALES.forEach(function(s){var x=DEPTS[d.id][s.id];BY_CODE[x[0]]={code:x[0],name:x[1],domain:d.id,scale:s.id}})});
var SEED=[
 {id:'CTI-2026-0412',title:'Sub-2s Bus ETA Lite',team:'Team Pathfinder',type:'Student Team',deptCode:'DEPT-URB-04',deptName:'Smart City SPV & Urban Transport Cell',trust:TRUST[0],date:'2026-08-14',status:'adopted',
  bottleneck:'Bus arrival pages took over 9 seconds on 3G and showed stale times at peak hours.',solution:'A 38 KB page that caches route data on the device and refreshes only the next three arrivals.'},
 {id:'CTI-2026-0587',title:'Zero-Crash Ration Card Status API',team:'Anvay Labs',type:'Early Startup',deptCode:'DEPT-GRV-13',deptName:'State e-Governance Society, Portal Performance Cell',trust:TRUST[1],date:'2026-09-22',status:'adopted',
  bottleneck:'Status checks failed during month-end rushes, so citizens queued at counters to ask a question.',solution:'A rate-limited, cache-first status endpoint with a plain-language fallback when the backend is slow.'},
 {id:'CTI-2026-0731',title:'Accessible Vernacular Grievance Form',team:'Open Civic Collective',type:'Indie Developer',deptCode:'DEPT-GRV-07',deptName:'Municipal e-Governance & Grievance Cell',trust:TRUST[2],date:'2026-11-03',status:'adopted',
  bottleneck:'The grievance form only worked in English and lost all input when the session expired.',solution:'A screen-reader friendly form in five languages that saves each field as it is filled.'}
];
module.exports={DOMAINS,TRUST,SCALES,DEPTS,BY_CODE,SEED};
