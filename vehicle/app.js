'use strict';
/* 機車、汽車保養記錄 — 純前端，資料存 localStorage */
const ITEMS=['機油','齒輪油','輪胎','煞車皮','煞車油','電瓶','火星塞','空氣濾芯','傳動皮帶','冷卻水','變速箱油','鏈條','自訂項目'];
const DOC_TYPES=['保險（強制險）','保險（任意險）','驗車','牌照稅','公路養管費（原燃料費）','自訂項目'];
function defaultIntervals(type){
  if(type==='car') return {
    '機油':{km:5000,months:6},'齒輪油':{km:null,months:null},'輪胎':{km:null,months:null},
    '煞車皮':{km:30000,months:null},'煞車油':{km:null,months:24},'電瓶':{km:null,months:24},
    '火星塞':{km:40000,months:null},'空氣濾芯':{km:20000,months:12},'傳動皮帶':{km:null,months:null},
    '冷卻水':{km:null,months:24},'變速箱油':{km:40000,months:null},'鏈條':{km:null,months:null}};
  return {
    '機油':{km:1000,months:null},'齒輪油':{km:3000,months:null},'輪胎':{km:null,months:null},
    '煞車皮':{km:10000,months:null},'煞車油':{km:null,months:24},'電瓶':{km:null,months:24},
    '火星塞':{km:10000,months:null},'空氣濾芯':{km:10000,months:null},'傳動皮帶':{km:20000,months:null},
    '冷卻水':{km:null,months:24},'變速箱油':{km:null,months:null},'鏈條':{km:500,months:null}};
}
/* 原廠保養行程：依廠牌＋動力型式，熱門車款專屬覆寫（資料見 schedules.js） */
function powertrainOf(v){
  const brands=((typeof window!=='undefined'&&window.VEHICLE_CATALOG)&&window.VEHICLE_CATALOG[v.type])||[];
  const b=brands.find(x=>x.brand===v.brand);
  const m=b&&b.models.find(x=>x.name===v.model);
  if(v.type==='moto'){
    if((m&&(m.type==='電動機車'||m.cc==='電動'))||/gogoro|電動|eMOVING|ionex/i.test((v.brand||'')+(v.model||'')))return 'electric';
    if(m&&m.type==='大重機')return 'big';
    return 'scooter';
  }
  if((m&&m.type==='電動車')||/tesla|特斯拉/i.test(v.brand||'')||/\bEV\b|電動/i.test(v.model||''))return 'electric';
  if(/hybrid|e:HEV|e-Power|油電|PHEV|Prius|CT200h/i.test(v.model||''))return 'hybrid';
  return 'gas';
}
function factorySchedule(v){
  const all=(window.VEHICLE_SCHEDULES&&window.VEHICLE_SCHEDULES[v.type])||{};
  const pt=powertrainOf(v);
  const generic=(all.generic&&all.generic[pt])||{};
  const brand=(all.brands&&all.brands[v.brand]&&all.brands[v.brand][pt])||null;
  const modelKey=all.models&&v.model?Object.keys(all.models).find(k=>v.model===k||v.model.includes(k)||k.includes(v.model)):null;
  const model=modelKey?all.models[modelKey]:null;
  const merged={};
  [generic,brand,model].forEach(src=>{if(src)Object.keys(src).forEach(k=>{merged[k]={km:src[k].km??null,months:src[k].months??null};});});
  const source=model?'車款專屬原廠行程':brand?'原廠通用建議，可自行調整':'通用保養建議，可自行調整';
  return {intervals:merged,source,powertrain:pt};
}
function applyFactorySchedule(v){
  const f=factorySchedule(v);
  v.intervals=f.intervals; v.scheduleSource=f.source;
  return f;
}
function parseDate(s){ if(!s) return null; const p=String(s).split('-').map(Number); if(p.length!==3||p.some(isNaN)) return null; return new Date(p[0],p[1]-1,p[2]); }
function fmtDate(d){ const p=n=>String(n).padStart(2,'0'); return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate()); }
function addMonths(dateStr,months){ const d=parseDate(dateStr); if(!d||!months) return null; const day=d.getDate(); d.setMonth(d.getMonth()+months); if(d.getDate()<day) d.setDate(0); return fmtDate(d); }
function daysBetween(a,b){ const da=parseDate(a),db=parseDate(b); if(!da||!db) return null; return Math.round((db-da)/86400000); }
/* 到期判斷：last={date,odometer}, interval={km,months}, 回傳狀態 ok/soon/overdue/none */
function computeDue(last,interval,currentOdo,todayStr){
  if(!last||!interval||(!interval.km&&!interval.months)) return {status:'none'};
  const out={status:'ok',dueOdo:null,dueDate:null,remainingKm:null,remainingDays:null};
  if(interval.km&&last.odometer!=null&&last.odometer!==''){
    out.dueOdo=Number(last.odometer)+Number(interval.km);
    if(currentOdo!=null&&currentOdo!=='') out.remainingKm=out.dueOdo-Number(currentOdo);
  }
  if(interval.months&&last.date){
    out.dueDate=addMonths(last.date,Number(interval.months));
    out.remainingDays=daysBetween(todayStr,out.dueDate);
  }
  if((out.remainingKm!=null&&out.remainingKm<0)||(out.remainingDays!=null&&out.remainingDays<0)) out.status='overdue';
  else if((out.remainingKm!=null&&interval.km&&out.remainingKm<=Math.min(500,interval.km*0.25))||(out.remainingDays!=null&&out.remainingDays<=30)) out.status='soon';
  return out;
}

/* --- 台灣車輛稅費自動提醒（2026-12-28 查證）---
   使用牌照稅：自用車每年 4/1-4/30；營業用車 4/1-4/30、10/1-10/31（財政部稅務入口網）。
   機車 150cc 以下稅額 0，151cc 以上依級距課徵；純電動汽機車免徵至 2030-12-31。
   公路使用養護安全管理費（原汽車燃料使用費，2026 改名）：自用汽車及機車每年 7/1-7/31；
   營業汽車分季 3/1-3/31、6/1-6/30、9/1-9/30、12/1-12/31（交通部公路局）。
   純電動車目前免徵公路養管費。金額依排氣量級距預估，以繳款書為準。 */
/* 汽車排氣量對照（台灣販售熱門車款常見規格，2026-12-28 整理）：
   vehicles.js 汽車清單無 cc 欄位，依廠牌＋車款關鍵字帶入常見排氣量；
   同車款有多種動力時取台灣常見規格，使用者可在表單手動修正（稅費以行照為準）。
   格式：[廠牌關鍵字, 車款 regex, cc, 動力(可省略=汽油)]，由上而下先比對到先用。 */
