import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import { installAuthInterceptor } from './lib/apiClient.ts';
import '@fontsource/material-icons/index.css';
import '@fontsource/material-symbols-outlined/index.css';
import "./style.css";

installAuthInterceptor();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);