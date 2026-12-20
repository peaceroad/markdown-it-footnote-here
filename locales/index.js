import enMessages from './en.json' with { type: 'json' }
import jaMessages from './ja.json' with { type: 'json' }

const LOCALE_MESSAGES = {
  en: enMessages,
  ja: jaMessages,
}

const supportedLocale = (value) => {
  if (value == null) return ''
  const tag = String(value).trim()
  const separator = tag.search(/[-_]/)
  const locale = (separator < 0 ? tag : tag.slice(0, separator)).toLowerCase()
  return Object.hasOwn(LOCALE_MESSAGES, locale) ? locale : ''
}

const firstLocale = (value) => Array.isArray(value) ? value[0] : value

export const resolveLocaleFromEnv = (env) =>
  supportedLocale(env?.locale) ||
  supportedLocale(firstLocale(env?.preferredLocales)) ||
  supportedLocale(env?.lang) ||
  supportedLocale(env?.language) ||
  supportedLocale(env?.preferredLanguage) ||
  supportedLocale(firstLocale(env?.preferredLanguages)) ||
  'en'

export const getLocaleMessages = (locale) => LOCALE_MESSAGES[supportedLocale(locale)] || enMessages

