// PACK-36: the fixed words of the A4 print layouts of the purchase order, the client RA bill and the payslip, in English, Hindi and Telugu
// (the daily progress report uses the labels of its share, site/dpr-share.js). The facts printed under them are as entered.
import { z } from 'zod';
import { parse } from '../validation/index.js';

export const PRINT_LANGS = ['en', 'hi', 'te'];
/** The query of an A4 print: the language of its words. */
export const parsePrintA4Q = (q) => parse(z.object({ lang: z.enum(['en', 'hi', 'te']).default('en') }).strict(), q ?? {});
const P = {
  en: {
    po: { title: 'Purchase order', amendment: 'Amendment', vendor: 'Vendor', project: 'Project', deliverTo: 'Deliver to', payment: 'Payment', priceBasis: 'Price basis', item: 'Item', qty: 'Quantity', unit: 'Unit', rate: 'Rate', disc: 'Disc %', gst: 'GST %', amount: 'Amount', due: 'Delivery', basic: 'Basic value', freight: 'Freight', tax: 'GST', total: 'Total', advance: 'advance', credit: 'credit', days: 'days', ld: 'Late delivery', warranty: 'Warranty', docs: 'Documents required', prepared: 'Prepared by', approved: 'Approved by' },
    bill: { title: 'Running account bill', project: 'Project', contract: 'Contract', period: 'Period', to: 'to', client: 'Client', sl: 'Sl', item: 'Item', description: 'Description', unit: 'Unit', rate: 'Rate', prev: 'Previous qty', cur: 'This bill qty', cum: 'Up to date qty', curAmt: 'This bill amount', cumAmt: 'Up to date amount', work: 'Value of work done this bill', escalation: 'Escalation (price variation)', gst: 'GST', secured: 'Add: secured advance on materials at site', less: 'Less', net: 'Net payable', prepared: 'Prepared by', checked: 'Checked by', certified: 'Certified by' },
    slip: { title: 'Payslip', employee: 'Employee', code: 'Employee code', designation: 'Designation', department: 'Department', month: 'Month', daysPaid: 'Days paid', pan: 'PAN', bank: 'Bank account', earnings: 'Earnings', deductions: 'Deductions', amount: 'Amount', totalEarnings: 'Total earnings', totalDeductions: 'Total deductions', net: 'Net pay', note: 'This is a computer-generated payslip.' },
  },
  hi: {
    po: { title: 'क्रय आदेश', amendment: 'संशोधन', vendor: 'विक्रेता', project: 'परियोजना', deliverTo: 'सुपुर्दगी स्थान', payment: 'भुगतान', priceBasis: 'मूल्य आधार', item: 'सामग्री', qty: 'मात्रा', unit: 'इकाई', rate: 'दर', disc: 'छूट %', gst: 'जीएसटी %', amount: 'राशि', due: 'सुपुर्दगी', basic: 'मूल मूल्य', freight: 'भाड़ा', tax: 'जीएसटी', total: 'कुल', advance: 'अग्रिम', credit: 'उधार', days: 'दिन', ld: 'देरी से सुपुर्दगी', warranty: 'वारंटी', docs: 'आवश्यक दस्तावेज़', prepared: 'तैयारकर्ता', approved: 'स्वीकृतकर्ता' },
    bill: { title: 'चालू खाता बिल', project: 'परियोजना', contract: 'अनुबंध', period: 'अवधि', to: 'से', client: 'ग्राहक', sl: 'क्र.', item: 'मद', description: 'विवरण', unit: 'इकाई', rate: 'दर', prev: 'पिछली मात्रा', cur: 'इस बिल की मात्रा', cum: 'अब तक की मात्रा', curAmt: 'इस बिल की राशि', cumAmt: 'अब तक की राशि', work: 'इस बिल में किए गए कार्य का मूल्य', escalation: 'मूल्य वृद्धि', gst: 'जीएसटी', secured: 'जोड़ें: साइट पर सामग्री पर सुरक्षित अग्रिम', less: 'घटाएँ', net: 'शुद्ध देय', prepared: 'तैयारकर्ता', checked: 'जाँचकर्ता', certified: 'प्रमाणकर्ता' },
    slip: { title: 'वेतन पर्ची', employee: 'कर्मचारी', code: 'कर्मचारी कोड', designation: 'पदनाम', department: 'विभाग', month: 'माह', daysPaid: 'भुगतान दिवस', pan: 'पैन', bank: 'बैंक खाता', earnings: 'आय', deductions: 'कटौतियाँ', amount: 'राशि', totalEarnings: 'कुल आय', totalDeductions: 'कुल कटौती', net: 'शुद्ध वेतन', note: 'यह कंप्यूटर द्वारा बनाई गई वेतन पर्ची है।' },
  },
  te: {
    po: { title: 'కొనుగోలు ఆర్డర్', amendment: 'సవరణ', vendor: 'విక్రేత', project: 'ప్రాజెక్ట్', deliverTo: 'డెలివరీ చిరునామా', payment: 'చెల్లింపు', priceBasis: 'ధర ఆధారం', item: 'వస్తువు', qty: 'పరిమాణం', unit: 'యూనిట్', rate: 'ధర', disc: 'తగ్గింపు %', gst: 'జీఎస్టీ %', amount: 'మొత్తం', due: 'డెలివరీ', basic: 'మూల విలువ', freight: 'రవాణా ఛార్జీ', tax: 'జీఎస్టీ', total: 'మొత్తం', advance: 'అడ్వాన్స్', credit: 'క్రెడిట్', days: 'రోజులు', ld: 'ఆలస్య డెలివరీ', warranty: 'వారంటీ', docs: 'కావలసిన పత్రాలు', prepared: 'తయారుచేసినవారు', approved: 'ఆమోదించినవారు' },
    bill: { title: 'రన్నింగ్ అకౌంట్ బిల్లు', project: 'ప్రాజెక్ట్', contract: 'ఒప్పందం', period: 'కాలం', to: 'నుండి', client: 'క్లయింట్', sl: 'క్ర.సం.', item: 'అంశం', description: 'వివరణ', unit: 'యూనిట్', rate: 'ధర', prev: 'గత పరిమాణం', cur: 'ఈ బిల్లు పరిమాణం', cum: 'ఇప్పటివరకు పరిమాణం', curAmt: 'ఈ బిల్లు మొత్తం', cumAmt: 'ఇప్పటివరకు మొత్తం', work: 'ఈ బిల్లులో చేసిన పని విలువ', escalation: 'ధర పెరుగుదల', gst: 'జీఎస్టీ', secured: 'కలపండి: సైట్‌లోని సామగ్రిపై సెక్యూర్డ్ అడ్వాన్స్', less: 'తీసివేయండి', net: 'చెల్లించవలసిన నికర మొత్తం', prepared: 'తయారుచేసినవారు', checked: 'తనిఖీ చేసినవారు', certified: 'ధృవీకరించినవారు' },
    slip: { title: 'జీతం స్లిప్', employee: 'ఉద్యోగి', code: 'ఉద్యోగి కోడ్', designation: 'హోదా', department: 'విభాగం', month: 'నెల', daysPaid: 'చెల్లించిన రోజులు', pan: 'పాన్', bank: 'బ్యాంక్ ఖాతా', earnings: 'ఆదాయాలు', deductions: 'తగ్గింపులు', amount: 'మొత్తం', totalEarnings: 'మొత్తం ఆదాయం', totalDeductions: 'మొత్తం తగ్గింపులు', net: 'నికర జీతం', note: 'ఇది కంప్యూటర్ ద్వారా తయారైన జీతం స్లిప్.' },
  },
};
/** The words of a document in a language (English when the language is not one of the three). */
export const printLabels = (doc, lang) => (P[lang] ?? P.en)[doc];
