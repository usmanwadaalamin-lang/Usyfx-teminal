import { AcademySpotItem, CourseItem, SignalItem } from '../types';

export const STARTER_COURSES: CourseItem[] = [
  {
    id: 'course-forex-intro',
    title: 'Forex Foundations & Pips Explained',
    titleHa: 'Tushen Kasuwancin Forex da Lissafin Pips',
    description:
      'Learn how currency pairs work, what a pip and spread mean, and how Nigerian traders start safely on demo.',
    descriptionHa:
      'Koyi yadda currencies ke aiki, ma’anar pip da spread, da yadda dalibai ke fara koyo akan asusun demo.',
    category: 'basics',
    level: 'beginner',
    youtubeId: 'p7HKvqRI_Bo',
    duration: '14m',
    isVIP: false,
    order: 1,
    published: true,
  },
  {
    id: 'course-candlesticks',
    title: 'Candlestick Price Action & Market Structure',
    titleHa: 'Karanta Jadawalin Kyandir da Tsarin Kasuwa',
    description:
      'Read bullish and bearish engulfing candles, swing highs, swing lows, and trend continuations on H1 and H4.',
    descriptionHa:
      'Fahimci alamomin kyandir na tashi da sauka, inda kasuwa ke juyawa, da yadda ake bin trend.',
    category: 'technical',
    level: 'beginner',
    youtubeId: 'C3KRwfj9F8Q',
    duration: '22m',
    isVIP: false,
    order: 2,
    published: true,
  },
  {
    id: 'course-risk-mgmt',
    title: '1% Risk Management & Lot Size Formula',
    titleHa: 'Dokar Kiyaye Asara (1% Risk) da Lot Size',
    description:
      'Protect your capital with strict stop-loss placement and exact position sizing for $50 to $10,000 accounts.',
    descriptionHa:
      'Kare jarinka ta hanyar sanya Stop Loss da lissafin lot size daidai da karfin asusunka.',
    category: 'risk',
    level: 'intermediate',
    youtubeId: 'hN2M2rS3K2w',
    duration: '18m',
    isVIP: false,
    order: 3,
    published: true,
  },
  {
    id: 'course-vip-smc',
    title: 'VIP Smart Money Liquidity & London Killzone',
    titleHa: 'Dabarun VIP na Smart Money da Lokacin London',
    description:
      'Institutional liquidity sweeps, fair value gaps, and high-probability XAU/USD & EUR/USD setups.',
    descriptionHa:
      'Koyi inda manyan bankuna ke tara oda, Fair Value Gaps, da lokutan ciniki mafi kyau.',
    category: 'vip_strategy',
    level: 'pro',
    youtubeId: 't7H_fP9j7G0',
    duration: '34m',
    isVIP: true,
    order: 4,
    published: true,
  },
];

export const STARTER_SIGNALS: SignalItem[] = [
  {
    id: 'sig-eurusd-h1',
    pair: 'EUR/USD',
    direction: 'BUY',
    entryPrice: 1.0835,
    stopLoss: 1.0805,
    takeProfit: 1.0905,
    timeframe: '1H',
    analysis:
      'Educational setup: Price swept Asian session lows and reclaimed the H1 demand zone with bullish momentum.',
    analysisHa:
      'Nazari don koyo: Farashi ya sauka kasa kadan sannan ya dawo sama da karfi daga yankin demand na H1.',
    isVIP: false,
    status: 'active',
    published: true,
  },
  {
    id: 'sig-xauusd-h4',
    pair: 'XAU/USD',
    direction: 'BUY',
    entryPrice: 2636.0,
    stopLoss: 2624.0,
    takeProfit: 2665.0,
    timeframe: '4H',
    analysis:
      'VIP Gold structure review: Higher-low continuation above key institutional support before NY session.',
    analysisHa:
      'Nazarin Zinari na VIP: Alamar ci gaba da tashi a saman goyon baya mai karfi kafin bude kasuwar New York.',
    isVIP: true,
    status: 'active',
    published: true,
  },
];

export const STARTER_SPOTS: AcademySpotItem[] = [
  {
    id: 'hub-kano',
    name: 'Usy FX Academy — Kano Flagship Hub',
    city: 'Kano',
    address: 'Zoo Road, Tarauni District, Kano',
    lat: 11.9764,
    lng: 8.5364,
    schedule: 'Mon – Sat · 10:00 AM – 4:00 PM WAT',
    published: true,
  },
  {
    id: 'hub-abuja',
    name: 'Usy FX Academy — Abuja Study Desk',
    city: 'Abuja',
    address: 'Aminu Kano Crescent, Wuse II, Abuja',
    lat: 9.0765,
    lng: 7.4796,
    schedule: 'Wed & Sat · 11:00 AM – 3:00 PM WAT',
    published: true,
  },
  {
    id: 'hub-lagos',
    name: 'Usy FX Academy — Lagos Meetup Lounge',
    city: 'Lagos',
    address: 'Allen Avenue, Ikeja, Lagos',
    lat: 6.6018,
    lng: 3.3515,
    schedule: 'Fri – Sat · 12:00 PM – 4:00 PM WAT',
    published: true,
  },
];
