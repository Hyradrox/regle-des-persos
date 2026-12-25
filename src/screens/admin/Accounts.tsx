/**
 * Administration : comptes de la famille. Créer un compte (pseudo, e-mail, mot de passe), changer
 * le pseudo, l'adresse e-mail ou le mot de passe d'un membre, supprimer un compte.
 * Les comptes passent par la fonction Supabase « comptes » (elle garde la clé secrète) ; le pseudo,
 * par la base (admin_set_display_name). Les deux vérifient que l'appel vient de l'administrateur.
 */
import { useState, type FormEvent } from 'react';
import { useSession } from '../../backend/context';
import { ERROR_MESSAGES, errorMessage, MIN_PASSWORD, validEmail, validName } from '../../domain/rules';
import type { Account, Member } from '../../types';
import { Avatar, Loading } from '../../ui/components/basics';
import { useConfirm, useToast } from '../../ui/components/feedback';
import { useData } from '../../ui/useData';

/** Sans caractères faciles à confondre (l, I, 1, O, 0) : il se dicte et se recopie. */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';

function randomPassword(): string {
  const bytes = crypto.getRandomValues(new Uint32Array(14));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

const DATE = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

function lastSeen(a: Account | undefined): string {
  if (!a) return '';
  return a.lastSignInAt ? `Dernière connexion le ${DATE.format(new Date(a.lastSignInAt))}` : 'Jamais connecté';
}

/** Champ de mot de passe lisible (l'administrateur doit pouvoir le transmettre) et bouton « Générer ». */
function PasswordField({ id, label, value, onChange, disabled }: { id: string; label: string; value: string; onChange: (v: string) => void; disabled: boolean }) {
  return (
    <div className="field field-grow">
      <label htmlFor={id}>{label}</label>
      <div className="input-with-button">
        <input id={id} type="text" value={value} onChange={(e) => onChange(e.target.value)} autoComplete="new-password" spellCheck={false} autoCapitalize="off" minLength={MIN_PASSWORD} maxLength={72} required disabled={disabled} />
        <button type="button" className="btn btn-secondary" disabled={disabled} onClick={() => onChange(randomPassword())}>
          Générer
        </button>
      </div>
      <span className="small muted">Au moins {MIN_PASSWORD} caractères. Notez-le pour le donner au membre.</span>
    </div>
  );
}

/** Mot de passe à transmettre, affiché une fois après la création ou le changement. */
function Handover({ text, password, onClose }: { text: string; password: string; onClose: () => void }) {
  const toast = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      toast('Mot de passe copié.');
    } catch {
      toast('Copie impossible : recopiez-le à la main.');
    }
  };
  return (
    <div className="notice notice-ok handover" role="status">
      <p>{text}</p>
      <p>
        Mot de passe : <code className="password-shown">{password}</code>
      </p>
      <div className="button-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copy()}>
          Copier le mot de passe
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
          C’est noté
        </button>
      </div>
    </div>
  );
}

function CreateAccount({ onDone }: { onDone: (text: string, password: string) => void }) {
  const { backend } = useSession();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validName(name)) return toast(ERROR_MESSAGES.nom_invalide);
    if (!validEmail(email)) return toast(ERROR_MESSAGES.email_invalide);
    if (password.length < MIN_PASSWORD) return toast(ERROR_MESSAGES.mdp_trop_court);
    setBusy(true);
    try {
      await backend.adminCreateAccount({ email: email.trim(), password, displayName: name.trim() });
      onDone(`Compte créé pour ${name.trim()} (${email.trim().toLowerCase()}). Il peut se connecter tout de suite.`, password);
      setName('');
      setEmail('');
      setPassword('');
      setOpen(false);
    } catch (err) {
      toast(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <div className="button-row">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setPassword(randomPassword());
            setOpen(true);
          }}
        >
          Créer un compte
        </button>
      </div>
    );
  }
  return (
    <form className="account-form" onSubmit={(e) => void submit(e)} aria-labelledby="compte-nouveau">
      <h3 id="compte-nouveau" className="account-form-title">
        Nouveau compte
      </h3>
      <div className="field-row">
        <div className="field field-grow">
          <label htmlFor="nouveau-pseudo">Pseudo</label>
          <input id="nouveau-pseudo" type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} required autoComplete="off" disabled={busy} />
        </div>
        <div className="field field-grow">
          <label htmlFor="nouveau-email">Adresse e-mail</label>
          <input id="nouveau-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} required autoComplete="off" disabled={busy} />
        </div>
      </div>
      <PasswordField id="nouveau-mdp" label="Mot de passe" value={password} onChange={setPassword} disabled={busy} />
      <div className="button-row">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Création…' : 'Créer le compte'}
        </button>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setOpen(false)}>
          Annuler
        </button>
      </div>
    </form>
  );
}