const CAR_CC_RULES=[
 ['Toyota',/Prius c/,1497,'hybrid'],['Toyota',/Prius PHEV/,1987,'hybrid'],
 ['Toyota',/Prius（XW20）/,1497,'hybrid'],['Toyota',/Prius/,1798,'hybrid'],
 ['Toyota',/Corolla Cross/,1798],['Toyota',/Corolla Sport/,1987],['Toyota',/Corolla Altis/,1798],
 ['Toyota',/Yaris Cross/,1496],['Toyota',/GR Yaris/,1618],['Toyota',/Yaris（1代）/,1497],['Toyota',/Yaris/,1496],
 ['Toyota',/Vios（1代）/,1497],['Toyota',/Vios/,1496],
 ['Toyota',/Camry（XV30）/,1998],['Toyota',/Camry（XV40）/,2362],['Toyota',/Camry（XV50）/,1998],['Toyota',/Camry/,2487,'hybrid'],
 ['Toyota',/RAV4（XA30）/,2362],['Toyota',/RAV4/,1987],
 ['Toyota',/Crown/,2487,'hybrid'],['Toyota',/Land Cruiser/,2755,'diesel'],
 ['Toyota',/GR86/,2387],['Toyota',/86（ZN6）/,1998],
 ['Toyota',/Sienna（XL30）/,3456],['Toyota',/Sienna/,2487,'hybrid'],
 ['Toyota',/Alphard（AH30）/,3456],['Toyota',/Alphard/,2487,'hybrid'],
 ['Toyota',/Town Ace/,1496],['Toyota',/Hilux/,2755,'diesel'],
 ['Toyota',/Wish（1代）/,1998],['Toyota',/Wish/,1987],['Toyota',/Innova/,1998],['Toyota',/Previa/,2362],['Toyota',/Sienta/,1798],
 ['Honda',/Civic Type R/,1996],['Honda',/Civic（8代）/,1799],['Honda',/Civic（9代）/,1798],
 ['Honda',/Civic/,1993,'hybrid'],['Honda',/Prelude/,1993,'hybrid'],['Honda',/ZR-V/,1993,'hybrid'],
 ['Honda',/CR-V（2代）/,1998],['Honda',/CR-V（3代）/,1997],['Honda',/CR-V（4代）/,2354],['Honda',/CR-V/,1498],
 ['Honda',/HR-V（1代/,1799],['Honda',/HR-V/,1498],['Honda',/Fit（2代）|Fit（3代）/,1497],['Honda',/Fit/,1498],['Honda',/City/,1497],
 ['Honda',/Accord（7代）/,1998],['Honda',/Accord（8代）/,2354],['Honda',/Accord（9代）/,2356],['Honda',/Accord/,1498],
 ['Honda',/Odyssey/,2356],['Honda',/CR-Z/,1497,'hybrid'],['Honda',/Insight/,1339,'hybrid'],
 ['Nissan',/Grand Livina/,1797],['Nissan',/Livina/,1598],['Nissan',/Sentra 180/,1769],
 ['Nissan',/Bluebird Sylphy/,1997],['Nissan',/Super Sentra/,1798],['Nissan',/Sentra/,1598],
 ['Nissan',/Kicks/,1598],['Nissan',/Qashqai/,1498,'hybrid'],['Nissan',/X-Trail（T30）/,1998],
 ['Nissan',/X-Trail（T32）/,2488],['Nissan',/X-Trail/,1497,'hybrid'],
 ['Nissan',/Tiida（1代/,1797],['Nissan',/Tiida/,1598],['Nissan',/March（K11）/,1275],['Nissan',/March/,1198],
 ['Nissan',/Teana（J31）/,2349],['Nissan',/Teana/,2488],['Nissan',/Murano/,3498],
 ['Nissan',/Juke（F15）/,1618],['Nissan',/Juke/,999],['Nissan',/Altima/,1997],['Nissan',/Serena/,1998],['Nissan',/370Z/,3696],
 ['Mazda',/CX-60/,2488],['Mazda',/CX-90/,3283],['Mazda',/CX-9（TB）/,3721],['Mazda',/CX-9/,2488],
 ['Mazda',/CX-7/,2261],['Mazda',/Mazda8/,2261],['Mazda',/RX-8/,1308],
 ['Mazda',/Mazda2/,1496],['Mazda',/Mazda5/,1999],['Mazda',/Tribute/,2261],
 ['Mazda',/Mazda3|Mazda6|CX-3|CX-30|CX-5|MX-5/,1998],
 ['Mitsubishi',/Eclipse Cross/,1499],['Mitsubishi',/Colt Plus/,1499],['Mitsubishi',/XForce/,1499],
 ['Mitsubishi',/J Space/,1498],['Mitsubishi',/Lancer Virage/,1834],['Mitsubishi',/Lancer/,1798],
 ['Mitsubishi',/Outlander（1代）/,2378],['Mitsubishi',/Outlander/,1499,'hybrid'],
 ['Mitsubishi',/Zinger/,1499],['Mitsubishi',/Delica（舊款）/,2351],['Mitsubishi',/Delica/,2378],
 ['Mitsubishi',/Savrin/,1997],['Mitsubishi',/Grunder/,2378],['Mitsubishi',/ASX/,1998],
 ['Mitsubishi',/Pajero/,3200,'diesel'],
 ['Ford',/Tourneo Connect/,1968,'diesel'],['Ford',/Tourneo Custom/,1996,'diesel'],
 ['Ford',/Ranger（T6）/,3198,'diesel'],['Ford',/Ranger/,1996,'diesel'],
 ['Ford',/Territory/,1490],['Ford',/Mustang/,2261],['Ford',/Focus（MK2）|Focus（MK3）/,1999],
 ['Ford',/Focus/,1497],['Ford',/Fiesta/,1499],['Ford',/Mondeo（MK4）/,2261],['Ford',/Mondeo/,1999],
 ['Ford',/Kuga（MK2）/,1498],['Ford',/Kuga/,1496],['Ford',/Escape/,2261],['Ford',/i-Max/,1999],
 ['Ford',/EcoSport/,1498],['Ford',/Explorer/,2261],['Ford',/Tierra/,1598],
 ['Hyundai',/Kona Hybrid/,1580,'hybrid'],['Hyundai',/Kona/,1591],['Hyundai',/Venue/,1598],
 ['Hyundai',/Mufasa/,1999],['Hyundai',/Tucson L/,1598],['Hyundai',/Tucson（JM）/,1975],
 ['Hyundai',/ix35/,1998],['Hyundai',/Tucson/,1591],['Hyundai',/Santa Fe（CM）/,2188,'diesel'],
 ['Hyundai',/Santa Fe（DM）|Santa Fe（TM）/,2199,'diesel'],['Hyundai',/Santa Fe/,1598,'hybrid'],
 ['Hyundai',/Palisade/,2497,'hybrid'],['Hyundai',/Custin/,1497],['Hyundai',/Staria/,2199,'diesel'],
 ['Hyundai',/Starex/,2497,'diesel'],['Hyundai',/Elantra（XD）/,1795],['Hyundai',/Elantra（AD）/,1999],
 ['Hyundai',/Elantra/,1797],['Hyundai',/Sonata/,1998],['Hyundai',/i30（PD）/,1353],
 ['Hyundai',/i30/,1591],['Hyundai',/i10/,1086],['Hyundai',/Verna/,1591],['Hyundai',/Veloster/,1591],
 ['Kia',/Picanto（SA）/,1086],['Kia',/Picanto（TA）/,1248],['Kia',/Picanto/,1197],
 ['Kia',/Stonic/,998],['Kia',/Sportage（KM）/,1991],['Kia',/Sportage（SL）/,1998],
 ['Kia',/Sportage（QL）/,1995],['Kia',/Sportage/,1598],
 ['Kia',/Sorento（BL）/,2497,'diesel'],['Kia',/Sorento/,1598,'hybrid'],
 ['Kia',/Carnival（YP）/,2199,'diesel'],['Kia',/Carnival/,2151,'diesel'],
 ['Kia',/Rio/,1396],['Kia',/Cerato（LD）/,1599],['Kia',/Forte|Cerato/,1591],
 ['Kia',/Carens（UN）/,1991],['Kia',/Carens/,1999],['Kia',/Optima/,1998],
 ['Kia',/Soul（AM）/,1591],['Kia',/Soul/,1999],
 ['MG',/ZS/,1498],['MG',/HS/,1490],['MG',/G50/,1490],
 ['Luxgen',/URX/,1798],['Luxgen',/U6/,1798],['Luxgen',/S5/,1798],
 ['Luxgen',/S3|U5/,1556],['Luxgen',/M7|U7|V7|CEO/,2198],
 ['Suzuki',/Swift（ZC11）/,1490],['Suzuki',/Swift（ZC72）/,1372],['Suzuki',/Swift（ZC33）/,998],
 ['Suzuki',/Swift/,1197,'hybrid'],['Suzuki',/Jimny（JB43）/,1328],['Suzuki',/Jimny/,1462],
 ['Suzuki',/Grand Vitara/,2393],['Suzuki',/S-Cross|Vitara/,1373,'hybrid'],['Suzuki',/SX4（舊款）/,1586],
 ['Suzuki',/Carry/,1462],['Suzuki',/Solio/,1328],['Suzuki',/Alto/,996],
 ['Suzuki',/Ignis/,1197],['Suzuki',/Baleno/,998],['Suzuki',/Liana/,1586],
 ['Subaru',/WRX（VA）/,1998],['Subaru',/WRX/,2387],['Subaru',/BRZ（ZC6）/,1998],['Subaru',/BRZ/,2387],
 ['Subaru',/Crosstrek/,1995],['Subaru',/Forester（SG）|Forester（SH）/,1994],
 ['Subaru',/Forester（SJ）/,1998],['Subaru',/Forester/,2498],
 ['Subaru',/Impreza（GD）/,1994],['Subaru',/Impreza（GH/,1498],['Subaru',/Impreza（GP/,1599],
 ['Subaru',/Impreza/,1995],['Subaru',/Legacy（BL/,1994],['Subaru',/Legacy/,2498],
 ['Subaru',/XV/,1995],['Subaru',/Outback（BT）/,2387],['Subaru',/Outback/,2498],
 ['Subaru',/Levorg/,2387],['Subaru',/Tribeca/,3630],
 ['Škoda',/Fabia（2代）/,1197],['Škoda',/Fabia/,999],['Škoda',/Scala|Kamiq/,999],
 ['Škoda',/Octavia（2代）/,1598],['Škoda',/Octavia（3代）/,1395],['Škoda',/Octavia/,1498],
 ['Škoda',/Superb（2代）/,1798],['Škoda',/Superb/,1984],['Škoda',/Karoq/,1498],
 ['Škoda',/Kodiaq（1代）/,1984],['Škoda',/Kodiaq/,1498],['Škoda',/Yeti|Rapid/,1197],
 ['Volkswagen',/Golf（5代）/,1595],['Volkswagen',/Golf（6代）/,1390],['Volkswagen',/Golf（7代）/,1395],
 ['Volkswagen',/Golf/,1498],['Volkswagen',/Passat（B6）/,1984],['Volkswagen',/Passat（B7）/,1798],
 ['Volkswagen',/Passat/,1984],['Volkswagen',/T-Cross/,999],['Volkswagen',/T-Roc/,1498],
 ['Volkswagen',/Tiguan（1代）/,1984],['Volkswagen',/Tiguan（2代）/,1395],['Volkswagen',/Tiguan/,1498],
 ['Volkswagen',/Touran（1代）/,1390],['Volkswagen',/Touran/,1498],['Volkswagen',/Polo（5代）/,1598],['Volkswagen',/Polo/,999],
 ['Volkswagen',/Sharan|Beetle|Scirocco/,1390],['Volkswagen',/Touareg/,2967,'diesel'],
 ['Volvo',/S40/,1999],['Volvo',/S60（1代）/,1984],['Volvo',/S80/,2495],
 ['Volvo',/XC70/,3192],['Volvo',/XC90（1代）/,2521],['Volvo',/XC60（1代）/,1999],
 ['Volvo',/V60|V40|S60|XC40|XC60|XC90/,1969],
 ['Lexus',/LBX/,1490,'hybrid'],['Lexus',/UX/,1987,'hybrid'],['Lexus',/CT200h/,1798,'hybrid'],
 ['Lexus',/IS（XE20）/,2499],['Lexus',/IS/,1998],['Lexus',/ES（XV40）/,3456],
 ['Lexus',/ES（XV60）/,2494],['Lexus',/ES/,2487,'hybrid'],['Lexus',/GS（S190）/,2994],
 ['Lexus',/GS/,1998],['Lexus',/LS（XF40）/,4608],['Lexus',/LS/,3456,'hybrid'],['Lexus',/RX（AL10）/,3456],['Lexus',/RX（AL20）/,1998],
 ['Lexus',/RX/,2393],['Lexus',/NX（AZ10）/,1998],['Lexus',/NX/,2487,'hybrid'],['Lexus',/LM/,2487,'hybrid'],
 ['BMW',/M2|M3|M4/,2993],['BMW',/M5/,4395,'hybrid'],
 /* 世代專屬規則必須排在通用 X1/X3/X5 規則之前，否則永遠比不到（2026-12-28 遮蔽修正） */
 ['BMW',/X1（E84）/,1995],['BMW',/X1（F48）/,1499],['BMW',/X3（F25）/,1997],
 ['BMW',/X5（E70）/,2979],['BMW',/X5（F15）|X6（F16）/,2993],
 ['BMW',/1 Series|2 Series Gran|2 Series Active|X1|X2/,1499],
 ['BMW',/3 Series|4 Series|2 Series Coupé/,1998],['BMW',/5 Series/,1998],
 ['BMW',/7 Series|X7/,2998],['BMW',/X5|X6/,2998],['BMW',/X3/,1998],
 ['BMW',/1系列（E87）/,1995],['BMW',/1系列（F20）/,1598],['BMW',/3系列（E90）/,1995],
 ['BMW',/3系列（F30）/,1997],['BMW',/5系列（E60）/,2497],['BMW',/5系列（F10）/,1997],
 ['BMW',/5系列（G30）/,1998],['BMW',/7系列/,2979],['BMW',/Z4/,1997],
 ['Mercedes-Benz',/Mercedes-AMG|Mercedes-Maybach SL|G-Class/,3982],
 /* 世代專屬規則必須排在通用 C/E/S-Class、CLA/GLA 規則之前（同上遮蔽修正） */
 ['Mercedes-Benz',/A-Class（W176）|B-Class|GLA（X156）|CLA（C117）|SLK/,1595],
 ['Mercedes-Benz',/C-Class（W204）|E-Class（W211）|E-Class（W212）/,1796],
 ['Mercedes-Benz',/C-Class（W205）|E-Class（W213）|GLC（X253）/,1991],
 ['Mercedes-Benz',/S-Class（W221）|ML-Class/,3498],['Mercedes-Benz',/S-Class（W222）/,2996],
 ['Mercedes-Benz',/S-Class|GLS/,2999],['Mercedes-Benz',/C-Class|E-Class|GLC|GLE|CLE/,1999],
 ['Mercedes-Benz',/A-Class Hatchback|CLA|GLA|GLB/,1332],
 ['Mercedes-Benz',/V-Klasse|Vito/,1950,'diesel'],
 ['Mercedes-Benz',/GLK/,2143,'diesel'],
 ['Audi',/RS 3/,2480],['Audi',/RS 5/,2894],['Audi',/S5|SQ5|Q8|A8/,2995],
 ['Audi',/A6（C6）/,2773],['Audi',/A6（C7）/,1984],
 ['Audi',/A3 Sportback/,1498],['Audi',/A5|A6|Q5/,1984],['Audi',/Q2/,1498],['Audi',/Q3/,1498],
 ['Audi',/A3（8P）/,1798],['Audi',/A3（8V）/,1395],['Audi',/A4（B7）/,1984],
 ['Audi',/A4（B8）/,1798],['Audi',/A4（B9）/,1984],
 ['Audi',/Q7/,2967,'diesel'],['Audi',/TT/,1984],
 ['Mini',/Cooper（R56）|Clubman（R55）|Countryman（R60）/,1598],['Mini',/Cooper|Countryman|Clubman/,1499],
 ['Peugeot',/208（1代）/,1199],['Peugeot',/207|308（T7）|2008（1代）|3008（1代）|5008（1代）|508|RCZ/,1598],
 ['Peugeot',/208|2008|408|3008|5008|308/,1199],
 ['Citroën',/Berlingo/,1499,'diesel'],['Citroën',/C5 Aircross/,1199],
 ['Citroën',/C3 Picasso|C4 Picasso|Grand C4 Picasso/,1598],
 ['Opel',/Combo/,1499,'diesel'],['Opel',/Astra（H）|Zafira/,1796],['Opel',/Vectra/,2198],
 ['Opel',/Astra|Mokka|Grandland/,1199],
 ['Land Rover',/Discovery 3/,2720,'diesel'],['Land Rover',/Discovery 4|Range Rover Sport（L320）/,2993,'diesel'],
 ['Land Rover',/Freelander/,2179,'diesel'],['Land Rover',/Range Rover（L322）/,4398],
 ['Land Rover',/Range Rover（L405）/,2995],['Land Rover',/Discovery$/,2997,'diesel'],['Land Rover',/Range Rover Sport|Range Rover$/,2996],
 ['Land Rover',/Evoque|Discovery Sport|Velar|Defender/,1997],
 ['Alfa Romeo',/Giulia/,1995],['Alfa Romeo',/Stelvio/,1995],['Alfa Romeo',/Junior/,1199],
 ['Alfa Romeo',/147|GT|Brera|Spider/,1970],['Alfa Romeo',/159/,2198],
 ['Infiniti',/QX60/,1997],['Infiniti',/FX35|QX70|EX35/,3498],['Infiniti',/G37|M37/,3696],
 ['Infiniti',/Q50|Q60|QX30/,1991],['Infiniti',/Q30/,1595],
 ['Jeep',/Wrangler（JK）/,3778],['Jeep',/Wrangler/,1995],['Jeep',/Grand Cherokee/,3701],
 ['Jaguar',/XF（X250）/,2993,'diesel'],['Jaguar',/XJ/,2995],['Jaguar',/XF|XE|F-Pace|E-Pace|F-Type/,1997],
 ['Porsche',/718/,1988],['Porsche',/911（997）/,3614],['Porsche',/911/,2981],
 ['Porsche',/Panamera（970）/,3605],['Porsche',/Panamera/,2894],['Porsche',/Macan/,1984],
 ['Porsche',/Cayenne（957）|Cayenne（958）/,3598],['Porsche',/Cayenne/,2995],
 ['Porsche',/Boxster|Cayman/,2893],
 ['Aston Martin',/V8 Vantage/,4280],['Aston Martin',/DB9|Rapide|Vanquish（2代）/,5935],
 ['Aston Martin',/Vanquish/,5204],['Aston Martin',/Vantage|DB12|DB11|DBX/,3982],
 ['Bentley',/Mulsanne/,6752],['Bentley',/Continental GT（1代）|Continental GT（2代）|Flying Spur（1代）/,5998],
 ['Bentley',/Flying Spur|Continental GT/,3996,'hybrid'],['Bentley',/Bentayga/,3996],
 ['Ferrari',/296|F80/,2992,'hybrid'],['Ferrari',/849/,3990,'hybrid'],
 ['Ferrari',/12Cilindri|Purosangue|812/,6496],['Ferrari',/FF|GTC4Lusso|F12/,6262],
 ['Ferrari',/F430/,4308],['Ferrari',/458/,4497],['Ferrari',/488/,3902],
 ['Ferrari',/California T|Amalfi/,3855],['Ferrari',/California/,4297],
 ['Lamborghini',/Temerario/,3995,'hybrid'],['Lamborghini',/Revuelto/,6498,'hybrid'],['Lamborghini',/Aventador/,6498],
 ['Lamborghini',/Murciélago/,6496],['Lamborghini',/Urus/,3996,'hybrid'],['Lamborghini',/Gallardo|Huracán/,5204],
 ['Lotus',/Emira/,1991],['Lotus',/Elise/,1798],['Lotus',/Exige|Evora/,3456],
 ['Maserati',/Quattroporte（5代）/,4244],['Maserati',/GranTurismo（1代）|GranCabrio（1代）/,4691],
 ['Maserati',/Quattroporte|Ghibli|Levante/,2979],['Maserati',/Grecale/,1995],
 ['Maserati',/GranTurismo|GranCabrio|MCPura/,2992],
 ['McLaren',/Artura/,2993,'hybrid'],['McLaren',/MP4|650S|570S/,3799],['McLaren',/GTS|750S|720S/,3994],
 ['Rolls-Royce',/Ghost（1代）|Wraith|Dawn/,6592],['Rolls-Royce',/Ghost|Phantom|Cullinan/,6749],
];
/* 同車款多排氣量規格（台灣販售主要動力規格，2026-12-28 整理）：
   熱門車款列出多種 cc＋動力供表單下拉選擇；未列到的車款退回 CAR_CC_RULES 單一常見規格。
   格式：[廠牌關鍵字, 車款 regex, [[cc,動力],...]]，動力 gas/diesel/hybrid/electric。
   規格為常見販售規格，實際以行照為準，表單保留自訂排氣量。 */
