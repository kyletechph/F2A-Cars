import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

/**
 * English / Tagalog for the public browsing pages (header, footer, home, inventory,
 * car details, About, Location). Forms and the staff workspace stay in English.
 */
const en = {
  'nav.inventory': 'Inventory',
  'nav.tradeIns': 'Trade-ins',
  'nav.howItWorks': 'How it works',
  'nav.about': 'About',
  'nav.location': 'Location',
  'nav.saved': 'Saved cars',
  'nav.garage': 'My Garage',
  'nav.signIn': 'Sign in',
  'nav.staff': 'Staff workspace',
  'nav.compare': 'Compare',
  'nav.help': 'Help & support',
  'nav.account': 'Account settings',
  'nav.createAccount': 'Create account',
  'nav.tradeInYourCar': 'Trade in your car',
  'nav.menu': 'Menu',
  'tab.explore': 'Explore',
  'tab.saved': 'Saved',
  'tab.tradeIn': 'Trade-in',
  'tab.garage': 'Garage',
  'lang.label': 'Language',

  'footer.tagline': 'Quality used cars in Quezon City.',
  'footer.visit': 'Visit us',
  'footer.contact': 'Contact',
  'footer.follow': 'Follow us on Facebook',
  'footer.help': 'Help center',
  'footer.privacy': 'Privacy',
  'footer.terms': 'Terms',

  'home.badge': 'Buy · Sell · Trade · Consign · Financing',
  'home.title1': 'Quality used cars',
  'home.title2': 'in Quezon City.',
  'home.lead': 'Find your next car, trade in your current one, or let us sell it for you. Prices are negotiable.',
  'home.searchPlaceholder': 'Make, model or keyword',
  'home.search': 'Search',
  'home.budget': 'Budget',
  'home.open': 'Open 24/7',
  'home.parking': 'Free customer parking',
  'home.exploreCar': 'View this car',
  'home.servicesTitle': 'Everything for your car, in one place.',
  'svc.buy': 'Buy',
  'svc.buyDesc': 'Browse inspected used cars with clear photos and details.',
  'svc.sell': 'Sell',
  'svc.sellDesc': 'Get a fair offer for your car, paid after inspection.',
  'svc.trade': 'Trade',
  'svc.tradeDesc': 'Use your current car’s value toward your next one.',
  'svc.consign': 'Consign',
  'svc.consignDesc': 'Leave your car with us and we’ll sell it for you.',
  'svc.financing': 'Financing',
  'svc.financingDesc': 'Pay monthly through our partner banks, subject to approval.',
  'home.consignCta': 'Ask about consignment',
  'home.justArrived': 'Just arrived',
  'home.justArrivedSub': 'The newest cars on our lot.',
  'home.viewAll': 'View all inventory',
  'home.noCars': 'New arrivals are on the way.',
  'home.noCarsSub': 'Check back soon, or message us and we’ll help you find the right car.',
  'home.budget1': 'Under ₱500K',
  'home.budget2': '₱500K – ₱1M',
  'home.budget3': '₱1M and up',
  'home.visitTitle': 'Visit our showroom',
  'home.getDirections': 'Get directions',
  'home.callUs': 'Call us',
  'home.messageUs': 'Message us on Messenger',
  'home.messenger': 'Messenger',

  'inv.title': 'Inventory',
  'inv.sub': 'Every car is inspected and ready for a test drive. Prices are negotiable.',
  'inv.searchLabel': 'Search inventory',
  'inv.filters': 'Filters',
  'inv.sort': 'Sort',
  'inv.cars': '{n} cars',
  'inv.car': '1 car',
  'inv.make': 'Make',
  'inv.bodyType': 'Body type',
  'inv.fuel': 'Fuel',
  'inv.drivetrain': 'Drivetrain',
  'inv.maxPrice': 'Max price',
  'inv.anyPrice': 'Any price',
  'inv.under': 'Under {x}',
  'inv.maxMileage': 'Max mileage (km)',
  'inv.anyMileage': 'Any mileage',
  'inv.year': 'Model year',
  'inv.anyYear': 'Any year',
  'inv.orNewer': '{y} or newer',
  'inv.clear': 'Clear all filters',
  'inv.clearSearch': 'Clear search',
  'inv.empty': 'No cars match those filters yet.',
  'inv.emptySub': 'Try a wider price or mileage range. New cars arrive every week.',
  'inv.show': 'Show {n} cars',
  'inv.closeFilters': 'Close filters',
  'inv.cantFind': 'Can’t find the right car?',
  'inv.cantFindSub': 'New cars arrive every week. Message us and we’ll help you find the right one.',
  'sort.newest': 'Newest listings',
  'sort.priceAsc': 'Price: low to high',
  'sort.priceDesc': 'Price: high to low',
  'sort.mileage': 'Lowest mileage',
  'sort.year': 'Newest model year',

  'card.compare': 'Compare',
  'card.est': 'Est. {monthly}/mo',
  'card.estNote': 'Monthly estimates use sample financing at {apr}% a year, subject to bank approval.',
  'card.compareFull': 'You can compare up to 3 cars.',
  'card.save': 'Save {car}',
  'card.unsave': 'Remove {car} from saved',

  'car.back': 'Back to inventory',
  'car.negotiable': 'Price negotiable',
  'car.estimate': 'Est. {monthly}/mo · {down} down · {months} months',
  'car.estimateNote': 'Sample financing at {apr}% a year · subject to bank approval',
  'car.essentials': 'The essentials',
  'car.year': 'Year',
  'car.engine': 'Engine',
  'car.mileage': 'Mileage',
  'car.fuel': 'Fuel',
  'car.transmission': 'Transmission',
  'car.drivetrain': 'Drivetrain',
  'car.about': 'About this car',
  'car.makeItYours': 'Make it yours',
  'car.messenger': 'Message us on Messenger',
  'car.call': 'Call {phone}',
  'car.inquire': 'Send an inquiry',
  'car.callShort': 'Call',
  'car.inquireShort': 'Inquire',
  'car.tradeQ': 'Have a car to trade in?',
  'car.tradeValue': 'Get trade-in value',
  'car.save': 'Save',
  'car.saved': 'Saved',
  'car.compare': 'Compare',
  'car.inComparison': 'In comparison',
  'car.stock': 'Stock {id}',
  'car.why': 'Buying with F2A',
  'car.why1': 'Complete papers and OR/CR ready for transfer',
  'car.why2': 'Inspected before it’s listed',
  'car.why3': 'Trade-in and financing available',
  'car.why4': 'Test drives welcome. Visit us any time, 24/7',
  'car.unavailable': 'This car is no longer available.',
  'car.photo': '{car}, photo {i} of {n}',
  'car.prev': 'Previous photo',
  'car.next': 'Next photo',
  'car.showPhoto': 'Show photo {i}',
  'car.fullscreen': 'View photos full screen',
  'car.close': 'Close',

  'about.title': 'About F2A Quality Cars',
  'about.lead': 'A used-car dealer on Timog Avenue, Quezon City, helping drivers buy, sell, trade and consign cars with honest prices and complete papers.',
  'about.storyTitle': 'Our story',
  'about.story': 'F2A Quality Cars started with a simple idea: buying or selling a used car should feel safe and straightforward. We check every car before it’s listed, keep the paperwork complete, and are happy to talk price. Whether you’re buying your first car or trading up, we’ll help you find a fair deal.',
  'about.valuesTitle': 'What you can expect',
  'about.v1': 'Honest prices',
  'about.v1d': 'Clear prices on every car, and we’re open to negotiation.',
  'about.v2': 'Complete papers',
  'about.v2d': 'OR/CR ready, with help on the transfer.',
  'about.v3': 'Always open',
  'about.v3d': 'Visit our Timog showroom any time, 24/7. Free parking.',
  'about.v4': 'More ways to deal',
  'about.v4d': 'Buy, sell, trade, consign, or finance through our partner banks.',
  'about.cta': 'Browse our cars',

  'loc.title': 'Find us',
  'loc.sub': 'Drop by our Timog showroom for a test drive. No appointment needed.',
  'loc.address': 'Address',
  'loc.directions': 'Directions',
  'loc.hours': 'Hours',
  'loc.parking': 'Free customer parking',
  'loc.contact': 'Contact',
  'loc.mapTitle': 'Map of F2A Quality Cars',
};

