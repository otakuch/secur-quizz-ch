import { useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { authClient, returnUrl } from '../engine/account';
import type { SyncStatus } from '../engine/accountSync';
import { Icon } from '../ui/Icon';
import '../styles/account.css';

type Mode = 'login' | 'register' | 'reset' | 'password' | 'profile';
const SYNC_LABEL: Record<SyncStatus, string> = {
  guest: 'Entraînement invité',
  pending: 'Synchronisation en cours…',
  synced: 'Historique synchronisé',
  offline: 'Hors ligne : historique sur cet appareil',
  error: 'Synchronisation indisponible : historique conservé sur cet appareil',
};
type Props = {
  session: Session | null;
  recovering: boolean;
  onRecoveryComplete: () => void;
  onExit: () => void;
  sync: SyncStatus;
  onSync: () => void;
};

export function AccountPage({ session, recovering, onRecoveryComplete, onExit, sync, onSync }: Props) {
  const [mode, setMode] = useState<Mode>(recovering ? 'password' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const user = session?.user;
  const displayName = typeof user?.user_metadata?.display_name === 'string' ? user.user_metadata.display_name : '';
  const activeMode = recovering ? 'password' : mode;

  function switchMode(next: Mode) {
    setMode(next); setPassword(''); setNotice(''); setError('');
    if (next === 'profile') setName(displayName);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!authClient || busy) return;
    setBusy(true); setNotice(''); setError('');
    try {
      if (activeMode === 'login') {
        const { error } = await authClient.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else if (activeMode === 'register') {
        const { data, error } = await authClient.auth.signUp({
          email: email.trim(), password,
          options: { data: { display_name: name.trim() }, emailRedirectTo: returnUrl() },
        });
        if (error) throw error;
        if (!data.session) {
          setMode('login');
          setNotice("Si l'inscription est possible, vous recevrez un lien de confirmation par e-mail.");
        }
      } else if (activeMode === 'reset') {
        const { error } = await authClient.auth.resetPasswordForEmail(email.trim(), { redirectTo: returnUrl() });
        if (error) throw error;
        setNotice("Si un compte existe, un lien de récupération vous sera envoyé.");
        setMode('login');
      } else if (activeMode === 'password') {
        const { error } = await authClient.auth.updateUser({ password });
        if (error) throw error;
        setMode('login'); onRecoveryComplete();
        setNotice('Mot de passe mis à jour.');
      } else if (activeMode === 'profile') {
        const { error } = await authClient.auth.updateUser({ data: { display_name: name.trim() } });
        if (error) throw error;
        setMode('login'); setNotice('Profil mis à jour.');
      }
      setPassword('');
    } catch {
      setError(activeMode === 'login'
        ? "Connexion impossible. Vérifiez vos identifiants, la confirmation de votre e-mail et votre connexion Internet."
        : "L'opération a échoué. Vérifiez votre connexion ou réessayez plus tard.");
    } finally { setBusy(false); }
  }

  async function logout() {
    if (!authClient || busy) return;
    setBusy(true); setError('');
    try {
      const { error } = await authClient.auth.signOut({ scope: 'local' });
      if (error) throw error;
    } catch { setError('Déconnexion impossible. Réessayez lorsque vous êtes en ligne.'); }
    finally { setBusy(false); }
  }

  let formTitle = activeMode === 'register' ? 'Créer un compte' : activeMode === 'reset' ? 'Mot de passe oublié'
    : activeMode === 'password' ? 'Nouveau mot de passe' : activeMode === 'profile' ? 'Modifier le profil' : 'Se connecter';
  const accountHome = !!user && !recovering && activeMode !== 'password' && activeMode !== 'profile';
  const needsEmail = !user && activeMode !== 'password';
  const needsPassword = activeMode === 'login' || activeMode === 'register' || activeMode === 'password';
  return (
    <main className="sq-page sq-account">
      <section className="sq-account__info">
        <p className="sq-eyebrow"><Icon name="lock" size={18} /> Espace personnel</p>
        <h1 className="sq-pagehead__title">Votre compte SECUR-QUIZ</h1>
        <p>Retrouvez votre historique d'entraînement sur vos appareils, avec une connexion personnelle.</p>
        <ul className="sq-account__benefits">
          <li><Icon name="profile" size={20} /> Un profil distinct pour chaque compte</li>
          <li><Icon name="sync" size={20} /> Synchronisation des sessions individuelles</li>
          <li><Icon name="offline" size={20} /> Entraînement invité sans compte</li>
        </ul>
        <button type="button" className="sq-btn sq-btn--ghost" onClick={onExit}>Retour à l'entraînement</button>
      </section>
      <section className="sq-panel sq-account__panel" aria-labelledby="account-form-title">
        {!authClient ? (
          <>
            <h2 id="account-form-title" className="sq-panel__title">Comptes en ligne en préparation</h2>
            <p className="sq-note sq-note--info">Le service de connexion n'est pas encore configuré. L'entraînement et les sessions locales restent disponibles.</p>
            <button type="button" className="sq-btn sq-btn--primary sq-btn--block" onClick={onExit}>Continuer en invité</button>
          </>
        ) : accountHome ? (
          <>
            <h2 id="account-form-title" className="sq-panel__title">Mon profil</h2>
            <div className="sq-account__identity">
              <span className="sq-account__avatar"><Icon name="profile" size={30} /></span>
              <div><strong>{displayName || 'Mon compte'}</strong><p>{user?.email}</p></div>
            </div>
            <p role="status" className="sq-note sq-note--info">{SYNC_LABEL[sync]}</p>
            <div className="sq-account__buttons">
              <button type="button" className="sq-btn sq-btn--secondary" onClick={onSync} disabled={sync === 'pending'}>Synchroniser maintenant</button>
              <button type="button" className="sq-btn sq-btn--secondary" onClick={() => switchMode('profile')}>Modifier le profil</button>
              <button type="button" className="sq-btn sq-btn--secondary" onClick={() => switchMode('password')}>Changer le mot de passe</button>
              <button type="button" className="sq-btn sq-btn--ghost" onClick={logout} disabled={busy}>Se déconnecter</button>
            </div>
            <p className="sq-account__hint">Sur un appareil partagé, déconnectez-vous après votre séance. Des données peuvent rester dans le stockage local du navigateur.</p>
          </>
        ) : (
          <>
            <h2 id="account-form-title" className="sq-panel__title">{formTitle}</h2>
            <form onSubmit={submit} className="sq-account__form">
              {(activeMode === 'register' || activeMode === 'profile') && (
                <div className="sq-field"><label htmlFor="account-name">Nom d'affichage</label>
                  <input id="account-name" autoComplete="nickname" className="sq-input" value={name}
                    onChange={e => setName(e.target.value)} maxLength={70} required /></div>
              )}
              {needsEmail && (
                <div className="sq-field"><label htmlFor="account-email">Adresse e-mail</label>
                  <input id="account-email" className="sq-input" type="email" autoComplete="email" value={email}
                    onChange={e => setEmail(e.target.value)} maxLength={254} required /></div>
              )}
              {needsPassword && (
                <div className="sq-field"><label htmlFor="account-password">Mot de passe</label>
                  <input id="account-password" className="sq-input" type="password"
                    autoComplete={activeMode === 'login' ? 'current-password' : 'new-password'}
                    minLength={activeMode === 'login' ? 1 : 12} maxLength={128}
                    value={password} onChange={e => setPassword(e.target.value)} required />
                  {activeMode !== 'login' && <p className="sq-field__hint">Au moins 12 caractères.</p>}</div>
              )}
              <button className="sq-btn sq-btn--primary sq-btn--block" type="submit" disabled={busy}>{busy ? 'Veuillez patienter…' : formTitle}</button>
            </form>
            {!user && !recovering && (
              <div className="sq-account__links">
                {activeMode === 'login' ? <>
                  <button type="button" className="sq-link" onClick={() => switchMode('register')}>Créer un compte</button>
                  <button type="button" className="sq-link" onClick={() => switchMode('reset')}>Mot de passe oublié</button>
                </> : <button type="button" className="sq-link" onClick={() => switchMode('login')}>Retour à la connexion</button>}
              </div>
            )}
            {user && !recovering && <button type="button" className="sq-link" onClick={() => switchMode('login')}>Retour au profil</button>}
          </>
        )}
        {notice && <p role="status" className="sq-note sq-note--info">{notice}</p>}
        {error && <p role="alert" className="sq-note sq-note--error">{error}</p>}
      </section>
    </main>
  );
}
