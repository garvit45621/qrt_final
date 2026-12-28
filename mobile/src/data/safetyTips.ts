export type TipLanguage = 'en' | 'hi' | 'kn';

export interface SafetyTip {
  id: string;
  title: string;
  body: string;
}

export const LANGUAGE_LABELS: Record<TipLanguage, string> = {
  en: 'English',
  hi: 'हिन्दी',
  kn: 'ಕನ್ನಡ',
};

export const SAFETY_TIPS: Record<TipLanguage, SafetyTip[]> = {
  en: [
    {
      id: 'tip_1',
      title: 'Use Well-Lit Campus Paths',
      body: 'After 7 PM, prefer main lit walkways and avoid shortcuts behind unlit blocks.',
    },
    {
      id: 'tip_2',
      title: 'Share Live Location Early',
      body: 'If you feel unsafe while walking back to your hostel, tap SOS or message a trusted contact.',
    },
    {
      id: 'tip_3',
      title: 'Keep Offline Contacts Ready',
      body: 'Add at least 2 trusted contacts so Suraksha can prepare an emergency SMS even without internet.',
    },
  ],
  hi: [
    {
      id: 'tip_1',
      title: 'रोशनी वाले रास्तों का उपयोग करें',
      body: 'शाम 7 बजे के बाद मुख्य रोशनी वाले रास्तों से चलें और अंधेरे शॉर्टकट से बचें।',
    },
    {
      id: 'tip_2',
      title: 'लाइव लोकेशन साझा करें',
      body: 'हॉस्टल लौटते समय असुरक्षित महसूस होने पर तुरंत SOS दबाएं या विश्वसनीय संपर्क को सूचित करें।',
    },
    {
      id: 'tip_3',
      title: 'ऑफ़लाइन संपर्क तैयार रखें',
      body: 'कम से कम 2 विश्वसनीय संपर्क जोड़ें ताकि इंटरनेट न होने पर भी SMS भेजा जा सके।',
    },
  ],
  kn: [
    {
      id: 'tip_1',
      title: 'ಬೆಳಕಿರುವ ಮಾರ್ಗಗಳನ್ನು ಬಳಸಿ',
      body: 'ಸಂಜೆ 7 ಗಂಟೆಯ ನಂತರ ಮುಖ್ಯ ಬೆಳಕಿರುವ ದಾರಿಗಳಲ್ಲಿ ನಡೆಯಿರಿ ಮತ್ತು ಕತ್ತಲೆಯ ಶಾರ್ಟ್‌ಕಟ್‌ಗಳನ್ನು ತಪ್ಪಿಸಿ.',
    },
    {
      id: 'tip_2',
      title: 'ಲೈವ್ ಲೊಕೇಶನ್ ಹಂಚಿಕೊಳ್ಳಿ',
      body: 'ಹಾಸ್ಟೆಲ್‌ಗೆ ಹಿಂತಿರುಗುವಾಗ ಅಸುರಕ್ಷಿತವೆನಿಸಿದರೆ ತಕ್ಷಣ SOS ಒತ್ತಿ ಅಥವಾ ನಂಬಿಕಸ್ಥರಿಗೆ ತಿಳಿಸಿ.',
    },
    {
      id: 'tip_3',
      title: 'ಆಫ್‌ಲೈನ್ ಸಂಪರ್ಕಗಳನ್ನು ಸಿದ್ಧವಾಗಿಡಿ',
      body: 'ಇಂಟರ್ನೆಟ್ ಇಲ್ಲದಿದ್ದರೂ ತುರ್ತು SMS ಕಳುಹಿಸಲು ಕನಿಷ್ಠ 2 ನಂಬಿಕಸ್ಥ ಸಂಪರ್ಕಗಳನ್ನು ಸೇರಿಸಿ.',
    },
  ],
};
