import { clarity } from 'react-microsoft-clarity';

const CLARITY_PROJECT_ID = 'vijfwqtm17';

export function initClarity() {
  clarity.init(CLARITY_PROJECT_ID);
}

export function identifyUser(userId: string, role: 'owner' | 'tenant', email?: string) {
  clarity.identify(userId, { role, email: email || '' });
  clarity.setTag('user_role', role);
  if (email) {
    clarity.setTag('user_email', email);
  }
}

export function trackEvent(eventName: string) {
  clarity.setEvent(eventName);
}

export function setTag(key: string, value: string) {
  clarity.setTag(key, value);
}
