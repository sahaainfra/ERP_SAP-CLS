// PACK-51 (30.09): the role guides of the site roles, in English, Hindi and Telugu. One source for the in-app guide (Help › Guides, and
// "Guide for this page" in the Help panel), the printed guides (docs/erp/guides/, scripts/build_guides.mjs) and the video scripts.
// Every task names the registered page it is done on (tests/guides.test.js checks the route exists and that the role can open it).
// "Supervisor" is the Civil Supervisor (CSUP) and "Foreman" the Workforce Supervisor (WSUP): the role templates have no foreman.
// Hindi and Telugu were written in one pass and wait for a native reader (docs/erp/guides/REVIEW.md).

export const GUIDE_LANGS = Object.freeze(['en', 'hi', 'te']);

/** @typedef {{ en: string, hi: string, te: string }} Text */
/** @type {Record<string, { route: string, title: Text, steps: { en: string[], hi: string[], te: string[] }, video?: string }>} */
export const TASKS = {
  start: {
    route: '/field',
    title: { en: 'Sign in and open Field Home', hi: 'साइन इन करें और फ़ील्ड होम खोलें', te: 'సైన్ ఇన్ చేసి ఫీల్డ్ హోమ్ తెరవండి' },
    steps: {
      en: ['Open the ERP address in the phone browser and sign in with your user name and password.', 'Field Home opens: your site, today\'s work and the buttons for your daily tasks.', 'To change the language, open Profile › Appearance › Language and choose English, हिन्दी or తెలుగు.', 'Add the ERP to the home screen (browser menu › Add to Home screen) so it opens like an app.'],
      hi: ['फ़ोन के ब्राउज़र में ERP का पता खोलें और अपने यूज़र नाम और पासवर्ड से साइन इन करें।', 'फ़ील्ड होम खुलता है: आपकी साइट, आज का काम और रोज़ के कामों के बटन।', 'भाषा बदलने के लिए प्रोफ़ाइल › दिखावट › भाषा खोलें और English, हिन्दी या తెలుగు चुनें।', 'ERP को होम स्क्रीन पर जोड़ें (ब्राउज़र मेनू › होम स्क्रीन पर जोड़ें), ताकि यह ऐप की तरह खुले।'],
      te: ['ఫోన్ బ్రౌజర్‌లో ERP చిరునామా తెరిచి మీ యూజర్ పేరు, పాస్‌వర్డ్‌తో సైన్ ఇన్ చేయండి.', 'ఫీల్డ్ హోమ్ తెరుచుకుంటుంది: మీ సైట్, ఈ రోజు పని, రోజువారీ పనుల బటన్లు.', 'భాష మార్చడానికి ప్రొఫైల్ › రూపం › భాష తెరిచి English, हिन्दी లేదా తెలుగు ఎంచుకోండి.', 'ERP ను హోమ్ స్క్రీన్‌కు జోడించండి (బ్రౌజర్ మెనూ › హోమ్ స్క్రీన్‌కు జోడించు), అప్పుడు అది యాప్‌లా తెరుచుకుంటుంది.'],
    },
  },
  punch: {
    route: '/att/punch',
    title: { en: 'Punch in and out', hi: 'पंच इन और पंच आउट', te: 'పంచ్ ఇన్, పంచ్ ఔట్' },
    steps: {
      en: ['Open Punch In/Out at the site, with location turned on.', 'Take the selfie when asked; keep your face in the frame.', 'Tap Punch In. The time and the site are shown when it is accepted.', 'At the end of the shift, open the page again and tap Punch Out.'],
      hi: ['साइट पर लोकेशन चालू रखकर पंच इन/आउट खोलें।', 'माँगे जाने पर सेल्फ़ी लें; चेहरा फ़्रेम में रखें।', 'पंच इन दबाएँ। स्वीकार होने पर समय और साइट दिखते हैं।', 'शिफ़्ट के अंत में पेज फिर खोलें और पंच आउट दबाएँ।'],
      te: ['సైట్ వద్ద లొకేషన్ ఆన్ చేసి పంచ్ ఇన్/ఔట్ తెరవండి.', 'అడిగినప్పుడు సెల్ఫీ తీయండి; ముఖం ఫ్రేమ్‌లో ఉంచండి.', 'పంచ్ ఇన్ నొక్కండి. అంగీకరించినప్పుడు సమయం, సైట్ కనిపిస్తాయి.', 'షిఫ్ట్ చివర పేజీ మళ్లీ తెరిచి పంచ్ ఔట్ నొక్కండి.'],
    },
  },
  sync: {
    route: '/field/sync',
    title: { en: 'Work without network and sync', hi: 'नेटवर्क के बिना काम करें और सिंक करें', te: 'నెట్‌వర్క్ లేకుండా పని చేసి సింక్ చేయండి' },
    steps: {
      en: ['When the network is weak, keep working: what you save is kept on the phone and shown as waiting.', 'Open Sync Status to see what is waiting to be sent.', 'When the network is back it is sent once; nothing is doubled.', 'If the same record was changed in the office, Conflict Resolution asks which version to keep.'],
      hi: ['नेटवर्क कमज़ोर हो तो काम जारी रखें: जो आप सेव करते हैं वह फ़ोन में रहता है और प्रतीक्षा में दिखता है।', 'क्या भेजा जाना बाकी है, यह देखने के लिए सिंक स्थिति खोलें।', 'नेटवर्क लौटने पर यह एक बार भेजा जाता है; कुछ भी दोहरा नहीं होता।', 'अगर वही रिकॉर्ड ऑफ़िस में बदला गया हो, तो विवाद समाधान पूछता है कि कौन-सा संस्करण रखना है।'],
      te: ['నెట్‌వర్క్ బలహీనంగా ఉన్నప్పుడు పని కొనసాగించండి: మీరు సేవ్ చేసినది ఫోన్‌లో ఉంటుంది, వేచి ఉన్నట్లు చూపిస్తుంది.', 'ఇంకా పంపవలసినవి చూడడానికి సింక్ స్థితి తెరవండి.', 'నెట్‌వర్క్ తిరిగి వచ్చినప్పుడు అది ఒక్కసారే పంపబడుతుంది; ఏదీ రెట్టింపు కాదు.', 'అదే రికార్డును ఆఫీసులో మార్చితే, ఏ వెర్షన్ ఉంచాలో వివాద పరిష్కారం అడుగుతుంది.'],
    },
    video: 'offline',
  },
  dpr: {
    route: '/site/dpr-entry',
    title: { en: 'Fill the daily progress report (DPR)', hi: 'दैनिक प्रगति रिपोर्ट (DPR) भरें', te: 'రోజువారీ పురోగతి నివేదిక (DPR) నింపండి' },
    steps: {
      en: ['Open Daily Progress Report Entry and check the project, site and date.', 'For each work item, enter the quantity done today.', 'Add the labour and machinery on site and the weather.', 'Attach photos of the work done.', 'Save; when the day is complete, submit the DPR before the cut-off time.'],
      hi: ['दैनिक प्रगति रिपोर्ट एंट्री खोलें और प्रोजेक्ट, साइट और तारीख जाँचें।', 'हर कार्य मद के लिए आज की गई मात्रा भरें।', 'साइट पर मज़दूर, मशीनें और मौसम जोड़ें।', 'किए गए काम की फ़ोटो लगाएँ।', 'सेव करें; दिन पूरा होने पर कट-ऑफ़ समय से पहले DPR सबमिट करें।'],
      te: ['రోజువారీ పురోగతి నివేదిక ఎంట్రీ తెరిచి ప్రాజెక్ట్, సైట్, తేదీ సరిచూడండి.', 'ప్రతి పని అంశానికి ఈ రోజు చేసిన పరిమాణం నమోదు చేయండి.', 'సైట్‌లోని కూలీలు, యంత్రాలు, వాతావరణం జోడించండి.', 'చేసిన పని ఫోటోలు జత చేయండి.', 'సేవ్ చేయండి; రోజు పూర్తయ్యాక కట్-ఆఫ్ సమయానికి ముందే DPR సమర్పించండి.'],
    },
    video: 'dpr',
  },
  mr: {
    route: '/proc/material-requests/new',
    title: { en: 'Ask for material (material request)', hi: 'सामग्री माँगें (मटेरियल रिक्वेस्ट)', te: 'సామగ్రి కోరండి (మెటీరియల్ రిక్వెస్ట్)' },
    steps: {
      en: ['Open New Material Request and choose the project and the date it is needed on site.', 'Add each item with its quantity; pick it from the list so the unit is right.', 'Say what it is for (the work item or location).', 'Submit. You can follow it in Material Requests until it is issued or ordered.'],
      hi: ['नई मटेरियल रिक्वेस्ट खोलें और प्रोजेक्ट तथा साइट पर ज़रूरत की तारीख चुनें।', 'हर आइटम उसकी मात्रा के साथ जोड़ें; सूची से चुनें ताकि इकाई सही रहे।', 'बताएँ कि यह किस काम के लिए है (कार्य मद या स्थान)।', 'सबमिट करें। जारी या ऑर्डर होने तक आप इसे मटेरियल रिक्वेस्ट में देख सकते हैं।'],
      te: ['కొత్త మెటీరియల్ రిక్వెస్ట్ తెరిచి ప్రాజెక్ట్, సైట్‌లో అవసరమైన తేదీ ఎంచుకోండి.', 'ప్రతి వస్తువును దాని పరిమాణంతో జోడించండి; యూనిట్ సరిగ్గా ఉండేలా జాబితా నుండి ఎంచుకోండి.', 'ఇది దేని కోసమో చెప్పండి (పని అంశం లేదా ప్రదేశం).', 'సమర్పించండి. జారీ లేదా ఆర్డర్ అయ్యే వరకు మెటీరియల్ రిక్వెస్ట్‌లలో చూడవచ్చు.'],
    },
    video: 'mr',
  },
  ir: {
    route: '/qa/inspection-requests/new',
    title: { en: 'Raise an inspection request', hi: 'निरीक्षण अनुरोध भेजें', te: 'తనిఖీ అభ్యర్థన పంపండి' },
    steps: {
      en: ['Open Raise Inspection Request when the work is ready to be checked (for example before a pour).', 'Choose the activity, the location and the inspection plan (ITP) it follows.', 'Propose the date and time; attach photos if useful.', 'Submit. The quality engineer accepts or returns it; the result appears in Inspection Requests.'],
      hi: ['जब काम जाँच के लिए तैयार हो (जैसे ढलाई से पहले), निरीक्षण अनुरोध भेजें खोलें।', 'गतिविधि, स्थान और उसका निरीक्षण प्लान (ITP) चुनें।', 'तारीख और समय प्रस्तावित करें; उपयोगी हो तो फ़ोटो लगाएँ।', 'सबमिट करें। क्वालिटी इंजीनियर स्वीकार या वापस करता है; परिणाम निरीक्षण अनुरोधों में दिखता है।'],
      te: ['పని తనిఖీకి సిద్ధమైనప్పుడు (ఉదాహరణకు పోయడానికి ముందు) తనిఖీ అభ్యర్థన పంపు తెరవండి.', 'కార్యకలాపం, ప్రదేశం, దాని తనిఖీ ప్రణాళిక (ITP) ఎంచుకోండి.', 'తేదీ, సమయం ప్రతిపాదించండి; ఉపయోగపడితే ఫోటోలు జత చేయండి.', 'సమర్పించండి. క్వాలిటీ ఇంజనీర్ అంగీకరిస్తారు లేదా తిరిగి పంపుతారు; ఫలితం తనిఖీ అభ్యర్థనల్లో కనిపిస్తుంది.'],
    },
    video: 'ir',
  },
  rfi: {
    route: '/engg/rfi-raise',
    title: { en: 'Ask the designer a question (RFI)', hi: 'डिज़ाइनर से प्रश्न पूछें (RFI)', te: 'డిజైనర్‌ను ప్రశ్న అడగండి (RFI)' },
    steps: {
      en: ['Open Raise RFI when a drawing is unclear or does not fit the site.', 'Name the drawing and its revision, and write the question in one or two sentences.', 'Attach a photo or a marked-up sketch.', 'Submit and keep working on what is not affected; the answer appears in the RFI Register.'],
      hi: ['जब ड्रॉइंग स्पष्ट न हो या साइट से मेल न खाए, RFI भेजें खोलें।', 'ड्रॉइंग और उसका संशोधन बताएँ, और प्रश्न एक-दो वाक्यों में लिखें।', 'फ़ोटो या निशान लगाया हुआ स्केच लगाएँ।', 'सबमिट करें और जिस काम पर असर नहीं है वह जारी रखें; उत्तर RFI रजिस्टर में दिखता है।'],
      te: ['డ్రాయింగ్ స్పష్టంగా లేనప్పుడు లేదా సైట్‌కు సరిపోనప్పుడు RFI పంపు తెరవండి.', 'డ్రాయింగ్, దాని రివిజన్ పేర్కొని ప్రశ్నను ఒకటి రెండు వాక్యాల్లో రాయండి.', 'ఫోటో లేదా గుర్తులు పెట్టిన స్కెచ్ జత చేయండి.', 'సమర్పించి, ప్రభావం లేని పని కొనసాగించండి; జవాబు RFI రిజిస్టర్‌లో కనిపిస్తుంది.'],
    },
  },
  hindrance: {
    route: '/site/hindrances',
    title: { en: 'Record a hindrance', hi: 'रुकावट दर्ज करें', te: 'అడ్డంకిని నమోదు చేయండి' },
    steps: {
      en: ['Open Hindrance Register as soon as work is stopped or slowed (no drawing, no material, rain, client instruction).', 'Add a new hindrance: what is affected, the cause and the time it started.', 'Attach a photo; it is evidence for the delay.', 'When the work can go on, close the hindrance with the end time.'],
      hi: ['काम रुकते या धीमा होते ही (ड्रॉइंग नहीं, सामग्री नहीं, बारिश, क्लाइंट का निर्देश) रुकावट रजिस्टर खोलें।', 'नई रुकावट जोड़ें: किस पर असर है, कारण और शुरू होने का समय।', 'फ़ोटो लगाएँ; यह देरी का सबूत है।', 'काम आगे बढ़ सके तब समाप्ति समय के साथ रुकावट बंद करें।'],
      te: ['పని ఆగిన వెంటనే లేదా నెమ్మదించిన వెంటనే (డ్రాయింగ్ లేదు, సామగ్రి లేదు, వర్షం, క్లయింట్ సూచన) అడ్డంకుల రిజిస్టర్ తెరవండి.', 'కొత్త అడ్డంకి జోడించండి: దేనిపై ప్రభావం, కారణం, మొదలైన సమయం.', 'ఫోటో జత చేయండి; ఇది ఆలస్యానికి సాక్ష్యం.', 'పని కొనసాగగలిగినప్పుడు ముగింపు సమయంతో అడ్డంకిని మూసివేయండి.'],
    },
    video: 'hindrance',
  },
  dailyplan: {
    route: '/site/daily-plans',
    title: { en: 'Plan the day\'s work', hi: 'दिन के काम की योजना बनाएँ', te: 'రోజు పనిని ప్రణాళిక చేయండి' },
    steps: {
      en: ['Open Daily Work Plan before the shift starts.', 'For each crew, choose the work item, the location and the target quantity.', 'Check that material and permits are in place for each one.', 'Save; at the end of the day the DPR is compared with this plan.'],
      hi: ['शिफ़्ट शुरू होने से पहले दैनिक कार्य योजना खोलें।', 'हर टीम के लिए कार्य मद, स्थान और लक्ष्य मात्रा चुनें।', 'जाँचें कि हर काम के लिए सामग्री और अनुमतियाँ तैयार हैं।', 'सेव करें; दिन के अंत में DPR की तुलना इस योजना से होती है।'],
      te: ['షిఫ్ట్ మొదలయ్యే ముందు రోజువారీ పని ప్రణాళిక తెరవండి.', 'ప్రతి బృందానికి పని అంశం, ప్రదేశం, లక్ష్య పరిమాణం ఎంచుకోండి.', 'ప్రతి పనికి సామగ్రి, అనుమతులు సిద్ధంగా ఉన్నాయో సరిచూడండి.', 'సేవ్ చేయండి; రోజు చివర DPR ను ఈ ప్రణాళికతో పోలుస్తారు.'],
    },
  },
  wa: {
    route: '/site/wa-mobile',
    title: { en: 'Approve and close a work authorisation', hi: 'कार्य अनुमति स्वीकृत और बंद करें', te: 'పని అనుమతిని ఆమోదించి మూసివేయండి' },
    steps: {
      en: ['Open Approve and Close WA on the phone at the work front.', 'Open the authorisation and check the conditions listed on it on site.', 'Approve it so the crew can start; the time is recorded.', 'When the work is finished and the area is safe, close it.'],
      hi: ['कार्य स्थल पर फ़ोन में WA स्वीकृत और बंद करें खोलें।', 'अनुमति खोलें और उसमें लिखी शर्तें साइट पर जाँचें।', 'स्वीकृत करें ताकि टीम शुरू कर सके; समय दर्ज होता है।', 'काम पूरा होने और जगह सुरक्षित होने पर उसे बंद करें।'],
      te: ['పని ప్రదేశంలో ఫోన్‌లో WA ఆమోదించు, మూసివేయి తెరవండి.', 'అనుమతిని తెరిచి అందులోని షరతులను సైట్‌లో సరిచూడండి.', 'బృందం మొదలుపెట్టేలా ఆమోదించండి; సమయం నమోదవుతుంది.', 'పని పూర్తై ప్రదేశం సురక్షితంగా ఉన్నప్పుడు మూసివేయండి.'],
    },
  },
  crewpunch: {
    route: '/att/crew-punch',
    title: { en: 'Mark your crew\'s attendance', hi: 'अपनी टीम की हाज़िरी लगाएँ', te: 'మీ బృందం హాజరు నమోదు చేయండి' },
    steps: {
      en: ['Open Crew Punch at the start of the shift.', 'Choose your crew; the workers deployed to it are listed.', 'Mark each worker present (scan the ID card or tap the name); take a group photo if asked.', 'Save. Late arrivals can be added later in the day; missing punches go to regularisation.'],
      hi: ['शिफ़्ट की शुरुआत में क्रू पंच खोलें।', 'अपनी टीम चुनें; उसमें लगे मज़दूर सूची में दिखते हैं।', 'हर मज़दूर को उपस्थित चिह्नित करें (ID कार्ड स्कैन करें या नाम दबाएँ); माँगे जाने पर समूह फ़ोटो लें।', 'सेव करें। देर से आने वालों को दिन में बाद में जोड़ा जा सकता है; छूटे पंच नियमितीकरण में जाते हैं।'],
      te: ['షిఫ్ట్ ప్రారంభంలో క్రూ పంచ్ తెరవండి.', 'మీ బృందాన్ని ఎంచుకోండి; దానిలో నియమించిన కార్మికులు జాబితాలో కనిపిస్తారు.', 'ప్రతి కార్మికుడిని హాజరుగా గుర్తించండి (ID కార్డ్ స్కాన్ చేయండి లేదా పేరు నొక్కండి); అడిగితే గ్రూప్ ఫోటో తీయండి.', 'సేవ్ చేయండి. ఆలస్యంగా వచ్చినవారిని రోజులో తర్వాత జోడించవచ్చు; తప్పిన పంచ్‌లు క్రమబద్ధీకరణకు వెళ్తాయి.'],
    },
    video: 'crew',
  },
  today: {
    route: '/att/today',
    title: { en: 'Check today\'s attendance', hi: 'आज की हाज़िरी देखें', te: 'ఈ రోజు హాజరు చూడండి' },
    steps: {
      en: ['Open Attendance Today after the morning punches.', 'See who is present, absent or late in each crew.', 'Follow up the absent workers with their contractor.', 'Problems (a punch outside the site, a missing selfie) are listed in Attendance Anomalies for the workforce supervisor.'],
      hi: ['सुबह के पंच के बाद आज की हाज़िरी खोलें।', 'हर टीम में कौन उपस्थित, अनुपस्थित या देर से है, देखें।', 'अनुपस्थित मज़दूरों के बारे में उनके ठेकेदार से बात करें।', 'समस्याएँ (साइट के बाहर पंच, सेल्फ़ी नहीं) वर्कफ़ोर्स सुपरवाइज़र के लिए हाज़िरी विसंगतियों में दिखती हैं।'],
      te: ['ఉదయం పంచ్‌ల తర్వాత ఈ రోజు హాజరు తెరవండి.', 'ప్రతి బృందంలో ఎవరు హాజరు, గైర్హాజరు లేదా ఆలస్యం చూడండి.', 'గైర్హాజరైన కార్మికుల గురించి వారి కాంట్రాక్టర్‌తో మాట్లాడండి.', 'సమస్యలు (సైట్ బయట పంచ్, సెల్ఫీ లేకపోవడం) వర్క్‌ఫోర్స్ సూపర్‌వైజర్ కోసం హాజరు అసాధారణతల్లో కనిపిస్తాయి.'],
    },
  },
  regularise: {
    route: '/att/regularisation',
    title: { en: 'Correct a missed punch (regularisation)', hi: 'छूटा पंच ठीक करें (नियमितीकरण)', te: 'తప్పిన పంచ్ సరిచేయండి (క్రమబద్ధీకరణ)' },
    steps: {
      en: ['Open Regularisation Request for a worker who forgot to punch or whose phone failed.', 'Choose the worker and the day, enter the real in and out times and the reason.', 'Submit; it goes for approval and the day is corrected once approved.', 'A locked month cannot be changed: a later correction is paid as arrears.'],
      hi: ['जो मज़दूर पंच भूल गया या जिसका फ़ोन बंद था, उसके लिए नियमितीकरण अनुरोध खोलें।', 'मज़दूर और दिन चुनें, असली आने-जाने का समय और कारण भरें।', 'सबमिट करें; यह स्वीकृति के लिए जाता है और स्वीकृत होने पर दिन ठीक हो जाता है।', 'बंद (लॉक) महीना नहीं बदलता: बाद का सुधार बकाया के रूप में दिया जाता है।'],
      te: ['పంచ్ మర్చిపోయిన లేదా ఫోన్ పని చేయని కార్మికుడి కోసం క్రమబద్ధీకరణ అభ్యర్థన తెరవండి.', 'కార్మికుడు, రోజు ఎంచుకుని నిజమైన రాక-పోక సమయాలు, కారణం నమోదు చేయండి.', 'సమర్పించండి; ఇది ఆమోదానికి వెళ్తుంది, ఆమోదం తర్వాత ఆ రోజు సరిదిద్దబడుతుంది.', 'లాక్ చేసిన నెల మారదు: తర్వాతి సవరణ బకాయిగా చెల్లించబడుతుంది.'],
    },
  },
  overtime: {
    route: '/att/overtime',
    title: { en: 'Ask for overtime', hi: 'ओवरटाइम माँगें', te: 'ఓవర్‌టైమ్ కోరండి' },
    steps: {
      en: ['Open Overtime Request before the extra hours are worked, or the same day.', 'Choose the crew or the workers, the hours and the work it is for.', 'Submit; the overtime is paid only once it is approved.'],
      hi: ['अतिरिक्त घंटे काम करने से पहले या उसी दिन ओवरटाइम अनुरोध खोलें।', 'टीम या मज़दूर, घंटे और किस काम के लिए, चुनें।', 'सबमिट करें; ओवरटाइम स्वीकृत होने पर ही दिया जाता है।'],
      te: ['అదనపు గంటలు పని చేసే ముందు లేదా అదే రోజు ఓవర్‌టైమ్ అభ్యర్థన తెరవండి.', 'బృందం లేదా కార్మికులు, గంటలు, ఏ పని కోసమో ఎంచుకోండి.', 'సమర్పించండి; ఆమోదించిన తర్వాతే ఓవర్‌టైమ్ చెల్లిస్తారు.'],
    },
  },
  weekly: {
    route: '/plan/weekly',
    title: { en: 'See the week\'s work plan', hi: 'सप्ताह की कार्य योजना देखें', te: 'వారపు పని ప్రణాళిక చూడండి' },
    steps: {
      en: ['Open Weekly Work Plan at the start of the week.', 'Find your crew\'s activities and the days they are planned.', 'Tell the site engineer at once if people, tools or material are short for a planned activity.'],
      hi: ['सप्ताह की शुरुआत में साप्ताहिक कार्य योजना खोलें।', 'अपनी टीम की गतिविधियाँ और उनके नियोजित दिन देखें।', 'किसी नियोजित गतिविधि के लिए लोग, औज़ार या सामग्री कम हों तो तुरंत साइट इंजीनियर को बताएँ।'],
      te: ['వారం ప్రారంభంలో వారపు పని ప్రణాళిక తెరవండి.', 'మీ బృందం కార్యకలాపాలు, అవి ప్రణాళిక చేసిన రోజులు చూడండి.', 'ప్రణాళిక చేసిన పనికి మనుషులు, పనిముట్లు లేదా సామగ్రి తక్కువైతే వెంటనే సైట్ ఇంజనీర్‌కు చెప్పండి.'],
    },
  },
  gate: {
    route: '/inv/gate-entry',
    title: { en: 'Record a vehicle at the gate', hi: 'गेट पर वाहन दर्ज करें', te: 'గేట్ వద్ద వాహనాన్ని నమోదు చేయండి' },
    steps: {
      en: ['Open Gate Entry when a supply vehicle arrives.', 'Enter the vehicle number, the supplier, the challan or invoice number and the purchase order.', 'Take a photo of the challan and of the load.', 'Save; the entry is then used to make the goods receipt (GRN).'],
      hi: ['सप्लाई वाहन आने पर गेट एंट्री खोलें।', 'वाहन नंबर, सप्लायर, चालान या इनवॉइस नंबर और परचेज़ ऑर्डर भरें।', 'चालान और माल की फ़ोटो लें।', 'सेव करें; इसी एंट्री से माल प्राप्ति (GRN) बनती है।'],
      te: ['సరఫరా వాహనం వచ్చినప్పుడు గేట్ ఎంట్రీ తెరవండి.', 'వాహన సంఖ్య, సరఫరాదారు, చలాన్ లేదా ఇన్‌వాయిస్ సంఖ్య, పర్చేజ్ ఆర్డర్ నమోదు చేయండి.', 'చలాన్, సరుకు ఫోటోలు తీయండి.', 'సేవ్ చేయండి; ఈ ఎంట్రీతో సరుకు స్వీకరణ (GRN) తయారవుతుంది.'],
    },
  },
  grn: {
    route: '/inv/grn-new',
    title: { en: 'Receive goods (GRN)', hi: 'माल प्राप्त करें (GRN)', te: 'సరుకు స్వీకరించండి (GRN)' },
    steps: {
      en: ['Open Create GRN from the gate entry of the vehicle.', 'For each item, count or weigh what arrived and enter the accepted quantity; note any damage or shortage.', 'Choose the store and bin it goes to.', 'Submit; the stock goes up and the purchase order shows what is still to come.'],
      hi: ['वाहन की गेट एंट्री से GRN बनाएँ खोलें।', 'हर आइटम के लिए जो आया उसे गिनें या तौलें और स्वीकृत मात्रा भरें; टूट-फूट या कमी लिखें।', 'स्टोर और बिन चुनें जहाँ यह रखा जाएगा।', 'सबमिट करें; स्टॉक बढ़ता है और परचेज़ ऑर्डर बताता है कि क्या आना बाकी है।'],
      te: ['వాహనం గేట్ ఎంట్రీ నుండి GRN సృష్టించు తెరవండి.', 'ప్రతి వస్తువుకు వచ్చినదాన్ని లెక్కించి లేదా తూకం వేసి అంగీకరించిన పరిమాణం నమోదు చేయండి; దెబ్బతిన్నవి లేదా తక్కువైనవి రాయండి.', 'అది వెళ్లే స్టోర్, బిన్ ఎంచుకోండి.', 'సమర్పించండి; స్టాక్ పెరుగుతుంది, పర్చేజ్ ఆర్డర్ ఇంకా రావలసినది చూపిస్తుంది.'],
    },
    video: 'grn',
  },
  issue: {
    route: '/inv/issue-new',
    title: { en: 'Issue material to the site', hi: 'साइट को सामग्री जारी करें', te: 'సైట్‌కు సామగ్రి జారీ చేయండి' },
    steps: {
      en: ['Open Issue Material against an approved material request.', 'Enter the quantity handed over for each item and the work item or location it is for.', 'The person who receives it acknowledges on the phone.', 'Submit; the stock goes down and the cost goes to the work.'],
      hi: ['स्वीकृत मटेरियल रिक्वेस्ट के सामने सामग्री जारी करें खोलें।', 'हर आइटम की दी गई मात्रा और किस कार्य मद या स्थान के लिए, भरें।', 'लेने वाला व्यक्ति फ़ोन पर पावती देता है।', 'सबमिट करें; स्टॉक घटता है और लागत उस काम में जाती है।'],
      te: ['ఆమోదించిన మెటీరియల్ రిక్వెస్ట్‌కు ఎదురుగా సామగ్రి జారీ తెరవండి.', 'ప్రతి వస్తువుకు ఇచ్చిన పరిమాణం, ఏ పని అంశం లేదా ప్రదేశం కోసమో నమోదు చేయండి.', 'తీసుకున్న వ్యక్తి ఫోన్‌లో రసీదు ఇస్తారు.', 'సమర్పించండి; స్టాక్ తగ్గుతుంది, ఖర్చు ఆ పనికి వెళ్తుంది.'],
    },
    video: 'issue',
  },
  returns: {
    route: '/inv/site-returns',
    title: { en: 'Take back unused material', hi: 'बची हुई सामग्री वापस लें', te: 'వాడని సామగ్రిని తిరిగి తీసుకోండి' },
    steps: {
      en: ['Open Site Returns when material comes back from the work front.', 'Choose the original issue, enter the quantity returned and its condition.', 'Submit; usable material goes back into stock, damaged material is recorded as such.'],
      hi: ['कार्य स्थल से सामग्री लौटने पर साइट रिटर्न खोलें।', 'मूल जारी चुनें, लौटाई गई मात्रा और उसकी हालत भरें।', 'सबमिट करें; उपयोग योग्य सामग्री स्टॉक में लौटती है, खराब सामग्री उसी रूप में दर्ज होती है।'],
      te: ['పని ప్రదేశం నుండి సామగ్రి తిరిగి వచ్చినప్పుడు సైట్ రిటర్న్స్ తెరవండి.', 'అసలు జారీని ఎంచుకుని, తిరిగి వచ్చిన పరిమాణం, దాని స్థితి నమోదు చేయండి.', 'సమర్పించండి; వాడదగిన సామగ్రి స్టాక్‌కు తిరిగి వెళ్తుంది, పాడైనది అలాగే నమోదవుతుంది.'],
    },
  },
  count: {
    route: '/inv/blind-count',
    title: { en: 'Count the stock', hi: 'स्टॉक गिनें', te: 'స్టాక్ లెక్కించండి' },
    steps: {
      en: ['Open Blind Count on the day of a count plan.', 'Count each item in its bin and enter the number you see; the system quantity is not shown, so the count is honest.', 'Submit. Differences appear in Count Variance for review.'],
      hi: ['गिनती योजना के दिन ब्लाइंड काउंट खोलें।', 'हर आइटम को उसके बिन में गिनें और जो दिखे वह संख्या भरें; सिस्टम की मात्रा नहीं दिखती, ताकि गिनती ईमानदार रहे।', 'सबमिट करें। अंतर समीक्षा के लिए काउंट वेरिएंस में दिखते हैं।'],
      te: ['లెక్కింపు ప్రణాళిక రోజున బ్లైండ్ కౌంట్ తెరవండి.', 'ప్రతి వస్తువును దాని బిన్‌లో లెక్కించి మీరు చూసిన సంఖ్య నమోదు చేయండి; సిస్టమ్ పరిమాణం కనిపించదు, కాబట్టి లెక్క నిజాయితీగా ఉంటుంది.', 'సమర్పించండి. తేడాలు సమీక్ష కోసం కౌంట్ వేరియన్స్‌లో కనిపిస్తాయి.'],
    },
  },
};