const CAR_SPEC_RULES=[
 ['MG',/^HS$/,[[1490,'gas'],[1995,'gas'],[1490,'hybrid']]],
 ['MG',/^ZS$/,[[1498,'gas']]],
 ['Toyota',/Corolla Cross/,[[1798,'gas'],[1798,'hybrid']]],
 ['Toyota',/Corolla Altis（10代）/,[[1798,'gas'],[1987,'gas']]],
 ['Toyota',/Corolla Altis（9代）/,[[1598,'gas'],[1794,'gas']]],
 ['Toyota',/Corolla Altis（11代）/,[[1798,'gas']]],
 ['Toyota',/Corolla Altis/,[[1798,'gas'],[1798,'hybrid'],[1987,'gas']]],
 ['Toyota',/RAV4（XA30）/,[[2362,'gas'],[3456,'gas']]],
 ['Toyota',/RAV4（XA40）/,[[1987,'gas'],[2494,'hybrid']]],
 ['Toyota',/RAV4（XA50）/,[[1987,'gas'],[2487,'hybrid']]],
 ['Toyota',/RAV4/,[[2487,'hybrid']]],
 ['Toyota',/Camry（XV70）/,[[1987,'gas'],[2487,'gas'],[2487,'hybrid']]],
 ['Toyota',/Camry（XV50）/,[[1998,'gas'],[2494,'gas'],[2494,'hybrid']]],
 ['Toyota',/Camry（XV40）/,[[2362,'gas'],[3456,'gas']]],
 ['Toyota',/Camry（XV30）/,[[1998,'gas'],[2995,'gas']]],
 ['Toyota',/^Camry$/,[[1987,'gas'],[2487,'hybrid']]],
 ['Toyota',/Crown Crossover/,[[2487,'hybrid'],[2393,'hybrid']]],
 ['Toyota',/Crown Sport/,[[2487,'hybrid']]],
 ['Toyota',/Alphard（AH30）/,[[3456,'gas'],[2494,'hybrid']]],
 ['Toyota',/Prius PHEV/,[[1987,'hybrid']]],
 ['Toyota',/Prius（XW50）|Prius（XW30）/,[[1798,'hybrid']]],
 ['Toyota',/Sienna（XL30）/,[[3456,'gas'],[2664,'gas']]],
 ['Toyota',/Hilux/,[[2755,'diesel']]],
 ['Toyota',/Land Cruiser/,[[2755,'diesel']]],
 ['Honda',/CR-V（5代）/,[[1498,'gas']]],
 ['Honda',/CR-V（4代）|CR-V（3代）/,[[1997,'gas'],[2354,'gas']]],
 ['Honda',/CR-V（2代）/,[[1998,'gas'],[2354,'gas']]],
 ['Honda',/^CR-V$/,[[1498,'gas'],[1993,'hybrid']]],
 ['Honda',/HR-V（1代/,[[1799,'gas']]],
 ['Honda',/^HR-V$/,[[1498,'gas'],[1498,'hybrid']]],
 ['Honda',/^Fit$/,[[1498,'gas'],[1498,'hybrid']]],
 ['Honda',/Civic（9代）/,[[1798,'gas'],[1997,'gas']]],
 ['Honda',/Civic（8代）/,[[1799,'gas'],[1998,'gas']]],
 ['Honda',/^Civic$/,[[1993,'hybrid']]],
 ['Honda',/Accord（10代）/,[[1498,'gas'],[1993,'hybrid']]],
 ['Honda',/Accord（7代）/,[[1998,'gas'],[2997,'gas']]],
 ['Honda',/Accord（8代）/,[[1997,'gas'],[2354,'gas'],[3471,'gas']]],
 ['Honda',/Accord（9代）/,[[2356,'gas'],[1993,'hybrid']]],
 ['Nissan',/^Kicks$/,[[1598,'gas']]],
 ['Nissan',/X-Trail（T32）/,[[1997,'gas'],[2488,'gas']]],
 ['Nissan',/X-Trail（T30）/,[[1998,'gas'],[2488,'gas']]],
 ['Nissan',/^X-Trail$/,[[1497,'hybrid']]],
 ['Nissan',/Tiida（1代/,[[1598,'gas'],[1797,'gas']]],
 ['Nissan',/Teana（J32）/,[[1997,'gas'],[2496,'gas'],[3498,'gas']]],
 ['Nissan',/Big Tiida|Tiida（2代）/,[[1598,'gas'],[1618,'gas']]],
 ['Nissan',/Juke（F15）/,[[1598,'gas'],[1618,'gas']]],
 ['Nissan',/Teana（J31）/,[[1998,'gas'],[2349,'gas'],[3498,'gas']]],
 ['Nissan',/^Sentra$/,[[1598,'gas']]],
 ['Mazda',/^CX-5$/,[[2488,'gas']]],
 ['Mazda',/CX-5（KF）/,[[1998,'gas'],[2488,'gas'],[2191,'diesel']]],
 ['Mazda',/CX-5（KE）/,[[1998,'gas'],[2488,'gas'],[2191,'diesel']]],
 ['Mazda',/CX-60/,[[2488,'gas'],[3283,'gas']]],
 ['Mazda',/Mazda6（GJ）/,[[1998,'gas'],[2488,'gas'],[2191,'diesel']]],
 ['Mazda',/Mazda3（BM\/BN）/,[[1998,'gas'],[1496,'gas']]],
 ['Mazda',/^Mazda3$|^CX-30$/,[[1998,'gas']]],
 ['Mazda',/Mazda3（BK|Mazda3（BL/,[[1598,'gas'],[1999,'gas']]],
 ['Mazda',/Mazda6（GG/,[[1999,'gas'],[2261,'gas']]],
 ['Mazda',/Mazda6（GH/,[[1999,'gas'],[2488,'gas']]],
 ['Mazda',/MX-5（NC）/,[[1999,'gas']]],
 ['Mazda',/Mazda2（DE）/,[[1498,'gas']]],
 ['Mitsubishi',/Outlander（3代）/,[[1998,'gas'],[2359,'gas']]],
 ['Mitsubishi',/^Outlander$/,[[1499,'hybrid']]],
 ['Mitsubishi',/Lancer Fortis/,[[1798,'gas'],[1998,'gas']]],
 ['Mitsubishi',/Colt Plus（舊款）/,[[1598,'gas']]],
 ['Mitsubishi',/Savrin/,[[1997,'gas'],[2378,'gas']]],
 ['Ford',/Kuga（MK3）/,[[1496,'gas']]],
 ['Ford',/Kuga（MK2）/,[[1498,'gas'],[1596,'gas'],[1999,'gas']]],
 ['Ford',/Focus（MK4）/,[[1497,'gas']]],
 ['Ford',/Focus（MK3\.5）/,[[998,'gas'],[1498,'gas']]],
 ['Ford',/Focus（MK3）/,[[1596,'gas'],[1999,'gas']]],
 ['Ford',/Focus（MK2）/,[[1798,'gas'],[1999,'gas']]],
 ['Ford',/Mustang（S550）/,[[2261,'gas'],[4951,'gas']]],
 ['Ford',/^Mustang$/,[[2261,'gas'],[5038,'gas']]],
 ['Ford',/Ranger（T6）/,[[2198,'diesel'],[3198,'diesel']]],
 ['Ford',/^Ranger$/,[[1996,'diesel'],[2956,'gas']]],
 ['Ford',/Fiesta（MK6\.5）/,[[998,'gas'],[1499,'gas']]],
 ['Ford',/Mondeo（MK5）/,[[1999,'gas'],[1999,'hybrid']]],
 ['Ford',/Escape/,[[2261,'gas'],[2995,'gas']]],
 ['Ford',/^Territory$/,[[1490,'gas'],[1498,'hybrid']]],
 ['Ford',/EcoSport/,[[998,'gas'],[1498,'gas']]],
 ['Hyundai',/Tucson L/,[[1598,'gas'],[1598,'hybrid']]],
 ['Hyundai',/Tucson（TL）/,[[1591,'gas'],[1999,'gas'],[1995,'diesel']]],
 ['Hyundai',/ix35/,[[1998,'gas'],[1995,'diesel']]],
 ['Hyundai',/^Santa Fe$/,[[1598,'hybrid']]],
 ['Hyundai',/Santa Fe（TM）/,[[2199,'diesel'],[2359,'gas']]],
 ['Hyundai',/Santa Fe（DM）/,[[2199,'diesel'],[2359,'gas']]],
 ['Hyundai',/Palisade/,[[2497,'hybrid']]],
 ['Hyundai',/Kona（OS）/,[[1591,'gas'],[1998,'gas']]],
 ['Hyundai',/^Kona$/,[[1580,'hybrid']]],
 ['Hyundai',/Custin/,[[1497,'gas'],[1975,'gas']]],
 ['Hyundai',/Staria/,[[2199,'diesel'],[1598,'hybrid']]],
 ['Hyundai',/Elantra（AD）/,[[1591,'gas'],[1999,'gas']]],
 ['Hyundai',/Sonata（LF）/,[[1999,'gas'],[2359,'gas']]],
 ['Hyundai',/Tucson（JM）/,[[1975,'gas'],[1991,'diesel'],[2656,'gas']]],
 ['Hyundai',/i30（PD）/,[[1353,'gas'],[1998,'gas']]],
 ['Kia',/^Sportage$/,[[1598,'gas'],[1598,'hybrid']]],
 ['Kia',/Sportage（QL）/,[[1995,'diesel'],[1591,'gas']]],
 ['Kia',/^Sorento$/,[[1598,'hybrid']]],
 ['Kia',/Sorento（UM）/,[[2199,'diesel'],[2359,'gas']]],
 ['Kia',/^Carnival$/,[[2151,'diesel']]],
 ['Kia',/Cerato（YD）/,[[1591,'gas'],[1999,'gas']]],
 ['Kia',/Carens（RP）/,[[1685,'diesel'],[1999,'gas']]],
 ['Luxgen',/U6（舊款）/,[[1798,'gas'],[1998,'gas']]],
 ['Luxgen',/S5/,[[1798,'gas'],[1998,'gas']]],
 ['Suzuki',/^Vitara$/,[[1373,'hybrid']]],
 ['Suzuki',/SX4（舊款）/,[[1586,'gas'],[1995,'gas']]],
 ['Suzuki',/Grand Vitara/,[[1995,'gas'],[2393,'gas']]],
 ['Suzuki',/SX4 Crossover/,[[1586,'gas'],[1373,'hybrid']]],
 ['Subaru',/^Forester$/,[[2498,'gas'],[2498,'hybrid']]],
 ['Subaru',/Forester（SK）/,[[1995,'gas']]],
 ['Subaru',/Forester（SJ）/,[[1998,'gas']]],
 ['Subaru',/^Crosstrek$/,[[1995,'gas']]],
 ['Subaru',/Levorg（VM）/,[[1599,'gas'],[1998,'gas']]],
 ['Subaru',/Levorg/,[[2387,'gas']]],
 ['Subaru',/Legacy（BM|Legacy（BR/,[[1994,'gas'],[2457,'gas']]],
 ['Subaru',/Outback（BR）/,[[2457,'gas'],[3630,'gas']]],
 ['Subaru',/Forester（SG）|Forester（SH）/,[[1994,'gas'],[2457,'gas']]],
 ['Subaru',/Outback（BT）/,[[2498,'gas']]],
 ['Škoda',/^Octavia$|^Octavia Combi$/,[[1498,'gas'],[1984,'gas']]],
 ['Škoda',/^Superb$|^Superb Combi$/,[[1498,'gas'],[1984,'gas']]],
 ['Škoda',/^Kodiaq$/,[[1498,'gas'],[1984,'gas']]],
 ['Škoda',/Kodiaq（1代）/,[[1395,'gas'],[1984,'gas'],[1968,'diesel']]],
 ['Škoda',/^Karoq$/,[[1498,'gas']]],
 ['Škoda',/^Scala$/,[[999,'gas'],[1498,'gas']]],
 ['Škoda',/^Kamiq$/,[[999,'gas']]],
 ['Škoda',/^Fabia$/,[[999,'gas'],[1498,'gas']]],
 ['Škoda',/Octavia（2代）/,[[1598,'gas']]],
 ['Škoda',/Octavia（3代）/,[[1395,'gas'],[1984,'gas']]],
 ['Škoda',/Superb（2代）/,[[1798,'gas']]],
 ['Škoda',/Superb（3代）/,[[1395,'gas'],[1984,'gas']]],
 ['Volkswagen',/^Golf$|Golf Variant/,[[1498,'gas'],[1984,'gas']]],
 ['Volkswagen',/^Tiguan$/,[[1498,'gas'],[1984,'gas']]],
 ['Volkswagen',/Tiguan（2代）/,[[1395,'gas'],[1984,'gas']]],
 ['Volkswagen',/^T-Roc$/,[[1498,'gas']]],
 ['Volkswagen',/Passat Variant/,[[1984,'gas']]],
 ['Volvo',/^XC40$/,[[1969,'hybrid']]],
 ['Volvo',/^XC60$|^XC90$|^V60$/,[[1969,'gas'],[1969,'hybrid']]],
 ['Lexus',/^NX$/,[[1987,'gas'],[2393,'gas'],[2487,'hybrid']]],
 ['Lexus',/^RX$/,[[2393,'gas'],[2487,'hybrid'],[2393,'hybrid']]],
 ['Lexus',/^ES$/,[[1987,'gas'],[2487,'gas'],[2487,'hybrid']]],
 ['Lexus',/^IS$/,[[2494,'hybrid']]],
 ['Lexus',/^UX$/,[[1987,'hybrid']]],
 ['Lexus',/^LM$/,[[2487,'hybrid'],[2393,'hybrid']]],
 ['BMW',/3 Series/,[[1998,'gas'],[2998,'gas'],[1998,'hybrid']]],
 ['BMW',/5 Series/,[[1998,'hybrid']]],
 ['BMW',/^X3$|X4/,[[1998,'gas'],[2998,'gas']]],
 ['BMW',/^X5$/,[[2993,'diesel'],[2998,'gas']]],
 ['BMW',/^X6$/,[[2998,'gas'],[4395,'gas']]],
 ['BMW',/1 Series|2 Series Gran/,[[1499,'gas'],[1998,'gas']]],
 ['BMW',/^X1$/,[[1499,'gas']]],
 ['BMW',/^X2$/,[[1499,'gas'],[1998,'gas']]],
 ['BMW',/X1（E84）/,[[1995,'gas'],[1995,'diesel']]],
 ['BMW',/X3（F25）/,[[1997,'gas'],[1995,'diesel']]],
 ['BMW',/X5（E70）/,[[2979,'gas'],[4395,'gas'],[2993,'diesel']]],
 ['BMW',/X5（F15）|X6（F16）/,[[2993,'gas'],[4395,'gas'],[2993,'diesel']]],
 /* 賓士歷年世代規格排在通用規格之前，否則世代 cc 被現行款規格遮蔽（2026-12-28） */
 ['Mercedes-Benz',/C-Class（W204）|E-Class（W211）|E-Class（W212）/,[[1796,'gas']]],
 ['Mercedes-Benz',/C-Class（W205）|E-Class（W213）|GLC（X253）/,[[1991,'gas']]],
 ['Mercedes-Benz',/S-Class（W221）|ML-Class/,[[3498,'gas']]],
 ['Mercedes-Benz',/S-Class（W222）/,[[2996,'gas']]],
 ['Mercedes-Benz',/A-Class（W176）|B-Class|GLA（X156）|CLA（C117）|SLK/,[[1595,'gas']]],
 ['Mercedes-Benz',/C-Class/,[[1496,'gas'],[1999,'gas'],[1991,'gas']]],
 ['Mercedes-Benz',/E-Class|CLE/,[[1999,'gas'],[2999,'gas']]],
 ['Mercedes-Benz',/GLC/,[[1999,'gas']]],
 ['Mercedes-Benz',/GLE/,[[1993,'diesel'],[2999,'gas']]],
 ['Mercedes-Benz',/A-Class Hatchback|GLA/,[[1332,'gas'],[1991,'gas']]],
 ['Mercedes-Benz',/CLA|GLB/,[[1499,'hybrid'],[1991,'gas']]],
 ['Mercedes-Benz',/S-Class/,[[2989,'diesel'],[2999,'gas'],[3982,'gas']]],
 ['Mercedes-Benz',/GLS/,[[2999,'gas']]],
 ['Audi',/A3 Sportback/,[[1498,'gas']]],
 ['Audi',/^A5|^Q5/,[[1984,'gas'],[2995,'gas']]],
 ['Audi',/^A6 Sedan$|^A6 Avant$/,[[1984,'gas']]],
 ['Audi',/A6（C6）/,[[1984,'gas'],[2773,'gas'],[2967,'diesel'],[2995,'gas']]],
 ['Audi',/A6（C7）/,[[1798,'gas'],[1984,'gas'],[2967,'diesel'],[2995,'gas']]],
 ['Audi',/^Q3/,[[1498,'gas'],[1984,'gas']]],
 ['Audi',/^Q2/,[[1498,'gas'],[1984,'gas']]],
 ['Mini',/^Cooper$|Countryman$|Clubman$/,[[1499,'gas'],[1998,'gas']]],
 ['Porsche',/^Macan$/,[[1984,'gas'],[2894,'gas']]],
 ['Porsche',/^Cayenne$/,[[2995,'gas'],[3996,'gas'],[2995,'hybrid']]],
 ['Porsche',/^Panamera$/,[[2894,'gas'],[3996,'gas'],[2894,'hybrid']]],
 ['Porsche',/^911$/,[[2981,'gas'],[3591,'hybrid'],[3996,'gas']]],
 ['Porsche',/^718$/,[[1988,'gas'],[3995,'gas']]],
 ['Land Rover',/Defender/,[[2997,'diesel'],[4395,'gas']]],
 ['Land Rover',/Evoque|Discovery Sport/,[[1997,'gas']]],
 ['Peugeot',/^408$/,[[1199,'hybrid'],[1598,'gas']]],
 ['Jeep',/^Wrangler$/,[[1995,'gas']]],
 ['Jaguar',/F-Type/,[[1997,'gas'],[2995,'gas'],[5000,'gas']]],
 ['Alfa Romeo',/Giulia/,[[1995,'gas'],[2891,'gas']]],
 ['Lotus',/Emira/,[[1991,'gas'],[3456,'gas']]],
 ['Maserati',/Grecale/,[[1995,'gas'],[2992,'gas']]],
];
function carSpecs(brand,model){
  if(!brand||!model)return null;
  for(const r of CAR_SPEC_RULES){if(brand.includes(r[0])&&r[1].test(model))return r[2].map(x=>({cc:x[0],fuel:x[1]||'gas'}));}
  const single=carCcRule(brand,model);
  return single?[{cc:single.cc,fuel:single.fuel}]:null;
}
const FUEL_LABEL={gas:'汽油',diesel:'柴油',hybrid:'油電',electric:'純電動'};
/* 台灣文宣規格名（2026-12-28）：汽車用公升寫法 1490cc→1.5、1995cc→2.0、2487cc→2.5；
   渦輪車加 T——資料無渦輪欄位，依台灣販售文宣常見渦輪車款對照，未列/不確定不加 T。
   格式：[廠牌關鍵字, 車款 regex, 渦輪 cc 清單（省略=該車款汽油/油電規格皆渦輪）]；柴油不加 T（文宣寫 2.2 柴油）。 */
