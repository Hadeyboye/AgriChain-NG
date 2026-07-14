// AgriChain NG — minimal i18n for USSD/WhatsApp + UI labels
// Languages: en, ha (Hausa), yo (Yoruba), ig (Igbo), pcm (Pidgin)

type Dict = Record<string, string>

const strings: Record<string, Dict> = {
  en: {
    welcome: 'Welcome to AgriChain NG',
    menu_log: 'Log harvest',
    menu_check: 'Check spoilage risk',
    menu_market: 'Market prices',
    menu_sell: 'Sell produce',
    menu_lang: 'Change language',
    choose_crop: 'Choose crop',
    enter_qty: 'Enter quantity',
    logged: 'Harvest logged. Ref:',
    thanks: 'Thank you for using AgriChain NG',
  },
  ha: {
    welcome: 'Barka da zuwa AgriChain NG',
    menu_log: 'Yi rijistar girbi',
    menu_check: 'Duba hadarin lalacewa',
    menu_market: 'Farashin kasuwa',
    menu_sell: 'Sayar da amfanin gona',
    menu_lang: 'Canza harshe',
    choose_crop: 'Zabi amfanin gona',
    enter_qty: 'Shigar da adadi',
    logged: 'An yi rijistar girbi. Lamba:',
    thanks: 'Na gode da amfani da AgriChain NG',
  },
  yo: {
    welcome: 'Kaabo si AgriChain NG',
    menu_log: 'Kọ ikore silẹ',
    menu_check: 'Ṣayẹwo ewu ibajẹ',
    menu_market: 'Owo oja',
    menu_sell: 'Ta ọja',
    menu_lang: 'Yi ede pada',
    choose_crop: 'Yan irugbin',
    enter_qty: 'Tẹ iye sii',
    logged: 'Ti kọ ikore silẹ. Ami:',
    thanks: 'Ese fun lilo AgriChain NG',
  },
  ig: {
    welcome: 'Nnọọ na AgriChain NG',
    menu_log: 'Depụta owuwe ihe ubi',
    menu_check: 'Lelee ihe ize ndụ imebi',
    menu_market: 'Ọnụ ahịa ahịa',
    menu_sell: 'Ree ihe ubi',
    menu_lang: 'Gbanwee asụsụ',
    choose_crop: 'Họrọ ihe ubi',
    enter_qty: 'Tinye ọnụọgụ',
    logged: 'Edepụtala owuwe ihe ubi. Nrụtụaka:',
    thanks: 'Daalụ maka iji AgriChain NG',
  },
  pcm: {
    welcome: 'Welcome to AgriChain NG',
    menu_log: 'Record wetin you harvest',
    menu_check: 'Check if e go spoil',
    menu_market: 'Market price',
    menu_sell: 'Sell your goods',
    menu_lang: 'Change language',
    choose_crop: 'Pick crop',
    enter_qty: 'Enter how many',
    logged: 'We don record am. Ref:',
    thanks: 'Thank you for using AgriChain NG',
  },
}

export function t(lang: string, key: string): string {
  return strings[lang]?.[key] ?? strings.en[key] ?? key
}

export const supportedLangs = Object.keys(strings)
