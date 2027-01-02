/** "Continue with Google" via the system browser; the server hands back a one-time code through repwise://auth. */
import React, { useState } from 'react';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { API_URL, APP_SCHEME } from '@/lib/config';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { Button } from '@/components/ui';
import type { User } from '@shared/types/repwise';

WebBrowser.maybeCompleteAuthSession();

export const GoogleButton: React.FC<{ disabled?: boolean; onError: (m: string | null) => void }> = ({ disabled, onError }) => {
  const { integrations, signIn, notify } = useApp();
  const [busy, setBusy] = useState(false);
  if (!integrations.googleAuthConfigured) return null;

  const run = async () => {
    onError(null);
    setBusy(true);
    try {
      // Another app could claim the repwise:// address and receive the code. It is worth nothing without this secret, which never leaves this app;
      // the server is only told its hash. Loaded here so that everything else on the screen works in a build from before this was added.
      const Crypto = await import('expo-crypto');
      const verifier = Array.from(Crypto.getRandomBytes(32), (b) => b.toString(16).padStart(2, '0')).join('');
      const challenge = (await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const result = await WebBrowser.openAuthSessionAsync(`${API_URL}/api/auth/google?app=1&challenge=${challenge}`, `${APP_SCHEME}://auth`);
      if (result.type !== 'success') {
        setBusy(false);
        return;
      }
      const q = Linking.parse(result.url).queryParams ?? {};
      const uid = typeof q.uid === 'string' ? q.uid : '';
      const code = typeof q.code === 'string' ? q.code : '';
      if (q.error || !uid || !code) throw new Error('Google sign-in did not complete. Please try again.');
      const res = await api<{ user: User; token: string }>('/api/auth/google/exchange', { method: 'POST', body: { uid, code, verifier } });
      await signIn(res.token, res.user);
      notify(`Welcome, ${res.user.name}.`, 'success');
    } catch (err) {
      onError(errorMessage(err, 'Google sign-in failed.'));
      setBusy(false);
    }
  };

  return <Button title="Continue with Google" icon="logo-google" variant="secondary" onPress={run} loading={busy} disabled={disabled} style={{ minHeight: 52, borderCurve: 'continuous', borderRadius: 16 }} />;
};