const TURBO_RULES=[
 ['MG',/HS|G50/],
 ['Honda',/CR-V|Accord|ZR-V/, [1498]],
 ['Nissan',/X-Trail|Qashqai/, [1332,1497]],['Nissan',/Juke|Tiida/, [1618]],
 ['Nissan',/GT-R|Fairlady|^Z$/],
 ['Mitsubishi',/Eclipse Cross/],
 ['Ford',/Kuga|Focus|Fiesta|EcoSport|Territory|Puma|Mondeo/, [998,1490,1496,1497,1498,1499,1596,1999]],
 ['Ford',/Mustang/, [2261]],
 ['Hyundai',/Tucson|Kona|Custin|Elantra|i30|Santa Fe|Staria|Palisade/, [1353,1497,1580,1591,1598,1975,2497]],
 ['Kia',/Sportage|Sorento|Stonic|Ceed/, [998,1498,1598]],
 ['Luxgen',/U6|S5|URX|M7/],
 ['Suzuki',/Vitara|SX4|S-Cross/, [1373]],
 ['Subaru',/Levorg|WRX/],
 ['Škoda',/./],['Volkswagen',/./],
 ['Audi',/./, [1197,1395,1498,1798,1984,2995,3996]],
 ['Volvo',/./, [1497,1969]],
 ['Lexus',/./, [2393]],
 ['BMW',/^(?!.*（E70）)/, [1499,1995,1997,1998,2998,4395]],
 ['Mercedes-Benz',/^(?!.*(W221|ML-Class))/],
 ['Mini',/./],
 ['Porsche',/Macan|Cayenne|Panamera/],['Porsche',/911/, [2981,3591]],['Porsche',/718/, [1988]],
 ['Land Rover',/./],
 ['Peugeot',/./, [1199,1598]],['Citroën',/./, [1199,1598]],['Opel',/./, [1199,1499]],
 ['Jeep',/./],
 ['Jaguar',/./, [1997]],
 ['Alfa Romeo',/./],
 ['Lotus',/./, [1991]],
 ['Maserati',/./],['McLaren',/./],
 ['Infiniti',/Q50|QX50|QX55/, [1991,1997,2997]],
 ['Toyota',/Crown/, [2393]],['Toyota',/GR Yaris|GR Supra|Supra/],
 ['Aston Martin',/Vantage|DBX|DB11|DB12/],
 ['Bentley',/Bentayga|Continental|Flying Spur/],
];
function isTurboSpec(brand,model,spec){
  if(!spec||spec.cc==null||spec.fuel==='diesel'||spec.fuel==='electric')return false;
  if(!brand||!model)return false;
  for(const r of TURBO_RULES){
    if(brand.includes(r[0])&&r[1].test(model))return !r[2]||r[2].includes(spec.cc);
  }
  return false;
}
/* 文宣規格名：1.5T / 2.0 / 2.5油電 / 2.2柴油 / 純電動（不含 cc，cc 另括號保留算稅費） */
function brochureSpecName(spec,brand,model){
  if(!spec||spec.fuel==='electric'||spec.cc==null)return '純電動';
  const liters=(Math.round(spec.cc/100)/10).toFixed(1);
  let name=liters+(isTurboSpec(brand,model,spec)?'T':'');
  if(spec.fuel==='hybrid')name+=' 油電';
  else if(spec.fuel==='diesel')name+=' 柴油';
  return name;
}
function specLabel(spec,brand,model,type){
  if(spec.fuel==='electric'||spec.cc==null)return '純電動';
  if(type==='car'||spec.cc>=600){
    return brochureSpecName(spec,brand,model)+'（'+spec.cc+'cc）'+(spec.fuel==='gas'?' 汽油':'');
  }
  let grade='';
  if(spec.cc>120&&spec.cc<125)grade='（125級距）';
  else if(spec.cc>=149&&spec.cc<=151&&spec.cc!==150)grade='（150級距）';
  return spec.cc+'cc'+grade+' '+(FUEL_LABEL[spec.fuel]||'汽油');
}
/* 車款規格清單：汽車查多規格對照（冷門退回單一規格）；機車同名多 cc（如 威力 125/150）併列 */
function modelSpecs(type,brand,modelObj){
  if(!modelObj)return [];
  if(modelObj.cc==='電動'||modelObj.type==='電動機車'||modelObj.type==='電動車')return [{cc:null,fuel:'electric'}];
  if(type==='car')return carSpecs(brand,modelObj.name)||[];
  const brands=((typeof window!=='undefined'&&window.VEHICLE_CATALOG)&&window.VEHICLE_CATALOG.moto)||[];
  const b=brands.find(x=>x.brand===brand);
  const baseOf=n=>String(n).replace(/\s+\d{2,4}\s*(電驅版|ABS|TCS)?\s*$/,'').trim();
  const base=baseOf(modelObj.name);
  if(b&&base&&base!==modelObj.name){
    const sibs=b.models.filter(m=>typeof m.cc==='number'&&baseOf(m.name)===base);
    const ccs=[...new Set(sibs.map(m=>m.cc))].sort((a,c)=>a-c);
    if(ccs.length>1)return ccs.map(cc=>({cc,fuel:'gas'}));
  }
  return typeof modelObj.cc==='number'?[{cc:modelObj.cc,fuel:'gas'}]:[];
}
function carCcRule(brand,model){
  if(!brand||!model)return null;
  for(const r of CAR_CC_RULES){if(brand.includes(r[0])&&r[1].test(model))return{cc:r[2],fuel:r[3]||'gas'};}
  return null;
}
/* 車款動力推斷：電動（清單標示）＞油電關鍵字＞對照表柴油/油電＞汽油 */
function modelFuelOf(type,brand,modelObj){
  if(!modelObj)return 'gas';
  if(modelObj.cc==='電動'||modelObj.type==='電動機車'||modelObj.type==='電動車')return 'electric';
  if(/hybrid|e:HEV|e-Power|PHEV|油電/i.test(modelObj.name||''))return 'hybrid';
  if(type==='car'){const r=carCcRule(brand,modelObj.name);if(r)return r.fuel;}
  return 'gas';
}
function catalogModel(v){
  const brands=((typeof window!=='undefined'&&window.VEHICLE_CATALOG)&&window.VEHICLE_CATALOG[v.type])||[];
  const b=brands.find(x=>x.brand===v.brand);
  return b?b.models.find(x=>x.name===v.model)||null:null;
}
function vehicleCc(v){
  if(v.cc!=null&&v.cc!=='')return Number(v.cc)||null;
  const m=catalogModel(v);
  if(m&&typeof m.cc==='number')return m.cc;
  if(v.type==='car'&&!(m&&(m.type==='電動車'))){const sp=carSpecs(v.brand,v.model);if(sp&&sp.length)return sp[0].cc;}
  return null;
}
function isElectricVehicle(v){
  if(v.fuel==='electric')return true;
  if(v.fuel)return false;
  const m=catalogModel(v);
  if(m&&(m.cc==='電動'||m.type==='電動機車'||m.type==='電動車'))return true;
  return /gogoro|電動|eMOVING|ionex|tesla|特斯拉/i.test((v.brand||'')+(v.model||''));
}
function isCommercial(v){return v.usage==='commercial';}
function bracketAmount(cc,table,diesel){
  if(cc==null)return null;
  cc=Math.floor(cc); /* 實際排氣量含小數（如124.9/150.1/250.2）：級距門檻為下一整數（151/251/126…），未達門檻不進級，如150.1未達151免牌照稅；用round會讓150.6/125.6誤跳級 */
  for(const row of table){if(cc<=row[0])return diesel&&row[2]!=null?row[2]:row[1];}
  const last=table[table.length-1];return diesel&&last[2]!=null?last[2]:last[1];
}
/* 使用牌照稅年稅額（財政部稅務入口網稅額表） */
const PLATE_TAX_MOTO=[[150,0],[250,800],[500,1620],[600,2160],[1200,4320],[1800,7120],[Infinity,11230]];
const PLATE_TAX_CAR_PRIVATE=[[500,1620],[600,2160],[1200,4320],[1800,7120],[2400,11230],[3000,15210],[4200,28220],[5400,46170],[6600,69690],[7800,117000],[Infinity,151200]];
const PLATE_TAX_CAR_COMMERCIAL=[[500,900],[600,1260],[1200,2160],[1800,3060],[2400,6480],[3000,9900],[4200,16380],[5400,24300],[6600,33660],[7800,44460],[Infinity,56700]];
function estimatePlateTax(v){
  if(isElectricVehicle(v))return 0;
  const cc=vehicleCc(v);
  if(v.type==='moto')return bracketAmount(cc,PLATE_TAX_MOTO,false);
  return bracketAmount(cc,isCommercial(v)?PLATE_TAX_CAR_COMMERCIAL:PLATE_TAX_CAR_PRIVATE,false);
}
/* 公路養管費（原燃料費）：機車/年、自用小客車/年、營業小客車/季；[cc上限,汽油,柴油] */
const FUEL_FEE_MOTO=[[50,300],[125,450],[250,600],[500,900],[600,1200],[1200,1800],[Infinity,2010]];
const FUEL_FEE_CAR_PRIVATE=[[500,2160,1296],[600,2880,1728],[1200,4320,2592],[1800,4800,2880],[2400,6180,3708],[3000,7200,4320],[3600,8640,5184],[4200,9810,5886],[4800,11220,6732],[5400,12180,7308],[6000,13080,7848],[6600,13950,8370],[7200,14910,8946],[Infinity,15720,9432]];
const FUEL_FEE_CAR_COMMERCIAL_Q=[[600,1440,864],[1200,2160,1296],[1800,2400,1440],[2400,3083,1850],[Infinity,3600,2160]];
function estimateFuelFee(v){
  if(isElectricVehicle(v))return 0;
  const cc=vehicleCc(v),diesel=v.fuel==='diesel';
  if(v.type==='moto')return bracketAmount(cc,FUEL_FEE_MOTO,false);
  return bracketAmount(cc,isCommercial(v)?FUEL_FEE_CAR_COMMERCIAL_Q:FUEL_FEE_CAR_PRIVATE,diesel);
}
/* 每期金額：營業車牌照稅分兩期（年稅額/2），公路養管費營業車為每季費額 */
function autoDocAmount(kind,v){
  if(kind==='plateTax'){const a=estimatePlateTax(v);return a==null?null:(isCommercial(v)&&v.type==='car'?Math.round(a/2):a);}
  if(kind==='fuelFee')return estimateFuelFee(v);
  return null;
}
const AUTO_DOC_LABEL={plateTax:'牌照稅',fuelFee:'公路養管費（原燃料費）',inspection:'驗車'};
function autoDocKinds(v){
  const kinds=[];
  if(!isElectricVehicle(v)){
    const plate=estimatePlateTax(v);
    if(plate==null||plate>0)kinds.push('plateTax');
    kinds.push('fuelFee');
  }
  kinds.push('inspection');
  return kinds;
}
function taxPeriodMonths(kind,v){
  if(kind==='plateTax')return isCommercial(v)&&v.type==='car'?[4,10]:[4];
  if(kind==='fuelFee')return isCommercial(v)&&v.type==='car'?[3,6,9,12]:[7];
  return [];
}
function monthPeriod(year,month){
  const last=new Date(year,month,0).getDate();
  const p=n=>String(n).padStart(2,'0');
  return {key:year+'-'+p(month),start:year+'-'+p(month)+'-01',end:year+'-'+p(month)+'-'+p(last)};
}
/* 下一個未繳期間：已標記已繳（paidKeys）跳過；逾期未繳不自動滾走，標記已繳後才進下一期 */
function nextTaxPeriod(kind,v,todayStr,paidKeys){
  const paid=new Set(paidKeys||[]);
  const y=Number(String(todayStr).slice(0,4));
  const periods=[];
  for(let yr=y-1;yr<=y+2;yr++)for(const m of taxPeriodMonths(kind,v))periods.push(monthPeriod(yr,m));
  periods.sort((a,b)=>a.start.localeCompare(b.start));
  return periods.find(p=>!paid.has(p.key))||periods[periods.length-1];
}
function periodStatus(period,todayStr){
  if(todayStr>period.end)return {status:'overdue',days:daysBetween(todayStr,period.end),label:'逾期 '+(-daysBetween(todayStr,period.end))+' 天'};
  if(todayStr>=period.start)return {status:'paying',days:daysBetween(todayStr,period.end),label:'繳費期間'};
  const d=daysBetween(todayStr,period.start);
  return {status:d<=30?'soon':'ok',days:d,label:d===0?'今天開始':'剩 '+d+' 天開始'};
}
/* 驗車：自用小客車/大型重機未滿5年免驗、5-未滿10年每年1次、10年以上每年2次；
   普通機車（250cc以下）出廠滿5年每年排氣定檢1次；營業車未滿5年每年1次、5年以上每年2次。
   只知出廠年份時以年中/年末為推估期限，實際依行照指定檢驗日期為準。 */
function inspectionPlan(v,todayStr){
  const year=parseInt(v.year,10);
  if(!year)return {needsYear:true};
  const cc=vehicleCc(v);
  const bigMoto=v.type==='moto'&&cc!=null&&cc>250;
  const age=Number(String(todayStr).slice(0,4))-year;
  let perYear=0,startYear=year+5,note='';
  if(v.type==='moto'&&!bigMoto){
    perYear=age>=5?1:0;note='普通機車出廠滿 5 年，每年排氣定期檢驗 1 次（行照發照月份前後 1 個月內）';
  }else if(isCommercial(v)){
    perYear=age>=5?2:1;startYear=year;note='營業車未滿 5 年每年 1 次、5 年以上每年 2 次';
  }else{
    perYear=age>=10?2:(age>=5?1:0);
    note=(bigMoto?'大型重型機車':'自用小客車')+'未滿 5 年免驗、5 年以上每年 1 次、10 年以上每年 2 次';
  }
  return {needsYear:false,year,age,perYear,startYear,note};
}
function nextInspectionPeriod(v,todayStr,paidKeys){
  const plan=inspectionPlan(v,todayStr);
  if(plan.needsYear)return plan;
  const paid=new Set(paidKeys||[]);
  const y=Number(String(todayStr).slice(0,4));
  const periods=[];
  for(let yr=Math.max(plan.startYear,y-1);yr<=y+3;yr++){
    const perYear=yr-plan.year>=10&&!isCommercial(v)&&!(v.type==='moto'&&(vehicleCc(v)||0)<=250)?2:
      (isCommercial(v)&&yr-plan.year>=5?2:(yr>=plan.startYear?1:0));
    if(perYear>=2){periods.push({key:yr+'-H1',start:yr+'-01-01',end:yr+'-06-30'});periods.push({key:yr+'-H2',start:yr+'-07-01',end:yr+'-12-31'});}
    else if(perYear===1)periods.push({key:String(yr),start:yr+'-01-01',end:yr+'-12-31'});
  }
  const period=periods.find(p=>!paid.has(p.key));
  return {...plan,period:period||null};
}

function docStatus(dateStr,todayStr){
  const d=daysBetween(todayStr,dateStr);
  if(d==null) return {days:null,status:'none'};
  return {days:d,status:d<0?'overdue':(d<=30?'soon':'ok')};
}

/* --- 油價下拉：中油牌價每週一 00:00（台灣時間）自動更新 ---
   Cloudflare Worker（Cron 週一 00:00 Asia/Taipei）抓中油官方開放資料，
   App 開啟時優先讀 Worker，失敗依序 fallback 同源 fuel-prices.json、
   localStorage 快取、內建查證牌價（2026-12-28 生效，中油官網新聞稿）。 */