type Key = keyof typeof en;

const tl: Record<Key, string> = {
  'nav.inventory': 'Mga Sasakyan',
  'nav.tradeIns': 'Trade-in',
  'nav.howItWorks': 'Paano ito gumagana',
  'nav.about': 'Tungkol sa Amin',
  'nav.location': 'Lokasyon',
  'nav.saved': 'Naka-save',
  'nav.garage': 'My Garage',
  'nav.signIn': 'Mag-sign in',
  'nav.staff': 'Staff workspace',
  'nav.compare': 'Ikumpara',
  'nav.help': 'Tulong',
  'nav.account': 'Account settings',
  'nav.createAccount': 'Gumawa ng account',
  'nav.tradeInYourCar': 'I-trade in ang sasakyan mo',
  'nav.menu': 'Menu',
  'tab.explore': 'Tuklasin',
  'tab.saved': 'Naka-save',
  'tab.tradeIn': 'Trade-in',
  'tab.garage': 'Garage',
  'lang.label': 'Wika',

  'footer.tagline': 'Dekalidad na second-hand na sasakyan sa Quezon City.',
  'footer.visit': 'Bisitahin kami',
  'footer.contact': 'Makipag-ugnayan',
  'footer.follow': 'I-follow kami sa Facebook',
  'footer.help': 'Tulong',
  'footer.privacy': 'Privacy',
  'footer.terms': 'Mga tuntunin',

  'home.badge': 'Bili · Benta · Trade · Consign · Financing',
  'home.title1': 'Dekalidad na sasakyan',
  'home.title2': 'sa Quezon City.',
  'home.lead': 'Hanapin ang susunod mong sasakyan, i-trade in ang luma, o kami na ang magbebenta nito para sa iyo. Pwedeng pag-usapan ang presyo.',
  'home.searchPlaceholder': 'Brand, modelo o keyword',
  'home.search': 'Hanapin',
  'home.budget': 'Budget',
  'home.open': 'Bukas 24/7',
  'home.parking': 'Libreng parking',
  'home.exploreCar': 'Tingnan ang sasakyan',
  'home.servicesTitle': 'Lahat ng kailangan mo sa sasakyan, nandito na.',
  'svc.buy': 'Bili',
  'svc.buyDesc': 'Tingnan ang mga inspected na sasakyan na may malinaw na litrato at detalye.',
  'svc.sell': 'Benta',
  'svc.sellDesc': 'Makakuha ng patas na alok para sa sasakyan mo, bayad pagkatapos ng inspection.',
  'svc.trade': 'Trade',
  'svc.tradeDesc': 'Gamitin ang halaga ng luma mong sasakyan para sa bago.',
  'svc.consign': 'Consign',
  'svc.consignDesc': 'Iwan sa amin ang sasakyan mo at kami ang magbebenta nito.',
  'svc.financing': 'Financing',
  'svc.financingDesc': 'Hulugan sa aming partner banks, depende sa approval.',
  'home.consignCta': 'Magtanong tungkol sa consignment',
  'home.justArrived': 'Bagong dating',
  'home.justArrivedSub': 'Ang pinakabagong sasakyan sa aming lote.',
  'home.viewAll': 'Tingnan lahat',
  'home.noCars': 'May mga bagong sasakyang darating.',
  'home.noCarsSub': 'Bumalik ulit, o mag-message sa amin at tutulungan ka naming humanap.',
  'home.budget1': 'Below ₱500K',
  'home.budget2': '₱500K – ₱1M',
  'home.budget3': '₱1M pataas',
  'home.visitTitle': 'Bisitahin ang aming showroom',
  'home.getDirections': 'Paano pumunta',
  'home.callUs': 'Tumawag',
  'home.messageUs': 'Mag-message sa Messenger',
  'home.messenger': 'Messenger',

  'inv.title': 'Mga Sasakyan',
  'inv.sub': 'Lahat ng sasakyan ay inspected at handa sa test drive. Pwedeng pag-usapan ang presyo.',
  'inv.searchLabel': 'Maghanap ng sasakyan',
  'inv.filters': 'Mga filter',
  'inv.sort': 'Ayusin',
  'inv.cars': '{n} sasakyan',
  'inv.car': '1 sasakyan',
  'inv.make': 'Brand',
  'inv.bodyType': 'Uri ng sasakyan',
  'inv.fuel': 'Gasolina / Diesel',
  'inv.drivetrain': 'Drivetrain',
  'inv.maxPrice': 'Pinakamataas na presyo',
  'inv.anyPrice': 'Kahit anong presyo',
  'inv.under': 'Below {x}',
  'inv.maxMileage': 'Pinakamataas na mileage (km)',
  'inv.anyMileage': 'Kahit anong mileage',
  'inv.year': 'Taon ng modelo',
  'inv.anyYear': 'Kahit anong taon',
  'inv.orNewer': '{y} pataas',
  'inv.clear': 'Alisin ang mga filter',
  'inv.clearSearch': 'Alisin ang search',
  'inv.empty': 'Wala pang tugma sa filter mo.',
  'inv.emptySub': 'Subukang palawakin ang presyo o mileage. May bagong sasakyan linggo-linggo.',
  'inv.show': 'Ipakita ang {n} sasakyan',
  'inv.closeFilters': 'Isara ang filters',
  'inv.cantFind': 'Hindi mahanap ang tamang sasakyan?',
  'inv.cantFindSub': 'May bagong sasakyan linggo-linggo. Mag-message sa amin at tutulungan ka naming humanap.',
  'sort.newest': 'Pinakabago',
  'sort.priceAsc': 'Presyo: mababa pataas',
  'sort.priceDesc': 'Presyo: mataas pababa',
  'sort.mileage': 'Pinakamababang mileage',
  'sort.year': 'Pinakabagong taon',

  'card.compare': 'Ikumpara',
  'card.est': 'Tantiya: {monthly}/buwan',
  'card.estNote': 'Ang tantiyang buwanang hulog ay batay sa halimbawang financing na {apr}% kada taon, depende sa approval ng bangko.',
  'card.compareFull': 'Hanggang 3 sasakyan lang ang pwedeng ikumpara.',
  'card.save': 'I-save ang {car}',
  'card.unsave': 'Alisin ang {car} sa naka-save',

  'car.back': 'Bumalik sa listahan',
  'car.negotiable': 'Pwedeng pag-usapan ang presyo',
  'car.estimate': 'Tantiya: {monthly}/buwan · {down} downpayment · {months} buwan',
  'car.estimateNote': 'Halimbawang financing sa {apr}% kada taon · depende sa approval ng bangko',
  'car.essentials': 'Mga detalye',
  'car.year': 'Taon',
  'car.engine': 'Makina',
  'car.mileage': 'Mileage',
  'car.fuel': 'Gasolina',
  'car.transmission': 'Transmission',
  'car.drivetrain': 'Drivetrain',
  'car.about': 'Tungkol sa sasakyang ito',
  'car.makeItYours': 'Bilhin ito',
  'car.messenger': 'Mag-message sa Messenger',
  'car.call': 'Tumawag sa {phone}',
  'car.inquire': 'Magpadala ng tanong',
  'car.callShort': 'Tumawag',
  'car.inquireShort': 'Magtanong',
  'car.tradeQ': 'May sasakyan ka bang ite-trade in?',
  'car.tradeValue': 'Alamin ang trade-in value',
  'car.save': 'I-save',
  'car.saved': 'Naka-save',
  'car.compare': 'Ikumpara',
  'car.inComparison': 'Kasama sa kumpara',
  'car.stock': 'Stock {id}',
  'car.why': 'Bakit F2A',
  'car.why1': 'Kumpleto ang papeles at handa ang OR/CR para sa transfer',
  'car.why2': 'Ini-inspect bago ilista',
  'car.why3': 'May trade-in at financing',
  'car.why4': 'Pwedeng mag-test drive. Bukas kami 24/7',
  'car.unavailable': 'Hindi na available ang sasakyang ito.',
  'car.photo': '{car}, litrato {i} ng {n}',
  'car.prev': 'Nakaraang litrato',
  'car.next': 'Susunod na litrato',
  'car.showPhoto': 'Ipakita ang litrato {i}',
  'car.fullscreen': 'Tingnan nang full screen',
  'car.close': 'Isara',

  'about.title': 'Tungkol sa F2A Quality Cars',
  'about.lead': 'Isang used-car dealer sa Timog Avenue, Quezon City na tumutulong bumili, magbenta, mag-trade at mag-consign ng sasakyan nang may tapat na presyo at kumpletong papeles.',
  'about.storyTitle': 'Ang aming kwento',
  'about.story': 'Nagsimula ang F2A Quality Cars sa isang simpleng layunin: dapat ligtas at madali ang pagbili o pagbenta ng second-hand na sasakyan. Sinusuri namin ang bawat sasakyan bago ilista, kumpleto ang papeles, at bukas kami sa usapan sa presyo. Unang sasakyan man o mag-a-upgrade ka, tutulungan ka naming makakuha ng patas na deal.',
  'about.valuesTitle': 'Ano ang maaasahan mo',
  'about.v1': 'Tapat na presyo',
  'about.v1d': 'Malinaw ang presyo ng bawat sasakyan, at bukas kami sa tawaran.',
  'about.v2': 'Kumpletong papeles',
  'about.v2d': 'Handa ang OR/CR, at tutulungan ka namin sa transfer.',
  'about.v3': 'Laging bukas',
  'about.v3d': 'Bisitahin ang aming showroom sa Timog anumang oras, 24/7. Libreng parking.',
  'about.v4': 'Maraming paraan',
  'about.v4d': 'Bili, benta, trade, consign, o financing sa aming partner banks.',
  'about.cta': 'Tingnan ang mga sasakyan',

  'loc.title': 'Hanapin kami',
  'loc.sub': 'Dumaan sa aming showroom sa Timog para sa test drive. Hindi na kailangan ng appointment.',
  'loc.address': 'Address',
  'loc.directions': 'Paano pumunta',
  'loc.hours': 'Oras',
  'loc.parking': 'Libreng parking',
  'loc.contact': 'Makipag-ugnayan',
  'loc.mapTitle': 'Mapa ng F2A Quality Cars',
};

