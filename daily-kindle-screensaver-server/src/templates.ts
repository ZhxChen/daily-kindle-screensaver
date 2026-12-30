export const templates = {
  classic: 'landscape', tearoff: 'landscape', swiss: 'landscape', dashboard: 'landscape',
  inkserif: 'landscape', portrait: 'portrait',
  'weather-news': 'landscape', 'weather-news-portrait': 'portrait',
  'weather-countdown': 'landscape', 'weather-countdown-portrait': 'portrait',
} as const;
export type Template = keyof typeof templates;