export const ROLES = Object.freeze([
  { code: 'SE', name: { en: 'Site Engineer', hi: 'साइट इंजीनियर', te: 'సైట్ ఇంజనీర్' }, tasks: ['start', 'dpr', 'mr', 'ir', 'rfi', 'hindrance', 'punch', 'sync'] },
  { code: 'CSUP', name: { en: 'Supervisor (Civil Supervisor)', hi: 'सुपरवाइज़र (सिविल सुपरवाइज़र)', te: 'సూపర్‌వైజర్ (సివిల్ సూపర్‌వైజర్)' }, tasks: ['start', 'dailyplan', 'wa', 'dpr', 'hindrance', 'punch', 'sync'] },
  { code: 'WSUP', name: { en: 'Foreman (Workforce Supervisor)', hi: 'फ़ोरमैन (वर्कफ़ोर्स सुपरवाइज़र)', te: 'ఫోర్‌మన్ (వర్క్‌ఫోర్స్ సూపర్‌వైజర్)' }, tasks: ['start', 'crewpunch', 'today', 'regularise', 'overtime', 'weekly', 'punch', 'sync'] },
  { code: 'SK', name: { en: 'Store Keeper', hi: 'स्टोरकीपर', te: 'స్టోర్‌కీపర్' }, tasks: ['start', 'gate', 'grn', 'issue', 'returns', 'count', 'punch', 'sync'] },
]);

/** The guide tasks done on a page (for "Guide for this page" in the Help panel). */
export const tasksForRoute = (route) => Object.entries(TASKS).filter(([, t]) => t.route === route).map(([id, t]) => ({ id, ...t }));
/** A text in the person's language, English when that language is missing. */
export const inLang = (text, lang) => text?.[lang] ?? text?.en ?? '';