const FUEL_WORKER_URL='https://tw-fuel-prices.ss91018tw.workers.dev/';
const FALLBACK_FUEL_PRICES={effectiveDate:'2026-12-28',products:[
  {key:'cpc-92',name:'92 無鉛汽油',price:31.2},
  {key:'cpc-95',name:'95 無鉛汽油',price:32.7},
  {key:'cpc-98',name:'98 無鉛汽油',price:34.7},
  {key:'cpc-e3',name:'酒精汽油',price:32.7},
  {key:'cpc-diesel',name:'超級柴油',price:29.9}]};
function validFuelPrices(d){
  return !!(d&&/^\d{4}-\d{2}-\d{2}$/.test(d.effectiveDate||'')&&Array.isArray(d.products)
    &&d.products.length&&d.products.every(x=>x.key&&x.name&&Number(x.price)>0&&Number(x.price)<100));
}
function defaultFuelProduct(v){
  if(v&&v.fuel==='diesel')return 'cpc-diesel';
  if(v&&isElectricVehicle(v))return 'custom';
  return 'cpc-95';
}
function fuelProductPrice(prices,key){
  const x=((prices&&prices.products)||[]).find(p=>p.key===key);
  return x?Number(x.price):null;
}
/* 油耗：相鄰兩筆，油耗=(里程差)/(後一筆公升)，每公里油錢=(後一筆金額)/(里程差) */
function fuelStats(list){
  const sorted=[...list].sort((a,b)=> (a.odometer-b.odometer)||String(a.date).localeCompare(String(b.date)));
  let dist=0,liters=0,amount=0;
  const rows=sorted.map((f,i)=>{
    const unitPrice=f.liters>0?f.amount/f.liters:null;
    let kmPerL=null,costPerKm=null,segmentKm=null;
    if(i>0){
      segmentKm=Number(f.odometer)-Number(sorted[i-1].odometer);
      if(segmentKm>0&&f.liters>0){ kmPerL=segmentKm/f.liters; costPerKm=f.amount/segmentKm; dist+=segmentKm; liters+=Number(f.liters); amount+=Number(f.amount); }
      else segmentKm=null;
    }
    return {...f,unitPrice,kmPerL,costPerKm,segmentKm};
  });
  return {rows,avgKmPerL:liters>0?dist/liters:null,avgCostPerKm:dist>0?amount/dist:null,totalKm:dist};
}
function statsBuckets(records,fuel,mode,year,vehicleId){
  const ok=v=>vehicleId==='all'||v.vehicleId===vehicleId;
  const inYear=d=>String(d||'').startsWith(String(year)+'-');
  if(mode==='month'){
    const buckets=Array.from({length:12},(_,i)=>({label:(i+1)+'月',maint:0,fuel:0}));
    records.filter(r=>ok(r)&&inYear(r.date)).forEach(r=>{buckets[Number(r.date.slice(5,7))-1].maint+=Number(r.cost)||0;});
    fuel.filter(f=>ok(f)&&inYear(f.date)).forEach(f=>{buckets[Number(f.date.slice(5,7))-1].fuel+=Number(f.amount)||0;});
    return buckets;
  }
  const years=new Set();
  [...records,...fuel].filter(ok).forEach(x=>{const y=String(x.date||'').slice(0,4); if(/^\d{4}$/.test(y)) years.add(y);});
  if(!years.size) years.add(String(year));
  return [...years].sort().map(y=>{
    let maint=0,fu=0;
    records.filter(r=>ok(r)&&String(r.date).startsWith(y+'-')).forEach(r=>maint+=Number(r.cost)||0);
    fuel.filter(f=>ok(f)&&String(f.date).startsWith(y+'-')).forEach(f=>fu+=Number(f.amount)||0);
    return {label:y,maint,fuel:fu};
  });
}
if(typeof module!=='undefined'&&module.exports){module.exports={ITEMS,defaultIntervals,computeDue,docStatus,fuelStats,statsBuckets,addMonths,daysBetween,estimatePlateTax,estimateFuelFee,autoDocAmount,autoDocKinds,taxPeriodMonths,nextTaxPeriod,periodStatus,inspectionPlan,nextInspectionPeriod,vehicleCc,carSpecs,modelSpecs,specLabel,brochureSpecName,isTurboSpec,isElectricVehicle,FALLBACK_FUEL_PRICES,validFuelPrices,defaultFuelProduct,fuelProductPrice};}

/* ---------- 以下為瀏覽器 UI ---------- */
if(typeof document!=='undefined'){
const KEY='vehicleApp.v1';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>'NT$ '+Math.round(Number(n)||0).toLocaleString('zh-TW');
const num=n=>Number(n||0).toLocaleString('zh-TW');
const today=()=>fmtDate(new Date());
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
let state=load();
/* 油價：先用 localStorage 快取（或內建牌價）渲染，開啟時抓 fuel-prices.json 更新並帶入下拉 */
const FUEL_PRICE_KEY='vehicleApp.fuelPrices.v1';
let fuelPrices=(()=>{try{const d=JSON.parse(localStorage.getItem(FUEL_PRICE_KEY));if(validFuelPrices(d))return d;}catch(e){}return FALLBACK_FUEL_PRICES;})();
function fuelOptionsHTML(selected){
  return fuelPrices.products.map(p=>'<option value="'+esc(p.key)+'"'+(p.key===selected?' selected':'')+'>'
    +esc(p.name)+' NT$'+Number(p.price).toFixed(1)+'</option>').join('')
    +'<option value="custom"'+(selected==='custom'?' selected':'')+'>自訂單價</option>';
}
function fuelPriceHint(){
  return '中油牌價 '+fuelPrices.effectiveDate+' 生效，Cloudflare 每週一 00:00 自動更新；實際以加油站公告為準，可選自訂單價。';
}
async function refreshFuelPrices(){
  let d=null;
  for(const url of [FUEL_WORKER_URL,'fuel-prices.json']){
    try{
      const r=await fetch(url,{cache:'no-store'});
      if(!r.ok)continue;
      const j=await r.json();
      if(validFuelPrices(j)){d=j;break;}
    }catch(e){/* 試下一個來源 */}
  }
  try{
    if(!d)return;
    const changed=JSON.stringify(d.products)!==JSON.stringify(fuelPrices.products)||d.effectiveDate!==fuelPrices.effectiveDate;
    fuelPrices=d;
    try{localStorage.setItem(FUEL_PRICE_KEY,JSON.stringify(d));}catch(e){}
    if(changed&&document.querySelector('#modalWrap')&&document.querySelector('#modalWrap').hidden)render();
  }catch(e){/* 離線或讀不到：用快取/內建牌價 */}
}

let statMode='month';
let currentView='overview'; /* 只渲染目前分頁（2026-12-28 效能）：切換分頁時 render() 補渲染該分頁 */
function load(){
  try{const s=JSON.parse(localStorage.getItem(KEY)); if(s&&Array.isArray(s.vehicles)) return {records:[],fuel:[],docs:[],selectedVehicleId:null,...s};}catch(e){}
  return {vehicles:[],records:[],fuel:[],docs:[],selectedVehicleId:null};
}
function save(){
  try{localStorage.setItem(KEY,JSON.stringify(state));}
  catch(e){toast('儲存空間不足，請刪除照片或匯出後清理');}
}
function vehicle(){return state.vehicles.find(v=>v.id===state.selectedVehicleId)||state.vehicles[0]||null;}
/* 里程基準：沒填（null/空白）或舊資料預設 0 且尚無任何紀錄時，視為未設定，不啟動保養計算 */
function hasOdo(v){
  if(!v||v.odometer==null||v.odometer==='')return false;
  if(Number(v.odometer)===0&&!state.records.some(r=>r.vehicleId===v.id)&&!state.fuel.some(f=>f.vehicleId===v.id))return false;
  return true;
}
function vName(v){return v?(v.nickname||[v.brand,v.model].filter(Boolean).join(' ')||(v.type==='car'?'汽車':'機車')):'—';}

/* --- 稅費/驗車自動提醒：新增車輛自動建立，舊車首次開啟自動補；手動同類提醒存在則不重複 --- */
const MANUAL_DOC_KIND={'牌照稅':'plateTax','公路養管費（原燃料費）':'fuelFee','燃料稅（機車燃料費）':'fuelFee','燃料稅':'fuelFee','燃料費':'fuelFee','驗車':'inspection'};
function baselinePaidKeys(kind,v){
  /* 建立當下把已結束的過去期間視為已處理，只提醒本期與未來 */
  const t=today(),y=Number(t.slice(0,4)),keys=[];
  if(kind==='inspection'){
    const plan=inspectionPlan(v,t);
    if(plan.needsYear)return keys;
    for(let yr=plan.startYear;yr<y;yr++){keys.push(String(yr),yr+'-H1',yr+'-H2');}
    return keys;
  }
  for(let yr=y-1;yr<=y;yr++)for(const m of taxPeriodMonths(kind,v)){
    const p=monthPeriod(yr,m);if(p.end<t)keys.push(p.key);
  }
  return keys;
}
function ensureAutoDocs(v){
  if(!v)return false;
  let changed=false;
  const kinds=autoDocKinds(v);
  /* 移除已不適用（例如改電動）的自動提醒 */
  const before=state.docs.length;
  state.docs=state.docs.filter(d=>!(d.vehicleId===v.id&&d.auto&&!kinds.includes(d.kind)));
  if(state.docs.length!==before)changed=true;
  kinds.forEach(kind=>{
    const existing=state.docs.find(d=>d.vehicleId===v.id&&d.auto&&d.kind===kind);
    if(existing){
      if(!existing.amountCustom){const amt=autoDocAmount(kind,v);if(existing.amount!==amt){existing.amount=amt;changed=true;}}
      return;
    }
    if(v.autoDocsOptOut&&v.autoDocsOptOut[kind])return;
    if(state.docs.some(d=>d.vehicleId===v.id&&!d.auto&&MANUAL_DOC_KIND[d.type]===kind))return;
    state.docs.push({id:uid(),vehicleId:v.id,auto:true,kind,type:AUTO_DOC_LABEL[kind],
      amount:autoDocAmount(kind,v),amountCustom:false,paidKeys:baselinePaidKeys(kind,v),note:''});
    changed=true;
  });
  return changed;
}
function ensureAllAutoDocs(){
  let changed=false;
  state.vehicles.forEach(v=>{if(ensureAutoDocs(v))changed=true;});
  if(changed)save();
}

let toastTimer;function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),2600);}

/* --- Modal --- */
let modalSave=null;
function openModal(title,html,onSave,saveLabel){
  $('#modalTitle').textContent=title;$('#modalBody').innerHTML=html;$('#modalWrap').hidden=false;modalSave=onSave;
  const b=$('#modalBody');
  if(onSave){const d=document.createElement('div');d.className='actions';
    d.innerHTML='<button type="button" data-close>取消</button><button type="button" class="primary" id="modalSaveBtn">'+esc(saveLabel||'儲存')+'</button>';
    b.appendChild(d);d.querySelector('#modalSaveBtn').onclick=()=>{if(modalSave&&modalSave()!==false)closeModal();};}
  b.querySelectorAll('[data-close]').forEach(x=>x.onclick=closeModal);
  const first=b.querySelector('input,select,textarea'); if(first) setTimeout(()=>first.focus(),60);
}
function closeModal(){$('#modalWrap').hidden=true;modalSave=null;}
$$('#modalWrap [data-close]').forEach(x=>x.onclick=closeModal);
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();});
const val=id=>{const e=document.getElementById(id);return e?e.value.trim():'';};
const numVal=id=>{const v=val(id);return v===''?null:Number(v);};

/* --- 車輛 --- */
function catalogBrands(type){return (window.VEHICLE_CATALOG&&window.VEHICLE_CATALOG[type])||[];}
/* 車輛清單＋原廠行程延遲載入（2026-12-28 效能）：首屏不載 vehicles.js＋schedules.js
   （共約 115KB），開車輛表單/套用原廠行程時才載；已有車輛時開啟後背景載入，
   載完才補自動提醒（ensureAllAutoDocs 需要清單判斷 cc/電動，不能在未載入時先跑）。
   兩檔仍在 SW 預快取清單，離線開表單由快取供應。 */