export type Lang = 'en' | 'tl';
const dictionaries: Record<Lang, Record<Key, string>> = { en, tl };
const STORAGE_KEY = 'f2a.lang';

interface LangValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: Key, vars?: Record<string, string | number>) => string;
}
const Ctx = createContext<LangValue | null>(null);

function initial(): Lang {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'tl' ? 'tl' : 'en';
  } catch {
    return 'en';
  }
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initial);
  useEffect(() => {
    document.documentElement.lang = lang === 'tl' ? 'tl' : 'en';
  }, [lang]);
  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* storage unavailable; the choice lasts for this visit */
    }
  };
  const t: LangValue['t'] = (key, vars) => {
    let s = dictionaries[lang][key] ?? en[key];
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
  return <Ctx.Provider value={{ lang, setLang, t }}>{children}</Ctx.Provider>;
}

export function useLang() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useLang outside LangProvider');
  return v;
}

/** EN | TL toggle used in the header and the mobile menu. */
export function LangSwitch() {
  const { lang, setLang, t } = useLang();
  return (
    <div className="segmented lang-switch" role="group" aria-label={t('lang.label')}>
      <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')} lang="en">EN</button>
      <button type="button" aria-pressed={lang === 'tl'} onClick={() => setLang('tl')} lang="tl">TL</button>
    </div>
  );
}
