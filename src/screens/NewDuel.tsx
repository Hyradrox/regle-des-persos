/** Lancer un défi : adversaire, ma mise, le personnage visé. */
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useSession } from '../backend/context';
import { errorMessage, lockedCharacters } from '../domain/rules';
import type { Claim } from '../types';
import { EmptyState, ErrorBox, Loading, PageHeader } from '../ui/components/basics';
import { useToast } from '../ui/components/feedback';
import { universeInfo, universeOf } from '../domain/universe';
import { useData } from '../ui/useData';
import { useUniverse } from '../ui/universe';

function ClaimChoice({ name, claims, value, onChange, legend, locked }: { name: string; claims: Claim[]; value: number | null; onChange: (id: number) => void; legend: string; locked: Set<number> }) {
  return (
    <fieldset className="pick-grid">
      <legend>{legend}</legend>
      {claims.map((c) => {
        const id = `${name}-${c.characterId}`;
        const isLocked = locked.has(c.characterId);
        return (
          <span key={c.characterId} className="pick">
            <input type="radio" name={name} id={id} checked={value === c.characterId} disabled={isLocked} onChange={() => onChange(c.characterId)} />
            <label htmlFor={id}>
              <img src={c.characterImage} alt="" width={90} height={126} loading="lazy" />
              <span className="pick-name">{c.characterName}</span>
              <span className="pick-meta">{isLocked ? 'Déjà en jeu' : c.animeTitle}</span>
            </label>
          </span>
        );
      })}
    </fieldset>
  );
}

export default function NewDuel() {
  const { backend, me, members, memberById } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const others = members.filter((m) => m.id !== me.id);
  const [opponent, setOpponent] = useState(() => (others.some((m) => m.id === params.get('adversaire')) ? (params.get('adversaire') as string) : (others[0]?.id ?? '')));
  const [mine, setMine] = useState<number | null>(null);
  const [theirs, setTheirs] = useState<number | null>(() => Number(params.get('cible')) || null);
  const [busy, setBusy] = useState(false);
  // On mise dans un seul sujet : celui du personnage visé (lien « Défier »), sinon celui de l'application.
  const { universe } = useUniverse();
  const cible = Number(params.get('cible'));
  const subject = cible > 0 ? universeOf(cible) : universe;
  const what = universeInfo(subject).character;
  const data = useData(
    async () => {
      const [mineAll, theirsAll, duels] = await Promise.all([backend.claimsOf(me.id), opponent ? backend.claimsOf(opponent) : Promise.resolve([]), backend.listDuels()]);
      const inSubject = (c: Claim) => universeOf(c.characterId) === subject;
      return { myClaims: mineAll.filter(inSubject), theirClaims: theirsAll.filter(inSubject), locked: lockedCharacters(duels) };
    },
    [backend, me.id, opponent, subject],
  );

  const header = (
    <PageHeader
      title="Lancer un défi"
      subtitle={`${universeInfo(subject).emoji} ${universeInfo(subject).label} : vous misez un de vos ${universeInfo(subject).characters} contre un ${what} de votre adversaire. Le gagnant prend celui du perdant.`}
    />
  );
  if (!others.length) return (
    <>
      {header}
      <EmptyState>Il faut au moins un autre membre dans la famille pour lancer un défi.</EmptyState>
    </>
  );
  if (data.error) return (
    <>
      {header}
      <ErrorBox error={data.error} onRetry={data.reload} />
    </>
  );
  if (!data.data) return (
    <>
      {header}
      <Loading />
    </>
  );
  const { myClaims, theirClaims, locked } = data.data;
  const target = theirClaims.find((c) => c.characterId === theirs) ?? null;
  const stake = myClaims.find((c) => c.characterId === mine) ?? null;
  const opp = memberById.get(opponent);

  const send = async () => {
    if (!stake || !target) return;
    setBusy(true);
    try {
      const id = await backend.createDuel({ opponentId: opponent, myCharacterId: stake.characterId, theirCharacterId: target.characterId });
      toast(`Défi envoyé à ${opp?.displayName ?? 'votre adversaire'} !`);
      navigate(`/duels/${id}`);
    } catch (e) {
      toast(errorMessage(e));
      data.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {header}
      <div className="field">
        <label htmlFor="duel-opponent">1. Adversaire</label>
        <select
          id="duel-opponent"
          value={opponent}
          onChange={(e) => {
            setOpponent(e.target.value);
            setTheirs(null);
          }}
        >
          {others.map((m) => (
            <option key={m.id} value={m.id}>
              {m.displayName}
            </option>
          ))}
        </select>
      </div>

      {myClaims.length ? (
        <ClaimChoice name="mise" legend={`2. Le ${what} que vous misez`} claims={myClaims} value={mine} onChange={setMine} locked={locked} />
      ) : (
        <EmptyState action={<Link to="/explorer">Choisir des {universeInfo(subject).characters}</Link>}>Il vous faut au moins un {what} à miser dans ce sujet.</EmptyState>
      )}

      {theirClaims.length ? (
        <ClaimChoice name="cible" legend={`3. Le ${what} de ${opp?.displayName ?? 'votre adversaire'} que vous voulez gagner`} claims={theirClaims} value={theirs} onChange={setTheirs} locked={locked} />
      ) : (
        <p className="notice">{opp?.displayName ?? 'Cet adversaire'} n’a encore aucun {what} à mettre en jeu dans ce sujet.</p>
      )}

      <div className="card summary">
        {stake && target ? (
          <p>
            Vous misez <strong>{stake.characterName}</strong> contre <strong>{target.characterName}</strong> de {opp?.displayName}. Si vous gagnez, {target.characterName} est à vous ; si vous perdez, {stake.characterName} part chez {opp?.displayName}.
          </p>
        ) : (
          <p className="muted">Choisissez les deux {universeInfo(subject).characters}.</p>
        )}
        <button type="button" className="btn btn-primary" disabled={!stake || !target || busy} onClick={() => void send()}>
          {busy ? 'Envoi…' : 'Envoyer le défi'}
        </button>
      </div>
    </>
  );
}