let catalogPromise=null;
function loadCatalogData(){
  if(window.VEHICLE_CATALOG&&window.VEHICLE_SCHEDULES)return Promise.resolve();
  if(catalogPromise)return catalogPromise;
  const load=src=>new Promise((resolve,reject)=>{
    const s=document.createElement('script');s.src=src;s.onload=resolve;
    s.onerror=()=>{s.remove();reject(new Error(src));};document.head.appendChild(s);});
  catalogPromise=Promise.all([load('vehicles.js'),load('schedules.js')])
    .catch(e=>{catalogPromise=null;throw e;});
  return catalogPromise;
}
let vehicleFormOpening=false;
async function vehicleForm(existing){
  if(vehicleFormOpening)return;vehicleFormOpening=true;
  try{await loadCatalogData();}
  catch(e){vehicleFormOpening=false;toast('車輛清單載入失敗，請連上網路後再試');return;}
  vehicleFormOpening=false;
  const v=existing||{type:'moto',brand:'',model:'',nickname:'',plate:'',year:'',odometer:'',photo:''};
  const initFuel=v.fuel||(isElectricVehicle(v)?'electric':(powertrainOf(v)==='hybrid'?'hybrid':'gas'));
  let photo=v.photo||'';
  openModal(existing?'編輯車輛':'新增車輛',`
    <label>類型<select id="f_type"><option value="moto" ${v.type==='moto'?'selected':''}>🛵 機車</option><option value="car" ${v.type==='car'?'selected':''}>🚗 汽車</option></select></label>
    <div class="formGrid">
      <label>廠牌<select id="f_brandSel"></select></label>
      <label>車款<select id="f_modelSel"></select></label>
      <label>暱稱（選填）<input id="f_nick" value="${esc(v.nickname)}" placeholder="例：小藍"></label>
      <label>車牌（選填）<input id="f_plate" value="${esc(v.plate)}" placeholder="選填"></label>
      <label>出廠年份<input id="f_year" type="number" inputmode="numeric" value="${esc(v.year)}" placeholder="例：2022（算驗車用）"></label>
      <label>用途<select id="f_usage"><option value="private" ${v.usage!=='commercial'?'selected':''}>自用</option><option value="commercial" ${v.usage==='commercial'?'selected':''}>營業用</option></select></label>
      <label>動力<select id="f_fuel">
        <option value="gas" ${initFuel==='gas'?'selected':''}>汽油</option>
        <option value="diesel" ${initFuel==='diesel'?'selected':''}>柴油</option>
        <option value="hybrid" ${initFuel==='hybrid'?'selected':''}>油電混合</option>
        <option value="electric" ${initFuel==='electric'?'selected':''}>純電動</option></select></label>
      <label>排氣量規格（算稅費金額）<select id="f_ccSel"></select><small class="hint" id="f_ccHint"></small></label>
      <label id="ccCustomWrap">排氣量 cc（自動帶入，可改）<input id="f_cc" type="number" inputmode="numeric" min="0" value="${esc(v.cc??vehicleCc(v)??'')}" placeholder="例：125 / 1798（看行照）"></label>
      <label>目前公里數 km（選填）<input id="f_odo" type="number" inputmode="decimal" min="0" value="${esc(hasOdo(v)?v.odometer:'')}" placeholder="填了才開始計算保養，例：12500"></label>
      <label id="brandCustomWrap" hidden>自訂廠牌<input id="f_brand" value="${esc(v.brand)}" placeholder="自己輸入廠牌"></label>
      <label id="modelCustomWrap" hidden>自訂車款<input id="f_model" value="${esc(v.model)}" placeholder="自己輸入車款"></label>
    </div>
    <label>照片（選填，本機會壓縮）<input id="f_photo" type="file" accept="image/*"></label>
    <div id="photoPrev">${photo?'<img class="photoPreview" decoding="async" src="'+photo+'" alt="車輛照片">':''}</div>
    ${photo?'<button type="button" class="danger" id="photoDel">移除照片</button>':''}
    ${existing?'<div class="actions"><button type="button" class="danger" id="vDel">刪除這台車（含其紀錄）</button></div>':''}
  `,()=>{
    const brandSel=val('f_brandSel'),modelSel=val('f_modelSel');
    const data={type:val('f_type'),
      brand:brandSel==='__custom'?val('f_brand'):brandSel,
      model:(brandSel==='__custom'||modelSel==='__custom')?val('f_model'):modelSel,
      nickname:val('f_nick'),plate:val('f_plate'),
      year:val('f_year'),usage:val('f_usage'),fuel:val('f_fuel'),cc:numVal('f_cc'),odometer:numVal('f_odo'),photo};
    if(!data.brand&&!data.model&&!data.nickname){toast('請至少填品牌、型號或暱稱');return false;}
    if(existing){Object.assign(existing,data);if(!existing.intervals)applyFactorySchedule(existing);ensureAutoDocs(existing);}
    else{const nv={id:uid(),...data};applyFactorySchedule(nv);state.vehicles.push(nv);state.selectedVehicleId=nv.id;ensureAutoDocs(nv);}
    save();render();toast('已儲存車輛');
  });
  /* 廠牌→車款連動下拉（台灣在售＋近20年歷年車款，見 vehicles.js） */
  const brandSelEl=$('#f_brandSel'),modelSelEl=$('#f_modelSel');
  function fillModels(keepModel){
    const brands=catalogBrands(val('f_type'));
    const b=brands.find(x=>x.brand===brandSelEl.value);
    const custom=brandSelEl.value==='__custom';
    $('#brandCustomWrap').hidden=!custom;
    modelSelEl.disabled=custom;
    if(custom||!b){modelSelEl.innerHTML='<option value="__custom">自訂輸入</option>';$('#modelCustomWrap').hidden=false;return;}
    const opt=m=>{
      const type=val('f_type');
      const specs=modelSpecs(type,brandSelEl.value,m);
      let specShow=null;
      if(type==='car'&&specs.length){
        specShow=[...new Set(specs.map(sp=>brochureSpecName(sp,brandSelEl.value,m.name)))].join(' / ');
      }else{
        const ccs=[...new Set(specs.map(x=>x.cc).filter(x=>x!=null))];
        specShow=ccs.length?ccs.join('/')+'cc':null;
      }
      const label=m.name+(specShow?' '+specShow:(m.cc==='電動'||m.type==='電動車'||m.type==='電動機車')?'（電動）':'')+(m.years?' '+m.years:'');
      return '<option value="'+esc(m.name)+'"'+(m.name===keepModel?' selected':'')+'>'+esc(label)+'</option>';};
    const section=(title,list)=>{
      if(!list.length)return'';
      const groups={};
      list.forEach(m=>{const g=m.type||'其他';(groups[g]=groups[g]||[]).push(m);});
      return Object.keys(groups).map(g=>'<optgroup label="'+esc(title+'・'+g)+'">'+groups[g].map(opt).join('')+'</optgroup>').join('');};
    const current=b.models.filter(m=>!m.years),historic=b.models.filter(m=>m.years);
    modelSelEl.innerHTML='<option value="">請選擇車款</option>'
      +section('目前在售',current)+section('歷年車款',historic)
      +'<option value="__custom">✏️ 自訂輸入（清單沒有）</option>';
    $('#modelCustomWrap').hidden=modelSelEl.value!=='__custom';
  }
  function fillBrands(keepBrand,keepModel){
    const brands=catalogBrands(val('f_type'));
    brandSelEl.innerHTML='<option value="">請選擇廠牌</option>'
      +brands.map(b=>'<option value="'+esc(b.brand)+'"'+(b.brand===keepBrand?' selected':'')+'>'+esc(b.brand)+'（'+b.models.length+' 款）</option>').join('')
      +'<option value="__custom"'+(keepBrand==='__custom'?' selected':'')+'>✏️ 自訂輸入（清單沒有）</option>';
    fillModels(keepModel);
  }
  /* 編輯舊車：能對上清單就選清單，對不上走自訂並保留原值 */
  (function initCatalog(){
    const brands=catalogBrands(v.type);
    const b=brands.find(x=>x.brand===v.brand)||brands.find(x=>v.brand&&x.brand.toLowerCase().includes(String(v.brand).toLowerCase()));
    if(existing&&(v.brand||v.model)&&!b){fillBrands('__custom','');}
    else if(b){fillBrands(b.brand,b.models.some(m=>m.name===v.model)?v.model:(v.model?'__custom':''));
      if(v.model&&!b.models.some(m=>m.name===v.model)){modelSelEl.value='__custom';$('#modelCustomWrap').hidden=false;}}
    else fillBrands('','');
  })();
  /* 類型/廠牌/車款切換連動：cc 與動力跟著更新，不留舊車殘值。
     只有使用者主動切換時才覆寫；開啟編輯表單不動已存的 cc/動力。 */
  const ccEl=$('#f_cc'),fuelEl=$('#f_fuel'),ccHintEl=$('#f_ccHint'),ccSelEl=$('#f_ccSel'),ccCustomWrap=$('#ccCustomWrap');
  function setCcHint(t){if(ccHintEl)ccHintEl.textContent=t;}
  /* 規格下拉：選車款後列出該車款所有排氣量規格（cc＋動力），選了同時帶入 cc 與動力；
     「自訂排氣量」才顯示手填欄。keepCc/keepFuel 用於編輯既有車輛對應已存規格。 */
  function fillSpecs(specs,keepCc,keepFuel){
    ccSelEl.innerHTML=specs.map((sp,i)=>'<option value="'+i+'">'+esc(specLabel(sp,brandSelEl.value,modelSelEl.value,val('f_type')))+'</option>').join('')
      +'<option value="__custom">✏️ 自訂排氣量（清單沒有）</option>';
    let idx=-1;
    if(keepCc!=null&&keepCc!=='')idx=specs.findIndex(sp=>sp.cc===Number(keepCc)&&(!keepFuel||sp.fuel===keepFuel));
    if(idx<0&&keepFuel==='electric')idx=specs.findIndex(sp=>sp.fuel==='electric');
    if(idx>=0){ccSelEl.value=String(idx);applySpec(specs[idx],specs.length);}
    else if(keepCc!=null&&keepCc!==''){ccSelEl.value='__custom';ccEl.value=keepCc;ccCustomWrap.hidden=false;
      setCcHint('目前是自訂排氣量 '+keepCc+'cc（與清單規格不同，保留不覆蓋）');}
    else if(specs.length){ccSelEl.value='0';applySpec(specs[0],specs.length);}
    else{ccSelEl.value='__custom';ccCustomWrap.hidden=false;}
    ccSelEl.onchange=()=>{
      if(ccSelEl.value==='__custom'){ccCustomWrap.hidden=false;setCcHint('請手動填排氣量（看行照），動力也請自行確認');return;}
      applySpec(specs[Number(ccSelEl.value)],specs.length);
    };
  }
  function applySpec(sp,total){
    if(!sp)return;
    fuelEl.value=sp.fuel;
    ccEl.value=sp.cc==null?'':sp.cc;
    ccCustomWrap.hidden=false; /* 下面排氣量欄永遠顯示，自動帶入選定規格的正確 cc 數字 */
    if(sp.fuel==='electric')setCcHint('電動車免排氣量，稅費自動免徵');
    else setCcHint((total>1?'此車款有 '+total+' 種規格，請選你的規格（看行照）；':'已自動帶入常見規格 ')
      +brochureSpecName(sp,brandSelEl.value,modelSelEl.value)+'，下面排氣量已自動帶入 '+sp.cc+'cc，稅費依此計算');
  }
  function currentModelObj(){
    const type=val('f_type');
    const b=catalogBrands(type).find(x=>x.brand===brandSelEl.value);
    return b?b.models.find(x=>x.name===modelSelEl.value)||null:null;
  }
  function syncFromModel(){
    $('#modelCustomWrap').hidden=modelSelEl.value!=='__custom';
    if(brandSelEl.value==='__custom'||modelSelEl.value==='__custom'){
      ccEl.value='';fillSpecs([],null,null);
      setCcHint('自訂車款：請手動填排氣量（看行照），動力也請自行確認');return;
    }
    const m=currentModelObj();
    if(!m){ccEl.value='';fuelEl.value='gas';fillSpecs([],null,null);ccEl.value='';
      setCcHint('選好車款後自動帶入排氣量規格');return;}
    const specs=modelSpecs(val('f_type'),brandSelEl.value,m);
    if(!specs.length){ccEl.value='';fuelEl.value=modelFuelOf(val('f_type'),brandSelEl.value,m);fillSpecs([],null,null);ccEl.value='';
      setCcHint('查不到此車款排氣量，請手動填（看行照）');return;}
    fillSpecs(specs,null,null);
  }
  /* 開啟表單：依目前廠牌/車款建規格清單，編輯既有車輛對應已存 cc/動力，不覆蓋自訂值 */
  (function initSpecs(){
    const m=(brandSelEl.value&&brandSelEl.value!=='__custom'&&modelSelEl.value&&modelSelEl.value!=='__custom')?currentModelObj():null;
    const specs=m?modelSpecs(val('f_type'),brandSelEl.value,m):[];
    const keepCc=existing?(v.cc??null):null;
    fillSpecs(specs,keepCc,existing?initFuel:null);
    if(!existing&&!specs.length){ccEl.value='';setCcHint('選好廠牌車款後自動帶入排氣量規格');}
    if(existing&&!specs.length&&keepCc==null){ccEl.value='';setCcHint('請手動填排氣量（看行照）');}
  })();
  /* 手動改下面排氣量數字＝與規格清單脫鉤，切到自訂保留手填數字 */
  ccEl.addEventListener('input',()=>{
    if(ccSelEl.value!=='__custom'){ccSelEl.value='__custom';
      setCcHint('已手動改排氣量 '+(ccEl.value||'')+'cc（看行照確認），稅費依此計算');}
  });
  /* 手動改動力＝與規格清單脫鉤，切到自訂排氣量保留 cc */
  fuelEl.onchange=()=>{
    if(ccSelEl.value!=='__custom'){ccSelEl.value='__custom';ccCustomWrap.hidden=false;
      setCcHint('已手動改動力，排氣量改為自訂（看行照確認）');}
  };
  $('#f_type').onchange=()=>{
    fillBrands('','');
    $('#f_brand').value='';$('#f_model').value='';
    ccEl.value='';fuelEl.value='gas';fillSpecs([],null,null);ccEl.value='';
    setCcHint('選好廠牌車款後自動帶入排氣量規格');
  };
  brandSelEl.onchange=()=>{fillModels('');syncFromModel();};
  modelSelEl.onchange=syncFromModel;
  $('#f_photo').onchange=e=>{
    const file=e.target.files[0]; if(!file)return;
    const img=new Image(),url=URL.createObjectURL(file);
    img.onload=()=>{
      const scale=Math.min(1,800/Math.max(img.width,img.height));
      const c=document.createElement('canvas');c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);
      c.getContext('2d').drawImage(img,0,0,c.width,c.height);
      photo=c.toDataURL('image/jpeg',0.7);URL.revokeObjectURL(url);
      $('#photoPrev').innerHTML='<img class="photoPreview" decoding="async" src="'+photo+'" alt="車輛照片預覽">';
    };
    img.onerror=()=>toast('照片讀取失敗');img.src=url;
  };
  const pd=$('#photoDel'); if(pd)pd.onclick=()=>{photo='';$('#photoPrev').innerHTML='';pd.remove();};
  const vd=$('#vDel'); if(vd)vd.onclick=()=>{
    if(!confirm('確定刪除這台車和它的全部保養、加油、證件紀錄？'))return;
    const id=existing.id;
    state.vehicles=state.vehicles.filter(x=>x.id!==id);
    state.records=state.records.filter(x=>x.vehicleId!==id);
    state.fuel=state.fuel.filter(x=>x.vehicleId!==id);
    state.docs=state.docs.filter(x=>x.vehicleId!==id);
    if(state.selectedVehicleId===id)state.selectedVehicleId=state.vehicles[0]?.id||null;
    save();closeModal();render();toast('已刪除');
  };
}

/* --- 保養紀錄 --- */
function recordForm(existing){
  const v=vehicle(); if(!v)return;
  const r=existing||{item:'機油',customItem:'',date:today(),odometer:hasOdo(v)?v.odometer:'',cost:'',shop:'',note:''};
  openModal(existing?'編輯保養紀錄':'新增保養紀錄',`
    <label>項目<select id="f_item">${ITEMS.map(i=>'<option '+(r.item===i?'selected':'')+'>'+i+'</option>').join('')}</select></label>
    <label id="customWrap" ${r.item==='自訂項目'?'':'hidden'}>自訂項目名稱<input id="f_custom" value="${esc(r.customItem)}" placeholder="例：前叉油"></label>
    <div class="formGrid">
      <label>日期<input id="f_date" type="date" value="${esc(r.date)}"></label>
      <label>里程 km<input id="f_odo" type="number" inputmode="decimal" min="0" value="${esc(r.odometer)}"></label>
      <label>花費 NT$<input id="f_cost" type="number" inputmode="decimal" min="0" value="${esc(r.cost)}" placeholder="0"></label>
      <label>店家（選填）<input id="f_shop" value="${esc(r.shop)}"></label>
    </div>
    <label>備註（選填）<textarea id="f_note" rows="2">${esc(r.note)}</textarea></label>
  `,()=>{
    const data={vehicleId:v.id,item:val('f_item'),customItem:val('f_custom'),date:val('f_date')||today(),
      odometer:numVal('f_odo'),cost:numVal('f_cost')??0,shop:val('f_shop'),note:val('f_note')};
    if(data.item==='自訂項目'&&!data.customItem){toast('請填自訂項目名稱');return false;}
    if(existing)Object.assign(existing,data);else state.records.push({id:uid(),...data});
    if(data.odometer!=null&&(!hasOdo(v)||data.odometer>v.odometer))v.odometer=data.odometer;
    save();render();toast('已儲存紀錄');
  });
  $('#f_item').onchange=e=>{$('#customWrap').hidden=e.target.value!=='自訂項目';};
}
function itemName(r){return r.item==='自訂項目'?(r.customItem||'自訂項目'):r.item;}

