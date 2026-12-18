export type Lang = 'ha' | 'en';

export const DISCLAIMER_TEXT: Record<Lang, string> = {
  ha: 'Don ilimi kawai, ba shawarar kudi ko tabbacin riba ba. Educational purposes only, not financial advice or guaranteed returns.',
  en: 'Educational purposes only, not financial advice or guaranteed returns.',
};

export const UI_COPY: Record<
  Lang,
  {
    brand: string;
    signInGoogle: string;
    signOut: string;
    installApp: string;
    offlineNotice: string;
    tabs: {
      watchlist: string;
      chart: string;
      compete: string;
      community: string;
      menu: string;
    };
    trade: {
      marketsTitle: string;
      chartModeNative: string;
      chartModeTV: string;
      buy: string;
      sell: string;
      lotSize: string;
      stopLoss: string;
      takeProfit: string;
      openPositions: string;
      tradeHistory: string;
      leaderboard: string;
      closeTrade: string;
      resetDemo: string;
      demoEquity: string;
      demoBalance: string;
      noPositions: string;
      signInToTrade: string;
      spread: string;
      tradeSheetBtn: string;
      addLevel: string;
      clearLevels: string;
      aiInsightBtn: string;
    };
    academy: {
      title: string;
      subtitle: string;
      coursesTab: string;
      signalsTab: string;
      hubsTab: string;
      vipLocked: string;
      unlockVip: string;
      watchLesson: string;
      hubsSubtitle: string;
    };
    mentor: {
      title: string;
      subtitle: string;
      placeholder: string;
      send: string;
      voiceStart: string;
      voiceStop: string;
      thinking: string;
      welcome: string;
      prompts: string[];
    };
    community: {
      title: string;
      placeholder: string;
      send: string;
      vipOnlyNotice: string;
      empty: string;
      channels: Record<'general' | 'hausa' | 'setups' | 'vip', string>;
    };
    wallet: {
      title: string;
      ngnWallet: string;
      vipStatus: string;
      vipActive: string;
      vipFree: string;
      topUpTitle: string;
      topUpBtn: string;
      verifyRefPlaceholder: string;
      verifyBtn: string;
      upgradeVipBtn: string;
      vtuTitle: string;
      airtime: string;
      data: string;
      phoneLabel: string;
      amountLabel: string;
      buyVtuBtn: string;
      recentActivity: string;
      adminTitle: string;
    };
    menu: {
      academyItem: string;
      academyDesc: string;
      mentorItem: string;
      mentorDesc: string;
      walletItem: string;
      walletDesc: string;
      backToMenu: string;
    };
  }
