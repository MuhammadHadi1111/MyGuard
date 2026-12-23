import type { Env } from './types';

export const HELP_MAX_QUESTION = 500;

export interface GuideEntry {
  q: string;
  keywords: string[];
  a: string;
}

/**
 * The fixed local guide. It always works, with no key and no internet.
 * Keep the same questions and answers in the Android app (HelpChat.kt).
 */
export const GUIDE: GuideEntry[] = [
  {
    q: 'How do I set up MyGuard on my phone?',
    keywords: ['setup', 'set', 'start', 'first', 'install', 'connect'],
    a: 'Install the MyGuard APK from GitHub Actions (Build Android APK). Open the app. Type your server address and the pairing code or device key from the website. Tap "Save and test". Then open "Device checks" and allow alarms, notifications and background activity.',
  },
  {
    q: 'How do I connect a new phone?',
    keywords: ['new', 'phone', 'pair', 'pairing', 'code', 'connect', 'device', 'another'],
    a: 'On the website, open the Devices tab. Type a name and pick the account for the phone. Tap "Connect a new device". Type the short pairing code in the MyGuard app on that phone. The code works one time and for 15 minutes.',
  },
  {
    q: 'Where do I find the device key?',
    keywords: ['key', 'device', 'token'],
    a: 'The device key is made on the website (Devices tab, "New device key") and shown one time only. Paste it into the app first-run screen. The server keeps only a hash of the key.',
  },
  {
    q: 'How do I sign in on the website?',
    keywords: ['login', 'sign', 'website', 'password', 'account', 'web'],
    a: 'Type your email and password on the login page. There is no self sign up: an admin makes user accounts in the admin panel. The two admin emails choose their own password on the first sign in. Every admin sign in shows as an alert, and a new one waits for Accept or Refuse.',
  },
  {
    q: 'I forgot my password',
    keywords: ['forgot', 'reset', 'password', 'change', 'locked'],
    a: 'An admin must reset the password in the website Users tab. Tap "Reset password", type a new password, and give it to the user. All old logins of that user stop working.',
  },
  {
    q: 'Why do scans stop or come late?',
    keywords: ['scan', 'late', 'stop', 'alarm', 'battery', 'background', 'coloros', '10'],
    a: 'ColorOS stops apps in the background. Open Device checks in the app and do three steps: allow exact alarms, allow auto-launch and background activity, and turn off battery optimization for MyGuard. Without them the 10-minute scan can be late or stop.',
  },
  {
    q: 'What do the three labels mean?',
    keywords: ['label', 'dangerous', 'check', 'ok', 'mean', 'color', 'green', 'red', 'yellow'],
    a: 'Dangerous (red): VirusTotal flags the file as malicious, or the app came from outside the Play Store and can read SMS, use accessibility or is a device admin. Check (yellow): some risk sign, or VirusTotal has not checked the app yet. No known problem (green): VirusTotal found nothing and there are no risk signs.',
  },
  {
    q: 'Why does an app say "in the queue"?',
    keywords: ['queue', 'virustotal', 'waiting', 'slow', 'virus'],
    a: 'The free VirusTotal service allows 4 lookups per minute. New apps wait in a queue and the label changes by itself when the result comes. If the server has no VirusTotal key, every app stays Check.',
  },
  {
    q: 'How do hidden apps work?',
    keywords: ['hidden', 'hide', 'secret', 'switch'],
    a: 'In the app, open Settings > Hidden apps and turn on the apps you want to hide. Hidden apps are still scanned and checked. They are only hidden from the dashboard list, the history, the reasons and the notifications.',
  },
  {
    q: 'How does the app lock work?',
    keywords: ['lock', 'pin', 'password', 'auto', 'privacy'],
    a: 'The app asks for your account password, or a PIN that you set in Settings. You can tap "Lock" any time. The app locks itself again after a few minutes in the background.',
  },
  {
    q: 'What does the Wi-Fi guard check?',
    keywords: ['wifi', 'wi-fi', 'network', 'dns', 'proxy', 'portal'],
    a: 'The Wi-Fi guard checks the network for a proxy, a captive portal, odd DNS servers and a network it has not seen before. Android hides the Wi-Fi name and whether it is open without location permission, so MyGuard says so instead of guessing.',
  },
  {
    q: 'What does the VPN filter do?',
    keywords: ['vpn', 'filter', 'block', 'network', 'internet'],
    a: 'The VPN filter blocks the apps you pick from using the internet. Android shows a key icon and only one VPN can run at a time. It cannot stop a hacker and cannot see other devices on your Wi-Fi. Turn on another VPN and MyGuard stops blocking.',
  },
  {
    q: 'What can MyGuard not see?',
    keywords: ['cannot', 'can', 'limit', 'limits', 'certificate', 'arp', 'root'],
    a: 'Android does not let a normal app list added user certificates or the full Wi-Fi device list. MyGuard does not guess. It tells you where to look by hand. Read the limits card in Device checks.',
  },
  {
    q: 'The phone is offline. Does scanning still work?',
    keywords: ['offline', 'internet', 'connection', 'send', 'waiting'],
    a: 'Yes. Scans run with no connection. Results are stored on the phone and sent by themselves when the connection returns. The dashboard shows how many scans wait to be sent.',
  },
  {
    q: 'How do I open the website inside the app?',
    keywords: ['website', 'dashboard', 'link', 'sign', 'server'],
    a: 'In the app, open Settings > Sign in to server. The website opens inside the app. Sign in with your email and password. The dashboard then works inside the app too.',
  },
  {
    q: 'How do I mark an app as trusted?',
    keywords: ['trust', 'trusted', 'notification', 'ignore'],
    a: 'Tap "Trust" on an app in the dashboard. The label stays the same, but the app will not send a notification again. Tap "Untrust" to undo it.',
  },
];

