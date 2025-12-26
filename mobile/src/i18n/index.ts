/**
 * i18n Configuration
 * Multi-language support for English, Hindi, and regional language
 */

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './translations/en.json';
import hi from './translations/hi.json';
import regional from './translations/regional.json';

i18n
    .use(initReactI18next)
    .init({
        compatibilityJSON: 'v3',
        resources: {
            en: { translation: en },
            hi: { translation: hi },
            regional: { translation: regional }
        },
        lng: 'hi', // Default to Hindi for India-first approach
        fallbackLng: 'en',
        interpolation: {
            escapeValue: false
        }
    });

export default i18n;
