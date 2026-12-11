"use client";

import Link from 'next/link';
import { ArrowLeft, CheckCircle } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Card } from '@/components/ui/card';
import { useState } from 'react';

const STRINGS: Record<string, Record<string, string>> = {
  English: {
    overview: 'Overview',
    overviewDetail: "Offline mode lets Manas use models running on your machine via Ollama. Follow the steps below to enable it and allow the browser to connect.",
    install: '1. Install Ollama',
    startCors: '2. Start Ollama with CORS',
    startCorsDetail: 'Set the OLLAMA_ORIGINS environment variable to allow Manas origins, then start Ollama.',
    verify: '3. Verify Ollama is reachable',
    choose: '4. Choose the Offline Model in Settings',
    final: 'Once Ollama is running and allowed origins are set, return to Manas and switch to Offline mode. The app will detect local Ollama and allow chatting with local models.',
    learnMore: 'Learn more',
  },
  Kannada: {
    overview: 'ಸಾರಾಂಶ',
    overviewDetail: 'ಆಫ್‌ಲೈನ್ ಮೋಡ್ ನಿಮ್ಮ ಯಂತ್ರದಲ್ಲಿ ಓಲಾಮಾ ಮೂಲಕ ಚಲಾಯಿಸುವ ಮಾದರಿಗಳನ್ನು Manas ಬಳಸಲು ಅನುಮತಿಸುತ್ತದೆ. ಸಕ್ರಿಯಗೊಳಿಸಲು ಕೆಳಗಿನ ಹಂತಗಳನ್ನು ಅನುಸರಿಸಿ.',
    install: '1. Ollama ಅನ್ನು ಸ್ಥಾಪಿಸಿ',
    startCors: '2. CORS ಸಹಿತ Ollama ಪ್ರಾರಂಭಿಸಿ',
    startCorsDetail: 'Manas ಮೂಲಗಳನ್ನು ಅನುಮತಿಸಲು OLLAMA_ORIGINS ಪರಿಸರ ಚರವನ್ನು ಸೆಟ್ ಮಾಡಿ, ನಂತರ Ollama ಪ್ರಾರಂಭಿಸಿ.',
    verify: '3. Ollama ತಲುಪಬಹುದೇ ಎಂದು ಪರಿಶೀಲಿಸಿ',
    choose: '4. ಸೆಟ್ಟಿಂಗ್ಸ್‌ನಲ್ಲಿ Offline ಮಾದರಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ',
    final: 'Ollama ಚಾಲನೆ ಮತ್ತು origins ಅನುಮತಿಸಿದ ನಂತರ Manas‌ಗೆ ಮರಳಿ Offline ಮೋಡ್ ಸಕ್ರಿಯಗೊಳಿಸಿ.',
    learnMore: 'ಇನ್ನಷ್ಟು ತಿಳಿಯಿರಿ',
  },
  Telugu: {
    overview: 'సంక్షేపం',
    overviewDetail: 'ఆఫ్‌లైన్ మోడ్ మీ మెషిన్‌లో Ollama ద్వారా రన్ అయ్యే మోడల్స్‌ను Manas ఉపయోగించడానికి מאפשרిస్తుంది. ప్రారంభించడానికి క్రింద సూచనలు అనుసరించండి.',
    install: '1. Ollama ఇన్‌స్టాల్ చేయండి',
    startCors: '2. CORS తో Ollama ప్రారంభించండి',
    startCorsDetail: 'Manas ఒరిజిన్స్‌ను అనుమతించడానికి OLLAMA_ORIGINS ఎన్విరాన్‌మెంట్ వేరియబుల్ సెట్ను చేసుకొని Ollama ప్రారంభించండి.',
    verify: '3. Ollama పొందిస్యాబుల్ గా ఉందో నిర్ధారించండి',
    choose: '4. సెట్టింగ్స్‌లో Offline మోడల్ ఎంచుకోండి',
    final: 'Ollama రన్ అయ్యి Origins కి అనుమతి ఇచ్చాక Manasకి తిరిగి Offline మోడ్ ఆన్ చేయండి.',
    learnMore: 'మరింత తెలుసుకోండి',
  },
  Tamil: {
    overview: 'சுருக்கம்',
    overviewDetail: 'ஆஃப்லைன் முறை உங்கள் இயந்திரத்தில் Ollama மூலம் இயங்கும் மாடல்களை Manas பயன்படுத்த அனுமதிக்கிறது. அதை இயக்க கீழுள்ள படிகளைக் பின்பற்றுங்கள்.',
    install: '1. Ollama ஐ நிறுவுங்கள்',
    startCors: '2. CORS உடன் Ollama ஐ தொடங்குங்கள்',
    startCorsDetail: 'Manas origins-ஐ அனுமதிக்க OLLAMA_ORIGINS சுற்றுப்புற மாறியை அமைத்து, பின்னர் Ollama தொடங்கவும்.',
    verify: '3. Ollama அணுகக்கூடியதா என்பதை சரிபார்க்கவும்',
    choose: '4. Settings-இல் Offline மாடலை தேர்ந்தெடுக்கவும்',
    final: 'Ollama இயங்கியும் origins அனுமதிக்கப்பட்டதும் Manas-க்கு திரும்பி Offline முறையை இயக்கு.',
    learnMore: 'மேலும் அறிய',
  },
  Hindi: {
    overview: 'संक्षेप',
    overviewDetail: 'ऑफ़लाइन मोड Manas को आपके कंप्यूटर पर चल रहे Ollama मॉडल का उपयोग करने देता है। इसे सक्षम करने के लिए नीचे दिए गए चरणों का पालन करें।',
    install: '1. Ollama इंस्टॉल करें',
    startCors: '2. CORS के साथ Ollama शुरू करें',
    startCorsDetail: 'Manas origins को अनुमति देने के लिए OLLAMA_ORIGINS पर्यावरण वेरिएबल सेट करें, फिर Ollama शुरू करें।',
    verify: '3. सत्यापित करें कि Ollama पहुँचा योग्य है',
    choose: '4. सेटिंग्स में Offline मॉडल चुनें',
    final: 'एक बार Ollama चलने और origins की अनुमति मिलने के बाद, Manas में वापस जाएँ और Offline मोड चालू करें।',
    learnMore: 'और जानें',
  },
};