interface Row {
  id: string;
  member: Member | undefined;
  account: Account | undefined;
}

function AccountEditor({ row, isMe, accountsReady, onHandover, onChanged }: { row: Row; isMe: boolean; accountsReady: boolean; onHandover: (text: string, password: string) => void; onChanged: () => void }) {
  const { backend } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(row.member?.displayName ?? '');
  const [email, setEmail] = useState(row.account?.email ?? '');
  const [password, setPassword] = useState('');
  const label = row.member?.displayName ?? row.account?.email ?? 'ce membre';
  const otherAdmin = Boolean(row.member?.isAdmin) && !isMe;

  const act = async (e: FormEvent | null, action: () => Promise<unknown>, done: string) => {
    e?.preventDefault();
    setBusy(true);
    try {
      await action();
      toast(done);
      onChanged();
      return true;
    } catch (err) {
      toast(errorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const ok = await confirm({
      title: `Supprimer le compte de ${label} ?`,
      message: 'Son compte, son profil, ses tops, ses personnages (ils redeviennent libres), ses listes et ses duels sont supprimés. C’est définitif.',
      confirmLabel: 'Supprimer le compte',
      danger: true,
      requireText: 'SUPPRIMER',
    });
    if (ok) await act(null, () => backend.adminDeleteAccount(row.id), `Compte de ${label} supprimé.`);
  };

  return (
    <div className="account-edit" id={`compte-${row.id}`}>
      {row.member ? (
        <form className="field-row" onSubmit={(e) => void act(e, () => backend.adminSetDisplayName(row.id, name), `Pseudo changé : ${name.trim()}.`)}>
          <div className="field field-grow">
            <label htmlFor={`pseudo-${row.id}`}>Pseudo</label>
            <input id={`pseudo-${row.id}`} type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} required autoComplete="off" disabled={busy} />
          </div>
          <button type="submit" className="btn btn-secondary" disabled={busy || !validName(name) || name.trim() === row.member.displayName}>
            Changer le pseudo
          </button>
        </form>
      ) : null}
      {otherAdmin ? (
        <p className="small muted">Administrateur : son adresse et son mot de passe se changent dans Supabase (Authentication).</p>
      ) : row.account ? (
        <>
          <form className="field-row" onSubmit={(e) => void act(e, () => backend.adminUpdateAccount(row.id, { email: email.trim() }), `Adresse de ${label} changée.`)}>
            <div className="field field-grow">
              <label htmlFor={`email-${row.id}`}>Adresse e-mail</label>
              <input id={`email-${row.id}`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} required autoComplete="off" disabled={busy} />
            </div>
            <button type="submit" className="btn btn-secondary" disabled={busy || !validEmail(email) || email.trim().toLowerCase() === row.account.email}>
              Changer l’adresse
            </button>
          </form>
          <form
            className="field-row"
            onSubmit={(e) =>
              void act(e, () => backend.adminUpdateAccount(row.id, { password }), `Mot de passe de ${label} changé.`).then((ok) => {
                if (ok) {
                  onHandover(`Nouveau mot de passe de ${label}. Il remplace l’ancien dès maintenant.`, password);
                  setPassword('');
                }
              })
            }
          >
            <PasswordField id={`mdp-${row.id}`} label="Nouveau mot de passe" value={password} onChange={setPassword} disabled={busy} />
            <button type="submit" className="btn btn-secondary" disabled={busy || password.length < MIN_PASSWORD}>
              Changer le mot de passe
            </button>
          </form>
          {isMe ? null : (
            <div className="account-danger">
              <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void remove()}>
                Supprimer le compte
              </button>
              <span className="small muted">Supprime aussi toutes ses données.</span>
            </div>
          )}
        </>
      ) : accountsReady ? (
        <p className="small muted">Pas de compte de connexion trouvé pour ce profil.</p>
      ) : null}
    </div>
  );
}

