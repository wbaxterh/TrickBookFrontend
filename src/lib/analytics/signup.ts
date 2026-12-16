const keys = ['utm_source', 'utm_medium', 'utm_campaign'] as const;
type Tags = Partial<Record<(typeof keys)[number], string>>;

// Only retain the first tagged link during this anonymous app session.
let firstTouch: Tags | undefined;

export function captureCampaign(url: string | null) {
  if (
    !url ||
    firstTouch ||
    !/^(?:trickbook:\/\/|https:\/\/(?:www\.)?thetrickbook\.com(?:\/|\?))/i.test(url)
  )
    return;
  const link = url.split('#', 1)[0];
  const start = link.indexOf('?');
  if (start < 0) return;
  const tags: Tags = {};
  for (const pair of link.slice(start + 1).split('&')) {
    const separator = pair.indexOf('=');
    const key = keys.find((k) => k === pair.slice(0, separator));
    if (!key || separator < 0 || tags[key]) continue;
    try {
      const value = decodeURIComponent(pair.slice(separator + 1).replace(/\+/g, ' ')).trim();
      if (/^[a-zA-Z0-9 _.-]{1,100}$/.test(value)) tags[key] = value;
    } catch {
      // Bad percent-encoding must not interrupt authentication.
    }
  }
  if (Object.keys(tags).length) firstTouch = tags;
}

export function signupAttribution(sessionId: string) {
  return { sessionId, ...firstTouch };
}

export function clearCampaign() {
  firstTouch = undefined;
}