export default function OfflineHelpPage() {
  const [locale, setLocale] = useState<string>('English');

  return (
    <section className="mx-auto max-w-4xl px-6 py-12 lg:px-8">
      <Link href="/settings" className="inline-flex items-center gap-2 text-sm font-semibold text-white/80 mb-6">
        <ArrowLeft className="h-4 w-4" /> Back to Settings
      </Link>

      <PageHeader title="Offline Mode: Local Ollama Setup" description="Steps to enable and use the local Ollama models from your browser." />

      <div className="mt-8 grid gap-6">
        <div className="flex items-center justify-end gap-2">
          <label className="text-sm text-white/60">Language</label>
          <select
            className="rounded-md bg-white/[0.03] px-2 py-1 text-sm text-white/80"
            onChange={(e) => setLocale(e.target.value)}
            value={locale}
          >
            <option value="English">English</option>
            <option value="Kannada">ಕನ್ನಡ</option>
            <option value="Telugu">తెలుగు</option>
            <option value="Tamil">தமிழ்</option>
            <option value="Hindi">हिन्दी</option>
          </select>
        </div>

        <Card className="p-6">
          <h3 className="mb-2 text-lg font-semibold text-white">{STRINGS[locale].overview}</h3>
          <p className="text-sm text-white/70">{STRINGS[locale].overviewDetail}</p>
        </Card>

        <Card className="p-6 flex flex-col lg:flex-row lg:items-start gap-6">
          <div className="flex-1">
            <h3 className="mb-3 text-lg font-semibold text-white">{STRINGS[locale].install}</h3>
            <p className="text-sm text-white/70">If you haven&apos;t installed Ollama, follow the instructions at <a className="text-cyan-300 underline" href="https://ollama.ai">ollama.ai</a>.</p>
          </div>
          <div className="w-44 shrink-0">
            <svg viewBox="0 0 120 80" className="w-full" xmlns="http://www.w3.org/2000/svg" role="img" aria-hidden>
              <rect x="6" y="10" rx="6" ry="6" width="108" height="60" fill="#071827" stroke="#083244" />
              <g fill="#10b981">
                <circle cx="30" cy="36" r="3">
                  <animate attributeName="r" values="3;5;3" dur="1.2s" repeatCount="indefinite" />
                </circle>
                <circle cx="60" cy="36" r="3">
                  <animate attributeName="r" values="3;5;3" dur="1.2s" begin="0.2s" repeatCount="indefinite" />
                </circle>
                <circle cx="90" cy="36" r="3">
                  <animate attributeName="r" values="3;5;3" dur="1.2s" begin="0.4s" repeatCount="indefinite" />
                </circle>
              </g>
            </svg>
          </div>
        </Card>

        <Card className="p-6">
          <h3 className="mb-3 text-lg font-semibold text-white">{STRINGS[locale].startCors}</h3>
          <p className="text-sm text-white/70 mb-3">{STRINGS[locale].startCorsDetail}</p>
          <div className="rounded-md bg-[#081018] p-4 font-mono text-sm text-white/80">
            <div className="mb-2"># macOS / Linux</div>
            <div className="whitespace-pre-wrap">export OLLAMA_ORIGINS=&quot;http://localhost:3010,http://127.0.0.1:3010&quot;
ollama serve</div>
          </div>
        </Card>

        <Card className="p-6">
          <h3 className="mb-3 text-lg font-semibold text-white">{STRINGS[locale].verify}</h3>
          <p className="text-sm text-white/70 mb-3">Open this in your browser or run the curl command:</p>
          <div className="rounded-md bg-[#081018] p-4 font-mono text-sm text-white/80">curl http://localhost:11434/api/tags</div>
        </Card>

        <Card className="p-6">
          <h3 className="mb-3 text-lg font-semibold text-white">{STRINGS[locale].choose}</h3>
            <p className="text-sm text-white/70">Open Settings → Runtime Mode → Offline and pick a model under &quot;Local models&quot;. You can also test with the chat composer.</p>
        </Card>

        <Card className="p-6 flex items-center gap-4">
          <CheckCircle className="h-6 w-6 text-emerald-300" />
          <div>
            <p className="text-sm text-white/80">{STRINGS[locale].final}</p>
          </div>
        </Card>
      </div>
    </section>
  );
}
