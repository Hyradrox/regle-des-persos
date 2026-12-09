import { Link } from 'react-router';
import { PageHeader } from '../ui/components/basics';

export default function NotFound() {
  return (
    <>
      <PageHeader title="Page introuvable" />
      <p>Cette adresse ne correspond à aucune page.</p>
      <Link className="btn btn-primary" to="/">
        Retour à l’accueil
      </Link>
    </>
  );
}