/* --- 加油 --- */
function fuelForm(existing){
  const v=vehicle(); if(!v)return;
  const f=existing||{date:today(),odometer:hasOdo(v)?v.odometer:'',liters:'',amount:''};
  const initProduct=f.fuelProduct||(existing?'custom':defaultFuelProduct(v));
  const initPrice=f.unitPrice??((f.liters>0&&f.amount!=null)?(f.amount/f.liters).toFixed(2):'');
  openModal(existing?'編輯加油紀錄':'新增加油紀錄',`
    <div class="formGrid">
      <label>日期<input id="f_date" type="date" value="${esc(f.date)}"></label>
      <label>里程 km<input id="f_odo" type="number" inputmode="decimal" min="0" value="${esc(f.odometer)}"></label>
      <label>油品（每公升）<select id="f_product">${fuelOptionsHTML(initProduct)}</select></label>
      <label id="f_priceWrap" ${initProduct==='custom'?'':'hidden'}>自訂單價 NT$/L<input id="f_price" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(initPrice)}" placeholder="例：30.8"></label>
      <label>公升 L<input id="f_liters" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(f.liters)}" placeholder="例：5.20"></label>
      <label>金額 NT$<input id="f_amount" type="number" inputmode="decimal" min="0" value="${esc(f.amount)}" placeholder="例：160"></label>
    </div><p class="hint" id="unitHint"></p><p class="hint">${esc(fuelPriceHint())}</p>
  `,()=>{
    const product=val('f_product');
    const unitPrice=product==='custom'?numVal('f_price'):fuelProductPrice(fuelPrices,product);
    const prod=fuelPrices.products.find(x=>x.key===product);
    const data={vehicleId:v.id,date:val('f_date')||today(),odometer:numVal('f_odo'),liters:numVal('f_liters'),amount:numVal('f_amount'),
      fuelProduct:product,fuelProductName:prod?prod.name:'自訂單價',unitPrice};
    if(data.odometer==null||!data.liters||data.amount==null){toast('里程、公升、金額都要填');return false;}
    if(existing)Object.assign(existing,data);else state.fuel.push({id:uid(),...data});
    if(!hasOdo(v)||data.odometer>v.odometer)v.odometer=data.odometer;
    save();render();toast('已儲存加油紀錄');
  });
  const priceOf=()=>{const k=val('f_product');return k==='custom'?numVal('f_price'):fuelProductPrice(fuelPrices,k);};
  const upd=changed=>{
    $('#f_priceWrap').hidden=val('f_product')!=='custom';
    const l=numVal('f_liters'),a=numVal('f_amount'),pr=priceOf();
    if(changed==='product'||changed==='price'){
      if(l>0&&pr>0)$('#f_amount').value=Math.round(l*pr);
      else if(a!=null&&pr>0)$('#f_liters').value=(a/pr).toFixed(2);
    }else if(changed==='liters'&&l>0&&pr>0)$('#f_amount').value=Math.round(l*pr);
    else if(changed==='amount'&&a!=null&&pr>0)$('#f_liters').value=(a/pr).toFixed(2);
    const l2=numVal('f_liters'),a2=numVal('f_amount');
    $('#unitHint').textContent=(l2>0&&a2!=null)?'單價約 NT$ '+(a2/l2).toFixed(2)+' / L':'';
  };
  $('#f_product').onchange=()=>upd('product');
  $('#f_price').oninput=()=>upd('price');
  $('#f_liters').oninput=()=>upd('liters');$('#f_amount').oninput=()=>upd('amount');upd();
}
/* --- 證件 --- */
function docForm(existing){
  const v=vehicle(); if(!v)return;
  if(existing&&existing.auto){
    const amt=existing.amount;
    openModal('編輯'+existing.type+'提醒（自動）',`
      <p class="hint">${existing.kind==='inspection'
        ?'依出廠年份自動推算驗車週期，實際依行照指定檢驗日期為準。'
        :'依台灣固定繳費期間自動提醒，每期標記已繳後自動進下一期。'}</p>
      ${existing.kind!=='inspection'?'<label>每期金額 NT$（選填）<input id="f_amount" type="number" inputmode="decimal" min="0" value="'+esc(amt??'')+'" placeholder="依排氣量級距預估，可改"></label>':''}
      <label>備註（選填）<input id="f_note" value="${esc(existing.note)}"></label>
    `,()=>{
      if(existing.kind!=='inspection'){
        const a=numVal('f_amount');
        existing.amount=a;existing.amountCustom=a!==autoDocAmount(existing.kind,v);
      }
      existing.note=val('f_note');
      save();render();toast('已儲存提醒');
    });
    return;
  }
  const d=existing||{type:'保險（強制險）',custom:'',date:'',note:''};
  openModal(existing?'編輯證件提醒':'新增保險／證件提醒',`
    <p class="hint">牌照稅、公路養管費、驗車已自動提醒；保險依投保到期日手動新增。</p>
    <label>項目<select id="f_type">${DOC_TYPES.map(i=>'<option '+(d.type===i?'selected':'')+'>'+i+'</option>').join('')}</select></label>
    <label id="customWrap" ${d.type==='自訂項目'?'':'hidden'}>自訂項目名稱<input id="f_custom" value="${esc(d.custom)}" placeholder="例：停車證"></label>
    <label>到期日<input id="f_date" type="date" value="${esc(d.date)}"></label>
    <label>備註（選填）<input id="f_note" value="${esc(d.note)}" placeholder="例：保險公司、保單號末碼"></label>
  `,()=>{
    const data={vehicleId:v.id,type:val('f_type'),custom:val('f_custom'),date:val('f_date'),note:val('f_note')};
    if(!data.date){toast('請填到期日');return false;}
    if(data.type==='自訂項目'&&!data.custom){toast('請填自訂項目名稱');return false;}
    if(existing)Object.assign(existing,data);else state.docs.push({id:uid(),...data});
    save();render();toast('已儲存提醒');
  });
  $('#f_type').onchange=e=>{$('#customWrap').hidden=e.target.value!=='自訂項目';};
}

/* --- 間隔設定 --- */
function intervalsForm(){
  const v=vehicle(); if(!v)return;
  if(!v.intervals)v.intervals=defaultIntervals(v.type);
  const rows=ITEMS.filter(i=>i!=='自訂項目').map(item=>{
    const iv=v.intervals[item]||{km:null,months:null};
    return `<div class="intervalRow"><b>${item}</b>
      <label>每 km<input type="number" min="0" inputmode="numeric" id="iv_km_${item}" value="${iv.km??''}" placeholder="不提醒"></label>
      <label>每個月<input type="number" min="0" inputmode="numeric" id="iv_mo_${item}" value="${iv.months??''}" placeholder="不提醒"></label></div>`;
  }).join('');
  openModal('保養間隔 — '+vName(v),'<p class="hint">'+esc(v.scheduleSource||'通用保養建議，可自行調整')+'。留空＝該方式不提醒。</p><div class="actions"><button type="button" id="btnApplyFactory">套用原廠保養行程（依廠牌車款）</button></div>'+rows,()=>{
    ITEMS.filter(i=>i!=='自訂項目').forEach(item=>{
      v.intervals[item]={km:numVal('iv_km_'+item),months:numVal('iv_mo_'+item)};
    });
    save();render();toast('已儲存間隔');
  });
  $('#btnApplyFactory').onclick=async()=>{
    if(!confirm('將以原廠保養行程覆蓋目前間隔設定，確定？'))return;
    try{await loadCatalogData();}
    catch(e){toast('原廠行程載入失敗，請連上網路後再試');return;}
    applyFactorySchedule(v);save();closeModal();render();toast('已套用原廠保養行程');
  };
}

/* --- 資料匯出/匯入 --- */
function dataMenu(){
  openModal('資料管理',`
    <p class="hint">資料只存在這台裝置的瀏覽器。換手機或清瀏覽器前，請先匯出備份。</p>
    <div class="actions" style="flex-direction:column">
      <button type="button" class="primary" id="btnExport">⬇ 匯出 JSON 備份</button>
      <button type="button" id="btnImport">⬆ 匯入 JSON（會覆蓋目前資料）</button>
    </div>`,null);
  $('#btnExport').onclick=()=>{
    const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);
    a.download='vehicle-backup-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  };
  $('#btnImport').onclick=()=>$('#importFile').click();
}
$('#importFile').onchange=e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  file.text().then(t=>{
    let data;try{data=JSON.parse(t);}catch(err){toast('檔案不是有效的 JSON');return;}
    if(!data||!Array.isArray(data.vehicles)){toast('格式不正確，沒有車輛資料');return;}
    if(!confirm('匯入將覆蓋目前全部資料（'+state.vehicles.length+' 台車），確定？'))return;
    state={records:[],fuel:[],docs:[],selectedVehicleId:data.vehicles[0]?.id||null,...data};
    save();closeModal();render();toast('匯入完成');
    loadCatalogData().then(()=>{ensureAllAutoDocs();render();}).catch(()=>{});
  }).catch(()=>toast('讀取檔案失敗'));
};

