// On-board announcements, in the order they are spoken (Marathi, Hindi, English, like the real trains).
// EDIT THE WORDING HERE. Placeholders:
//   {st}    station name (Marathi/Devanagari for mr + hi, English for en)
//   {term}  terminus of this train
//   {side}  door side ('डाव्या' / 'बाईं' / 'left')
//   {lines} other metro lines at an interchange
// Leave a language empty ('') to skip it for that message.
export const ORDER = ['mr', 'hi', 'en'];

export const ANNOUNCE = {
  // after the doors close and the train starts
  next: {
    mr: 'पुढील स्थानक {st}. दरवाजे {side} बाजूला उघडतील.',
    hi: 'अगला स्टेशन {st}. दरवाज़े {side} ओर खुलेंगे.',
    en: 'Next station is {st}. Doors will open on the {side}.',
  },
  // extra sentence appended at interchange stations
  interchange: {
    mr: 'येथे {lines} साठी गाडी बदला.',
    hi: 'यहाँ {lines} के लिए गाड़ी बदलें.',
    en: 'Change here for {lines}.',
  },
  // about 250 m before the platform
  arriving: {
    mr: 'आपण {st} स्थानकावर पोहोचत आहोत.',
    hi: 'हम {st} स्टेशन पहुँच रहे हैं.',
    en: 'We are arriving at {st}.',
  },
  // arriving at the end of the line
  terminus: {
    mr: '{st}. हे या गाडीचे शेवटचे स्थानक आहे. कृपया सर्व प्रवाशांनी गाडीतून उतरावे.',
    hi: '{st}. यह इस गाड़ी का अंतिम स्टेशन है. कृपया सभी यात्री उतर जाएँ.',
    en: '{st}. This is the last station of this train. All passengers are requested to leave the train.',
  },
  // when the doors start closing
  closing: {
    mr: 'कृपया दरवाजांपासून दूर उभे राहा.',
    hi: 'कृपया दरवाज़ों से दूर रहें.',
    en: 'Please stand away from the doors.',
  },
  // when leaving the first station
  departure: {
    mr: 'ही गाडी {term} कडे जाईल.',
    hi: 'यह गाड़ी {term} तक जाएगी.',
    en: 'This train goes to {term}.',
  },
};

export const SIDE = { mr: 'डाव्या', hi: 'बाईं', en: 'left' };
// how other lines are called in each language, for interchange messages
export const LINE_NAMES = {
  purple: { mr: 'पर्पल लाईन', hi: 'पर्पल लाइन', en: 'the Purple Line' },
  aqua: { mr: 'ॲक्वा लाईन', hi: 'एक्वा लाइन', en: 'the Aqua Line' },
  pink: { mr: 'पिंक लाईन', hi: 'पिंक लाइन', en: 'the Pink Line' },
};