> = {
  ha: {
    brand: 'Usy FX Academy',
    signInGoogle: 'Shiga da Google',
    signOut: 'Fita',
    installApp: 'Sanya App',
    offlineNotice: 'Ba a haɗa da intanet ba — ana amfani da bayanan da aka adana.',
    tabs: {
      watchlist: 'Watchlist',
      chart: 'Chart',
      compete: 'Gasa',
      community: 'Al’umma',
      menu: 'Menu',
    },
    trade: {
      marketsTitle: 'Jerin Farashin Kasuwa',
      chartModeNative: 'Usy FX',
      chartModeTV: 'TradingView',
      buy: 'BUY',
      sell: 'SELL',
      lotSize: 'Lot Size',
      stopLoss: 'Stop Loss',
      takeProfit: 'Take Profit',
      openPositions: 'Ododi Masu Aiki',
      tradeHistory: 'Tarihi',
      leaderboard: 'Masu Gasar',
      closeTrade: 'Rufe',
      resetDemo: 'Sake Asusu ($10k)',
      demoEquity: 'Asusun Kasuwa (Live Equity)',
      demoBalance: 'Ma’ajiya',
      noPositions: 'Babu odar da ke bude yanzu. Danna BUY ko SELL a Chart don shiga kasuwa.',
      signInToTrade: 'Shiga da Google don yin ciniki da lissafin margin na ainihi.',
      spread: 'Spread',
      tradeSheetBtn: 'Yi Ciniki (Trade)',
      addLevel: 'Sanya Layin Farashi',
      clearLevels: 'Share Layuka',
      aiInsightBtn: 'AI Nazari',
    },
    academy: {
      title: 'Makarantar Koyon Forex',
      subtitle: 'Darussa da binciken kasuwa cikin Hausa da Turanci',
      coursesTab: 'Darussa',
      signalsTab: 'Nazari & Signals',
      hubsTab: 'Cibiyoyi (Taswira)',
      vipLocked: 'Darasi na VIP',
      unlockVip: 'Bude VIP (₦25,000)',
      watchLesson: 'Kalli Darasi',
      hubsSubtitle: 'Ziyarci cibiyoyin koyar da Forex na Usy FX Academy a Najeriya',
    },
    mentor: {
      title: 'Usy FX Academy AI',
      subtitle: 'Tambayi komai a Hausa ko Turanci game da Forex, Price Action, da Risk Management.',
      placeholder: 'Rubuta tambayarka a Hausa ko Turanci...',
      send: 'Aika',
      voiceStart: 'Magana',
      voiceStop: 'Tsaya',
      thinking: 'Yana tunani...',
      welcome:
        'Barka da zuwa Usy FX Academy AI! Zan iya koya maka dabarun Forex, karanta jadawali, da lissafin kiyaye asara (Risk Management) a Hausa ko Turanci. Me kake son koya yau?',
      prompts: [
        'Menene Support da Resistance a Forex?',
        'Yaya ake lissafin 1% Risk akan asusun $100?',
        'Yi min bayanin halin da EUR/USD ke ciki yanzu',
        'Yaushe ne mafi kyawun lokacin trading a Najeriya?',
      ],
    },
    community: {
      title: 'Dandalin Dalibai',
      placeholder: 'Raba ra’ayinka ko tambaya ga ‘yan uwa traders...',
      send: 'Aika',
      vipOnlyNotice: 'Wannan dakin tattaunawa na VIP ne. Bude VIP a sashen Menu > Walat don shiga.',
      empty: 'Babu sako tukuna a wannan dakin. Fara tattaunawa!',
      channels: {
        general: 'Gaba Daya',
        hausa: 'Dakin Hausa',
        setups: 'Chart Setups',
        vip: 'Dakin VIP',
      },
    },
    wallet: {
      title: 'Walat, VIP da VTU',
      ngnWallet: 'Asusun Naira (NGN)',
      vipStatus: 'Matsayin Makaranta',
      vipActive: 'Memban VIP',
      vipFree: 'Dalibi Kyauta',
      topUpTitle: 'Sanya Kudi ta Paystack',
      topUpBtn: 'Biya da Paystack',
      verifyRefPlaceholder: 'Shigar da Paystack Reference (misali USYFX-...)',
      verifyBtn: 'Tabbatar da Biya',
      upgradeVipBtn: 'Shiga VIP — ₦25,000',
      vtuTitle: 'Sayen Kati da Data (BilalSadaSub)',
      airtime: 'Katin Waya',
      data: 'Data Bundle',
      phoneLabel: 'Lambar Waya (misali 080...)',
      amountLabel: 'Adadi (NGN)',
      buyVtuBtn: 'Saya Yanzu',
      recentActivity: 'Tarihin Walat da VTU',
      adminTitle: 'Sashen Gudanarwa (Admin)',
    },
    menu: {
      academyItem: 'Makarantar Forex, Signals da Taswira',
      academyDesc: 'Kalli darussan video, duba nazari, da cibiyoyin Kano/Abuja/Lagos',
      mentorItem: 'Usy FX Academy AI Mentor',
      mentorDesc: 'Tattauna da AI cikin Hausa ko Turanci tare da murya',
      walletItem: 'Walat, VIP (Paystack) da VTU',
      walletDesc: 'Sanya kudi, bude VIP, sayi data/kati, ko duba Admin',
      backToMenu: 'Koma Menu',
    },
  },
  en: {
    brand: 'Usy FX Academy',
    signInGoogle: 'Sign in with Google',
    signOut: 'Sign Out',
    installApp: 'Install App',
    offlineNotice: 'Offline mode — showing cached market & academy data.',
    tabs: {
      watchlist: 'Watchlist',
      chart: 'Chart',
      compete: 'Compete',
      community: 'Community',
      menu: 'Menu',
    },
    trade: {
      marketsTitle: 'Market Watchlist',
      chartModeNative: 'Usy FX',
      chartModeTV: 'TradingView',
      buy: 'BUY',
      sell: 'SELL',
      lotSize: 'Lot Size',
      stopLoss: 'Stop Loss',
      takeProfit: 'Take Profit',
      openPositions: 'Open Positions',
      tradeHistory: 'History',
      leaderboard: 'Leaderboard',
      closeTrade: 'Close',
      resetDemo: 'Reset Account ($10k)',
      demoEquity: 'Live Market Equity',
      demoBalance: 'Balance',
      noPositions: 'No open positions yet. Tap BUY or SELL on the Chart to open an order.',
      signInToTrade: 'Sign in with Google to trade live prices with margin and SL/TP.',
      spread: 'Spread',
      tradeSheetBtn: 'Trade',
      addLevel: 'Mark S/R Level',
      clearLevels: 'Clear Levels',
      aiInsightBtn: 'AI Insight',
    },
    academy: {
      title: 'Usy FX Curriculum',
      subtitle: 'Structured Forex lessons and setups in Hausa and English',
      coursesTab: 'Courses',
      signalsTab: 'Setups & Signals',
      hubsTab: 'Hubs (Map)',
      vipLocked: 'VIP Lesson',
      unlockVip: 'Unlock VIP (₦25,000)',
      watchLesson: 'Watch Lesson',
      hubsSubtitle: 'Visit physical Usy FX Academy training hubs across Nigeria',
    },
    mentor: {
      title: 'Usy FX Academy AI',
      subtitle: 'Ask anything in Hausa or English about Forex, Price Action, and Risk Management.',
      placeholder: 'Ask a question in English or Hausa...',
      send: 'Send',
      voiceStart: 'Voice',
      voiceStop: 'Stop',
      thinking: 'Analyzing...',
      welcome:
        'Welcome to Usy FX Academy AI! Ask me about candlestick patterns, support & resistance, risk management, or live chart context in either English or Hausa.',
      prompts: [
        'Explain Support and Resistance clearly',
        'How do I calculate 1% risk on a $100 account?',
        'Analyze current market context on this chart',
        'Best Forex trading sessions from Nigeria WAT?',
      ],
    },
    community: {
      title: 'Traders Community',
      placeholder: 'Share a market thought or question with fellow traders...',
      send: 'Send',
      vipOnlyNotice: 'This room is reserved for VIP Academy members. Upgrade in Menu > Wallet to post here.',
      empty: 'No messages in this room yet. Start the conversation!',
      channels: {
        general: 'General',
        hausa: 'Hausa Desk',
        setups: 'Chart Setups',
        vip: 'VIP Lounge',
      },
    },
    wallet: {
      title: 'Wallet, VIP & VTU',
      ngnWallet: 'NGN Wallet Balance',
      vipStatus: 'Academy Tier',
      vipActive: 'VIP Member',
      vipFree: 'Free Student',
      topUpTitle: 'Fund Wallet via Paystack',
      topUpBtn: 'Pay with Paystack',
      verifyRefPlaceholder: 'Enter Paystack Reference (e.g. USYFX-...)',
      verifyBtn: 'Verify Payment',
      upgradeVipBtn: 'Upgrade to VIP — ₦25,000',
      vtuTitle: 'Airtime & Data VTU (BilalSadaSub)',
      airtime: 'Airtime',
      data: 'Data Plan',
      phoneLabel: 'Nigerian Phone (e.g. 080...)',
      amountLabel: 'Amount (NGN)',
      buyVtuBtn: 'Purchase VTU',
      recentActivity: 'Recent Wallet & VTU Activity',
      adminTitle: 'Admin Console',
    },
    menu: {
      academyItem: 'Forex Academy, Signals & Hubs Map',
      academyDesc: 'Watch video courses, review setups, and locate Nigerian hubs',
      mentorItem: 'Usy FX Academy AI Mentor',
      mentorDesc: 'Chat or speak in Hausa or English with your AI coach',
      walletItem: 'Wallet, VIP (Paystack) & VTU',
      walletDesc: 'Top up Naira, unlock VIP, buy airtime/data, or open Admin',
      backToMenu: 'Back to Menu',
    },
  },
};
