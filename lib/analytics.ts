import { supabase } from './supabase';
import { initClarity, clarityIdentify, clarityEvent, claritySetTag } from './clarity';

let currentUserId: string | null = null;
let currentUserEmail: string | null = null;
let currentUserRole: string | null = null;
let sessionId: string | null = null;

function getSessionId(): string {
  if (sessionId) return sessionId;

  let stored = sessionStorage.getItem('pg_analytics_session');
  if (stored) {
    sessionId = stored;
    return stored;
  }

  const id = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  sessionStorage.setItem('pg_analytics_session', id);
  sessionId = id;
  return id;
}

function getCurrentPage(): string {
  if (typeof window === 'undefined') return '';
  const hash = window.location.hash;
  return hash ? hash.replace('#', '') : window.location.pathname;
}

async function logToSupabase(eventName: string, metadata?: Record<string, unknown>) {
  try {
    await supabase.from('analytics_events').insert({
      user_id: currentUserId,
      user_email: currentUserEmail,
      user_role: currentUserRole,
      event_name: eventName,
      page: getCurrentPage(),
      session_id: getSessionId(),
      metadata: metadata || {},
    });
  } catch {
    // Non-blocking: silently fail so analytics never breaks the app
  }
}

export function initAnalytics() {
  initClarity();
  getSessionId();
}

export function identifyUser(userId: string, role: 'owner' | 'tenant', email?: string) {
  currentUserId = userId;
  currentUserEmail = email || null;
  currentUserRole = role;

  clarityIdentify(userId, getSessionId(), undefined, email);
  claritySetTag('user_role', role);
  if (email) {
    claritySetTag('user_email', email);
  }

  logToSupabase('user_identified', { role, email });
}

export function trackEvent(eventName: string, metadata?: Record<string, unknown>) {
  clarityEvent(eventName);
  logToSupabase(eventName, metadata);
}

export function setTag(key: string, value: string) {
  claritySetTag(key, value);
  logToSupabase('tag_set', { key, value });
}