export function answerFromGuide(question: string): string {
  const q = question.toLowerCase();
  const words = q.split(/[^a-z0-9-]+/).filter((w) => w.length >= 3);
  let best: GuideEntry | null = null;
  let bestScore = 0;
  for (const entry of GUIDE) {
    let score = 0;
    for (const k of entry.keywords) {
      if (q.includes(k)) score += 2;
      for (const w of words) {
        if (w === k) score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }
  if (best && bestScore >= 2) return best.a;
  return (
    'I could not find this in the local guide. Try shorter words, for example "setup", "pairing code", "hidden apps", "Wi-Fi guard", "VPN filter", "app lock", "queue" or "password".\n\n' +
    'The built-in guide always works offline. For free-form answers, the server needs a chat model key (GROQ_API_KEY or GEMINI_API_KEY).'
  );
}

export const HELP_SYSTEM_PROMPT =
  'You are the MyGuard help chat. MyGuard is a private security checker for Android phones: a cloud server (Cloudflare Workers) plus an Android app. ' +
  'Features: 10-minute background app scan, three labels (Dangerous, Check, No known problem), VirusTotal hash checks with a queue, trusted apps, hidden apps, app lock (password or PIN), ' +
  'Device checks, Wi-Fi guard (proxy, captive portal, DNS, new network), VPN filter (blocks picked apps), offline scans, many phones with one Main phone, admin panel with users and device health. ' +
  'Sign in is email and password. Only the two admin emails (ALLOWED_EMAIL and ALLOWED_EMAIL_2) may set an admin password on the first sign in; a later admin sign in waits for Accept or Refuse. Every admin sign in makes an alert, and no email is sent for alerts. Normal users are made by an admin in the admin panel; there is no self sign up. ' +
  'Limits: Android does not let an app list user certificates or all Wi-Fi devices; the app cannot see another phone\'s files; only one VPN can run; a VPN filter cannot stop a hacker. ' +
  'Answer in simple English, in 2 to 5 short sentences. Give steps when the user asks how to do something. Never invent settings that do not exist. ' +
  'Do not share secrets or keys. Do not talk about other products.';

export interface HelpResult {
  answer: string;
  source: 'ai' | 'guide';
  aiConfigured: boolean;
}

async function askGroq(apiKey: string, question: string, fetchImpl: typeof fetch): Promise<string | null> {
  try {
    const res = await fetchImpl('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: 'llama-3.1-8b-instant',
        temperature: 0.2,
        max_tokens: 350,
        messages: [
          { role: 'system', content: HELP_SYSTEM_PROMPT },
          { role: 'user', content: question },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
    const text = data?.choices?.[0]?.message?.content;
    return typeof text === 'string' && text.trim() ? text.trim() : null;
  } catch {
    return null;
  }
}

async function askGemini(apiKey: string, question: string, fetchImpl: typeof fetch): Promise<string | null> {
  try {
    const res = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: HELP_SYSTEM_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: question }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 350 },
        }),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: unknown }[] } }[];
    };
    const parts = data?.candidates?.[0]?.content?.parts ?? [];
    const text = parts.map((p) => (typeof p.text === 'string' ? p.text : '')).join('').trim();
    return text || null;
  } catch {
    return null;
  }
}

/**
 * Answer a help question. Uses a real model only when the server has a key.
 * Any model failure falls back to the fixed local guide.
 */
export async function helpAnswer(
  env: Env,
  question: string,
  fetchImpl: typeof fetch = fetch,
): Promise<HelpResult> {
  const q = question.trim().slice(0, HELP_MAX_QUESTION);
  const groq = env.GROQ_API_KEY?.trim();
  const gemini = env.GEMINI_API_KEY?.trim();
  const aiConfigured = Boolean(groq || gemini);
  if (!q) return { answer: 'Type a question first.', source: 'guide', aiConfigured };

  let ai: string | null = null;
  if (groq) ai = await askGroq(groq, q, fetchImpl);
  if (!ai && gemini) ai = await askGemini(gemini, q, fetchImpl);
  if (ai) return { answer: ai, source: 'ai', aiConfigured };
  return { answer: answerFromGuide(q), source: 'guide', aiConfigured };
}
