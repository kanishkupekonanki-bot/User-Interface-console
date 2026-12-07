import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { auth, firebaseProjectId, googleAuthProvider } from './lib/firebase.ts';

const CONSOLE_WIDTH = 1280;
const CONSOLE_HEIGHT = 720;

function formatAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in was cancelled.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Sign-in popup was blocked by your browser. Allow popups and try again.';
  }
  if (code === 'auth/operation-not-allowed') {
    return `Google sign-in is not enabled in Firebase Console (${firebaseProjectId}).`;
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'An account already exists with this email using a different sign-in provider.';
  }
  if (code === 'auth/unauthorized-domain') {
    return `This domain is not authorized in Firebase Console (${firebaseProjectId}).`;
  }
  return 'Unable to sign in with Google. Please try again.';
}

export default function App() {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const tokenRef = useRef<string | null>(null);
  const iframeReadyRef = useRef(false);
  const pendingAuthRef = useRef<{
    user: { uid: string; displayName: string | null; email: string | null };
    consoleState: unknown;
  } | null>(null);

  const [scale, setScale] = useState(() => {
    if (typeof window === 'undefined') return 1;
    return Math.min(window.innerWidth / CONSOLE_WIDTH, window.innerHeight / CONSOLE_HEIGHT);
  });

  useEffect(() => {
    const updateScale = () => {
      setScale(Math.min(window.innerWidth / CONSOLE_WIDTH, window.innerHeight / CONSOLE_HEIGHT));
    };
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, []);

  const postToConsole = useCallback((message: unknown) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(message, window.location.origin);
  }, []);

  const syncUserSession = useCallback(
    async (firebaseUser: User | null) => {
      if (!firebaseUser) {
        tokenRef.current = null;
        pendingAuthRef.current = null;
        if (iframeReadyRef.current) {
          postToConsole({ type: 'CONSOLE_AUTH_STATE', user: null });
        }
        return;
      }

      const idToken = await firebaseUser.getIdToken();
      tokenRef.current = idToken;

      let consoleState: unknown = null;
      try {
        const res = await fetch('/api/console/state', {
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        });
        if (res.ok) {
          consoleState = await res.json();
        }
      } catch (err) {
        console.error('Failed to fetch console state:', err);
      }

      const payload = {
        user: {
          uid: firebaseUser.uid,
          displayName: firebaseUser.displayName,
          email: firebaseUser.email,
        },
        consoleState,
      };
      pendingAuthRef.current = payload;

      if (iframeReadyRef.current) {
        postToConsole({ type: 'CONSOLE_AUTH_STATE', ...payload });
      }
    },
    [postToConsole]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      void syncUserSession(firebaseUser);
    });
    return () => unsubscribe();
  }, [syncUserSession]);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.source !== iframeRef.current?.contentWindow) return;

      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'CONSOLE_READY') {
        iframeReadyRef.current = true;
        if (pendingAuthRef.current) {
          postToConsole({ type: 'CONSOLE_AUTH_STATE', ...pendingAuthRef.current });
        }
      } else if (msg.type === 'CONSOLE_AUTH_SIGNIN') {
        if (msg.provider !== 'Google') return;

        try {
          const result = await signInWithPopup(auth, googleAuthProvider);
          await syncUserSession(result.user);
        } catch (err) {
          console.error('Google sign-in error:', err);
          postToConsole({
            type: 'CONSOLE_AUTH_ERROR',
            provider: 'Google',
            message: formatAuthError(err),
          });
        }
      } else if (msg.type === 'CONSOLE_AUTH_SIGNOUT') {
        tokenRef.current = null;
        pendingAuthRef.current = null;
        try {
          await signOut(auth);
        } catch (err) {
          console.error('Sign-out error:', err);
        }
      } else if (msg.type === 'CONSOLE_SAVE_STATE') {
        const currentUser = auth.currentUser;
        if (!currentUser) return;
        try {
          const token = await currentUser.getIdToken();
          tokenRef.current = token;
          await fetch('/api/console/state', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(msg.payload),
          });
        } catch (err) {
          console.error('Failed to save console state:', err);
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [postToConsole, syncUserSession]);

  return (
    <div className="w-screen h-screen bg-[#10131c] flex items-center justify-center overflow-hidden">
      <div
        style={{
          width: CONSOLE_WIDTH,
          height: CONSOLE_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
        }}
        className="shrink-0 shadow-2xl"
      >
        <iframe
          ref={iframeRef}
          src="/Main.dc.html"
          title="Console home"
          className="w-full h-full border-0 block bg-[#10131c]"
        />
      </div>
    </div>
  );
}
