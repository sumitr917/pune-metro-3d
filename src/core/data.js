// Real Pune Metro line & station data. Station positions from OpenStreetMap (© OpenStreetMap contributors, ODbL).
// district drives what the city around each station looks like:
// residential | commercial | peth | highrise | it | outskirts | park | campus | railway | stadium | cantonment
const S = (en, mr, lat, lon, district, extra) => Object.assign({ en, mr, lat, lon, district }, extra || {});

// Station names and order as of December 2026 (Maha Metro / PMRDA). uc: built but not yet in service
// (trains run through without stopping). ug: underground station.
export const LINES = {
  purple: {
    id: 'purple',
    name: 'Purple Line',
    number: 'Line 1',
    color: '#8e3a9d',
    desc: 'PCMC ⇄ Swargate · 9 elevated + 5 underground stations · old Mumbai–Pune highway, Khadki, then under Shivajinagar and the old city peths',
    railHeight: 12.5,
    ugDepth: -15,
    stations: [
      S('PCMC', 'पिंपरी-चिंचवड महानगरपालिका', 18.62932, 73.80329, 'commercial', { busy: 1.2 }),
      S('Sant Tukaram Nagar', 'संत तुकाराम नगर', 18.61452, 73.81575, 'residential'),
      S('Nashik Phata', 'नाशिक फाटा', 18.60930, 73.82010, 'commercial', { busy: 1.1 }),
      S('Kasarwadi', 'कासारवाडी', 18.59962, 73.82726, 'residential'),
      S('Phugewadi', 'फुगेवाडी', 18.59111, 73.83115, 'residential'),
      S('Dapodi', 'दापोडी', 18.58376, 73.83377, 'residential'),
      S('Bopodi', 'बोपोडी', 18.56966, 73.83810, 'residential'),
      S('Khadki', 'खडकी', 18.56226, 73.84208, 'cantonment'),
      S('Range Hills', 'रेंज हिल्स', 18.55029, 73.84581, 'cantonment', { uc: true }),
      S('Shivaji Nagar', 'शिवाजी नगर', 18.53217, 73.84966, 'commercial', { busy: 1.5, ug: true }),
      S('District Court', 'जिल्हा न्यायालय', 18.52679, 73.85690, 'commercial', { busy: 1.6, interchange: true, ug: true }),
      S('Kasba Peth', 'कसबा पेठ', 18.52137, 73.85962, 'peth', { busy: 1.2, ug: true }),
      S('Mahatma Phule Mandai', 'महात्मा फुले मंडई', 18.51290, 73.85701, 'peth', { busy: 1.4, ug: true }),
      S('Swargate', 'स्वारगेट', 18.49975, 73.85746, 'commercial', { busy: 1.6, ug: true }),
    ],
  },
  aqua: {
    id: 'aqua',
    name: 'Aqua Line',
    number: 'Line 2',
    color: '#00a3e0',
    desc: 'Vanaz ⇄ Ramwadi · 16 elevated stations · Paud Road, Karve Road, along the Mutha river, Pune Station, Nagar Road',
    railHeight: 13,
    stations: [
      S('Vanaz', 'वनाझ', 18.50719, 73.80519, 'residential', { busy: 0.8 }),
      S('Anand Nagar', 'आनंद नगर', 18.50957, 73.81407, 'residential'),
      S('Paud Phata', 'पौड फाटा', 18.50888, 73.82214, 'residential'),
      S('SNDT College', 'एसएनडीटी महाविद्यालय', 18.50736, 73.82878, 'commercial'),
      S('Garware College', 'गरवारे महाविद्यालय', 18.51199, 73.83805, 'commercial', { busy: 1.2 }),
      S('Deccan Gymkhana', 'डेक्कन जिमखाना', 18.51645, 73.84445, 'commercial', { busy: 1.3 }),
      S('Chhatrapati Sambhaji Udyan', 'छत्रपती संभाजी उद्यान', 18.52008, 73.84738, 'park'),
      S('PMC', 'पुणे महानगरपालिका', 18.52274, 73.85335, 'peth', { busy: 1.1 }),
      S('District Court', 'जिल्हा न्यायालय', 18.52672, 73.85775, 'commercial', { busy: 1.6, interchange: true, hAdd: 6 }),
      S('RTO Pune', 'आर.टी.ओ. पुणे', 18.53007, 73.86510, 'peth'),
      S('Pune Railway Station', 'पुणे रेल्वे स्थानक', 18.52976, 73.87241, 'railway', { busy: 1.8 }),
      S('Ruby Hall Clinic', 'रुबी हॉल क्लिनिक', 18.53272, 73.87775, 'commercial', { busy: 1.1 }),
      S('Bund Garden', 'बंड गार्डन', 18.54059, 73.88344, 'park'),
      S('Yerwada', 'येरवडा', 18.54530, 73.88662, 'residential'),
      S('Kalyani Nagar', 'कल्याणी नगर', 18.54448, 73.90570, 'highrise', { busy: 1.2 }),
      S('Ramwadi', 'रामवाडी', 18.55703, 73.90856, 'highrise', { busy: 1.0 }),
    ],
  },
  pink: {
    id: 'pink',
    name: 'Pink Line',
    number: 'Line 3',
    color: '#e5007d',
    desc: 'Maan (Hinjawadi) ⇄ District Court · 23 elevated stations (19 in service) · IT parks, Wakad, Balewadi, Baner, Aundh, University',
    railHeight: 14,
    stations: [
      S('Maan', 'माण', 18.57921, 73.68802, 'it', { busy: 0.8 }),
      S('Maan - MIDC Circle Phase-II', 'माण - एमआयडीसी सर्कल फेज-II', 18.58402, 73.69482, 'it'),
      S('Maan Bus Depot', 'माण बस डेपो', 18.58810, 73.70290, 'it'),
      S('Hinjawadi Phase-II Circle-II', 'हिंजवडी फेज-II सर्कल-II', 18.59420, 73.70922, 'it', { busy: 1.2 }),
      S('Hinjawadi Phase-II Circle-I', 'हिंजवडी फेज-II सर्कल-I', 18.59659, 73.71716, 'it', { busy: 1.2 }),
      S('Padmabhushan Chowk', 'पद्मभूषण चौक', 18.59449, 73.72783, 'it'),
      S('Shree Shiv Chhatrapati Shivaji Maharaj Chowk Hinjawadi', 'श्री शिवछत्रपती शिवाजी महाराज चौक हिंजवडी', 18.59239, 73.73736, 'it', { busy: 1.3, short: 'Shivaji Maharaj Chowk', shortMr: 'शिवाजी महाराज चौक' }),
      S('Hinjawadi Phase-I', 'हिंजवडी फेज-I', 18.59097, 73.74630, 'it', { busy: 1.4 }),
      S('Wakad Chowk', 'वाकड चौक', 18.59030, 73.75756, 'highrise', { busy: 1.3 }),
      S('Shree Shiv Chhatrapati Sports Complex Mahalunge', 'श्री शिवछत्रपती क्रीडा संकुल महाळुंगे', 18.57971, 73.76154, 'stadium', { busy: 0.7, short: 'Sports Complex Mahalunge', shortMr: 'क्रीडा संकुल महाळुंगे' }),
      S('Mitcon Balewadi', 'मिटकॉन बालेवाडी', 18.57503, 73.76606, 'highrise'),
      S('R K Laxman Museum Balewadi', 'आर.के. लक्ष्मण संग्रहालय बालेवाडी', 18.57434, 73.77185, 'highrise'),
      S('Balewadi High Street', 'बालेवाडी हाय स्ट्रीट', 18.57051, 73.77484, 'highrise', { busy: 1.2 }),
      S('Balewadi Phata', 'बालेवाडी फाटा', 18.56419, 73.77977, 'highrise'),
      S('Baner Gaon', 'बाणेर गाव', 18.55920, 73.79060, 'residential', { uc: true }),
      S('Baner Pashan Link Road', 'बाणेर पाषाण जोडरस्ता', 18.55496, 73.79767, 'residential', { uc: true }),
      S('Aundh', 'औंध', 18.55031, 73.80826, 'residential'),
      S('Sakal Nagar', 'सकाळ नगर', 18.54633, 73.81967, 'residential'),
      S('Savitribai Phule Pune University', 'सावित्रीबाई फुले पुणे विद्यापीठ', 18.54235, 73.82717, 'campus', { busy: 1.3, short: 'Pune University', shortMr: 'पुणे विद्यापीठ' }),
      S('Bhosale Nagar - RBI', 'भोसले नगर - आरबीआय', 18.53637, 73.83669, 'cantonment', { uc: true }),
      S('Agriculture College', 'कृषी महाविद्यालय', 18.53301, 73.84149, 'campus'),
      S('Shivaji Nagar', 'शिवाजी नगर', 18.53043, 73.84871, 'commercial', { busy: 1.5, uc: true }),
      S('District Court', 'जिल्हा न्यायालय', 18.52840, 73.85601, 'commercial', { busy: 1.6, interchange: true, hAdd: 6 }),
    ],
  },
};

