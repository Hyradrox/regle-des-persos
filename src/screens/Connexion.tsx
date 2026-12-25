/**
 * Connexion. Pas d'inscription : chaque compte est créé par l'administrateur dans Supabase
 * (Authentication > Users), voir docs/HEBERGEMENT.md. En mode démo : choix d'un membre fictif.
 */
import { useState, type FormEvent } from 'react';
import { DEMO_MEMBERS } from '../backend/demo';
import type { Backend } from '../backend/types';
import { useDocumentTitle } from '../ui/components/basics';

function loginMessage(e: unknown): string {
  const err = e as { code?: string; status?: number; name?: string; message?: string };
  const msg = (err?.message ?? '').toLowerCase();
  if (err?.name === 'AuthRetryableFetchError' || err?.status === 0 || /fetch|network|load failed/.test(msg)) {
    return 'Connexion impossible : vérifiez votre accès à Internet. Si le problème continue, la base est peut-être en pause (voir le guide).';
  }
  if (err?.code === 'invalid_credentials' || msg.includes('invalid login credentials')) return 'Adresse e-mail ou mot de passe incorrect.';
  if (err?.status === 429 || err?.code === 'over_request_rate_limit') return 'Trop de tentatives. Patientez quelques minutes.';
  return 'Connexion impossible. Réessayez dans un instant.';
}

export function Connexion({ backend, onSignedIn }: { backend: Backend; onSignedIn: () => void }) {
  useDocumentTitle('Connexion');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signIn = async (mail: string, pw: string) => {
    setBusy(true);
    setError(null);
    try {
      await backend.signIn(mail, pw);
      onSignedIn();
    } catch (e) {
      setError(loginMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!busy) void signIn(email, password);
  };

  return (
    <div className="auth-page">
      <main id="main" className="auth-card" tabIndex={-1}>
        <p className="auth-brand">
          <img src="./icons/icon.svg" alt="" width={44} height={44} />
          <span>
            Règle des persos<small>Tops, listes et duels</small>
          </span>
        </p>
        <h1>Connexion</h1>
        {error ? (
          <p className="notice notice-ko" role="alert">
            {error}
          </p>
        ) : null}
        {backend.mode === 'demo' ? (
          <>
            <p>
              <strong>Mode démo</strong> : aucune base en ligne n’est configurée. Choisissez un membre de la famille fictive pour essayer ; les données restent dans ce navigateur.
            </p>
            <ul className="demo-members">
              {DEMO_MEMBERS.map((m) => (
                <li key={m.id}>
                  <button type="button" className="btn btn-secondary btn-block" disabled={busy} onClick={() => void signIn(m.email, '')}>
                    Entrer en tant que {m.name}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <p>Connectez-vous avec le compte créé pour vous.</p>
            <form className="form" onSubmit={submit}>
              <div className="field">
                <label htmlFor="login-email">Adresse e-mail</label>
                <input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required maxLength={254} />
              </div>
              <div className="field">
                <label htmlFor="login-password">Mot de passe</label>
                <input id="login-password" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required maxLength={200} />
              </div>
              <div className="check-row">
                <input id="login-show" type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
                <label htmlFor="login-show">Afficher le mot de passe</label>
              </div>
              <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
                {busy ? 'Connexion…' : 'Se connecter'}
              </button>
            </form>
            <p className="small muted">Mot de passe oublié ? Demandez à l’administrateur de la famille : il le change depuis la page Administration.</p>
          </>
        )}
      </main>
    </div>
  );
}