/* --- 渲染 --- */
function dueEntries(v){
  if(!hasOdo(v)&&!state.records.some(r=>r.vehicleId===v.id))return [];
  /* 行程資料未延遲載入前不要套用（會套到空行程），先用通用間隔顯示，載完重繪 */
  if(!v.intervals&&window.VEHICLE_SCHEDULES)applyFactorySchedule(v);
  const intervals=v.intervals||defaultIntervals(v.type);
  return ITEMS.filter(i=>i!=='自訂項目').map(item=>{
    const iv=intervals[item];
    const last=state.records.filter(r=>r.vehicleId===v.id&&r.item===item)
      .sort((a,b)=>String(b.date).localeCompare(String(a.date))||(b.odometer||0)-(a.odometer||0))[0]||null;
    let due=computeDue(last,iv,hasOdo(v)?v.odometer:null,today());
    if(!last&&iv&&iv.km&&hasOdo(v)){
      const odo=Number(v.odometer),km=Number(iv.km);
      const dueOdo=odo%km===0?odo+km:Math.ceil(odo/km)*km;
      const remainingKm=dueOdo-odo;
      due={status:remainingKm<=Math.min(500,km*0.25)?'soon':'ok',dueOdo,dueDate:null,remainingKm,remainingDays:null,estimated:true};
    }
    return {item,iv,last,due};
  }).filter(e=>e.iv&&(e.iv.km||e.iv.months));
}
const STATUS_LABEL={ok:'正常',soon:'快到期',overdue:'已逾期',none:'尚無紀錄'};
function dueText(e){
  if(!e.last&&e.due.estimated)return '下次約 '+num(e.due.dueOdo)+' km（剩 '+num(e.due.remainingKm)+' km）｜依目前里程推估，新增保養紀錄後以紀錄為準';
  if(!e.last)return '尚無紀錄，新增一筆後開始提醒';
  const parts=[];
  if(e.due.dueOdo!=null)parts.push('下次 '+num(e.due.dueOdo)+' km'+(e.due.remainingKm!=null?'（剩 '+num(e.due.remainingKm)+' km）':''));
  if(e.due.dueDate)parts.push('下次 '+e.due.dueDate+'（'+(e.due.remainingDays>=0?'剩 '+e.due.remainingDays+' 天':'逾期 '+(-e.due.remainingDays)+' 天')+'）');
  parts.push('上次 '+e.last.date+(e.last.odometer!=null?'・'+num(e.last.odometer)+' km':''));
  return parts.join('｜');
}
function recordItem(r,showVehicle){
  const v=state.vehicles.find(x=>x.id===r.vehicleId);
  return `<div class="item"><div class="grow"><b>🔧 ${esc(itemName(r))}</b>
    <div class="sub">${esc(r.date)}${r.odometer!=null?'・'+num(r.odometer)+' km':''}${showVehicle&&v?'・'+esc(vName(v)):''}${r.shop?'・'+esc(r.shop):''}${r.note?'｜'+esc(r.note):''}</div></div>
    <span class="money">${money(r.cost)}</span>
    <button class="iconBtn" data-edit-record="${r.id}" aria-label="編輯">✏️</button>
    <button class="iconBtn" data-del-record="${r.id}" aria-label="刪除">🗑</button></div>`;
}
function render(){
  const has=state.vehicles.length>0;
  $('#empty').hidden=has;$('#mainUI').hidden=!has;$('#bottomNav').hidden=!has;
  if(!has)return;
  const v=vehicle();state.selectedVehicleId=v.id;
  $('#vehicleChips').innerHTML=state.vehicles.map(x=>
    `<button type="button" class="chip ${x.id===v.id?'on':''}" data-vehicle="${x.id}">${x.type==='car'?'🚗':'🛵'} ${esc(vName(x))}</button>`).join('');
  $('#vehicleCard').innerHTML=`
    <div class="vehicleHead">
      ${v.photo?'<img decoding="async" src="'+v.photo+'" alt="車輛照片">':'<div class="vehicleIcon">'+(v.type==='car'?'🚗':'🛵')+'</div>'}
      <div><h2>${esc(vName(v))}</h2><div class="meta">${esc([v.brand,v.model].filter(Boolean).join(' '))}${v.year?'・'+esc(v.year)+' 年':''}${v.plate?'・'+esc(v.plate):''}</div>
      <button class="ghost" id="btnEditVehicle" type="button" style="padding:4px 0">✏️ 編輯車輛</button></div>
      <div class="odo"><span>目前公里數</span><strong>${hasOdo(v)?num(v.odometer)+' km':'尚未填寫'}</strong></div>
    </div>
    <form class="quickOdo" id="quickOdo"><input id="quickOdoInput" type="number" inputmode="decimal" min="0" placeholder="${hasOdo(v)?'快速更新里程 km':'填目前公里數，開始計算保養'}" aria-label="快速更新里程">
    <button class="primary" type="submit">更新</button></form>`;
  $('#btnEditVehicle').onclick=()=>vehicleForm(v);
  $('#quickOdo').onsubmit=e=>{e.preventDefault();const n=numVal('quickOdoInput');
    if(n==null){toast('請輸入里程');return;} v.odometer=n;save();render();toast('里程已更新為 '+num(n)+' km');};
  /* 保養/加油分頁的快速更新總里程（與總覽同步，更新後即時重算提醒） */
  if(currentView==='records')$$('[data-quick-odo]').forEach(box=>{
    box.innerHTML='<div class="row between"><b>目前總里程</b><span>'+(hasOdo(v)?num(v.odometer)+' km':'尚未填寫')+'</span></div>'
      +'<form class="quickOdo"><input type="number" inputmode="decimal" min="0" placeholder="'+(hasOdo(v)?'快速更新總里程 km':'填目前公里數，開始計算保養')+'" aria-label="快速更新總里程"><button class="primary" type="submit">更新</button></form>';
    box.querySelector('form').onsubmit=e=>{e.preventDefault();const inp=box.querySelector('input');
      const n=inp.value.trim()===''?null:Number(inp.value);
      if(n==null){toast('請輸入里程');return;} v.odometer=n;save();render();toast('里程已更新為 '+num(n)+' km');};
  });

  /* 加油分頁快速加油：里程＋金額/公升，油品下拉帶入中油牌價（每週一 00:00 自動更新） */
  if(currentView==='fuel')$$('[data-quick-fuel]').forEach(box=>{
    const initProduct=defaultFuelProduct(v);
    box.innerHTML='<div class="row between"><b>快速加油</b><span>目前總里程 '+(hasOdo(v)?num(v.odometer)+' km':'尚未填寫')+'</span></div>'
      +(isElectricVehicle(v)?'<p class="hint">這台是電動車，沒有加油需求；充電費用可用下方自訂單價記錄，或只更新里程。</p>':'')
      +'<form class="quickFuel">'
      +'<label>里程 km<input data-qf="odo" type="number" inputmode="decimal" min="0" placeholder="'+(hasOdo(v)?num(v.odometer):'目前公里數')+'"></label>'
      +'<label>金額 NT$<input data-qf="amount" type="number" inputmode="decimal" min="0" placeholder="例：160"></label>'
      +'<label>公升 L<input data-qf="liters" type="number" inputmode="decimal" min="0" step="0.01" placeholder="例：5.20"></label>'
      +'<label>油品（每公升）<select data-qf="product">'+fuelOptionsHTML(initProduct)+'</select></label>'
      +'<label data-qf-price-wrap '+(initProduct==='custom'?'':'hidden')+'>自訂單價 NT$/L<input data-qf="price" type="number" inputmode="decimal" min="0" step="0.01" placeholder="例：30.8"></label>'
      +'<button class="primary" type="submit">記錄加油</button></form>'
      +'<p class="hint">選油品自動帶入單價，金額與公升填一個自動算另一個；只填里程就只更新總里程。'+esc(fuelPriceHint())+'</p>';
    const inp=k=>box.querySelector('[data-qf="'+k+'"]');
    const numOf=k=>{const x=inp(k).value.trim();return x===''?null:Number(x);};
    const priceOf=()=>{const k=inp('product').value;return k==='custom'?numOf('price'):fuelProductPrice(fuelPrices,k);};
    const recalc=changed=>{
      box.querySelector('[data-qf-price-wrap]').hidden=inp('product').value!=='custom';
      const a=numOf('amount'),l=numOf('liters'),pr=priceOf();
      if(changed==='liters'&&l>0&&pr>0)inp('amount').value=Math.round(l*pr);
      else if(changed==='amount'&&a!=null&&pr>0)inp('liters').value=(a/pr).toFixed(2);
      else if(changed==='product'||changed==='price'){
        if(l>0&&pr>0)inp('amount').value=Math.round(l*pr);
        else if(a!=null&&pr>0)inp('liters').value=(a/pr).toFixed(2);
      }
    };
    ['amount','liters','price'].forEach(k=>{inp(k).oninput=()=>recalc(k);});
    inp('product').onchange=()=>recalc('product');
    box.querySelector('form').onsubmit=e=>{e.preventDefault();
      const odo=numOf('odo'),amount=numOf('amount'),liters=numOf('liters');
      if(odo==null&&amount==null&&liters==null){toast('請至少填里程');return;}
      if(amount==null&&liters==null){
        if(odo==null){toast('請填里程');return;}
        v.odometer=odo;save();render();toast('里程已更新為 '+num(odo)+' km');return;
      }
      if(odo==null||amount==null||!liters){toast('里程、金額、公升都要填（選油品可自動算）');return;}
      const product=inp('product').value;
      const prod=fuelPrices.products.find(x=>x.key===product);
      state.fuel.push({id:uid(),vehicleId:v.id,date:today(),odometer:odo,liters,amount,
        fuelProduct:product,fuelProductName:prod?prod.name:'自訂單價',unitPrice:priceOf()});
      if(!hasOdo(v)||odo>v.odometer)v.odometer=odo;
      save();render();toast('已記錄加油 NT$ '+num(amount)+'（'+liters.toFixed(2)+' L）');
    };
  });
  /* 總覽 */
  const order={overdue:0,soon:1,ok:2,none:3};
  const dues=dueEntries(v).sort((a,b)=>order[a.due.status]-order[b.due.status]);
  $('#dueList').innerHTML=(!hasOdo(v)&&!state.records.some(r=>r.vehicleId===v.id))
    ?'<div class="item none"><div class="grow"><b>尚未開始計算保養</b><div class="sub">先填目前公里數，填了才開始計算下次保養到期。</div></div><button class="primary" type="button" id="btnFillOdo">填公里數</button></div>'
    :dues.length?dues.map(e=>`
    <div class="item ${e.due.status}"><div class="grow"><b>${esc(e.item)}</b><div class="sub">${esc(dueText(e))}</div></div>
    <span class="badge ${e.due.status}">${STATUS_LABEL[e.due.status]}</span></div>`).join('')
    :'<p class="hint">尚未設定任何間隔，點「設定間隔」開始。</p>';
  const fillBtn=$('#btnFillOdo'); if(fillBtn)fillBtn.onclick=()=>{const i=$('#quickOdoInput'); if(i){i.scrollIntoView({behavior:'smooth',block:'center'}); i.focus();}};
  const fs=fuelStats(state.fuel.filter(f=>f.vehicleId===v.id));
  $('#ovFuel').textContent=fs.avgKmPerL?fs.avgKmPerL.toFixed(1)+' km/L':'—';
  const ym=today().slice(0,7);
  const monthCost=state.records.filter(r=>r.vehicleId===v.id&&String(r.date).startsWith(ym)).reduce((s,r)=>s+(Number(r.cost)||0),0)
    +state.fuel.filter(f=>f.vehicleId===v.id&&String(f.date).startsWith(ym)).reduce((s,f)=>s+(Number(f.amount)||0),0);
  $('#ovMonth').textContent=money(monthCost);
  const recent=[...state.records.filter(r=>r.vehicleId===v.id)].sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,5);
  $('#recentList').innerHTML=recent.length?recent.map(r=>recordItem(r,false)).join(''):'<p class="hint">還沒有保養紀錄，到「保養」新增第一筆。</p>';

  /* 保養（目前分頁才渲染長列表） */
  if(currentView==='records'){
  const recs=state.records.filter(r=>r.vehicleId===v.id).sort((a,b)=>String(b.date).localeCompare(String(a.date))||(b.odometer||0)-(a.odometer||0));
  $('#recordList').innerHTML=recs.length?recs.map(r=>recordItem(r,false)).join(''):'<p class="hint">還沒有紀錄，點右上「＋ 新增」。</p>';
  }
  /* 加油（目前分頁才渲染長列表） */
  if(currentView==='fuel'){
  $('#fuelAvg').textContent=fs.avgKmPerL?fs.avgKmPerL.toFixed(2)+' km/L':'—';
  $('#fuelAvgSub').textContent=fs.avgKmPerL?('每公里油錢約 NT$ '+fs.avgCostPerKm.toFixed(2)+'｜累計計算 '+num(fs.totalKm)+' km'):'至少兩筆加油紀錄才能計算油耗';
  $('#fuelList').innerHTML=fs.rows.length?[...fs.rows].reverse().map(f=>`
    <div class="item"><div class="grow"><b>⛽ ${esc(f.date)}・${num(f.odometer)} km</b>
    <div class="sub">${f.fuelProductName?esc(f.fuelProductName)+'・':''}${Number(f.liters).toFixed(2)} L・單價 NT$ ${f.unitPrice?f.unitPrice.toFixed(2):'—'}/L${f.kmPerL?'｜油耗 <b>'+f.kmPerL.toFixed(2)+' km/L</b>・每公里 NT$ '+f.costPerKm.toFixed(2)+'（跑 '+num(f.segmentKm)+' km）':'｜第一筆，尚無法算油耗'}</div></div>
    <span class="money">${money(f.amount)}</span>
    <button class="iconBtn" data-edit-fuel="${f.id}" aria-label="編輯">✏️</button>
    <button class="iconBtn" data-del-fuel="${f.id}" aria-label="刪除">🗑</button></div>`).join('')
    :'<p class="hint">還沒有加油紀錄，點右上「＋ 新增」。</p>';
  }
  /* 證件：稅費/驗車自動提醒（固定期間、標記已繳後滾下一期）＋保險手動到期日；目前分頁才渲染 */
  if(currentView==='docs'){
  const docViews=state.docs.filter(d=>d.vehicleId===v.id).map(d=>{
    if(d.auto&&d.kind==='inspection'){
      const info=nextInspectionPeriod(v,today(),d.paidKeys);
      if(info.needsYear)return {...d,sortDate:'9999-12-31',status:'none',badge:'填出廠年份',
        sub:'填出廠年份後自動推算驗車週期（編輯車輛填年份）',needsYear:true};
      if(!info.period||info.perYear===0){
        const start=info.startYear+'-12-31';
        return {...d,sortDate:start,...docStatus(start,today()),
          badge:docStatus(start,today()).days<0?'逾期':('剩 '+docStatus(start,today()).days+' 天'),
          sub:info.note+'｜'+info.startYear+' 年起需驗車（依行照指定日期為準）'+(d.note?'｜'+d.note:'')};
      }
      const st=periodStatus(info.period,today());
      return {...d,sortDate:info.period.end,status:st.status==='paying'?'soon':st.status,
        badge:st.status==='paying'?'驗車期間':st.label,periodKey:info.period.key,
        sub:info.note+'｜本期至 '+info.period.end+'（依行照指定日期為準）'+(d.note?'｜'+d.note:'')};
    }
    if(d.auto){
      const period=nextTaxPeriod(d.kind,v,today(),d.paidKeys);
      const st=periodStatus(period,today());
      const amt=d.amount!=null?'約 NT$ '+num(d.amount)+'／期':'填排氣量 cc 後預估金額';
      return {...d,sortDate:period.end,status:st.status==='paying'?'soon':st.status,
        badge:st.label,periodKey:period.key,
        sub:'繳費期間 '+period.start+' ～ '+period.end+'｜'+amt+'（依排氣量級距預估，以繳款書為準）'+(d.note?'｜'+d.note:'')};
    }
    const st=docStatus(d.date,today());
    return {...d,sortDate:d.date,status:st.status,
      badge:st.days<0?'逾期 '+(-st.days)+' 天':st.days===0?'今天到期':'剩 '+st.days+' 天',
      sub:'到期 '+d.date+(d.note?'｜'+d.note:'')};
  }).sort((a,b)=>String(a.sortDate).localeCompare(String(b.sortDate)));
  $('#docList').innerHTML=docViews.length?docViews.map(d=>`
    <div class="item docItem ${d.status}">
    <div class="docHead"><b>🪪 ${esc(d.type==='自訂項目'?(d.custom||'自訂項目'):d.type)}${d.auto?' <span class="badge ok">自動</span>':''}</b>
    <span class="badge ${d.status}">${esc(d.badge)}</span></div>
    <div class="sub docSub">${esc(d.sub)}</div>
    <div class="docActions">
    ${d.auto&&d.periodKey?'<button class="primary" data-pay-doc="'+d.id+'" data-period="'+esc(d.periodKey)+'" type="button">'+(d.kind==='inspection'?'已驗':'已繳')+'</button>':''}
    <button class="iconBtn" data-edit-doc="${d.id}" aria-label="編輯">✏️</button>
    <button class="iconBtn" data-del-doc="${d.id}" aria-label="刪除">🗑</button></div></div>`).join('')
    :'<p class="hint">還沒有證件提醒。稅費與驗車會自動建立，保險點右上新增到期日。</p>';
  }
  if(currentView==='overview')renderStats();
  bindDynamic();
}
function renderStats(){
  const years=new Set([String(new Date().getFullYear())]);
  [...state.records,...state.fuel].forEach(x=>{const y=String(x.date||'').slice(0,4);if(/^\d{4}$/.test(y))years.add(y);});
  const yearSel=$('#statYear'),cur=yearSel.value||String(new Date().getFullYear());
  yearSel.innerHTML=[...years].sort().reverse().map(y=>'<option '+(y===cur?'selected':'')+'>'+y+'</option>').join('');
  const vehSel=$('#statVehicle'),curV=vehSel.value||'all';
  vehSel.innerHTML='<option value="all">全部車輛</option>'+state.vehicles.map(x=>'<option value="'+x.id+'" '+(x.id===curV?'selected':'')+'>'+esc(vName(x))+'</option>').join('');
  $('#yearWrap').style.display=statMode==='month'?'':'none';
  $$('[data-stat-mode]').forEach(b=>b.classList.toggle('on',b.dataset.statMode===statMode));
  const buckets=statsBuckets(state.records,state.fuel,statMode,yearSel.value,vehSel.value);
  const max=Math.max(1,...buckets.map(b=>b.maint+b.fuel));
  const W=Math.max(360,buckets.length*46),H=210,base=170,top=24,bw=Math.min(34,(W/buckets.length)*0.55);
  const bars=buckets.map((b,i)=>{
    const x=(i+0.5)*(W/buckets.length)-bw/2,total=b.maint+b.fuel;
    const hM=(b.maint/max)*(base-top),hF=(b.fuel/max)*(base-top);
    return `<rect x="${x}" y="${base-hM-hF}" width="${bw}" height="${hF}" rx="3" fill="#f59e0b"><title>${b.label} 加油 ${money(b.fuel)}</title></rect>
    <rect x="${x}" y="${base-hM}" width="${bw}" height="${hM}" rx="3" fill="#0f766e"><title>${b.label} 保養 ${money(b.maint)}</title></rect>
    ${total?`<text x="${x+bw/2}" y="${base-hM-hF-5}" text-anchor="middle" font-size="10" fill="currentColor">${Math.round(total).toLocaleString()}</text>`:''}
    <text x="${x+bw/2}" y="${base+18}" text-anchor="middle" font-size="11" fill="currentColor">${esc(b.label)}</text>`;
  }).join('');
  $('#chart').innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="費用長條圖"><line x1="0" y1="${base}" x2="${W}" y2="${base}" stroke="#cbd9d6"/>${bars}</svg>`;
  const tm=buckets.reduce((s,b)=>s+b.maint,0),tf=buckets.reduce((s,b)=>s+b.fuel,0);
  $('#chartTotal').textContent=(statMode==='month'?yearSel.value+' 年':'全部年份')+'：保養 '+money(tm)+'＋加油 '+money(tf)+'＝'+money(tm+tf);
}
function bindDynamic(){
  $$('[data-vehicle]').forEach(b=>b.onclick=()=>{state.selectedVehicleId=b.dataset.vehicle;save();render();});
  const del=(attr,list,label)=>$$(attr).forEach(b=>b.onclick=()=>{
    if(!confirm('確定刪除這筆'+label+'？'))return;
    const id=b.dataset[Object.keys(b.dataset)[0]];
    if(list==='docs'){const d=state.docs.find(x=>x.id===id);
      if(d&&d.auto){const veh=state.vehicles.find(x=>x.id===d.vehicleId);
        if(veh){veh.autoDocsOptOut={...(veh.autoDocsOptOut||{}),[d.kind]:true};}}}
    state[list]=state[list].filter(x=>x.id!==id);save();render();toast('已刪除');});
  $$('[data-edit-record]').forEach(b=>b.onclick=()=>recordForm(state.records.find(x=>x.id===b.dataset.editRecord)));
  $$('[data-edit-fuel]').forEach(b=>b.onclick=()=>fuelForm(state.fuel.find(x=>x.id===b.dataset.editFuel)));
  $$('[data-edit-doc]').forEach(b=>b.onclick=()=>docForm(state.docs.find(x=>x.id===b.dataset.editDoc)));
  $$('[data-pay-doc]').forEach(b=>b.onclick=()=>{
    const d=state.docs.find(x=>x.id===b.dataset.payDoc);if(!d)return;
    d.paidKeys=[...(d.paidKeys||[]),b.dataset.period];
    save();render();toast(d.kind==='inspection'?'已標記驗車，下一期自動提醒':'已標記繳費，下一期自動提醒');
  });
  del('[data-del-record]','records','保養紀錄');del('[data-del-fuel]','fuel','加油紀錄');del('[data-del-doc]','docs','證件提醒');
}

/* --- 事件 --- */
$('#btnFirstVehicle').onclick=()=>vehicleForm(null);
$('#btnAddVehicle').onclick=()=>vehicleForm(null);
$('#btnData').onclick=dataMenu;
$('#btnIntervals').onclick=intervalsForm;
$$('[data-add]').forEach(b=>b.onclick=()=>({record:recordForm,fuel:fuelForm,doc:docForm})[b.dataset.add](null));
/* 底部導覽列切換：高亮目前分頁，其餘分區隱藏（車輛 chips、統計每月/每年為分區內次要切換，不進導覽列） */
$$('[data-nav]').forEach(b=>b.onclick=()=>{
  $$('[data-nav]').forEach(x=>{
    const on=x===b;
    x.classList.toggle('on',on);
    if(on)x.setAttribute('aria-current','page');else x.removeAttribute('aria-current');
  });
  currentView=b.dataset.nav;
  render(); /* 補渲染剛切到的分頁（其餘分頁不渲染） */
  $$('.view').forEach(s=>s.hidden=s.dataset.view!==b.dataset.nav);
  window.scrollTo({top:0,behavior:'smooth'});
});
$$('[data-stat-mode]').forEach(b=>b.onclick=()=>{statMode=b.dataset.statMode;renderStats();});
$('#statYear').onchange=renderStats;$('#statVehicle').onchange=renderStats;
render();
if(state.vehicles.length){
  /* 已有車輛：背景延遲載入清單/行程（不擋首屏），載完補自動提醒並重繪 */
  loadCatalogData().then(()=>{ensureAllAutoDocs();render();}).catch(()=>{});
}
refreshFuelPrices();
}
