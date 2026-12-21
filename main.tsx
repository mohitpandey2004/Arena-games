import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import InviteWatcher from './InviteWatcher';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
    <InviteWatcher />
  </React.StrictMode>
);
