// English and Hindi labels of the sign-in screen (part 02.01): field users sign in here, so it is the one page that is translated first.
// Each language is offered in its own words, whatever language the screen is in, so the way back is always readable (P758).
export const LANGUAGE_NAMES = { en: 'English', hi: 'हिन्दी' };

export const STRINGS = {
  en: {
    language: 'Language', title: 'Sign in', subtitle: 'Construction ERP', username: 'Username, email or mobile', password: 'Password', remember: 'Remember this device for 30 days', signIn: 'Sign in', // secret-scan:allow label text, not a credential
    forgot: 'Forgot password?', back: 'Back', continue: 'Continue', captcha: 'Answer to continue', mfaTitle: 'Second step', mfaHelp: 'Enter the 6-digit code from your authenticator app.', code: 'Code', verify: 'Verify',
    useBackup: 'Use a backup code', useApp: 'Use the authenticator app', sendCode: 'Send a code to my phone', codeSent: 'A code has been sent.', backupCode: 'Backup code',
    enrolTitle: 'Set up your authenticator', enrolHelp: 'Your role needs a second step. Scan the picture with an authenticator app (Google Authenticator, Microsoft Authenticator, Authy), or type the key. Then enter the code it shows.',
    manualKey: 'Key to type by hand', backupTitle: 'Save your backup codes', backupHelp: 'Each code works once if you lose your phone. They are not shown again.', savedCodes: 'I have saved these codes',
    newPassword: 'New password', passwordTitle: 'Choose a new password', setPassword: 'Set password', resetTitle: 'Reset password', sendReset: 'Send reset code', resetCode: 'Reset code from your email', reset: 'Reset password',
    resetSent: 'If that account exists, a reset code has been sent to its email address.', pinTitle: 'Unlock with PIN', pin: 'PIN', unlock: 'Unlock', usePassword: 'Sign in with password instead', signedOut: 'You were signed out. Sign in again to go back to the page you were on.',
    youSignedOut: 'You signed out.', passwordChanged: 'Password changed. Sign in with the new one.', signingIn: 'Signing in…', working: 'Please wait…',
    missing: '{field} is needed.', tooShort: '{field} needs at least {n} characters.', pinForm: '{field} is 4 to 8 digits.',
  },
  hi: {
    language: 'भाषा', title: 'साइन इन करें', subtitle: 'कंस्ट्रक्शन ERP', username: 'यूज़रनेम, ईमेल या मोबाइल', password: 'पासवर्ड', remember: 'इस डिवाइस को 30 दिन याद रखें', signIn: 'साइन इन',
    forgot: 'पासवर्ड भूल गए?', back: 'वापस', continue: 'आगे बढ़ें', captcha: 'आगे बढ़ने के लिए उत्तर दें', mfaTitle: 'दूसरा चरण', mfaHelp: 'अपने ऑथेंटिकेटर ऐप का 6 अंकों का कोड डालें।', code: 'कोड', verify: 'सत्यापित करें',
    useBackup: 'बैकअप कोड इस्तेमाल करें', useApp: 'ऑथेंटिकेटर ऐप इस्तेमाल करें', sendCode: 'मेरे फ़ोन पर कोड भेजें', codeSent: 'कोड भेज दिया गया है।', backupCode: 'बैकअप कोड',
    enrolTitle: 'अपना ऑथेंटिकेटर सेट करें', enrolHelp: 'आपकी भूमिका के लिए दूसरा चरण ज़रूरी है। ऑथेंटिकेटर ऐप से तस्वीर स्कैन करें या कुंजी हाथ से डालें, फिर ऐप में दिखा कोड डालें।',
    manualKey: 'हाथ से डालने की कुंजी', backupTitle: 'अपने बैकअप कोड सुरक्षित रखें', backupHelp: 'फ़ोन खो जाने पर हर कोड एक बार चलता है। ये दोबारा नहीं दिखाए जाएंगे।', savedCodes: 'मैंने ये कोड सुरक्षित रख लिए हैं',
    newPassword: 'नया पासवर्ड', passwordTitle: 'नया पासवर्ड चुनें', setPassword: 'पासवर्ड सेट करें', resetTitle: 'पासवर्ड रीसेट करें', sendReset: 'रीसेट कोड भेजें', resetCode: 'ईमेल में मिला रीसेट कोड', reset: 'पासवर्ड रीसेट करें',
    resetSent: 'अगर यह खाता मौजूद है तो उसके ईमेल पर रीसेट कोड भेज दिया गया है।', pinTitle: 'पिन से खोलें', pin: 'पिन', unlock: 'खोलें', usePassword: 'पासवर्ड से साइन इन करें', signedOut: 'आप साइन आउट हो गए। फिर से साइन इन करें, आप उसी पेज पर लौटेंगे जहाँ आप थे।',
    youSignedOut: 'आपने साइन आउट किया।', passwordChanged: 'पासवर्ड बदल गया। अब साइन इन करें।', signingIn: 'साइन इन हो रहा है…', working: 'कृपया रुकें…',
    missing: '{field} भरें।', tooShort: '{field} में कम से कम {n} अक्षर होने चाहिए।', pinForm: '{field} में 4 से 8 अंक होने चाहिए।',
  },
};