// rivers (geo polylines), width in metres
// rivers, roads, buildings and landmarks come from the OpenStreetMap extract in mapdata.js

// hills: rounded terrain bumps with scrub vegetation
export const HILLS = [
  { name: 'Vetal Tekdi', lat: 18.527, lon: 73.823, r: 950, h: 85 },
  { name: 'Chaturshringi', lat: 18.5405, lon: 73.8302, r: 450, h: 60, temple: true },
  { name: 'ARAI Hill', lat: 18.5, lon: 73.806, r: 650, h: 70 },
  { name: 'Parvati', lat: 18.4972, lon: 73.847, r: 260, h: 64, temple: true },
  { name: 'Baner Hill', lat: 18.5585, lon: 73.789, r: 600, h: 90 },
];
// Sahyadri ranges on the horizon
export const FAR_HILLS = [
  { name: 'Sinhagad', lat: 18.3663, lon: 73.7558, r: 4500, h: 720 },
  { name: 'Katraj Ghat', lat: 18.43, lon: 73.86, r: 4000, h: 380 },
  { name: 'Bhamburda', lat: 18.46, lon: 73.77, r: 3200, h: 300 },
  { name: 'Dighi', lat: 18.62, lon: 73.88, r: 2500, h: 160 },
  { name: 'Hinjawadi ridge', lat: 18.575, lon: 73.65, r: 3800, h: 280 },
  { name: 'Bopdev Ghat', lat: 18.45, lon: 73.91, r: 3500, h: 320 },
  { name: 'Lohgaon', lat: 18.61, lon: 73.96, r: 3000, h: 140 },
];

