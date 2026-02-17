import Clarity from '@microsoft/clarity';

const CLARITY_PROJECT_ID = 'vijfwqtm17';

export function initClarity() {
  Clarity.init(CLARITY_PROJECT_ID);
}

export function clarityIdentify(userId: string, sessionId?: string, pageId?: string, friendlyName?: string) {
  Clarity.identify(userId, sessionId, pageId, friendlyName);
}

export function clarityEvent(eventName: string) {
  Clarity.event(eventName);
}

export function claritySetTag(key: string, value: string) {
  Clarity.setTag(key, value);
}