export default function AccountsSection() {
  const { backend, me, members } = useSession();
  const accounts = useData(() => backend.adminListAccounts(), [backend], { live: false });
  const [openId, setOpenId] = useState<string | null>(null);
  const [handover, setHandover] = useState<{ text: string; password: string } | null>(null);
  const list = accounts.data ?? [];
  const rows: Row[] = [
    ...members.map((m) => ({ id: m.id, member: m, account: list.find((a) => a.id === m.id) })),
    ...list.filter((a) => !members.some((m) => m.id === a.id)).map((a) => ({ id: a.id, member: undefined, account: a })),
  ];
  const showHandover = (text: string, password: string) => setHandover({ text, password });

  return (
    <section className="card stack" aria-labelledby="admin-comptes">
      <h2 id="admin-comptes" className="card-title">
        Comptes de la famille
      </h2>
      <p className="small muted">Chacun se connecte avec son adresse e-mail et son mot de passe. Un mot de passe ne se relit jamais : vous pouvez en donner un nouveau.</p>
      {accounts.error ? (
        <div className="notice notice-ko" role="alert">
          <p>{errorMessage(accounts.error)}</p>
          <p className="small">Le pseudo se change quand même ci-dessous.</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={accounts.reload}>
            Réessayer
          </button>
        </div>
      ) : accounts.loading && !accounts.data ? (
        <Loading label="Chargement des comptes…" />
      ) : null}
      {handover ? <Handover text={handover.text} password={handover.password} onClose={() => setHandover(null)} /> : null}
      <ul className="account-list">
        {rows.map((row) => {
          const open = openId === row.id;
          const isMe = row.id === me.id;
          return (
            <li key={row.id} className={open ? 'account-row account-row-open' : 'account-row'}>
              <div className="account-head">
                <Avatar member={row.member ?? { displayName: row.account?.email ?? '?', avatarUrl: null, color: '#888' }} size={40} />
                <div className="account-id">
                  <span className="account-name">
                    {row.member?.displayName ?? 'Profil manquant'}
                    {isMe ? ' (vous)' : ''}
                    {row.member?.isAdmin ? <span className="tag">admin</span> : null}
                  </span>
                  <span className="small muted account-email">{row.account?.email ?? (accounts.error ? 'Adresse inconnue' : accounts.data ? 'Sans compte' : '…')}</span>
                  {row.account ? <span className="small muted">{lastSeen(row.account)}</span> : null}
                </div>
                <button type="button" className="btn btn-secondary btn-sm" aria-expanded={open} aria-controls={`compte-${row.id}`} onClick={() => setOpenId(open ? null : row.id)}>
                  {open ? 'Fermer' : 'Modifier'}
                  <span className="sr-only"> {row.member?.displayName ?? row.account?.email}</span>
                </button>
              </div>
              {open ? (
                <AccountEditor
                  key={`${row.id}-${row.member?.displayName ?? ''}-${row.account?.email ?? ''}`}
                  row={row}
                  isMe={isMe}
                  accountsReady={Boolean(accounts.data)}
                  onHandover={showHandover}
                  onChanged={accounts.reload}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
      {accounts.error ? null : (
        <CreateAccount
          onDone={(text, password) => {
            showHandover(text, password);
            accounts.reload();
          }}
        />
      )}
    </section>
  );
}
