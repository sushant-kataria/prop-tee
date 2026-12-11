import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { initAnalytics } from './lib/analytics';
import './index.css';
import { hideSplash } from './lib/nativeApp';

initAnalytics();

// The launch screen hides as soon as the first screen is ready (see App.tsx).
// This is only a safety net in case that never happens.
setTimeout(hideSplash, 3000);

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(<App />);