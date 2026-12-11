/**
 * Convert a monetary amount into French words (supports TND Dinars/millimes and standard currencies).
 */

const UNITS = [
  'zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf',
  'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'
];

const TENS = [
  '', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'
];

function convertUnder100(n) {
  if (n < 20) return UNITS[n];

  const ten = Math.floor(n / 10);
  const unit = n % 10;

  if (ten === 7 || ten === 9) {
    const sub = 10 + unit;
    if (ten === 7 && unit === 1) return 'soixante et onze';
    return `${TENS[ten]}-${UNITS[sub]}`;
  }

  if (ten === 8) {
    if (unit === 0) return 'quatre-vingts';
    return `quatre-vingt-${UNITS[unit]}`;
  }

  if (unit === 0) return TENS[ten];
  if (unit === 1) return `${TENS[ten]} et un`;
  return `${TENS[ten]}-${UNITS[unit]}`;
}

function convertUnder1000(n, isFinal = true) {
  if (n < 100) {
    const words = convertUnder100(n);
    return !isFinal && words.endsWith('vingts') ? words.slice(0, -1) : words;
  }

  const hundreds = Math.floor(n / 100);
  const remainder = n % 100;

  let prefix = hundreds === 1 ? 'cent' : `${UNITS[hundreds]} cent`;
  if (remainder === 0) {
    if (hundreds > 1 && isFinal) prefix += 's';
    return prefix;
  }

  return `${prefix} ${convertUnder100(remainder)}`;
}

function integerToFrenchWords(num) {
  const n = Math.floor(Math.abs(Number(num) || 0));
  if (n === 0) return 'zéro';

  const parts = [];
  const milliards = Math.floor(n / 1_000_000_000);
  const millions = Math.floor((n % 1_000_000_000) / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1000);
  const remainder = n % 1000;

  if (milliards > 0) {
    parts.push(`${convertUnder1000(milliards, true)} ${milliards === 1 ? 'milliard' : 'milliards'}`);
  }
  if (millions > 0) {
    parts.push(`${convertUnder1000(millions, true)} ${millions === 1 ? 'million' : 'millions'}`);
  }
  if (thousands > 0) {
    parts.push(thousands === 1 ? 'mille' : `${convertUnder1000(thousands, false)} mille`);
  }
  if (remainder > 0) {
    parts.push(convertUnder1000(remainder, true));
  }

  return parts.join(' ');
}

const CURRENCY_LABELS = {
  TND: { decimals: 3, singular: 'Dinar', plural: 'Dinars', subSingular: 'millime', subPlural: 'millimes' },
  KWD: { decimals: 3, singular: 'Dinar', plural: 'Dinars', subSingular: 'fils', subPlural: 'fils' },
  BHD: { decimals: 3, singular: 'Dinar', plural: 'Dinars', subSingular: 'fils', subPlural: 'fils' },
  OMR: { decimals: 3, singular: 'Rial', plural: 'Rials', subSingular: 'baisa', subPlural: 'baisas' },
  JOD: { decimals: 3, singular: 'Dinar', plural: 'Dinars', subSingular: 'piastre', subPlural: 'piastres' },
  EUR: { decimals: 2, singular: 'Euro', plural: 'Euros', subSingular: 'centime', subPlural: 'centimes' },
  USD: { decimals: 2, singular: 'Dollar', plural: 'Dollars', subSingular: 'cent', subPlural: 'cents' },
  GBP: { decimals: 2, singular: 'Livre Sterling', plural: 'Livres Sterling', subSingular: 'penny', subPlural: 'pence' },
  MAD: { decimals: 2, singular: 'Dirham', plural: 'Dirhams', subSingular: 'centime', subPlural: 'centimes' },
  DZD: { decimals: 2, singular: 'Dinar', plural: 'Dinars', subSingular: 'centime', subPlural: 'centimes' },
};

function amountToFrenchWords(amount, currency = 'TND') {
  const meta = CURRENCY_LABELS[currency] || {
    decimals: 2,
    singular: currency,
    plural: currency,
    subSingular: 'centime',
    subPlural: 'centimes'
  };

  const factor = Math.pow(10, meta.decimals);
  const rounded = Math.round((Number(amount) || 0) * factor);
  const intPart = Math.floor(rounded / factor);
  const fracPart = rounded % factor;

  const mainLabel = intPart <= 1 ? meta.singular : meta.plural;
  const intWords = `${integerToFrenchWords(intPart)} ${mainLabel}`;

  if (fracPart === 0) {
    return intWords;
  }

  const subLabel = fracPart === 1 ? meta.subSingular : meta.subPlural;
  return `${intWords} et ${integerToFrenchWords(fracPart)} ${subLabel}`;
}

module.exports = {
  integerToFrenchWords,
  amountToFrenchWords
};