// generic shop names for sign boards (Marathi + English), no real brands
export const SHOP_NAMES = [
  ['श्री गणेश किराणा', 'SHREE GANESH KIRANA'], ['मोरया मेडिकल', 'MORYA MEDICAL'], ['साई स्वीट्स', 'SAI SWEETS'],
  ['जय भवानी हार्डवेअर', 'JAI BHAVANI HARDWARE'], ['लक्ष्मी ज्वेलर्स', 'LAXMI JEWELLERS'], ['पुणेरी मिसळ', 'PUNERI MISAL HOUSE'],
  ['अमृततुल्य चहा', 'AMRUTTULYA TEA'], ['ओम मोबाईल्स', 'OM MOBILES'], ['विठ्ठल वडापाव', 'VITTHAL VADAPAV'],
  ['सह्याद्री स्टेशनर्स', 'SAHYADRI STATIONERS'], ['मंगल कापड केंद्र', 'MANGAL CLOTH CENTRE'], ['गजानन ऑप्टिकल्स', 'GAJANAN OPTICALS'],
  ['राजे बेकरी', 'RAJE BAKERY'], ['शिवम इलेक्ट्रिकल्स', 'SHIVAM ELECTRICALS'], ['श्रीकृष्ण डेअरी', 'SHRIKRISHNA DAIRY'],
  ['आनंद भेळ', 'ANAND BHEL CENTRE'], ['कोकण मेवा', 'KOKAN MEWA'], ['माऊली ट्रेडर्स', 'MAULI TRADERS'],
  ['स्वामी समर्थ पेंट्स', 'SWAMI SAMARTH PAINTS'], ['पुष्पक हॉटेल', 'PUSHPAK HOTEL'], ['नवीन सायकल मार्ट', 'NAVIN CYCLE MART'],
  ['अष्टविनायक फोटो स्टुडिओ', 'ASHTAVINAYAK STUDIO'], ['तुळजाई साडी', 'TULJAI SAREES'], ['सिद्धी क्लिनिक', 'SIDDHI CLINIC'],
  ['विश्वास बुक डेपो', 'VISHWAS BOOK DEPOT'], ['कावेरी फूट वेअर', 'KAVERI FOOTWEAR'], ['रुचि रेस्टॉरंट', 'RUCHI RESTAURANT'],
  ['सद्गुरु झेरॉक्स', 'SADGURU XEROX'], ['पवार ऑटो पार्ट्स', 'PAWAR AUTO PARTS'], ['दत्त कृपा सलून', 'DATTA KRUPA SALOON'],
  ['मातोश्री ड्राय क्लीनर्स', 'MATOSHREE DRY CLEANERS'], ['कृष्णा ज्यूस बार', 'KRISHNA JUICE BAR'],
];
export const SOCIETY_NAMES = ['सुखसागर', 'शांतीकुंज', 'गुलमोहर', 'स्नेहदीप', 'आनंदवन', 'प्रभात', 'वसुंधरा', 'मधुबन', 'श्रीनिकेतन', 'नंदनवन', 'सिद्धिविनायक', 'पंचवटी'];
