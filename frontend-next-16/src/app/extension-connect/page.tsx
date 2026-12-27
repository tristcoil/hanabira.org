'use client';

import { useEffect, useState } from 'react';
import { useUser } from '@/lib/localUser';
import { getTokens } from '@/utils/api';

/**
 * /extension-connect
 * 
 * This page is opened by the Hanabira Chrome extension.
 * It displays a "Connect" button that sends the local session token
 * back to the extension via postMessage.
 * 
 * Flow:
 * 1. Extension opens this page in a new tab
 * 2. The local user is always signed in
 * 3. Page fetches token from /api/token
 * 4. User clicks "Connect Extension" 
 * 5. Token is sent back to the extension via postMessage
 * 6. Tab stays open - it relays the extension's API calls
 */

interface Tokens {
  idToken: string;
  accessToken: string;
}

export default function ExtensionConnectPage() {
  const { user } = useUser();
  const [tokens, setTokens] = useState<Tokens>({ idToken: '', accessToken: '' });
  const [status, setStatus] = useState<'loading' | 'ready' | 'sent' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    getTokens(setTokens)
      .then(() => setStatus('ready'))
      .catch((err) => {
        setStatus('error');
        setErrorMsg(err.message || 'Failed to get token');
      });
  }, [user]);

  const handleConnect = () => {
    if (!tokens.idToken) {
      setStatus('error');
      setErrorMsg('No token available');
      return;
    }


    // Send token via postMessage - the extension's auth-content.js
    // (injected on this page) listens for this and stores it in chrome.storage.local
    window.postMessage({
      type: 'HANABIRA_EXTENSION_TOKEN',
      idToken: tokens.idToken,
      userName: user?.name || user?.email || 'User',
      userEmail: user?.email || '',
    }, window.location.origin);

    // Listen for acknowledgement from the content script
    const onAck = (event: MessageEvent) => {
      if (event.data?.type === 'HANABIRA_EXTENSION_TOKEN_ACK') {
        window.removeEventListener('message', onAck);
        setStatus('sent');
        // Do NOT auto-close - this hanabira.org tab is used as an API relay
        // in prod mode. Closing it would break tokenization and other features.
      }
    };
    window.addEventListener('message', onAck);

    // Fallback: mark as sent after 2s even if no ACK
    // (extension might not be installed or content script not injected)
    setTimeout(() => {
      window.removeEventListener('message', onAck);
      setStatus('sent');
    }, 2000);
  };


  // Loading
  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white dark:bg-[#3b4252] rounded-2xl shadow-lg p-8 text-center">
          <div className="w-12 h-12 border-4 border-[#5e81ac] border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-500 dark:text-[#81a1c1]">Preparing connection...</p>
        </div>
      </div>
    );
  }

  // Error state
  if (status === 'error') {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white dark:bg-[#3b4252] rounded-2xl shadow-lg p-8 text-center">
          <div className="w-16 h-16 bg-red-100 dark:bg-[#bf616a]/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-red-500 dark:text-[#bf616a]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <h2 className="text-lg font-bold text-gray-900 dark:text-[#eceff4] mb-2">Connection Failed</h2>
          <p className="text-gray-500 dark:text-[#81a1c1] mb-4">{errorMsg}</p>
          <button
            onClick={() => window.location.reload()}
            className="px-6 py-2 bg-gray-100 dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9] rounded-lg hover:bg-gray-200 dark:hover:bg-[#4c566a] transition-colors"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  // Token sent successfully
  if (status === 'sent') {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white dark:bg-[#3b4252] rounded-2xl shadow-lg p-8 text-center">
          <div className="w-16 h-16 bg-green-100 dark:bg-[#a3be8c]/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-green-500 dark:text-[#a3be8c]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-lg font-bold text-gray-900 dark:text-[#eceff4] mb-2">Extension Connected!</h2>
          <p className="text-gray-500 dark:text-[#81a1c1] mb-3">
            The extension is ready to use.
          </p>
          <div className="p-3 bg-blue-50 dark:bg-[#5e81ac]/20 rounded-lg border border-blue-200 dark:border-[#5e81ac]/40">
            <p className="text-sm text-blue-700 dark:text-[#88c0d0] flex items-center gap-2">
              <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Keep this tab open - the extension uses it to communicate with Hanabira servers.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Ready - show connect button
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white dark:bg-[#3b4252] rounded-2xl shadow-lg p-8 text-center">
        <div className="w-16 h-16 bg-gradient-to-br from-blue-400 to-indigo-500 rounded-2xl flex items-center justify-center mx-auto mb-6">
          <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
          </svg>
        </div>

        <h1 className="text-xl font-bold text-gray-900 dark:text-[#eceff4] mb-2">
          Connect Chrome Extension
        </h1>

        <div className="flex items-center justify-center gap-3 mb-6 p-3 bg-gray-50 dark:bg-[#2e3440] rounded-lg">
          <div className="w-10 h-10 bg-[#5e81ac] rounded-full flex items-center justify-center text-white font-bold text-sm">
            {(user?.name || user?.email || 'U').charAt(0).toUpperCase()}
          </div>
          <div className="text-left">
            <p className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
              {user?.name || 'User'}
            </p>
            <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
              {user?.email || ''}
            </p>
          </div>
        </div>

        <p className="text-sm text-gray-500 dark:text-[#81a1c1] mb-6">
          Click the button below to connect your Hanabira account to the Chrome extension.
          You&apos;ll be able to save YouTube videos to your library with one click.
        </p>

        <button
          onClick={handleConnect}
          className="w-full px-6 py-3 bg-gradient-to-r from-[#5e81ac] to-[#81a1c1] text-white font-semibold rounded-xl hover:from-[#4c6d96] hover:to-[#6e8eaf] transition-all shadow-md flex items-center justify-center gap-2"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
          </svg>
          Connect Extension
        </button>

        <p className="text-xs text-gray-400 dark:text-[#4c566a] mt-4">
          Your credentials stay in your browser. Nothing is shared with third parties.
        </p>
      </div>
    </div>
  );
}
