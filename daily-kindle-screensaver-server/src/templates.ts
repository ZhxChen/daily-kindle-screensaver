export const statelessTemplates = {
  classic: 'landscape', tearoff: 'landscape', swiss: 'landscape', dashboard: 'landscape',
  inkserif: 'landscape', portrait: 'portrait',
} as const;
export type StatelessTemplate = keyof typeof statelessTemplates;

export const templates = {
  ...statelessTemplates,
  'weather-news': 'landscape', 'weather-news-portrait': 'portrait',
  'weather-countdown': 'landscape', 'weather-countdown-portrait': 'portrait',
  'weather-countdown-bento': 'landscape', 'weather-countdown-bento-portrait': 'portrait',
  'weather-countdown-focus': 'landscape', 'weather-countdown-focus-portrait': 'portrait',
} as const;
export type Template = keyof typeof templates;
