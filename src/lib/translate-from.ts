import { translationTemplates } from './translation-templates';
const unavailable: Record<string,string> = {
 en:'Translation unavailable. Please retry.',hi:'अनुवाद उपलब्ध नहीं है। कृपया फिर से कोशिश करें।',te:'ఈ భాగానికి అనువాదం ఇంకా అందుబాటులో లేదు.',ta:'இந்தப் பகுதியின் மொழிபெயர்ப்பு இன்னும் கிடைக்கவில்லை.',kn:'ಈ ಭಾಗದ ಅನುವಾದ ಇನ್ನೂ ಲಭ್ಯವಿಲ್ಲ.',ml:'ഈ ഭാഗത്തിന്റെ പരിഭാഷ ഇതുവരെ ലഭ്യമല്ല.',mr:'या भागाचे भाषांतर अद्याप उपलब्ध नाही.',gu:'આ ભાગનો અનુવાદ હજી ઉપલબ્ધ નથી.',bn:'এই অংশের অনুবাদ এখনও পাওয়া যাচ্ছে না।',pa:'ਇਸ ਹਿੱਸੇ ਦਾ ਅਨੁਵਾਦ ਅਜੇ ਉਪਲਬਧ ਨਹੀਂ ਹੈ।',or:'ଏହି ଅଂଶର ଅନୁବାଦ ଏପର୍ଯ୍ୟନ୍ତ ଉପଲବ୍ଧ ନାହିଁ।',
};
export function translateFrom(dictionary: Record<string, string>, language: string, key: string): string {
 if (!key) return '';
 if (dictionary[key]) return dictionary[key];
 for(const {pattern,key:template} of translationTemplates) {
   const match=key.match(pattern);
   if(match && dictionary[template]) return dictionary[template].replace(/\{(\d+)\}/g,(_,i)=>match[Number(i)+1]);
 }
 // Already localized AI text is displayed unchanged; no English fallback in a selected native-language screen.
 if (language==='en' || /[\u0900-\u0D7F]/.test(key)) return key;
 return unavailable[language] || unavailable.en;
}
